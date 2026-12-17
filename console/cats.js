/*
 * WaterNow Statistics, private console: the signed-in page in categories, as the app's navigation (a rail beside the
 * page on wide screens, the app's floating bar on a phone). Each <div class="pane" data-cat> of index.html is one; the
 * cards inside keep their ids and their own code. A category's tab shows when the account can see one of its cards: a
 * card that un-hid itself (the cards stay the judge), or, for a card that starts with its category, the rule its own
 * start() checks (an admin; the owner for Projets and Revenus, as racines_admin_overview says); once started, every
 * such card shows itself, its figures or why not. With a single category (partners, cities): no navigation at all.
 * A category's cards start when it first opens (WNCAPP.later, the "wnc:open" event): no call for a category never
 * looked at. The hash says which one (#securite, nothing personal), Back and Forward walk them, the tab remembers the
 * last one (sessionStorage). Text goes in with textContent; no style but the indicator's place.
 */
(function (root) {
  "use strict";
  var doc = root.document, A = root.WNCAPP, P = root.WNC_PAGE;
  if (!A || !P) return;
  var T = A.T, KEY = "wn-console-cat";
  // [ids]: the cards (ids of index.html); [lazy]: started by their category's first opening; [owner]: shown to the owner only.
  // « Simplifie » (2026-12-15): Aujourd'hui first (the admins' home), four main ones, the rest under « Plus ».
  var CATS = [
    { key: "aujourdhui", label: "catToday", ids: ["today"], lazy: true },
    { key: "apercu", label: "catApercu" },
    { key: "villes", label: "catVilles", ids: ["cities"] },
    { key: "revenus", label: "catArgent", ids: ["racines", "shop"], lazy: true, owner: true },
    { key: "securite", label: "catSecurite", ids: ["cles", "securite", "preuves"], lazy: true },
    { key: "plus", label: "catPlus", ids: ["fontaine", "fetes", "travaux", "sources"], lazy: true }
  ];
  // The addresses and tab memories of before: their category now, and the card to show in it.
  var MOVED = { projets: ["plus", "fontaine"], fetes: ["plus", "fetes"], travaux: ["plus", "travaux"] };
  // « Plus »'s jump row (index.html #plusNav): the console's own words for its cards.
  var JUMPS = [["fontaine", "catProjets"], ["fetes", "catFetes"], ["travaux", "catTravaux"]];
  var $ = function (id) { return doc.getElementById(id); };
  var byKey = function (k) { return CATS.filter(function (c) { return c.key === k; })[0] || null; };
  var moved = function (k) { return MOVED[k] ? MOVED[k][0] : k; };
  var visible = function (id) { var e = $(id); return !!e && !e.classList.contains("hidden"); };
  function store(v) { try { sessionStorage.setItem(KEY, v); } catch (e) { /* private window */ } }
  function stored() { try { return sessionStorage.getItem(KEY); } catch (e) { return null; } }

  var started = false, on = false, cur = null, owner = null, opened = {}, links = {}, panes = {};
  var nav, list, ind, say, app;

  /** A card shown, or one its start() would show this account (the owner: true until asked, then the server's word). */
  function shown(c) {
    if (!c.ids || c.ids.some(visible)) return true;
    return !!c.lazy && A.admin() && !(c.owner && owner === false);
  }

  /** A card waits for its category's first opening (fontaine.js, racines.js, … call it in their start()). */
  A.later = function (box) {
    var p = started && box && box.closest ? box.closest(".pane") : null;
    return !!p && !opened[p.getAttribute("data-cat")];
  };

  function build() {
    app = $("app");
    nav = $("cats");
    nav.setAttribute("aria-label", T.cats);
    list = doc.createElement("div");
    list.className = "cats-list";
    ind = doc.createElement("span");
    ind.className = "cats-ind";
    ind.setAttribute("aria-hidden", "true");
    list.appendChild(ind);
    CATS.forEach(function (c) {
      var a = doc.createElement("a"), i = doc.createElement("span"), l = doc.createElement("span");
      a.className = "cat";
      a.href = "#" + c.key;
      a.setAttribute("data-cat", c.key);
      i.className = "cat-i";
      i.setAttribute("aria-hidden", "true");
      l.className = "cat-l";
      l.textContent = T[c.label];
      a.appendChild(i); a.appendChild(l);
      a.addEventListener("click", function (e) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's
        e.preventDefault();
        if (c.key !== cur) go(c.key, "push");
      });
      links[c.key] = a;
      list.appendChild(a);
    });
    say = doc.createElement("p");
    say.className = "sr";
    say.setAttribute("aria-live", "polite");
    nav.appendChild(list);
    nav.appendChild(say);
    Array.prototype.forEach.call(doc.querySelectorAll("#app > .pane[data-cat]"), function (p) { panes[p.getAttribute("data-cat")] = p; });
    // The cards un-hide themselves (or hide again): their tabs follow.
    var mo = new MutationObserver(refresh);
    CATS.forEach(function (c) { (c.ids || []).forEach(function (id) { if ($(id)) mo.observe($(id), { attributes: true, attributeFilter: ["class"] }); }); });
    list.addEventListener("scroll", edges, { passive: true });
    root.addEventListener("resize", place);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(place);
    // The rail stays under the top bar, whatever its height (it wraps on narrower screens).
    var top = doc.querySelector(".top");
    if (top && "ResizeObserver" in root) new ResizeObserver(function () { doc.documentElement.style.setProperty("--top-h", top.offsetHeight + "px"); }).observe(top);
    root.addEventListener("popstate", fromUrl);
    root.addEventListener("hashchange", fromUrl);
    var jr = $("plusNav");
    if (jr) {
      jr.setAttribute("aria-label", T.catPlus);
      JUMPS.forEach(function (j) {
        var b = doc.createElement("button");
        b.type = "button"; b.className = "ghost small-btn"; b.textContent = T[j[1]]; b.setAttribute("data-card", j[0]);
        b.addEventListener("click", function () { reveal(j[0]); });
        jr.appendChild(b);
      });
    }
  }
  /** Brings card [id] into view (and its first control under the keyboard's focus); a card still loading, once it shows. */
  function reveal(id, tries) {
    var e = id && $(id);
    if (!e) return;
    if (e.classList.contains("hidden")) { if ((tries || 0) < 20) setTimeout(function () { reveal(id, (tries || 0) + 1); }, 250); return; }
    if (e.scrollIntoView) e.scrollIntoView({ block: "start", behavior: P.reduced ? "auto" : "smooth" });
    var f = e.querySelector && e.querySelector("h2, h3");
    if (f) { f.setAttribute("tabindex", "-1"); f.focus({ preventScroll: true }); }
  }

  /** The tabs the account sees, the navigation only when there are two or more, a loading card while a category's wait. */
  function refresh() {
    var n = 0;
    CATS.forEach(function (c) {
      var yes = c.key === cur || shown(c);
      if (yes) n++;
      links[c.key].classList.toggle("hidden", !yes);
    });
    on = n > 1;
    nav.classList.toggle("hidden", !on);
    app.classList.toggle("has-cats", on);
    CATS.forEach(function (c) {
      var p = panes[c.key];
      if (!p || !c.ids) return;
      var wait = c.key === cur && !c.ids.some(visible), s = p.querySelector(".cat-wait");
      if (wait && !s) {
        s = doc.createElement("div");
        s.className = "card cat-wait";
        for (var i = 0; i < 6; i++) { var l = doc.createElement("div"); l.className = "skel skel-line"; s.appendChild(l); }
        p.appendChild(s);
      } else if (!wait && s) s.remove();
      if (wait) p.setAttribute("aria-busy", "true"); else p.removeAttribute("aria-busy");
    });
    var jr = $("plusNav");
    if (jr) {
      var any = 0;
      Array.prototype.forEach.call(jr.children, function (b) { var v = visible(b.getAttribute("data-card")); b.classList.toggle("hidden", !v); any += v ? 1 : 0; });
      jr.classList.toggle("hidden", any < 2);
    }
    place();
  }

  /** The indicator under the chosen tab (the dock's pill: it slides there); a phone's bar scrolls it into view. */
  function place() {
    var a = cur && links[cur];
    if (!on || !a || a.classList.contains("hidden")) return;
    ind.style.width = a.offsetWidth + "px";
    ind.style.height = a.offsetHeight + "px";
    ind.style.transform = "translate(" + a.offsetLeft + "px, " + a.offsetTop + "px)";
    if (list.scrollWidth > list.clientWidth + 1) {
      var x = a.offsetLeft - (list.clientWidth - a.offsetWidth) / 2;
      list.scrollTo({ left: x, behavior: P.reduced || !nav.classList.contains("ready") ? "auto" : "smooth" });
    }
    edges();
  }
  /** A phone's bar too narrow for every tab fades at the side that has more. */
  function edges() {
    list.classList.toggle("fade-l", list.scrollLeft > 2);
    list.classList.toggle("fade-r", list.scrollLeft + list.clientWidth < list.scrollWidth - 2);
  }

  /** Shows category [key] (or the overview when the account can't see it). how: "push" (a tab), "replace", "pop" (Back). */
  function go(key, how) {
    var c = byKey(moved(key));
    if (!c || (c.key !== cur && !shown(c))) c = byKey(home());
    var from = cur, focusOut = !!from && panes[from] && panes[from].contains(doc.activeElement); // Back from inside a card
    cur = c.key;
    store(cur);
    Object.keys(panes).forEach(function (k) { panes[k].classList.toggle("hidden", k !== cur); });
    CATS.forEach(function (x) { if (x.key === cur) links[x.key].setAttribute("aria-current", "page"); else links[x.key].removeAttribute("aria-current"); });
    if (!opened[cur]) {
      opened[cur] = true;
      // Its cards start now, or with the first figures if they aren't drawn yet ("wnc:render", as before).
      if (P.data()) doc.dispatchEvent(new Event("wnc:open"));
    }
    refresh();
    var want = on ? "#" + cur : "";
    if (location.hash !== want) {
      var url = location.pathname + location.search + want;
      if (how === "push") history.pushState(null, "", url); else history.replaceState(null, "", url);
    }
    doc.title = on ? T[c.label] + " · " + T.doc : T.doc;
    // The map was hidden: its size again (and its first framing if it was drawn behind another category).
    if (cur === "apercu" && P.resize) root.requestAnimationFrame(P.resize);
    if (from && from !== cur) {
      var p = panes[cur];
      p.classList.remove("in"); void p.offsetWidth; p.classList.add("in");
      var a = links[cur];
      a.classList.remove("pop"); void a.offsetWidth; a.classList.add("pop");
      say.textContent = T[c.label];
      if (root.scrollY > 0) root.scrollTo(0, 0);
      // A click keeps the focus on its tab; the focus in a card that just went (Back) goes to the new tab, not to <body>.
      if (focusOut && on) a.focus({ preventScroll: true });
    }
  }

  function fromUrl() {
    if (!started) return;
    var k = location.hash.slice(1);
    if (moved(k) !== cur) go(byKey(moved(k)) ? k : home(), "pop");
    if (MOVED[k]) reveal(MOVED[k][1]);
  }
  /** The first page: « Aujourd'hui » for the team, the overview for partners and cities. */
  function home() { return shown(CATS[0]) ? CATS[0].key : "apercu"; }

  // « Aujourd'hui » and the search (aujourdhui.js): a category, and a card in it; the categories this account sees.
  A.go = function (key, card) { if (!started) return; if (moved(key) !== cur) go(key, "push"); if (card) root.requestAnimationFrame(function () { reveal(card); }); };
  A.cats = function () {
    return CATS.filter(function (c) { return c.key === cur || shown(c); })
      .map(function (c) {
        return { key: c.key, label: T[c.label], ids: (c.ids || []).filter(visible),
                 jumps: c.key === "plus" ? JUMPS.map(function (j) { return { id: j[0], label: T[j[1]] }; }) : [] };
      });
  };

  // The console shows (console.js showConsole, after the cities card and before the map): the first category, from the
  // address, else the last one of this tab. Again after an invitation's answer: the same one kept.
  function init() {
    if (started) { refresh(); return; }
    started = true;
    build();
    if (A.admin()) {
      A.owner().then(function (yes) {
        owner = yes;
        if (!shown(byKey(cur))) go(home(), "replace"); else refresh(); // a co-admin on Revenus: the home page
      });
    }
    var k = location.hash.slice(1);
    go(byKey(moved(k)) ? k : stored() || home(), "replace");
    if (MOVED[k]) root.requestAnimationFrame(function () { reveal(MOVED[k][1]); });
    root.requestAnimationFrame(function () { root.requestAnimationFrame(function () { nav.classList.add("ready"); }); });
  }
  doc.addEventListener("wnc:console", init);
  // A kept session can show the console while this script was still on its way (the parser waits, the calls don't):
  // catch up. The cards' scripts come after this one, so none has started yet.
  if (!$("app").classList.contains("hidden")) init();
})(this);
