// node --test site/assets/console-securite.test.js : the console's « Sécurité » (securite.js, sections 101-102): the pure
// helpers, the 7 languages, the page's wiring. No DOM, no network.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../console/securite.js");

const site = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(site, f), "utf8");
const U = "11111111-1111-4111-8111-111111111111";

test("securite: sec_admin_status cleaned; anything malformed dropped", () => {
  const s = S.status({
    level: 2, level_until: "2026-11-24T15:00:00+00:00", enforce_signatures: "log", enforce_setting: "log", signed_share: 0.834,
    zone_levels: { z123456: { level: 3, until: "2026-11-24T16:00:00Z" }, "bad zone": { level: 3 }, z1: { level: 9 } },
    active_actions: [
      { id: 7, entity_type: "user", entity_id: U, action: "shadow", reason: { why: "risk", score: 84.6, top: [{ k: "write_burst", w: 20 }] },
        created_at: "2026-11-24T14:00:00Z", expires_at: "2026-11-27T14:00:00Z", created_by: "shield" },
      { id: 8, entity_type: "ip", entity_id: "d:abc", action: "block", reason: {}, created_by: U },
      { id: "9", entity_type: "user", action: "pause" }, { id: 10, entity_type: "planet", action: "pause" }, { id: 11, entity_type: "user", action: "nuke" }, null
    ],
    pending: [
      { kind: "spot", hold: "pending", id: 3, user_id: U, created_at: "2026-11-24T14:00:00Z", summary: "Fontaine du parc" },
      { kind: "review", hold: "shadow", id: 4, user_id: "not-a-uuid", summary: 5 },
      { kind: "bomb", hold: "pending", id: 5 }, { kind: "spot", hold: "forever", id: 6 }
    ],
    campaigns: [
      { id: 1, kind: "scraper", size: 0, status: "open", first_at: "2026-11-23T01:00:00Z", last_at: "2026-11-23T05:00:00Z", evidence: { events: 42 } },
      { id: 2, kind: "unknown", status: "open" }, { id: 3, kind: "shared_device", status: "maybe" }
    ],
    risk_top: [{ type: "user", id: U, score: 91, reasons: [{ k: "teleport" }] }, { type: "user", id: U, score: 300 }, { type: "planet", id: "x", score: 10 }],
    history: [{ id: 12, entity_type: "global", entity_id: "*", action: "level", reason: { level: 2, by: "admin" }, created_by: U }]
  });
  assert.equal(s.level, 2);
  assert.equal(s.until, "2026-11-24T15:00:00+00:00");
  assert.deepEqual(s.zones, [{ zone: "z123456", level: 3, until: "2026-11-24T16:00:00Z" }]);
  assert.equal(s.share, 83);
  assert.deepEqual(s.actions.map((a) => a.id), [7, 8]);
  assert.deepEqual(s.actions[0], { id: 7, entity: "user", entityId: U, action: "shadow", reason: "risk · 85 · write_burst",
                                   created_at: "2026-11-24T14:00:00Z", expires_at: "2026-11-27T14:00:00Z", by: "shield", undone: false });
  assert.equal(s.actions[1].by, "admin");
  assert.deepEqual(s.pending.map((p) => p.id), [3, 4]);
  assert.equal(s.pending[1].user, null, "a malformed member id is never shown");
  assert.equal(s.pending[1].summary, "");
  assert.deepEqual(s.campaigns, [{ id: 1, kind: "scraper", status: "open", size: 0, first_at: "2026-11-23T01:00:00Z", last_at: "2026-11-23T05:00:00Z", events: 42 }]);
  assert.deepEqual(s.risk, [{ type: "user", id: U, score: 91, why: "teleport" }]);
  assert.equal(s.history[0].reason, "L2");
  const empty = S.status(null);
  assert.deepEqual([empty.level, empty.enforce, empty.setting, empty.share, empty.actions.length, empty.pending.length], [0, "log", "log", null, 0, 0]);
  assert.equal(S.status({ level: 7 }).level, 0, "an impossible level reads as calm");
  assert.equal(S.status({ enforce_signatures: "writes" }).setting, "writes", "the setting falls back to what is in force");
});

test("securite: the launch levers (section 113): read with the server's defaults, sent as the options it allows", () => {
  assert.deepEqual([S.status(null).autoMax, S.status(null).signupIp], [3, 10]);
  assert.deepEqual([S.status({ options: { auto_max_level: 1, signup_ip_hour: 40 } }).autoMax, S.status({ options: { auto_max_level: 1, signup_ip_hour: 40 } }).signupIp], [1, 40]);
  assert.deepEqual([S.status({ options: { auto_max_level: 9, signup_ip_hour: 0 } }).autoMax, S.status({ options: { auto_max_level: 9, signup_ip_hour: 0 } }).signupIp], [3, 10]);
  const js = read("console/securite.js");
  assert.match(js, /act\("sec_admin_set_options", \{ p_patch: \{ auto_max_level: a, signup_ip_hour: s \} \}\)/);
  const sql = fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-11-28_bouclier_lancement.sql"), "utf8");
  assert.match(sql, /k = 'auto_max_level'/);
  assert.match(sql, /k = 'signup_ip_hour'/);
});

test("securite: the fields' checks, the tone, what can be undone", () => {
  assert.equal(S.intIn("60", 0, 43200), 60);
  assert.equal(S.intIn(" 0 ", 0, 43200), 0);
  assert.equal(S.intIn("-5", 0, 43200), null);
  assert.equal(S.intIn("4.5", 0, 4), null);
  assert.equal(S.intIn("99999", 1, 720), null);
  assert.equal(S.intIn("", 0, 4), null);
  assert.equal(S.uuid(" " + U.toUpperCase() + " "), U);
  assert.equal(S.uuid("1111"), null);
  assert.equal(S.uuid("'; drop table x; --"), null);
  assert.equal(S.pointId("6999999998001"), 6999999998001);
  assert.equal(S.pointId("12a"), null);
  assert.equal(S.pointId("99999999999999999"), null);
  assert.deepEqual([0, 1, 2, 3, 4].map(S.tone), ["ok", "watch", "warn", "bad", "bad"]);
  assert.equal(S.undoable({ action: "pause", undone: false }), true);
  assert.equal(S.undoable({ action: "pause", undone: true }), false);
  assert.equal(S.undoable({ action: "approve", undone: false }), false);
  assert.equal(S.reasonText(null), "");
  assert.equal(S.reasonText({ why: "campaign", campaign: 4 }), "campaign · #4");
});

test("securite: every string in the 7 languages, French with tu, Romanian with ș ț, Japanese without あなた", () => {
  const keys = (o) => Object.keys(o).sort();
  const nested = ["levels", "levelHelp", "modes", "by", "entities", "names", "kinds", "holds", "ckinds", "cstatus"];
  for (const lang of ["fr", "es", "de", "pt", "ja", "ro"]) {
    assert.deepEqual(keys(S.STRINGS[lang]), keys(S.STRINGS.en), lang);
    for (const k of nested) assert.deepEqual(keys(S.STRINGS[lang][k]), keys(S.STRINGS.en[k]), lang + "." + k);
    for (const k of Object.keys(S.STRINGS.en)) assert.equal(typeof S.STRINGS[lang][k], typeof S.STRINGS.en[k], lang + "." + k);
  }
  assert.deepEqual(keys(S.STRINGS.en.kinds), S.KINDS.slice().sort());
  assert.deepEqual(keys(S.STRINGS.en.holds), S.HOLDS.slice().sort());
  assert.deepEqual(keys(S.STRINGS.en.modes), S.MODES.slice().sort());
  assert.deepEqual(keys(S.STRINGS.en.ckinds), S.CAMPAIGNS.slice().sort());
  assert.deepEqual(keys(S.STRINGS.en.cstatus), S.CSTATUS.slice().sort());
  assert.deepEqual(keys(S.STRINGS.en.entities), S.ENTITIES.slice().sort());
  assert.deepEqual(keys(S.STRINGS.en.names), S.ACTIONS.slice().sort());
  const words = (o) => Object.values(o).map((v) => (v && typeof v === "object" ? words(v) : typeof v === "function" ? String(v("1", "2")) : String(v))).join(" ");
  const all = (lang) => words(S.STRINGS[lang]);  // the words only (keys such as "spot" are code)
  assert.doesNotMatch(all("fr"), /\b(vous|votre|vos)\b/i);
  assert.match(all("fr"), / ;| :| \?/, "French spaces before ; : ?");
  assert.doesNotMatch(all("fr"), /\S[;?!](\s|")/, "no French ; ? ! glued to the word");
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/);
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("en"), /\bspots?\b/i);
  assert.doesNotMatch(all("pt"), /\b(num|numa)\b/i);
  for (const lang of Object.keys(S.STRINGS)) {
    const T = S.STRINGS[lang];
    assert.equal(typeof T.rolled(3, 1), "string");
    assert.ok(T.share(83).includes("83"), lang);
    assert.ok(T.size(5).includes("5"), lang);
  }
});

test("securite: on the console page, after console.js, its card and its stylesheet; text never as HTML", () => {
  const html = read("console/index.html");
  assert.ok(html.includes('<section class="card hidden" id="securite"></section>'));
  assert.ok(html.indexOf('src="securite.js"') > html.indexOf('src="console.js"'));
  assert.ok(html.includes('<link rel="stylesheet" href="securite.css">'));
  const js = read("console/securite.js");
  for (const rpc of ["sec_admin_status", "sec_admin_undo", "sec_admin_set_level", "sec_admin_set_enforcement", "sec_admin_pending_decide",
                     "sec_admin_rollback", "sec_admin_rollback_point", "sec_admin_campaign_decide", "sec_admin_chain_check"]) {
    assert.match(js, new RegExp('A\\.rpc\\("' + rpc + '"|act\\("' + rpc + '"'), rpc);
  }
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(js, /confirm\(T\.confirmSiege\)/, "siege asks first");
  assert.match(js, /confirm\(T\.confirmRollback\)/, "a rollback asks first");
});

test("securite: the RPCs the card calls exist in sections 101-102 with these argument names", () => {
  const sql = fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-11-24_bouclier_core.sql"), "utf8")
            + fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-11-24_bouclier_content.sql"), "utf8");
  const sig = {
    sec_admin_undo: ["p_action_id"], sec_admin_set_level: ["p_level", "p_minutes"], sec_admin_set_enforcement: ["p_mode"],
    sec_admin_pending_decide: ["p_id", "p_approve"], sec_admin_rollback: ["p_user_id", "p_hours"], sec_admin_rollback_point: ["p_spot_id", "p_hours"],
    sec_admin_campaign_decide: ["p_id", "p_neutralize"]
  };
  const js = read("console/securite.js");
  for (const [fn, args] of Object.entries(sig)) {
    const m = sql.match(new RegExp("FUNCTION public\\." + fn + "\\(([^)]*)\\)"));
    assert.ok(m, fn + " is defined");
    for (const a of args) {
      assert.ok(m[1].includes(a), fn + " takes " + a);
      assert.ok(js.includes(a + ":"), "the card sends " + a);
    }
  }
});

// ---- The card itself, run in a tiny DOM (as builders.test.js does): what the buttons really send ----
class El {
  constructor(tag, doc) { this.tagName = tag.toUpperCase(); this.doc = doc; this.children = []; this.parentNode = null; this._text = ""; this.attrs = {}; this.on = {}; this.cls = new Set(); this.style = {}; this.id = ""; this._value = null; }
  get firstChild() { return this.children[0] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return !!n.root; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.children.push(n); return n; }
  insertBefore(n, ref) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(n); else this.children.splice(i, 0, n); return n; }
  removeChild(n) { this.children.splice(this.children.indexOf(n), 1); n.parentNode = null; return n; }
  set textContent(v) { this._text = String(v); this.children.forEach((c) => { c.parentNode = null; }); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.cls].join(" "); }
  get classList() { const s = this.cls; return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c) }; }
  get value() { if (this.tagName === "SELECT" && this._value == null) { const o = this.children.find((c) => c.attrs.selected != null || c.selected) || this.children[0]; return o ? o.value : ""; } return this._value == null ? "" : this._value; }
  set value(v) { this._value = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
  click() { return Promise.all((this.on.click || []).map((f) => f({ target: this }))); }
  focus() {}
}
const all = (e) => [e, ...e.children.flatMap(all)];
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

async function card({ owner, reveal, extra }) {
  const vm = require("node:vm");
  const doc = {}, box = new El("section", doc), on = {};
  box.root = true; box.className = "card hidden";
  Object.assign(doc, { getElementById: (id) => (id === "securite" ? box : null), createElement: (t) => new El(t, doc),
    addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); }, dispatchEvent: (e) => (on[e.type] || []).forEach((f) => f(e)) });
  const calls = [];
  const rpc = async (name, args) => {
    calls.push({ name, args: JSON.parse(JSON.stringify(args)) });
    if (name === "sec_admin_status") return { level: 1, options: { geo_block: ["KP"] }, history: [], active_actions: [], pending: [], campaigns: [], risk_top: [] };
    if (name === "sec_admin_reveal_identity") return reveal(args);
    if (extra && extra[name]) return extra[name](args);
    return { result: "ok" };
  };
  const A = { lang: "fr", rpc, admin: () => true, owner, lost() {}, showMfa() {}, freshCode: async () => "ok" };
  const ctx = vm.createContext({ document: doc, WNCAPP: A, Intl, console, setTimeout, confirm: () => true });
  vm.runInContext(read("console/securite.js"), ctx, { filename: "securite.js" });
  doc.dispatchEvent({ type: "wnc:render" });
  await settle();
  const T = S.STRINGS.fr;
  const button = (t) => all(box).find((e) => e.tagName === "BUTTON" && e.textContent === t) || null;
  const field = (label) => { const w = all(box).find((e) => e.tagName === "LABEL" && e.children[0] && e.children[0].textContent === label); return w && w.children[1]; };
  const msg = () => all(box).find((e) => e.cls.has("msg")).textContent;
  return { box, calls, T, button, field, msg };
}

test("securite: « Révéler » sends the kind picked (its select wasn't overwritten by the next section), and words a not-found", async () => {
  // Bug 2026-12-04: a second « var rk » (the « Scores les plus élevés » section) replaced the reveal's select, so
  // rk.value was undefined and every reveal stopped at « Vérifie les champs. » without calling the server.
  const c = await card({ owner: async () => true, reveal: (a) => (a.p_ref === "971" ? { result: "ok", value: "x@example.org" } : { result: "not_found" }) });
  const ref = c.field(c.T.revealRef), why = c.field(c.T.revealReason);
  ref.value = "971"; why.value = "Plainte reçue par courriel";
  await c.button(c.T.revealGo).click(); await settle();
  const sent = c.calls.filter((x) => x.name === "sec_admin_reveal_identity");
  assert.deepEqual(sent.map((x) => x.args), [{ p_kind: "partner_email", p_ref: "971", p_reason: "Plainte reçue par courriel" }]);
  assert.equal(c.msg(), c.T.done);
  assert.ok(c.box.textContent.includes("x@example.org"), "the answer shown");
  ref.value = "12"; await c.button(c.T.revealGo).click(); await settle();
  assert.equal(c.msg(), c.T.revealNone, "not_found is said as such, not « refused »");
  assert.ok(!c.box.textContent.includes("x@example.org"), "the last answer cleared");
});

test("securite: break-glass for the owner only; A.owner() is a promise, never read as a boolean", async () => {
  const own = await card({ owner: async () => true, reveal: () => ({ result: "ok" }) });
  assert.ok(own.button(own.T.breakGlass), "the owner has it");
  const co = await card({ owner: async () => false, reveal: () => ({ result: "ok" }) });
  assert.equal(co.button(co.T.breakGlass), null, "a co-admin doesn't (a pending promise was truthy: shown to everyone)");
  for (const f of fs.readdirSync(path.join(site, "console")).filter((n) => n.endsWith(".js"))) {
    assert.doesNotMatch(read("console/" + f), /&&\s*A\.owner\(\)\s*\)/, f + ": A.owner() used as a boolean");
  }
});

test("securite, section 105: fresh code re-asked, forbidden countries, identity reveal, break-glass; arguments as the SQL names them", () => {
  const js = read("console/securite.js");
  const sql = fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-11-24_bouclier_privacy_geo.sql"), "utf8");
  assert.match(js, /e\.code === "WNTOTP"/, "a WNTOTP refusal asks for a fresh code");
  assert.match(js, /A\.freshCode\(d\)/, "verified through the console's authenticator flow");
  assert.match(read("console/console.js"), /freshCode: async function \(code\)/);
  const sig = { sec_admin_set_geo: ["p_countries"], sec_admin_reveal_identity: ["p_kind", "p_ref", "p_reason"], sec_break_glass: [] };
  for (const [fn, args] of Object.entries(sig)) {
    const m = sql.match(new RegExp("FUNCTION public\\." + fn + "\\(([^)]*)\\)"));
    assert.ok(m, fn + " is defined in section 105");
    assert.match(js, new RegExp('(A\\.rpc|act)\\("' + fn + '"'), "the card calls " + fn);
    for (const a of args) { assert.ok(m[1].includes(a), fn + " takes " + a); assert.ok(js.includes(a + ":"), "the card sends " + a); }
  }
  for (const lang of Object.keys(S.STRINGS)) {
    assert.deepEqual(Object.keys(S.STRINGS[lang].revealKinds).sort(), S.REVEAL.slice().sort(), lang);
    assert.ok(S.STRINGS[lang].breakDone(2).includes("2"), lang);
    assert.ok(/HK/.test(S.STRINGS[lang].geoLead) && /TW/.test(S.STRINGS[lang].geoLead), lang + ": Hong Kong and Taiwan said to be outside the default");
  }
  assert.doesNotMatch(S.STRINGS.en.lead, /never affected/, "admins are no longer exempt");
  assert.deepEqual(S.status({ level: 0, options: { geo_block: ["KP", "RU", "CN", "bad", 7] } }).geo, ["KP", "RU", "CN"]);
});

test("securite, sections 127-128: the trap check's fields, its answer and the flagged readers, cleaned", () => {
  assert.equal(S.coord("45,50001", 90), 45.50001);
  assert.equal(S.coord(" -73.5 ", 180), -73.5);
  assert.equal(S.coord("91", 90), null);
  assert.equal(S.coord("1e3", 180), null);
  assert.equal(S.coord("", 90), null);
  const m = S.trapMatches({ result: "ok", matches: [
    { kind: "personal", id: 5951124823438, name: "Fontaine Belvasquil", distance_m: 6.8, reader: "u:" + U, who: "Robin", net: null,
      first_day: "2026-12-01", last_day: "2026-12-09", suspects: [] },
    { kind: "shared", id: 5933190370957, name: "Fontaine Ondine Vasseret", distance_m: 0.4, suspects: [{ reader: "i:abcdef0123456789", who: "abcdef01" }, null, { who: "x" }] },
    { kind: "guess", id: 1 }, null] });
  assert.deepEqual(m.map((x) => x.kind), ["personal", "shared"]);
  assert.deepEqual(m[0], { kind: "personal", id: 5951124823438, name: "Fontaine Belvasquil", dist: 6.8, reader: "u:" + U, who: "Robin", net: null,
                           first: "2026-12-01", last: "2026-12-09", suspects: [] });
  assert.deepEqual(m[1].suspects, [{ reader: "i:abcdef0123456789", who: "abcdef01" }]);
  const f = S.scrapeFlags({ result: "ok", flags: [
    { reader: "u:" + U, who: "Robin", day: "2026-12-10", score: 70, reasons: ["volume", "sweep", "nope"], slowed: 2, traps: 4, verdict: null },
    { reader: "i:0123456789abcdef", day: "2026-12-10", score: 55, reasons: [], verdict: "human" },
    { reader: "x:1", day: "2026-12-10", score: 70 }, { reader: "u:" + U, day: "today", score: 70 }, { reader: "u:" + U, day: "2026-12-10", score: 900 }] });
  assert.equal(f.length, 2);
  assert.deepEqual(f[0], { reader: "u:" + U, who: "Robin", day: "2026-12-10", score: 70, reasons: ["volume", "sweep"], slowed: 2, traps: 4, verdict: null });
  assert.equal(f[1].verdict, "human");
  assert.deepEqual(Object.keys(S.STRINGS.en.cp.kinds).sort(), S.MATCH_KINDS.slice().sort());
  assert.deepEqual(Object.keys(S.STRINGS.en.cp.reasons).sort(), S.REASONS.slice().sort());
});

test("securite, sections 127-128: their words in the 7 languages, the same keys everywhere", () => {
  const keys = (o) => Object.keys(o).sort();
  for (const lang of ["fr", "es", "de", "pt", "ja", "ro"]) {
    const cp = S.STRINGS[lang].cp, en = S.STRINGS.en.cp;
    assert.deepEqual(keys(cp), keys(en), lang);
    for (const k of ["kinds", "reasons", "verdicts", "readerKinds"]) assert.deepEqual(keys(cp[k]), keys(en[k]), lang + "." + k);
    for (const k of Object.keys(en)) assert.equal(typeof cp[k], typeof en[k], lang + "." + k);
  }
  for (const lang of Object.keys(S.STRINGS)) {
    const cp = S.STRINGS[lang].cp;
    for (const n of [1, 2, 21, 100]) {
      assert.ok(cp.slowed(String(n), n).includes(String(n)), lang + " slowed " + n);
      assert.ok(cp.trapsN(String(n), n).includes(String(n)), lang + " traps " + n);
    }
    assert.ok(cp.dist("7").includes("7") && cp.by("Robin").includes("Robin") && cp.days("1 déc.", "9 déc.").includes("9 déc."), lang);
  }
  assert.equal(S.STRINGS.ro.cp.slowed("21", 21), "încetinit 21 de ori");
  assert.equal(S.STRINGS.ro.cp.slowed("1", 1), "încetinit 1 dată");
  assert.equal(S.STRINGS.en.cp.trapsN("1", 1), "1 personal trap");
});

test("securite, sections 127-128: the card calls admin_trap_whois, scrape_admin_flags and scrape_admin_review as the SQL names their arguments", () => {
  const sql = fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-12-10_traps_personal.sql"), "utf8")
            + fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-12-10_scrape_watch.sql"), "utf8");
  const js = read("console/securite.js");
  for (const [fn, args] of Object.entries({ admin_trap_whois: ["p_lat", "p_lon", "p_name", "p_id"], scrape_admin_flags: ["p_days"],
                                            scrape_admin_review: ["p_reader", "p_day", "p_verdict"] })) {
    const m = sql.match(new RegExp("FUNCTION public\\." + fn + "\\(([^)]*)\\)"));
    assert.ok(m, fn + " is defined");
    for (const a of args) {
      assert.ok(m[1].includes(a), fn + " takes " + a);
      assert.ok(js.includes(a + ":"), "the card sends " + a);
    }
    assert.match(js, new RegExp('A\\.rpc\\("' + fn + '"|act\\("' + fn + '"'), fn);
  }
});

test("securite, sections 127-128: a suspect point checked by what was typed, who got it shown; the owner's word on a flagged reader", async () => {
  const flag = { reader: "u:" + U, who: "Robin", day: "2026-12-10", score: 70, reasons: ["volume", "sweep"], slowed: 2, traps: 4, verdict: null };
  const whois = { result: "ok", matches: [{ kind: "personal", id: 5951124823438, name: "Fontaine Belvasquil", distance_m: 6.8, reader: "u:" + U, who: "Robin",
                                            first_day: "2026-12-01", last_day: "2026-12-09", suspects: [] }] };
  const c = await card({ owner: async () => false, reveal: async () => ({ result: "ok" }),
                         extra: { scrape_admin_flags: async () => ({ result: "ok", flags: [flag] }), admin_trap_whois: async () => whois } });
  const { T } = c;
  assert.ok(c.box.textContent.includes(T.cp.readerKinds.u + " Robin · 11111111"), "the flagged member, by name");
  assert.ok(c.box.textContent.includes(T.cp.reasons.volume) && c.box.textContent.includes(T.cp.slowed("2", 2)), "its reasons and slowdowns");
  c.field(T.cp.lat).value = "45,50001";
  c.field(T.cp.lon).value = "-73.5";
  c.field(T.cp.name).value = "Fontaine Belvasquil";
  await c.button(T.cp.find).click();
  await settle();
  assert.deepEqual(c.calls.find((x) => x.name === "admin_trap_whois").args, { p_lat: 45.50001, p_lon: -73.5, p_name: "Fontaine Belvasquil", p_id: null });
  assert.ok(c.box.textContent.includes(T.cp.by(T.cp.readerKinds.u + " Robin · 11111111")), "who received it");
  assert.ok(c.box.textContent.includes(T.cp.kinds.personal + " · Fontaine Belvasquil"));
  c.field(T.cp.lon).value = "";
  const before = c.calls.length;
  await c.button(T.cp.find).click();
  assert.equal(c.calls.length, before, "a latitude without its longitude goes nowhere");
  assert.equal(c.msg(), T.badInput);
  await c.button(T.cp.human).click();
  await settle();
  assert.deepEqual(c.calls.find((x) => x.name === "scrape_admin_review").args, { p_reader: "u:" + U, p_day: "2026-12-10", p_verdict: "human" });
});

test("securite, section 131: admin_read_levels's answer cleaned (days, reasons, the phones' mix, the edge, the decoy's readers)", () => {
  const r = S.readLevels({ result: "ok", mode: "observe",
    stats: [{ day: "2026-12-15", kind: "area", who: "member", device: "attested", level: "precise", reason: "near", reads: 90 },
            { day: "2026-12-15", kind: "area", who: "guest", device: "unsigned", level: "approx", reason: "no_hint", reads: 8 },
            { day: "2026-12-15", kind: "card", who: "web", device: "unsigned", level: "approx", reason: "over_taps", reads: 2 },
            { day: "2026-12-14", kind: "area", who: "member", device: "iphone", level: "precise", reason: "saved", reads: 5 },
            { day: "2026-12-14", kind: "area", who: "member", device: "nope", level: "approx", reason: "far", reads: 3 },
            { day: "x", reads: 1 }, null],
    events: [{ day: "2026-12-15", kind: "tripwire_hit", n: 2 }, { day: "2026-12-15", kind: "other", n: 9 }],
    tripwires: [{ reader: "i:0123456789abcdef", who: "0123456789", day: "2026-12-15", units: 0 }, { reader: "x:1", day: "2026-12-15" }] });
  assert.equal(r.mode, "observe");
  assert.deepEqual(r.days.map((d) => [d.day, d.reads, d.approx]), [["2026-12-15", 100, 10], ["2026-12-14", 5, 0]]);
  assert.deepEqual(r.days[0].reasons, { no_hint: 8, over_taps: 2 });
  assert.deepEqual(r.devices, { attested: 90, unsigned: 10, iphone: 5 });
  assert.deepEqual(r.events, [{ day: "2026-12-15", kind: "tripwire_hit", n: 2 }]);
  assert.deepEqual(r.trips, [{ reader: "i:0123456789abcdef", who: "0123456789", day: "2026-12-15" }]);
  assert.equal(S.readLevels({ mode: "drop table" }).mode, "observe");
  for (const lang of Object.keys(S.STRINGS)) {
    const lv = S.STRINGS[lang].lv;
    assert.deepEqual(Object.keys(lv.reasons).sort(), S.LV_REASONS.slice().sort(), lang);
    assert.deepEqual(Object.keys(lv.devices).sort(), S.LV_DEVICES.slice().sort(), lang);
    assert.deepEqual(Object.keys(lv.modes).sort(), ["enforce", "observe", "off"], lang);
    assert.ok(S.STRINGS[lang].cp.reasons.tripwire && S.STRINGS[lang].cp.reasons.teleport, lang);
  }
  const sql = fs.readFileSync(path.join(site, "..", "docs", "migrations", "2026-12-11_niveaux.sql"), "utf8");
  for (const k of S.LV_REASONS.concat(S.LV_DEVICES)) assert.ok(sql.includes("'" + k + "'"), "the SQL counts " + k);
  assert.match(sql, /FUNCTION public\.admin_read_levels\(p_days INTEGER/);
  assert.match(read("console/securite.js"), /A\.rpc\("admin_read_levels", \{ p_days: 14 \}\)/);
});

test("securite, section 131: the card shows the day's share, the phones, the decoys; nothing when the section isn't there", async () => {
  const levels = { result: "ok", mode: "observe",
    stats: [{ day: "2026-12-15", kind: "area", who: "member", device: "attested", level: "approx", reason: "no_hint", reads: 3 },
            { day: "2026-12-15", kind: "area", who: "member", device: "attested", level: "precise", reason: "near", reads: 1 }],
    events: [{ day: "2026-12-15", kind: "tile_budget_over", n: 4 }],
    tripwires: [{ reader: "u:" + U, who: "Robin", day: "2026-12-15", units: 0 }] };
  const c = await card({ owner: async () => false, reveal: async () => ({ result: "ok" }), extra: { admin_read_levels: async () => levels } });
  const { T } = c, text = c.box.textContent;
  assert.ok(text.includes(T.lv.title) && text.includes(T.lv.modes.observe), "the card and its mode");
  assert.ok(text.includes(T.lv.reasons.no_hint + " 3") && text.includes(T.lv.reads + T.colon + "4"), "the day's reads and why");
  assert.ok(text.includes(T.lv.tileOver + T.colon + "4"), "the edge's tile budgets");
  assert.ok(text.includes(T.cp.readerKinds.u + " Robin · 11111111"), "the decoy's reader, by name");
  const none = await card({ owner: async () => false, reveal: async () => ({ result: "ok" }),
                            extra: { admin_read_levels: async () => { throw Object.assign(new Error("x"), { status: 404 }); } } });
  assert.ok(none.box.textContent.includes(none.T.lv.notYet), "before section 131: said so, the rest of the card still there");
});
