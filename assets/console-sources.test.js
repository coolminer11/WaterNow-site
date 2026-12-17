// node --test site/assets/console-sources.test.js : the console's « Santé des sources » (sources.js, section 116): the pure
// helpers, the 7 languages, the page's wiring. No DOM, no network.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../console/sources.js");

const site = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(site, f), "utf8");

test("sources: admin_closure_feeds cleaned; late first, then failing (most failures first), then the rest by name", () => {
  const h = S.health({ total: 6, stale: 2, failing: 3, items: 950, feeds: [
    { feed: "tor", ok_at: "2026-12-04T11:58:00+00:00", tried_at: "2026-12-04T11:58:00+00:00", fails: 0, error: null, items: 700, dropped: 9, stale: false },
    { feed: "tfl", ok_at: "2026-12-04T11:30:00+00:00", tried_at: "2026-12-04T12:00:00+00:00", fails: 2, error: "429 Too Many Requests", items: 250, dropped: 0, stale: false },
    { feed: "mad", ok_at: null, tried_at: "2026-12-04T12:01:01+00:00", fails: 58, error: "403 https://informo.madrid.es/x.xml\n‮evil", items: 0, dropped: 0, stale: true },
    { feed: "dgt", ok_at: "2026-12-04T02:00:00+00:00", tried_at: "2026-12-04T12:00:00+00:00", fails: 60, error: "timeout", items: 1214, dropped: -3, stale: true },
    { feed: "ndw", ok_at: "2026-12-04T11:00:00Z", tried_at: "bad", fails: 4, error: "x".repeat(300), items: 1.5, dropped: 1, stale: false },
    { feed: "Not A Code", fails: 0 }, { feed: "x".repeat(33) }, null, "mtl", { feed: 7 }
  ] });
  assert.deepEqual([h.total, h.stale, h.failing, h.items], [6, 2, 3, 950]);
  assert.deepEqual(h.feeds.map((f) => f.feed), ["dgt", "mad", "ndw", "tfl", "tor"]);
  assert.deepEqual(h.feeds.map((f) => f.state), ["stale", "stale", "failing", "failing", "ok"]);
  const mad = h.feeds[1];
  assert.equal(mad.okAt, null, "never read: no time");
  assert.equal(mad.triedAt, Date.parse("2026-12-04T12:01:01Z"));
  assert.equal(mad.error, "403 https://informo.madrid.es/x.xml evil", "one line, no direction override");
  assert.equal(h.feeds[0].dropped, 0, "a negative count is no count");
  const ndw = h.feeds[2];
  assert.equal(ndw.error.length, 200);
  assert.equal(ndw.items, 0, "not a whole number");
  assert.equal(ndw.triedAt, null);
  assert.equal(S.health(null), null);
  assert.equal(S.health({ feeds: "no" }), null);
  assert.deepEqual(S.health({ feeds: [] }), { total: 0, stale: 0, failing: 0, items: 0, feeds: [] });
});

test("sources: how long ago, in whole units, for Intl.RelativeTimeFormat", () => {
  const now = Date.parse("2026-12-04T12:00:00Z"), m = 60000;
  assert.deepEqual(S.ago(now - 10000, now), [0, "second"]);
  assert.deepEqual(S.ago(now + 5000, now), [0, "second"], "a clock a little ahead is now");
  assert.deepEqual(S.ago(now - 50000, now), [-1, "minute"]);
  assert.deepEqual(S.ago(now - 59 * m - 59000, now), [-59, "minute"], "never « 60 minutes »");
  assert.deepEqual(S.ago(now - 60 * m, now), [-1, "hour"]);
  assert.deepEqual(S.ago(now - 47 * 60 * m, now), [-47, "hour"]);
  assert.deepEqual(S.ago(now - 49 * 60 * m, now), [-2, "day"]);
  assert.equal(new Intl.RelativeTimeFormat("fr", { numeric: "auto" }).format(...S.ago(now - 3 * 60 * m, now)), "il y a 3 heures");
});

test("sources: every feed the API edge reads has a place (a new feed in closures.js fails here, not on the owner's screen)", async () => {
  // madnap (Madrid on the DGT's access point, 2026-12-04) showed its bare code: it came after the list below.
  const E = await import("../../cloudflare/api-edge/closures.js");
  const codes = [...new Set([...Object.keys(E.FEEDS), ...Object.keys(E.WZDX), ...Object.keys(E.WZDX_KEYED)])];
  assert.ok(codes.length > 100 && codes.includes("madnap"));
  for (const code of codes) {
    const r = S.region(code);
    assert.ok(r.country && r.place !== code, code + ": a name and a country");
  }
});

test("sources: a readable place for every feed the edge reports today, and its country", () => {
  // The 132 feeds private.closure_feed_health held on 2026-12-04, and the ones behind a key.
  const live = ("ac act amp angers bb bc bdx bison bo bram brest brla bw bxl bz ca-d1 ca-d10 ca-d11 ca-d12 ca-d2 ca-d3 ca-d4 ca-d5 ca-d6 " +
    "ca-d7 ca-d8 ca-d9 cal camb cd17 cd22 cd53 cgn dc deb den dgt dialog do edm eus ffm fi frb gb-nh gc ge gipod1 gipod2 gipod3 gipod4 " +
    "gipod5 gpso gre her hfx hh hk hro ing kit lej lux lyon mad mh ms mtl muc nds ndw nf nor nsw ntpc nyc nz okc on ott paris parisfv " +
    "paristr pgh qc qcav qcity rd ren row sa sag sarthe sea sf sh sher sn stg tfl tks tls tor tours tpe trk us-austin us-de us-hi us-in " +
    "us-ks us-ky us-la us-maricopa us-md us-mn us-mo us-ms us-nd us-nj us-sd us-stcharles us-wa us-wi v3r van vlc wa wak wien wpg zh " +
    "us-tx us-co us-va us-oh us-mtc us-paturnpike us-iltollway us-il us-ga511 us-az511 us-ny511 ca-on511 ca-ab511 ca-yt511").split(" ");
  for (const code of live) {
    const r = S.region(code);
    assert.ok(r.country && /^[A-Z]{2}$/.test(r.country), code + ": a country");
    assert.notEqual(r.place, code, code + ": a name, not its code");
  }
  assert.deepEqual(S.region("mad"), { place: "Madrid", country: "ES" });
  assert.deepEqual(S.region("ca-d7"), { place: "Caltrans District 7", country: "US" });
  assert.deepEqual(S.region("gipod3"), { place: "Vlaanderen (GIPOD 3)", country: "BE" });
  assert.deepEqual(S.region("us-ny511"), { place: "New York State 511", country: "US" });
  assert.deepEqual(S.region("ca-nb511"), { place: "New Brunswick 511", country: "CA" });
  assert.deepEqual(S.region("zz-new"), { place: "zz-new", country: null }, "unknown: its code, never another feed's name");
  assert.deepEqual(S.region("constructor"), { place: "constructor", country: null }, "no prototype key");
  assert.equal(new Intl.DisplayNames(["fr"], { type: "region" }).of(S.region("mad").country), "Espagne");
});

test("sources: every string in the 7 languages, French with tu, Romanian with ș ț, Japanese without あなた", () => {
  const keys = (o) => Object.keys(o).sort();
  for (const lang of ["fr", "es", "de", "pt", "ja", "ro"]) {
    assert.deepEqual(keys(S.STRINGS[lang]), keys(S.STRINGS.en), lang);
    assert.deepEqual(keys(S.STRINGS[lang].states), S.STATES.slice().sort(), lang);
    assert.deepEqual(keys(S.STRINGS[lang].totals), keys(S.STRINGS.en.totals), lang);
  }
  const all = (lang) => Object.values(S.STRINGS[lang]).map((v) => (typeof v === "function" ? v("X", "Y") : typeof v === "object" ? Object.values(v).join(" ") : v)).join(" ");
  assert.doesNotMatch(all("fr"), /\b(vous|votre|vos)\b/i);
  assert.match(all("fr"), /Réessaie/);
  assert.match(all("fr"), / : /, "a space before the colon");
  assert.doesNotMatch(all("es"), /\busted(es)?\b/i);
  assert.doesNotMatch(all("pt"), /\b(num|numa)\b/i);
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/);
  assert.match(all("ro"), /[șț]/);
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("en"), /\bspots?\b/i);
});

test("sources: on the console page, after console.js, team only, refreshed only while on screen, no HTML written", () => {
  const html = read("console/index.html");
  assert.ok(html.includes('<section class="card hidden" id="sources"></section>'));
  assert.ok(html.indexOf('src="sources.js"') > html.indexOf('src="console.js"'));
  const js = read("console/sources.js");
  assert.match(js, /A\.rpc\("admin_closure_feeds", \{\}\)/);
  assert.match(js, /!A\.admin \|\| !A\.admin\(\)/, "shown to the team only (the server checks again)");
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /document\.visibilityState === "visible"/);
  assert.match(js, /setInterval\(function \(\) \{ load\(false\); \}, 60000\)/);
  assert.match(js, /e\.code === "WNMFA"/);
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  // Nothing that moves on its own: no animation in its styles.
  const css = read("console/console.css"), mine = css.slice(css.indexOf("/* « Santé des sources »"), css.indexOf("@media (prefers-reduced-motion"));
  assert.ok(mine.length > 100);
  assert.doesNotMatch(mine, /animation|@keyframes|transition/);
});
