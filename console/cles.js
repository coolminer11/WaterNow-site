/*
 * WaterNow Statistics, private console: « Clés de sécurité » (CONSOLE-BLINDÉE 2026-12-15, section 133), the first card
 * of the Sécurité category. The member's YubiKeys: state (required from two keys), the list (name, added, last used),
 * rename, remove (never below two once required: add the new one first), add (the first two inside a 10-minute window
 * opened here; then with a fresh key, which the server asks for and console.js prompts). The keys themselves are
 * checked by the API edge Worker; this card only draws what console_keys() answers. Text through textContent.
 */
(function (root) {
  "use strict";
  var doc = root.document, A = root.WNCAPP;
  if (!A || !doc) return;
  var T = A.T, box = doc.getElementById("cles"), inited = false, busy = false, state = null, msg = null, editing = null, asking = null;
  if (!box) return;
  var day = new Intl.DateTimeFormat(A.lang, { dateStyle: "medium" }), hour = new Intl.DateTimeFormat(A.lang, { timeStyle: "short" });
  var when = function (v, f) { var d = typeof v === "string" ? new Date(v) : null; return d && !isNaN(d) ? f.format(d) : ""; };
  var name = function (v) { return root.WNC.text(v, 40) || "—"; };

  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(parent, txt, cls) { var b = el("button", cls == null ? "primary" : cls, txt); b.type = "button"; parent.appendChild(b); return b; }
  function say(t, cls) { if (msg) { msg.textContent = t || ""; msg.className = "msg" + (cls ? " " + cls : ""); } }

  async function load(after, cls) {
    try { state = await A.rpc("console_keys"); } catch (e) { if (e.status === 401) { A.lost(); return; } state = null; }
    render();
    if (after) say(after, cls);
  }

  // One call, then the card again with [ok] said; a refusal says why (the server's result or the key's).
  async function act(fn, args, ok, why) {
    if (busy) return;
    busy = true;
    say("");
    try {
      var r = await A.rpc(fn, args);
      if (r && r.result === "ok") { editing = asking = null; busy = false; await load(ok, "ok"); return; }
      say(why[r && r.result] || T.errorGeneric, "err");
    } catch (e) {
      if (e.status === 401) { A.lost(); return; }
      say(e.code === "offline" ? T.offline : e.code === "WNSTEP" || e.code === "WNKEY" ? T.keyCancelled : T.errorGeneric, "err");
    } finally { busy = false; }
  }

  function keyRow(ul, k) {
    var li = el("li", "key-row"), top = el("div", "rc-item-top");
    if (editing === k.id) {
      var f = el("div", "sec-form"), lab = el("label", "sec-field sec-text"), i = el("input");
      lab.appendChild(el("span", "small", T.keysName));
      i.type = "text"; i.maxLength = 40; i.value = k.name; i.setAttribute("autocomplete", "off");
      lab.appendChild(i);
      f.appendChild(lab);
      var save = btn(f, T.keysSave);
      btn(f, T.keyCancel, "ghost").addEventListener("click", function () { editing = null; render(); });
      save.addEventListener("click", function () {
        act("console_key_rename", { p_id: k.id, p_name: i.value }, T.keysRenamedOk, { bad_name: T.keysBadName });
      });
      i.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.isComposing) save.click(); if (e.key === "Escape") { editing = null; render(); } });
      li.appendChild(f);
      ul.appendChild(li);
      setTimeout(function () { i.focus(); i.select(); }, 0);
      return;
    }
    top.appendChild(el("b", null, name(k.name)));
    top.appendChild(el("span", "chip", k.alg === -8 ? "EdDSA" : "ES256"));
    li.appendChild(top);
    li.appendChild(el("div", "muted small", [T.keysAdded(when(k.created_at, day)),
      k.last_used_at ? T.keysUsed(when(k.last_used_at, day) + " · " + when(k.last_used_at, hour)) : T.keysNever].join(" · ")));
    var acts = el("div", "row rc-acts");
    if (asking === k.id) {
      var ask = el("p", "small", T.keysRemoveAsk(name(k.name)));
      li.appendChild(ask);
      btn(acts, T.keysRemove, "ghost small-btn danger").addEventListener("click", function () {
        act("console_key_remove", { p_id: k.id }, T.keysRemovedOk, { keep_two: T.keysKeepTwo });
      });
      btn(acts, T.keyCancel, "ghost").addEventListener("click", function () { asking = null; render(); });
    } else {
      btn(acts, T.keysRename, "ghost small-btn").addEventListener("click", function () { editing = k.id; asking = null; render(); });
      btn(acts, T.keysRemove, "ghost small-btn").addEventListener("click", function () { asking = k.id; editing = null; render(); });
    }
    li.appendChild(acts);
    ul.appendChild(li);
  }

  function render() {
    while (box.firstChild) box.removeChild(box.firstChild);
    box.classList.remove("hidden");
    var head = el("div", "card-head"), hl = el("div");
    hl.appendChild(el("h2", null, T.keysTitle));
    hl.appendChild(el("p", "muted small", T.keysLead));
    head.appendChild(hl);
    box.appendChild(head);
    msg = el("p", "msg");
    msg.setAttribute("role", "status");
    if (!A.keys.on) { box.appendChild(el("p", "note", A.keys.say(A.keys.off ? "off" : "unsupported"))); return; }
    if (!state) {
      box.appendChild(el("p", "note", T.errorLoad));
      btn(box, T.retry, "ghost").addEventListener("click", function () { load(); });
      return;
    }
    var n = Number(state.keys) || 0, list = Array.isArray(state.list) ? state.list : [];
    var level = el("div", "sec-level");
    level.appendChild(el("span", "chip " + (state.enforced ? "sec-ok" : "sec-warn"), state.enforced ? T.keysOn : n === 1 ? T.keysHalf : T.keysNone));
    if (state.session && state.session.until) level.appendChild(el("span", "muted small", T.keysSession(when(state.session.until, hour))));
    box.appendChild(level);
    if (list.length) {
      var ul = el("ul", "rc-list key-list");
      list.forEach(function (k) { if (k && typeof k.id === "number") keyRow(ul, k); });
      box.appendChild(ul);
    }
    // Adding: the window for the first two; once required, a fresh key (the server asks, console.js prompts).
    var add = el("div", "sec-block");
    if (!state.enforced && !state.enroll_until) {
      btn(add, T.keysOpen).addEventListener("click", function () {
        act("console_key_enroll", {}, null, {});
      });
    } else {
      if (state.enroll_until) add.appendChild(el("p", "muted small", T.keysOpenUntil(when(state.enroll_until, hour))));
      var f = el("div", "sec-form"), lab = el("label", "sec-field sec-text"), i = el("input");
      lab.appendChild(el("span", "small", T.keysName));
      i.type = "text"; i.maxLength = 40; i.placeholder = T.keysNamePh; i.setAttribute("autocomplete", "off");
      lab.appendChild(i);
      f.appendChild(lab);
      var go = btn(f, T.keysAdd);
      go.addEventListener("click", async function () {
        if (busy) return;
        busy = true; go.setAttribute("aria-disabled", "true"); go.textContent = T.keyWaiting; say("");
        var r;
        try { r = await A.keys.touch("register", i.value.trim()); } catch (e) { A.lost(); return; }
        busy = false; go.removeAttribute("aria-disabled"); go.textContent = T.keysAdd;
        if (r === "ok") { await load(T.keysAddedOk, "ok"); return; }
        say(A.keys.say(r), "err");
        go.focus();
      });
      i.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.isComposing) go.click(); });
      add.appendChild(f);
    }
    box.appendChild(add);
    box.appendChild(el("p", "muted tiny key-lost", T.keysLost));
    box.appendChild(msg);
  }

  // Admins, once their Sécurité category opens (cats.js); the server asks the code (and, from two keys, a key) itself.
  function start() {
    if (inited || !A.admin || !A.admin() || (A.later && A.later(box))) return;
    inited = true;
    load();
  }
  doc.addEventListener("wnc:render", start);
  doc.addEventListener("wnc:open", start);
  if (root.WNC_PAGE && root.WNC_PAGE.data && root.WNC_PAGE.data()) start();
})(this);
