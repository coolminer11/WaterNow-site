// node --test site/assets/console-gardes.test.js : the guards' lines in « Aujourd'hui » (site/console/gardes.js, section 136):
// the rows cleaned, what each line says and offers, the automatic actions' lines, the day in one sentence, the model's day,
// the 7 languages, the page's wiring, and the SQL's promises (the machine never bans or deletes; everything can be undone).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const G = require("../console/gardes.js");
const D = require("../console/aujourdhui.js");
const { LANGS } = require("./spot-params.js");

const root = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
const F = G.STRINGS.fr;
const cx = { nf: (n) => String(n), day: (d) => d, month: (m) => m, name: (k) => ({ "org:3": "Québec", "org:5": "Lévis" })[k] || k };
const PHOTO = "https://pkqsvlbiznrqxfckaxll.supabase.co/storage/v1/object/public/spot-photos/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg";
const spot = (id, orgs) => ({ id, name: "Parc " + id, type: "FOUNTAIN", lat: 46.8, lon: -71.2, orgs });
const rows = [
  { id: 1, kind: "photo", subject: "photo:9", level: 2, state: "open", auto: "held", spot: spot(11, [3]),
    facts: { reasons: ["shocking", "BAD", 3], shocking: true, scores: { shocking: 0.77, subject: "fountain", insult: "x" }, held: 5 },
    photo: { url: PHOTO, hidden: true } },
  { id: 2, kind: "review", subject: "review:4", level: 1, state: "open", spot: spot(12, [3]), facts: { reasons: ["insult"], observe: true },
    review: { text: "Le gardien est un connard.", rating: 4, hidden: false } },
  { id: 3, kind: "point", subject: "spot:13", level: 1, state: "open", auto: "held", spot: spot(13, [5]), facts: { reasons: ["duplicate", "no_proof"], near: 11 } },
  { id: 4, kind: "account", level: 2, state: "open", auto: "restrained", facts: { score: 100, reasons: ["campaign", "disposable_email"] }, who: { name: "Ferme", days: 0 } },
  { id: 5, kind: "partner", subject: "partner:2", level: 1, state: "open", auto: "held", facts: { mode: "page", reasons: ["link_short"] },
    partner: { name: "Org", tagline: "Gagnez un iPhone", links: [{ url: "https://bit.ly/x" }, "https://ok.example"], website: "https://org.example" } },
  { id: 6, kind: "partner", subject: "partner:3", level: 1, state: "open", facts: { mode: "apply", reasons: ["link_tld"] }, partner: { name: "Promo" } },
  { id: 7, kind: "event", subject: "event:8", level: 1, state: "open", facts: { reasons: ["scam"], first: true }, event: { name: "Course", partner: "Org" } },
  { id: 8, kind: "bugs", subject: "bug:1", level: 2, state: "open", facts: { group: 1, n: 3 },
    bug: { summary: "La carte plante au zoom", severity: 3, n: 3, screen: "map", versions: [2205, 2184, "x"], samples: ["a", "b"] } },
  { id: 9, kind: "broken", subject: "spot:14", level: 1, state: "open", spot: spot(14, [3]), facts: { signals: ["flag"] } },
  { id: 10, kind: "broken", subject: "spot:15", level: 1, state: "open", spot: spot(15, [3]), facts: { signals: ["flag"] } },
];
const ai = { live: true, neurons: 812.4, cap: 8000, modes: { photo: "observe", review: "on", point: "on", account: "on", partner: "on", bugs: "on" } };
const data = D.clean({ items: rows, auto: [{ ...rows[0], state: "open" }, { id: 20, kind: "photo", subject: "photo:21", state: "closed", auto: "blurred", spot: spot(16, []), facts: { blurred: { faces: 1, plates: 0 } } }],
                       queues: { held: 1, campaigns: 0 }, ai });
const byId = (id) => data.items.find((i) => i.id === id);

test("the rows: guard kinds kept with their own part, junk dropped, only our storage's photos", () => {
  assert.equal(data.items.length, 10);
  const p = byId(1).g;
  assert.deepEqual(p.reasons, ["shocking"]);
  assert.deepEqual(p.scores, { shocking: 0.77, subject: "fountain" });
  assert.equal(p.photo.url, PHOTO);
  assert.equal(p.shocking, true);
  assert.equal(G.item({ photo: { url: "https://evil.example/x.jpg" } }).photo, null);
  assert.equal(G.item({ photo: { url: PHOTO.replace("spot-photos", "spot-photos-master") } }).photo, null, "never the clean copy");
  assert.deepEqual(byId(5).g.partner.links, ["https://bit.ly/x", "https://ok.example"]);
  assert.deepEqual(byId(8).g.bug.versions, [2205, 2184]);
  assert.equal(byId(9).g, null, "section 135's kinds have no guard part");
  assert.equal(data.auto.length, 2);
  assert.deepEqual(data.ai, ai);
  assert.deepEqual(G.ai(null), { live: false, neurons: 0, cap: null, modes: { photo: null, review: null, point: null, account: null, partner: null, bugs: null } });
});

test("what each line says and offers: one reason per signal, the server's actions", () => {
  const w = (id) => D.words(D.STRINGS.fr, byId(id), cx);
  assert.deepEqual(w(1), { title: "Photo retenue : Parc 11", why: ["image choquante"], primary: "release", more: ["keep", "see"], labels: { keep: "Garder masqué" } });
  assert.equal(w(2).labels.keep, "Masquer", "only watched: hide it now");
  assert.equal(w(2).title, "Avis signalé (observation seulement) : Parc 12");
  assert.equal(w(2).primary, "keep", "only watched: the team hides it");
  assert.deepEqual(w(3).why, ["un point du même type à moins de 25 m", "pas de preuve sur place"]);
  assert.deepEqual([w(3).primary, w(3).more], ["release", ["see", "ignore"]], "a point is never deleted from here");
  assert.equal(w(4).title, "Compte suspect : Ferme (score 100)");
  assert.deepEqual([w(4).primary, w(4).labels.ignore, w(4).more], ["ignore", "Garder ainsi", []]);
  assert.match(w(4).why.join(" · "), /campagne coordonnée · adresse courriel jetable · compte créé aujourd'hui$/);
  const free = D.words(D.STRINGS.fr, { ...byId(4), auto: null }, cx);
  assert.deepEqual([free.primary, free.more], ["check", ["hold", "ignore"]]);
  assert.deepEqual([w(5).title, w(5).primary, w(5).labels], ["Changement de page retenu : Org", "release", { release: "Publier le changement", keep: "Refuser le changement" }]);
  assert.deepEqual([w(6).title, w(6).labels.release], ["Nouvelle demande de partenaire : Promo", "Approuver"]);
  assert.deepEqual(w(7).why, ["par Org", "des mots d'arnaque", "premier événement de ce partenaire"]);
  assert.deepEqual([w(8).title, w(8).why, w(8).primary], ["La carte plante au zoom (3 rapports)", ["plantage ou données perdues", "écran : map"], "done"]);
  assert.equal(D.words(D.STRINGS.fr, { ...byId(2), g: { ...byId(2).g, by: "model" } }, cx).why.at(-1), "selon le modèle");
});

test("the automatic actions' lines; a blur has no « Annuler »; approvals the partner is told of are asked first", () => {
  const a = (it) => D.autoLine(D.STRINGS.fr, it, cx);
  assert.equal(a(data.auto[0]), "Une photo de Parc 11 : retenu automatiquement (image choquante)");
  assert.equal(a(data.auto[1]), "Une photo de Parc 16 : visages ou plaques floutés avant publication");
  assert.equal(a(byId(4)), "Ferme : contributions retenues pour 7 jours");
  assert.equal(a({ ...byId(5), auto: "published" }), "Org : publié après une vérification sans problème");
  assert.equal(a({ ...byId(2), auto: "expired" }), "Un avis sur Parc 12 : sans nouvelles depuis 14 jours, retiré de la liste");
  assert.equal(G.undoable(byId(7), "release"), false);
  assert.equal(G.undoable(byId(6), "release"), false);
  assert.equal(G.undoable(byId(5), "release"), true);
  assert.equal(G.confirms(byId(7), "release"), true);
  assert.equal(G.confirms(byId(1), "release"), false);
  const js = read("site/console/aujourdhui.js");
  assert.match(js, /if \(it\.auto === "blurred" \|\| \(it\.r && !RB\.undoable\(it\)\)\) \{ ul\.appendChild\(li\); return; \}/);
  assert.match(js, /GD\.confirms\(it, a\) && !root\.confirm\(S\.g\.confirmPublish\)/);
});

test("the day in one sentence: a template, the brief's example word for word", () => {
  const items = [byId(9), byId(10), { ...byId(1), level: 1 }];
  assert.equal(G.summary(F, items, 0, 0, cx), "Rien d'urgent ; 2 points d'eau probablement en panne à Québec ; 1 photo douteuse");
  const view = D.sort(data);
  assert.equal(G.summary(F, data.items, data.held, view.important, cx),
    "4 urgents ; 2 points d'eau probablement en panne à Québec ; 1 photo douteuse ; 1 avis masqué ; 1 nouveau point à vérifier ; " +
    "1 compte suspect ; 3 pages ou événements de partenaire à vérifier ; 1 bogue à trier ; 1 contenu retenu par le Bouclier");
  assert.equal(G.summary(F, [], 0, 0, cx), "Rien d'urgent");
  assert.equal(G.summary(G.STRINGS.en, [byId(9), byId(10), byId(3)], 0, 0, cx), "Nothing urgent; 2 water points probably broken in Québec; 1 new point to check");
  assert.equal(G.summary(G.STRINGS.ro, [byId(9), byId(10)], 0, 0, cx), "Nimic urgent; 2 puncte de apă probabil stricate în Québec");
  assert.equal(G.STRINGS.ro.sumPhotos("21", 21), "21 de fotografii îndoielnice", "Romanian « de » from 20");
  assert.equal(G.summary(G.STRINGS.ja, [byId(9)], 0, 0, cx), "急ぎのものはありません、Québecで故障の可能性がある給水所1か所");
  // Three cities or more: the two largest by name, the rest together.
  const many = [5, 6, 7].map((o, k) => ({ ...byId(9), id: 30 + k, spot: spot(30 + k, [o]) }));
  assert.equal(G.summary(F, many, 0, 0, cx), "Rien d'urgent ; 1 point d'eau probablement en panne à Lévis ; 1 point d'eau probablement en panne à org:6 ; 1 point d'eau probablement en panne");
});

test("the model's day: its use against the cap, idle, off; the switches that aren't « on »", () => {
  assert.deepEqual(G.aiLines(F, data.ai, cx), ["Modèle d'analyse : 812 neurones utilisés sur 8000 aujourd'hui (gratuit jusqu'à 10 000).", "Gardes : photos : observation seulement."]);
  assert.deepEqual(G.aiLines(G.STRINGS.en, G.ai({ live: false, modes: { photo: "on" } }), cx), [G.STRINGS.en.aiIdle]);
  assert.deepEqual(G.aiLines(G.STRINGS.en, G.ai({ live: true, cap: 0 }), cx), [G.STRINGS.en.aiOff]);
});

test("the words in 7 languages: every key, every reason; French tu, Spanish tú, German du, Romanian ș ț, no あなた, pt-BR, US English", () => {
  const en = G.STRINGS.en, keys = Object.keys(en), reasons = Object.keys(en.r);
  assert.ok(keys.length >= 70 && reasons.length >= 45, keys.length + " keys, " + reasons.length + " reasons");
  const sqlReasons = new Set();
  for (const m of read("docs/migrations/2026-12-15_gardes.sql").matchAll(/rs := rs \|\| '([a-z_]+)'::text|'(link_[a-z]+)'|rs \|\| \(.not_water_. \|\| subj\)/g)) if (m[1] || m[2]) sqlReasons.add(m[1] || m[2]);
  for (const r of sqlReasons) assert.ok(r in en.r, "a reason the SQL gives has words: " + r);
  for (const r of ["not_water_people", "not_water_screen", "not_water_other", "shield", "unchecked", "capture_suspicious", "insult", "sexual", "threat", "personal"]) assert.ok(r in en.r, r);
  for (const l of LANGS) {
    const S = G.STRINGS[l];
    for (const k of keys) assert.equal(typeof S[k], typeof en[k], l + "." + k);
    for (const k of reasons) assert.equal(typeof S.r[k], "string", l + ".r." + k);
    for (const k of Object.keys(en.toast)) assert.equal(typeof S.toast[k], "string", l + ".toast." + k);
    for (const k of Object.keys(en.mode)) assert.equal(typeof S.mode[k], "string", l + ".mode." + k);
    for (const k of Object.keys(en.guard)) assert.equal(typeof S.guard[k], "string", l + ".guard." + k);
    assert.equal(S.sev.length, 3, l + ".sev");
    assert.equal(D.STRINGS[l].g, S, l + ": aujourdhui.js carries them");
  }
  const all = (l) => JSON.stringify(G.STRINGS[l], (k, v) => (typeof v === "function" ? v("X", "Y", 21) : v));
  assert.doesNotMatch(all("fr"), /\bvous\b|\bvotre\b|\bvos\b|e-mail/);
  assert.match(all("fr"), /courriel/);
  assert.match(all("fr"), / : /, "French: a space before the colon");
  assert.doesNotMatch(all("fr"), /[^ ]:\s/, "no French colon without its space");
  assert.doesNotMatch(all("de"), /\bSie\b|\bIhr\b|\bIhnen\b/);
  assert.match(all("ro"), /[șț]/);
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/);
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("pt"), /\bnum\b|\bnuma\b/);
  assert.doesNotMatch(all("en"), /\bspots?\b/i);
});

test("the page: gardes.js before aujourdhui.js, text only, our photos only through a blob", () => {
  const html = read("site/console/index.html"), js = read("site/console/gardes.js"), css = read("site/console/aujourdhui.css");
  const at = (s) => html.indexOf('<script src="' + s + '"></script>');
  assert.ok(at("gardes.js") > 0 && at("gardes.js") < at("aujourdhui.js"));
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setAttribute\("style"/);
  assert.match(js, /URL\.createObjectURL\(bl\)/, "img-src stays 'self' data: blob:");
  assert.match(js, /credentials: "omit"/);
  assert.match(css, /\.gd-shocking img \{ filter: blur\(28px\)/, "a shocking photo stays blurred until the team asks");
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.gd-photo img \{ transition: none; \} \}/);
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.match(csp, /img-src 'self' data: blob:;/);
});

test("section 136: the machine never bans or deletes, every automatic action can be undone, the AI is capped", () => {
  const sql = read("docs/migrations/2026-12-15_gardes.sql"), tests = read("docs/migrations/2026-12-15_gardes_tests.sql");
  assert.match(sql, /^-- Section 136/);
  assert.doesNotMatch(sql, /DELETE FROM public\./, "nothing members made is deleted");
  assert.doesNotMatch(sql, /INSERT INTO private\.bans|'block'\s*,\s*\d+,\s*'shield'|sec_act\([^)]*'(pause|shadow|block)'/, "no ban, no pause, no shadow");
  assert.match(sql, /sec_act\('user', u::text, 'challenge'/);
  assert.match(sql, /sec_act\('user', u::text, 'pending'/);
  assert.match(sql, /p_action = 'keep' AND r\.kind IN \('photo', 'review'\)/, "« keep » never reaches a point (rejecting a point's hold deletes it)");
  assert.match(sql, /cron\.schedule\('waternow-gardes', '\*\/10 \* \* \* \*'/);
  assert.match(tests, /RAISE EXCEPTION 'GARDES_TESTS_OK \(rolled back\): % checks \(%\)'/);
  const worker = read("cloudflare/api-edge/garde.js");
  assert.match(worker, /if \(total === null\) return false;\n  if \(total <= limit\) return true;/, "the cap counted before each call; no counter, no call");
  assert.match(worker, /if \(!aiAllowed\(env, now\)\) return false;\n  return take\(env, COUNTER, cap\(env\) \* share, n, now\);/, "the guards' cap, on their own counter");
  // Each kind's own power before anything is done (an « insights » admin can't publish a partner's page).
  assert.match(sql, /PERFORM private\.require_power\(CASE r\.kind WHEN 'photo' THEN 'photo_queue' WHEN 'review' THEN 'remove_content'\n\s+WHEN 'partner' THEN 'manage_partners' WHEN 'event' THEN 'manage_partners'\n\s+WHEN 'bugs' THEN 'insights' ELSE 'switches' END, true\);/);
  // Every guard trigger inside its own exception block: a guard's bug never blocks a member's write.
  const triggers = sql.match(/CREATE OR REPLACE FUNCTION private\.garde_\w+_check\(\)[\s\S]*?\nEND \$\$;/g);
  assert.equal(triggers.length, 6);
  for (const t of triggers) assert.match(t, /EXCEPTION WHEN OTHERS THEN\n\s+RAISE WARNING '(garde_\w+_check): % %', SQLSTATE, SQLERRM;\n\s+RETURN (orig|NULL);\n\s+END;\nEND \$\$;$/, t.slice(0, 60));
});

test("the photos' blobs: let go once no open line shows them; « changed » said in 7 languages", () => {
  const a = URL.createObjectURL(new Blob(["a"])), b = URL.createObjectURL(new Blob(["b"]));
  G.blobs["https://x/a.jpg"] = a; G.blobs["https://x/b.jpg"] = b;
  G.forget(["https://x/a.jpg"]);
  assert.deepEqual(Object.keys(G.blobs), ["https://x/a.jpg"]);
  assert.equal(require("node:buffer").resolveObjectURL(b), undefined, "the closed line's photo is revoked");
  assert.ok(require("node:buffer").resolveObjectURL(a), "the open one kept");
  G.forget([]);
  assert.deepEqual(Object.keys(G.blobs), []);
  assert.match(read("site/console/aujourdhui.js"), /GD\.forget\(data\.items\.filter/);
  for (const l of LANGS) for (const k of ["changed", "noPower"]) assert.ok(G.STRINGS[l][k] && (G.STRINGS[l][k] !== G.STRINGS.en[k] || l === "en"), l + " " + k);
  assert.match(read("site/console/aujourdhui.js"), /it\.g \|\| it\.r \? S\.g\.noPower : S\.forbidden/);
  assert.match(read("site/console/aujourdhui.js"), /r\.result === "changed" \? S\.g\.changed/);
});
