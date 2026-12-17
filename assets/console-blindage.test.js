// node --test site/assets/console-blindage.test.js : the console's armour (docs/work/blindage-2026-12-04.md). Before
// sign-in nothing is asked of the server but the sign-in itself; a session ends after 15 minutes without a hand on the
// page or 8 hours after the password; inside another page's frame there is nothing to click; nothing is kept beyond
// the tab; the headers for the private domain are pinned. console.js really runs here, in a tiny DOM, its fetch watched.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const C = require("../console/core.js");
const { STRINGS, LANGS } = require("../console/i18n.js");

const site = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(site, f), "utf8");
const API = "https://pkqsvlbiznrqxfckaxll.supabase.co";

test("a session ends 8 hours after the password whatever happens, and after 15 minutes without a hand on the page", () => {
  const t0 = 1.8e12, min = 60000;
  assert.equal(C.IDLE_MS, 15 * min);
  assert.equal(C.MAX_MS, 8 * 60 * min);
  assert.equal(C.sessionDue(t0 + 14 * min, t0, t0), null);
  assert.equal(C.sessionDue(t0 + 15 * min, t0, t0), "idle");
  assert.equal(C.sessionDue(t0 + 479 * min, t0, t0 + 470 * min), null, "busy all day: still in");
  assert.equal(C.sessionDue(t0 + 480 * min, t0, t0 + 480 * min), "cap", "even while in use");
  assert.equal(C.sessionDue(t0, undefined, t0), "cap", "no start time: ended");
  assert.equal(C.sessionDue(t0, NaN, t0), "cap");
});

test("a frame is told apart from a tab, and a browser that won't say counts as a frame", () => {
  const w = {}; w.top = w; w.self = w;
  assert.equal(C.framed(w), false);
  assert.equal(C.framed({ top: {}, self: {} }), true);
  assert.equal(C.framed(Object.defineProperty({ self: {} }, "top", { get() { throw new Error("SecurityError"); } })), true);
});

// ---- console.js in a tiny DOM ----
class El {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null; this._text = ""; this.attrs = {}; this.on = {}; this.cls = new Set(); this.style = {}; this.value = ""; this.offsetWidth = 0; }
  get firstChild() { return this.children[0] || null; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.children.push(n); return n; }
  removeChild(n) { this.children.splice(this.children.indexOf(n), 1); n.parentNode = null; return n; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  set textContent(v) { this._text = String(v); this.children.forEach((c) => { c.parentNode = null; }); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.cls].join(" "); }
  get classList() { const s = this.cls; return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c), toggle: (c, on) => (on ?? !s.has(c)) ? s.add(c) : s.delete(c) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
  click() { return Promise.all((this.on.click || []).map((f) => f({ target: this }))); }
  focus() {}
}
const all = (e) => [e, ...e.children.flatMap(all)];
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (aal) => b64({ alg: "none" }) + "." + b64({ aal, sub: "11111111-1111-4111-8111-111111111111" }) + ".sig";

/** console.js loaded as the page loads it: [store] is the tab's sessionStorage, [answer] the server, [frame] a framed page. */
function page({ store = {}, answer = () => ({ status: 404, body: null }), frame = false, now = 1.8e12, metas: more = {}, extra = {} } = {}) {
  const ids = new Map(), calls = [], intervals = [], docOn = {}, winOn = {}, clock = { t: now };
  const byId = (id) => { if (!ids.has(id)) { const e = new El("div"); e.id = id; ids.set(id, e); } return ids.get(id); };
  ["app", "topActions"].forEach((id) => byId(id).classList.add("hidden"));
  const metas = { "wn-api": API, "wn-pop": "", "wn-osm": "", ...more };
  const doc = { documentElement: new El("html"), body: new El("body"), title: "", hidden: false, getElementById: byId,
    createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t),
    querySelector: (s) => { const m = /^meta\[name="([^"]+)"\]$/.exec(s); return m && m[1] in metas ? { getAttribute: () => metas[m[1]] } : null; },
    addEventListener: (t, f) => { (docOn[t] = docOn[t] || []).push(f); } };
  const storage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const loc = { href: API.replace("pkqsvlbiznrqxfckaxll.supabase.co", "console.example") + "/", reloads: 0, reload() { this.reloads++; } };
  const ctx = vm.createContext({
    document: doc, navigator: { languages: ["fr"], language: "fr" }, sessionStorage: storage, location: loc, console, Intl, URL, Buffer,
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    setInterval: (f) => { intervals.push(f); return intervals.length; }, setTimeout: () => 0, clearTimeout() {},
    addEventListener: (t, f) => { (winOn[t] = winOn[t] || []).push(f); }, __clock: clock, ...extra,
    fetch: async (url, o) => {
      const call = { url, method: (o && o.method) || "GET", body: o && o.body ? JSON.parse(o.body) : null, auth: !!(o && o.headers && o.headers.Authorization) };
      calls.push(call);
      const r = answer(call);
      return { status: r.status, ok: r.status >= 200 && r.status < 300, text: async () => (r.body == null ? "" : JSON.stringify(r.body)), json: async () => r.body };
    }
  });
  vm.runInContext("var window = this; var self = this; Date.now = function () { return __clock.t; };", ctx);
  if (frame) vm.runInContext("var top = {};", ctx); else vm.runInContext("var top = this;", ctx);
  for (const f of ["assets/spot-params.js", "console/core.js", "console/i18n.js", "console/console.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const inputs = () => all(byId("authBody")).filter((e) => e.tagName === "INPUT");
  const button = (t) => all(byId("authBody")).find((e) => e.tagName === "BUTTON" && e.textContent === t);
  return { calls, store, loc, clock, byId, inputs, button, tick: () => intervals.forEach((f) => f()), docOn, winOn };
}
const T = STRINGS.fr;
const session = (since, aal = "aal2") => JSON.stringify({ access: jwt(aal), refresh: "r", exp: 1.8e12 + 3600e3, since });

test("before sign-in the page asks the server for nothing, and shows the sign-in form and no figure", async () => {
  const p = page();
  await settle();
  assert.deepEqual(p.calls, [], "not one request");
  assert.equal(p.byId("authTitle").textContent, T.signInTitle);
  assert.deepEqual(p.inputs().map((i) => i.type), ["email", "password"]);
  assert.ok(p.byId("app").classList.contains("hidden"), "the figures' page stays hidden");
  for (const id of ["kpis", "trend", "need", "panelBody", "range"]) assert.equal(p.byId(id).textContent, "", id + " empty");
  // Signing in reaches the sign-in endpoint only; a refusal stays on the form.
  const [em, pw] = p.inputs();
  em.value = "x@test.invalid"; pw.value = "wrong";
  await p.button(T.signIn).click();
  await settle();
  assert.deepEqual(p.calls.map((c) => c.method + " " + c.url), ["POST " + API + "/auth/v1/token?grant_type=password"]);
  assert.equal(p.byId("authMsg").textContent, T.badLogin);
});

test("a session kept past 8 hours signs out at once: the logout is sent, the tab forgets it, nothing else is asked", async () => {
  const p = page({ store: { "wn-console-session": session(1.8e12 - 8 * 3600e3 - 1), "wn-console-scope": "world" } });
  await settle();
  assert.deepEqual(p.calls.map((c) => c.method + " " + c.url + (c.auth ? " (bearer)" : "")), ["POST " + API + "/auth/v1/logout (bearer)"]);
  assert.deepEqual(Object.keys(p.store).sort(), ["wn-console-ended"]);
  assert.equal(p.store["wn-console-ended"], "cap");
  assert.equal(p.loc.reloads, 1, "a fresh page: nothing of the last figures left");
  // The reload: the sign-in form says why.
  const q = page({ store: p.store });
  await settle();
  assert.equal(q.byId("authMsg").textContent, T.capEnded);
  assert.deepEqual(q.calls, []);
  assert.deepEqual(Object.keys(q.store), [], "said once");
});

test("15 minutes without a hand on the page sign out; a key pressed keeps it open", async () => {
  const me = { mfa: "ok", admin: false, scopes: [], invites: [] };
  const p = page({ store: { "wn-console-session": session(1.8e12) },
                   answer: (c) => (c.url.endsWith("/rest/v1/rpc/stats_console_me") ? { status: 200, body: me } : { status: 204, body: null }) });
  await settle();
  assert.deepEqual(p.calls.map((c) => c.url), [API + "/rest/v1/rpc/stats_console_me"]);
  p.clock.t += 14 * 60000; p.tick(); await settle();
  assert.equal(p.calls.length, 1, "14 minutes: still in");
  p.docOn.keydown.forEach((f) => f({})); // a key: the clock starts again
  p.clock.t += 14 * 60000; p.tick(); await settle();
  assert.equal(p.calls.length, 1, "14 minutes after the key: still in");
  p.clock.t += 60000;
  p.docOn.visibilitychange.forEach((f) => f({})); // back to the tab: checked before any hand counts
  await settle();
  assert.deepEqual(p.calls.slice(1).map((c) => c.method + " " + c.url), ["POST " + API + "/auth/v1/logout"]);
  assert.equal(p.store["wn-console-ended"], "idle");
  assert.equal(p.store["wn-console-session"], undefined);
  assert.equal(p.loc.reloads, 1);
  p.tick(); await settle();
  assert.equal(p.calls.length, 2, "one logout, not one per check");
  const q = page({ store: p.store });
  await settle();
  assert.equal(q.byId("authMsg").textContent, T.idleEnded);
  // Every input kind counts as a hand on the page; a hidden tab's coming back is not one.
  assert.deepEqual(Object.keys(q.docOn).filter((k) => k !== "visibilitychange").sort(), ["keydown", "pointerdown", "pointermove", "touchstart", "wheel"]);
  assert.ok(q.winOn.pageshow, "a page brought back from the history checks too");
});

test("inside another page's frame there is no form, no request, and the reason in words", async () => {
  const p = page({ frame: true, store: { "wn-console-session": session(1.8e12) } });
  await settle();
  assert.deepEqual(p.calls, []);
  assert.deepEqual(p.inputs(), []);
  assert.equal(p.byId("authTitle").textContent, T.framedTitle);
  assert.equal(p.byId("authLead").textContent, T.framedText);
  assert.ok(p.byId("app").classList.contains("hidden"));
  assert.match(read("console/intro.js"), /hidden: \(doc\.hidden \|\| root\.top !== root\.self\) && at == null/, "the opening doesn't play there either");
});

test("the new words in 7 languages: French tu, Romanian ș ț, no あなた", () => {
  for (const l of LANGS) for (const k of ["idleEnded", "capEnded", "framedTitle", "framedText"]) assert.ok(STRINGS[l][k] && STRINGS[l][k].length > 15, l + "." + k);
  assert.match(STRINGS.fr.idleEnded + STRINGS.fr.framedText, /Reconnecte-toi|ton compte/);
  assert.doesNotMatch(Object.values(STRINGS.fr).filter((v) => typeof v === "string").join(" "), /\bvous\b/);
  assert.match(STRINGS.ro.capEnded + STRINGS.ro.framedText, /ș/);
  assert.match(STRINGS.ro.framedText, /ț/);
  assert.doesNotMatch(JSON.stringify(STRINGS.ro), /[şţŞŢ]/, "the comma below, never the cedilla");
  assert.doesNotMatch(STRINGS.ja.idleEnded + STRINGS.ja.capEnded + STRINGS.ja.framedTitle + STRINGS.ja.framedText, /あなた/);
});

test("nothing outlives the tab: sessionStorage only, no localStorage, cookie or IndexedDB in any console script", () => {
  for (const f of fs.readdirSync(path.join(site, "console")).filter((f) => f.endsWith(".js"))) {
    assert.doesNotMatch(read("console/" + f), /localStorage|document\.cookie|indexedDB|caches\.open|serviceWorker/, f);
  }
  const js = read("console/console.js");
  assert.match(js, /credentials: "omit", referrerPolicy: "no-referrer"/, "no cookie sent, no address leaked with a call");
  const html = read("console/index.html");
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/);
});

test("_headers for the private domain: the page's CSP plus frame-ancestors, HSTS preload, no sniffing, no referrer, no store", () => {
  const h = read("console/_headers"), html = read("console/index.html");
  const meta = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  const block = (p) => { const m = new RegExp("^" + p.replace(/[*/.]/g, "\\$&") + "\\r?\\n((?:  .+\\r?\\n?)+)", "m").exec(h); return m ? m[1] : ""; };
  const every = block("/*");
  const get = (name) => (new RegExp("^  " + name + ": (.+?)\\r?$", "m").exec(every) || [])[1];
  assert.equal(get("Content-Security-Policy"), meta + "; frame-ancestors 'none'", "same CSP as the page, plus frames refused");
  const hsts = get("Strict-Transport-Security");
  assert.match(hsts, /^max-age=(\d+); includeSubDomains; preload$/);
  assert.ok(Number(/max-age=(\d+)/.exec(hsts)[1]) >= 31536000, "a year at least (the preload list's minimum)");
  assert.equal(get("X-Content-Type-Options"), "nosniff");
  assert.equal(get("X-Frame-Options"), "DENY");
  assert.equal(get("Referrer-Policy"), "no-referrer");
  for (const f of ["camera", "microphone", "geolocation", "payment", "usb", "display-capture"]) assert.match(get("Permissions-Policy"), new RegExp("(^|, )" + f + "=\\(\\)"), f);
  assert.equal(get("Cross-Origin-Opener-Policy"), "same-origin");
  assert.equal(get("Cross-Origin-Resource-Policy"), "same-origin");
  assert.match(get("X-Robots-Tag"), /noindex/);
  for (const p of ["/console/", "/console/index.html"]) assert.match(block(p), /^  Cache-Control: no-store\r?$/m, p + " (the console sits under /console/ on its private host)");
  assert.doesNotMatch(h, /'unsafe-|\*\.supabase|http:\/\//, "nothing looser than the page");
});

// ---- Section 120's console sign-ins in the Sécurité card ----
const S = require("../console/securite.js");

test("the sign-ins list keeps only what the server sends, the device in broad terms", () => {
  const ok = { at: "2026-12-04T10:00:00.123456+00:00", role: "partner", device: "mac safari", net: "9b07d4aa", who: "Café", scope: "Café" };
  const got = S.signins([ok, { ...ok, role: "hacker" }, { ...ok, at: "yesterday" }, { ...ok, device: "<b>x</b>" }, { ...ok, net: "203.0.113.7" }, null, 5]);
  assert.equal(got.length, 2);
  assert.deepEqual(got[0], ok);
  assert.equal(got[1].net, null, "anything but 8 hex characters is never shown");
  assert.deepEqual(S.signins({ not: "a list" }), []);
  assert.equal(S.deviceText("windows chrome", "x"), "Windows · Chrome");
  assert.equal(S.deviceText("ios safari", "x"), "iOS · Safari");
  assert.equal(S.deviceText("other other", "autre"), "autre · autre");
  for (const l of LANGS) {
    const t = S.STRINGS[l];
    assert.ok(t.signins && t.signinsLead && t.noSignins && t.other && t.net("ab").includes("ab"), l);
    assert.deepEqual(Object.keys(t.roles).sort(), ["admin", "city", "owner", "partner"], l);
  }
  assert.match(S.STRINGS.ro.signinsLead + S.STRINGS.ro.roles.city, /ș/);
  assert.match(S.STRINGS.ro.signinsLead, /ț/);
});

test("the card shows the sign-ins under the shield's history, and nothing when the server hasn't the section", async () => {
  async function card(answer) {
    const doc = {}, box = new El("section"), on = {};
    Object.assign(doc, { getElementById: (id) => (id === "securite" ? box : null), createElement: (t) => new El(t),
      addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); } });
    const calls = [];
    const rpc = async (name) => {
      calls.push(name);
      if (name === "sec_admin_status") return { level: 0, history: [], active_actions: [], pending: [], campaigns: [], risk_top: [] };
      return answer(name);
    };
    const ctx = vm.createContext({ document: doc, WNCAPP: { lang: "fr", rpc, admin: () => true, owner: async () => false, T: { offline: "hors ligne" }, lost() {}, showMfa() {} },
                                   Intl, console, setTimeout, confirm: () => true });
    vm.runInContext(read("console/securite.js"), ctx, { filename: "securite.js" });
    on["wnc:render"].forEach((f) => f({}));
    await settle();
    return { box, calls, text: box.textContent };
  }
  const T = S.STRINGS.fr;
  const shown = await card(async () => [{ at: "2026-12-04T10:00:00Z", role: "city", device: "windows edge", net: "51e0c7b2", who: "Ville démo", scope: "Ville de Québec" }]);
  assert.ok(shown.calls.includes("sec_admin_console_signins"));
  assert.ok(shown.text.includes(T.signins), "its heading");
  assert.ok(shown.text.includes("Ville de Québec · Windows · Edge · " + T.net("51e0c7b2")), shown.text);
  const empty = await card(async () => []);
  assert.ok(empty.text.includes(T.noSignins));
  const missing = await card(async () => { const e = new Error("not found"); e.status = 404; throw e; });
  assert.ok(!missing.text.includes(T.signins), "before section 120: no heading at all");
  assert.ok(missing.text.length > 0, "the rest of the card still shows");
});

test("the console writes the log once, after a sign-in reaches the figures, and never waits on it", () => {
  const js = read("console/console.js");
  assert.equal((js.match(/rpc\("stats_console_signin"\)/g) || []).length, 1);
  assert.match(js, /if \(greetNext\) rpc\("stats_console_signin"\)\.catch\(function \(\) \{[^\n]*\n    showConsole\(scopes\);/);
});

// ---- The security key after the code (section 133, docs/work/console-blindee-2026-12-15.md) ----
const KEYS = "https://waternow-api.waternow.workers.dev";
const ab = (n, v = 7) => new Uint8Array(n).fill(v).buffer;
function keyPage({ keys = KEYS, get, gated = { on: true } } = {}) {
  const me = { mfa: "ok", admin: false, scopes: [], invites: [] };
  return page({
    store: { "wn-console-session": session(1.8e12) },
    metas: { "wn-keys": keys },
    extra: { PublicKeyCredential: function () {}, isSecureContext: true, btoa: (s) => Buffer.from(s, "binary").toString("base64"),
             navigator: { languages: ["fr"], language: "fr", credentials: { get } } },
    answer: (c) => {
      if (c.url.endsWith("/rpc/stats_console_me")) return gated.on ? { status: 403, body: { code: "WNKEY", message: "security_key_required" } } : { status: 200, body: me };
      if (c.url.endsWith("/rpc/console_key_begin")) {
        return { status: 200, body: { result: "ok", challenge: "Y2hhbGxlbmdlLWNoYWxsZW5nZS1jaGFsbGVuZ2UtMzI", keys: ["a2V5LWlkLWtleS1pZC0xNg"], timeout: 120000 } };
      }
      if (c.url === KEYS + "/console/webauthn/finish") { gated.on = false; return { status: 200, body: { result: "ok" } }; }
      return { status: 404, body: null };
    },
  });
}

test("two keys registered: after the code the key is asked (on a press), the browser's answer goes to the Worker, then the console opens", async () => {
  const asked = [];
  const cred = { id: "x", type: "public-key", rawId: ab(32), response: { clientDataJSON: ab(60, 1), authenticatorData: ab(37, 2), signature: ab(70, 3) } };
  const p = keyPage({ get: async (o) => { asked.push(o.publicKey); return cred; } });
  await settle();
  assert.equal(p.byId("authTitle").textContent, T.keyTitle);
  assert.ok(p.byId("app").classList.contains("hidden"), "no figure before the key");
  assert.equal(asked.length, 0, "the browser's prompt waits for a press (Safari wants one)");
  await p.button(T.keyGo).click();
  await settle();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].userVerification, "required", "the key's PIN or fingerprint");
  assert.equal(asked[0].allowCredentials.length, 1);
  const fin = p.calls.find((c) => c.url === KEYS + "/console/webauthn/finish");
  assert.equal(fin.method, "POST");
  assert.equal(fin.auth, false, "the Worker gets no session token: the challenge is the binding");
  assert.equal(fin.body.challenge, "Y2hhbGxlbmdlLWNoYWxsZW5nZS1jaGFsbGVuZ2UtMzI");
  assert.equal(fin.body.credential.rawId, Buffer.from(ab(32)).toString("base64url"));
  assert.equal(fin.body.credential.response.signature, Buffer.from(ab(70, 3)).toString("base64url"));
  assert.deepEqual(p.calls.map((c) => c.url.replace(API, "").replace(KEYS, "")),
                   ["/rest/v1/rpc/stats_console_me", "/rest/v1/rpc/console_key_begin", "/console/webauthn/finish", "/rest/v1/rpc/stats_console_me"]);
  assert.equal(p.byId("authTitle").textContent, T.noAccessTitle, "past the key: the console's own answer");
});

test("the key's refusals are said, the button comes back; the public copy (no key address) says where the keys work", async () => {
  const cancel = keyPage({ get: async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); } });
  await settle();
  await cancel.button(T.keyGo).click();
  await settle();
  assert.equal(cancel.byId("authMsg").textContent, T.keyCancelled);
  assert.ok(cancel.button(T.keyGo), "ready again");
  assert.ok(!cancel.calls.some((c) => c.url.endsWith("/console/webauthn/finish")), "nothing sent");
  const off = keyPage({ keys: "", get: async () => null });
  await settle();
  assert.equal(off.byId("authTitle").textContent, T.keyTitle);
  assert.equal(off.byId("authMsg").textContent, T.keyOff);
  assert.equal(off.button(T.keyGo), undefined, "no button where no key can work");
  assert.ok(off.button(T.signOut), "a way out");
});

test("inside the console a refusal for the key (WNKEY, WNSTEP) prompts once, then the call runs again", () => {
  const js = read("console/console.js");
  assert.match(js, /\(code === "WNKEY" \|\| code === "WNSTEP"\) && inConsole && !again && \(await keyPrompt\(code\)\) === "ok"\) return rpc\(name, args, true\)/);
  assert.match(js, /if \(prompting\) return prompting;/, "one prompt for every call waiting on it");
  assert.match(js, /aria-modal", "true"/);
  assert.match(js, /e\.key === "Escape"/);
});
