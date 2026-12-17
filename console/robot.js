/*
 * WaterNow Statistics, private console: the sources' lines in « Aujourd'hui » and the small « Sources » card (section 137,
 * docs/work/robot-2026-12-16.md). A source the last build couldn't read (its reason, since when), one read only through its
 * self-repair, a dataset the discovery robot added (« Annuler ») or proposes (« Ajouter » / « Ignorer »); then each build's
 * counts, the last runs and the robot's week. aujourdhui.js draws them; the server decides and logs. Text through
 * textContent only, links only to https pages; pure helpers for the node test.
 */
(function (root) {
  "use strict";
  var node = typeof module === "object" && module.exports;
  var KINDS = ["source_down", "source_fixed", "source_found"];
  var AUTOS = ["added", "repaired"];
  var CLASSES = ["timeout", "http", "tls", "format", "license", "validation", "empty", "other"];
  var SETS = ["lists", "world"], STATUS = ["ok", "unchanged", "kept", "failed", "new"], FOUND = ["water", "toilets", "springs", "wells"];
  var DAY = /^\d{4}-\d{2}-\d{2}$/, ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
  var roDe = function (n) { return n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : ""; };

  function num(v, lo, hi) { return typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? v : null; }
  function str(v, max) { return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max) : ""; }
  function obj(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : null; }
  function day(v) { return typeof v === "string" && DAY.test(v) ? v : null; }
  function when(v) { var t = typeof v === "string" ? Date.parse(v) : NaN; return isNaN(t) ? null : t; }
  function https(v) { return typeof v === "string" && /^https:\/\/[!-~]{4,600}$/.test(v) ? v : null; }

  /** A source line's own part of console_today's row (o.facts), cleaned. */
  function item(o) {
    var f = obj(o && o.facts) || {};
    return {
      set: SETS.indexOf(f.set) >= 0 ? f.set : null, id: ID.test(f.id || "") ? f.id : "", name: str(f.name, 120),
      country: /^[A-Z]{2}$/.test(f.country || "") ? f.country : null, status: STATUS.indexOf(f.status) >= 0 ? f.status : null,
      error: str(f.error, 300), cls: CLASSES.indexOf(f["class"]) >= 0 ? f["class"] : null, down: day(f.down), okDay: day(f.ok_day),
      fix: str(f.fix, 120), robot: f.robot === true, run: f.run === true,
      rows: num(f.rows, 0, 1e12), prev: num(f.prev, 0, 1e12),
      cand: num(f.cand, 1, 1e15), title: str(f.title, 120), portal: /^[a-z0-9-]{2,30}$/.test(f.portal || "") ? f.portal : "",
      url: https(f.url), kind: FOUND.indexOf(f.kind) >= 0 ? f.kind : null, publisher: str(f.publisher, 160), licence: str(f.licence, 120),
      more: f.more === true, ai: num(f.ai, 0, 1), score: num(f.score, -100, 100), format: /^[a-z]{2,15}$/.test(f.format || "") ? f.format : null,
      addable: f.addable === true, auto: f.auto === true,
      reasons: (Array.isArray(f.reasons) ? f.reasons : []).filter(function (r) { return typeof r === "string" && /^[a-z_]{2,30}$/.test(r); }).slice(0, 12)
    };
  }

  /** console_today's « sources » (the card): {sets, runs, robot}; null when it isn't one. */
  function card(o) {
    o = obj(o);
    if (!o) return null;
    var counts = function (c) { c = obj(c) || {}; var out = {}; STATUS.forEach(function (s) { out[s] = num(c[s], 0, 1e6) || 0; }); return out; };
    var sets = (Array.isArray(o.sets) ? o.sets : []).filter(function (s) { return obj(s) && SETS.indexOf(s.set) >= 0; }).map(function (s) {
      return { set: s.set, built: when(s.built), published: s.published !== false, reason: str(s.reason, 200), counts: counts(s.counts),
               down: num(s.down, 0, 1e6) || 0, total: num(s.total, 0, 1e6) || 0 };
    });
    var runs = (Array.isArray(o.runs) ? o.runs : []).filter(function (s) { return obj(s) && SETS.indexOf(s.set) >= 0 && when(s.built); }).slice(0, 6).map(function (s) {
      return { set: s.set, built: when(s.built), published: s.published !== false, failed: num(s.failed, 0, 1e6) || 0, kept: num(s.kept, 0, 1e6) || 0 };
    });
    var r = obj(o.robot);
    var robot = r ? {
      mode: ["on", "observe", "off"].indexOf(r.mode) >= 0 ? r.mode : "on", live: r.live === true,
      week: num(r.week, 0, 1e6) || 0, max: num(r.max, 1, 1e3) || 10, waiting: num(r.waiting, 0, 1e6) || 0,
      searches: num(r.searches, 0, 1e7) || 0, failed: num(r.failed, 0, 1e7) || 0, found: num(r.found, 0, 1e7) || 0, checked: num(r.checked, 0, 1e7) || 0,
      neurons: num(r.neurons, 0, 1e7) || 0, cap: num(r.cap, 0, 1e7),
      sources: (Array.isArray(r.sources) ? r.sources : []).filter(function (s) { return obj(s) && Number.isSafeInteger(s.item) && s.item > 0; }).slice(0, 200).map(function (s) {
        return { item: s.item, name: str(s.name, 80), country: /^[A-Z]{2}$/.test(s.country || "") ? s.country : null,
                 kind: FOUND.indexOf(s.kind) >= 0 ? s.kind : null, status: s.status === "approved" ? "approved" : "added", auto: s.auto === true,
                 day: day(s.day), built: STATUS.indexOf(s.built) >= 0 ? s.built : null, rows: num(s.rows, 0, 1e9) };
      })
    } : null;
    return { sets: sets, runs: runs, robot: robot };
  }

  function country(cx, c) { return c && cx.country ? cx.country(c) : c || ""; }
  function label(it) { var r = it.r; return r.name || r.title || r.id || "#" + it.id; }

  /** What a source line says and offers: {title, why[], primary, more[], labels{}}. */
  function words(R, it, cx) {
    var r = it.r, w = { title: "", why: [], primary: "see", more: ["ignore"], labels: {} };
    if (it.kind === "source_down") {
      if (r.run) {
        w.title = R.runDown(R.set[r.set] || r.set || "");
        if (r.error) w.why.push(r.error);
        w.why.push(R.runKept);
        return w;
      }
      w.title = (r.status === "kept" ? R.kept : R.failed)(label(it));
      if (r.cls) w.why.push(R.cls[r.cls]);
      w.why.push(r.status === "kept" ? R.keptL : R.failedL);
      w.why.push(r.okDay ? R.okDay(cx.day(r.okDay)) : R.neverOk);
      if (r.robot) w.why.push(R.byRobot);
      return w;
    }
    if (it.kind === "source_found") {
      w.title = R.found(r.title || "#" + it.id);
      w.why.push([R.kind[r.kind] || "", r.licence, [r.publisher, country(cx, r.country)].filter(Boolean).join(", ")].filter(Boolean).join(" · "));
      if (r.rows != null) w.why.push(R.rows(cx.nf(r.rows), r.more, r.rows));
      r.reasons.forEach(function (c) { if (R.r[c]) w.why.push(R.r[c]); });
      if (r.addable) { w.primary = "approve"; w.labels.approve = R.add; w.more = ["see", "ignore"]; }
      else w.more = ["ignore"];
      return w;
    }
    w.title = R.fixed(label(it));
    return w;
  }

  /** The day's summary line of an automatic action on a source. */
  function autoLine(R, it, cx) {
    var r = it.r;
    if (it.auto === "added") return R.autoAdded(r.title || "#" + it.id, r.licence || "");
    if (it.auto === "repaired") return R.autoRepaired(label(it), r.fix);
    if (it.auto === "resolved") return r.run ? R.autoRunBack(R.set[r.set] || "") : R.autoBack(label(it));
    return R.autoGone(label(it));
  }
  /** Whether « Annuler » follows an automatic action (a repair is how the data was read: nothing to undo). */
  function undoable(it) { return it.auto !== "repaired"; }

  /** The sources' part of the day in one sentence. */
  function sumParts(R, items, cx) {
    var open = items.filter(function (i) { return i.state === "open"; }), out = [];
    var down = open.filter(function (i) { return i.kind === "source_down"; }).length;
    var found = open.filter(function (i) { return i.kind === "source_found"; }).length;
    if (down) out.push(R.sumDown(cx.nf(down), down));
    if (found) out.push(R.sumFound(cx.nf(found), found));
    return out;
  }

  /** A set's line on the card: its counts, when it was built, and whether it was published. */
  function setLine(R, s, cx) {
    var c = s.counts, up = c.ok + c.unchanged + c["new"];
    var parts = [R.counts(cx.nf(s.total || up + c.kept + c.failed), cx.nf(up), cx.nf(c.kept), cx.nf(c.failed))];
    if (s.built) parts.push(R.builtAt(cx.time(s.built)));
    if (!s.published) parts.push(R.notPub(s.reason || "?"));
    return parts.join(" · ");
  }
  /** The robot's line on the card. */
  function robotLines(R, b, cx) {
    var out = [R.week(cx.nf(b.week), cx.nf(b.max), b.week) + " · " + R.waiting(cx.nf(b.waiting), b.waiting),
               R.searches(cx.nf(b.searches), cx.nf(b.found), cx.nf(b.checked))];
    out.push(R.ai(cx.nf(Math.round(b.neurons)), cx.nf(b.cap == null ? 1000 : b.cap)));
    if (b.mode !== "on") out.push(R.mode[b.mode]);
    else if (!b.live) out.push(R.notLive);
    return out;
  }

  // The console's 7 languages (docs/translations-glossary.md): French « tu », Spanish « tú », German « du », Romanian ș ț
  // and « de » from 20, Japanese without あなた, pt-BR without « num/numa », US English without "spot".
  var STRINGS = {
    en: {
      sep: ": ",
      set: { lists: "official lists", world: "world copies" },
      failed: function (n) { return "Source not read: " + n; }, kept: function (n) { return "Source on its last copy: " + n; },
      fixed: function (n) { return "Source repaired: " + n; },
      runDown: function (s) { return "Last build of the " + s + " not published"; }, runKept: "the map keeps the previous build",
      cls: { timeout: "the server didn't answer in time", http: "the server answered with an error", tls: "its security certificate is invalid",
             format: "its file format changed", license: "its licence changed", validation: "the data failed our checks",
             empty: "the file came back empty", other: "another error" },
      failedL: "nothing from it on the map for now", keptL: "the previous copy stays on the map",
      okDay: function (d) { return "last read " + d; }, neverOk: "never read yet", byRobot: "a source the robot added",
      found: function (t) { return "New source found: " + t; },
      kind: { water: "drinking water", toilets: "public toilets", springs: "springs", wells: "wells" },
      rows: function (s, more, n) { return (more ? "at least " : "") + s + " row" + (n === 1 ? "" : "s") + " checked"; },
      r: { licence_unknown: "licence not on the whitelist: check it", licence_version: "licence version not stated", not_official: "publisher not confirmed as official", host_not_official: "the data is stored outside the publisher's own site",
           country_unknown: "country not stated", sources_layer: "for the springs and wells layer", kind_uncertain: "not sure what it lists",
           not_points: "not only points", duplicates: "duplicate places", large: "a large file", catalogue_unknown: "our catalogue's index was missing",
           week_full: "this week's 10 automatic additions are used", observe: "the robot is in watch-only mode", format_manual: "a format to connect by hand",
           projected: "coordinates in a projected grid", no_coords: "no coordinate columns", entry: "the entry failed the database's check" },
      add: "Add", toast: { approve: "Added: it joins tonight's build.", ignore: "Ignored." },
      autoAdded: function (t, l) { return t + ": added by the robot" + (l ? " (" + l + ")" : ""); },
      autoRepaired: function (n, f) { return n + ": read through self-repair" + (f ? " (" + f + ")" : ""); },
      autoBack: function (n) { return n + ": read again, alert closed"; }, autoRunBack: function (s) { return "The " + s + ": published again, alert closed"; },
      autoGone: function (n) { return n + ": no longer in the build, alert closed"; },
      dErr: "Error", dPage: "Open the dataset's page", dFound: "Found in", dFormat: "Format", dScore: "Score", dAi: "Model's confidence",
      dRows: function (a, b) { return "Rows: " + a + (b ? " (before: " + b + ")" : ""); }, dId: "Source",
      cardT: "Sources", lists: "Official lists", world: "World copies",
      counts: function (t, u, k, f) { return t + " sources: " + u + " up to date, " + k + " on their last copy, " + f + " not read"; },
      builtAt: function (t) { return "built " + t; }, notPub: function (r) { return "not published: " + r; },
      noRuns: "No build has reported yet: the first one comes the night after the R2 secrets are in place.",
      robotT: "Discovery robot", week: function (s, m) { return s + " of " + m + " automatic additions this week"; },
      waiting: function (s, n) { return s + " proposal" + (n === 1 ? "" : "s") + " waiting"; },
      searches: function (s, f, c) { return "this week: " + s + " searches, " + f + " finds, " + c + " checked"; },
      ai: function (u, c) { return "model: " + u + " of " + c + " neurons today (its own limit)"; },
      mode: { observe: "watch-only: it proposes, adds nothing", off: "stopped" }, notLive: "hasn't reported for over a week",
      robotSources: function (s) { return "Sources added by the robot or the team (" + s + ")"; }, remove: "Remove",
      byTeam: "added by the team", byAuto: "added by the robot", builtRows: function (s) { return s + " rows in the last build"; }, notBuilt: "not built yet",
      sumDown: function (s, n) { return s + " source" + (n === 1 ? "" : "s") + " not read"; },
      sumFound: function (s, n) { return s + " new source" + (n === 1 ? "" : "s") + " to review"; }
    },
    fr: {
      sep: " : ",
      set: { lists: "listes officielles", world: "copies du monde" },
      failed: function (n) { return "Source non lue : " + n; }, kept: function (n) { return "Source sur sa dernière copie : " + n; },
      fixed: function (n) { return "Source réparée : " + n; },
      runDown: function (s) { return "Dernière construction des " + s + " non publiée"; }, runKept: "la carte garde la construction d'avant",
      cls: { timeout: "le serveur n'a pas répondu à temps", http: "le serveur a répondu par une erreur", tls: "son certificat de sécurité est invalide",
             format: "le format de son fichier a changé", license: "sa licence a changé", validation: "les données n'ont pas passé nos vérifications",
             empty: "le fichier est revenu vide", other: "une autre erreur" },
      failedL: "plus rien d'elle sur la carte pour l'instant", keptL: "la copie d'avant reste sur la carte",
      okDay: function (d) { return "dernière lecture le " + d; }, neverOk: "jamais lue encore", byRobot: "une source ajoutée par le robot",
      found: function (t) { return "Nouvelle source trouvée : " + t; },
      kind: { water: "eau potable", toilets: "toilettes publiques", springs: "sources", wells: "puits" },
      rows: function (s, more, n) { return (more ? "au moins " : "") + s + " ligne" + (n > 1 ? "s" : "") + " vérifiée" + (n > 1 ? "s" : ""); },
      r: { licence_unknown: "licence hors de la liste blanche : à vérifier", licence_version: "version de la licence non précisée", not_official: "éditeur pas confirmé comme officiel", host_not_official: "les données sont hébergées hors du site de l'éditeur",
           country_unknown: "pays non précisé", sources_layer: "pour la couche des sources et des puits", kind_uncertain: "pas sûr de ce qu'elle liste",
           not_points: "pas seulement des points", duplicates: "des lieux en double", large: "un gros fichier", catalogue_unknown: "l'index de notre catalogue manquait",
           week_full: "les 10 ajouts automatiques de la semaine sont faits", observe: "le robot est en observation seulement", format_manual: "un format à brancher à la main",
           projected: "des coordonnées dans une grille projetée", no_coords: "pas de colonnes de coordonnées", entry: "la fiche n'a pas passé la vérification de la base" },
      add: "Ajouter", toast: { approve: "Ajoutée : elle entre dans la construction de cette nuit.", ignore: "Ignorée." },
      autoAdded: function (t, l) { return t + " : ajoutée par le robot" + (l ? " (" + l + ")" : ""); },
      autoRepaired: function (n, f) { return n + " : lue grâce à l'autoréparation" + (f ? " (" + f + ")" : ""); },
      autoBack: function (n) { return n + " : lue de nouveau, alerte fermée"; }, autoRunBack: function (s) { return "Les " + s + " : publiées de nouveau, alerte fermée"; },
      autoGone: function (n) { return n + " : n'est plus dans la construction, alerte fermée"; },
      dErr: "Erreur", dPage: "Ouvrir la page du jeu de données", dFound: "Trouvée dans", dFormat: "Format", dScore: "Score", dAi: "Confiance du modèle",
      dRows: function (a, b) { return "Lignes : " + a + (b ? " (avant : " + b + ")" : ""); }, dId: "Source",
      cardT: "Sources", lists: "Listes officielles", world: "Copies du monde",
      counts: function (t, u, k, f) { return t + " sources : " + u + " à jour, " + k + " sur leur dernière copie, " + f + " non lues"; },
      builtAt: function (t) { return "construite le " + t; }, notPub: function (r) { return "non publiée : " + r; },
      noRuns: "Aucune construction n'a encore rendu compte : la première arrive la nuit qui suit l'ajout des secrets R2.",
      robotT: "Robot de découverte", week: function (s, m) { return s + " ajouts automatiques sur " + m + " cette semaine"; },
      waiting: function (s, n) { return s + " proposition" + (n > 1 ? "s" : "") + " en attente"; },
      searches: function (s, f, c) { return "cette semaine : " + s + " recherches, " + f + " trouvailles, " + c + " vérifiées"; },
      ai: function (u, c) { return "modèle : " + u + " neurones sur " + c + " aujourd'hui (sa propre limite)"; },
      mode: { observe: "observation seulement : il propose, n'ajoute rien", off: "arrêté" }, notLive: "pas de nouvelles depuis plus d'une semaine",
      robotSources: function (s) { return "Sources ajoutées par le robot ou l'équipe (" + s + ")"; }, remove: "Retirer",
      byTeam: "ajoutée par l'équipe", byAuto: "ajoutée par le robot", builtRows: function (s) { return s + " lignes dans la dernière construction"; }, notBuilt: "pas encore construite",
      sumDown: function (s, n) { return s + " source" + (n > 1 ? "s" : "") + " non lue" + (n > 1 ? "s" : ""); },
      sumFound: function (s, n) { return s + " nouvelle" + (n > 1 ? "s" : "") + " source" + (n > 1 ? "s" : "") + " à examiner"; }
    },
    es: {
      sep: ": ",
      set: { lists: "listas oficiales", world: "copias del mundo" },
      failed: function (n) { return "Fuente no leída: " + n; }, kept: function (n) { return "Fuente en su última copia: " + n; },
      fixed: function (n) { return "Fuente reparada: " + n; },
      runDown: function (s) { return "Última construcción de las " + s + " sin publicar"; }, runKept: "el mapa conserva la construcción anterior",
      cls: { timeout: "el servidor no respondió a tiempo", http: "el servidor respondió con un error", tls: "su certificado de seguridad no es válido",
             format: "cambió el formato de su archivo", license: "cambió su licencia", validation: "los datos no pasaron nuestras comprobaciones",
             empty: "el archivo llegó vacío", other: "otro error" },
      failedL: "por ahora nada de ella en el mapa", keptL: "la copia anterior se queda en el mapa",
      okDay: function (d) { return "última lectura el " + d; }, neverOk: "nunca leída todavía", byRobot: "una fuente que añadió el robot",
      found: function (t) { return "Nueva fuente encontrada: " + t; },
      kind: { water: "agua potable", toilets: "aseos públicos", springs: "manantiales", wells: "pozos" },
      rows: function (s, more, n) { return (more ? "al menos " : "") + s + " fila" + (n === 1 ? "" : "s") + " revisada" + (n === 1 ? "" : "s"); },
      r: { licence_unknown: "licencia fuera de la lista blanca: revísala", licence_version: "versión de la licencia sin indicar", not_official: "editor no confirmado como oficial", host_not_official: "los datos están alojados fuera del sitio del editor",
           country_unknown: "país sin indicar", sources_layer: "para la capa de manantiales y pozos", kind_uncertain: "no está claro qué contiene",
           not_points: "no solo puntos", duplicates: "lugares duplicados", large: "un archivo grande", catalogue_unknown: "faltaba el índice de nuestro catálogo",
           week_full: "ya se usaron las 10 incorporaciones automáticas de la semana", observe: "el robot solo observa", format_manual: "un formato para conectar a mano",
           projected: "coordenadas en una cuadrícula proyectada", no_coords: "sin columnas de coordenadas", entry: "la ficha no pasó la comprobación de la base" },
      add: "Añadir", toast: { approve: "Añadida: entra en la construcción de esta noche.", ignore: "Ignorada." },
      autoAdded: function (t, l) { return t + ": añadida por el robot" + (l ? " (" + l + ")" : ""); },
      autoRepaired: function (n, f) { return n + ": leída gracias a la autorreparación" + (f ? " (" + f + ")" : ""); },
      autoBack: function (n) { return n + ": leída de nuevo, alerta cerrada"; }, autoRunBack: function (s) { return "Las " + s + ": publicadas de nuevo, alerta cerrada"; },
      autoGone: function (n) { return n + ": ya no está en la construcción, alerta cerrada"; },
      dErr: "Error", dPage: "Abrir la página del conjunto de datos", dFound: "Encontrada en", dFormat: "Formato", dScore: "Puntuación", dAi: "Confianza del modelo",
      dRows: function (a, b) { return "Filas: " + a + (b ? " (antes: " + b + ")" : ""); }, dId: "Fuente",
      cardT: "Fuentes", lists: "Listas oficiales", world: "Copias del mundo",
      counts: function (t, u, k, f) { return t + " fuentes: " + u + " al día, " + k + " en su última copia, " + f + " sin leer"; },
      builtAt: function (t) { return "construida el " + t; }, notPub: function (r) { return "sin publicar: " + r; },
      noRuns: "Ninguna construcción ha informado todavía: la primera llega la noche siguiente a añadir los secretos R2.",
      robotT: "Robot de descubrimiento", week: function (s, m) { return s + " de " + m + " incorporaciones automáticas esta semana"; },
      waiting: function (s, n) { return s + " propuesta" + (n === 1 ? "" : "s") + " en espera"; },
      searches: function (s, f, c) { return "esta semana: " + s + " búsquedas, " + f + " hallazgos, " + c + " revisados"; },
      ai: function (u, c) { return "modelo: " + u + " de " + c + " neuronas hoy (su propio límite)"; },
      mode: { observe: "solo observa: propone, no añade nada", off: "detenido" }, notLive: "sin noticias desde hace más de una semana",
      robotSources: function (s) { return "Fuentes añadidas por el robot o el equipo (" + s + ")"; }, remove: "Quitar",
      byTeam: "añadida por el equipo", byAuto: "añadida por el robot", builtRows: function (s) { return s + " filas en la última construcción"; }, notBuilt: "aún sin construir",
      sumDown: function (s, n) { return s + " fuente" + (n === 1 ? "" : "s") + " sin leer"; },
      sumFound: function (s, n) { return s + " fuente" + (n === 1 ? "" : "s") + " nueva" + (n === 1 ? "" : "s") + " por revisar"; }
    },
    de: {
      sep: ": ",
      set: { lists: "offiziellen Listen", world: "Weltkopien" },
      failed: function (n) { return "Quelle nicht gelesen: " + n; }, kept: function (n) { return "Quelle auf ihrer letzten Kopie: " + n; },
      fixed: function (n) { return "Quelle repariert: " + n; },
      runDown: function (s) { return "Letzter Build der " + s + " nicht veröffentlicht"; }, runKept: "die Karte behält den vorigen Build",
      cls: { timeout: "der Server hat nicht rechtzeitig geantwortet", http: "der Server hat mit einem Fehler geantwortet", tls: "ihr Sicherheitszertifikat ist ungültig",
             format: "das Format ihrer Datei hat sich geändert", license: "ihre Lizenz hat sich geändert", validation: "die Daten haben unsere Prüfungen nicht bestanden",
             empty: "die Datei kam leer zurück", other: "ein anderer Fehler" },
      failedL: "vorerst nichts von ihr auf der Karte", keptL: "die vorige Kopie bleibt auf der Karte",
      okDay: function (d) { return "zuletzt gelesen am " + d; }, neverOk: "noch nie gelesen", byRobot: "eine vom Roboter hinzugefügte Quelle",
      found: function (t) { return "Neue Quelle gefunden: " + t; },
      kind: { water: "Trinkwasser", toilets: "öffentliche Toiletten", springs: "Quellen", wells: "Brunnen" },
      rows: function (s, more, n) { return (more ? "mindestens " : "") + s + (n === 1 ? " Zeile" : " Zeilen") + " geprüft"; },
      r: { licence_unknown: "Lizenz nicht auf der Positivliste: bitte prüfen", licence_version: "Lizenzversion nicht angegeben", not_official: "Herausgeber nicht als offiziell bestätigt", host_not_official: "die Daten liegen außerhalb der Website des Herausgebers",
           country_unknown: "Land nicht angegeben", sources_layer: "für die Ebene Quellen und Brunnen", kind_uncertain: "unklar, was sie auflistet",
           not_points: "nicht nur Punkte", duplicates: "doppelte Orte", large: "eine große Datei", catalogue_unknown: "der Index unseres Katalogs fehlte",
           week_full: "die 10 automatischen Ergänzungen der Woche sind aufgebraucht", observe: "der Roboter beobachtet nur", format_manual: "ein Format zum Anbinden von Hand",
           projected: "Koordinaten in einem projizierten Raster", no_coords: "keine Koordinatenspalten", entry: "der Eintrag hat die Prüfung der Datenbank nicht bestanden" },
      add: "Hinzufügen", toast: { approve: "Hinzugefügt: kommt heute Nacht in den Build.", ignore: "Ignoriert." },
      autoAdded: function (t, l) { return t + ": vom Roboter hinzugefügt" + (l ? " (" + l + ")" : ""); },
      autoRepaired: function (n, f) { return n + ": dank Selbstreparatur gelesen" + (f ? " (" + f + ")" : ""); },
      autoBack: function (n) { return n + ": wieder gelesen, Hinweis geschlossen"; }, autoRunBack: function (s) { return "Die " + s + ": wieder veröffentlicht, Hinweis geschlossen"; },
      autoGone: function (n) { return n + ": nicht mehr im Build, Hinweis geschlossen"; },
      dErr: "Fehler", dPage: "Seite des Datensatzes öffnen", dFound: "Gefunden in", dFormat: "Format", dScore: "Punktzahl", dAi: "Sicherheit des Modells",
      dRows: function (a, b) { return "Zeilen: " + a + (b ? " (vorher: " + b + ")" : ""); }, dId: "Quelle",
      cardT: "Quellen", lists: "Offizielle Listen", world: "Weltkopien",
      counts: function (t, u, k, f) { return t + " Quellen: " + u + " aktuell, " + k + " auf ihrer letzten Kopie, " + f + " nicht gelesen"; },
      builtAt: function (t) { return "erstellt am " + t; }, notPub: function (r) { return "nicht veröffentlicht: " + r; },
      noRuns: "Noch hat sich kein Build gemeldet: Der erste kommt in der Nacht, nachdem die R2-Geheimnisse eingetragen sind.",
      robotT: "Such-Roboter", week: function (s, m) { return s + " von " + m + " automatischen Ergänzungen diese Woche"; },
      waiting: function (s, n) { return s + (n === 1 ? " Vorschlag wartet" : " Vorschläge warten"); },
      searches: function (s, f, c) { return "diese Woche: " + s + " Suchen, " + f + " Funde, " + c + " geprüft"; },
      ai: function (u, c) { return "Modell: " + u + " von " + c + " Neuronen heute (sein eigenes Limit)"; },
      mode: { observe: "beobachtet nur: schlägt vor, fügt nichts hinzu", off: "angehalten" }, notLive: "seit über einer Woche keine Meldung",
      robotSources: function (s) { return "Vom Roboter oder vom Team hinzugefügte Quellen (" + s + ")"; }, remove: "Entfernen",
      byTeam: "vom Team hinzugefügt", byAuto: "vom Roboter hinzugefügt", builtRows: function (s) { return s + " Zeilen im letzten Build"; }, notBuilt: "noch nicht erstellt",
      sumDown: function (s, n) { return s + (n === 1 ? " Quelle" : " Quellen") + " nicht gelesen"; },
      sumFound: function (s, n) { return s + (n === 1 ? " neue Quelle" : " neue Quellen") + " zu prüfen"; }
    },
    pt: {
      sep: ": ",
      set: { lists: "listas oficiais", world: "cópias do mundo" },
      failed: function (n) { return "Fonte não lida: " + n; }, kept: function (n) { return "Fonte na última cópia: " + n; },
      fixed: function (n) { return "Fonte reparada: " + n; },
      runDown: function (s) { return "Última construção das " + s + " não publicada"; }, runKept: "o mapa mantém a construção anterior",
      cls: { timeout: "o servidor não respondeu a tempo", http: "o servidor respondeu com um erro", tls: "o certificado de segurança é inválido",
             format: "o formato do arquivo mudou", license: "a licença mudou", validation: "os dados não passaram nas nossas verificações",
             empty: "o arquivo veio vazio", other: "outro erro" },
      failedL: "por enquanto nada dela no mapa", keptL: "a cópia anterior fica no mapa",
      okDay: function (d) { return "última leitura em " + d; }, neverOk: "ainda nunca lida", byRobot: "uma fonte que o robô adicionou",
      found: function (t) { return "Nova fonte encontrada: " + t; },
      kind: { water: "água potável", toilets: "banheiros públicos", springs: "nascentes", wells: "poços" },
      rows: function (s, more, n) { return (more ? "pelo menos " : "") + s + " linha" + (n === 1 ? "" : "s") + " verificada" + (n === 1 ? "" : "s"); },
      r: { licence_unknown: "licença fora da lista branca: verifique", licence_version: "versão da licença não informada", not_official: "editor não confirmado como oficial", host_not_official: "os dados ficam fora do site do editor",
           country_unknown: "país não informado", sources_layer: "para a camada de nascentes e poços", kind_uncertain: "não está claro o que ela lista",
           not_points: "não só pontos", duplicates: "lugares duplicados", large: "um arquivo grande", catalogue_unknown: "faltava o índice do nosso catálogo",
           week_full: "as 10 adições automáticas da semana já foram usadas", observe: "o robô só observa", format_manual: "um formato para conectar à mão",
           projected: "coordenadas em uma grade projetada", no_coords: "sem colunas de coordenadas", entry: "a ficha não passou na verificação do banco" },
      add: "Adicionar", toast: { approve: "Adicionada: entra na construção desta noite.", ignore: "Ignorada." },
      autoAdded: function (t, l) { return t + ": adicionada pelo robô" + (l ? " (" + l + ")" : ""); },
      autoRepaired: function (n, f) { return n + ": lida graças ao autorreparo" + (f ? " (" + f + ")" : ""); },
      autoBack: function (n) { return n + ": lida de novo, alerta fechado"; }, autoRunBack: function (s) { return "As " + s + ": publicadas de novo, alerta fechado"; },
      autoGone: function (n) { return n + ": não está mais na construção, alerta fechado"; },
      dErr: "Erro", dPage: "Abrir a página do conjunto de dados", dFound: "Encontrada em", dFormat: "Formato", dScore: "Pontuação", dAi: "Confiança do modelo",
      dRows: function (a, b) { return "Linhas: " + a + (b ? " (antes: " + b + ")" : ""); }, dId: "Fonte",
      cardT: "Fontes", lists: "Listas oficiais", world: "Cópias do mundo",
      counts: function (t, u, k, f) { return t + " fontes: " + u + " em dia, " + k + " na última cópia, " + f + " não lidas"; },
      builtAt: function (t) { return "construída em " + t; }, notPub: function (r) { return "não publicada: " + r; },
      noRuns: "Nenhuma construção informou ainda: a primeira chega na noite seguinte à adição dos segredos R2.",
      robotT: "Robô de descoberta", week: function (s, m) { return s + " de " + m + " adições automáticas nesta semana"; },
      waiting: function (s, n) { return s + " proposta" + (n === 1 ? "" : "s") + " aguardando"; },
      searches: function (s, f, c) { return "nesta semana: " + s + " buscas, " + f + " achados, " + c + " verificados"; },
      ai: function (u, c) { return "modelo: " + u + " de " + c + " neurônios hoje (limite próprio)"; },
      mode: { observe: "só observa: propõe, não adiciona nada", off: "parado" }, notLive: "sem notícias há mais de uma semana",
      robotSources: function (s) { return "Fontes adicionadas pelo robô ou pela equipe (" + s + ")"; }, remove: "Remover",
      byTeam: "adicionada pela equipe", byAuto: "adicionada pelo robô", builtRows: function (s) { return s + " linhas na última construção"; }, notBuilt: "ainda não construída",
      sumDown: function (s, n) { return s + " fonte" + (n === 1 ? "" : "s") + " não lida" + (n === 1 ? "" : "s"); },
      sumFound: function (s, n) { return s + " fonte" + (n === 1 ? "" : "s") + " nova" + (n === 1 ? "" : "s") + " para analisar"; }
    },
    ja: {
      sep: "：",
      set: { lists: "公式リスト", world: "世界のコピー" },
      failed: function (n) { return "読み込めなかったソース：" + n; }, kept: function (n) { return "前回のコピーを使用中のソース：" + n; },
      fixed: function (n) { return "修復されたソース：" + n; },
      runDown: function (s) { return s + "の最新ビルドは公開されませんでした"; }, runKept: "地図は前回のビルドのまま",
      cls: { timeout: "サーバーが時間内に応答しませんでした", http: "サーバーがエラーを返しました", tls: "セキュリティ証明書が無効です",
             format: "ファイル形式が変わりました", license: "ライセンスが変わりました", validation: "データがチェックに通りませんでした",
             empty: "ファイルが空でした", other: "その他のエラー" },
      failedL: "今は地図に何も表示されません", keptL: "前回のコピーが地図に残ります",
      okDay: function (d) { return "最終読み込み：" + d; }, neverOk: "まだ一度も読み込まれていません", byRobot: "ロボットが追加したソース",
      found: function (t) { return "新しいソースを発見：" + t; },
      kind: { water: "飲料水", toilets: "公衆トイレ", springs: "湧水", wells: "井戸" },
      rows: function (s, more) { return s + "行" + (more ? "以上" : "") + "を確認"; },
      r: { licence_unknown: "ライセンスが許可リストにありません（要確認）", licence_version: "ライセンスのバージョン不明", not_official: "公式の発行元か未確認", host_not_official: "データが発行元のサイト外にあります",
           country_unknown: "国が不明", sources_layer: "湧水・井戸レイヤー向け", kind_uncertain: "内容が確かではありません",
           not_points: "点だけではありません", duplicates: "重複した場所", large: "大きなファイル", catalogue_unknown: "カタログの索引がありませんでした",
           week_full: "今週の自動追加10件を使い切りました", observe: "ロボットは観察のみ", format_manual: "手動で接続する形式",
           projected: "投影座標系の座標", no_coords: "座標の列がありません", entry: "データベースの確認に通りませんでした" },
      add: "追加", toast: { approve: "追加しました：今夜のビルドに入ります。", ignore: "無視しました。" },
      autoAdded: function (t, l) { return t + "：ロボットが追加" + (l ? "（" + l + "）" : ""); },
      autoRepaired: function (n, f) { return n + "：自動修復で読み込み" + (f ? "（" + f + "）" : ""); },
      autoBack: function (n) { return n + "：再び読み込めたためアラートを終了"; }, autoRunBack: function (s) { return s + "：再び公開されたためアラートを終了"; },
      autoGone: function (n) { return n + "：ビルドから外れたためアラートを終了"; },
      dErr: "エラー", dPage: "データセットのページを開く", dFound: "見つかった場所", dFormat: "形式", dScore: "スコア", dAi: "モデルの確信度",
      dRows: function (a, b) { return "行数：" + a + (b ? "（以前：" + b + "）" : ""); }, dId: "ソース",
      cardT: "ソース", lists: "公式リスト", world: "世界のコピー",
      counts: function (t, u, k, f) { return t + "件のソース：最新" + u + "件、前回のコピー" + k + "件、読み込めず" + f + "件"; },
      builtAt: function (t) { return "ビルド：" + t; }, notPub: function (r) { return "未公開：" + r; },
      noRuns: "まだビルドの報告はありません。R2のシークレットを登録した翌晩に最初の報告が届きます。",
      robotT: "発見ロボット", week: function (s, m) { return "今週の自動追加：" + m + "件中" + s + "件"; },
      waiting: function (s) { return "提案待ち" + s + "件"; },
      searches: function (s, f, c) { return "今週：検索" + s + "回、発見" + f + "件、確認" + c + "件"; },
      ai: function (u, c) { return "モデル：本日" + c + "ニューロン中" + u + "（専用の上限）"; },
      mode: { observe: "観察のみ：提案だけで追加はしません", off: "停止中" }, notLive: "1週間以上報告がありません",
      robotSources: function (s) { return "ロボットまたはチームが追加したソース（" + s + "）"; }, remove: "外す",
      byTeam: "チームが追加", byAuto: "ロボットが追加", builtRows: function (s) { return "最新ビルドで" + s + "行"; }, notBuilt: "まだビルドされていません",
      sumDown: function (s) { return "読み込めないソース" + s + "件"; },
      sumFound: function (s) { return "確認待ちの新しいソース" + s + "件"; }
    },
    ro: {
      sep: ": ",
      set: { lists: "listele oficiale", world: "copiile lumii" },
      failed: function (n) { return "Sursă necitită: " + n; }, kept: function (n) { return "Sursă pe ultima copie: " + n; },
      fixed: function (n) { return "Sursă reparată: " + n; },
      runDown: function (s) { return "Ultima construcție pentru " + s + " nu a fost publicată"; }, runKept: "harta păstrează construcția anterioară",
      cls: { timeout: "serverul nu a răspuns la timp", http: "serverul a răspuns cu o eroare", tls: "certificatul de securitate nu este valid",
             format: "formatul fișierului s-a schimbat", license: "licența s-a schimbat", validation: "datele nu au trecut verificările noastre",
             empty: "fișierul a venit gol", other: "altă eroare" },
      failedL: "deocamdată nimic din ea pe hartă", keptL: "copia anterioară rămâne pe hartă",
      okDay: function (d) { return "ultima citire pe " + d; }, neverOk: "niciodată citită încă", byRobot: "o sursă adăugată de robot",
      found: function (t) { return "Sursă nouă găsită: " + t; },
      kind: { water: "apă potabilă", toilets: "toalete publice", springs: "izvoare", wells: "puțuri" },
      rows: function (s, more, n) { return (more ? "cel puțin " : "") + s + roDe(n) + (n === 1 ? " rând verificat" : " rânduri verificate"); },
      r: { licence_unknown: "licență în afara listei albe: verific-o", licence_version: "versiunea licenței nu este precizată", not_official: "editor neconfirmat ca oficial", host_not_official: "datele sunt găzduite în afara site-ului editorului",
           country_unknown: "țară neprecizată", sources_layer: "pentru stratul de izvoare și puțuri", kind_uncertain: "nu e sigur ce conține",
           not_points: "nu doar puncte", duplicates: "locuri duplicate", large: "un fișier mare", catalogue_unknown: "lipsea indexul catalogului nostru",
           week_full: "cele 10 adăugări automate ale săptămânii au fost folosite", observe: "robotul doar observă", format_manual: "un format de conectat manual",
           projected: "coordonate într-o grilă proiectată", no_coords: "fără coloane de coordonate", entry: "fișa nu a trecut verificarea bazei de date" },
      add: "Adaugă", toast: { approve: "Adăugată: intră în construcția din noaptea asta.", ignore: "Ignorată." },
      autoAdded: function (t, l) { return t + ": adăugată de robot" + (l ? " (" + l + ")" : ""); },
      autoRepaired: function (n, f) { return n + ": citită prin autoreparare" + (f ? " (" + f + ")" : ""); },
      autoBack: function (n) { return n + ": citită din nou, alertă închisă"; }, autoRunBack: function (s) { return "Pentru " + s + ": publicate din nou, alertă închisă"; },
      autoGone: function (n) { return n + ": nu mai este în construcție, alertă închisă"; },
      dErr: "Eroare", dPage: "Deschide pagina setului de date", dFound: "Găsită în", dFormat: "Format", dScore: "Scor", dAi: "Încrederea modelului",
      dRows: function (a, b) { return "Rânduri: " + a + (b ? " (înainte: " + b + ")" : ""); }, dId: "Sursă",
      cardT: "Surse", lists: "Liste oficiale", world: "Copiile lumii",
      counts: function (t, u, k, f) { return t + " surse: " + u + " la zi, " + k + " pe ultima copie, " + f + " necitite"; },
      builtAt: function (t) { return "construită pe " + t; }, notPub: function (r) { return "nepublicată: " + r; },
      noRuns: "Nicio construcție nu a raportat încă: prima vine în noaptea de după adăugarea secretelor R2.",
      robotT: "Robotul de descoperire", week: function (s, m) { return s + " din " + m + " adăugări automate săptămâna aceasta"; },
      waiting: function (s, n) { return s + roDe(n) + (n === 1 ? " propunere în așteptare" : " propuneri în așteptare"); },
      searches: function (s, f, c) { return "săptămâna aceasta: " + s + " căutări, " + f + " găsite, " + c + " verificate"; },
      ai: function (u, c) { return "model: " + u + " din " + c + " neuroni azi (limita lui proprie)"; },
      mode: { observe: "doar observă: propune, nu adaugă nimic", off: "oprit" }, notLive: "nicio veste de peste o săptămână",
      robotSources: function (s) { return "Surse adăugate de robot sau de echipă (" + s + ")"; }, remove: "Scoate",
      byTeam: "adăugată de echipă", byAuto: "adăugată de robot", builtRows: function (s) { return s + " rânduri în ultima construcție"; }, notBuilt: "încă neconstruită",
      sumDown: function (s, n) { return s + roDe(n) + (n === 1 ? " sursă necitită" : " surse necitite"); },
      sumFound: function (s, n) { return s + roDe(n) + (n === 1 ? " sursă nouă de examinat" : " surse noi de examinat"); }
    }
  };

  var api = { KINDS: KINDS, AUTOS: AUTOS, item: item, card: card, words: words, autoLine: autoLine, undoable: undoable, sumParts: sumParts,
              setLine: setLine, robotLines: robotLines, STRINGS: STRINGS };
  if (node) { module.exports = api; return; }

  // ---- The page: a line's details and the card, built with textContent only (aujourdhui.js calls them) ----
  var doc = root.document;
  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function field(d, R, lbl, text) {
    if (!text) return;
    var p = el("p", "small");
    p.appendChild(el("b", null, lbl + R.sep));
    p.appendChild(doc.createTextNode(text));
    d.appendChild(p);
  }
  /** A source line's details: the error, the rows, the dataset's page (a new tab, no referrer), what was checked. */
  function detail(R, it, cx) {
    var r = it.r, d = el("div", "td-sub gd-detail");
    if (it.kind === "source_down") {
      field(d, R, R.dId, [r.set ? R.set[r.set] : "", r.id].filter(Boolean).join(" · "));
      field(d, R, R.dErr, r.error);
      if (r.rows != null || r.prev != null) d.appendChild(el("p", "small", R.dRows(cx.nf(r.rows || 0), r.prev != null ? cx.nf(r.prev) : "")));
      if (r.fix) d.appendChild(el("p", "tiny muted", r.fix));
    } else if (it.kind === "source_found") {
      field(d, R, R.dFound, r.portal);
      if (r.format) field(d, R, R.dFormat, r.format);
      var facts = [];
      if (r.score != null) facts.push(R.dScore + " " + cx.nf(r.score));
      if (r.ai != null) facts.push(R.dAi + " " + cx.nf(Math.round(r.ai * 100)) + " %");
      if (facts.length) d.appendChild(el("p", "tiny muted", facts.join(" · ")));
      if (r.url) {
        var a = el("a", "rb-link", R.dPage);
        a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        d.appendChild(a);
      }
    }
    return d;
  }
  /** The « Sources » card: each set's counts, the last runs, the robot's week and its sources (« Retirer »). */
  function cardNode(R, c, cx, remove) {
    var box = el("section", "rb-card");
    var h = el("h3", "td-h", R.cardT);
    box.appendChild(h);
    if (!c || (!c.sets.length && !c.robot)) { box.appendChild(el("p", "muted small", R.noRuns)); return box; }
    if (!c.sets.length) box.appendChild(el("p", "muted small", R.noRuns));
    c.sets.forEach(function (s) {
      var row = el("div", "rb-row" + (!s.published || s.counts.failed ? " warn" : ""));
      row.appendChild(el("span", "rb-dot " + (!s.published ? "bad" : s.counts.failed ? "warn" : "ok"))).setAttribute("aria-hidden", "true");
      var t = el("div", "rb-text");
      t.appendChild(el("b", null, R[s.set]));
      t.appendChild(el("p", "muted small", setLine(R, s, cx)));
      row.appendChild(t);
      box.appendChild(row);
    });
    if (c.robot) {
      var row = el("div", "rb-row");
      row.appendChild(el("span", "rb-dot " + (c.robot.mode === "off" ? "bad" : c.robot.mode === "observe" || !c.robot.live ? "warn" : "ok"))).setAttribute("aria-hidden", "true");
      var t = el("div", "rb-text");
      t.appendChild(el("b", null, R.robotT));
      robotLines(R, c.robot, cx).forEach(function (l) { t.appendChild(el("p", "muted small", l)); });
      row.appendChild(t);
      box.appendChild(row);
      if (c.robot.sources.length) {
        var det = el("details", "rb-sources");
        det.appendChild(el("summary", null, R.robotSources(cx.nf(c.robot.sources.length))));
        var ul = el("ul", "rb-list");
        c.robot.sources.forEach(function (s) {
          var li = el("li");
          var tx = el("div", "rb-text");
          tx.appendChild(el("b", null, s.name));
          tx.appendChild(el("p", "tiny muted", [s.kind ? R.kind[s.kind] : "", country(cx, s.country), s.auto ? R.byAuto : R.byTeam,
            s.built ? (s.rows != null ? R.builtRows(cx.nf(s.rows)) : "") : R.notBuilt].filter(Boolean).join(" · ")));
          li.appendChild(tx);
          var b = el("button", "ghost small-btn", R.remove);
          b.type = "button";
          b.setAttribute("data-key", "remove-" + s.item);
          b.addEventListener("click", function () { remove(s.item, b); });
          li.appendChild(b);
          ul.appendChild(li);
        });
        det.appendChild(ul);
        box.appendChild(det);
      }
    }
    return box;
  }
  api.detail = detail;
  api.cardNode = cardNode;
  root.WNC_ROBOT = api;
})(this);
