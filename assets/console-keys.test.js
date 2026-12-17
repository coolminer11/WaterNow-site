// node --test site/assets/console-keys.test.js : the console's security keys (docs/work/console-blindee-2026-12-15.md).
// What the browser is asked (a hardware key, its PIN, ES256 or EdDSA, no attestation, never the email), what goes to
// the Worker, the browser's refusals told apart, and section 133's list of gated RPCs against the console's scripts:
// a console RPC must be gated, or be one the apps call too (kept on aal2), or be a key RPC itself.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("../console/core.js");
const { STRINGS, LANGS } = require("../console/i18n.js");

const root = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const begin = { result: "ok", challenge: Buffer.alloc(32, 9).toString("base64url"), user: Buffer.alloc(16, 1).toString("base64url"),
                keys: [Buffer.alloc(48, 2).toString("base64url"), "not a key!", 5], timeout: 120000 };

test("a sign-in asks for this member's keys, with their PIN or fingerprint, on the console's own hostname", () => {
  const o = C.keyGet(begin, "wnc-3f9a1c.pages.dev");
  assert.deepEqual([...o.challenge], [...Buffer.alloc(32, 9)]);
  assert.equal(o.rpId, "wnc-3f9a1c.pages.dev");
  assert.equal(o.userVerification, "required");
  assert.equal(o.allowCredentials.length, 1, "only well-formed ids");
  assert.deepEqual([...o.allowCredentials[0].id], [...Buffer.alloc(48, 2)]);
  assert.equal(o.timeout, 120000);
});

test("a new key: a hardware key (no passkey kept on it), PIN required, ES256 then EdDSA, no attestation, never the email", () => {
  const o = C.keyCreate(begin, "wnc-3f9a1c.pages.dev");
  assert.deepEqual(o.rp, { id: "wnc-3f9a1c.pages.dev", name: "WaterNow Statistics" });
  assert.deepEqual(o.pubKeyCredParams.map((p) => p.alg), [-7, -8]);
  assert.equal(o.attestation, "none");
  assert.deepEqual(o.authenticatorSelection, { authenticatorAttachment: "cross-platform", residentKey: "discouraged", requireResidentKey: false, userVerification: "required" });
  assert.equal(o.excludeCredentials.length, 1, "a key already registered isn't registered twice");
  assert.deepEqual([...o.user.id], [...Buffer.alloc(16, 1)]);
  assert.doesNotMatch(JSON.stringify([o.user.name, o.user.displayName]), /@/, "the key's label is never the email");
});

test("the browser's answer goes to the Worker as base64url, nothing else", () => {
  const buf = (n, v) => new Uint8Array(n).fill(v).buffer;
  const view = new Uint8Array([0, 250, 251, 252, 253]).subarray(1);
  const j = C.keyJson({ id: "x", type: "public-key", rawId: buf(20, 4), getClientExtensionResults: () => ({ secret: 1 }),
                        response: { clientDataJSON: buf(10, 5), attestationObject: view } });
  assert.deepEqual(j, { id: "x", rawId: Buffer.alloc(20, 4).toString("base64url"), type: "public-key",
                        response: { clientDataJSON: Buffer.alloc(10, 5).toString("base64url"), attestationObject: "-vv8_Q" } });
  assert.equal(C.bytesB64u(C.b64uBytes("-_8AAQ")), "-_8AAQ");
});

test("the browser's refusals told apart: cancelled, the key never touched, already registered, no key support", () => {
  const e = (name) => Object.assign(new Error(name), { name });
  assert.equal(C.keyError(e("NotAllowedError"), 4000, 120000), "cancelled");
  assert.equal(C.keyError(e("NotAllowedError"), 119500, 120000), "timeout");
  assert.equal(C.keyError(e("AbortError"), 10, 120000), "cancelled");
  assert.equal(C.keyError(e("InvalidStateError"), 10, 120000), "exists");
  assert.equal(C.keyError(e("SecurityError"), 10, 120000), "unsupported");
  assert.equal(C.keyError(e("NotSupportedError"), 10, 120000), "unsupported");
  assert.equal(C.keyError(e("UnknownError"), 10, 120000), "failed");
  assert.equal(C.keyError(null, 10, 120000), "failed");
});

// The six shield RPCs the Android and iPhone admin tools call too (shared/src/commonMain/kotlin/com/example/shield/ShieldApi.kt):
// gating them would lock the apps out (they have no WebAuthn). They stay on aal2 (set_level and undo on a fresh code).
const SHARED = ["sec_admin_status", "sec_admin_set_level", "sec_admin_undo", "sec_admin_rollback", "sec_admin_campaign_decide", "sec_admin_pending_decide"];
const KEY_RPCS = ["console_keys", "console_key_begin", "console_key_enroll", "console_key_rename", "console_key_remove"];

test("section 133 gates every RPC the console calls, but the apps' six and the key RPCs themselves", () => {
  // Section 133's list, and the RPCs later sections added to it (135: « Aujourd'hui »).
  const list = ["2026-12-15_console_cles.sql", "2026-12-15_aujourdhui.sql"]
    .map((f) => /INSERT INTO private\.console_rpcs \(name, step_up\) VALUES([\s\S]+?)ON CONFLICT/.exec(read("docs/migrations/" + f))[1]).join(",");
  const gated = new Map([...list.matchAll(/\('([a-z0-9_]+)', (true|false)\)/g)].map((m) => [m[1], m[2] === "true"]));
  const dir = path.join(root, "site", "console");
  const called = new Set();
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    for (const m of fs.readFileSync(path.join(dir, f), "utf8").matchAll(/"((?:stats|sec|admin|scrape|commons|racines|fetes|shop|closure|console)_[a-z0-9_]+)"/g)) called.add(m[1]);
  }
  // Strings that aren't RPCs: response codes and keys
  for (const s of ["admin_invite"]) called.delete(s);
  for (const fn of called) {
    if (SHARED.includes(fn) || KEY_RPCS.includes(fn)) continue;
    assert.ok(gated.has(fn), fn + " is called by the console but not in section 133's list (private.console_rpcs)");
  }
  for (const fn of SHARED) {
    assert.ok(!gated.has(fn), fn + ": the apps call it, it must stay out");
    assert.match(read("shared/src/commonMain/kotlin/com/example/shield/ShieldApi.kt"), new RegExp('"' + fn + '"'), fn + " is still the apps'");
  }
  for (const fn of gated.keys()) assert.ok(called.has(fn), fn + " is listed but the console never calls it");
  const stepUp = [...gated].filter(([, s]) => s).map(([n]) => n).sort();
  assert.deepEqual(stepUp, ["admin_trap_whois", "sec_admin_reveal_identity", "sec_admin_set_enforcement", "sec_admin_set_geo", "sec_admin_set_options",
    "sec_break_glass", "sec_evidence_close", "sec_evidence_custody", "sec_evidence_incidents", "sec_evidence_items", "sec_evidence_start", "sec_evidence_verify"],
    "identities, evidence, the shield's switches and break-glass want a fresh key");
});

test("the keys' words in 7 languages: French tu, Spanish tú, German du, Romanian ș ț, no あなた, pt-BR without num/numa", () => {
  const keys = Object.keys(STRINGS.en).filter((k) => /^(key|keys|step)[A-Z]/.test(k));
  assert.ok(keys.length >= 45, keys.length + " strings");
  for (const l of LANGS) for (const k of keys) assert.ok(STRINGS[l][k], l + "." + k);
  const all = (l) => keys.map((k) => (typeof STRINGS[l][k] === "function" ? STRINGS[l][k]("X") : STRINGS[l][k])).join(" ");
  assert.doesNotMatch(all("fr"), /\bvous\b|\bvotre\b|e-mail/);
  assert.match(all("fr"), /\bta clé /);
  assert.match(all("es"), /\btu llave /);
  assert.doesNotMatch(all("de"), /\bSie\b|\bIhr/);
  assert.match(all("ro"), /[șț]/);
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/);
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("pt"), /\bnum\b|\bnuma\b/);
  assert.doesNotMatch(all("en"), /\bspot\b/i);
  for (const l of LANGS) assert.ok(STRINGS[l].keysRemoveAsk("YubiKey A").includes("YubiKey A"), l);
});

test("the key card and the prompt: text only, keyboard and screen reader, CSP unchanged but the API Worker", () => {
  const cles = read("site/console/cles.js"), js = read("site/console/console.js"), html = read("site/console/index.html");
  assert.doesNotMatch(cles + js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  assert.match(js, /role", "dialog"/);
  assert.match(js, /aria-labelledby", "kpTitle"/);
  assert.match(cles, /setAttribute\("role", "status"\)/, "results read out");
  assert.ok(html.indexOf('src="cles.js"') > html.indexOf('src="console.js"') && html.indexOf('id="cles"') < html.indexOf('id="securite"'), "the card first in Sécurité");
  assert.match(html, /<meta name="wn-keys" content="">/, "off in the source: the private build turns it on");
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.match(csp, /connect-src 'self' https:\/\/pkqsvlbiznrqxfckaxll\.supabase\.co https:\/\/waternow-api\.waternow\.workers\.dev /);
  assert.match(read("site/console/cles.css"), /\.touching \.keyart span \{ animation:/, "the pulse (stopped by console.css under reduced motion)");
  assert.match(read("site/console/cats.js"), /ids: \["cles", "securite", "preuves"\]/);
});
