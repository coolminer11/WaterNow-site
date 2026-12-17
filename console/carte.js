/*
 * The console's map tools (docs/work/console-carte-2026-12-15.md; the pure parts and the words in carte-core.js):
 *  - on the overview's map: a floating panel (find a place and fly there, the layers: points, grid, territory, 3D
 *    buildings, the night map; the pointer's coordinates, zoom and 1 km cell), a scale, full screen, a card with the
 *    figures of the point or cell under the pointer; a city's map stops at its territory (everything outside masked,
 *    the camera held around it), for the city's members and for an admin viewing as the city;
 *  - in « Villes », the boundary editor: find any city (Nominatim), its boundary draws itself and fills the territory;
 *    drag, add or remove vertices, undo, back to the automatic boundary; saved through stats_org_save.
 * Text through textContent only. Motion off under prefers-reduced-motion.
 */
(function (root) {
  "use strict";
  var K = root.WNK, C = root.WNC, A = root.WNCAPP, P = root.WNC_PAGE, doc = root.document;
  if (!K || !C || !A || !P || !root.maplibregl) return;
  var lang = A.lang, W = K.STRINGS[lang] || K.STRINGS.en, T = A.T, reduced = A.reduced;
  var nf = new Intl.NumberFormat(lang), nf1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  var CAP = 600; // vertices the editor keeps at most (simplified past it)
  function meta(n) { var m = doc.querySelector('meta[name="' + n + '"]'); return m ? m.getAttribute("content") || "" : ""; }
  var GEO = meta("wn-geocode"); // empty: Nominatim itself; the preview points it at its recorded answers
  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(parent, txt, cls) { var b = el("button", cls == null ? "ghost small-btn" : cls, txt); b.type = "button"; parent.appendChild(b); return b; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  var dark = P.dark;
  function accent() { return dark.matches ? "#3395ff" : "#0066cc"; }

  // ---- Nominatim: on Enter or the button, one request a second (queued), answers kept for the session ----
  var last = 0, queue = Promise.resolve(), cache = new Map();
  function nominatim(q, cities) {
    var url = K.searchUrl(GEO, q, lang, cities);
    if (cache.has(url)) return cache.get(url);
    var p = queue.then(function () {
      return new Promise(function (ok) { setTimeout(ok, Math.max(0, K.nextSlot(last, Date.now()) - Date.now())); });
    }).then(function () {
      last = Date.now();
      return fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", headers: { Accept: "application/json" } });
    }).then(function (r) { if (!r.ok) throw new Error("nominatim " + r.status); return r.json(); }).then(K.cleanResults);
    queue = p.catch(function () { return null; });
    p.catch(function () { cache.delete(url); }); // a failure is asked again next time
    cache.set(url, p);
    return p;
  }
  function credit(parent) {
    var c = el("p", "wnk-credit"), a = el("a", null, K.CREDIT);
    a.href = "https://www.openstreetmap.org/copyright"; a.target = "_blank"; a.rel = "noopener noreferrer";
    c.appendChild(a); parent.appendChild(c);
  }
  /** A search field: [o.ph], o.cities (boundaries), o.pick(result). Results under it, arrows and Escape work. */
  function searchBox(o) {
    var box = el("div", "wnk-search"), row = el("div", "wnk-row"), inp = el("input", "input"), go = el("button", "ghost small-btn", W.go);
    go.type = "button";
    var list = el("ul", "wnk-results hidden"), say = el("p", "wnk-say", "");
    say.setAttribute("role", "status");
    inp.type = "search"; inp.placeholder = o.ph; inp.setAttribute("aria-label", o.ph); inp.maxLength = 200;
    inp.autocomplete = "off"; inp.spellcheck = false; inp.enterKeyHint = "search";
    list.setAttribute("aria-label", W.results);
    row.appendChild(inp); row.appendChild(go); box.appendChild(row); box.appendChild(say); box.appendChild(list);
    var seq = 0;
    function close() { list.classList.add("hidden"); clear(list); }
    function run() {
      var q = inp.value.trim();
      if (q.length < 2) return;
      var id = ++seq;
      say.textContent = W.searching; box.classList.add("busy"); close();
      nominatim(q, o.cities).then(function (rs) {
        if (id !== seq) return;
        box.classList.remove("busy");
        say.textContent = rs.length ? "" : W.none;
        rs.forEach(function (r) {
          var li = el("li"), b = btn(li, null, "wnk-res");
          b.appendChild(el("b", null, r.name));
          b.appendChild(el("span", null, r.label + (o.cities && !r.shape ? " · " + W.noShape : "")));
          b.addEventListener("click", function () { close(); say.textContent = ""; inp.value = r.name; o.pick(r); });
          list.appendChild(li);
        });
        list.classList.toggle("hidden", !rs.length);
      }, function () { if (id === seq) { box.classList.remove("busy"); say.textContent = W.searchFailed; } });
    }
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); run(); }
      else if (e.key === "ArrowDown" && list.firstChild) { e.preventDefault(); list.firstChild.firstChild.focus(); }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("keydown", function (e) {
      var li = e.target.parentNode;
      if (e.key === "ArrowDown" && li.nextSibling) { e.preventDefault(); li.nextSibling.firstChild.focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); (li.previousSibling ? li.previousSibling.firstChild : inp).focus(); }
      else if (e.key === "Escape") { close(); inp.focus(); }
    });
    go.addEventListener("click", run);
    credit(box);
    box.input = inp;
    return box;
  }

  // ---- The overview's map ----
  var gl = null, wrap = null, hud = null, xyOut = null, tip = null, mask = null, place = null, tg = {};
  var EMPTY = { type: "FeatureCollection", features: [] };
  var night = false;
  try { night = root.sessionStorage.getItem("wnc-night") === "1"; } catch (e) { night = false; }
  var LAYERS = { points: ["pts"], grid: ["cells-heat", "pop-fill", "cells-fill", "cells-line", "cells-sel"], territory: ["wnk-edge"] };
  var shown = { points: true, grid: true, territory: true };
  function look() { P.restyle(night ? function (s) { return K.tactical(K.tune3d(s)); } : K.tune3d, night); }
  function install() {
    gl = P.map();
    if (!gl || hud) return;
    wrap = gl.getContainer().parentNode;
    hud = el("div", "wnk-hud");
    hud.setAttribute("role", "group"); hud.setAttribute("aria-label", W.hud);
    place = searchBox({ ph: W.place, cities: false, pick: function (r) {
      gl.fitBounds([[r.bbox[0], r.bbox[1]], [r.bbox[2], r.bbox[3]]], { padding: 48, maxZoom: 15.5, duration: reduced ? 0 : 1800, essential: false });
    } });
    place.classList.add("wnk-place");
    hud.appendChild(place);
    var row = el("div", "wnk-tg");
    [["points", W.lPoints, W.hPoints], ["grid", W.lGrid, W.hGrid], ["territory", W.lTerritory, W.hTerritory], ["d3", W.l3d, W.h3d],
     ["night", W.lNight, W.hNight]].forEach(function (x) {
      var b = btn(row, x[1], "wnk-t"); b.title = x[2]; b.setAttribute("aria-label", x[2]); b.dataset.k = x[0];
      b.setAttribute("aria-pressed", String(x[0] === "d3" ? false : x[0] === "night" ? night : true));
      b.addEventListener("click", function () { toggle(x[0], b); });
      tg[x[0]] = b;
    });
    hud.appendChild(row);
    xyOut = el("output", "wnk-xy");
    xyOut.setAttribute("aria-label", W.coords);
    hud.appendChild(xyOut);
    wrap.appendChild(hud);
    tip = el("div", "wnk-tip hidden");
    tip.setAttribute("aria-hidden", "true"); // the pointer's card; the click opens the same figures in the side panel
    wrap.appendChild(tip);
    gl.addControl(new root.maplibregl.FullscreenControl({ container: wrap }), "top-right");
    gl.addControl(new root.maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");
    gl.on("styledata", mine);
    gl.on("pitchend", function () { tg.d3.setAttribute("aria-pressed", String(gl.getPitch() > 0)); });
    gl.on("move", function () { if (!pointer) readout(gl.getCenter()); });
    gl.on("mousemove", function (e) { pointer = e; if (!raf) raf = root.requestAnimationFrame(hover); });
    gl.on("mouseout", function () { pointer = null; hideTip(); readout(gl.getCenter()); });
    P.outside = function (ix, iy) { return !!mask && !mask.inside(ix, iy); };
    look();
    readout(gl.getCenter());
  }
  function toggle(k, b) {
    if (k === "d3") {
      var up = gl.getPitch() < 5;
      gl.easeTo(up ? { pitch: 60, bearing: -18, zoom: Math.max(gl.getZoom(), 14.5) } : { pitch: 0, bearing: 0 }, { duration: reduced ? 0 : 1200 });
      return;
    }
    if (k === "night") {
      night = !night; b.setAttribute("aria-pressed", String(night));
      try { root.sessionStorage.setItem("wnc-night", night ? "1" : "0"); } catch (e) { /* storage off: for this page only */ }
      wrap.classList.toggle("wnk-night", night);
      look();
      return;
    }
    shown[k] = !shown[k]; b.setAttribute("aria-pressed", String(shown[k]));
    visibility();
  }
  function visibility() {
    Object.keys(LAYERS).forEach(function (k) {
      LAYERS[k].forEach(function (id) { if (gl.getLayer(id)) gl.setLayoutProperty(id, "visibility", shown[k] ? "visible" : "none"); });
    });
  }
  // Our layers after each style load (console.js's come first): the mask over everything outside the territory, its edge.
  function mine() {
    try {
      var bg = gl.getLayer("background") ? gl.getPaintProperty("background", "background-color") : null;
      if (!gl.getSource("wnk-mask")) gl.addSource("wnk-mask", { type: "geojson", data: mask ? mask.mask : EMPTY });
      if (!gl.getSource("wnk-edge")) gl.addSource("wnk-edge", { type: "geojson", data: mask ? mask.edge : EMPTY });
      if (!gl.getLayer("wnk-mask")) gl.addLayer({ id: "wnk-mask", type: "fill", source: "wnk-mask", paint: { "fill-color": typeof bg === "string" ? bg : dark.matches ? "#0b1220" : "#eef2f5", "fill-opacity": 1, "fill-antialias": false } });
      if (!gl.getLayer("wnk-edge")) gl.addLayer({ id: "wnk-edge", type: "line", source: "wnk-edge", paint: { "line-color": night ? "#2bd49f" : accent(), "line-width": 2, "line-opacity": 0.9 } });
      visibility();
      wrap.classList.toggle("wnk-night", night);
    } catch (e) { /* the style is still loading: the next styledata */ }
  }
  // Each drawing of the figures: a city's territory, or none.
  function cityView() {
    var d = P.data();
    mask = d && Array.isArray(d.territory) && d.territory.length ? K.cityMask(d.territory, d.cells) : null;
    if (gl.getSource("wnk-mask")) gl.getSource("wnk-mask").setData(mask ? mask.mask : EMPTY);
    if (gl.getSource("wnk-edge")) gl.getSource("wnk-edge").setData(mask ? mask.edge : EMPTY);
    gl.setMaxBounds(mask ? K.cityBounds(mask.box) : null);
    tg.territory.classList.toggle("hidden", !mask);
    place.classList.toggle("hidden", !!mask); // a city has nowhere else to go
    var note = doc.getElementById("pointsNote"), line = note && note.querySelector(".wnk-city");
    if (note && mask && !line) { line = el("span", "wnk-city", " " + W.cityOnly); note.appendChild(line); }
    if (line && !mask) line.remove();
  }
  // ---- The pointer: coordinates, then the figures under it ----
  var pointer = null, raf = 0;
  function readout(ll, cell) {
    var c = cell || C.cellOf(ll.lat, ((ll.lng + 180) % 360 + 360) % 360 - 180);
    xyOut.textContent = K.coord(ll.lat, ll.lng) + " · z " + nf1.format(gl.getZoom()) + " · " + c.ix + "/" + c.iy;
  }
  function hideTip() { tip.classList.add("hidden"); }
  function hover() {
    raf = 0;
    var e = pointer;
    if (!e) return;
    var ll = e.lngLat.wrap(), c = C.cellOf(ll.lat, ll.lng);
    readout(e.lngLat, c);
    var ids = ["pts", "cells-fill", "pop-fill"].filter(function (id) { return gl.getLayer(id) && gl.getLayoutProperty(id, "visibility") !== "none"; });
    var f = ids.length ? gl.queryRenderedFeatures(e.point, { layers: ids }) : [];
    if (!f.length || (mask && !mask.inside(c.ix, c.iy) && f[0].layer.id !== "pts")) { hideTip(); return; }
    var info = f[0].layer.id === "pts" ? P.pointFacts(f[0].properties.id) : P.cellFacts(c.ix, c.iy);
    if (!info) { hideTip(); return; }
    clear(tip);
    tip.appendChild(el("b", null, info.title));
    if (info.sub) tip.appendChild(el("span", "wnk-sub", info.sub));
    var dl = el("dl");
    info.facts.forEach(function (x) { var r = el("div"); r.appendChild(el("dt", null, x[0])); r.appendChild(el("dd", x[2] ? "hid" : null, x[1])); dl.appendChild(r); });
    tip.appendChild(dl);
    tip.classList.remove("hidden");
    var w = wrap.clientWidth, h = wrap.clientHeight, tw = tip.offsetWidth, th = tip.offsetHeight;
    var x = e.point.x + 16, y = e.point.y + 16;
    if (x + tw > w - 8) x = e.point.x - tw - 16;
    if (y + th > h - 8) y = e.point.y - th - 16;
    tip.style.transform = "translate(" + Math.max(8, x) + "px, " + Math.max(8, y) + "px)";
  }
  doc.addEventListener("wnc:render", function () { install(); if (gl && hud) cityView(); });

  // ---- « Villes »: the boundary editor ----
  var ed = { node: null, gl: null, shape: null, auto: null, id: null, sel: null, undo: [], drag: null, save: null };
  /** The editor in [parent] (made once, moved back after each re-render of the card); save(id, name, geojson, msg, button). */
  function editor(parent, save) {
    ed.save = save;
    if (!ed.node) build();
    parent.appendChild(ed.node);
    // Measured once the card is back in the page (the parent may still be detached here).
    if (ed.gl) root.requestAnimationFrame(function () { ed.gl.resize(); });
    return ed.node;
  }
  function build() {
    var n = ed.node = el("div", "wnk-ed");
    ed.title = el("h3", null, W.edTitle); n.appendChild(ed.title);
    n.appendChild(el("p", "muted small", W.edLead));
    n.appendChild(searchBox({ ph: W.cityPh, cities: true, pick: picked }));
    var mw = el("div", "wnk-ed-wrap"), m = el("div", "wnk-ed-map");
    mw.appendChild(m); n.appendChild(mw);
    var tools = el("div", "wnk-ed-tools");
    ed.bUndo = btn(tools, W.undo); ed.bReset = btn(tools, W.reset); ed.bRemove = btn(tools, W.removePt);
    ed.stat = el("span", "wnk-stat"); tools.appendChild(ed.stat);
    n.appendChild(tools);
    ed.note = el("p", "note"); n.appendChild(ed.note);
    ed.warn = el("p", "wnk-warn"); ed.warn.setAttribute("role", "status"); n.appendChild(ed.warn);
    n.appendChild(el("p", "note", W.help + " " + W.keys));
    var det = el("details", "wnk-paste"), sum = el("summary", null, W.paste), ta = el("textarea", "input");
    ta.spellcheck = false; ta.setAttribute("aria-label", W.paste);
    ta.placeholder = '{"type":"Polygon","coordinates":[[[-71.4,46.7],[-71.1,46.7],[-71.1,46.95],[-71.4,46.95],[-71.4,46.7]]]}';
    det.appendChild(sum); det.appendChild(ta);
    var bl = btn(det, W.load); n.appendChild(det);
    bl.addEventListener("click", function () {
      var s = null;
      try { s = K.toShape(JSON.parse(ta.value)); } catch (e) { s = null; }
      if (!s) { ed.warn.textContent = W.badGeo; return; }
      var t = K.simplify(s, CAP);
      ed.note.textContent = t.after < t.before ? W.simplified(nf.format(t.after), nf.format(t.before)) : "";
      load(t.shape, true);
    });
    var sv = el("div", "wnk-ed-save"), l1 = el("label", "field", T.cityName);
    ed.name = el("input", "input"); ed.name.id = "wnkName"; ed.name.maxLength = 80; l1.htmlFor = "wnkName";
    var nb = el("div", "inline"); nb.appendChild(ed.name);
    ed.bSave = btn(nb, T.create, "primary"); ed.bNew = btn(nb, W.newCity, "ghost");
    sv.appendChild(l1); sv.appendChild(nb); n.appendChild(sv);
    ed.msg = el("p", "msg"); ed.msg.setAttribute("role", "status"); n.appendChild(ed.msg);
    ed.bUndo.addEventListener("click", function () { if (ed.undo.length) { ed.shape = JSON.parse(ed.undo.pop()); ed.sel = null; draw(); } });
    ed.bReset.addEventListener("click", function () { if (ed.auto) { push(); ed.shape = JSON.parse(JSON.stringify(ed.auto)); ed.sel = null; draw(); fit(); } });
    ed.bRemove.addEventListener("click", function () { if (ed.sel) remove(ed.sel); });
    ed.bNew.addEventListener("click", function () { reset(); ed.name.focus(); });
    ed.bSave.addEventListener("click", saveIt);
    // The map once it has a size (the card may be in a hidden category at first).
    var ro = new root.ResizeObserver(function () {
      if (!m.clientWidth) return;
      if (!ed.gl) mapIt(m); else ed.gl.resize();
    });
    ro.observe(m);
    draw();
  }
  function mapIt(m) {
    var w = root.WN.map(m, lang, [-30, 30], 1.3, "hidden", W.edMap);
    if (!w) return;
    ed.gl = w.gl;
    if (A.demo) root.WNC_ED_MAP = ed.gl; // the demo preview only: its captures drag the vertices (scripts/console-preview.mjs)
    ed.gl.on("styledata", edLayers);
    ed.gl.on("mousedown", "wnk-vx", grab);
    ed.gl.on("touchstart", "wnk-vx", grab);
    ed.gl.on("click", "wnk-mid", function (e) {
      var f = e.features[0].properties;
      push();
      var ring = ed.shape[f.p][f.r];
      ring.splice(f.v + 1, 0, [e.lngLat.lng, e.lngLat.lat]);
      ed.sel = { p: f.p, r: f.r, v: f.v + 1 };
      draw();
    });
    ed.gl.on("click", "wnk-vx", function (e) { var f = e.features[0].properties; ed.sel = { p: f.p, r: f.r, v: f.v }; draw(); });
    ed.gl.on("contextmenu", "wnk-vx", function (e) { e.preventDefault(); var f = e.features[0].properties; remove({ p: f.p, r: f.r, v: f.v }); });
    ["wnk-vx", "wnk-mid"].forEach(function (id) {
      ed.gl.on("mouseenter", id, function () { ed.gl.getCanvas().style.cursor = id === "wnk-vx" ? "grab" : "copy"; });
      ed.gl.on("mouseleave", id, function () { if (!ed.drag) ed.gl.getCanvas().style.cursor = ""; });
    });
    ed.gl.getCanvasContainer().addEventListener("keydown", keys, true);
  }
  function edLayers() {
    var g = ed.gl;
    try {
      ["wnk-fill", "wnk-vx", "wnk-mid"].forEach(function (s) { if (!g.getSource(s)) g.addSource(s, { type: "geojson", data: EMPTY }); });
      var a = accent();
      if (!g.getLayer("wnk-fill")) g.addLayer({ id: "wnk-fill", type: "fill", source: "wnk-fill", paint: { "fill-color": a, "fill-opacity": 0.16 } });
      if (!g.getLayer("wnk-line")) g.addLayer({ id: "wnk-line", type: "line", source: "wnk-fill", paint: { "line-color": a, "line-width": 2.2 } });
      // Vertices smaller when zoomed out (a city's hundreds would pile up); the hollow midpoints from zoom 10.5.
      if (!g.getLayer("wnk-mid")) g.addLayer({ id: "wnk-mid", type: "circle", source: "wnk-mid", minzoom: 10.5, paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10.5, 2.5, 14, 4], "circle-color": dark.matches ? "#09090b" : "#ffffff", "circle-stroke-color": a, "circle-stroke-width": 1.5, "circle-opacity": 0.85 } });
      if (!g.getLayer("wnk-vx")) g.addLayer({ id: "wnk-vx", type: "circle", source: "wnk-vx", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, ["case", ["get", "s"], 6, 2.2], 12, ["case", ["get", "s"], 8, 4.5], 15, ["case", ["get", "s"], 9, 6]], "circle-color": ["case", ["get", "s"], a, dark.matches ? "#09090b" : "#ffffff"],
        "circle-stroke-color": a, "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 1.2, 12, 2] } });
      sources();
    } catch (e) { /* the next styledata */ }
  }
  // ---- Editing ----
  function push() { ed.undo.push(JSON.stringify(ed.shape)); if (ed.undo.length > 80) ed.undo.shift(); }
  function grab(e) {
    if (e.originalEvent && e.originalEvent.button) return; // left button or a finger
    e.preventDefault(); // no pan for this gesture
    var f = e.features[0].properties, g = ed.gl;
    ed.sel = { p: f.p, r: f.r, v: f.v };
    ed.drag = { before: JSON.stringify(ed.shape), moved: false };
    g.getCanvas().style.cursor = "grabbing";
    var move = function (ev) {
      ed.drag.moved = true;
      ed.shape[f.p][f.r][f.v] = [ev.lngLat.lng, ev.lngLat.lat];
      if (!ed.raf) ed.raf = root.requestAnimationFrame(function () { ed.raf = 0; sources(); });
    };
    // Let go anywhere, even off the map (the window hears it): never a vertex left stuck to the pointer.
    var ends = ["mouseup", "touchend", "touchcancel"];
    var up = function () {
      if (!ed.drag) return;
      g.off("mousemove", move); g.off("touchmove", move);
      ends.forEach(function (t) { root.removeEventListener(t, up, true); });
      if (ed.drag.moved) { ed.undo.push(ed.drag.before); if (ed.undo.length > 80) ed.undo.shift(); }
      ed.drag = null; g.getCanvas().style.cursor = "";
      draw();
    };
    g.on("mousemove", move); g.on("touchmove", move);
    ends.forEach(function (t) { root.addEventListener(t, up, true); });
    draw();
  }
  function remove(s) {
    var ring = ed.shape[s.p][s.r];
    push();
    if (ring.length > 3) ring.splice(s.v, 1);
    else if (s.r > 0) ed.shape[s.p].splice(s.r, 1); // a hole that would be a line: the hole goes
    else if (ed.shape.length > 1) ed.shape.splice(s.p, 1); // an island the same
    else { ed.undo.pop(); return; } // the last triangle stays
    ed.sel = null;
    draw();
  }
  function keys(e) {
    if (!ed.shape) return;
    var all = [];
    ed.shape.forEach(function (poly, p) { poly.forEach(function (r, ri) { r.forEach(function (v, vi) { all.push({ p: p, r: ri, v: vi }); }); }); });
    var at = ed.sel ? all.findIndex(function (x) { return x.p === ed.sel.p && x.r === ed.sel.r && x.v === ed.sel.v; }) : -1;
    var stop = function () { e.preventDefault(); e.stopPropagation(); };
    if (e.key === "]" || e.key === "[") { stop(); ed.sel = all[((at + (e.key === "]" ? 1 : -1)) % all.length + all.length) % all.length]; draw(); return; }
    if (!ed.sel) return;
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      stop();
      var g = ed.gl, s = ed.sel, px = g.project(ed.shape[s.p][s.r][s.v]), k = e.shiftKey ? 12 : 3;
      push();
      var ll = g.unproject([px.x + d[0] * k, px.y + d[1] * k]);
      ed.shape[s.p][s.r][s.v] = [ll.lng, ll.lat];
      draw();
    } else if (e.key === "Delete" || e.key === "Backspace") { stop(); remove(ed.sel); }
    else if (e.key === "Escape") { stop(); ed.sel = null; draw(); }
  }
  function sources() {
    var g = ed.gl;
    if (!g || !g.getSource("wnk-fill")) return;
    var s = ed.shape || [], vx = [], mid = [];
    s.forEach(function (poly, p) { poly.forEach(function (ring, r) { ring.forEach(function (v, i) {
      var sel = !!ed.sel && ed.sel.p === p && ed.sel.r === r && ed.sel.v === i, nx = ring[(i + 1) % ring.length];
      vx.push({ type: "Feature", properties: { p: p, r: r, v: i, s: sel }, geometry: { type: "Point", coordinates: v } });
      mid.push({ type: "Feature", properties: { p: p, r: r, v: i }, geometry: { type: "Point", coordinates: [(v[0] + nx[0]) / 2, (v[1] + nx[1]) / 2] } });
    }); }); });
    g.getSource("wnk-fill").setData(s.length ? { type: "Feature", properties: {}, geometry: K.toGeoJSON(s) } : EMPTY);
    g.getSource("wnk-vx").setData({ type: "FeatureCollection", features: vx });
    g.getSource("wnk-mid").setData({ type: "FeatureCollection", features: ed.drag ? [] : mid });
  }
  // Everything the shape says: the map, the figures, what's wrong, which buttons work.
  function draw() {
    sources();
    if (ed.gl) { if (ed.sel) ed.gl.keyboard.disable(); else ed.gl.keyboard.enable(); }
    var s = ed.shape, big = false, crossed = false;
    clear(ed.stat);
    if (s) {
      var km = K.areaKm2(s);
      big = km > 20000; crossed = K.crossing(s);
      ed.stat.textContent = W.area(nf1.format(km)) + " · " + W.vertices(nf.format(K.count(s))) + (s.length > 1 ? " · " + W.parts(nf.format(s.length)) : "");
    }
    ed.warn.textContent = !s ? W.emptyWarn : crossed ? W.crossWarn : big ? W.bigWarn : "";
    ed.warn.classList.toggle("err", !!s && (crossed || big));
    ed.bUndo.disabled = !ed.undo.length; ed.bReset.disabled = !ed.auto; ed.bRemove.disabled = !ed.sel;
    ed.bSave.textContent = ed.id ? W.saveShape : T.create;
    ed.bSave.disabled = !s || crossed || big;
    ed.title.textContent = ed.id ? W.editing(ed.name.value || "") : W.edTitle;
  }
  function fit() {
    if (!ed.gl || !ed.shape) return;
    var b = K.bbox(ed.shape);
    ed.gl.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, maxZoom: 15, duration: reduced ? 0 : 1400, essential: false });
  }
  function load(shape, isAuto) {
    ed.shape = shape; ed.auto = isAuto ? JSON.parse(JSON.stringify(shape)) : null; ed.undo = []; ed.sel = null;
    ed.msg.textContent = ""; ed.msg.className = "msg";
    draw(); fit();
  }
  function picked(r) {
    ed.id = null;
    ed.name.value = r.name;
    if (r.shape) {
      var t = K.simplify(r.shape, CAP);
      ed.note.textContent = t.after < t.before ? W.simplified(nf.format(t.after), nf.format(t.before)) : "";
      load(t.shape, true);
    } else {
      ed.note.textContent = W.squareNote;
      load(K.square(r.center[0], r.center[1], 5), true);
    }
  }
  function reset() { ed.id = null; ed.name.value = ""; ed.note.textContent = ""; ed.shape = null; ed.auto = null; ed.undo = []; ed.sel = null; draw(); }
  /** An existing city (stats_console_me's orgs, section 134 gives its shape) into the editor. */
  function edit(o) {
    var s = K.toShape(o.shape);
    if (!s || !ed.node) return;
    ed.id = o.id; ed.name.value = C.text(o.name, 80); ed.note.textContent = "";
    load(s, true);
    ed.node.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }
  async function saveIt() {
    var nm = ed.name.value.trim();
    if (!ed.shape || ed.bSave.disabled) return;
    if (nm.length < 2) { ed.msg.textContent = T.badName; ed.msg.className = "msg err"; ed.name.focus(); return; }
    var ok = await ed.save(ed.id, nm, K.toGeoJSON(ed.shape), ed.msg, ed.bSave);
    if (ok) { var m = ed.msg.textContent; reset(); ed.msg.textContent = m; ed.msg.className = "msg ok"; }
  }
  /** The « Modifier la délimitation » button of a city in the list (only with its shape: section 134 applied). */
  function editButton(o) {
    if (!o || !K.toShape(o.shape)) return null;
    var b = el("button", "ghost small-btn", W.edit); b.type = "button";
    b.addEventListener("click", function () { edit(o); });
    return b;
  }

  root.WNC_CARTE = { editor: editor, editButton: editButton };
})(this);
