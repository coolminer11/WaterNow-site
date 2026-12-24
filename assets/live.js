/*
 * The live location page (live/), and its link check shared with the node test (module.exports).
 * The share's token comes from the URL fragment (#t=...), which browsers never send to a server. A link can come
 * from anyone: it may only ever make this page talk to WaterNow's own server, with WaterNow's public key.
 */
(function (root) {
  "use strict";
  // The only server this page posts to (also pinned by the page's CSP connect-src, next to the map's tile server).
  var SERVER = "https://pkqsvlbiznrqxfckaxll.supabase.co";
  // Public by design, as on the share pages (s/app.js): the server's RLS and grants are what protect the data.
  var PUBLISHABLE_KEY = "sb_publishable_Jw6cnMgupaVxupvltvUlPQ_mvwpiNVE";

  /**
   * {endpoint, token} from "#t=..", else {error: "incomplete"}. Links from builds up to 1.51 also carry u (server) and
   * k (key): k is ignored, and a u naming any other server gives {error: "server"}: posting there would put a
   * stranger's endpoint (and the viewer's IP) behind this trusted page.
   */
  function parseLiveParams(hash) {
    var p;
    try { p = new URLSearchParams(String(hash || "").replace(/^#/, "")); } catch (e) { return { error: "incomplete" }; }
    var base = p.get("u"), token = p.get("t") || "";
    if (!/^[A-Za-z0-9_-]{22,64}$/.test(token)) return { error: "incomplete" };
    if (base !== null && base.replace(/\/+$/, "") !== SERVER) return { error: "server" };
    var out = { endpoint: SERVER + "/rest/v1/rpc/get_live_share", token: token };
    // e: the share's own key (« Bouclier » section 105), 32 bytes in base64url; the position comes sealed with it.
    var e = p.get("e");
    if (e !== null && /^[A-Za-z0-9_-]{43}$/.test(e)) out.key = e;
    return out;
  }

  function unb64url(s) {
    var b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    var out = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
    return out;
  }

  /**
   * The row with its sealed part opened: enc = base64url(1 · IV(12) · AES-256-GCM(JSON)), the app's E2e.sealShare. A
   * row without enc (an older app, a server before section 105) comes back as it is; a wrong key gives null.
   */
  function openShare(row, keyText) {
    if (!row || !row.enc || !keyText) return Promise.resolve(row);
    var subtle = (root.crypto || (typeof globalThis === "object" && globalThis.crypto) || {}).subtle;
    if (!subtle) return Promise.resolve(null);
    var b;
    try { b = unb64url(row.enc); } catch (e) { return Promise.resolve(null); }
    if (b.length < 29 || b[0] !== 1) return Promise.resolve(null);
    return subtle.importKey("raw", unb64url(keyText), { name: "AES-GCM" }, false, ["decrypt"])
      .then(function (k) { return subtle.decrypt({ name: "AES-GCM", iv: b.slice(1, 13) }, k, b.slice(13)); })
      .then(function (plain) {
        var p = JSON.parse(new TextDecoder().decode(plain)), merged = {};
        Object.keys(row).forEach(function (k) { merged[k] = row[k]; });
        ["lat", "lon", "speed_kmh", "next_stop_name", "eta", "dest_name", "mode"].forEach(function (k) { if (k in p) merged[k] = p[k]; });
        return merged;
      })
      .catch(function () { return null; });
  }

  /**
   * One table per app language (spot-params.js's WN.LANGS). `text` keys are element ids; the English in the HTML is
   * the no-JS fallback. Functions get the sharer's name, the destination or a relative time ("3 minutes ago").
   */
  var STRINGS = {
    en: {
      doc: "WaterNow Live",
      text: { title: "Live location", status: "Loading…", stopLabel: "Next water stop", etaLabel: "ETA", speedLabel: "Speed" },
      map: "Map with the shared position", offline: "Offline",
      serverTitle: "Link not recognized", serverText: "This link doesn't lead to WaterNow's server, so nothing was loaded. Ask for a new link from the WaterNow app.",
      invalidTitle: "Invalid link", invalidText: "This live location link is incomplete. Ask for a new one.",
      endedTitle: "Sharing ended", endedText: "This live location was stopped or has expired.",
      unreachable: "Can't reach the server, retrying…", someone: "Someone", justNow: "just now",
      maintenance: "WaterNow is being updated · retrying",
      live: function (name) { return name + " · live"; },
      onTheWay: function (name) { return name + " is on the way"; },
      frozen: function (at) { return "Position not updated since " + at; },
      to: function (dest) { return "To " + dest; },
      updated: function (when) { return "Updated " + when; },
      retrying: function (when) { return "Retrying · " + when; }
    },
    fr: {
      doc: "WaterNow en direct",
      text: { title: "Position en direct", status: "Chargement…", stopLabel: "Prochain arrêt eau", etaLabel: "Arrivée", speedLabel: "Vitesse" },
      map: "Carte avec la position partagée", offline: "Hors ligne",
      serverTitle: "Lien non reconnu", serverText: "Ce lien ne mène pas au serveur de WaterNow, donc rien n'a été chargé. Demande un nouveau lien depuis l'app WaterNow.",
      invalidTitle: "Lien invalide", invalidText: "Ce lien de position en direct est incomplet. Demandes-en un nouveau.",
      endedTitle: "Partage terminé", endedText: "Cette position en direct a été arrêtée ou a expiré.",
      unreachable: "Serveur injoignable, nouvel essai…", someone: "Quelqu'un", justNow: "à l'instant",
      maintenance: "WaterNow est en cours de mise à jour · nouvel essai",
      live: function (name) { return name + " · en direct"; },
      onTheWay: function (name) { return name + " est en route"; },
      frozen: function (at) { return "Position non mise à jour depuis " + at; },
      to: function (dest) { return "Vers " + dest; },
      updated: function (when) { return "Mis à jour " + when; },
      retrying: function (when) { return "Nouvel essai · " + when; }
    },
    es: {
      doc: "WaterNow en directo",
      text: { title: "Ubicación en directo", status: "Cargando…", stopLabel: "Próxima parada de agua", etaLabel: "Llegada", speedLabel: "Velocidad" },
      map: "Mapa con la posición compartida", offline: "Sin conexión",
      serverTitle: "Enlace no reconocido", serverText: "Este enlace no lleva al servidor de WaterNow, así que no se ha cargado nada. Pide un enlace nuevo desde la app WaterNow.",
      invalidTitle: "Enlace no válido", invalidText: "Este enlace de ubicación en directo está incompleto. Pide uno nuevo.",
      endedTitle: "Ya no se comparte", endedText: "Esta ubicación en directo se ha detenido o ha caducado.",
      unreachable: "No se puede conectar con el servidor, reintentando…", someone: "Alguien", justNow: "ahora mismo",
      maintenance: "WaterNow se está actualizando · reintentando",
      live: function (name) { return name + " · en directo"; },
      onTheWay: function (name) { return name + " está en camino"; },
      frozen: function (at) { return "Posición sin actualizar desde las " + at; },
      to: function (dest) { return "Hacia " + dest; },
      updated: function (when) { return "Actualizado " + when; },
      retrying: function (when) { return "Reintentando · " + when; }
    },
    de: {
      doc: "WaterNow Live",
      text: { title: "Live-Standort", status: "Wird geladen…", stopLabel: "Nächster Wasserstopp", etaLabel: "Ankunft", speedLabel: "Tempo" },
      map: "Karte mit der geteilten Position", offline: "Offline",
      serverTitle: "Link nicht erkannt", serverText: "Dieser Link führt nicht zum Server von WaterNow, deshalb wurde nichts geladen. Lass dir in der WaterNow-App einen neuen Link schicken.",
      invalidTitle: "Ungültiger Link", invalidText: "Dieser Link zum Live-Standort ist unvollständig. Lass dir einen neuen schicken.",
      endedTitle: "Teilen beendet", endedText: "Dieser Live-Standort wurde beendet oder ist abgelaufen.",
      unreachable: "Server nicht erreichbar, neuer Versuch…", someone: "Jemand", justNow: "gerade eben",
      maintenance: "WaterNow wird gerade aktualisiert · neuer Versuch",
      live: function (name) { return name + " · live"; },
      onTheWay: function (name) { return name + " ist unterwegs"; },
      frozen: function (at) { return "Position seit " + at + " nicht aktualisiert"; },
      to: function (dest) { return "Ziel: " + dest; },
      updated: function (when) { return "Aktualisiert " + when; },
      retrying: function (when) { return "Neuer Versuch · " + when; }
    },
    pt: {
      doc: "WaterNow ao vivo",
      text: { title: "Localização ao vivo", status: "Carregando…", stopLabel: "Próxima parada de água", etaLabel: "Chegada", speedLabel: "Velocidade" },
      map: "Mapa com a posição compartilhada", offline: "Offline",
      serverTitle: "Link não reconhecido", serverText: "Este link não leva ao servidor do WaterNow, então nada foi carregado. Peça um novo link pelo app WaterNow.",
      invalidTitle: "Link inválido", invalidText: "Este link de localização ao vivo está incompleto. Peça um novo.",
      endedTitle: "Compartilhamento encerrado", endedText: "Esta localização ao vivo foi interrompida ou expirou.",
      unreachable: "Não foi possível conectar ao servidor, tentando de novo…", someone: "Alguém", justNow: "agora mesmo",
      maintenance: "O WaterNow está sendo atualizado · tentando de novo",
      live: function (name) { return name + " · ao vivo"; },
      onTheWay: function (name) { return name + " está a caminho"; },
      frozen: function (at) { return "Posição sem atualização desde " + at; },
      to: function (dest) { return "Destino: " + dest; },
      updated: function (when) { return "Atualizado " + when; },
      retrying: function (when) { return "Tentando de novo · " + when; }
    },
    ja: {
      doc: "WaterNowライブ",
      text: { title: "ライブ位置情報", status: "読み込み中…", stopLabel: "次の給水ポイント", etaLabel: "到着予定", speedLabel: "速度" },
      map: "共有された位置を示すマップ", offline: "オフライン",
      serverTitle: "リンクを認識できません", serverText: "このリンクはWaterNowのサーバーにつながっていないため、何も読み込んでいません。WaterNowアプリから新しいリンクを送ってもらってください。",
      invalidTitle: "無効なリンク", invalidText: "このライブ位置情報のリンクは不完全です。新しいリンクを送ってもらってください。",
      endedTitle: "共有が終了しました", endedText: "このライブ位置情報は停止されたか、有効期限が切れました。",
      unreachable: "サーバーに接続できません。再試行中…", someone: "誰か", justNow: "たった今",
      maintenance: "WaterNowはアップデート中です · 再試行中",
      live: function (name) { return name + " · ライブ"; },
      onTheWay: function (name) { return name + "が移動中です"; },
      frozen: function (at) { return at + "から位置が更新されていません"; },
      to: function (dest) { return "目的地：" + dest; },
      updated: function (when) { return "更新：" + when; },
      retrying: function (when) { return "再試行中 · " + when; }
    },
    ro: {
      doc: "WaterNow în direct",
      text: { title: "Locație în timp real", status: "Se încarcă…", stopLabel: "Următoarea oprire pentru apă", etaLabel: "Sosire", speedLabel: "Viteză" },
      map: "Hartă cu poziția partajată", offline: "Offline",
      serverTitle: "Link nerecunoscut", serverText: "Acest link nu duce la serverul WaterNow, așa că nu s-a încărcat nimic. Cere un link nou din aplicația WaterNow.",
      invalidTitle: "Link invalid", invalidText: "Acest link de locație în timp real este incomplet. Cere unul nou.",
      endedTitle: "Partajare încheiată", endedText: "Această locație în timp real a fost oprită sau a expirat.",
      unreachable: "Serverul nu răspunde, se reîncearcă…", someone: "Cineva", justNow: "chiar acum",
      maintenance: "WaterNow se actualizează · se reîncearcă",
      live: function (name) { return name + " · în direct"; },
      onTheWay: function (name) { return name + " este pe drum"; },
      frozen: function (at) { return "Poziție neactualizată de la " + at; },
      to: function (dest) { return "Spre " + dest; },
      updated: function (when) { return "Actualizat " + when; },
      retrying: function (when) { return "Se reîncearcă · " + when; }
    }
  };

  /**
   * The page's title and lead line for a share row. A share silent for 10 minutes comes back without lat/lon (section 77):
   * it is no longer live, so no "· live" and no marker, but when it last moved (`at`: its updated_at as a time). [still]:
   * the badge isn't green (unreachable, being updated, 2 minutes old): the marker stays, "· live" goes.
   */
  function headline(s, T, at, still) {
    var name = (s.display_name || "").trim() || T.someone;
    var frozen = s.lat == null || s.lon == null;
    return { frozen: frozen, title: frozen || still ? name : T.live(name), who: frozen ? T.frozen(at) : T.onTheWay(name) };
  }

  /**
   * The time of day of [iso] as the page's language writes it ("14:05" in French, "02:05 PM" in English), "–" without a
   * usable time. Not the browser's own locale: a French page in an English browser said "Position pas mise à jour
   * depuis 02:05 PM".
   */
  function clock(iso, lang) {
    var t = iso ? Date.parse(iso) : NaN;
    return isFinite(t) ? new Date(t).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }) : "–";
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { parseLiveParams: parseLiveParams, openShare: openShare, headline: headline, clock: clock, SERVER: SERVER, STRINGS: STRINGS };
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  var lang = root.WN.lang(root.WN.browserLangs(navigator));
  var T = STRINGS[lang];
  document.documentElement.lang = lang;
  document.title = T.doc;
  Object.keys(T.text).forEach(function (id) { $(id).textContent = T.text[id]; });

  function fail(title, body) {
    // Forget the last position: the 5 s badge refresh would otherwise bring back "Updated …" (and "· live") over an
    // ended share.
    last = null; $("title").textContent = T.text.title;
    $("map").classList.add("hidden"); $("panel").classList.add("hidden");
    $("message").classList.remove("hidden");
    $("msgTitle").textContent = title; $("msgBody").textContent = body;
    $("status").textContent = T.offline; $("status").className = "badge";
  }

  var link = parseLiveParams(location.hash);
  if (link.error === "server") {
    fail(T.serverTitle, T.serverText);
    return;
  }
  if (link.error) {
    fail(T.invalidTitle, T.invalidText);
    return;
  }

  // Waits over France until the first position, flies in to it, then follows it (WN.map in assets/map.js). The map's
  // library is the page's last script: the map starts once it has run, the first read is already under way.
  var map = null, last = null;
  document.addEventListener("DOMContentLoaded", function () {
    if ($("map").classList.contains("hidden")) return; // an ended share: no map
    map = root.WN.map($("map"), lang, [2.5, 46.5], 5, "wn-marker live", T.map);
    if (map && last && last.lat != null && last.lon != null) map.show(last.lat, last.lon, 15);
  });

  var rtf = new Intl.RelativeTimeFormat(lang);
  function ago(ms) {
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (!isFinite(s)) return "–"; // a bad updated_at: rtf.format would throw
    if (s < 10) return T.justNow;
    if (s < 60) return rtf.format(-s, "second");
    if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
    return rtf.format(-Math.floor(s / 3600), "hour");
  }
  function time(iso) { return clock(iso, lang); }

  var announced = "";
  function render(s) {
    last = s;
    $("who").classList.remove("sk"); $("dest").classList.remove("sk");
    var h = headline(s, T, time(s.updated_at));
    $("who").textContent = h.who;
    $("dest").textContent = s.dest_name ? T.to(s.dest_name) : "";
    $("stop").textContent = s.next_stop_name || "–";
    $("eta").textContent = time(s.eta);
    $("speed").textContent = s.speed_kmh == null ? "–" : Math.round(s.speed_kmh) + " km/h";
    // Screen readers hear a new destination or next stop, not every 15 s refresh of the speed and ETA.
    var news = [h.who, s.dest_name ? T.to(s.dest_name) : "", s.next_stop_name ? T.text.stopLabel + ": " + s.next_stop_name : ""]
      .filter(Boolean).join(". ");
    if (news !== announced) { announced = news; $("announce").textContent = news; }
    if (map) { if (h.frozen) map.hide(); else map.show(s.lat, s.lon, 15); }
    status();
  }

  // WaterNow is being updated (HTTP 503): the badge says so, the last position stays, the next try waits longer.
  // offline: the last read failed. Both last until the next answer: the 5 s refresh turned "Retrying" back into a green
  // "Updated" while the server stayed unreachable, and a failure after a 503 kept saying "being updated".
  var updating = false, offline = false;

  // No answer yet and the read failed (offline, being updated): the shimmer stops (the lines keep their place), the
  // badge says why and the page keeps trying; nothing pretends to load forever.
  function quiet() { $("who").classList.add("idle"); $("dest").classList.add("idle"); }

  function status() {
    var st = $("status"), ok = false;
    if (updating) { st.textContent = T.maintenance; st.className = "badge warn"; if (!last) quiet(); }
    else if (last) {
      var stale = Date.now() - new Date(last.updated_at).getTime() > 120000;
      var when = ago(new Date(last.updated_at).getTime());
      ok = !offline && !stale;
      st.textContent = offline ? T.retrying(when) : T.updated(when);
      st.className = "badge " + (ok ? "ok" : "warn");
    }
    // "· live" and the marker's pulse only with the green badge: during an outage they said live over a retrying badge.
    if (last) $("title").textContent = headline(last, T, "", !ok).title;
    $("map").classList.toggle("stale", !ok);
  }

  // Every 15 s (30 s while WaterNow is being updated). A read with no answer within 15 s fails as an offline one: it
  // stopped the polling until the browser gave up on it, minutes later. In a tab nobody sees nothing is asked: the
  // next read waits for the tab, then goes at once.
  var waits = false;
  document.addEventListener("visibilitychange", function () { if (!document.hidden && waits) { waits = false; poll(); } });
  function poll() {
    if (document.hidden) { waits = true; return; }
    root.WN.fetchIn(link.endpoint, {
      method: "POST",
      headers: { "apikey": PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: link.token }),
      referrerPolicy: "no-referrer", credentials: "omit", cache: "no-store"
    }).then(function (r) {
      offline = false;
      updating = root.WN.isMaintenance(r.status);
      if (updating) {
        status();
        setTimeout(poll, 30000);
        return undefined;
      }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (rows) {
      if (rows === undefined) return;
      if (!Array.isArray(rows) || rows.length === 0) {
        fail(T.endedTitle, T.endedText);
        return undefined;
      }
      return openShare(rows[0], link.key).then(function (row) {
        // A sealed share whose key is missing or wrong: the name and times, no position (nobody else can read it).
        render(row || rows[0]);
        setTimeout(poll, 15000);
      });
    }).catch(function () {
      updating = false; offline = true;
      if (last) status(); else { $("status").textContent = T.unreachable; quiet(); }
      setTimeout(poll, 15000);
    });
  }
  setInterval(function () { status(); }, 5000);
  poll();
})(this);
