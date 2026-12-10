/*
 * WaterNow Statistics, private console: « Santé des sources » for the team (section 116, docs/migrations/2026-12-03_closure_feeds.sql).
 * The open-data road works feeds the API edge Worker reads (cloudflare/api-edge/closures.js: a tenth of them each
 * minute, so each one about every 10 minutes) as admin_closure_feeds() answers: the totals, then each feed, late and
 * failing ones first, with its upstream's error, its works and refused records, its last good read and its last try.
 * Any team power and a two-factor session, checked by the server; no user data at all. Refreshed by hand, and every
 * 60 s only while the card is on screen and the tab is visible. The session and calls are console.js's (window.WNCAPP);
 * text through textContent only. Pure helpers shared with the node test (module.exports).
 */
(function (root) {
  "use strict";
  var node = typeof module === "object" && module.exports;
  var CODE = /^[a-z0-9-]{1,32}$/, ISO = /^\d{4}-\d{2}-\d{2}T/, STATES = ["stale", "failing", "ok"];
  var UNSAFE = /[\u0000-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩]/g;

  function n(v) { return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0; }
  function ms(v) { var t = typeof v === "string" && ISO.test(v) ? Date.parse(v) : NaN; return isNaN(t) ? null : t; }
  // An upstream's own words (the Worker removed any key from them): one line, no control or direction characters, 200 at most.
  function text(v) { return typeof v === "string" ? Array.from(v.replace(/\s+/g, " ").replace(UNSAFE, "").trim()).slice(0, 200).join("") : ""; }

  /**
   * admin_closure_feeds' answer, cleaned: {total, stale, failing, items, feeds: [{feed, state, okAt, triedAt, fails,
   * error, items, dropped}]} (times in epoch ms or null); late feeds first, then failing ones, the most failures first.
   * Null when it isn't one.
   */
  function health(o) {
    if (!o || typeof o !== "object" || !Array.isArray(o.feeds)) return null;
    var feeds = o.feeds.filter(function (f) { return f && typeof f.feed === "string" && CODE.test(f.feed); }).slice(0, 500).map(function (f) {
      var fails = n(f.fails);
      return { feed: f.feed, state: f.stale === true ? "stale" : fails > 0 ? "failing" : "ok", okAt: ms(f.ok_at), triedAt: ms(f.tried_at),
               fails: fails, error: text(f.error), items: n(f.items), dropped: n(f.dropped) };
    });
    feeds.sort(function (a, b) {
      return STATES.indexOf(a.state) - STATES.indexOf(b.state) || b.fails - a.fails || (a.feed < b.feed ? -1 : a.feed > b.feed ? 1 : 0);
    });
    return { total: n(o.total), stale: n(o.stale), failing: n(o.failing), items: n(o.items), feeds: feeds };
  }

  /** How long before [now] [t] was, for Intl.RelativeTimeFormat: [value, unit]; under 45 s [0, "second"] ("now"). */
  function ago(t, now) {
    var s = Math.max(0, Math.round((now - t) / 1000));
    if (s < 45) return [0, "second"];
    if (s < 3600) return [-Math.max(1, Math.floor(s / 60)), "minute"];
    if (s < 48 * 3600) return [-Math.floor(s / 3600), "hour"];
    return [-Math.floor(s / 86400), "day"];
  }

  // Each feed's place, as its publisher names it, and its country (ISO 3166, named in the page's language by
  // Intl.DisplayNames). The credit lines are the app's (shared-ui/.../closures/ClosuresUi.kt OPEN_DATA, WZDX_PUBLISHERS).
  var PLACES = {
    ac: ["Aachen", "DE"], act: ["Canberra (ACT)", "AU"], amp: ["Aix-Marseille-Provence", "FR"], angers: ["Angers", "FR"],
    bb: ["Brandenburg", "DE"], bc: ["DriveBC, British Columbia", "CA"], bdx: ["Bordeaux Métropole", "FR"], bison: ["Bison Futé", "FR"],
    bo: ["Bologna", "IT"], bram: ["Brampton", "CA"], brest: ["Brest métropole", "FR"], brla: ["Baton Rouge", "US"],
    bw: ["Baden-Württemberg", "DE"], bxl: ["Bruxelles / Brussel", "BE"], bz: ["Bolzano / Bozen", "IT"], cal: ["Calgary", "CA"],
    caltrans: ["Caltrans", "US"], camb: ["Cambridge (Ontario)", "CA"], cd17: ["Charente-Maritime", "FR"], cd22: ["Côtes-d'Armor", "FR"],
    cd53: ["Mayenne", "FR"], cgn: ["Köln", "DE"], dc: ["Washington, D.C.", "US"], deb: ["Berlin", "DE"], den: ["Denver", "US"],
    dgt: ["DGT", "ES"], dialog: ["DiaLog", "FR"], "do": ["Dortmund", "DE"], edm: ["Edmonton", "CA"], eus: ["Euskadi", "ES"],
    ffm: ["Frankfurt am Main", "DE"], fi: ["Fintraffic", "FI"], frb: ["Freiburg", "DE"], "gb-nh": ["National Highways", "GB"],
    gc: ["Gold Coast", "AU"], ge: ["Genève", "CH"], gipod: ["Vlaanderen (GIPOD)", "BE"], gpso: ["Grand Paris Seine Ouest", "FR"],
    gre: ["Grenoble", "FR"], her: ["Herne", "DE"], hfx: ["Halifax", "CA"], hh: ["Hamburg", "DE"], hk: ["Hong Kong", "HK"],
    hro: ["Rostock", "DE"], ing: ["Ingolstadt", "DE"], kit: ["Kitchener", "CA"], lej: ["Leipzig", "DE"], lux: ["Luxembourg", "LU"],
    lyon: ["Lyon", "FR"], mad: ["Madrid", "ES"], madnap: ["Madrid (DGT NAP)", "ES"], mh: ["Medicine Hat", "CA"], ms: ["Münster", "DE"], mtl: ["Montréal", "CA"],
    muc: ["München", "DE"], nds: ["Niedersachsen", "DE"], ndw: ["NDW", "NL"], nf: ["Niagara Falls", "CA"], nor: ["Norderstedt", "DE"],
    nsw: ["New South Wales", "AU"], ntpc: ["New Taipei", "TW"], nyc: ["New York City", "US"], nz: ["Waka Kotahi", "NZ"],
    okc: ["Oklahoma City", "US"], on: ["Ontario 511", "CA"], ott: ["Ottawa", "CA"], paris: ["Paris (chantiers)", "FR"],
    parisfv: ["Paris (fermetures de voirie)", "FR"], paristr: ["Paris (circulation)", "FR"], pgh: ["Pittsburgh", "US"],
    qc: ["Québec 511 (travaux)", "CA"], qcav: ["Québec 511 (avertissements)", "CA"], qcity: ["Ville de Québec", "CA"], rd: ["Red Deer", "CA"],
    ren: ["Rennes Métropole", "FR"], row: ["Region of Waterloo", "CA"], sa: ["South Australia", "AU"], sag: ["Saguenay", "CA"],
    sarthe: ["Sarthe", "FR"], sea: ["Seattle", "US"], sf: ["San Francisco", "US"], sh: ["Schleswig-Holstein", "DE"], sher: ["Sherbrooke", "CA"],
    sn: ["Sachsen", "DE"], stg: ["Stuttgart", "DE"], tfl: ["London (TfL)", "GB"], tks: ["Tokushima", "JP"], tls: ["Toulouse Métropole", "FR"],
    tor: ["Toronto", "CA"], tours: ["Tours Métropole", "FR"], tpe: ["Taipei", "TW"], trk: ["TechnologieRegion Karlsruhe", "DE"],
    v3r: ["Trois-Rivières", "CA"], van: ["Vancouver", "CA"], vlc: ["València", "ES"], wa: ["Western Australia", "AU"], wak: ["Wakayama", "JP"],
    wien: ["Wien", "AT"], wpg: ["Winnipeg", "CA"], zh: ["Kanton Zürich", "CH"]
  };
  // us-<x> (USDOT WZDx, and the 511 sites behind a key: us-<x>511) and ca-<x>511.
  var US = {
    ak: "Alaska", austin: "Austin, Texas", az: "Arizona", co: "Colorado", ct: "Connecticut", de: "Delaware", ga: "Georgia", hi: "Hawaii",
    id: "Idaho", il: "Illinois", iltollway: "Illinois Tollway", "in": "Indiana", ks: "Kansas", ky: "Kentucky", la: "Louisiana",
    maricopa: "Maricopa County, Arizona", md: "Maryland", mn: "Minnesota", mo: "Missouri", ms: "Mississippi", mtc: "San Francisco Bay Area",
    nd: "North Dakota", nj: "New Jersey", nv: "Nevada", ny: "New York State", oh: "Ohio", paturnpike: "Pennsylvania Turnpike",
    sd: "South Dakota", stcharles: "St. Charles County, Missouri", tx: "Texas", ut: "Utah", va: "Virginia", wa: "Washington State", wi: "Wisconsin"
  };
  var CA = { ab: "Alberta", mb: "Manitoba", nb: "New Brunswick", nl: "Newfoundland and Labrador", on: "Ontario", yt: "Yukon" };

  /** A feed code's {place, country}: "mad" → {Madrid, ES}; a code it doesn't know stays itself ({place: code, country: null}). */
  function region(code) {
    var m;
    if (Object.prototype.hasOwnProperty.call(PLACES, code)) return { place: PLACES[code][0], country: PLACES[code][1] };
    if ((m = /^ca-d(\d{1,2})$/.exec(code))) return { place: "Caltrans District " + m[1], country: "US" };
    if ((m = /^gipod(\d{1,2})$/.exec(code))) return { place: "Vlaanderen (GIPOD " + m[1] + ")", country: "BE" };
    if ((m = /^us-([a-z]+?)(511)?$/.exec(code)) && Object.prototype.hasOwnProperty.call(US, m[1])) return { place: US[m[1]] + (m[2] ? " 511" : ""), country: "US" };
    if ((m = /^ca-([a-z]{2})511$/.exec(code)) && Object.prototype.hasOwnProperty.call(CA, m[1])) return { place: CA[m[1]] + " 511", country: "CA" };
    return { place: code, country: null };
  }

  // The console's 7 languages (docs/translations-glossary.md): French says "tu", Romanian writes ș ț, Japanese never あなた.
  // [s] is already formatted: a relative time from Intl.RelativeTimeFormat, a clock time, a number.
  var STRINGS = {
    en: {
      title: "Source health", lead: "The open-data road works feeds the WaterNow server reads: a tenth of them every minute, so each one about every 10 minutes. A feed is late when no read has worked for 6 hours; a failing feed keeps its last good snapshot.",
      refresh: "Refresh", refreshing: "Refreshing…", updated: function (s) { return "Updated at " + s; }, auto: "Refreshes every minute while this card is on screen.",
      totals: { total: "Feeds", stale: "Late", failing: "With errors", items: "Fresh works" }, states: { stale: "Late", failing: "Errors", ok: "OK" },
      watch: "To watch", healthy: function (s) { return "Feeds that answer (" + s + ")"; }, allGood: "Every feed answers.",
      never: "No read has worked yet", okAgo: function (s) { return "Last good read " + s; }, tried: function (s) { return "Last try: " + s; },
      facts: function (i, d) { return "Works: " + i + " · Refused records: " + d; }, fails: function (s) { return "Failures in a row: " + s; },
      none: "No feed has reported yet: the edge sends their health every minute.", unavailable: "Source health isn't on the server yet (section 116).",
      forbidden: "This account can't see source health (it needs a team power).", failed: "Couldn't refresh. Try again in a moment."
    },
    fr: {
      title: "Santé des sources", lead: "Les flux de travaux routiers en données ouvertes que lit le serveur de WaterNow : un dixième chaque minute, donc chacun environ toutes les 10 minutes. Une source est en retard quand aucune lecture n'a réussi depuis 6 h ; une source en échec garde son dernier instantané valide.",
      refresh: "Actualiser", refreshing: "Actualisation…", updated: function (s) { return "Mis à jour à " + s; }, auto: "S'actualise chaque minute tant que cette carte est à l'écran.",
      totals: { total: "Sources", stale: "En retard", failing: "Avec erreurs", items: "Travaux à jour" }, states: { stale: "En retard", failing: "Erreurs", ok: "OK" },
      watch: "À surveiller", healthy: function (s) { return "Les sources qui répondent (" + s + ")"; }, allGood: "Toutes les sources répondent.",
      never: "Aucune lecture réussie pour l'instant", okAgo: function (s) { return "Dernière lecture OK " + s; }, tried: function (s) { return "Dernier essai : " + s; },
      facts: function (i, d) { return "Travaux : " + i + " · Enregistrements refusés : " + d; }, fails: function (s) { return "Échecs de suite : " + s; },
      none: "Aucune source n'a encore donné de nouvelles : le serveur envoie leur santé chaque minute.", unavailable: "La santé des sources n'est pas encore sur le serveur (section 116).",
      forbidden: "Ce compte ne peut pas voir la santé des sources (il faut un pouvoir d'équipe).", failed: "Impossible d'actualiser. Réessaie dans un moment."
    },
    es: {
      title: "Estado de las fuentes", lead: "Los flujos de obras viales en datos abiertos que lee el servidor de WaterNow: una décima parte cada minuto, así que cada uno más o menos cada 10 minutos. Una fuente va con retraso cuando ninguna lectura ha funcionado en 6 horas; una fuente con errores conserva su última instantánea válida.",
      refresh: "Actualizar", refreshing: "Actualizando…", updated: function (s) { return "Actualizado a las " + s; }, auto: "Se actualiza cada minuto mientras esta tarjeta está en pantalla.",
      totals: { total: "Fuentes", stale: "Con retraso", failing: "Con errores", items: "Obras al día" }, states: { stale: "Con retraso", failing: "Errores", ok: "OK" },
      watch: "Para vigilar", healthy: function (s) { return "Fuentes que responden (" + s + ")"; }, allGood: "Todas las fuentes responden.",
      never: "Ninguna lectura ha funcionado aún", okAgo: function (s) { return "Última lectura correcta " + s; }, tried: function (s) { return "Último intento: " + s; },
      facts: function (i, d) { return "Obras: " + i + " · Registros rechazados: " + d; }, fails: function (s) { return "Fallos seguidos: " + s; },
      none: "Ninguna fuente ha informado aún: el servidor envía su estado cada minuto.", unavailable: "El estado de las fuentes aún no está en el servidor (sección 116).",
      forbidden: "Esta cuenta no puede ver el estado de las fuentes (necesita un permiso de equipo).", failed: "No se pudo actualizar. Inténtalo de nuevo en un momento."
    },
    de: {
      title: "Zustand der Quellen", lead: "Die offenen Baustellen-Feeds, die der WaterNow-Server liest: jede Minute ein Zehntel, also jeder etwa alle 10 Minuten. Eine Quelle ist verspätet, wenn seit 6 Stunden kein Abruf geklappt hat; eine fehlerhafte Quelle behält ihren letzten gültigen Stand.",
      refresh: "Aktualisieren", refreshing: "Wird aktualisiert…", updated: function (s) { return "Aktualisiert um " + s; }, auto: "Aktualisiert sich jede Minute, solange diese Karte zu sehen ist.",
      totals: { total: "Quellen", stale: "Verspätet", failing: "Mit Fehlern", items: "Aktuelle Baustellen" }, states: { stale: "Verspätet", failing: "Fehler", ok: "OK" },
      watch: "Im Blick behalten", healthy: function (s) { return "Quellen, die antworten (" + s + ")"; }, allGood: "Alle Quellen antworten.",
      never: "Noch kein Abruf geklappt", okAgo: function (s) { return "Letzter erfolgreicher Abruf " + s; }, tried: function (s) { return "Letzter Versuch: " + s; },
      facts: function (i, d) { return "Baustellen: " + i + " · Abgelehnte Einträge: " + d; }, fails: function (s) { return "Fehlschläge in Folge: " + s; },
      none: "Noch keine Quelle hat sich gemeldet: der Server schickt ihren Zustand jede Minute.", unavailable: "Der Zustand der Quellen ist noch nicht auf dem Server (Abschnitt 116).",
      forbidden: "Dieses Konto kann den Zustand der Quellen nicht sehen (es braucht eine Team-Berechtigung).", failed: "Aktualisieren hat nicht geklappt. Versuch es gleich noch einmal."
    },
    pt: {
      title: "Saúde das fontes", lead: "Os feeds de obras viárias em dados abertos que o servidor do WaterNow lê: um décimo a cada minuto, então cada um mais ou menos a cada 10 minutos. Uma fonte está atrasada quando nenhuma leitura deu certo em 6 horas; uma fonte com erros mantém o último instantâneo válido.",
      refresh: "Atualizar", refreshing: "Atualizando…", updated: function (s) { return "Atualizado às " + s; }, auto: "Atualiza a cada minuto enquanto este cartão estiver na tela.",
      totals: { total: "Fontes", stale: "Atrasadas", failing: "Com erros", items: "Obras em dia" }, states: { stale: "Atrasada", failing: "Erros", ok: "OK" },
      watch: "Para acompanhar", healthy: function (s) { return "Fontes que respondem (" + s + ")"; }, allGood: "Todas as fontes respondem.",
      never: "Nenhuma leitura deu certo ainda", okAgo: function (s) { return "Última leitura OK " + s; }, tried: function (s) { return "Última tentativa: " + s; },
      facts: function (i, d) { return "Obras: " + i + " · Registros recusados: " + d; }, fails: function (s) { return "Falhas seguidas: " + s; },
      none: "Nenhuma fonte informou ainda: o servidor envia o estado delas a cada minuto.", unavailable: "A saúde das fontes ainda não está no servidor (seção 116).",
      forbidden: "Esta conta não pode ver a saúde das fontes (precisa de uma permissão de equipe).", failed: "Não foi possível atualizar. Tente de novo daqui a pouco."
    },
    ja: {
      title: "データソースの状態", lead: "WaterNow のサーバーが読み込む道路工事のオープンデータ（毎分 10 分の 1 ずつ、各フィードはおよそ 10 分ごと）。6 時間読み込みに成功していないソースは「遅延」です。エラーが続くソースは最後の正常なデータを保持します。",
      refresh: "更新", refreshing: "更新中…", updated: function (s) { return s + " に更新"; }, auto: "このカードが表示されている間、毎分更新されます。",
      totals: { total: "ソース", stale: "遅延", failing: "エラーあり", items: "最新の工事" }, states: { stale: "遅延", failing: "エラー", ok: "正常" },
      watch: "要確認", healthy: function (s) { return "応答しているソース（" + s + "）"; }, allGood: "すべてのソースが応答しています。",
      never: "まだ読み込みに成功していません", okAgo: function (s) { return "最後の正常な読み込み：" + s; }, tried: function (s) { return "最後の試行：" + s; },
      facts: function (i, d) { return "工事：" + i + " · 除外したレコード：" + d; }, fails: function (s) { return "連続失敗：" + s + "回"; },
      none: "まだどのソースからも報告がありません。サーバーは毎分状態を送ります。", unavailable: "ソースの状態はまだサーバーにありません（セクション116）。",
      forbidden: "このアカウントではソースの状態を見られません（チームの権限が必要です）。", failed: "更新できませんでした。しばらくしてからもう一度お試しください。"
    },
    ro: {
      title: "Starea surselor", lead: "Fluxurile de lucrări rutiere cu date deschise pe care le citește serverul WaterNow: o zecime în fiecare minut, deci fiecare cam la 10 minute. O sursă e întârziată când nicio citire nu a reușit de 6 ore; o sursă cu erori își păstrează ultima versiune bună.",
      refresh: "Actualizează", refreshing: "Se actualizează…", updated: function (s) { return "Actualizat la " + s; }, auto: "Se actualizează în fiecare minut cât timp cardul e pe ecran.",
      totals: { total: "Surse", stale: "Întârziate", failing: "Cu erori", items: "Lucrări la zi" }, states: { stale: "Întârziată", failing: "Erori", ok: "OK" },
      watch: "De urmărit", healthy: function (s) { return "Surse care răspund (" + s + ")"; }, allGood: "Toate sursele răspund.",
      never: "Nicio citire reușită deocamdată", okAgo: function (s) { return "Ultima citire reușită " + s; }, tried: function (s) { return "Ultima încercare: " + s; },
      facts: function (i, d) { return "Lucrări: " + i + " · Înregistrări respinse: " + d; }, fails: function (s) { return "Eșecuri la rând: " + s; },
      none: "Nicio sursă nu a raportat încă: serverul le trimite starea în fiecare minut.", unavailable: "Starea surselor nu e încă pe server (secțiunea 116).",
      forbidden: "Acest cont nu poate vedea starea surselor (îi trebuie o permisiune de echipă).", failed: "Nu s-a putut actualiza. Încearcă din nou peste puțin timp."
    }
  };

  var api = { STRINGS: STRINGS, STATES: STATES, health: health, ago: ago, region: region };
  if (node) { module.exports = api; return; }

  // ---- The page ----
  var A = root.WNCAPP;
  if (!A) return;
  var T = STRINGS[A.lang] || STRINGS.en, nf = new Intl.NumberFormat(A.lang);
  var rtf = new Intl.RelativeTimeFormat(A.lang, { numeric: "auto" });
  var clock = new Intl.DateTimeFormat(A.lang, { hour: "2-digit", minute: "2-digit" });
  var dayClock = new Intl.DateTimeFormat(A.lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  var countries = null;
  try { countries = new Intl.DisplayNames([A.lang], { type: "region" }); } catch (e) { countries = null; }
  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
  function clear(x) { while (x.firstChild) x.removeChild(x.firstChild); return x; }
  function when(t, now) { return (new Date(t).toDateString() === new Date(now).toDateString() ? clock : dayClock).format(t); }
  function relative(t, now) { var a = ago(t, now); return rtf.format(a[0], a[1]); }
  function country(iso) { try { return iso && countries ? countries.of(iso) : iso || ""; } catch (e) { return iso || ""; } }

  var box = document.getElementById("sources"), data = null, at = 0, inited = false, busy = false, onScreen = false, timer = 0;
  var head, refreshBtn, stamp, msg, body;

  function frame() { // built once: the heading, the refresh button and the stamp stay put while the list redraws
    clear(box);
    head = el("div", "card-head");
    var hl = el("div");
    hl.appendChild(el("h2", null, T.title));
    hl.appendChild(el("p", "muted small", T.lead));
    head.appendChild(hl);
    refreshBtn = el("button", "ghost small-btn src-refresh", T.refresh);
    refreshBtn.type = "button";
    refreshBtn.addEventListener("click", function () { load(true); });
    head.appendChild(refreshBtn);
    box.appendChild(head);
    stamp = el("p", "muted tiny src-stamp");
    box.appendChild(stamp);
    body = el("div");
    box.appendChild(body);
    msg = el("p", "msg");
    msg.setAttribute("role", "status"); // only what a press of Refresh brings is announced; the minute's refresh stays quiet
    box.appendChild(msg);
    box.classList.remove("hidden");
  }
  function say(t, cls) { msg.textContent = t || ""; msg.className = "msg" + (cls ? " " + cls : ""); }

  async function load(byHand) {
    if (busy) return;
    busy = true;
    box.setAttribute("aria-busy", "true");
    refreshBtn.setAttribute("aria-disabled", "true");
    if (byHand) { refreshBtn.textContent = T.refreshing; say(""); }
    try {
      var d = health(await A.rpc("admin_closure_feeds", {}));
      if (!d) throw Object.assign(new Error("bad_answer"), { status: 0 });
      data = d; at = Date.now();
      render();
      if (byHand) say(T.updated(clock.format(at)), "ok");
    } catch (e) {
      if (e.status === 401) { stop(); A.lost(); return; }
      if (e.code === "WNMFA") { stop(); A.showMfa(); return; }
      var why = e.status === 404 ? T.unavailable : e.code === "42501" || e.status === 403 ? T.forbidden : e.code === "offline" ? A.T.offline : T.failed;
      if (!data) { clear(body); body.appendChild(el("p", "note", why)); if (byHand) say(why, "err"); }
      else say(why, "err"); // a refresh that failed keeps the last answer on screen, said as such by the stamp's time
    } finally {
      busy = false;
      box.removeAttribute("aria-busy");
      refreshBtn.removeAttribute("aria-disabled");
      refreshBtn.textContent = T.refresh;
    }
  }

  function render() {
    var now = Date.now();
    stamp.textContent = T.updated(clock.format(at)) + " · " + T.auto;
    clear(body);
    var tiles = el("div", "facts src-totals");
    [["total", data.total, ""], ["stale", data.stale, data.stale ? " src-bad" : ""], ["failing", data.failing, data.failing ? " src-warn" : ""],
     ["items", data.items, ""]].forEach(function (x) {
      var f = el("div", "fact" + x[2]);
      f.appendChild(el("b", null, nf.format(x[1])));
      f.appendChild(el("span", null, T.totals[x[0]]));
      tiles.appendChild(f);
    });
    body.appendChild(tiles);
    if (!data.feeds.length) { body.appendChild(el("p", "note", T.none)); return; }
    var bad = data.feeds.filter(function (f) { return f.state !== "ok"; }), good = data.feeds.filter(function (f) { return f.state === "ok"; });
    good.sort(function (a, b) { return region(a.feed).place.localeCompare(region(b.feed).place, A.lang); }); // as read: by place
    if (bad.length) {
      body.appendChild(el("h3", "src-h", T.watch));
      body.appendChild(list(bad, now));
    } else body.appendChild(el("p", "note", T.allGood));
    if (good.length) {
      var det = el("details", "src-ok"), sum = el("summary", null, T.healthy(nf.format(good.length)));
      det.appendChild(sum);
      det.appendChild(list(good, now));
      body.appendChild(det);
    }
  }

  function list(feeds, now) {
    var ul = el("ul", "rc-list src-list");
    feeds.forEach(function (f) {
      var li = el("li"), top = el("div", "rc-item-top"), r = region(f.feed), name = el("div", "src-name");
      name.appendChild(el("b", null, r.place));
      name.appendChild(el("span", "muted small", (r.country ? country(r.country) + " · " : "") + f.feed));
      top.appendChild(name);
      top.appendChild(el("span", "chip " + (f.state === "stale" ? "sec-bad" : f.state === "failing" ? "sec-warn" : "sec-ok"), T.states[f.state]));
      li.appendChild(top);
      if (f.error) li.appendChild(el("code", "src-err", f.error));
      li.appendChild(el("div", "muted small", f.okAt != null ? T.okAgo(relative(f.okAt, now)) : T.never));
      var line = [T.facts(nf.format(f.items), nf.format(f.dropped))];
      if (f.fails) line.push(T.fails(nf.format(f.fails)));
      if (f.triedAt != null) line.push(T.tried(when(f.triedAt, now)));
      li.appendChild(el("div", "muted small", line.join(" · ")));
      ul.appendChild(li);
    });
    return ul;
  }

  // Every 60 s, only while the card is on screen and the tab is visible; back on screen after a minute away: at once.
  function tick() {
    var on = onScreen && document.visibilityState === "visible";
    if (on && !timer) {
      timer = setInterval(function () { load(false); }, 60000);
      if (Date.now() - at >= 60000) load(false);
    } else if (!on && timer) { clearInterval(timer); timer = 0; }
  }
  function stop() { onScreen = false; tick(); }

  // Team members (any power; the server asks it and the second factor again), once the console has drawn its first figures.
  function start() {
    if (inited || !box || !A.admin || !A.admin() || (A.later && A.later(box))) return; // its category opened (cats.js)
    inited = true;
    frame();
    load(false).then(function () {
      if ("IntersectionObserver" in root) new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; tick(); }).observe(box);
      document.addEventListener("visibilitychange", tick);
    });
  }
  document.addEventListener("wnc:render", start);
  document.addEventListener("wnc:open", start);
  if (root.WNC_PAGE && root.WNC_PAGE.data && root.WNC_PAGE.data()) start();
})(this);
