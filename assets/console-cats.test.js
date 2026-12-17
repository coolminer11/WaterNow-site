// node --test site/assets/console-cats.test.js  (the console's categories: their words in 7 languages, every card in its
// pane, the hash and Back/Forward, a tab only for what the account sees, a card started by its category's first opening)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { STRINGS } = require("../console/i18n.js");
const { LANGS } = require("./spot-params.js");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", "console", f), "utf8").replace(/\r\n/g, "\n");
const js = read("cats.js"), html = read("index.html");
const CATS = [...js.matchAll(/\{ key: "(\w+)", label: "(\w+)"(?:, ids: \[([^\]]*)\])?/g)]
  .map((m) => ({ key: m[1], label: m[2], ids: m[3] ? [...m[3].matchAll(/"(\w+)"/g)].map((x) => x[1]) : [] }));
const KEYS = ["cats", ...CATS.map((c) => c.label)];

test("the categories' words: every language, short enough for the rail and the bar; French tu-free, Romanian ș ț", () => {
  assert.deepEqual(CATS.map((c) => c.key), ["aujourdhui", "apercu", "villes", "revenus", "securite", "plus"]);
  for (const l of LANGS) {
    for (const k of KEYS) assert.ok(typeof STRINGS[l][k] === "string" && STRINGS[l][k].trim().length > 1, l + " " + k);
    for (const c of CATS) assert.ok(Array.from(STRINGS[l][c.label]).length <= 12, l + " " + c.label + ": " + STRINGS[l][c.label]);
    assert.equal(new Set(CATS.map((c) => STRINGS[l][c.label])).size, CATS.length, l + ": every name different");
  }
  assert.deepEqual(CATS.map((c) => STRINGS.fr[c.label]), ["Aujourd'hui", "Aperçu", "Villes", "Argent", "Sécurité", "Plus"]);
  // « Plus »'s jump row names its cards with the console's words for them.
  for (const l of LANGS) for (const k of ["catProjets", "catFetes", "catTravaux"]) assert.ok(STRINGS[l][k] && js.includes('"' + k + '"'), l + " " + k);
  assert.doesNotMatch(KEYS.map((k) => STRINGS.ro[k]).join(" "), /[ŞşŢţ]/);
  assert.doesNotMatch(KEYS.map((k) => STRINGS.ja[k]).join(" "), /あなた/);
});

test("index.html: every card in its category's pane, the overview's rows in its own, ids unchanged; cats.js before the cards", () => {
  const panes = [...html.matchAll(/<div class="pane" data-cat="(\w+)">([\s\S]*?)\n {2}<\/div>/g)].map((m) => ({ key: m[1], body: m[2] }));
  assert.deepEqual(panes.map((p) => p.key), CATS.map((c) => c.key), "one pane per category, in the rail's order");
  const ids = (s) => [...s.matchAll(/<section [^>]*id="(\w+)"/g)].map((m) => m[1]);
  for (const c of CATS.filter((x) => x.key !== "apercu")) assert.deepEqual(ids(panes.find((p) => p.key === c.key).body), c.ids, c.key);
  const first = panes.find((p) => p.key === "apercu").body;
  assert.match(panes.find((p) => p.key === "plus").body, /^\n {2}<!--[^\n]*-->\n {2}<nav class="plus-nav hidden" id="plusNav"><\/nav>/, "« Plus » starts with its jump row");
  for (const s of ['class="toolbar"', 'id="kpis"', 'class="main"', 'id="simCompare"', 'class="duo"', 'id="metrics"']) assert.ok(first.includes(s), s);
  assert.match(html, /<main id="app" class="app hidden">\n.*\n.*\n {2}<nav class="cats hidden" id="cats"><\/nav>\n {2}<div class="invites" id="invites"><\/div>/);
  for (const id of ["report", "simReport", "plaque"]) assert.match(html, new RegExp('</main>[\\s\\S]*<section class="report hidden" id="' + id + '"'), id + ": the dialogs stay outside");
  const at = (s) => html.indexOf('<script src="' + s + '"></script>');
  assert.ok(at("console.js") < at("cats.js") && at("cats.js") < at("simulator.js") && at("cats.js") < at("fontaine.js"));
});

test("cats.js: text through textContent only, no HTML, nothing personal in the address", () => {
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setAttribute\("style"/);
  assert.match(js, /l\.textContent = T\[c\.label\]/);
  assert.match(js, /var want = on \? "#" \+ cur : "";/, "the hash is the category's key, nothing else");
  // Each card waits for its category (and the server still decides): the same gate in every card's start().
  for (const f of ["fontaine.js", "racines.js", "shop.js", "fetes.js", "travaux.js", "sources.js", "securite.js", "preuves.js"]) {
    const s = read(f);
    assert.match(s, /!A\.admin \|\| !A\.admin\(\) \|\| \(A\.later && A\.later\(box\)\)\) return;/, f);
    assert.match(s, /document\.addEventListener\("wnc:open", start\);/, f);
  }
  assert.match(read("console.js"), /renderCities\(\);\n {4}document\.dispatchEvent\(new Event\("wnc:console"\)\);/, "after the cities card, before the map");
});

// ---- cats.js in a tiny DOM ----
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.attrs = {}; this.on = {}; this.cls = new Set(); this.style = {}; this.text = ""; this.scrollLeft = 0; }
  appendChild(n) { n.parentNode = this; this.children.push(n); return n; }
  remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.cls].join(" "); }
  get classList() {
    const s = this.cls, el = this;
    return { add: (c) => { s.add(c); el.changed(); }, remove: (c) => { s.delete(c); el.changed(); }, contains: (c) => s.has(c),
             toggle: (c, f) => { const had = s.has(c); if (f === undefined ? !had : f) s.add(c); else s.delete(c); if (had !== s.has(c)) el.changed(); } };
  }
  changed() { (this.watch || []).forEach((f) => f()); }
  set textContent(v) { this.text = String(v); }
  get textContent() { return this.text; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
  click() { let stop = false; (this.on.click || []).forEach((f) => f({ button: 0, preventDefault() { stop = true; } })); return stop; }
  closest(sel) { let n = this; while (n && !(sel === ".pane" && n.cls.has("pane"))) n = n.parentNode; return n || null; }
  querySelector(sel) { const all = (e) => [e, ...e.children.flatMap(all)]; return all(this).slice(1).find((e) => e.cls.has(sel.slice(1))) || null; }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  focus() { El.doc.activeElement = this; }
  scrollTo() {}
  get offsetWidth() { return 64; }
}

function page({ admin = true, owner = true, cities = true, hash = "", stored = null, data = true } = {}) {
  const app = new El("main"), nav = new El("nav"), byId = { app, cats: nav }, on = {}, panes = [], opened = [], pushed = [];
  app.className = "app"; nav.className = "cats hidden";
  for (const c of CATS) {
    const p = new El("div"); p.className = "pane"; p.setAttribute("data-cat", c.key); app.appendChild(p); panes.push(p);
    for (const id of c.ids) { const s = new El("section"); s.className = "card hidden"; s.id = id; p.appendChild(s); byId[id] = s; }
  }
  if (cities) byId.cities.className = "card"; // renderCities: an admin with the cities list
  const location = { hash, pathname: "/WaterNow-site/console/", search: "" };
  const setUrl = (u) => { const i = u.indexOf("#"); location.hash = i < 0 ? "" : u.slice(i); };
  const store = stored ? { "wn-console-cat": stored } : {};
  const doc = {
    title: "", documentElement: { style: { setProperty() {} } },
    getElementById: (id) => byId[id] || null, createElement: (t) => new El(t), querySelector: () => null,
    querySelectorAll: (sel) => (sel === "#app > .pane[data-cat]" ? panes : []),
    addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); }, dispatchEvent: (e) => { if (e.type === "wnc:open") opened.push(1); (on[e.type] || []).forEach((f) => f(e)); }
  };
  El.doc = doc;
  let ownerAsked = null;
  const A = { T: STRINGS.fr, admin: () => admin, owner: () => (ownerAsked = Promise.resolve(owner)) };
  const P = { data: () => (data ? {} : null), resize() { P.resized = (P.resized || 0) + 1; }, reduced: true };
  const win = { listeners: {}, addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); } };
  const ctx = vm.createContext({
    document: doc, WNCAPP: A, WNC_PAGE: P, location, Event: class { constructor(t) { this.type = t; } },
    history: { pushState: (s, t, u) => { pushed.push(u); setUrl(u); }, replaceState: (s, t, u) => setUrl(u) },
    sessionStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); } },
    MutationObserver: class { constructor(f) { this.f = f; } observe(el) { (el.watch = el.watch || []).push(this.f); } },
    requestAnimationFrame: (f) => f(), setTimeout: () => 0, scrollY: 0, scrollTo() {}, addEventListener: win.addEventListener.bind(win)
  });
  vm.runInContext(js, ctx, { filename: "cats.js" });
  doc.dispatchEvent({ type: "wnc:console" });
  const link = (k) => nav.children[0].children.find((a) => a.getAttribute && a.getAttribute("data-cat") === k);
  return {
    A, P, nav, app, location, store, pushed, opened, byId, link, owner: () => ownerAsked, win,
    tabs: () => CATS.map((c) => c.key).filter((k) => !link(k).cls.has("hidden")),
    shown: () => panes.filter((p) => !p.cls.has("hidden")).map((p) => p.getAttribute("data-cat")),
    back: (h) => { location.hash = h; (win.listeners.popstate || []).forEach((f) => f()); }
  };
}
const tick = () => new Promise((r) => setImmediate(r));

test("an admin who owns: six tabs, « Aujourd'hui » first, the hash and the tab's memory follow, Back walks them", async () => {
  const p = page();
  await tick();
  assert.deepEqual(p.tabs(), CATS.map((c) => c.key));
  assert.ok(!p.nav.cls.has("hidden") && p.app.cls.has("has-cats"));
  assert.deepEqual(p.shown(), ["aujourdhui"], "the team's home");
  assert.equal(p.location.hash, "#aujourdhui", "the first category replaces the address, no new entry");
  assert.deepEqual(p.pushed, []);
  assert.equal(p.link("aujourdhui").getAttribute("aria-current"), "page");
  assert.ok(p.link("securite").click(), "a plain click stays in the page");
  assert.deepEqual(p.shown(), ["securite"]);
  assert.equal(p.location.hash, "#securite");
  assert.deepEqual(p.pushed, ["/WaterNow-site/console/#securite"]);
  assert.equal(p.link("securite").getAttribute("aria-current"), "page");
  assert.equal(p.link("apercu").getAttribute("aria-current"), null);
  assert.equal(p.store["wn-console-cat"], "securite");
  assert.equal(p.nav.children[1].textContent, "Sécurité", "said to screen readers");
  p.byId.securite.focus(); // the keyboard in a card, then Back
  p.back("#apercu");
  assert.deepEqual(p.shown(), ["apercu"]);
  assert.equal(El.doc.activeElement, p.link("apercu"), "the focus goes to the new tab, not lost with the card");
  assert.ok(p.P.resized >= 1, "the map's size again when the overview shows");
  p.back("#nimportequoi");
  assert.deepEqual(p.shown(), ["aujourdhui"], "an unknown hash: the home page");
  p.A.go("plus", "fetes");
  assert.deepEqual(p.shown(), ["plus"], "« Aujourd'hui » and the search open a category");
  assert.equal(p.A.cats().map((c) => c.key).join(), CATS.map((c) => c.key).join(), "the categories the search offers");
});

test("a card starts with its category: later() until it opens, then « wnc:open » once the figures are drawn", async () => {
  const p = page();
  assert.equal(p.A.later(p.byId.fontaine), true);
  assert.equal(p.A.later(p.byId.securite), true);
  const n = p.opened.length;
  p.link("plus").click();
  assert.equal(p.A.later(p.byId.fontaine), false);
  assert.equal(p.A.later(p.byId.travaux), false, "« Plus »'s cards start together");
  assert.equal(p.A.later(p.byId.racines), true, "Revenus still waits");
  assert.equal(p.opened.length, n + 1);
  p.link("aujourdhui").click(); p.link("plus").click();
  assert.equal(p.opened.length, n + 1, "once per category");
  const q = page({ data: false, hash: "#fetes" });
  assert.deepEqual(q.shown(), ["plus"], "an address of before: its category now");
  assert.equal(q.location.hash, "#plus");
  assert.equal(q.opened.length, 0, "before the first figures: the cards start with « wnc:render », as before");
  assert.equal(q.A.later(q.byId.fetes), false);
});

test("from the address, else the tab's memory; a loading card while a category's cards haven't shown", () => {
  assert.deepEqual(page({ hash: "#securite", stored: "fetes" }).shown(), ["securite"]);
  const p = page({ stored: "fetes" });
  assert.deepEqual(p.shown(), ["plus"], "a tab's memory of before: its category now");
  const pane = p.byId.fetes.parentNode;
  assert.ok(pane.querySelector(".cat-wait"), "a skeleton card while « Plus » loads");
  assert.equal(pane.getAttribute("aria-busy"), "true");
  p.byId.fetes.classList.remove("hidden"); // the card shows itself
  assert.equal(pane.querySelector(".cat-wait"), null);
  assert.equal(pane.getAttribute("aria-busy"), null);
});

test("roles: a partner or a city sees no navigation and only the overview, whatever the address", () => {
  const p = page({ admin: false, cities: false, hash: "#securite" });
  assert.deepEqual(p.tabs(), ["apercu"]);
  assert.ok(p.nav.cls.has("hidden") && !p.app.cls.has("has-cats"));
  assert.deepEqual(p.shown(), ["apercu"]);
  assert.equal(p.location.hash, "", "no category in the address");
  assert.equal(p.owner(), null, "racines_admin_overview isn't asked for them");
  assert.equal(p.A.later(p.byId.securite), true, "and no card starts");
});

test("roles: a co-admin loses Argent once the server says so; a card that shows itself brings its tab", async () => {
  const p = page({ owner: false, cities: false, stored: "revenus" });
  assert.deepEqual(p.shown(), ["revenus"], "true until asked");
  await tick();
  assert.deepEqual(p.tabs(), ["aujourdhui", "apercu", "securite", "plus"]);
  assert.deepEqual(p.shown(), ["aujourdhui"], "back to the home page");
  assert.equal(p.location.hash, "#aujourdhui");
  p.byId.cities.classList.remove("hidden"); // renderCities again (a city created)
  assert.deepEqual(p.tabs(), ["aujourdhui", "apercu", "villes", "securite", "plus"]);
});
