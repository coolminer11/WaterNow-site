/*
 * The console's map tools, the pure parts (docs/work/console-carte-2026-12-15.md): a city's boundary from OpenStreetMap
 * (Nominatim) made editable (rings, simplification to a sane number of vertices, area on the equal-area grid, crossing
 * edges, GeoJSON for stats_org_save), the mask that keeps a city's map inside its territory, and the map's looks (3D
 * buildings from zoom 13, the night "tactical" style). Its words in the 7 languages. No DOM here: carte.js draws, and
 * site/assets/console-carte.test.js checks this file in node.
 */
(function (root) {
  "use strict";
  var C = typeof module === "object" && module.exports ? require("./core.js") : root.WNC;

  // ---- Nominatim (https://operations.osmfoundation.org/policies/nominatim/): searched on Enter or the button only (the
  // policy forbids search-as-you-type), at most one request a second, answers kept for the session, the credit shown. ----
  var NOMINATIM = "https://nominatim.openstreetmap.org/";
  var GAP_MS = 1100;
  function searchUrl(base, q, lang, cities) {
    var p = new URLSearchParams({ q: String(q).trim().slice(0, 200), format: "jsonv2", limit: "8", "accept-language": lang });
    if (cities) { p.set("polygon_geojson", "1"); p.set("polygon_threshold", "0.0005"); p.set("featureType", "settlement"); }
    return (base || NOMINATIM) + "search?" + p.toString();
  }
  /** When the next request may leave: one second after the last one, never before now. */
  function nextSlot(last, now) { return Math.max(now, (last || 0) + GAP_MS); }
  /** Nominatim's answer, kept to what the page shows: [{name, label, bbox: [w, s, e, n], shape|null, center}]. */
  function cleanResults(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 8).map(function (r) {
      if (!r || typeof r !== "object") return null;
      var lat = Number(r.lat), lon = Number(r.lon), b = Array.isArray(r.boundingbox) ? r.boundingbox.map(Number) : [];
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
      var bbox = b.length === 4 && b.every(isFinite) ? [b[2], b[0], b[3], b[1]] : [lon - 0.02, lat - 0.02, lon + 0.02, lat + 0.02];
      var label = C.text(r.display_name, 160);
      return { name: C.text(r.name, 80) || label.split(",")[0], label: label, kind: C.text(r.addresstype || r.type, 30),
               bbox: bbox, center: [lon, lat], shape: toShape(r.geojson) };
    }).filter(Boolean);
  }

  // ---- Shapes: [polygon][ring][vertex] = [lon, lat], rings open (the last vertex isn't the first again) ----
  function okPt(p) { return Array.isArray(p) && p.length >= 2 && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; }
  function openRing(r) {
    if (!Array.isArray(r)) return null;
    var out = r.filter(okPt).map(function (p) { return [Number(p[0]), Number(p[1])]; });
    if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
    return out.length >= 3 ? out : null;
  }
  /** A GeoJSON Polygon or MultiPolygon (or a Feature of one) as a shape; anything else (a point, a line): null. */
  function toShape(g) {
    if (g && g.type === "Feature") g = g.geometry;
    if (!g || !Array.isArray(g.coordinates)) return null;
    var polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : null;
    if (!polys) return null;
    var out = polys.map(function (poly) {
      if (!Array.isArray(poly)) return null;
      var rings = poly.map(openRing);
      return rings[0] ? [rings[0]].concat(rings.slice(1).filter(Boolean)) : null;
    }).filter(Boolean);
    return out.length ? out : null;
  }
  /** The GeoJSON stats_org_save takes: a Polygon, or a MultiPolygon for islands; closed rings, 5 decimals (about 1 m). */
  function toGeoJSON(shape) {
    var r5 = function (v) { return Math.round(v * 1e5) / 1e5; };
    var polys = shape.map(function (poly) {
      return poly.map(function (ring) { var r = ring.map(function (p) { return [r5(p[0]), r5(p[1])]; }); r.push(r.slice(0)[0].slice()); return r; });
    });
    return polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
  }
  function count(shape) { var n = 0; shape.forEach(function (poly) { poly.forEach(function (r) { n += r.length; }); }); return n; }
  function bbox(shape) {
    var b = [180, 90, -180, -90];
    shape.forEach(function (poly) { poly[0].forEach(function (p) {
      b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
    }); });
    return b;
  }
  function xy(p) { return C.easeForward(p[1], p[0]); } // metres on the equal-area grid
  function ringArea(r) { // m², positive either way round
    var s = 0;
    for (var i = 0, n = r.length; i < n; i++) { var a = xy(r[i]), b = xy(r[(i + 1) % n]); s += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(s) / 2;
  }
  /** Area in km² on EASE-Grid 2.0 (equal-area, so exact up to the edges' curvature): outer rings minus their holes. */
  function areaKm2(shape) {
    var s = 0;
    shape.forEach(function (poly) { poly.forEach(function (r, i) { s += (i ? -1 : 1) * ringArea(r); }); });
    return s / 1e6;
  }
  // Douglas-Peucker on a ring (in metres), keeping its two farthest-apart anchors (the first vertex and the one farthest
  // from it), so a closed ring never collapses to a line.
  function dp(pts, tol) {
    var keep = new Uint8Array(pts.length), stack = [[0, pts.length - 1]];
    keep[0] = keep[pts.length - 1] = 1;
    while (stack.length) {
      var s = stack.pop(), a = pts[s[0]], b = pts[s[1]], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, best = -1, at = 0;
      for (var i = s[0] + 1; i < s[1]; i++) {
        var t = L ? Math.max(0, Math.min(1, ((pts[i][0] - a[0]) * dx + (pts[i][1] - a[1]) * dy) / L)) : 0;
        var ex = a[0] + t * dx - pts[i][0], ey = a[1] + t * dy - pts[i][1], d = ex * ex + ey * ey;
        if (d > best) { best = d; at = i; }
      }
      if (best > tol * tol) { keep[at] = 1; stack.push([s[0], at], [at, s[1]]); }
    }
    return keep;
  }
  function simplifyRing(ring, tol) {
    if (!tol || ring.length <= 4) return ring.slice();
    var m = ring.map(xy), far = 0, fd = -1;
    m.forEach(function (p, i) { var d = Math.pow(p[0] - m[0][0], 2) + Math.pow(p[1] - m[0][1], 2); if (d > fd) { fd = d; far = i; } });
    var k1 = dp(m.slice(0, far + 1), tol), k2 = dp(m.slice(far).concat([m[0]]), tol), out = [];
    for (var i = 0; i <= far; i++) if (k1[i]) out.push(ring[i]);
    for (var j = 1; j < k2.length - 1; j++) if (k2[j]) out.push(ring[far + j]);
    return out;
  }
  /**
   * The shape with at most [cap] vertices in all (the editor stays quick and the vertices stay grabbable): Douglas-Peucker
   * with a tolerance doubled from 5 m until it fits. A ring left with fewer than 3 vertices goes (a speck of an island,
   * a tiny hole). {shape, tol (m), before, after}.
   */
  function simplify(shape, cap) {
    var before = count(shape), tol = 0, out = shape;
    while (count(out) > cap && tol < 2e5) {
      tol = tol ? tol * 2 : 5;
      out = shape.map(function (poly) {
        var rings = poly.map(function (r) { return simplifyRing(r, tol); });
        return rings[0].length >= 3 ? [rings[0]].concat(rings.slice(1).filter(function (r) { return r.length >= 3; })) : null;
      }).filter(Boolean);
      if (!out.length) { var r0 = shape[0][0], n = r0.length; out = [[[r0[0], r0[Math.floor(n / 3)], r0[Math.floor(2 * n / 3)]]]]; } // never nothing: a triangle
    }
    return { shape: out, tol: tol, before: before, after: count(out) };
  }
  // Two segments cross (touching at a shared end doesn't count: neighbours always do).
  function cross(a, b, c, d) {
    var o = function (p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); };
    var d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  }
  /** Does any ring cross itself? (PostGIS refuses such a territory: the page says so before saving.) */
  function crossing(shape) {
    // ponytail: every pair of edges in a ring, O(n²) (600 vertices: well under a millisecond's worth of pairs per ring);
    // rings of one polygon against each other are left to the server's ST_IsValid.
    for (var p = 0; p < shape.length; p++) for (var r = 0; r < shape[p].length; r++) {
      var g = shape[p][r], n = g.length;
      for (var i = 0; i < n; i++) for (var j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (cross(g[i], g[(i + 1) % n], g[j], g[(j + 1) % n])) return true;
      }
    }
    return false;
  }
  /** A square of [km] a side around [lon, lat] (a place Nominatim knows no boundary for: a start to adjust). */
  function square(lon, lat, km) {
    var m = C.easeForward(lat, lon), h = km * 500, a = C.easeInverse(m[0] - h, m[1] - h), b = C.easeInverse(m[0] + h, m[1] + h);
    return [[[[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]]];
  }

  // ---- A city's map stops at its territory: everything outside under an opaque mask, the camera kept around it ----
  /**
   * From the answer's territory rows ([iy, first ix, last ix], the cells whose centre is inside) and its cells with
   * activity: {mask: GeoJSON (the world minus the territory's box, then the box's cells that aren't the territory),
   * box: [w, s, e, n] in degrees, inside(ix, iy)}. Null without a territory.
   */
  function cityMask(rows, cells) {
    if (!Array.isArray(rows) || !rows.length) return null;
    var inside = new Set(), ix0 = Infinity, ix1 = -Infinity, iy0 = Infinity, iy1 = -Infinity;
    var add = function (ix, iy) { inside.add(ix + ":" + iy); ix0 = Math.min(ix0, ix); ix1 = Math.max(ix1, ix); iy0 = Math.min(iy0, iy); iy1 = Math.max(iy1, iy); };
    rows.forEach(function (r) { for (var ix = r[1]; ix <= r[2]; ix++) add(ix, r[0]); });
    (cells || []).forEach(function (c) { add(c.ix, c.iy); }); // a point near the edge keeps its cell
    ix0 -= 2; ix1 += 2; iy0 -= 2; iy1 += 2; // a margin of 2 km all round, masked too
    var sw = C.easeInverse(ix0 * 1000, iy0 * 1000), ne = C.easeInverse((ix1 + 1) * 1000, (iy1 + 1) * 1000);
    var box = [sw[0], sw[1], ne[0], ne[1]];
    var world = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [
      [[-180, -85.06], [180, -85.06], [180, 85.06], [-180, 85.06], [-180, -85.06]],
      [[box[0], box[1]], [box[0], box[3]], [box[2], box[3]], [box[2], box[1]], [box[0], box[1]]]] } };
    var near = C.rowRuns(ix0, ix1, iy0, iy1, 1000, function (ix, iy) { return inside.has(ix + ":" + iy) ? null : 1; });
    // The edge: each side of an inside cell whose neighbour is outside (cells are upright: x gives the longitude, y the latitude).
    var lon = function (ix) { return C.easeInverse(ix * 1000, 0)[0]; }, lat = function (iy) { return C.easeInverse(0, iy * 1000)[1]; };
    var segs = [], has = function (ix, iy) { return inside.has(ix + ":" + iy); };
    inside.forEach(function (k) {
      var i = k.indexOf(":"), ix = +k.slice(0, i), iy = +k.slice(i + 1), w = lon(ix), e = lon(ix + 1), s = lat(iy), n = lat(iy + 1);
      if (!has(ix, iy - 1)) segs.push([[w, s], [e, s]]);
      if (!has(ix, iy + 1)) segs.push([[w, n], [e, n]]);
      if (!has(ix - 1, iy)) segs.push([[w, s], [w, n]]);
      if (!has(ix + 1, iy)) segs.push([[e, s], [e, n]]);
    });
    return { mask: { type: "FeatureCollection", features: [world].concat(near) }, box: box,
             edge: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: segs } },
             inside: has };
  }
  /** The camera's limit for a city: its box widened by half its size each way (room to pan, nothing far). */
  function cityBounds(box) {
    var w = (box[2] - box[0]) / 2 + 0.02, h = (box[3] - box[1]) / 2 + 0.02;
    return [[Math.max(-180, box[0] - w), Math.max(-85, box[1] - h)], [Math.min(180, box[2] + w), Math.min(85, box[3] + h)]];
  }

  // ---- Looks ----
  /** 3D buildings from zoom 13 (the style shows them from 15): their heights rise in from 13 to 14. */
  function tune3d(style) {
    style.layers.forEach(function (l) {
      if (l.id !== "building-3d") return;
      l.minzoom = 13;
      ["fill-extrusion-height", "fill-extrusion-base"].forEach(function (k) {
        var v = l.paint[k];
        if (Array.isArray(v) && v[0] === "interpolate") { v[3] = 13; v[5] = 14; }
      });
    });
    return style;
  }
  // The night « tactical » palette: near-black ground, the water a deep teal, roads and labels in a phosphor green,
  // buildings glowing faintly by height. Applied over the dark style.
  var TAC = { ground: "#030a09", land: "#06120f", green: "#071a14", water: "#05262b", waterLine: "#0b4a52", building: "#0b1f1b",
              major: "#1f9e7a", minor: "#13493d", path: "#0f3a31", border: "#2a8f76", text: "#8df5cf", halo: "#010504" };
  function tactical(style) {
    style.layers.forEach(function (l) {
      var p = l.paint = l.paint || {}, id = l.id + " " + (l["source-layer"] || "");
      if (l.type === "background") p["background-color"] = TAC.ground;
      else if (l.type === "fill") {
        p["fill-color"] = /water/.test(id) ? TAC.water : /building/.test(id) ? TAC.building : /park|wood|grass|green/.test(id) ? TAC.green : TAC.land;
        if (p["fill-outline-color"]) p["fill-outline-color"] = TAC.minor;
      } else if (l.type === "line") {
        p["line-color"] = /water/.test(id) ? TAC.waterLine : /boundary/.test(id) ? TAC.border : /path|cycle/.test(id) ? TAC.path
          : /rail/.test(id) ? TAC.minor : /casing/.test(id) ? TAC.ground : TAC.minor;
        if (/^(road|bridge) /.test(id)) p["line-color"] = ["match", ["get", "class"], ["motorway", "trunk", "primary"], TAC.major, ["secondary", "tertiary"], "#176b56", TAC.minor];
      } else if (l.type === "fill-extrusion") {
        p["fill-extrusion-color"] = ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, "#0c2420", 40, "#11463b", 150, "#1d7a63"];
      } else if (l.type === "symbol") { p["text-color"] = TAC.text; p["text-halo-color"] = TAC.halo; }
    });
    return style;
  }
  /** "46.81234, -71.20801" (5 decimals: about 1 m), the coordinates' readout. */
  function coord(lat, lon) { return lat.toFixed(5) + ", " + lon.toFixed(5); }

  // ---- Words (French « tu »; the credit stays OpenStreetMap's own wording, the licence asks for it) ----
  var CREDIT = "© OpenStreetMap contributors, ODbL";
  var STRINGS = {
    en: {
      hud: "Map layers", lPoints: "Points", lGrid: "Grid", lTerritory: "Territory", l3d: "3D", lNight: "Night",
      hPoints: "Show the water points", hGrid: "Show the 1 km grid", hTerritory: "Show the territory's edge", h3d: "Tilt the map: 3D buildings from zoom 13",
      hNight: "Night map, high contrast", coords: "Pointer position", cityOnly: "The map stops at the territory's edge: nothing outside it is shown.",
      place: "Find a place", go: "Search", searching: "Searching…", none: "Nothing found.", searchFailed: "The search isn't answering. Try again in a moment.",
      results: "Search results", noShape: "no boundary known", edTitle: "Boundary",
      edLead: "Find any city in the world: its boundary from OpenStreetMap draws itself and fills the territory. Then adjust it.",
      cityPh: "City (Québec, Lyon, 東京…)", edMap: "Map of the city's boundary", undo: "Undo", reset: "Back to the automatic boundary",
      removePt: "Remove the point", newCity: "New city", edit: "Edit the boundary", editing: function (n) { return "Editing " + n; },
      area: function (s) { return "≈ " + s + " km²"; }, vertices: function (s) { return s + " vertices"; }, parts: function (s) { return s + " parts"; },
      simplified: function (a, b) { return "Simplified to " + a + " vertices (the original has " + b + ")."; },
      squareNote: "OpenStreetMap knows no boundary here: a 5 km square to adjust.",
      crossWarn: "Some edges cross: move a point to pull them apart.", bigWarn: "Over 20,000 km²: make the area smaller.",
      emptyWarn: "Find a city, or paste a GeoJSON.", help: "Drag a point to move it · click a hollow point to add one · right-click a point to remove it.",
      keys: "Keyboard (on the map): [ and ] pick a point, the arrows move it, Delete removes it, Esc lets go.",
      paste: "Paste a GeoJSON", load: "Load", badGeo: "That isn't a GeoJSON Polygon or MultiPolygon.", saveShape: "Save the boundary"
    },
    fr: {
      hud: "Calques de la carte", lPoints: "Points", lGrid: "Grille", lTerritory: "Territoire", l3d: "3D", lNight: "Nuit",
      hPoints: "Afficher les points d'eau", hGrid: "Afficher la grille de 1 km", hTerritory: "Afficher la limite du territoire", h3d: "Incliner la carte : les bâtiments en 3D dès le zoom 13",
      hNight: "Carte de nuit, contraste élevé", coords: "Position du pointeur", cityOnly: "La carte s'arrête à la limite du territoire : rien n'est montré au-delà.",
      place: "Trouver un lieu", go: "Chercher", searching: "Recherche…", none: "Rien trouvé.", searchFailed: "La recherche ne répond pas. Réessaie dans un moment.",
      results: "Résultats de la recherche", noShape: "aucune limite connue", edTitle: "Délimitation",
      edLead: "Cherche n'importe quelle ville du monde : sa limite (OpenStreetMap) se dessine et remplit le territoire. Ajuste-la ensuite.",
      cityPh: "Ville (Québec, Lyon, 東京…)", edMap: "Carte de la limite de la ville", undo: "Annuler", reset: "Revenir à la limite automatique",
      removePt: "Enlever le point", newCity: "Nouvelle ville", edit: "Modifier la délimitation", editing: function (n) { return "Modification : " + n; },
      area: function (s) { return "≈ " + s + " km²"; }, vertices: function (s) { return s + " sommets"; }, parts: function (s) { return s + " parties"; },
      simplified: function (a, b) { return "Simplifiée à " + a + " sommets (l'originale en a " + b + ")."; },
      squareNote: "OpenStreetMap ne connaît pas de limite ici : un carré de 5 km à ajuster.",
      crossWarn: "Des bords se croisent : déplace un point pour les séparer.", bigWarn: "Plus de 20 000 km² : réduis la zone.",
      emptyWarn: "Cherche une ville ou colle un GeoJSON.", help: "Glisse un point pour le déplacer · clique sur un point creux pour en ajouter un · clic droit sur un point pour l'enlever.",
      keys: "Clavier (sur la carte) : [ et ] choisissent un point, les flèches le déplacent, Suppr l'enlève, Échap le relâche.",
      paste: "Coller un GeoJSON", load: "Charger", badGeo: "Ce n'est pas un GeoJSON Polygon ou MultiPolygon.", saveShape: "Enregistrer la délimitation"
    },
    es: {
      hud: "Capas del mapa", lPoints: "Puntos", lGrid: "Cuadrícula", lTerritory: "Territorio", l3d: "3D", lNight: "Noche",
      hPoints: "Mostrar los puntos de agua", hGrid: "Mostrar la cuadrícula de 1 km", hTerritory: "Mostrar el límite del territorio", h3d: "Inclinar el mapa: edificios en 3D desde el zoom 13",
      hNight: "Mapa nocturno, alto contraste", coords: "Posición del puntero", cityOnly: "El mapa termina en el límite del territorio: no se muestra nada fuera de él.",
      place: "Buscar un lugar", go: "Buscar", searching: "Buscando…", none: "No se encontró nada.", searchFailed: "La búsqueda no responde. Inténtalo de nuevo en un momento.",
      results: "Resultados de la búsqueda", noShape: "sin límite conocido", edTitle: "Límite",
      edLead: "Busca cualquier ciudad del mundo: su límite (OpenStreetMap) se dibuja solo y llena el territorio. Luego ajústalo.",
      cityPh: "Ciudad (Québec, Lyon, 東京…)", edMap: "Mapa del límite de la ciudad", undo: "Deshacer", reset: "Volver al límite automático",
      removePt: "Quitar el punto", newCity: "Nueva ciudad", edit: "Editar el límite", editing: function (n) { return "Editando: " + n; },
      area: function (s) { return "≈ " + s + " km²"; }, vertices: function (s) { return s + " vértices"; }, parts: function (s) { return s + " partes"; },
      simplified: function (a, b) { return "Simplificado a " + a + " vértices (el original tiene " + b + ")."; },
      squareNote: "OpenStreetMap no conoce ningún límite aquí: un cuadrado de 5 km para ajustar.",
      crossWarn: "Algunos bordes se cruzan: mueve un punto para separarlos.", bigWarn: "Más de 20 000 km²: reduce la zona.",
      emptyWarn: "Busca una ciudad o pega un GeoJSON.", help: "Arrastra un punto para moverlo · haz clic en un punto hueco para añadir uno · clic derecho en un punto para quitarlo.",
      keys: "Teclado (en el mapa): [ y ] eligen un punto, las flechas lo mueven, Supr lo quita, Esc lo suelta.",
      paste: "Pegar un GeoJSON", load: "Cargar", badGeo: "No es un GeoJSON Polygon ni MultiPolygon.", saveShape: "Guardar el límite"
    },
    de: {
      hud: "Kartenebenen", lPoints: "Punkte", lGrid: "Raster", lTerritory: "Gebiet", l3d: "3D", lNight: "Nacht",
      hPoints: "Wasserstellen zeigen", hGrid: "Das 1-km-Raster zeigen", hTerritory: "Die Gebietsgrenze zeigen", h3d: "Karte neigen: Gebäude in 3D ab Zoomstufe 13",
      hNight: "Nachtkarte, hoher Kontrast", coords: "Position des Zeigers", cityOnly: "Die Karte endet an der Gebietsgrenze: Außerhalb wird nichts gezeigt.",
      place: "Einen Ort finden", go: "Suchen", searching: "Suche läuft…", none: "Nichts gefunden.", searchFailed: "Die Suche antwortet nicht. Versuch es gleich noch einmal.",
      results: "Suchergebnisse", noShape: "keine Grenze bekannt", edTitle: "Grenze",
      edLead: "Such eine beliebige Stadt der Welt: Ihre Grenze (OpenStreetMap) zeichnet sich selbst und füllt das Gebiet. Danach passt du sie an.",
      cityPh: "Stadt (Québec, Lyon, 東京…)", edMap: "Karte der Stadtgrenze", undo: "Rückgängig", reset: "Zurück zur automatischen Grenze",
      removePt: "Punkt entfernen", newCity: "Neue Stadt", edit: "Grenze bearbeiten", editing: function (n) { return "Bearbeitung: " + n; },
      area: function (s) { return "≈ " + s + " km²"; }, vertices: function (s) { return s + " Eckpunkte"; }, parts: function (s) { return s + " Teile"; },
      simplified: function (a, b) { return "Vereinfacht auf " + a + " Eckpunkte (das Original hat " + b + ")."; },
      squareNote: "OpenStreetMap kennt hier keine Grenze: ein Quadrat von 5 km zum Anpassen.",
      crossWarn: "Einige Kanten kreuzen sich: Verschieb einen Punkt, um sie zu trennen.", bigWarn: "Über 20.000 km²: Verkleinere das Gebiet.",
      emptyWarn: "Such eine Stadt oder füge ein GeoJSON ein.", help: "Zieh einen Punkt, um ihn zu verschieben · klick auf einen hohlen Punkt, um einen hinzuzufügen · Rechtsklick auf einen Punkt entfernt ihn.",
      keys: "Tastatur (auf der Karte): [ und ] wählen einen Punkt, die Pfeile verschieben ihn, Entf entfernt ihn, Esc lässt ihn los.",
      paste: "GeoJSON einfügen", load: "Laden", badGeo: "Das ist kein GeoJSON-Polygon oder -MultiPolygon.", saveShape: "Grenze speichern"
    },
    pt: {
      hud: "Camadas do mapa", lPoints: "Pontos", lGrid: "Grade", lTerritory: "Território", l3d: "3D", lNight: "Noite",
      hPoints: "Mostrar os pontos de água", hGrid: "Mostrar a grade de 1 km", hTerritory: "Mostrar o limite do território", h3d: "Inclinar o mapa: prédios em 3D a partir do zoom 13",
      hNight: "Mapa noturno, alto contraste", coords: "Posição do ponteiro", cityOnly: "O mapa termina no limite do território: nada fora dele é mostrado.",
      place: "Encontrar um lugar", go: "Buscar", searching: "Buscando…", none: "Nada encontrado.", searchFailed: "A busca não está respondendo. Tente de novo daqui a pouco.",
      results: "Resultados da busca", noShape: "nenhum limite conhecido", edTitle: "Limite",
      edLead: "Busque qualquer cidade do mundo: o limite dela (OpenStreetMap) se desenha sozinho e preenche o território. Depois, ajuste.",
      cityPh: "Cidade (Québec, Lyon, 東京…)", edMap: "Mapa do limite da cidade", undo: "Desfazer", reset: "Voltar ao limite automático",
      removePt: "Remover o ponto", newCity: "Nova cidade", edit: "Editar o limite", editing: function (n) { return "Editando: " + n; },
      area: function (s) { return "≈ " + s + " km²"; }, vertices: function (s) { return s + " vértices"; }, parts: function (s) { return s + " partes"; },
      simplified: function (a, b) { return "Simplificado para " + a + " vértices (o original tem " + b + ")."; },
      squareNote: "O OpenStreetMap não conhece nenhum limite aqui: um quadrado de 5 km para ajustar.",
      crossWarn: "Algumas bordas se cruzam: mova um ponto para separá-las.", bigWarn: "Mais de 20.000 km²: diminua a área.",
      emptyWarn: "Busque uma cidade ou cole um GeoJSON.", help: "Arraste um ponto para movê-lo · clique em um ponto vazado para adicionar um · clique com o botão direito em um ponto para removê-lo.",
      keys: "Teclado (no mapa): [ e ] escolhem um ponto, as setas o movem, Delete o remove, Esc o solta.",
      paste: "Colar um GeoJSON", load: "Carregar", badGeo: "Isso não é um GeoJSON Polygon ou MultiPolygon.", saveShape: "Salvar o limite"
    },
    ja: {
      hud: "地図のレイヤー", lPoints: "地点", lGrid: "グリッド", lTerritory: "区域", l3d: "3D", lNight: "夜間",
      hPoints: "給水地点を表示", hGrid: "1 km グリッドを表示", hTerritory: "区域の境界を表示", h3d: "地図を傾ける：ズーム 13 から建物を 3D で表示",
      hNight: "夜間用の高コントラスト地図", coords: "ポインターの位置", cityOnly: "地図は区域の境界までです。区域の外は表示されません。",
      place: "場所を探す", go: "検索", searching: "検索中…", none: "見つかりませんでした。", searchFailed: "検索が応答しません。少ししてからもう一度お試しください。",
      results: "検索結果", noShape: "境界の情報なし", edTitle: "境界",
      edLead: "世界中のどの都市でも検索できます。OpenStreetMap の境界が自動で描かれ、区域になります。そのあと調整できます。",
      cityPh: "都市（Québec、Lyon、東京…）", edMap: "都市の境界の地図", undo: "元に戻す", reset: "自動の境界に戻す",
      removePt: "点を削除", newCity: "新しい自治体", edit: "境界を編集", editing: function (n) { return "編集中：" + n; },
      area: function (s) { return "約 " + s + " km²"; }, vertices: function (s) { return "頂点 " + s + " 個"; }, parts: function (s) { return s + " つの部分"; },
      simplified: function (a, b) { return "頂点を " + a + " 個に簡略化しました（元は " + b + " 個）。"; },
      squareNote: "OpenStreetMap にこの場所の境界はありません。調整用の 5 km 四方の範囲です。",
      crossWarn: "辺が交差しています。点を動かして離してください。", bigWarn: "20,000 km² を超えています。範囲を小さくしてください。",
      emptyWarn: "都市を検索するか、GeoJSON を貼り付けてください。", help: "点をドラッグして移動・白抜きの点をクリックして追加・点を右クリックして削除。",
      keys: "キーボード（地図上）：[ と ] で点を選び、矢印キーで移動、Delete で削除、Esc で選択を解除。",
      paste: "GeoJSON を貼り付け", load: "読み込む", badGeo: "GeoJSON の Polygon または MultiPolygon ではありません。", saveShape: "境界を保存"
    },
    ro: {
      hud: "Straturile hărții", lPoints: "Puncte", lGrid: "Grilă", lTerritory: "Teritoriu", l3d: "3D", lNight: "Noapte",
      hPoints: "Arată punctele de apă", hGrid: "Arată grila de 1 km", hTerritory: "Arată limita teritoriului", h3d: "Înclină harta: clădiri 3D de la zoomul 13",
      hNight: "Hartă de noapte, contrast ridicat", coords: "Poziția cursorului", cityOnly: "Harta se oprește la limita teritoriului: nimic din afara lui nu e arătat.",
      place: "Găsește un loc", go: "Caută", searching: "Se caută…", none: "Nu s-a găsit nimic.", searchFailed: "Căutarea nu răspunde. Încearcă din nou peste puțin timp.",
      results: "Rezultatele căutării", noShape: "nicio limită cunoscută", edTitle: "Delimitare",
      edLead: "Caută orice oraș din lume: limita lui (OpenStreetMap) se desenează singură și umple teritoriul. Apoi o ajustezi.",
      cityPh: "Oraș (Québec, Lyon, 東京…)", edMap: "Harta limitei orașului", undo: "Anulează", reset: "Înapoi la limita automată",
      removePt: "Elimină punctul", newCity: "Oraș nou", edit: "Modifică delimitarea", editing: function (n) { return "Se modifică: " + n; },
      area: function (s) { return "≈ " + s + " km²"; }, vertices: function (s) { return s + " vârfuri"; }, parts: function (s) { return s + " părți"; },
      simplified: function (a, b) { return "Simplificată la " + a + " vârfuri (originalul are " + b + ")."; },
      squareNote: "OpenStreetMap nu cunoaște nicio limită aici: un pătrat de 5 km de ajustat.",
      crossWarn: "Unele margini se intersectează: mută un punct ca să le separi.", bigWarn: "Peste 20.000 km²: micșorează zona.",
      emptyWarn: "Caută un oraș sau lipește un GeoJSON.", help: "Trage un punct ca să-l muți · dă clic pe un punct gol ca să adaugi unul · clic dreapta pe un punct ca să-l elimini.",
      keys: "Tastatură (pe hartă): [ și ] aleg un punct, săgețile îl mută, Delete îl elimină, Esc îl eliberează.",
      paste: "Lipește un GeoJSON", load: "Încarcă", badGeo: "Nu e un GeoJSON Polygon sau MultiPolygon.", saveShape: "Salvează delimitarea"
    }
  };

  var api = { NOMINATIM: NOMINATIM, GAP_MS: GAP_MS, CREDIT: CREDIT, STRINGS: STRINGS, searchUrl: searchUrl, nextSlot: nextSlot,
              cleanResults: cleanResults, toShape: toShape, toGeoJSON: toGeoJSON, count: count, bbox: bbox, areaKm2: areaKm2,
              simplify: simplify, crossing: crossing, square: square, cityMask: cityMask, cityBounds: cityBounds, tune3d: tune3d,
              tactical: tactical, coord: coord };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WNK = api;
})(this);
