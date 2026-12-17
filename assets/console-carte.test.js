// The console's map tools (docs/work/console-carte-2026-12-15.md): site/console/carte-core.js (Nominatim's address and
// pace, shapes, simplification, area, crossing edges, the city mask, the looks, the words) and how the page wires them.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("../console/core.js");
const K = require("../console/carte-core.js");
const { LANGS } = require("./spot-params.js");

const dir = path.join(__dirname, "..", "console");
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);
const ring = (lon, lat, km, n, wob) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * 2 * Math.PI, w = 1 + (wob || 0) * Math.sin(17 * t);
  return [lon + Math.cos(t) * km * w / (111.32 * Math.cos(lat * Math.PI / 180)), lat + Math.sin(t) * km * w / 111.32];
});

test("Nominatim: the address asks for boundaries only in « Villes », the page's language, 8 answers; one request a second", () => {
  const u = new URL(K.searchUrl("", "  Québec  ", "fr", true));
  assert.equal(u.origin + u.pathname, "https://nominatim.openstreetmap.org/search");
  assert.equal(u.searchParams.get("q"), "Québec");
  assert.equal(u.searchParams.get("format"), "jsonv2");
  assert.equal(u.searchParams.get("accept-language"), "fr");
  assert.equal(u.searchParams.get("limit"), "8");
  assert.equal(u.searchParams.get("polygon_geojson"), "1");
  assert.equal(u.searchParams.get("polygon_threshold"), "0.0005", "simplified by Nominatim first (about 50 m)");
  assert.equal(u.searchParams.get("featureType"), "settlement");
  const p = new URL(K.searchUrl("/nominatim/", "x".repeat(500), "ja", false), "http://h");
  assert.equal(p.pathname, "/nominatim/search", "the preview's recorded answers");
  assert.equal(p.searchParams.get("q").length, 200);
  assert.equal(p.searchParams.get("polygon_geojson"), null, "a place to fly to needs no boundary");
  // never two requests closer than a second, never in the past
  assert.equal(K.nextSlot(0, 5000), 5000);
  assert.equal(K.nextSlot(5000, 5200), 5000 + K.GAP_MS);
  assert.equal(K.nextSlot(5000, 9000), 9000);
  assert.ok(K.GAP_MS >= 1000);
});

test("Nominatim's answer: names, the box as [w, s, e, n], boundaries as shapes, a point without one, junk left out", () => {
  const r = K.cleanResults([
    { name: "Québec", display_name: "Québec, Canada", addresstype: "city", lat: "46.81", lon: "-71.2", boundingbox: ["46.7", "46.9", "-71.5", "-71.1"],
      geojson: { type: "Polygon", coordinates: [[[-71.4, 46.7], [-71.1, 46.7], [-71.1, 46.9], [-71.4, 46.7]]] } },
    { name: "Lyon", display_name: "Lyon, France", lat: "45.75", lon: "4.83", geojson: { type: "Point", coordinates: [4.83, 45.75] } },
    { name: "x", lat: "999", lon: "0" }, null, "junk",
    { name: "", display_name: "Sans nom, Pays‮", lat: "1", lon: "2", boundingbox: ["a", "b", "c", "d"] }
  ]);
  assert.equal(r.length, 3);
  assert.deepEqual(r[0].bbox, [-71.5, 46.7, -71.1, 46.9]);
  assert.equal(r[0].shape.length, 1);
  assert.equal(r[0].shape[0][0].length, 3, "the closing vertex dropped");
  assert.equal(r[1].shape, null);
  assert.deepEqual(r[1].center, [4.83, 45.75]);
  assert.equal(r[2].name, "Sans nom", "no name: the label's first part");
  assert.doesNotMatch(r[2].label, /‮/, "direction overrides out (core.js's text)");
  assert.equal(r[2].bbox.length, 4);
  assert.deepEqual(K.cleanResults({}), []);
});

test("shapes: Polygon, MultiPolygon and Feature in; holes kept; bad vertices out; GeoJSON back closed, 5 decimals", () => {
  const multi = K.toShape({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: [
    [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [[0.2, 0.2], [0.4, 0.2], [0.4, 0.4], [0.2, 0.2]]],
    [[[5, 5], [6, 5], [999, 5], [6, 6], [5, 5]]],
    [[[9, 9], [9.1, 9]]] ] } });
  assert.equal(multi.length, 2, "a polygon of 2 vertices goes");
  assert.equal(multi[0].length, 2, "its hole kept");
  assert.equal(multi[1][0].length, 3, "a vertex out of range goes");
  assert.equal(K.toShape({ type: "LineString", coordinates: [[0, 0], [1, 1]] }), null);
  assert.equal(K.toShape(null), null);
  const g = K.toGeoJSON(multi);
  assert.equal(g.type, "MultiPolygon");
  for (const poly of g.coordinates) for (const r of poly) assert.deepEqual(r[0], r[r.length - 1], "closed");
  const one = K.toGeoJSON([[[[-71.123456789, 46.987654321], [-71.1, 46.9], [-71.2, 46.9]]]]);
  assert.equal(one.type, "Polygon", "one part: a Polygon");
  assert.deepEqual(one.coordinates[0][0], [-71.12346, 46.98765]);
  assert.equal(K.count(multi), 4 + 3 + 3);
  assert.deepEqual(K.bbox([[[[-1, -2], [3, 4], [0, 1]]]]), [-1, -2, 3, 4]);
});

test("area on the equal-area grid: a 5 km square is 25 km² anywhere; holes subtract; matches the cells' own area", () => {
  for (const [lon, lat] of [[-71.2, 46.8], [139.7, 35.7], [-58.4, -34.6], [18.1, 59.3]]) near(K.areaKm2(K.square(lon, lat, 5)), 25, 1e-6, `${lon},${lat}`);
  const c = C.cellRing(-7000, 5300);
  near(K.areaKm2([[c.slice(0, 4)]]), 1, 1e-5, "one 1 km cell (its corners rounded to 1e-7°)");
  const holed = [[K.square(-71.2, 46.8, 10)[0][0], K.square(-71.2, 46.8, 4)[0][0]]];
  near(K.areaKm2(holed), 100 - 16, 1e-6, "a hole");
  near(K.areaKm2([[K.square(-71.2, 46.8, 10)[0][0].slice().reverse()]]), 100, 1e-6, "either way round");
});

test("simplification: at most the cap, the area kept within 1 %, specks dropped, nothing done under the cap", () => {
  const big = [[ring(-71.2, 46.8, 12, 3000, 0.08)], [ring(-71.0, 46.6, 0.05, 40)]];
  const a0 = K.areaKm2(big), s = K.simplify(big, 600);
  assert.ok(s.after <= 600 && s.before === 3040 && s.tol > 0, JSON.stringify([s.before, s.after, s.tol]));
  near(K.areaKm2(s.shape), a0, a0 * 0.01, "area");
  assert.equal(K.crossing(s.shape), false, "no crossing made");
  const small = [[ring(-71.2, 46.8, 3, 50)]];
  const t = K.simplify(small, 600);
  assert.equal(t.tol, 0); assert.deepEqual(t.shape, small);
  const tiny = K.simplify([[ring(-71.2, 46.8, 12, 2000)], [ring(-71.5, 46.9, 0.004, 30)]], 100);
  assert.equal(tiny.shape.length, 1, "a 4 m island goes once the tolerance passes it");
  assert.ok(K.simplify([[ring(0, 0, 0.001, 900)]], 10).shape[0][0].length >= 3, "the last ring always stays a ring");
});

test("crossing edges: a bow tie and a vertex dragged across are caught, a plain ring and a shared corner aren't", () => {
  assert.equal(K.crossing([[[[0, 0], [1, 1], [1, 0], [0, 1]]]]), true);
  assert.equal(K.crossing(K.square(-71.2, 46.8, 5)), false);
  const r = ring(-71.2, 46.8, 10, 60);
  assert.equal(K.crossing([[r]]), false);
  const dragged = r.map((p) => p.slice()); dragged[5] = [-71.2 - (r[5][0] + 71.2) * 1.6, 46.8 - (r[5][1] - 46.8) * 1.6];
  assert.equal(K.crossing([[dragged]]), true, "mirrored past the centre");
  assert.equal(K.crossing([[[[0, 0], [2, 0], [1, 1]], [[0.5, 0.2], [1.5, 0.2], [1, 0.6]]]]), false, "a hole inside");
});

test("the city mask: the territory's cells inside, everything else (the world, the box's other cells) covered, its edge drawn", () => {
  assert.equal(K.cityMask([], []), null);
  assert.equal(K.cityMask(null), null);
  const m = K.cityMask([[5300, -7001, -7000], [5299, -7000, -7000]], [{ ix: -6990, iy: 5300 }]);
  assert.ok(m.inside(-7001, 5300) && m.inside(-7000, 5299) && m.inside(-6990, 5300), "the rows and a cell with activity");
  assert.ok(!m.inside(-7002, 5300) && !m.inside(-7001, 5299));
  const world = m.mask.features[0].geometry.coordinates;
  assert.equal(world.length, 2, "the world with the box as its hole");
  assert.deepEqual(world[1][0], [m.box[0], m.box[1]]);
  // the box: the cells' outline and 2 km all round
  const sw = C.easeInverse((-7001 - 2) * 1000, (5299 - 2) * 1000), ne = C.easeInverse((-6990 + 3) * 1000, (5300 + 3) * 1000);
  near(m.box[0], sw[0], 1e-9, "w"); near(m.box[1], sw[1], 1e-9, "s"); near(m.box[2], ne[0], 1e-9, "e"); near(m.box[3], ne[1], 1e-9, "n");
  // inside the box, every cell is either inside or under a mask rectangle, never both
  const under = (ix, iy) => { const [lon, lat] = C.cellCentre(ix, iy); return m.mask.features.slice(1).some((f) => {
    const r = f.geometry.coordinates[0]; return lon > r[0][0] && lon < r[1][0] && lat > r[0][1] && lat < r[2][1]; }); };
  for (let iy = 5297; iy <= 5302; iy++) for (let ix = -7003; ix <= -6988; ix++) assert.notEqual(under(ix, iy), m.inside(ix, iy), ix + "," + iy);
  // the edge: each inside cell's sides that face outside (an L of 3 cells: 8 sides, and the lone cell: 4)
  assert.equal(m.edge.geometry.coordinates.length, 8 + 4);
  const b = K.cityBounds(m.box);
  assert.ok(b[0][0] < m.box[0] && b[0][1] < m.box[1] && b[1][0] > m.box[2] && b[1][1] > m.box[3], "room to pan, nothing far");
  assert.ok(b[1][0] - b[0][0] < (m.box[2] - m.box[0]) * 2 + 0.05);
});

test("the looks: 3D buildings from zoom 13; the night map recolours every layer of both styles", () => {
  for (const scheme of ["light", "dark"]) {
    const style = JSON.parse(fs.readFileSync(path.join(__dirname, "map", "waternow-" + scheme + ".json"), "utf8"));
    const b = K.tune3d(JSON.parse(JSON.stringify(style))).layers.find((l) => l.id === "building-3d");
    assert.equal(b.minzoom, 13, scheme);
    assert.deepEqual(b.paint["fill-extrusion-height"].slice(3, 6), [13, 0, 14], scheme);
    const n = K.tactical(JSON.parse(JSON.stringify(style)));
    const key = { background: "background-color", fill: "fill-color", line: "line-color", "fill-extrusion": "fill-extrusion-color", symbol: "text-color" };
    n.layers.forEach((l, i) => {
      const was = style.layers[i].paint && style.layers[i].paint[key[l.type]];
      assert.notDeepEqual(l.paint[key[l.type]], was, scheme + ": " + l.id + " recoloured");
    });
    assert.equal(n.layers.find((l) => l.id === "background").paint["background-color"], "#030a09");
  }
  assert.equal(K.coord(46.812345678, -71.2), "46.81235, -71.20000");
});

test("the words: 7 languages, the same keys and arities, the house rules (tu, ș ț, no あなた), the credit as the licence wants", () => {
  assert.deepEqual(Object.keys(K.STRINGS).sort(), [...LANGS].sort());
  const en = K.STRINGS.en;
  for (const l of LANGS) {
    const s = K.STRINGS[l];
    assert.deepEqual(Object.keys(s).sort(), Object.keys(en).sort(), l);
    for (const [k, v] of Object.entries(s)) {
      if (typeof en[k] === "function") { assert.equal(typeof v, "function", l + "." + k); assert.equal(v.length, en[k].length, l + "." + k); assert.ok(String(v("1", "2")).trim(), l + "." + k); }
      else assert.ok(typeof v === "string" && v.trim(), l + "." + k);
    }
  }
  const all = (l) => Object.values(K.STRINGS[l]).map((v) => (typeof v === "function" ? v("1", "2") : v)).join(" ");
  assert.doesNotMatch(all("fr"), /\b(vous|votre|vos)\b/i, "French says tu");
  assert.match(all("fr"), /Cherche /);
  assert.doesNotMatch(all("ro"), /[şţŞŢ]/, "Romanian: comma below");
  assert.doesNotMatch(all("ja"), /あなた/);
  assert.doesNotMatch(all("pt"), /\b(num|numa)\b/);
  assert.doesNotMatch(all("en"), /\bspot\b/i);
  assert.equal(K.CREDIT, "© OpenStreetMap contributors, ODbL");
});

test("the page: carte's files load in order, Nominatim in both CSP copies and only in connect-src, the map region labelled by MapLibre", () => {
  const html = read("index.html"), headers = read("_headers");
  const at = (s) => html.indexOf('<script src="' + s + '"></script>');
  assert.ok(at("core.js") < at("carte-core.js") && at("carte-core.js") < at("console.js"));
  assert.ok(at("console.js") < at("carte.js") && at("carte.js") < at("cats.js"), "after console.js (WNC_PAGE), before the categories");
  assert.match(html, /<link rel="stylesheet" href="carte\.css">/);
  assert.match(html, /<meta name="wn-geocode" content="">/);
  for (const csp of [/Content-Security-Policy" content="([^"]+)"/.exec(html)[1], /Content-Security-Policy: (.+)/.exec(headers)[1]]) {
    const dirs = Object.fromEntries(csp.split("; ").map((d) => { const p = d.split(" "); return [p[0], p.slice(1)]; }));
    assert.ok(dirs["connect-src"].includes("https://nominatim.openstreetmap.org"));
    for (const [k, v] of Object.entries(dirs)) if (k !== "connect-src") assert.ok(!v.some((x) => /nominatim/.test(x)), k);
  }
  assert.match(html, /<div class="map" id="map"><\/div>/, "no role=img hiding the zoom buttons");
  assert.match(read("console.js"), /WN\.map\(\$\("map"\), lang, \[-73\.6, 45\.5\], 2\.2, "wn-marker", T\.mapAria\)/);
});

test("carte.js: text only, searches on Enter or the button (no search-as-you-type), no referrer, no cookies, the demo hook in the demo only", () => {
  const js = read("carte.js");
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setAttribute\("style"/);
  assert.doesNotMatch(js, /addEventListener\("input"/, "Nominatim's policy: no autocomplete");
  assert.match(js, /if \(e\.key === "Enter"\) \{ e\.preventDefault\(\); run\(\); \}/);
  assert.match(js, /fetch\(url, \{ credentials: "omit", referrerPolicy: "no-referrer"/);
  assert.match(js, /if \(A\.demo\) root\.WNC_ED_MAP = ed\.gl;/);
  assert.match(js, /a\.rel = "noopener noreferrer"/);
  assert.match(js, /duration: reduced \? 0 :/, "no flight under reduced motion");
  // a vertex dragged off the map is let go (the window hears the release)
  assert.match(js, /ends\.forEach\(function \(t\) \{ root\.addEventListener\(t, up, true\); \}\);/);
  // a city: no place search, the camera held, the clicks outside ignored
  assert.match(js, /gl\.setMaxBounds\(mask \? K\.cityBounds\(mask\.box\) : null\);/);
  assert.match(js, /place\.classList\.toggle\("hidden", !!mask\);/);
  assert.match(read("console.js"), /if \(window\.WNC_PAGE\.outside && window\.WNC_PAGE\.outside\(c\.ix, c\.iy\)\) return;/);
});

test("map.js: the console's look through restyle(), and a plain background when a style can't load", () => {
  const js = fs.readFileSync(path.join(__dirname, "map.js"), "utf8");
  assert.match(js, /return extra \? extra\(style\) : style;/);
  assert.match(js, /restyle: function \(fn, dk\) \{ extra = fn; night = !!\(fn && dk\); paint\(\); \}/);
  assert.match(js, /map\.on\("error", function \(\) \{/);
  assert.match(js, /map\.setStyle\(\{ version: 8, sources: \{\}, layers: \[\{ id: "background", type: "background"/);
});
