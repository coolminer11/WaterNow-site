// node --test site/assets/console-robot.test.js : the sources' lines and the « Sources » card in « Aujourd'hui »
// (site/console/robot.js, section 137): the rows cleaned, what each line says and offers, the automatic actions' lines,
// the card, the 7 languages, the page's wiring, and the SQL's and the Worker's promises (10 a week, undoable, its own cap).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../console/robot.js");
const D = require("../console/aujourdhui.js");
const { LANGS } = require("./spot-params.js");

const root = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
const F = R.STRINGS.fr;
const cx = { nf: (n) => String(n), day: (d) => d, month: (m) => m, name: (k) => k, country: (c) => ({ FR: "France", AU: "Australie" })[c] || c, time: () => "16 déc., 03:20" };
const rows = [
  { id: 61, kind: "source_down", subject: "lists:upperhutt", level: 2, state: "open", since: "2026-12-08",
    facts: { set: "lists", id: "upperhutt", name: "Upper Hutt", country: "NZ", status: "failed", class: "timeout", error: "Connect timed out\u0007",
             down: "2026-12-08", ok_day: "2026-12-07", rows: 0, prev: 41 } },
  { id: 62, kind: "source_down", subject: "lists:brimbank", level: 1, state: "open", facts: { set: "lists", id: "brimbank", name: "Brimbank", status: "kept", class: "nope" } },
  { id: 63, kind: "source_down", subject: "run:lists", level: 2, state: "open", facts: { set: "lists", run: true, error: "places fell by 40 %" } },
  { id: 64, kind: "source_found", subject: "cand:7", level: 1, state: "open",
    facts: { cand: 7, title: "Toilettes publiques", portal: "data-gouv-fr", url: "https://www.data.gouv.fr/datasets/x", kind: "toilets",
             publisher: "Dijon métropole", country: "FR", licence: "Licence Ouverte 2.0", rows: 54, reasons: ["week_full", "BAD CODE"], addable: true, ai: 0.9, score: 9 } },
  { id: 65, kind: "source_found", subject: "cand:8", level: 1, state: "open",
    facts: { cand: 8, title: "Public Toilet Map", portal: "arcgis", url: "javascript:alert(1)", kind: "toilets", country: "AU", rows: 2000, more: true,
             reasons: ["licence_unknown", "not_official"], addable: false } },
];
const auto = [
  { id: 34, kind: "source_found", subject: "cand:5", state: "closed", auto: "added", facts: { title: "Trinkbrunnen", licence: "CC BY 4.0", auto: true } },
  { id: 33, kind: "source_fixed", subject: "lists:hamilton", state: "closed", auto: "repaired", facts: { set: "lists", id: "hamilton", name: "Hamilton", fix: "csv → geojson" } },
  { id: 32, kind: "source_down", subject: "lists:paris", state: "closed", auto: "resolved", facts: { set: "lists", id: "paris", name: "Paris" } },
  { id: 31, kind: "source_down", subject: "lists:gone", state: "closed", auto: "expired", facts: { set: "lists", id: "gone", name: "Gone" } },
];
const sources = {
  sets: [{ set: "lists", built: "2026-12-16T03:20:00Z", published: true, counts: { ok: 401, unchanged: 318, kept: 9, failed: 14, new: 6 }, down: 23, total: 748 },
         { set: "world", built: "2026-12-13T05:20:00Z", published: false, reason: "elements fell by 40 %", counts: { ok: 5 }, total: 8 },
         { set: "evil", built: "x" }],
  runs: [{ set: "lists", built: "2026-12-16T03:20:00Z", published: true, failed: 14, kept: 9 }, { set: "lists", built: "nope" }],
  robot: { mode: "observe", live: true, week: 3, max: 10, waiting: 12, searches: 214, found: 37, checked: 25, neurons: 41.4, cap: 1000,
           sources: [{ item: 34, name: "Trinkbrunnen", country: "AT", kind: "water", status: "added", auto: true, built: "new", rows: 212 }, { item: -1 }] },
};
const data = D.clean({ items: rows, auto, queues: { held: 0, campaigns: 0 }, ai: {}, sources });
const byId = (id) => data.items.find((i) => i.id === id);

test("the rows cleaned: control characters, unknown classes and codes, non-https links dropped", () => {
  const down = byId(61).r;
  assert.equal(down.error, "Connect timed out ");
  assert.equal(down.cls, "timeout");
  assert.equal(byId(62).r.cls, null);
  assert.deepEqual(byId(64).r.reasons, ["week_full"]);
  assert.equal(byId(64).r.url, "https://www.data.gouv.fr/datasets/x");
  assert.equal(byId(65).r.url, null, "only an https page is linked");
  assert.equal(data.auto.length, 4);
});

test("what each line says and offers (French)", () => {
  let w = D.words(D.STRINGS.fr, byId(61), cx);
  assert.equal(w.title, "Source non lue : Upper Hutt");
  assert.deepEqual(w.why, ["le serveur n'a pas répondu à temps", "plus rien d'elle sur la carte pour l'instant", "dernière lecture le 2026-12-07"]);
  assert.deepEqual([w.primary, w.more], ["see", ["ignore"]]);
  w = D.words(D.STRINGS.fr, byId(62), cx);
  assert.equal(w.title, "Source sur sa dernière copie : Brimbank");
  assert.ok(w.why.includes("jamais lue encore"));
  w = D.words(D.STRINGS.fr, byId(63), cx);
  assert.equal(w.title, "Dernière construction des listes officielles non publiée");
  assert.deepEqual(w.why, ["places fell by 40 %", "la carte garde la construction d'avant"]);
  w = D.words(D.STRINGS.fr, byId(64), cx);
  assert.equal(w.title, "Nouvelle source trouvée : Toilettes publiques");
  assert.equal(w.why[0], "toilettes publiques · Licence Ouverte 2.0 · Dijon métropole, France");
  assert.ok(w.why.includes("54 lignes vérifiées"));
  assert.ok(w.why.includes("les 10 ajouts automatiques de la semaine sont faits"));
  assert.deepEqual([w.primary, w.labels.approve, w.more], ["approve", "Ajouter", ["see", "ignore"]]);
  w = D.words(D.STRINGS.fr, byId(65), cx);
  assert.deepEqual([w.primary, w.more], ["see", ["ignore"]], "not addable: no « Ajouter »");
  assert.ok(w.why.includes("au moins 2000 lignes vérifiées"));
  assert.ok(w.why.includes("licence hors de la liste blanche : à vérifier"));
});

test("the automatic actions: added (undoable), repaired (nothing to undo), back, gone", () => {
  const lines = data.auto.map((i) => D.autoLine(D.STRINGS.fr, i, cx));
  assert.deepEqual(lines, ["Trinkbrunnen : ajoutée par le robot (CC BY 4.0)", "Hamilton : lue grâce à l'autoréparation (csv → geojson)",
                           "Paris : lue de nouveau, alerte fermée", "Gone : n'est plus dans la construction, alerte fermée"]);
  assert.deepEqual(data.auto.map((i) => R.undoable(i)), [true, false, true, true]);
});

test("the day in one sentence gets the sources' part; Romanian « de » from 20", () => {
  assert.deepEqual(R.sumParts(F, data.items, cx), ["3 sources non lues", "2 nouvelles sources à examiner"]);
  assert.deepEqual(R.sumParts(R.STRINGS.en, [byId(61)], cx), ["1 source not read"]);
  assert.equal(R.STRINGS.ro.sumDown("21", 21), "21 de surse necitite");
  assert.match(read("site/console/aujourdhui.js"), /concat\(RB\.sumParts\(S\.r, data\.items, cx\)\)\.join\(S\.g\.sep\)/);
});

test("the card: each set's counts and its build, a run not published, the robot's week and mode; bad rows dropped", () => {
  const c = data.sources;
  assert.deepEqual(c.sets.map((s) => s.set), ["lists", "world"]);
  assert.equal(R.setLine(F, c.sets[0], cx), "748 sources : 725 à jour, 9 sur leur dernière copie, 14 non lues · construite le 16 déc., 03:20");
  assert.match(R.setLine(F, c.sets[1], cx), /non publiée : elements fell by 40 %$/);
  assert.equal(c.runs.length, 1);
  assert.deepEqual(R.robotLines(F, c.robot, cx), ["3 ajouts automatiques sur 10 cette semaine · 12 propositions en attente",
    "cette semaine : 214 recherches, 37 trouvailles, 25 vérifiées", "modèle : 41 neurones sur 1000 aujourd'hui (sa propre limite)",
    "observation seulement : il propose, n'ajoute rien"]);
  assert.equal(c.robot.sources.length, 1);
  assert.equal(R.card(null), null);
  assert.deepEqual(R.card({}), { sets: [], runs: [], robot: null });
});

test("the words in 7 languages: every key, the same shapes; French tu, Spanish tú, German du, Romanian ș ț, no あなた, pt-BR, US English", () => {
  const en = R.STRINGS.en, keys = Object.keys(en);
  const nested = ["set", "cls", "kind", "r", "toast", "mode"];
  assert.ok(keys.length >= 50, keys.length + " keys");
  for (const l of LANGS) {
    const S = R.STRINGS[l];
    for (const k of keys) assert.equal(typeof S[k], typeof en[k], l + "." + k);
    for (const n of nested) for (const k of Object.keys(en[n])) assert.equal(typeof S[n][k], "string", l + "." + n + "." + k);
    assert.equal(D.STRINGS[l].r, S, l + ": aujourdhui.js carries them");
  }
  // Every reason the Worker can give has words.
  const worker = read("cloudflare/api-edge/robot.js");
  for (const m of worker.matchAll(/reasons\.push\("([a-z_]+)"\)|done\("(?:offer|reject|retry)", \["([a-z_]+)"/g)) {
    const code = m[1] || m[2];
    if (["unreachable", "few_rows", "too_many", "bad_coords", "too_wide", "kind_other", "unreadable", "robots", "licence_not_open"].includes(code)) continue; // rejections: never on the page
    assert.ok(code in en.r, "a reason the robot gives has words: " + code);
  }
  for (const code of ["week_full", "observe", "entry"]) assert.ok(code in en.r, "a reason the database adds: " + code);
  const all = (l) => JSON.stringify(R.STRINGS[l], (k, v) => (typeof v === "function" ? v("X", "Y", 21) : v));
  assert.doesNotMatch(all("fr"), /\bvous\b|\bvotre\b|\bvos\b|e-mail/);
  assert.match(all("fr"), / : /);
  assert.doesNotMatch(all("fr"), /[^ ]:\s/, "no French colon without its space");
  assert.doesNotMatch(all("de"), /\bSie\b|\bIhr\b|\bIhnen\b/);
  assert.match(all("ro"), /[șț]/);
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/);
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("pt"), /\bnum\b|\bnuma\b/);
  assert.doesNotMatch(all("es"), /\busted\b/i);
  assert.doesNotMatch(all("en"), /\bspots?\b/i);
});

test("the page: robot.js between gardes.js and aujourdhui.js, text only, links to https pages in a new tab without a referrer", () => {
  const html = read("site/console/index.html"), js = read("site/console/robot.js"), css = read("site/console/aujourdhui.css");
  const at = (s) => html.indexOf('<script src="' + s + '"></script>');
  assert.ok(at("gardes.js") > 0 && at("gardes.js") < at("robot.js") && at("robot.js") < at("aujourdhui.js"));
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setAttribute\("style"/);
  assert.match(js, /a\.href = r\.url; a\.target = "_blank"; a\.rel = "noopener noreferrer";/);
  assert.match(js, /function https\(v\) \{ return typeof v === "string" && \/\^https:/);
  for (const k of ["source_down", "source_found", "source_fixed"]) assert.match(css, new RegExp("\\.td-item\\.k-" + k + " \\{"), k + " has its icon and tone");
  assert.match(css, /\.rb-sources > summary \{[^}]*min-height: 48px/, "48 dp targets");
  assert.match(read("site/console/aujourdhui.js"), /RB\.cardNode\(S\.r, data\.sources, cx, function \(id, b\) \{ act\(\{ id: id, kind: "source_found", r: \{\} \}, "undo", b\); \}\)/);
});

test("section 137 and the robot: 10 a week, undoable, its own counter and cap, the Worker's calls for the service role only", () => {
  const sql = read("docs/migrations/2026-12-16_sources.sql"), tests = read("docs/migrations/2026-12-16_sources_tests.sql");
  assert.match(sql, /^-- Section 137/);
  assert.doesNotMatch(sql, /DELETE FROM public\./, "nothing members made is deleted");
  assert.match(sql, /WHERE x\.auto_at >= private\.source_week_start\(\)\) >= 10 THEN\n\s+v := 'offer'; reasons := reasons \|\| '\["week_full"\]'::jsonb;/);
  assert.match(sql, /PERFORM private\.require_power\('switches', true\);/, "adding or removing a source: the power « switches »");
  assert.match(sql, /IF r\.kind IN \('source_found', 'source_fixed'\) THEN\n\s+RETURN private\.source_act\(r, p_action, me\);/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.source_health_ingest\(TEXT, JSONB\), public\.source_found\(JSONB, JSONB\), public\.source_take\(INTEGER\),\n\s+public\.source_checked\(JSONB, REAL, INTEGER, INTEGER\), public\.source_extras\(\) TO service_role;/);
  // The guards' code is untouched in the copy (section 136's own power check, every action).
  assert.match(sql, /WHEN 'bugs' THEN 'insights' ELSE 'switches' END, true\);/);
  assert.match(sql, /'sources', private\.source_card\(\)\);/);
  assert.match(tests, /RAISE EXCEPTION 'SOURCES_TESTS_OK \(rolled back\): % checks'/);
  const worker = read("cloudflare/api-edge/robot.js"), toml = read("cloudflare/api-edge/wrangler.toml");
  assert.match(worker, /export const COUNTER = "ai-neurons-discover";/);
  assert.match(worker, /if \(!\(await garde\.take\(env, COUNTER, cap\(env\), ESTIMATE, now\)\)\) return null;/, "counted before the call, on its own counter");
  assert.match(toml, /^DISCOVER_AI_NEURONS_PER_DAY = "1000"$/m);
  assert.match(toml, /^GUARD_AI_NEURONS_PER_DAY = "8000"$/m, "with the guards' 8,000: under the free 10,000");
  assert.match(toml, /\[\[r2_buckets\]\]\nbinding = "BUCKET"\nbucket_name = "waternow-tiles"/);
  assert.match(worker, /await env\.BUCKET\.put\(EXTRAS, /);
  assert.equal((worker.match(/BUCKET\.put\(/g) || []).length, 1, "the one key it writes");
});
