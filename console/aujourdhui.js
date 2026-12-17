/*
 * WaterNow Statistics, private console: « Aujourd'hui », the team's home (section 135, docs/work/aujourdhui-2026-12-15.md).
 * console_today's inbox: the 3 to 5 things that need the team now, each with one primary action (Approuver, Voir), the
 * rest folded below; the day's automatic actions, each with « Annuler »; the cities' lists of points to repair (CSV); the
 * week's « prochaine fontaine » (the simulator, its five places kept with console_inbox_act 'save'); the month's reports.
 * Then the search (Ctrl+K): a city, a partner, a section, a card, a period, an item of the day. The inbox is the team's
 * (the server checks); the search serves every account. Text through textContent only; pure helpers for the node test.
 * The guards' lines (section 136: photos, reviews, new points, accounts, partners and events, bug reports) come from
 * gardes.js: their words, their one-click actions, the day in one sentence and the analysis model's day. The sources' lines
 * (section 137: a source not read, one repaired, one the discovery robot added or proposes) and the « Sources » card come
 * from robot.js.
 */
(function (root) {
  "use strict";
  var node = typeof module === "object" && module.exports;
  var GD = node ? require("./gardes.js") : root.WNC_GARDES;
  var RB = node ? require("./robot.js") : root.WNC_ROBOT;
  if (!GD || !RB) return;
  var KINDS = ["broken", "change", "next_fountain", "reports"].concat(GD.KINDS, RB.KINDS), STATES = ["open", "approved", "ignored", "closed"];
  var AUTOS = ["resolved", "expired", "replaced"].concat(GD.AUTOS, RB.AUTOS), SIGNALS = ["refills", "reports", "flag"], DAY = /^\d{4}-\d{2}-\d{2}$/;
  var NOW = 5; // at most this many « now »: the rest waits folded
  var roDe = function (n) { return n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : ""; };

  function num(v, lo, hi) { return typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? v : null; }
  function str(v, max) { return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max) : ""; }
  function day(v) { return typeof v === "string" && DAY.test(v) ? v : null; }
  function id(v) { return Number.isSafeInteger(v) && v > 0; }

  /** One row of console_today, cleaned; null when it isn't one. */
  function item(o) {
    if (!o || !id(o.id) || KINDS.indexOf(o.kind) < 0 || STATES.indexOf(o.state) < 0) return null;
    var f = o.facts && typeof o.facts === "object" && !Array.isArray(o.facts) ? o.facts : {}, spots = {};
    if (f.spots && typeof f.spots === "object") {
      Object.keys(f.spots).forEach(function (k) {
        if (!/^[1-9]\d{0,15}$/.test(k) || !Array.isArray(f.spots[k])) return;
        spots[k] = f.spots[k].filter(function (p) { return p && num(p.lat, -90, 90) != null && num(p.lon, -180, 180) != null; })
          .slice(0, 5).map(function (p) { return { lat: p.lat, lon: p.lon, pop: num(p.pop, 0, 1e7) || 0 }; });
      });
    }
    var s = o.spot;
    s = s && id(s.id) && num(s.lat, -90, 90) != null && num(s.lon, -180, 180) != null
      ? { id: s.id, name: str(s.name, 120), type: str(s.type, 20), lat: s.lat, lon: s.lon, orgs: Array.isArray(s.orgs) ? s.orgs.filter(id) : [] } : null;
    return {
      g: GD.KINDS.indexOf(o.kind) >= 0 ? GD.item(o) : null, r: RB.KINDS.indexOf(o.kind) >= 0 ? RB.item(o) : null,
      id: o.id, kind: o.kind, state: o.state, level: o.level === 2 ? 2 : 1, since: day(o.since),
      auto: AUTOS.indexOf(o.auto) >= 0 ? o.auto : null, autoDay: day(o.auto_day), undone: o.undone === true, spot: s,
      org: o.org && id(o.org.id) ? { id: o.org.id, name: str(o.org.name, 120) } : null,
      facts: {
        signals: Array.isArray(f.signals) ? f.signals.filter(function (x) { return SIGNALS.indexOf(x) >= 0; }) : [],
        recent: num(f.recent, 0, 1e9), expected: num(f.expected, 0, 1e9), people: num(f.people, 0, 1e9), observed: num(f.observed, 0, 1e9),
        z: num(f.z, -1e3, 1e3), dir: f.dir === "up" || f.dir === "down" ? f.dir : null, seasonal: f.seasonal === true,
        lastStatus: /^[a-z_]{1,20}$/.test(f.last_status || "") ? f.last_status : null, lastDay: day(f.last_day),
        resolvedBy: f.resolved_by === "check" || f.resolved_by === "refills" ? f.resolved_by : null,
        week: /^\d{4}-W\d{2}$/.test(f.week || "") ? f.week : null, month: /^\d{4}-\d{2}$/.test(f.month || "") ? f.month : null,
        orgs: Array.isArray(f.orgs) ? f.orgs.filter(id) : [],
        scopes: Array.isArray(f.scopes) ? f.scopes.filter(function (k) { return /^(org|partner):[1-9]\d{0,15}$/.test(k); }) : [],
        spots: spots
      }
    };
  }
  /** console_today's answer: {items, auto, held, campaigns, ran, ai, sources}; null when it isn't one. */
  function clean(o) {
    if (!o || !Array.isArray(o.items)) return null;
    var q = o.queues && typeof o.queues === "object" ? o.queues : {};
    return { items: o.items.map(item).filter(Boolean), auto: (Array.isArray(o.auto) ? o.auto : []).map(item).filter(function (i) { return i && i.auto; }),
             held: num(q.held, 0, 1e6) || 0, campaigns: num(q.campaigns, 0, 1e6) || 0, ai: GD.ai(o.ai), sources: RB.card(o.sources),
             ran: typeof o.ran_at === "string" && !isNaN(Date.parse(o.ran_at)) ? o.ran_at : null };
  }
  /** The page's order: the shield's queues, then the open items in the server's order (important first); at most 5 now. */
  function sort(d) {
    var q = [];
    if (d.held) q.push({ queue: "held", n: d.held, level: 2, id: "held" });
    if (d.campaigns) q.push({ queue: "campaigns", n: d.campaigns, level: 2, id: "campaigns" });
    var all = q.concat(d.items.filter(function (i) { return i.state === "open"; }));
    return { now: all.slice(0, NOW), later: all.slice(NOW), important: all.filter(function (i) { return i.level === 2; }).length };
  }

  /**
   * What a row says and offers: {title, why[], primary, more[]}. cx: {nf(n), day(d), month(m), name(key)}. An action is
   * one of approve, noted (approve on a change), ignore, see.
   */
  function words(S, it, cx) {
    if (it.g) return GD.words(S.g, it, cx);
    if (it.r) return RB.words(S.r, it, cx);
    var w = { title: "", why: [], primary: "see", more: [] };
    if (it.queue) {
      w.title = S[it.queue === "held" ? "heldT" : "campT"](cx.nf(it.n));
      w.why.push(S[it.queue === "held" ? "heldL" : "campL"]);
      return w;
    }
    var f = it.facts, where = it.spot ? it.spot.name : it.org ? it.org.name : "#" + it.id;
    if (it.kind === "broken") {
      w.title = (f.signals.length >= 2 ? S.probable : S.check)(where);
      if (f.signals.indexOf("refills") >= 0) {
        w.why.push(f.recent != null && f.expected != null ? S.sigRefills(cx.nf(f.recent), cx.nf(Math.round(f.expected)), f.recent) : S.reasonRefills);
      }
      if (f.signals.indexOf("reports") >= 0) w.why.push(S.sigReports(f.lastDay ? cx.day(f.lastDay) : ""));
      if (f.signals.indexOf("flag") >= 0) w.why.push(S.sigFlag);
      w.primary = "approve"; w.more = ["see", "ignore"];
    } else if (it.kind === "change") {
      w.title = (f.dir === "down" ? S.down : S.up)(where);
      if (f.observed != null && f.expected != null) w.why.push(S.changeFig(cx.nf(f.observed), cx.nf(Math.round(f.expected)), f.observed));
      if (f.seasonal) w.why.push(S.seasonal);
      w.more = ["noted", "ignore"];
    } else if (it.kind === "next_fountain") {
      w.title = S.nextT(f.week ? String(Number(f.week.slice(6))) : "");
      w.why.push(S.nextL);
      w.more = ["ignore"];
    } else {
      w.title = S.reportsT(f.month ? cx.month(f.month) : "");
      w.why.push(S.reportsL);
      w.more = ["ignore"];
    }
    return w;
  }
  /** The day's summary line of an automatic action. */
  function autoLine(S, it, cx) {
    if (it.g) return GD.autoLine(S.g, it, cx);
    if (it.r) return RB.autoLine(S.r, it, cx);
    var what = it.kind === "next_fountain" || it.kind === "reports" ? words(S, it, cx).title : it.spot ? it.spot.name : it.org ? it.org.name : "#" + it.id;
    return it.auto === "resolved" ? (it.facts.resolvedBy === "refills" ? S.autoResolvedRefills : S.autoResolvedCheck)(what)
      : it.auto === "expired" ? S.autoExpired(what) : S.autoReplaced(what);
  }

  /**
   * A city's list of points to repair, CSV rows (the header first): the breakdowns open or confirmed inside it. Public
   * points and checks; the refill collapse only where 10 members or more made the baseline (the cities' floor), so a
   * point known only through fewer is left out. The team's own confirmation is no statistic: it stays.
   */
  function cityRows(S, T, items, org) {
    var rows = items.filter(function (i) {
      return i.kind === "broken" && (i.state === "open" || i.state === "approved") && i.spot && i.spot.orgs.indexOf(org) >= 0;
    }).map(function (i) {
      var sig = i.facts.signals.filter(function (s) { return s !== "refills" || (i.facts.people || 0) >= 10; });
      if (!sig.length && i.state !== "approved") return null;
      var st = i.state === "approved" ? S.stConfirmed : sig.length >= 2 ? S.stProbable : S.stCheck;
      var last = i.facts.lastStatus ? ((T.status && T.status[i.facts.lastStatus]) || i.facts.lastStatus) + (i.facts.lastDay ? " (" + i.facts.lastDay + ")" : "") : "";
      return [i.spot.name, (T.types && T.types[i.spot.type]) || i.spot.type, i.spot.lat, i.spot.lon, st, i.since || "", last,
              sig.map(function (s) { return S[s === "refills" ? "reasonRefills" : s === "reports" ? "reasonReports" : "reasonFlag"]; }).join("; ")];
    }).filter(Boolean);
    return rows.length ? [S.csvHead].concat(rows) : [];
  }

  /** Lower case, accents off: « Québec » is found by « quebec ». */
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }
  /**
   * The search: [{label, group, ...}] matching every word of [q], best first (the label starting with it, then a word of
   * it, then anywhere; a section before a view, an action, a period, an item), at most [max]. An empty query: the first ones.
   */
  var GROUPS = ["section", "view", "action", "period", "item"];
  function match(entries, q, max) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    return entries.map(function (e, i) {
      var l = norm(e.label), score = 0;
      for (var k = 0; k < words.length; k++) {
        var at = l.indexOf(words[k]);
        if (at < 0) return null;
        score += at === 0 ? 0 : /[\s·›:(\-'’]/.test(l.charAt(at - 1)) ? 1 : 2;
      }
      return { e: e, score: score, g: GROUPS.indexOf(e.group), i: i };
    }).filter(Boolean).sort(function (a, b) { return a.score - b.score || a.g - b.g || a.i - b.i; })
      .slice(0, max || 12).map(function (x) { return x.e; });
  }

  // The console's 7 languages (docs/translations-glossary.md): French « tu », Spanish « tú », German « du », Romanian ș ț
  // and « de » from 20, Japanese without あなた, pt-BR without « num/numa », US English without "spot".
  var STRINGS = {
    en: {
      title: "Today", lead: "What needs you now. The rest waits below.", ran: function (t) { return "Detectors last ran: " + t; },
      notRun: "The detectors run every day at 06:23 UTC; they haven't run yet.", refresh: "Refresh", now: "Now",
      clearT: "Nothing urgent", clearL: "New alerts show up here as soon as the detectors find them.",
      later: function (s) { return s + " more, less urgent"; }, auto: "Done automatically in the last 24 hours",
      autoNone: "Nothing done automatically since yesterday.",
      autoRule: "Automatic only when it's safe and can be undone: closing an alert once a member sees the point working or its refills come back, retiring an alert with no news for 14 days, replacing last week's suggestions and last month's reports; and for the guards, holding doubtful content for the team (its author still sees it), asking a suspicious account for a check, blurring faces and plates when that's switched on. Never automatic: banning, deleting, writing to a city.",
      undo: "Undo", approve: "Approve", ignore: "Ignore", see: "View", noted: "Noted", open: "Open", find: "Find the 5 places", finding: "Finding…",
      toastApprove: "Approved: on the city's list.", toastIgnore: "Ignored for 28 days.", toastNoted: "Noted.", toastUndo: "Undone.",
      refused: "The server refused this change.", unavailable: "The inbox isn't on the server yet (section 135).", forbidden: "This account can't see the inbox.",
      probable: function (n) { return "Probably broken: " + n; }, check: function (n) { return "To check: " + n; },
      sigRefills: function (o, e) { return "refills fell to " + o + " in 14 days (about " + e + " expected)"; },
      sigReports: function (d) { return "last check: not working" + (d ? " (" + d + ")" : ""); }, sigFlag: "reported broken by several members",
      up: function (w) { return "Unusual rise: " + w; }, down: function (w) { return "Unusual drop: " + w; },
      changeFig: function (o, e) { return o + " refills in 7 days, about " + e + " expected"; }, seasonal: "against the same weeks last year",
      nextT: function (w) { return "Where to put the next fountain (week " + w + ")"; },
      nextL: "The simulator's 5 best places in each city, by residents still without water within 5 minutes.",
      spotLine: function (i, p) { return i + ". " + p + " residents newly within 5 minutes"; }, notYet: "Not computed yet",
      reportsT: function (m) { return "Impact reports for " + m + " are ready"; },
      reportsL: "One for each city and partner, ready to open and print. Sending them by email waits for the owner's choice of an email service.",
      heldT: function (s) { return "Held content to decide: " + s; }, heldL: "The shield holds it until the team decides.",
      campT: function (s) { return "Open shield campaigns: " + s; }, campL: "Coordinated activity the shield spotted.",
      since: function (d) { return "since " + d; },
      lists: "Lists for the cities",
      listsL: "The points to repair in each city: public points and checks, and the refill collapse when at least 10 members made the baseline. Download it and send it yourself.",
      listsNone: "No point to repair in a city right now.", csv: function (s) { return "Points to repair (CSV, " + s + ")"; },
      csvHead: ["Name", "Type", "Latitude", "Longitude", "State", "Since", "Last check", "Why"],
      stProbable: "probably broken", stCheck: "to check", stConfirmed: "confirmed by the team",
      reasonRefills: "refills collapsed", reasonReports: "last check: not working", reasonFlag: "reported broken by several members",
      autoResolvedCheck: function (w) { return w + ": a member saw it working, alert closed"; },
      autoResolvedRefills: function (w) { return w + ": refills are back, alert closed"; },
      autoExpired: function (w) { return w + ": no news for 14 days, alert retired"; }, autoReplaced: function (w) { return w + ": replaced by the new one"; },
      search: "Search", palTitle: "Search the console", palPh: "A city, a partner, a section, a report…", palNone: "Nothing matches.",
      palHint: "↑ ↓ to move · Enter to open · Esc to close",
      groups: { section: "Section", view: "View", action: "Action", period: "Period", item: "Today" },
      palReport: "Impact report of this view", palSim: "Fountain simulator", badge: function (s) { return s + " to handle"; },
      simFail: "The simulator couldn't run for this city (no population or no map)."
    },
    fr: {
      title: "Aujourd'hui", lead: "Ce qui a besoin de toi maintenant. Le reste attend plus bas.", ran: function (t) { return "Dernier passage des détecteurs : " + t; },
      notRun: "Les détecteurs passent chaque jour à 6 h 23 UTC ; ils ne sont pas encore passés.", refresh: "Actualiser", now: "Maintenant",
      clearT: "Rien d'urgent", clearL: "Les nouvelles alertes s'affichent ici dès que les détecteurs les trouvent.",
      later: function (s) { return s + " de plus, moins urgents"; }, auto: "Fait automatiquement dans les dernières 24 heures",
      autoNone: "Rien de fait automatiquement depuis hier.",
      autoRule: "Automatique seulement quand c'est sûr et qu'on peut l'annuler : fermer une alerte dès qu'un membre voit le point marcher ou que ses remplissages reviennent, retirer une alerte sans nouvelles depuis 14 jours, remplacer les suggestions de la semaine passée et les rapports du mois passé ; et pour les gardes, mettre en attente un contenu douteux (son auteur le voit toujours), demander une vérification à un compte suspect, flouter visages et plaques quand c'est activé. Jamais automatique : bannir, supprimer, écrire à une ville.",
      undo: "Annuler", approve: "Approuver", ignore: "Ignorer", see: "Voir", noted: "Noté", open: "Ouvrir", find: "Trouver les 5 endroits", finding: "Recherche…",
      toastApprove: "Approuvé : sur la liste de la ville.", toastIgnore: "Ignoré pour 28 jours.", toastNoted: "Noté.", toastUndo: "Annulé.",
      refused: "Le serveur a refusé cette modification.", unavailable: "La boîte de réception n'est pas encore sur le serveur (section 135).",
      forbidden: "Ce compte ne peut pas voir la boîte de réception.",
      probable: function (n) { return "Probablement en panne : " + n; }, check: function (n) { return "À vérifier : " + n; },
      sigRefills: function (o, e) { return "remplissages tombés à " + o + " en 14 jours (environ " + e + " attendus)"; },
      sigReports: function (d) { return "dernier constat : ne marche pas" + (d ? " (" + d + ")" : ""); }, sigFlag: "signalée en panne par plusieurs membres",
      up: function (w) { return "Hausse inhabituelle : " + w; }, down: function (w) { return "Baisse inhabituelle : " + w; },
      changeFig: function (o, e) { return o + " remplissages en 7 jours, environ " + e + " attendus"; }, seasonal: "comparé aux mêmes semaines l'an dernier",
      nextT: function (w) { return "Où mettre la prochaine fontaine (semaine " + w + ")"; },
      nextL: "Les 5 meilleurs endroits du simulateur dans chaque ville, selon les résidents encore sans eau à moins de 5 minutes.",
      spotLine: function (i, p) { return i + ". " + p + " résidents de plus à moins de 5 minutes"; }, notYet: "Pas encore calculé",
      reportsT: function (m) { return "Les rapports d'impact de " + m + " sont prêts"; },
      reportsL: "Un par ville et par partenaire, prêt à ouvrir et à imprimer. L'envoi par courriel attend que le propriétaire choisisse un service de courriel.",
      heldT: function (s) { return "Contenus retenus à décider : " + s; }, heldL: "Le Bouclier les retient jusqu'à la décision de l'équipe.",
      campT: function (s) { return "Campagnes ouvertes du Bouclier : " + s; }, campL: "Une activité coordonnée repérée par le Bouclier.",
      since: function (d) { return "depuis le " + d; },
      lists: "Listes pour les villes",
      listsL: "Les points à réparer dans chaque ville : points et constats publics, et l'effondrement des remplissages quand au moins 10 membres font la base. Télécharge-la et envoie-la toi-même.",
      listsNone: "Aucun point à réparer dans une ville pour l'instant.", csv: function (s) { return "Points à réparer (CSV, " + s + ")"; },
      csvHead: ["Nom", "Type", "Latitude", "Longitude", "État", "Depuis", "Dernier constat", "Pourquoi"],
      stProbable: "probablement en panne", stCheck: "à vérifier", stConfirmed: "confirmée par l'équipe",
      reasonRefills: "remplissages effondrés", reasonReports: "dernier constat : ne marche pas", reasonFlag: "signalée en panne par plusieurs membres",
      autoResolvedCheck: function (w) { return w + " : un membre l'a vu marcher, alerte fermée"; },
      autoResolvedRefills: function (w) { return w + " : les remplissages sont revenus, alerte fermée"; },
      autoExpired: function (w) { return w + " : sans nouvelles depuis 14 jours, alerte retirée"; },
      autoReplaced: function (w) { return w + " : remplacé par le nouveau"; },
      search: "Rechercher", palTitle: "Chercher dans la console", palPh: "Une ville, un partenaire, une rubrique, un rapport…", palNone: "Rien ne correspond.",
      palHint: "↑ ↓ pour bouger · Entrée pour ouvrir · Échap pour fermer",
      groups: { section: "Rubrique", view: "Vue", action: "Action", period: "Période", item: "Aujourd'hui" },
      palReport: "Rapport d'impact de cette vue", palSim: "Simulateur de fontaines", badge: function (s) { return s + " à traiter"; },
      simFail: "Le simulateur n'a pas pu tourner pour cette ville (pas de population ou pas de carte)."
    },
    es: {
      title: "Hoy", lead: "Lo que te necesita ahora. El resto espera más abajo.", ran: function (t) { return "Última pasada de los detectores: " + t; },
      notRun: "Los detectores se ejecutan cada día a las 06:23 UTC; aún no se han ejecutado.", refresh: "Actualizar", now: "Ahora",
      clearT: "Nada urgente", clearL: "Las nuevas alertas aparecen aquí en cuanto los detectores las encuentran.",
      later: function (s) { return s + " más, menos urgentes"; }, auto: "Hecho automáticamente en las últimas 24 horas",
      autoNone: "Nada hecho automáticamente desde ayer.",
      autoRule: "Automático solo cuando es seguro y se puede deshacer: cerrar una alerta cuando un miembro ve el punto funcionar o vuelven sus recargas, retirar una alerta sin novedades en 14 días, reemplazar las sugerencias de la semana pasada y los informes del mes pasado; y para las guardias, retener un contenido dudoso para el equipo (su autor lo sigue viendo), pedir una verificación a una cuenta sospechosa, difuminar caras y matrículas cuando está activado. Nunca automático: bloquear, borrar, escribir a una ciudad.",
      undo: "Deshacer", approve: "Aprobar", ignore: "Ignorar", see: "Ver", noted: "Anotado", open: "Abrir", find: "Buscar los 5 lugares", finding: "Buscando…",
      toastApprove: "Aprobado: en la lista de la ciudad.", toastIgnore: "Ignorado durante 28 días.", toastNoted: "Anotado.", toastUndo: "Deshecho.",
      refused: "El servidor rechazó este cambio.", unavailable: "La bandeja aún no está en el servidor (sección 135).", forbidden: "Esta cuenta no puede ver la bandeja.",
      probable: function (n) { return "Probablemente averiada: " + n; }, check: function (n) { return "Por revisar: " + n; },
      sigRefills: function (o, e) { return "las recargas bajaron a " + o + " en 14 días (unas " + e + " esperadas)"; },
      sigReports: function (d) { return "última revisión: no funciona" + (d ? " (" + d + ")" : ""); }, sigFlag: "señalada como averiada por varios miembros",
      up: function (w) { return "Subida inusual: " + w; }, down: function (w) { return "Bajada inusual: " + w; },
      changeFig: function (o, e) { return o + " recargas en 7 días, unas " + e + " esperadas"; }, seasonal: "frente a las mismas semanas del año pasado",
      nextT: function (w) { return "Dónde poner la próxima fuente (semana " + w + ")"; },
      nextL: "Los 5 mejores lugares del simulador en cada ciudad, según los residentes aún sin agua a menos de 5 minutos.",
      spotLine: function (i, p) { return i + ". " + p + " residentes más a menos de 5 minutos"; }, notYet: "Aún sin calcular",
      reportsT: function (m) { return "Los informes de impacto de " + m + " están listos"; },
      reportsL: "Uno por ciudad y por socio, listo para abrir e imprimir. El envío por correo espera a que el propietario elija un servicio de correo.",
      heldT: function (s) { return "Contenidos retenidos por decidir: " + s; }, heldL: "El escudo los retiene hasta que el equipo decida.",
      campT: function (s) { return "Campañas abiertas del escudo: " + s; }, campL: "Una actividad coordinada que el escudo detectó.",
      since: function (d) { return "desde el " + d; },
      lists: "Listas para las ciudades",
      listsL: "Los puntos por reparar en cada ciudad: puntos y revisiones públicos, y el desplome de recargas cuando al menos 10 miembros forman la base. Descárgala y envíala tú.",
      listsNone: "Ningún punto por reparar en una ciudad por ahora.", csv: function (s) { return "Puntos por reparar (CSV, " + s + ")"; },
      csvHead: ["Nombre", "Tipo", "Latitud", "Longitud", "Estado", "Desde", "Última revisión", "Por qué"],
      stProbable: "probablemente averiada", stCheck: "por revisar", stConfirmed: "confirmada por el equipo",
      reasonRefills: "recargas desplomadas", reasonReports: "última revisión: no funciona", reasonFlag: "señalada como averiada por varios miembros",
      autoResolvedCheck: function (w) { return w + ": un miembro lo vio funcionar, alerta cerrada"; },
      autoResolvedRefills: function (w) { return w + ": las recargas volvieron, alerta cerrada"; },
      autoExpired: function (w) { return w + ": sin novedades en 14 días, alerta retirada"; }, autoReplaced: function (w) { return w + ": reemplazado por el nuevo"; },
      search: "Buscar", palTitle: "Buscar en la consola", palPh: "Una ciudad, un socio, una sección, un informe…", palNone: "Nada coincide.",
      palHint: "↑ ↓ para moverte · Intro para abrir · Esc para cerrar",
      groups: { section: "Sección", view: "Vista", action: "Acción", period: "Periodo", item: "Hoy" },
      palReport: "Informe de impacto de esta vista", palSim: "Simulador de fuentes", badge: function (s) { return s + " por atender"; },
      simFail: "El simulador no pudo ejecutarse para esta ciudad (sin población o sin mapa)."
    },
    de: {
      title: "Heute", lead: "Was dich jetzt braucht. Der Rest wartet weiter unten.", ran: function (t) { return "Detektoren zuletzt gelaufen: " + t; },
      notRun: "Die Detektoren laufen jeden Tag um 06:23 UTC; sie sind noch nicht gelaufen.", refresh: "Aktualisieren", now: "Jetzt",
      clearT: "Nichts Dringendes", clearL: "Neue Hinweise erscheinen hier, sobald die Detektoren sie finden.",
      later: function (s) { return s + " weitere, weniger dringend"; }, auto: "In den letzten 24 Stunden automatisch erledigt",
      autoNone: "Seit gestern nichts automatisch erledigt.",
      autoRule: "Automatisch nur, wenn es sicher ist und sich rückgängig machen lässt: einen Hinweis schließen, sobald ein Mitglied den Punkt funktionieren sieht oder seine Nachfüllungen zurückkommen, einen Hinweis ohne Neuigkeiten seit 14 Tagen zurückziehen, die Vorschläge der letzten Woche und die Berichte des letzten Monats ersetzen; und für die Wächter: zweifelhafte Inhalte für das Team zurückhalten (wer sie verfasst hat, sieht sie weiter), ein verdächtiges Konto um eine Prüfung bitten, Gesichter und Kennzeichen verpixeln, wenn das eingeschaltet ist. Nie automatisch: sperren, löschen, einer Stadt schreiben.",
      undo: "Rückgängig", approve: "Bestätigen", ignore: "Ignorieren", see: "Ansehen", noted: "Notiert", open: "Öffnen", find: "Die 5 Orte finden", finding: "Suche…",
      toastApprove: "Bestätigt: auf der Liste der Stadt.", toastIgnore: "28 Tage lang ignoriert.", toastNoted: "Notiert.", toastUndo: "Rückgängig gemacht.",
      refused: "Der Server hat diese Änderung abgelehnt.", unavailable: "Der Posteingang ist noch nicht auf dem Server (Abschnitt 135).",
      forbidden: "Dieses Konto kann den Posteingang nicht sehen.",
      probable: function (n) { return "Wahrscheinlich defekt: " + n; }, check: function (n) { return "Zu prüfen: " + n; },
      sigRefills: function (o, e) { return "Nachfüllungen in 14 Tagen auf " + o + " gefallen (etwa " + e + " erwartet)"; },
      sigReports: function (d) { return "letzte Prüfung: funktioniert nicht" + (d ? " (" + d + ")" : ""); }, sigFlag: "von mehreren Mitgliedern als defekt gemeldet",
      up: function (w) { return "Ungewöhnlicher Anstieg: " + w; }, down: function (w) { return "Ungewöhnlicher Rückgang: " + w; },
      changeFig: function (o, e) { return o + " Nachfüllungen in 7 Tagen, etwa " + e + " erwartet"; }, seasonal: "verglichen mit denselben Wochen im Vorjahr",
      nextT: function (w) { return "Wohin mit dem nächsten Brunnen (Woche " + w + ")"; },
      nextL: "Die 5 besten Orte des Simulators in jeder Stadt, nach Bewohnern, die noch kein Wasser in 5 Minuten Nähe haben.",
      spotLine: function (i, p) { return i + ". " + p + " Bewohner neu in 5 Minuten Nähe"; }, notYet: "Noch nicht berechnet",
      reportsT: function (m) { return "Die Wirkungsberichte für " + m + " sind fertig"; },
      reportsL: "Einer pro Stadt und Partner, bereit zum Öffnen und Drucken. Der Versand per E-Mail wartet, bis der Inhaber einen E-Mail-Dienst wählt.",
      heldT: function (s) { return "Zurückgehaltene Inhalte zu entscheiden: " + s; }, heldL: "Der Schild hält sie zurück, bis das Team entscheidet.",
      campT: function (s) { return "Offene Kampagnen des Schilds: " + s; }, campL: "Eine koordinierte Aktivität, die der Schild erkannt hat.",
      since: function (d) { return "seit " + d; },
      lists: "Listen für die Städte",
      listsL: "Die zu reparierenden Punkte jeder Stadt: öffentliche Punkte und Prüfungen, dazu der Einbruch der Nachfüllungen, wenn mindestens 10 Mitglieder die Basis bilden. Lade sie herunter und schick sie selbst.",
      listsNone: "Gerade kein Punkt in einer Stadt zu reparieren.", csv: function (s) { return "Zu reparierende Punkte (CSV, " + s + ")"; },
      csvHead: ["Name", "Typ", "Breitengrad", "Längengrad", "Zustand", "Seit", "Letzte Prüfung", "Warum"],
      stProbable: "wahrscheinlich defekt", stCheck: "zu prüfen", stConfirmed: "vom Team bestätigt",
      reasonRefills: "Nachfüllungen eingebrochen", reasonReports: "letzte Prüfung: funktioniert nicht", reasonFlag: "von mehreren Mitgliedern als defekt gemeldet",
      autoResolvedCheck: function (w) { return w + ": ein Mitglied hat ihn funktionieren sehen, Hinweis geschlossen"; },
      autoResolvedRefills: function (w) { return w + ": die Nachfüllungen sind zurück, Hinweis geschlossen"; },
      autoExpired: function (w) { return w + ": seit 14 Tagen keine Neuigkeiten, Hinweis zurückgezogen"; },
      autoReplaced: function (w) { return w + ": durch den neuen ersetzt"; },
      search: "Suchen", palTitle: "In der Konsole suchen", palPh: "Eine Stadt, ein Partner, ein Bereich, ein Bericht…", palNone: "Nichts gefunden.",
      palHint: "↑ ↓ zum Bewegen · Eingabe zum Öffnen · Esc zum Schließen",
      groups: { section: "Bereich", view: "Ansicht", action: "Aktion", period: "Zeitraum", item: "Heute" },
      palReport: "Wirkungsbericht dieser Ansicht", palSim: "Brunnen-Simulator", badge: function (s) { return s + " zu erledigen"; },
      simFail: "Der Simulator konnte für diese Stadt nicht laufen (keine Bevölkerung oder keine Karte)."
    },
    pt: {
      title: "Hoje", lead: "O que precisa de você agora. O resto espera mais abaixo.", ran: function (t) { return "Última execução dos detectores: " + t; },
      notRun: "Os detectores rodam todo dia às 06:23 UTC; ainda não rodaram.", refresh: "Atualizar", now: "Agora",
      clearT: "Nada urgente", clearL: "Novos alertas aparecem aqui assim que os detectores os encontram.",
      later: function (s) { return s + " a mais, menos urgentes"; }, auto: "Feito automaticamente nas últimas 24 horas",
      autoNone: "Nada feito automaticamente desde ontem.",
      autoRule: "Automático só quando é seguro e pode ser desfeito: fechar um alerta quando um membro vê o ponto funcionando ou as recargas voltam, retirar um alerta sem novidades há 14 dias, substituir as sugestões da semana passada e os relatórios do mês passado; e para as guardas, reter um conteúdo duvidoso para a equipe (o autor continua vendo), pedir uma verificação a uma conta suspeita, desfocar rostos e placas quando isso está ligado. Nunca automático: banir, apagar, escrever para uma cidade.",
      undo: "Desfazer", approve: "Aprovar", ignore: "Ignorar", see: "Ver", noted: "Anotado", open: "Abrir", find: "Encontrar os 5 lugares", finding: "Procurando…",
      toastApprove: "Aprovado: na lista da cidade.", toastIgnore: "Ignorado por 28 dias.", toastNoted: "Anotado.", toastUndo: "Desfeito.",
      refused: "O servidor recusou esta alteração.", unavailable: "A caixa de entrada ainda não está no servidor (seção 135).",
      forbidden: "Esta conta não pode ver a caixa de entrada.",
      probable: function (n) { return "Provavelmente quebrado: " + n; }, check: function (n) { return "A verificar: " + n; },
      sigRefills: function (o, e) { return "recargas caíram para " + o + " em 14 dias (cerca de " + e + " esperadas)"; },
      sigReports: function (d) { return "última verificação: não funciona" + (d ? " (" + d + ")" : ""); }, sigFlag: "relatado como quebrado por vários membros",
      up: function (w) { return "Alta incomum: " + w; }, down: function (w) { return "Queda incomum: " + w; },
      changeFig: function (o, e) { return o + " recargas em 7 dias, cerca de " + e + " esperadas"; }, seasonal: "comparado com as mesmas semanas do ano passado",
      nextT: function (w) { return "Onde colocar o próximo bebedouro (semana " + w + ")"; },
      nextL: "Os 5 melhores lugares do simulador em cada cidade, pelos moradores ainda sem água a menos de 5 minutos.",
      spotLine: function (i, p) { return i + ". " + p + " moradores a mais a menos de 5 minutos"; }, notYet: "Ainda não calculado",
      reportsT: function (m) { return "Os relatórios de impacto de " + m + " estão prontos"; },
      reportsL: "Um por cidade e por parceiro, pronto para abrir e imprimir. O envio por e-mail espera o proprietário escolher um serviço de e-mail.",
      heldT: function (s) { return "Conteúdos retidos a decidir: " + s; }, heldL: "O escudo os retém até a equipe decidir.",
      campT: function (s) { return "Campanhas abertas do escudo: " + s; }, campL: "Uma atividade coordenada que o escudo detectou.",
      since: function (d) { return "desde " + d; },
      lists: "Listas para as cidades",
      listsL: "Os pontos a consertar em cada cidade: pontos e verificações públicos, e a queda das recargas quando pelo menos 10 membros formam a base. Baixe e envie você mesmo.",
      listsNone: "Nenhum ponto a consertar em uma cidade por enquanto.", csv: function (s) { return "Pontos a consertar (CSV, " + s + ")"; },
      csvHead: ["Nome", "Tipo", "Latitude", "Longitude", "Estado", "Desde", "Última verificação", "Por quê"],
      stProbable: "provavelmente quebrado", stCheck: "a verificar", stConfirmed: "confirmado pela equipe",
      reasonRefills: "recargas despencaram", reasonReports: "última verificação: não funciona", reasonFlag: "relatado como quebrado por vários membros",
      autoResolvedCheck: function (w) { return w + ": um membro o viu funcionando, alerta fechado"; },
      autoResolvedRefills: function (w) { return w + ": as recargas voltaram, alerta fechado"; },
      autoExpired: function (w) { return w + ": sem novidades há 14 dias, alerta retirado"; }, autoReplaced: function (w) { return w + ": substituído pelo novo"; },
      search: "Buscar", palTitle: "Buscar no console", palPh: "Uma cidade, um parceiro, uma seção, um relatório…", palNone: "Nada encontrado.",
      palHint: "↑ ↓ para mover · Enter para abrir · Esc para fechar",
      groups: { section: "Seção", view: "Visão", action: "Ação", period: "Período", item: "Hoje" },
      palReport: "Relatório de impacto desta visão", palSim: "Simulador de bebedouros", badge: function (s) { return s + " a tratar"; },
      simFail: "O simulador não pôde rodar para esta cidade (sem população ou sem mapa)."
    },
    ja: {
      title: "今日", lead: "今対応が必要なものです。その他は下にあります。", ran: function (t) { return "検知の最終実行：" + t; },
      notRun: "検知は毎日 06:23 UTC に実行されます。まだ実行されていません。", refresh: "更新", now: "今すぐ",
      clearT: "急ぎのものはありません", clearL: "検知で見つかった新しいアラートはここに表示されます。",
      later: function (s) { return "ほか" + s + "件（急ぎではありません）"; }, auto: "過去24時間に自動で行ったこと",
      autoNone: "昨日から自動で行ったことはありません。",
      autoRule: "自動で行うのは安全で取り消せることだけです：メンバーが稼働を確認したか給水回数が戻ったらアラートを閉じる、14日間動きのないアラートを取り下げる、先週の提案と先月のレポートを新しいものに置き換える。ガードは、疑わしいコンテンツをチームの判断まで保留にし（投稿者には見えたまま）、不審なアカウントに確認を依頼し、有効な場合は顔とナンバープレートをぼかします。自動で行わないこと：利用停止、削除、自治体への連絡。",
      undo: "取り消す", approve: "承認", ignore: "無視", see: "見る", noted: "確認済み", open: "開く", find: "5か所を探す", finding: "検索中…",
      toastApprove: "承認しました：自治体のリストに掲載。", toastIgnore: "28日間無視します。", toastNoted: "確認済みにしました。", toastUndo: "取り消しました。",
      refused: "サーバーがこの変更を拒否しました。", unavailable: "受信箱はまだサーバーにありません（セクション 135）。", forbidden: "このアカウントは受信箱を見られません。",
      probable: function (n) { return "故障の可能性大：" + n; }, check: function (n) { return "要確認：" + n; },
      sigRefills: function (o, e) { return "14日間の給水回数が" + o + "回に減少（予想は約" + e + "回）"; },
      sigReports: function (d) { return "最新の確認：使えない" + (d ? "（" + d + "）" : ""); }, sigFlag: "複数のメンバーが故障を報告",
      up: function (w) { return "異常な増加：" + w; }, down: function (w) { return "異常な減少：" + w; },
      changeFig: function (o, e) { return "7日間で" + o + "回の給水（予想は約" + e + "回）"; }, seasonal: "昨年の同じ週と比較",
      nextT: function (w) { return "次の給水所はどこに設置する？（第" + w + "週）"; },
      nextL: "自治体ごとに、徒歩5分以内に水のない住民が多い順で、シミュレーターが選んだ上位5か所です。",
      spotLine: function (i, p) { return i + ". 新たに徒歩5分圏内になる住民" + p + "人"; }, notYet: "まだ計算していません",
      reportsT: function (m) { return m + " のインパクトレポートの準備ができました"; },
      reportsL: "自治体とパートナーごとに1通、開いて印刷できます。メールでの送信は、オーナーがメールサービスを選ぶまで止まっています。",
      heldT: function (s) { return "判断待ちの保留コンテンツ：" + s; }, heldL: "チームが判断するまでシールドが保留しています。",
      campT: function (s) { return "シールドの未解決キャンペーン：" + s; }, campL: "シールドが検知した組織的な動きです。",
      since: function (d) { return d + " から"; },
      lists: "自治体向けリスト",
      listsL: "自治体ごとの修理が必要な地点：公開の地点と確認に加え、基準となるメンバーが10人以上の場合は給水回数の急減も含みます。ダウンロードして送ってください。",
      listsNone: "今のところ修理が必要な地点はありません。", csv: function (s) { return "修理が必要な地点（CSV、" + s + "件）"; },
      csvHead: ["名前", "種類", "緯度", "経度", "状態", "開始日", "最新の確認", "理由"],
      stProbable: "故障の可能性大", stCheck: "要確認", stConfirmed: "チームが確認済み",
      reasonRefills: "給水回数が急減", reasonReports: "最新の確認：使えない", reasonFlag: "複数のメンバーが故障を報告",
      autoResolvedCheck: function (w) { return w + "：メンバーが稼働を確認したため、アラートを閉じました"; },
      autoResolvedRefills: function (w) { return w + "：給水回数が戻ったため、アラートを閉じました"; },
      autoExpired: function (w) { return w + "：14日間動きがないため、アラートを取り下げました"; },
      autoReplaced: function (w) { return w + "：新しいものに置き換えました"; },
      search: "検索", palTitle: "コンソール内を検索", palPh: "自治体、パートナー、セクション、レポート…", palNone: "見つかりません。",
      palHint: "↑ ↓ で移動 · Enter で開く · Esc で閉じる",
      groups: { section: "セクション", view: "表示", action: "操作", period: "期間", item: "今日" },
      palReport: "この表示のインパクトレポート", palSim: "給水所シミュレーター", badge: function (s) { return "対応" + s + "件"; },
      simFail: "この自治体ではシミュレーターを実行できませんでした（人口データまたは地図がありません）。"
    },
    ro: {
      title: "Azi", lead: "Ce are nevoie de tine acum. Restul așteaptă mai jos.", ran: function (t) { return "Ultima rulare a detectoarelor: " + t; },
      notRun: "Detectoarele rulează în fiecare zi la 06:23 UTC; încă nu au rulat.", refresh: "Reîmprospătează", now: "Acum",
      clearT: "Nimic urgent", clearL: "Alertele noi apar aici imediat ce detectoarele le găsesc.",
      later: function (s) { return s + " în plus, mai puțin urgente"; }, auto: "Făcute automat în ultimele 24 de ore",
      autoNone: "Nimic făcut automat de ieri.",
      autoRule: "Automat doar când e sigur și se poate anula: închiderea unei alerte când un membru vede punctul funcționând sau reumplerile revin, retragerea unei alerte fără noutăți de 14 zile, înlocuirea sugestiilor de săptămâna trecută și a rapoartelor de luna trecută; iar pentru gărzi, reținerea unui conținut îndoielnic pentru echipă (autorul îl vede în continuare), cererea unei verificări de la un cont suspect, estomparea fețelor și a numerelor de înmatriculare când e activată. Niciodată automat: blocarea, ștergerea, scrisul către un oraș.",
      undo: "Anulează", approve: "Aprobă", ignore: "Ignoră", see: "Vezi", noted: "Notat", open: "Deschide", find: "Găsește cele 5 locuri", finding: "Se caută…",
      toastApprove: "Aprobat: pe lista orașului.", toastIgnore: "Ignorat timp de 28 de zile.", toastNoted: "Notat.", toastUndo: "Anulat.",
      refused: "Serverul a refuzat această modificare.", unavailable: "Inboxul nu e încă pe server (secțiunea 135).", forbidden: "Acest cont nu poate vedea inboxul.",
      probable: function (n) { return "Probabil stricată: " + n; }, check: function (n) { return "De verificat: " + n; },
      sigRefills: function (o, e) { return "reumplerile au scăzut la " + o + " în 14 zile (cam " + e + " așteptate)"; },
      sigReports: function (d) { return "ultima verificare: nu funcționează" + (d ? " (" + d + ")" : ""); }, sigFlag: "raportată stricată de mai mulți membri",
      up: function (w) { return "Creștere neobișnuită: " + w; }, down: function (w) { return "Scădere neobișnuită: " + w; },
      changeFig: function (o, e, n) { return o + roDe(n) + " reumpleri în 7 zile, cam " + e + " așteptate"; },
      seasonal: "față de aceleași săptămâni de anul trecut",
      nextT: function (w) { return "Unde punem următoarea cișmea (săptămâna " + w + ")"; },
      nextL: "Cele mai bune 5 locuri ale simulatorului în fiecare oraș, după locuitorii încă fără apă la mai puțin de 5 minute.",
      spotLine: function (i, p, n) { return i + ". " + p + roDe(n) + " locuitori noi la mai puțin de 5 minute"; }, notYet: "Încă necalculat",
      reportsT: function (m) { return "Rapoartele de impact pentru " + m + " sunt gata"; },
      reportsL: "Câte unul pentru fiecare oraș și partener, gata de deschis și tipărit. Trimiterea pe e-mail așteaptă ca proprietarul să aleagă un serviciu de e-mail.",
      heldT: function (s) { return "Conținuturi reținute de decis: " + s; }, heldL: "Scutul le reține până decide echipa.",
      campT: function (s) { return "Campanii deschise ale scutului: " + s; }, campL: "O activitate coordonată observată de scut.",
      since: function (d) { return "din " + d; },
      lists: "Liste pentru orașe",
      listsL: "Punctele de reparat din fiecare oraș: puncte și verificări publice, plus prăbușirea reumplerilor când cel puțin 10 membri formează baza. Descarc-o și trimite-o tu.",
      listsNone: "Niciun punct de reparat într-un oraș deocamdată.", csv: function (s) { return "Puncte de reparat (CSV, " + s + ")"; },
      csvHead: ["Nume", "Tip", "Latitudine", "Longitudine", "Stare", "Din", "Ultima verificare", "De ce"],
      stProbable: "probabil stricată", stCheck: "de verificat", stConfirmed: "confirmată de echipă",
      reasonRefills: "reumpleri prăbușite", reasonReports: "ultima verificare: nu funcționează", reasonFlag: "raportată stricată de mai mulți membri",
      autoResolvedCheck: function (w) { return w + ": un membru l-a văzut funcționând, alertă închisă"; },
      autoResolvedRefills: function (w) { return w + ": reumplerile au revenit, alertă închisă"; },
      autoExpired: function (w) { return w + ": fără noutăți de 14 zile, alertă retrasă"; }, autoReplaced: function (w) { return w + ": înlocuit cu cel nou"; },
      search: "Caută", palTitle: "Caută în consolă", palPh: "Un oraș, un partener, o secțiune, un raport…", palNone: "Nimic găsit.",
      palHint: "↑ ↓ pentru mutare · Enter pentru deschidere · Esc pentru închidere",
      groups: { section: "Secțiune", view: "Vizualizare", action: "Acțiune", period: "Perioadă", item: "Azi" },
      palReport: "Raportul de impact al acestei vizualizări", palSim: "Simulatorul de cișmele", badge: function (s) { return s + " de rezolvat"; },
      simFail: "Simulatorul nu a putut rula pentru acest oraș (fără populație sau fără hartă)."
    }
  };

  // Each language's guard words (gardes.js) travel with its own: S.g.
  Object.keys(STRINGS).forEach(function (l) { STRINGS[l].g = GD.STRINGS[l]; STRINGS[l].r = RB.STRINGS[l]; });

  if (node) {
    module.exports = { item: item, clean: clean, sort: sort, words: words, autoLine: autoLine, cityRows: cityRows, norm: norm, match: match, STRINGS: STRINGS, NOW: NOW };
    return;
  }

  // ---- The page ----
  var doc = root.document, A = root.WNCAPP, P = root.WNC_PAGE, C = root.WNC;
  if (!A || !P || !C) return;
  var S = STRINGS[A.lang] || STRINGS.en, T = A.T, nf = new Intl.NumberFormat(A.lang);
  var fmtDay = new Intl.DateTimeFormat(A.lang, { day: "numeric", month: "short", timeZone: "UTC" });
  var fmtMonth = new Intl.DateTimeFormat(A.lang, { month: "long", year: "numeric", timeZone: "UTC" });
  var fmtToday = new Intl.DateTimeFormat(A.lang, { weekday: "long", day: "numeric", month: "long" });
  var fmtRan = new Intl.DateTimeFormat(A.lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  var regions = Intl.DisplayNames ? new Intl.DisplayNames([A.lang], { type: "region" }) : { of: function (c) { return c; } };
  var $ = function (i) { return doc.getElementById(i); };
  var box = $("today"), data = null, view = null, inited = false, busy = false, open = {}, toastT = 0, toast = null;
  var cx = {
    nf: function (n) { return nf.format(n); }, day: function (d) { return fmtDay.format(new Date(d + "T00:00:00Z")); },
    month: function (m) { return fmtMonth.format(new Date(m + "-01T00:00:00Z")); },
    name: function (key) { var s = A.scopes().filter(function (x) { return x.key === key; })[0]; return s ? s.name : key; },
    country: function (c) { try { return regions.of(c) || c; } catch (e) { return c; } },
    time: function (ms) { return fmtRan.format(new Date(ms)); }
  };
  var fmtTime = new Intl.DateTimeFormat(A.lang, { hour: "2-digit", minute: "2-digit" });
  // The detectors' last run: its time when it was today here, else its day and time.
  function ranAt(iso) { var d = new Date(iso); return d.toDateString() === new Date().toDateString() ? fmtTime.format(d) : fmtRan.format(d); }

  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function btn(parent, txt, cls) { var b = el("button", cls || "ghost small-btn", txt); b.type = "button"; parent.appendChild(b); return b; }
  function fatal(e) {
    if (e.status === 401) { A.lost(); return true; }
    if (e.code === "WNMFA") { A.showMfa(); return true; }
    return false;
  }

  async function load() {
    try {
      data = clean(await A.rpc("console_today", {}));
      if (!data) throw { status: 502 };
    } catch (e) {
      if (fatal(e)) return;
      clear(box).classList.remove("hidden");
      box.appendChild(el("h2", null, S.title));
      box.appendChild(el("p", "note", e.status === 404 ? S.unavailable : e.code === "42501" || e.status === 403 ? S.forbidden : e.code === "offline" ? T.offline : S.refused));
      return;
    }
    view = sort(data);
    render();
  }

  // ---- Drawing ----
  function render() {
    var focused = doc.activeElement && box.contains(doc.activeElement) ? doc.activeElement.getAttribute("data-key") : null;
    var folded = box.querySelector(".td-later"), laterOpen = !!(folded && folded.open); // a line's details opened below stay in sight
    clear(box).classList.remove("hidden");
    box.classList.add("today");
    var head = el("div", "card-head"), hl = el("div");
    hl.appendChild(el("h2", null, S.title));
    var sub = el("p", "muted small", fmtToday.format(new Date()) + " · " + (data.ran ? S.ran(ranAt(data.ran)) : S.notRun));
    hl.appendChild(sub);
    head.appendChild(hl);
    var rf = btn(head, "", "ghost small-btn td-refresh");
    rf.setAttribute("aria-label", S.refresh); rf.title = S.refresh;
    rf.appendChild(el("span", "td-refresh-i")).setAttribute("aria-hidden", "true");
    rf.addEventListener("click", function () { if (!busy) load(); });
    box.appendChild(head);
    box.appendChild(el("p", "muted small td-lead", S.lead));
    // The day in one sentence (gardes.js: a template, no model).
    var sum = el("p", "td-sum");
    sum.appendChild(el("span", "sr", S.g.sumTitle + " : ".slice(S.g.colon ? 0 : 1)));
    sum.appendChild(doc.createTextNode([GD.summary(S.g, data.items, data.held, view.important, cx)].concat(RB.sumParts(S.r, data.items, cx)).join(S.g.sep)));
    box.appendChild(sum);

    var h = el("h3", "td-h", S.now);
    if (view.now.length) h.appendChild(el("span", "td-count", nf.format(view.now.length)));
    box.appendChild(h);
    if (!view.now.length) {
      var em = el("div", "td-empty");
      em.appendChild(el("span", "td-empty-i")).setAttribute("aria-hidden", "true");
      em.appendChild(el("b", null, S.clearT));
      em.appendChild(el("p", "muted small", S.clearL));
      box.appendChild(em);
    } else box.appendChild(list(view.now, false));
    if (view.later.length) {
      var det = el("details", "td-later"), sm = el("summary", null, S.later(nf.format(view.later.length)));
      det.open = laterOpen;
      det.appendChild(sm);
      det.appendChild(list(view.later, true));
      box.appendChild(det);
    }

    box.appendChild(el("h3", "td-h", S.auto));
    if (!data.auto.length) box.appendChild(el("p", "muted small", S.autoNone));
    else {
      var ul = el("ul", "td-auto");
      data.auto.forEach(function (it) {
        var li = el("li");
        li.appendChild(el("span", "td-auto-i")).setAttribute("aria-hidden", "true");
        li.appendChild(el("span", "td-auto-t", autoLine(S, it, cx)));
        if (it.auto === "blurred" || (it.r && !RB.undoable(it))) { ul.appendChild(li); return; } // a blur keeps no face; a repair is how the data was read
        var u = btn(li, S.undo);
        u.setAttribute("data-key", "undo-" + it.id);
        u.addEventListener("click", function () { act(it, "undo", u); });
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }
    box.appendChild(el("p", "note", S.autoRule));
    GD.aiLines(S.g, data.ai, cx).forEach(function (t) { box.appendChild(el("p", "note gd-ai", t)); });
    // The sources (robot.js): each build's counts, the last runs, the discovery robot's week and its sources.
    box.appendChild(RB.cardNode(S.r, data.sources, cx, function (id, b) { act({ id: id, kind: "source_found", r: {} }, "undo", b); }));

    cities();
    var msg = el("p", "msg"); msg.setAttribute("role", "status"); msg.id = "tdMsg";
    box.appendChild(msg);
    badge();
    var back = focused && box.querySelector('[data-key="' + focused + '"]');
    if (back) back.focus({ preventScroll: true });
    // The photos of the lines still open keep their blob; the others are let go (gardes.js).
    GD.forget(data.items.filter(function (it) { return open[it.id] && it.g && it.g.photo; }).map(function (it) { return it.g.photo.url; }));
  }

  function list(items, compact) {
    var ol = el("ol", "td-list" + (compact ? " compact" : ""));
    items.forEach(function (it, i) {
      var w = words(S, it, cx), li = el("li", "td-item lvl" + it.level + " k-" + (it.queue || it.kind)), tid = "td-t-" + it.id;
      li.style.setProperty("--i", String(i));
      li.setAttribute("data-id", String(it.id));
      li.appendChild(el("span", "td-ic")).setAttribute("aria-hidden", "true");
      var body = el("div", "td-body"), t = el("b", "td-t", w.title);
      t.id = tid;
      body.appendChild(t);
      if (w.why.length) body.appendChild(el("p", "td-why muted small", w.why.join(" · ")));
      var meta = [];
      if (it.since) meta.push(S.since(cx.day(it.since)));
      if (it.spot && it.spot.orgs.length) meta.push(it.spot.orgs.map(function (o) { return cx.name("org:" + o); }).join(", "));
      if (meta.length) body.appendChild(el("p", "td-meta tiny muted", meta.join(" · ")));
      li.appendChild(body);
      var acts = el("div", "td-acts");
      [w.primary].concat(w.more).forEach(function (a, k) {
        var b = btn(acts, (w.labels && w.labels[a]) || S[a] || S.g[a], k === 0 ? "primary td-primary" : "ghost small-btn");
        b.setAttribute("aria-describedby", tid);
        b.setAttribute("data-key", a + "-" + it.id);
        if (a === "see" && (it.g || it.r || it.kind === "next_fountain" || it.kind === "reports")) b.setAttribute("aria-expanded", String(!!open[it.id]));
        b.addEventListener("click", function () { run(it, a, b, li); });
      });
      li.appendChild(acts);
      if (open[it.id]) body.appendChild(it.g ? GD.detail(S.g, it, nf, P.openPoint) : it.r ? RB.detail(S.r, it, cx) : it.kind === "next_fountain" ? nextBlock(it) : reportsBlock(it));
      ol.appendChild(li);
    });
    return ol;
  }

  // The week's « prochaine fontaine »: each city, its five places once found (the simulator on the city's map).
  function nextBlock(it) {
    var d = el("div", "td-sub");
    it.facts.orgs.forEach(function (o) {
      var row = el("div", "td-sub-row"), sp = it.facts.spots[String(o)];
      row.appendChild(el("b", null, cx.name("org:" + o)));
      if (sp && sp.length) {
        var ol = el("ol", "td-spots");
        sp.forEach(function (p, i) { ol.appendChild(el("li", null, S.spotLine(i + 1, nf.format(p.pop), p.pop) + " · " + p.lat.toFixed(4) + ", " + p.lon.toFixed(4))); });
        row.appendChild(ol);
      } else row.appendChild(el("span", "muted small", S.notYet));
      var b = btn(row, sp && sp.length ? S.see : S.find);
      b.setAttribute("data-key", "find-" + it.id + "-" + o);
      b.addEventListener("click", function () { findPlaces(it, o, b); });
      d.appendChild(row);
    });
    return d;
  }
  // The month's reports: each city and partner, opened on its view.
  function reportsBlock(it) {
    var d = el("div", "td-sub");
    it.facts.scopes.forEach(function (k) {
      var row = el("div", "td-sub-row");
      row.appendChild(el("b", null, cx.name(k)));
      var b = btn(row, S.open);
      b.setAttribute("data-key", "open-" + it.id + "-" + k);
      b.addEventListener("click", function () { A.go("apercu"); A.view(k).then(function (ok) { if (ok) $("reportBtn").click(); }); });
      d.appendChild(row);
    });
    return d;
  }

  // The cities' lists: one CSV each, the points to repair inside it.
  function cities() {
    var orgs = A.scopes().filter(function (s) { return /^org:/.test(s.key); });
    if (!orgs.length) return;
    box.appendChild(el("h3", "td-h", S.lists));
    box.appendChild(el("p", "muted small", S.listsL));
    var ul = el("ul", "td-cities"), any = false;
    orgs.forEach(function (s) {
      var org = Number(s.key.slice(4)), rows = cityRows(S, T, data.items, org);
      if (!rows.length) return;
      any = true;
      var li = el("li");
      li.appendChild(el("b", null, s.name));
      var b = btn(li, S.csv(nf.format(rows.length - 1)));
      b.addEventListener("click", function () { download(s.name, rows); });
      ul.appendChild(li);
    });
    box.appendChild(any ? ul : el("p", "muted small", S.listsNone));
  }
  function download(name, rows) {
    var a = doc.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + C.csv(rows)], { type: "text/csv;charset=utf-8" }));
    a.download = "waternow-" + name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + new Date().toISOString().slice(0, 10) + ".csv";
    doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  // The tab's count: the important ones waiting (said to screen readers with the tab's name).
  function badge() {
    var a = doc.querySelector('#cats a[data-cat="aujourdhui"]');
    if (!a) return;
    var b = a.querySelector(".cat-badge"), n = view ? view.important : 0;
    if (!n) { if (b) b.remove(); a.removeAttribute("aria-label"); return; }
    if (!b) { b = el("span", "cat-badge"); b.setAttribute("aria-hidden", "true"); a.appendChild(b); }
    b.textContent = n > 9 ? "9+" : nf.format(n);
    a.setAttribute("aria-label", T.catToday + ", " + S.badge(nf.format(n)));
  }

  // ---- Acting ----
  function run(it, a, b, li) {
    if (a === "see") return see(it, b);
    // An approval the partner is told of at once (an event, a new partner): asked first, and no « Annuler » after.
    if (it.g && GD.confirms(it, a) && !root.confirm(S.g.confirmPublish)) return;
    act(it, a === "noted" ? "approve" : a, b, li, a);
  }
  function see(it, b) {
    if (it.queue) { A.go("securite", "securite"); return; }
    if (it.g || it.r || it.kind === "next_fountain" || it.kind === "reports") {
      open[it.id] = !open[it.id];
      render();
      var nb = box.querySelector('[data-key="see-' + it.id + '"]');
      if (nb) nb.focus({ preventScroll: true });
      return;
    }
    A.go("apercu");
    if (it.org) { A.view("org:" + it.org.id); return; }
    var world = A.scopes().some(function (s) { return s.key === "world"; });
    (world ? A.view("world") : Promise.resolve(true)).then(function (ok) { if (ok && it.spot) P.openPoint(it.spot.id); });
  }
  async function act(it, action, b, li, label) {
    if (busy) return;
    busy = true;
    if (b) b.setAttribute("aria-disabled", "true");
    try {
      var r = await A.rpc("console_inbox_act", { p_id: it.id, p_action: action });
      if (!r || r.result !== "ok") { say(r && r.result === "changed" ? S.g.changed : S.refused, "err"); return; }
      var word = action === "undo" ? S.toastUndo : it.r ? S.r.toast[action] || S.toastIgnore : label === "noted" ? S.toastNoted : action === "approve" ? S.toastApprove
        : action === "ignore" || !it.g ? S.toastIgnore
        : S.g.toast[!GD.undoable(it, action) ? "approved" : action === "keep" && it.kind === "partner" ? "refused" : action] || S.toastIgnore;
      if (li && !P.reduced) { li.classList.add("leaving"); await new Promise(function (ok) { setTimeout(ok, 250); }); }
      await load();
      // The focus goes on: the next item's first action, else the section's heading.
      var next = box.querySelector(".td-list .td-primary");
      if (next) next.focus({ preventScroll: true });
      showToast(word, action === "undo" || (it.g && !GD.undoable(it, action)) ? null : function () { act(it, "undo"); });
    } catch (e) {
      if (!fatal(e)) say(e.code === "42501" || e.status === 403 ? (it.g || it.r ? S.g.noPower : S.forbidden) : e.code === "offline" ? T.offline : S.refused, "err");
    } finally {
      busy = false;
      if (b && b.isConnected) b.removeAttribute("aria-disabled");
    }
  }
  // The week's places for city [org]: its map, the simulator's five suggestions, kept on the item.
  async function findPlaces(it, org, b) {
    if (busy) return;
    busy = true;
    b.setAttribute("aria-disabled", "true"); b.textContent = S.finding;
    try {
      A.go("apercu");
      var sugg = (await A.view("org:" + org)) && P.simSuggest ? await P.simSuggest() : null;
      if (!sugg || !sugg.length) { say(S.simFail, "err"); return; }
      await A.rpc("console_inbox_act", { p_id: it.id, p_action: "save", p_data: { org: org, spots: sugg.slice(0, 5).map(function (p) {
        return { lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5, pop: Math.max(0, Math.round(p.pop || 0)) };
      }) } });
      load(); // in the background: the map shows the five pins now
    } catch (e) {
      if (!fatal(e)) say(S.refused, "err");
    } finally {
      busy = false;
      if (b.isConnected) { b.removeAttribute("aria-disabled"); b.textContent = S.see; }
    }
  }
  function say(t, cls) { var m = $("tdMsg"); if (m) { m.textContent = t; m.className = "msg" + (cls ? " " + cls : ""); } }
  function showToast(t, undo) {
    if (!toast) {
      toast = el("div", "td-toast");
      toast.setAttribute("role", "status");
      doc.body.appendChild(toast);
    }
    clear(toast);
    toast.appendChild(el("span", null, t));
    if (undo) { var u = btn(toast, S.undo, "ghost small-btn"); u.addEventListener("click", function () { hideToast(); undo(); }); }
    toast.classList.remove("out"); toast.classList.add("in");
    clearTimeout(toastT);
    toastT = setTimeout(hideToast, 8000);
  }
  function hideToast() { if (toast) { toast.classList.remove("in"); toast.classList.add("out"); } }

  // Admins (the server asks again); its category opens first for them, so it starts with the console.
  function start() {
    if (inited || !box || !A.admin || !A.admin() || (A.later && A.later(box))) return;
    inited = true;
    load();
  }
  doc.addEventListener("wnc:console", start);
  doc.addEventListener("wnc:open", start);
  doc.addEventListener("wnc:render", start);
  if (!$("app").classList.contains("hidden")) start();

  // ---- The search (Ctrl+K): every account ----
  var pal = $("palette"), sb = $("searchBtn"), pin, plist, pnone, phits = [], pcur = 0, pback = null;
  function entries() {
    var out = [];
    (A.cats ? A.cats() : []).forEach(function (c) {
      out.push({ group: "section", label: c.label, run: function () { A.go(c.key); } });
      // its cards: « Plus »'s by their names even before they load, the others by their titles once shown
      (c.jumps || []).forEach(function (j) { out.push({ group: "section", label: c.label + " › " + j.label, run: function () { A.go(c.key, j.id); } }); });
      if (c.ids.length > 1 && !(c.jumps || []).length) c.ids.forEach(function (i) {
        var h = $(i) && $(i).querySelector("h2");
        if (h && h.textContent) out.push({ group: "section", label: c.label + " › " + h.textContent, run: function () { A.go(c.key, i); } });
      });
    });
    A.scopes().forEach(function (s) { out.push({ group: "view", label: s.label, run: function () { A.go("apercu"); A.view(s.key); } }); });
    if (A.ready()) {
      out.push({ group: "action", label: S.palReport, run: function () { A.go("apercu"); $("reportBtn").click(); } });
      if ($("simBtn") && !$("simBtn").classList.contains("hidden")) {
        out.push({ group: "action", label: S.palSim, run: function () { A.go("apercu"); if ($("simBtn").getAttribute("aria-pressed") !== "true") $("simBtn").click(); } });
      }
    }
    (A.periods || []).forEach(function (p) { out.push({ group: "period", label: T["p" + p], run: function () { A.go("apercu"); A.period(p); } }); });
    if (view) view.now.concat(view.later).forEach(function (it) {
      out.push({ group: "item", label: words(S, it, cx).title, run: function () {
        A.go("aujourdhui");
        if (view.later.indexOf(it) >= 0) { var d = box.querySelector(".td-later"); if (d) d.open = true; }
        var b = box.querySelector('[data-key="' + words(S, it, cx).primary + "-" + it.id + '"]');
        if (b) { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); }
      } });
    });
    return out;
  }
  function paint() {
    clear(plist);
    pcur = Math.min(pcur, Math.max(0, phits.length - 1));
    phits.forEach(function (e, i) {
      var li = el("li", "pal-o");
      li.id = "pal-o-" + i;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === pcur));
      li.appendChild(el("span", "pal-l", e.label));
      li.appendChild(el("span", "pal-g", S.groups[e.group]));
      li.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
      li.addEventListener("click", function () { choose(i); });
      plist.appendChild(li);
    });
    pnone.classList.toggle("hidden", phits.length > 0);
    pin.setAttribute("aria-expanded", String(phits.length > 0));
    if (phits.length) {
      pin.setAttribute("aria-activedescendant", "pal-o-" + pcur);
      var o = $("pal-o-" + pcur);
      if (o && o.scrollIntoView) o.scrollIntoView({ block: "nearest" });
    } else pin.removeAttribute("aria-activedescendant");
  }
  function filter() { phits = match(entries(), pin.value, 12); pcur = 0; paint(); }
  function choose(i) { var e = phits[i]; closePal(false); if (e) e.run(); }
  function openPal() {
    if (!pal || !pal.classList.contains("hidden")) return;
    pback = doc.activeElement;
    clear(pal).classList.remove("hidden");
    pal.setAttribute("aria-labelledby", "palTitle");
    var bx = el("div", "pal-box");
    var t = el("h2", "sr", S.palTitle); t.id = "palTitle"; bx.appendChild(t);
    var f = el("div", "pal-field");
    f.appendChild(el("span", "search-i")).setAttribute("aria-hidden", "true");
    pin = el("input", "pal-in");
    pin.type = "text"; pin.placeholder = S.palPh; pin.spellcheck = false; pin.autocomplete = "off";
    pin.setAttribute("role", "combobox"); pin.setAttribute("aria-controls", "palList"); pin.setAttribute("aria-autocomplete", "list");
    pin.setAttribute("aria-label", S.palTitle);
    f.appendChild(pin);
    bx.appendChild(f);
    plist = el("ul", "pal-list"); plist.id = "palList"; plist.setAttribute("role", "listbox"); plist.setAttribute("aria-label", S.palTitle);
    bx.appendChild(plist);
    pnone = el("p", "pal-none muted small hidden", S.palNone);
    bx.appendChild(pnone);
    bx.appendChild(el("p", "pal-hint tiny muted", S.palHint));
    pal.appendChild(bx);
    pin.addEventListener("input", filter);
    pin.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (phits.length) { pcur = (pcur + (e.key === "ArrowDown" ? 1 : -1) + phits.length) % phits.length; paint(); }
      } else if (e.key === "Enter") { e.preventDefault(); choose(pcur); }
      else if (e.key === "Escape") { e.preventDefault(); closePal(true); }
      else if (e.key === "Tab") e.preventDefault(); // one field: the focus stays in the dialog
    });
    pal.addEventListener("mousedown", function (e) { if (e.target === pal) { e.preventDefault(); closePal(true); } });
    doc.body.classList.add("modal");
    filter();
    pin.focus();
  }
  function closePal(back) {
    if (!pal || pal.classList.contains("hidden")) return;
    pal.classList.add("hidden");
    clear(pal);
    doc.body.classList.remove("modal");
    if (back && pback && pback.isConnected) pback.focus({ preventScroll: true });
  }
  if (pal && sb) {
    $("searchLabel").textContent = S.search;
    sb.setAttribute("aria-label", S.search); // its words are hidden on a phone
    sb.addEventListener("click", openPal);
    doc.addEventListener("wnc:console", function () { sb.classList.remove("hidden"); });
    if (!$("app").classList.contains("hidden")) sb.classList.remove("hidden");
    doc.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K") && !$("app").classList.contains("hidden")) {
        e.preventDefault();
        if (pal.classList.contains("hidden")) openPal(); else closePal(true);
      }
    });
  }
})(this);
