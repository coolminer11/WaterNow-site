// node --test site/assets/console-today.test.js : « Aujourd'hui » and the search (site/console/aujourdhui.js, section 135):
// the answer cleaned, the order (at most 5 now), what each row says and offers, the cities' lists and their floor, the
// search's matching, the 7 languages, the page's wiring, and the SQL's promises (it only reads what members see).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../console/aujourdhui.js");
const C = require("../console/core.js");
const { STRINGS: CONSOLE } = require("../console/i18n.js");
const { LANGS } = require("./spot-params.js");

const root = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
const S = D.STRINGS.fr, T = CONSOLE.fr;
const cx = { nf: (n) => String(n), day: (d) => d, month: (m) => m, name: (k) => k };
const spot = (id, orgs, extra) => ({ id, name: "Parc " + id, type: "FOUNTAIN", lat: 46.8, lon: -71.2, orgs, ...extra });
const answer = {
  items: [
    { id: 1, kind: "broken", subject: "spot:11", level: 2, state: "open", since: "2026-12-15", spot: spot(11, [3]),
      facts: { signals: ["refills", "reports"], recent: 0, expected: 18.4, people: 11, last_status: "not_working", last_day: "2026-12-13" } },
    { id: 2, kind: "change", subject: "org:3", level: 2, state: "open", since: "2026-12-15", org: { id: 3, name: "Ville de Québec" },
      facts: { dir: "up", observed: 64, expected: 31.5, z: 4.6, seasonal: true, people: 22 } },
    { id: 3, kind: "broken", subject: "spot:12", level: 1, state: "open", since: "2026-12-14", spot: spot(12, [3]), facts: { signals: ["flag"] } },
    { id: 4, kind: "next_fountain", subject: "week:2026-W51", level: 1, state: "open", since: "2026-12-14",
      facts: { week: "2026-W51", orgs: [3, "x"], spots: { 3: [{ lat: 46.8, lon: -71.2, pop: 900 }, { lat: 91, lon: 0, pop: 1 }], bad: [] } } },
    { id: 5, kind: "reports", subject: "month:2026-11", level: 1, state: "open", since: "2026-12-01", facts: { month: "2026-11", scopes: ["org:3", "partner:12", "world"] } },
    { id: 6, kind: "broken", subject: "spot:13", level: 2, state: "approved", since: "2026-12-11", spot: spot(13, [3]),
      facts: { signals: ["reports", "refills"], people: 7, last_status: "not_working", last_day: "2026-12-10" } },
    { id: 7, kind: "broken", subject: "spot:14", level: 1, state: "open", since: "2026-12-12", spot: spot(14, [3]), facts: { signals: ["refills"], people: 9 } },
    { id: 8, kind: "broken", subject: "spot:15", level: 1, state: "open", since: "2026-12-12", spot: spot(15, [5]), facts: { signals: ["reports"] } },
    { id: 9, kind: "nope", state: "open" }, { id: "10", kind: "broken", state: "open" }, { id: 11, kind: "broken", state: "deleted" }, null
  ],
  auto: [{ id: 20, kind: "broken", subject: "spot:16", state: "closed", auto: "resolved", auto_day: "2026-12-15", spot: spot(16, []), facts: { resolved_by: "check" } },
         { id: 21, kind: "change", subject: "spot:17", state: "closed", auto: "expired", spot: spot(17, []), facts: {} },
         { id: 22, kind: "next_fountain", subject: "week:2026-W50", state: "closed", auto: "replaced", facts: { week: "2026-W50" } },
         { id: 23, kind: "broken", state: "open", facts: {} }],
  queues: { held: 2, campaigns: 0 }, ran_at: "2026-12-15T06:23:04Z"
};

test("console_today cleaned: unknown kinds, states and ids dropped; only well-formed places, scopes and cities kept", () => {
  const d = D.clean(answer);
  assert.deepEqual(d.items.map((i) => i.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(d.auto.map((i) => i.auto), ["resolved", "expired", "replaced"], "an item without its automatic action isn't the day's summary");
  assert.equal(d.held, 2); assert.equal(d.campaigns, 0); assert.equal(d.ran, "2026-12-15T06:23:04Z");
  const nf = d.items.find((i) => i.kind === "next_fountain");
  assert.deepEqual(nf.facts.orgs, [3]);
  assert.deepEqual(nf.facts.spots, { 3: [{ lat: 46.8, lon: -71.2, pop: 900 }] }, "a place off the globe or a key that isn't a city: gone");
  assert.deepEqual(d.items.find((i) => i.kind === "reports").facts.scopes, ["org:3", "partner:12"]);
  assert.equal(D.clean(null), null);
  assert.equal(D.clean({ items: "x" }), null);
});

test("the order: the shield's queues first, then the open items as the server sorted them; 5 now at most, the rest later", () => {
  const v = D.sort(D.clean(answer));
  assert.deepEqual(v.now.map((i) => i.queue || i.id), ["held", 1, 2, 3, 4]);
  assert.deepEqual(v.later.map((i) => i.id), [5, 7, 8], "a confirmed breakdown waits on the cities' list, not in the inbox");
  assert.equal(v.important, 3);
  assert.equal(D.NOW, 5);
  assert.deepEqual(D.sort({ items: [], held: 0, campaigns: 0 }), { now: [], later: [], important: 0 });
});

test("each row: one primary action (Approuver for a breakdown, Voir otherwise), the rest secondary; the figures from the server", () => {
  const d = D.clean(answer), w = (id) => D.words(S, d.items.find((i) => i.id === id), cx);
  assert.deepEqual(w(1), { title: "Probablement en panne : Parc 11", primary: "approve", more: ["see", "ignore"],
                           why: ["remplissages tombés à 0 en 14 jours (environ 18 attendus)", "dernier constat : ne marche pas (2026-12-13)"] });
  assert.equal(w(3).title, "À vérifier : Parc 12");
  assert.deepEqual(w(3).why, ["signalée en panne par plusieurs membres"]);
  assert.deepEqual(w(2), { title: "Hausse inhabituelle : Ville de Québec", primary: "see", more: ["noted", "ignore"],
                           why: ["64 remplissages en 7 jours, environ 32 attendus", "comparé aux mêmes semaines l'an dernier"] });
  assert.equal(w(4).title, "Où mettre la prochaine fontaine (semaine 51)");
  assert.equal(w(5).title, "Les rapports d'impact de 2026-11 sont prêts");
  assert.match(w(5).why[0], /courriel/, "the email sending waits for the owner");
  assert.deepEqual(D.words(S, { queue: "held", n: 2, level: 2 }, cx), { title: "Contenus retenus à décider : 2", primary: "see", more: [],
                                                                         why: ["Le Bouclier les retient jusqu'à la décision de l'équipe."] });
  const none = D.item({ id: 30, kind: "broken", state: "open", facts: { signals: ["refills"] } });
  assert.deepEqual(D.words(S, none, cx).why, ["remplissages effondrés"], "under the floor the server sends no figure: the words only");
  assert.deepEqual(D.clean(answer).auto.map((i) => D.autoLine(S, i, cx)),
    ["Parc 16 : un membre l'a vu marcher, alerte fermée", "Parc 17 : sans nouvelles depuis 14 jours, alerte retirée",
     "Où mettre la prochaine fontaine (semaine 50) : remplacé par le nouveau"]);
});

test("a city's list: its open and confirmed breakdowns, the refill signal only from 10 members, a formula never runs", () => {
  const d = D.clean(answer), rows = D.cityRows(S, T, d.items, 3);
  assert.deepEqual(rows[0], S.csvHead);
  assert.deepEqual(rows.slice(1).map((r) => r[0]), ["Parc 11", "Parc 12", "Parc 13"], "point 14 (refills from 9 members only) is left out; 15 is another city's");
  assert.deepEqual(rows[1], ["Parc 11", "Fontaine", 46.8, -71.2, "probablement en panne", "2026-12-15", "En panne (2026-12-13)",
                             "remplissages effondrés; dernier constat : ne marche pas"]);
  assert.equal(rows[3][4], "confirmée par l'équipe");
  assert.equal(rows[3][7], "dernier constat : ne marche pas", "confirmed, but its refills came from 7 members: not said");
  assert.deepEqual(D.cityRows(S, T, d.items, 99), [], "no breakdown: no file");
  const bad = D.item({ id: 31, kind: "broken", state: "open", since: "2026-12-15", spot: spot(31, [3], { name: "=HYPERLINK(\"x\")" }), facts: { signals: ["reports"] } });
  assert.match(C.csv(D.cityRows(S, T, [bad], 3)), /\n"?'=HYPERLINK/, "the console's CSV quotes a formula");
  assert.doesNotMatch(JSON.stringify(rows), /people|recent|expected|[0-9a-f]{8}-[0-9a-f]{4}-/, "no count, no account");
});

test("the search: every word, accents and case ignored, the label's start first, sections before views", () => {
  const E = [{ label: "Vue · Ville de Québec", group: "view" }, { label: "Plus › Fêtes", group: "section" }, { label: "Partenaire · Café La Gourde", group: "view" },
             { label: "Villes", group: "section" }, { label: "30 jours", group: "period" }, { label: "Rapport d'impact de cette vue", group: "action" }];
  assert.deepEqual(D.match(E, "quebec").map((e) => e.label), ["Vue · Ville de Québec"]);
  assert.deepEqual(D.match(E, "vil").map((e) => e.label), ["Villes", "Vue · Ville de Québec"]);
  assert.deepEqual(D.match(E, "fetes").map((e) => e.label), ["Plus › Fêtes"]);
  assert.deepEqual(D.match(E, "cafe gourde").map((e) => e.label), ["Partenaire · Café La Gourde"]);
  assert.deepEqual(D.match(E, "rapport zzz"), []);
  assert.equal(D.match(E, "").length, E.length, "an empty search lists the first ones");
  assert.equal(D.match(E, "", 2).length, 2);
  assert.equal(D.norm("  ÉCLUSES "), "ecluses");
});

test("the words in 7 languages: every key, the same shapes; French tu, Spanish tú, German du, Romanian ș ț, no あなた, pt-BR, US English", () => {
  const keys = Object.keys(D.STRINGS.en);
  assert.ok(keys.length >= 70, keys.length + " keys");
  for (const l of LANGS) {
    for (const k of keys) {
      assert.ok(k in D.STRINGS[l], l + "." + k);
      assert.equal(typeof D.STRINGS[l][k], typeof D.STRINGS.en[k], l + "." + k);
    }
    assert.equal(D.STRINGS[l].csvHead.length, 8, l + " csvHead");
    assert.deepEqual(Object.keys(D.STRINGS[l].groups), ["section", "view", "action", "period", "item"], l);
    assert.ok(CONSOLE[l].catToday && CONSOLE[l].catArgent && CONSOLE[l].catPlus, l + " categories");
  }
  const all = (l) => keys.map((k) => { const v = D.STRINGS[l][k]; return typeof v === "function" ? v("X", "Y", 21) : typeof v === "string" ? v : JSON.stringify(v); }).join(" ");
  assert.doesNotMatch(all("fr"), /\bvous\b|\bvotre\b|\bvos\b|e-mail/);
  assert.match(all("fr"), /\btoi\b/);
  assert.match(all("fr"), /courriel/);
  assert.match(all("es"), /\btú[\s.,]/);
  assert.doesNotMatch(all("de"), /\bSie\b|\bIhr\b|\bIhnen\b/);
  assert.match(all("de"), /\bdich\b/);
  assert.match(all("ro"), /[șț]/);
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/);
  assert.match(all("ro"), /cișmea/);
  assert.match(D.STRINGS.ro.changeFig("21", "5", 21), /^21 de reumpleri/, "Romanian « de » from 20");
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("pt"), /\bnum\b|\bnuma\b/);
  assert.match(all("pt"), /\bvocê[\s.,]/);
  assert.doesNotMatch(all("en"), /\bspots?\b/i);
});

test("the page: its pane first, the search's dialog outside the console, scripts in order, text only, the CSP unchanged", () => {
  const html = read("site/console/index.html"), js = read("site/console/aujourdhui.js"), css = read("site/console/aujourdhui.css");
  assert.match(html, /<div class="pane" data-cat="aujourdhui">\n[^\n]*\n {2}<section class="card hidden" id="today"><\/section>/);
  assert.match(html, /<\/main>\n<!--[^\n]*-->\n<section class="palette hidden" id="palette" role="dialog" aria-modal="true"><\/section>/);
  assert.match(html, /id="searchBtn" aria-keyshortcuts="Control\+K Meta\+K"/);
  const at = (s) => html.indexOf('<script src="' + s + '"></script>');
  assert.ok(at("cats.js") < at("aujourdhui.js") && at("simulator.js") < at("aujourdhui.js") && at("console.js") < at("aujourdhui.js"));
  assert.ok(html.includes('<link rel="stylesheet" href="aujourdhui.css">'));
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setAttribute\("style"/);
  assert.match(js, /setAttribute\("role", "combobox"\)/);
  assert.match(js, /setAttribute\("aria-activedescendant"/);
  assert.match(js, /setAttribute\("role", "status"\)/, "the toast and the messages are read out");
  assert.match(css, /\.td-acts \.primary\.td-primary \{ width: auto; margin: 0; min-height: 40px;/, "one primary action, a 40 px target at least");
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.doesNotMatch(csp, /unsafe/);
  // The two RPCs are section 135's, behind the console's key (section 133's gate reads that list).
  for (const r of ["console_today", "console_inbox_act"]) assert.ok(js.includes('"' + r + '"'), r);
});

test("the console remembers the view and the period for the tab (nothing outlives it: the blindage rule)", () => {
  const js = read("site/console/console.js");
  assert.match(js, /store\("wn-console-scope", state\.scope\)/);
  assert.match(js, /store\("wn-console-period", p\)/);
  assert.match(js, /PERIODS\.indexOf\(read\("wn-console-period"\)\) >= 0/, "a period it doesn't know: the default");
  assert.doesNotMatch(js, /localStorage/);
  assert.match(js, /scopes\.some\(function \(s\) \{ return s\.key === saved; \}\)/, "a view this account doesn't have: its first one");
  assert.match(read("site/console/simulator.js"), /P\.simSuggest = function \(\)/, "the weekly item runs the simulator's own suggestion");
});

test("section 135: the detectors only read what members see; automatic actions are reversible; no email is sent", () => {
  const sql = read("docs/migrations/2026-12-15_aujourdhui.sql");
  assert.match(sql, /^-- Section 135: « Aujourd'hui »/);
  assert.doesNotMatch(sql, /(INSERT INTO|UPDATE|DELETE FROM) public\./, "nothing members see is written");
  assert.doesNotMatch(sql, /notify|net\.http|http_post/i, "no message, no email (an owner decision)");
  assert.match(sql, /auto_action TEXT CHECK \(auto_action IN \('resolved', 'expired', 'replaced'\)\)/);
  assert.match(sql, /auto_undone = true/, "« Annuler » stops that action on that episode");
  assert.match(sql, /SELECT cron\.schedule\('waternow-console-today', '23 6 \* \* \*', 'SELECT private\.console_run\(\)'\);/);
  assert.match(sql, /INSERT INTO private\.console_rpcs \(name, step_up\) VALUES\n {4}\('console_today', false\), \('console_inbox_act', false\)/);
  assert.match(read("docs/migrations/2026-12-15_aujourdhui_tests.sql"), /RAISE EXCEPTION 'AUJOURDHUI_TESTS_OK \(rolled back\): % checks/);
});
