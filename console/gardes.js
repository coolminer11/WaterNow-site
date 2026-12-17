/*
 * WaterNow Statistics, private console: the guards' lines in « Aujourd'hui » (section 136, docs/work/gardes-ia-2026-12-15.md).
 * Photos, reviews, new points, accounts, partner pages and events, bug reports: what each line says (one plain reason per
 * signal), the one-click actions the server offers (Publier, Masquer, Demander une vérification, Résolu…), the automatic
 * actions' summary lines, the day in one sentence at the top, and the analysis model's day. aujourdhui.js draws them; the
 * server decides and logs. Text through textContent only; pure helpers for the node test.
 */
(function (root) {
  "use strict";
  var node = typeof module === "object" && module.exports;
  var KINDS = ["photo", "review", "point", "account", "partner", "event", "bugs"];
  var AUTOS = ["held", "blurred", "asked", "restrained", "published"];
  var DECISIONS = ["released", "kept", "approved", "published", "checked", "restrained", "done", "ignored"];
  var MODES = ["on", "observe", "off"], GUARDS = ["photo", "review", "point", "account", "partner", "bugs"];
  var SCORE_KEYS = ["insult", "hate", "sexual", "spam", "personal", "threat", "scam", "shocking", "subject", "p", "face", "plate", "stock"];
  var PHOTO = /^https:\/\/[a-z0-9]{8,40}\.supabase\.co\/storage\/v1\/object\/public\/spot-photos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;
  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  var roDe = function (n) { return n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : ""; };

  function num(v, lo, hi) { return typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? v : null; }
  function str(v, max) { return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max) : ""; }
  function obj(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : null; }

  /** A guard line's own part of console_today's row (o.facts and the joined blocks), cleaned; {} for other kinds. */
  function item(o) {
    var f = obj(o && o.facts) || {}, g = {};
    g.reasons = (Array.isArray(f.reasons) ? f.reasons : []).filter(function (r) { return typeof r === "string" && /^[a-z_]{2,30}$/.test(r); }).slice(0, 12);
    g.observe = f.observe === true;
    g.by = f.by === "model" || f.by === "rules" ? f.by : null;
    g.decision = DECISIONS.indexOf(f.decision) >= 0 ? f.decision : null;
    g.score = num(f.score, 0, 100);
    g.mode = f.mode === "apply" || f.mode === "page" ? f.mode : null;
    g.first = f.first === true;
    g.shocking = f.shocking === true;
    var sc = obj(f.scores), scores = {};
    if (sc) SCORE_KEYS.forEach(function (k) {
      if (k === "subject") { if (/^[a-z]{2,12}$/.test(sc[k] || "")) scores[k] = sc[k]; return; }
      var v = num(sc[k], 0, 1); if (v != null) scores[k] = v;
    });
    g.scores = scores;
    var bl = obj(f.blurred);
    g.blurred = bl ? { faces: num(bl.faces, 0, 99) || 0, plates: num(bl.plates, 0, 99) || 0 } : null;
    var r = obj(o && o.review);
    g.review = r ? { text: str(r.text, 500), rating: num(r.rating, 0, 5), hidden: r.hidden === true } : null;
    var p = obj(o && o.photo);
    g.photo = p && PHOTO.test(p.url || "") ? { url: p.url, hidden: p.hidden === true } : null;
    var w = obj(o && o.who);
    g.who = w ? { name: str(w.name, 60), days: num(w.days, 0, 1e5) } : null;
    var pa = obj(o && o.partner);
    g.partner = pa ? {
      name: str(pa.name, 80), kind: /^[a-z_]{2,20}$/.test(pa.kind || "") ? pa.kind : "", status: str(pa.status, 12), website: str(pa.website, 200),
      tagline: str(pa.tagline, 100), description: str(pa.description, 400),
      links: (Array.isArray(pa.links) ? pa.links : []).map(function (l) { return str(obj(l) ? l.url : l, 200); }).filter(Boolean).slice(0, 8)
    } : null;
    var ev = obj(o && o.event);
    g.event = ev ? { name: str(ev.name, 80), status: str(ev.status, 12), starts: DAY.test(ev.starts || "") ? ev.starts : null,
                     partner: str(ev.partner, 80), tagline: str(ev.tagline, 100), description: str(ev.description, 400) } : null;
    var b = obj(o && o.bug);
    g.bug = b ? {
      summary: str(b.summary, 160), cause: str(b.cause, 200), severity: num(b.severity, 1, 3) || 1, screen: str(b.screen, 40), n: num(b.n, 0, 1e6) || 0,
      versions: (Array.isArray(b.versions) ? b.versions : []).filter(function (v) { return num(v, 1, 1e7) != null; }).slice(0, 6),
      first: str(b.first, 160), samples: (Array.isArray(b.samples) ? b.samples : []).map(function (s) { return str(s, 300); }).filter(Boolean).slice(0, 3)
    } : null;
    return g;
  }

  /** console_today's « ai »: the model's day. */
  function ai(o) {
    o = obj(o) || {};
    var modes = {};
    GUARDS.forEach(function (k) { var m = obj(o.modes) && o.modes[k]; modes[k] = MODES.indexOf(m) >= 0 ? m : null; });
    return { live: o.live === true, neurons: num(o.neurons, 0, 1e7) || 0, cap: num(o.cap, 0, 1e7), modes: modes };
  }

  function reasons(G, it) { return it.g.reasons.map(function (r) { return G.r[r] || r; }); }
  function where(G, it) {
    var g = it.g;
    return it.spot ? it.spot.name : g.partner ? g.partner.name : g.event ? g.event.name : g.who ? (g.who.name || G.someone) : "#" + it.id;
  }

  /**
   * What a guard line says and offers: {title, why[], primary, more[], labels{}}. An action is one of release, keep, check,
   * hold, done, ignore, see (the details), undo; labels give an action its words for this line.
   */
  function words(G, it, cx) {
    var g = it.g, w = { title: "", why: reasons(G, it), primary: "see", more: [], labels: {} }, at = where(G, it);
    if (g.by === "model") w.why.push(G.byModel);
    if (it.kind === "photo" || it.kind === "review") {
      var held = !g.observe;
      w.title = (it.kind === "photo" ? (held ? G.photoHeld : G.photoSeen) : held ? G.reviewHeld : G.reviewSeen)(at);
      w.primary = held ? "release" : "keep";
      w.more = held ? ["keep", "see"] : ["see", "ignore"];
      w.labels.keep = held ? G.keepHidden : G.keepHide;
    } else if (it.kind === "point") {
      w.title = (g.observe ? G.pointSeen : G.pointHeld)(at);
      w.primary = g.observe ? "see" : "release";
      w.more = g.observe ? ["ignore"] : ["see", "ignore"];
    } else if (it.kind === "account") {
      w.title = G.account(at, cx.nf(g.score || 0));
      if (g.who && g.who.days != null) w.why.push(g.who.days === 0 ? G.ageNew : G.age(cx.nf(g.who.days), g.who.days));
      if (it.auto === "asked" || it.auto === "restrained") {
        w.primary = "ignore"; w.labels.ignore = G.keepAsIs; w.more = it.auto === "asked" ? ["hold"] : [];
      } else { w.primary = "check"; w.more = ["hold", "ignore"]; }
    } else if (it.kind === "partner") {
      if (g.mode === "apply") { w.title = G.partnerApply(at); w.primary = "release"; w.labels.release = G.approveP; w.more = ["see", "ignore"]; }
      else if (g.observe) { w.title = G.partnerSeen(at); w.more = ["ignore"]; }
      else { w.title = G.partnerPage(at); w.primary = "release"; w.labels.release = G.publishChange; w.labels.keep = G.keepRefuse; w.more = ["keep", "see"]; }
    } else if (it.kind === "event") {
      w.title = G.event(at);
      if (g.event && g.event.partner) w.why.unshift(G.byPartner(g.event.partner));
      if (g.first) w.why.push(G.eventFirst);
      if (g.observe) { w.more = ["ignore"]; } else { w.primary = "release"; w.more = ["see", "ignore"]; }
    } else if (it.kind === "bugs") {
      var b = g.bug || { severity: 1, n: 0, summary: "", first: "", screen: "", versions: [] };
      w.title = G.bugs(b.summary || b.first || G.bugNone, cx.nf(b.n), b.n);
      w.why.unshift(G.sev[b.severity - 1]);
      if (b.screen) w.why.push(G.screen(b.screen));
      w.primary = "done"; w.more = ["see", "ignore"];
    }
    return w;
  }

  /** The day's summary line of a guard's automatic action. */
  function autoLine(G, it, cx) {
    var at = it.kind === "review" ? (it.spot ? G.aReviewAt(it.spot.name) : G.aReview) : it.kind === "photo" ? (it.spot ? G.aPhotoAt(it.spot.name) : G.aPhoto) : where(G, it);
    if (it.auto === "held") return G.autoHeld(at, reasons(G, it).slice(0, 2).join(", ") || G.r.unchecked);
    if (it.auto === "blurred") return G.autoBlurred(at);
    if (it.auto === "asked") return G.autoAsked(at);
    if (it.auto === "restrained") return G.autoRestrained(at);
    if (it.auto === "published") return G.autoPublished(at);
    return G.autoExpiredG(at);
  }

  /** Whether « Annuler » can follow this action in the toast (an approval the partner was told of can't be undone here). */
  function undoable(it, action) {
    return !(action === "release" && (it.kind === "event" || (it.kind === "partner" && it.g && it.g.mode === "apply")));
  }
  /** An approval the partner is told of at once: asked before it goes. */
  function confirms(it, action) { return !undoable(it, action); }

  /**
   * The day in one sentence (a template, no model): « Rien d'urgent ; 2 points d'eau probablement en panne à Québec ;
   * 1 photo douteuse ». [items] are the open lines, [held] the shield's queue; [city](id) a city's name.
   */
  function summary(G, items, held, important, cx) {
    var open = items.filter(function (i) { return i.state === "open"; }), parts = [];
    var by = {}, cities = [], rest = 0;
    open.filter(function (i) { return i.kind === "broken"; }).forEach(function (i) {
      var o = i.spot && i.spot.orgs.length ? i.spot.orgs[0] : null;
      if (o == null) { rest++; return; }
      if (!by[o]) { by[o] = 0; cities.push(o); }
      by[o]++;
    });
    cities.sort(function (a, b) { return by[b] - by[a] || a - b; });
    cities.forEach(function (o, k) { if (k < 2) parts.push(G.sumBroken(cx.nf(by[o]), by[o], cx.name("org:" + o))); else rest += by[o]; });
    if (rest) parts.push(G.sumBroken(cx.nf(rest), rest, ""));
    var count = function (kinds) { return open.filter(function (i) { return kinds.indexOf(i.kind) >= 0; }).length; };
    [[["photo"], "sumPhotos"], [["review"], "sumReviews"], [["point"], "sumPoints"], [["account"], "sumAccounts"],
     [["partner", "event"], "sumPages"], [["bugs"], "sumBugs"], [["change"], "sumChanges"]].forEach(function (p) {
      var n = count(p[0]);
      if (n) parts.push(G[p[1]](cx.nf(n), n));
    });
    if (held) parts.push(G.sumHeld(cx.nf(held), held));
    return [important ? G.sumUrgent(cx.nf(important), important) : G.sumNone].concat(parts).join(G.sep);
  }

  /** The model's day: its use against the cap, or why it isn't running; the guards' switches when one isn't « on ». */
  function aiLines(G, a, cx) {
    var out = [a.cap === 0 ? G.aiOff : a.live ? G.aiLine(cx.nf(Math.round(a.neurons)), cx.nf(a.cap == null ? 8000 : a.cap)) : G.aiIdle];
    var odd = GUARDS.filter(function (k) { return a.modes[k] && a.modes[k] !== "on"; });
    if (odd.length) out.push(G.modesL(odd.map(function (k) { return G.guard[k] + " : ".slice(G.colon ? 0 : 1) + G.mode[a.modes[k]]; }).join(", ")));
    return out;
  }

  // The console's 7 languages (docs/translations-glossary.md): French « tu », Spanish « tú », German « du », Romanian ș ț
  // and « de » from 20, Japanese without あなた, pt-BR without « num/numa », US English without "spot".
  var STRINGS = {
    en: {
      r: {
        link: "a link", email: "an email address", phone: "a phone number", insult: "insults", hate: "hate", spam: "advertising",
        scam: "scam words", sexual: "sexual content", personal: "personal details", threat: "a threat", shocking: "shocking image",
        not_water_people: "mostly people, not the water point", not_water_screen: "a screenshot or a screen", not_water_other: "neither a water point nor toilets",
        stock: "looks taken from the internet", mostly_people: "people fill the picture", face_unplaced: "a face the model couldn't place for the blur",
        plate_unplaced: "a plate the model couldn't place for the blur", unchecked: "couldn't be checked (daily limit or model down)",
        capture_suspicious: "the capture record doesn't match", duplicate: "a point of the same kind within 25 m", burst: "many points in a short time",
        quick: "3 points within an hour", no_proof: "no on-site proof", mock: "simulated position", not_on_site: "the phone wasn't there",
        campaign: "part of a coordinated campaign", risky: "the shield rates the account risky", low_trust: "new contributor",
        brand_new: "account created less than an hour ago", shield: "already held by the shield", shield_risk: "the shield's risk score",
        shared_phone: "a phone shared by 3 accounts or more", network_burst: "4 accounts or more writing from one network",
        disposable_email: "disposable email address", new_and_busy: "new and very active", machine_timing: "machine-regular timing",
        never_sleeps: "active 20 hours out of 24", emulator: "emulator", faked_position: "faked position this week",
        link_short: "a shortened link", link_ip: "a link to a bare IP address", link_punycode: "a lookalike domain", link_login: "a link hiding a login",
        link_tld: "a link on a cheap domain", link_brand: "a link imitating WaterNow", link_http: "an unencrypted link"
      },
      byModel: "according to the model", someone: "a member",
      photoHeld: function (w) { return "Photo held: " + w; }, photoSeen: function (w) { return "Photo flagged (watching only): " + w; },
      reviewHeld: function (w) { return "Review hidden: " + w; }, reviewSeen: function (w) { return "Review flagged (watching only): " + w; },
      pointHeld: function (w) { return "New point held: " + w; }, pointSeen: function (w) { return "New point flagged (watching only): " + w; },
      account: function (w, s) { return "Suspicious account: " + w + " (score " + s + ")"; },
      ageNew: "account created today", age: function (s, n) { return "account " + s + " day" + (n === 1 ? "" : "s") + " old"; },
      partnerApply: function (w) { return "New partner request: " + w; }, partnerPage: function (w) { return "Page change held: " + w; },
      partnerSeen: function (w) { return "Partner page flagged (watching only): " + w; },
      event: function (w) { return "Event to check: " + w; }, byPartner: function (p) { return "by " + p; }, eventFirst: "this partner's first event",
      bugs: function (t, s, n) { return t + " (" + s + " report" + (n === 1 ? "" : "s") + ")"; }, bugNone: "Bug report",
      sev: ["minor", "something doesn't work", "crash or lost data"], screen: function (s) { return "screen: " + s; },
      keepHidden: "Keep hidden", release: "Publish", keepHide: "Hide", keepRefuse: "Refuse the change", approveP: "Approve", publishChange: "Publish the change",
      check: "Ask for a check", hold: "Hold their contributions", done: "Fixed", keepAsIs: "Keep as is", map: "View on the map",
      toast: { release: "Published.", keep: "Kept hidden.", check: "Check requested.", hold: "Contributions held for 7 days.", done: "Marked fixed.",
               approved: "Approved: the partner is told.", refused: "Change refused." },
      confirmPublish: "Publish it? The partner is told at once, and this can't be undone here.",
      changed: "The partner has changed the page since: nothing was taken back.",
      noPower: "This account doesn't have the power for this kind of line.",
      aReview: "A review", aPhoto: "A photo", aReviewAt: function (w) { return "A review at " + w; }, aPhotoAt: function (w) { return "A photo of " + w; },
      autoHeld: function (w, r) { return w + ": held automatically (" + r + ")"; },
      autoBlurred: function (w) { return w + ": faces or plates blurred before publishing"; },
      autoAsked: function (w) { return w + ": asked for a check"; }, autoRestrained: function (w) { return w + ": contributions held for 7 days"; },
      autoPublished: function (w) { return w + ": published after a clean check"; }, autoExpiredG: function (w) { return w + ": no news for 14 days, taken off the list"; },
      sumTitle: "The day in one sentence", sumNone: "Nothing urgent", sep: "; ",
      sumUrgent: function (s) { return s + " urgent"; },
      sumBroken: function (s, n, c) { return s + " water point" + (n === 1 ? "" : "s") + " probably broken" + (c ? " in " + c : ""); },
      sumPhotos: function (s, n) { return s + " doubtful photo" + (n === 1 ? "" : "s"); },
      sumReviews: function (s, n) { return s + " hidden review" + (n === 1 ? "" : "s"); },
      sumPoints: function (s, n) { return s + " new point" + (n === 1 ? "" : "s") + " to check"; },
      sumAccounts: function (s, n) { return s + " suspicious account" + (n === 1 ? "" : "s"); },
      sumPages: function (s, n) { return s + (n === 1 ? " partner page or event" : " partner pages or events") + " to check"; },
      sumBugs: function (s, n) { return s + " bug" + (n === 1 ? "" : "s") + " to sort"; },
      sumChanges: function (s, n) { return s + " unusual change" + (n === 1 ? "" : "s"); },
      sumHeld: function (s, n) { return s + " item" + (n === 1 ? "" : "s") + " held by the shield"; },
      aiLine: function (u, c) { return "Analysis model: " + u + " of " + c + " neurons used today (free up to 10,000)."; },
      aiIdle: "Analysis model not running: the guards use their rules and the rest waits for the team.",
      aiOff: "Analysis model off (daily limit 0): the rules keep working.",
      modesL: function (l) { return "Guards: " + l + "."; }, colon: false,
      mode: { on: "on", observe: "watching only", off: "off" },
      guard: { photo: "photos", review: "reviews", point: "new points", account: "accounts", partner: "partners and events", bugs: "bug reports" },
      dText: "The review", dProposal: "What the partner wants to publish", dScores: "What the model saw", dShow: "Show the photo",
      dShocking: "Blurred: the model found it shocking.", dSamples: "Latest reports", dCause: function (s) { return "Likely cause: " + s; },
      dVersions: function (s) { return "App versions: " + s; }, dNoPhoto: "The photo can't be shown here.", dLinks: "Links",
      details: "Details"
    },
    fr: {
      r: {
        link: "un lien", email: "une adresse courriel", phone: "un numéro de téléphone", insult: "des insultes", hate: "de la haine", spam: "de la publicité",
        scam: "des mots d'arnaque", sexual: "du contenu sexuel", personal: "des renseignements personnels", threat: "une menace", shocking: "image choquante",
        not_water_people: "surtout des personnes, pas le point d'eau", not_water_screen: "une capture d'écran ou un écran", not_water_other: "ni un point d'eau ni des toilettes",
        stock: "semble prise sur Internet", mostly_people: "des personnes remplissent l'image", face_unplaced: "un visage que le modèle n'a pas pu situer pour le flou",
        plate_unplaced: "une plaque que le modèle n'a pas pu situer pour le flou", unchecked: "pas pu être vérifié (limite du jour ou modèle arrêté)",
        capture_suspicious: "la preuve de prise de vue ne correspond pas", duplicate: "un point du même type à moins de 25 m", burst: "beaucoup de points en peu de temps",
        quick: "3 points en moins d'une heure", no_proof: "pas de preuve sur place", mock: "position simulée", not_on_site: "le téléphone n'était pas sur place",
        campaign: "fait partie d'une campagne coordonnée", risky: "le Bouclier juge le compte risqué", low_trust: "nouveau contributeur",
        brand_new: "compte créé il y a moins d'une heure", shield: "déjà retenu par le Bouclier", shield_risk: "le score de risque du Bouclier",
        shared_phone: "un téléphone partagé par 3 comptes ou plus", network_burst: "4 comptes ou plus écrivent depuis un même réseau",
        disposable_email: "adresse courriel jetable", new_and_busy: "nouveau et très actif", machine_timing: "un rythme régulier de machine",
        never_sleeps: "actif 20 heures sur 24", emulator: "émulateur", faked_position: "position truquée cette semaine",
        link_short: "un lien raccourci", link_ip: "un lien vers une adresse IP", link_punycode: "un nom de domaine imitateur", link_login: "un lien qui cache un identifiant",
        link_tld: "un lien sur un domaine bon marché", link_brand: "un lien qui imite WaterNow", link_http: "un lien non chiffré"
      },
      byModel: "selon le modèle", someone: "un membre",
      photoHeld: function (w) { return "Photo retenue : " + w; }, photoSeen: function (w) { return "Photo signalée (observation seulement) : " + w; },
      reviewHeld: function (w) { return "Avis masqué : " + w; }, reviewSeen: function (w) { return "Avis signalé (observation seulement) : " + w; },
      pointHeld: function (w) { return "Nouveau point retenu : " + w; }, pointSeen: function (w) { return "Nouveau point signalé (observation seulement) : " + w; },
      account: function (w, s) { return "Compte suspect : " + w + " (score " + s + ")"; },
      ageNew: "compte créé aujourd'hui", age: function (s, n) { return "compte créé il y a " + s + " jour" + (n > 1 ? "s" : ""); },
      partnerApply: function (w) { return "Nouvelle demande de partenaire : " + w; }, partnerPage: function (w) { return "Changement de page retenu : " + w; },
      partnerSeen: function (w) { return "Page de partenaire signalée (observation seulement) : " + w; },
      event: function (w) { return "Événement à vérifier : " + w; }, byPartner: function (p) { return "par " + p; }, eventFirst: "premier événement de ce partenaire",
      bugs: function (t, s, n) { return t + " (" + s + " rapport" + (n > 1 ? "s" : "") + ")"; }, bugNone: "Rapport de bogue",
      sev: ["mineur", "quelque chose ne marche pas", "plantage ou données perdues"], screen: function (s) { return "écran : " + s; },
      keepHidden: "Garder masqué", release: "Publier", keepHide: "Masquer", keepRefuse: "Refuser le changement", approveP: "Approuver", publishChange: "Publier le changement",
      check: "Demander une vérification", hold: "Retenir ses contributions", done: "Résolu", keepAsIs: "Garder ainsi", map: "Voir sur la carte",
      toast: { release: "Publié.", keep: "Gardé masqué.", check: "Vérification demandée.", hold: "Contributions retenues pour 7 jours.", done: "Marqué résolu.",
               approved: "Approuvé : le partenaire est averti.", refused: "Changement refusé." },
      confirmPublish: "Publier ? Le partenaire est averti tout de suite et ça ne s'annule pas ici.",
      changed: "Le partenaire a modifié la page depuis : rien n'a été annulé.",
      noPower: "Ce compte n'a pas le pouvoir pour ce genre de ligne.",
      aReview: "Un avis", aPhoto: "Une photo", aReviewAt: function (w) { return "Un avis sur " + w; }, aPhotoAt: function (w) { return "Une photo de " + w; },
      autoHeld: function (w, r) { return w + " : retenu automatiquement (" + r + ")"; },
      autoBlurred: function (w) { return w + " : visages ou plaques floutés avant publication"; },
      autoAsked: function (w) { return w + " : vérification demandée"; }, autoRestrained: function (w) { return w + " : contributions retenues pour 7 jours"; },
      autoPublished: function (w) { return w + " : publié après une vérification sans problème"; },
      autoExpiredG: function (w) { return w + " : sans nouvelles depuis 14 jours, retiré de la liste"; },
      sumTitle: "La journée en une phrase", sumNone: "Rien d'urgent", sep: " ; ",
      sumUrgent: function (s, n) { return s + " urgent" + (n > 1 ? "s" : ""); },
      sumBroken: function (s, n, c) { return s + " point" + (n > 1 ? "s" : "") + " d'eau probablement en panne" + (c ? " à " + c : ""); },
      sumPhotos: function (s, n) { return s + " photo" + (n > 1 ? "s" : "") + " douteuse" + (n > 1 ? "s" : ""); },
      sumReviews: function (s, n) { return s + " avis masqué" + (n > 1 ? "s" : ""); },
      sumPoints: function (s, n) { return s + (n > 1 ? " nouveaux points" : " nouveau point") + " à vérifier"; },
      sumAccounts: function (s, n) { return s + " compte" + (n > 1 ? "s" : "") + " suspect" + (n > 1 ? "s" : ""); },
      sumPages: function (s, n) { return s + (n > 1 ? " pages ou événements" : " page ou événement") + " de partenaire à vérifier"; },
      sumBugs: function (s, n) { return s + " bogue" + (n > 1 ? "s" : "") + " à trier"; },
      sumChanges: function (s, n) { return s + " variation" + (n > 1 ? "s" : "") + " inhabituelle" + (n > 1 ? "s" : ""); },
      sumHeld: function (s, n) { return s + " contenu" + (n > 1 ? "s" : "") + " retenu" + (n > 1 ? "s" : "") + " par le Bouclier"; },
      aiLine: function (u, c) { return "Modèle d'analyse : " + u + " neurones utilisés sur " + c + " aujourd'hui (gratuit jusqu'à 10 000)."; },
      aiIdle: "Modèle d'analyse arrêté : les gardes appliquent leurs règles et le reste attend l'équipe.",
      aiOff: "Modèle d'analyse éteint (limite du jour à 0) : les règles continuent.",
      modesL: function (l) { return "Gardes : " + l + "."; }, colon: true,
      mode: { on: "actif", observe: "observation seulement", off: "éteint" },
      guard: { photo: "photos", review: "avis", point: "nouveaux points", account: "comptes", partner: "partenaires et événements", bugs: "rapports de bogue" },
      dText: "L'avis", dProposal: "Ce que le partenaire veut publier", dScores: "Ce que le modèle a vu", dShow: "Afficher la photo",
      dShocking: "Floutée : le modèle la juge choquante.", dSamples: "Derniers rapports", dCause: function (s) { return "Cause probable : " + s; },
      dVersions: function (s) { return "Versions de l'appli : " + s; }, dNoPhoto: "La photo ne peut pas s'afficher ici.", dLinks: "Liens",
      details: "Détails"
    },
    es: {
      r: {
        link: "un enlace", email: "una dirección de correo", phone: "un número de teléfono", insult: "insultos", hate: "odio", spam: "publicidad",
        scam: "palabras de estafa", sexual: "contenido sexual", personal: "datos personales", threat: "una amenaza", shocking: "imagen impactante",
        not_water_people: "sobre todo personas, no el punto de agua", not_water_screen: "una captura o una pantalla", not_water_other: "ni un punto de agua ni baños",
        stock: "parece sacada de internet", mostly_people: "las personas llenan la imagen", face_unplaced: "una cara que el modelo no pudo ubicar para difuminarla",
        plate_unplaced: "una matrícula que el modelo no pudo ubicar para difuminarla", unchecked: "no se pudo revisar (límite del día o modelo caído)",
        capture_suspicious: "el registro de la toma no coincide", duplicate: "un punto del mismo tipo a menos de 25 m", burst: "muchos puntos en poco tiempo",
        quick: "3 puntos en menos de una hora", no_proof: "sin prueba en el lugar", mock: "posición simulada", not_on_site: "el teléfono no estaba allí",
        campaign: "parte de una campaña coordinada", risky: "el escudo considera la cuenta riesgosa", low_trust: "colaborador nuevo",
        brand_new: "cuenta creada hace menos de una hora", shield: "ya retenido por el escudo", shield_risk: "la puntuación de riesgo del escudo",
        shared_phone: "un teléfono compartido por 3 cuentas o más", network_burst: "4 cuentas o más escriben desde una misma red",
        disposable_email: "correo desechable", new_and_busy: "nueva y muy activa", machine_timing: "un ritmo regular de máquina",
        never_sleeps: "activa 20 horas de 24", emulator: "emulador", faked_position: "posición falsificada esta semana",
        link_short: "un enlace acortado", link_ip: "un enlace a una dirección IP", link_punycode: "un dominio que imita a otro", link_login: "un enlace que esconde un usuario",
        link_tld: "un enlace en un dominio barato", link_brand: "un enlace que imita a WaterNow", link_http: "un enlace sin cifrar"
      },
      byModel: "según el modelo", someone: "un miembro",
      photoHeld: function (w) { return "Foto retenida: " + w; }, photoSeen: function (w) { return "Foto señalada (solo observación): " + w; },
      reviewHeld: function (w) { return "Reseña oculta: " + w; }, reviewSeen: function (w) { return "Reseña señalada (solo observación): " + w; },
      pointHeld: function (w) { return "Punto nuevo retenido: " + w; }, pointSeen: function (w) { return "Punto nuevo señalado (solo observación): " + w; },
      account: function (w, s) { return "Cuenta sospechosa: " + w + " (puntuación " + s + ")"; },
      ageNew: "cuenta creada hoy", age: function (s, n) { return "cuenta creada hace " + s + " día" + (n === 1 ? "" : "s"); },
      partnerApply: function (w) { return "Nueva solicitud de socio: " + w; }, partnerPage: function (w) { return "Cambio de página retenido: " + w; },
      partnerSeen: function (w) { return "Página de socio señalada (solo observación): " + w; },
      event: function (w) { return "Evento por revisar: " + w; }, byPartner: function (p) { return "de " + p; }, eventFirst: "primer evento de este socio",
      bugs: function (t, s, n) { return t + " (" + s + " informe" + (n === 1 ? "" : "s") + ")"; }, bugNone: "Informe de fallo",
      sev: ["menor", "algo no funciona", "cierre inesperado o datos perdidos"], screen: function (s) { return "pantalla: " + s; },
      keepHidden: "Mantener oculto", release: "Publicar", keepHide: "Ocultar", keepRefuse: "Rechazar el cambio", approveP: "Aprobar", publishChange: "Publicar el cambio",
      check: "Pedir una verificación", hold: "Retener sus aportes", done: "Resuelto", keepAsIs: "Dejar así", map: "Ver en el mapa",
      toast: { release: "Publicado.", keep: "Sigue oculto.", check: "Verificación pedida.", hold: "Aportes retenidos durante 7 días.", done: "Marcado como resuelto.",
               approved: "Aprobado: el socio recibe el aviso.", refused: "Cambio rechazado." },
      confirmPublish: "¿Publicar? El socio recibe el aviso enseguida y esto no se deshace aquí.",
      changed: "El socio cambió la página desde entonces: no se deshizo nada.",
      noPower: "Esta cuenta no tiene permiso para este tipo de línea.",
      aReview: "Una reseña", aPhoto: "Una foto", aReviewAt: function (w) { return "Una reseña de " + w; }, aPhotoAt: function (w) { return "Una foto de " + w; },
      autoHeld: function (w, r) { return w + ": retenido automáticamente (" + r + ")"; },
      autoBlurred: function (w) { return w + ": caras o matrículas difuminadas antes de publicar"; },
      autoAsked: function (w) { return w + ": verificación pedida"; }, autoRestrained: function (w) { return w + ": aportes retenidos durante 7 días"; },
      autoPublished: function (w) { return w + ": publicado tras una revisión sin problemas"; },
      autoExpiredG: function (w) { return w + ": sin novedades en 14 días, retirado de la lista"; },
      sumTitle: "El día en una frase", sumNone: "Nada urgente", sep: "; ",
      sumUrgent: function (s, n) { return s + " urgente" + (n === 1 ? "" : "s"); },
      sumBroken: function (s, n, c) { return s + " punto" + (n === 1 ? "" : "s") + " de agua probablemente averiado" + (n === 1 ? "" : "s") + (c ? " en " + c : ""); },
      sumPhotos: function (s, n) { return s + " foto" + (n === 1 ? "" : "s") + " dudosa" + (n === 1 ? "" : "s"); },
      sumReviews: function (s, n) { return s + " reseña" + (n === 1 ? "" : "s") + " oculta" + (n === 1 ? "" : "s"); },
      sumPoints: function (s, n) { return s + (n === 1 ? " punto nuevo" : " puntos nuevos") + " por revisar"; },
      sumAccounts: function (s, n) { return s + " cuenta" + (n === 1 ? "" : "s") + " sospechosa" + (n === 1 ? "" : "s"); },
      sumPages: function (s, n) { return s + (n === 1 ? " página o evento" : " páginas o eventos") + " de socios por revisar"; },
      sumBugs: function (s, n) { return s + " fallo" + (n === 1 ? "" : "s") + " por clasificar"; },
      sumChanges: function (s, n) { return s + (n === 1 ? " cambio inusual" : " cambios inusuales"); },
      sumHeld: function (s, n) { return s + " contenido" + (n === 1 ? "" : "s") + " retenido" + (n === 1 ? "" : "s") + " por el escudo"; },
      aiLine: function (u, c) { return "Modelo de análisis: " + u + " de " + c + " neuronas usadas hoy (gratis hasta 10 000)."; },
      aiIdle: "Modelo de análisis detenido: las guardias aplican sus reglas y lo demás espera al equipo.",
      aiOff: "Modelo de análisis apagado (límite diario 0): las reglas siguen funcionando.",
      modesL: function (l) { return "Guardias: " + l + "."; }, colon: false,
      mode: { on: "activa", observe: "solo observación", off: "apagada" },
      guard: { photo: "fotos", review: "reseñas", point: "puntos nuevos", account: "cuentas", partner: "socios y eventos", bugs: "informes de fallo" },
      dText: "La reseña", dProposal: "Lo que el socio quiere publicar", dScores: "Lo que vio el modelo", dShow: "Mostrar la foto",
      dShocking: "Difuminada: el modelo la considera impactante.", dSamples: "Últimos informes", dCause: function (s) { return "Causa probable: " + s; },
      dVersions: function (s) { return "Versiones de la app: " + s; }, dNoPhoto: "La foto no se puede mostrar aquí.", dLinks: "Enlaces",
      details: "Detalles"
    },
    de: {
      r: {
        link: "ein Link", email: "eine E-Mail-Adresse", phone: "eine Telefonnummer", insult: "Beleidigungen", hate: "Hass", spam: "Werbung",
        scam: "Betrugswörter", sexual: "sexuelle Inhalte", personal: "persönliche Daten", threat: "eine Drohung", shocking: "verstörendes Bild",
        not_water_people: "vor allem Menschen, nicht die Wasserstelle", not_water_screen: "ein Screenshot oder ein Bildschirm", not_water_other: "weder Wasserstelle noch Toilette",
        stock: "wirkt wie aus dem Internet", mostly_people: "Menschen füllen das Bild", face_unplaced: "ein Gesicht, das das Modell zum Verpixeln nicht finden konnte",
        plate_unplaced: "ein Kennzeichen, das das Modell zum Verpixeln nicht finden konnte", unchecked: "konnte nicht geprüft werden (Tageslimit oder Modell aus)",
        capture_suspicious: "der Aufnahmenachweis passt nicht", duplicate: "ein Punkt derselben Art im Umkreis von 25 m", burst: "viele Punkte in kurzer Zeit",
        quick: "3 Punkte in unter einer Stunde", no_proof: "kein Nachweis vor Ort", mock: "simulierte Position", not_on_site: "das Handy war nicht vor Ort",
        campaign: "Teil einer koordinierten Kampagne", risky: "der Schild stuft das Konto als riskant ein", low_trust: "neues Mitglied",
        brand_new: "Konto vor weniger als einer Stunde erstellt", shield: "schon vom Schild zurückgehalten", shield_risk: "der Risikowert des Schilds",
        shared_phone: "ein Handy, das 3 oder mehr Konten nutzen", network_burst: "4 oder mehr Konten schreiben aus einem Netz",
        disposable_email: "Wegwerf-E-Mail-Adresse", new_and_busy: "neu und sehr aktiv", machine_timing: "maschinenhaft gleichmäßiger Takt",
        never_sleeps: "20 von 24 Stunden aktiv", emulator: "Emulator", faked_position: "diese Woche gefälschte Position",
        link_short: "ein Kurzlink", link_ip: "ein Link auf eine IP-Adresse", link_punycode: "eine Doppelgänger-Domain", link_login: "ein Link mit verstecktem Login",
        link_tld: "ein Link auf einer Billig-Domain", link_brand: "ein Link, der WaterNow nachahmt", link_http: "ein unverschlüsselter Link"
      },
      byModel: "laut Modell", someone: "ein Mitglied",
      photoHeld: function (w) { return "Foto zurückgehalten: " + w; }, photoSeen: function (w) { return "Foto gemeldet (nur beobachtet): " + w; },
      reviewHeld: function (w) { return "Bewertung verborgen: " + w; }, reviewSeen: function (w) { return "Bewertung gemeldet (nur beobachtet): " + w; },
      pointHeld: function (w) { return "Neuer Punkt zurückgehalten: " + w; }, pointSeen: function (w) { return "Neuer Punkt gemeldet (nur beobachtet): " + w; },
      account: function (w, s) { return "Verdächtiges Konto: " + w + " (Wert " + s + ")"; },
      ageNew: "Konto heute erstellt", age: function (s, n) { return "Konto seit " + s + " Tag" + (n === 1 ? "" : "en"); },
      partnerApply: function (w) { return "Neue Partneranfrage: " + w; }, partnerPage: function (w) { return "Seitenänderung zurückgehalten: " + w; },
      partnerSeen: function (w) { return "Partnerseite gemeldet (nur beobachtet): " + w; },
      event: function (w) { return "Veranstaltung zu prüfen: " + w; }, byPartner: function (p) { return "von " + p; }, eventFirst: "erste Veranstaltung dieses Partners",
      bugs: function (t, s, n) { return t + " (" + s + (n === 1 ? " Meldung" : " Meldungen") + ")"; }, bugNone: "Fehlermeldung",
      sev: ["kleinerer Fehler", "etwas funktioniert nicht", "Absturz oder verlorene Daten"], screen: function (s) { return "Bildschirm: " + s; },
      keepHidden: "Verborgen lassen", release: "Veröffentlichen", keepHide: "Verbergen", keepRefuse: "Änderung ablehnen", approveP: "Bestätigen", publishChange: "Änderung veröffentlichen",
      check: "Prüfung anfordern", hold: "Beiträge zurückhalten", done: "Behoben", keepAsIs: "So lassen", map: "Auf der Karte ansehen",
      toast: { release: "Veröffentlicht.", keep: "Bleibt verborgen.", check: "Prüfung angefordert.", hold: "Beiträge 7 Tage zurückgehalten.", done: "Als behoben markiert.",
               approved: "Bestätigt: der Partner wird benachrichtigt.", refused: "Änderung abgelehnt." },
      confirmPublish: "Veröffentlichen? Der Partner erfährt es sofort, und hier lässt es sich nicht rückgängig machen.",
      changed: "Der Partner hat die Seite seitdem geändert: Nichts wurde zurückgenommen.",
      noPower: "Dieses Konto hat für diese Art von Zeile keine Berechtigung.",
      aReview: "Eine Bewertung", aPhoto: "Ein Foto", aReviewAt: function (w) { return "Eine Bewertung zu " + w; }, aPhotoAt: function (w) { return "Ein Foto von " + w; },
      autoHeld: function (w, r) { return w + ": automatisch zurückgehalten (" + r + ")"; },
      autoBlurred: function (w) { return w + ": Gesichter oder Kennzeichen vor dem Veröffentlichen verpixelt"; },
      autoAsked: function (w) { return w + ": Prüfung angefordert"; }, autoRestrained: function (w) { return w + ": Beiträge 7 Tage zurückgehalten"; },
      autoPublished: function (w) { return w + ": nach unauffälliger Prüfung veröffentlicht"; },
      autoExpiredG: function (w) { return w + ": seit 14 Tagen keine Neuigkeiten, von der Liste genommen"; },
      sumTitle: "Der Tag in einem Satz", sumNone: "Nichts Dringendes", sep: "; ",
      sumUrgent: function (s) { return s + " dringend"; },
      sumBroken: function (s, n, c) { return s + (n === 1 ? " Wasserstelle" : " Wasserstellen") + " wahrscheinlich defekt" + (c ? " in " + c : ""); },
      sumPhotos: function (s, n) { return s + (n === 1 ? " zweifelhaftes Foto" : " zweifelhafte Fotos"); },
      sumReviews: function (s, n) { return s + (n === 1 ? " verborgene Bewertung" : " verborgene Bewertungen"); },
      sumPoints: function (s, n) { return s + (n === 1 ? " neuer Punkt" : " neue Punkte") + " zu prüfen"; },
      sumAccounts: function (s, n) { return s + (n === 1 ? " verdächtiges Konto" : " verdächtige Konten"); },
      sumPages: function (s, n) { return s + (n === 1 ? " Partnerseite oder Veranstaltung" : " Partnerseiten oder Veranstaltungen") + " zu prüfen"; },
      sumBugs: function (s) { return s + " Fehler zu sortieren"; },
      sumChanges: function (s, n) { return s + (n === 1 ? " ungewöhnliche Veränderung" : " ungewöhnliche Veränderungen"); },
      sumHeld: function (s, n) { return s + (n === 1 ? " vom Schild zurückgehaltener Inhalt" : " vom Schild zurückgehaltene Inhalte"); },
      aiLine: function (u, c) { return "Analysemodell: heute " + u + " von " + c + " Neuronen verbraucht (bis 10.000 kostenlos)."; },
      aiIdle: "Analysemodell läuft nicht: die Wächter nutzen ihre Regeln, der Rest wartet auf das Team.",
      aiOff: "Analysemodell aus (Tageslimit 0): die Regeln arbeiten weiter.",
      modesL: function (l) { return "Wächter: " + l + "."; }, colon: false,
      mode: { on: "an", observe: "nur beobachten", off: "aus" },
      guard: { photo: "Fotos", review: "Bewertungen", point: "neue Punkte", account: "Konten", partner: "Partner und Veranstaltungen", bugs: "Fehlermeldungen" },
      dText: "Die Bewertung", dProposal: "Was der Partner veröffentlichen will", dScores: "Was das Modell gesehen hat", dShow: "Foto zeigen",
      dShocking: "Unscharf: das Modell hält es für verstörend.", dSamples: "Letzte Meldungen", dCause: function (s) { return "Wahrscheinliche Ursache: " + s; },
      dVersions: function (s) { return "App-Versionen: " + s; }, dNoPhoto: "Das Foto kann hier nicht angezeigt werden.", dLinks: "Links",
      details: "Details"
    },
    pt: {
      r: {
        link: "um link", email: "um endereço de e-mail", phone: "um número de telefone", insult: "insultos", hate: "ódio", spam: "propaganda",
        scam: "palavras de golpe", sexual: "conteúdo sexual", personal: "dados pessoais", threat: "uma ameaça", shocking: "imagem chocante",
        not_water_people: "principalmente pessoas, não o ponto de água", not_water_screen: "um print ou uma tela", not_water_other: "nem ponto de água nem banheiro",
        stock: "parece tirada da internet", mostly_people: "pessoas ocupam a imagem", face_unplaced: "um rosto que o modelo não conseguiu localizar para desfocar",
        plate_unplaced: "uma placa que o modelo não conseguiu localizar para desfocar", unchecked: "não pôde ser verificado (limite do dia ou modelo parado)",
        capture_suspicious: "o registro da captura não confere", duplicate: "um ponto do mesmo tipo a menos de 25 m", burst: "muitos pontos em pouco tempo",
        quick: "3 pontos em menos de uma hora", no_proof: "sem prova no local", mock: "posição simulada", not_on_site: "o celular não estava no local",
        campaign: "parte de uma campanha coordenada", risky: "o escudo considera a conta arriscada", low_trust: "colaborador novo",
        brand_new: "conta criada há menos de uma hora", shield: "já retido pelo escudo", shield_risk: "a nota de risco do escudo",
        shared_phone: "um celular usado por 3 contas ou mais", network_burst: "4 contas ou mais escrevendo da mesma rede",
        disposable_email: "e-mail descartável", new_and_busy: "nova e muito ativa", machine_timing: "um ritmo regular de máquina",
        never_sleeps: "ativa 20 horas de 24", emulator: "emulador", faked_position: "posição falsificada esta semana",
        link_short: "um link encurtado", link_ip: "um link para um endereço IP", link_punycode: "um domínio que imita outro", link_login: "um link que esconde um login",
        link_tld: "um link em domínio barato", link_brand: "um link que imita o WaterNow", link_http: "um link sem criptografia"
      },
      byModel: "segundo o modelo", someone: "um membro",
      photoHeld: function (w) { return "Foto retida: " + w; }, photoSeen: function (w) { return "Foto sinalizada (só observação): " + w; },
      reviewHeld: function (w) { return "Avaliação oculta: " + w; }, reviewSeen: function (w) { return "Avaliação sinalizada (só observação): " + w; },
      pointHeld: function (w) { return "Ponto novo retido: " + w; }, pointSeen: function (w) { return "Ponto novo sinalizado (só observação): " + w; },
      account: function (w, s) { return "Conta suspeita: " + w + " (nota " + s + ")"; },
      ageNew: "conta criada hoje", age: function (s, n) { return "conta criada há " + s + " dia" + (n === 1 ? "" : "s"); },
      partnerApply: function (w) { return "Novo pedido de parceiro: " + w; }, partnerPage: function (w) { return "Mudança de página retida: " + w; },
      partnerSeen: function (w) { return "Página de parceiro sinalizada (só observação): " + w; },
      event: function (w) { return "Evento a verificar: " + w; }, byPartner: function (p) { return "de " + p; }, eventFirst: "primeiro evento deste parceiro",
      bugs: function (t, s, n) { return t + " (" + s + (n === 1 ? " relato" : " relatos") + ")"; }, bugNone: "Relato de bug",
      sev: ["menor", "algo não funciona", "travamento ou dados perdidos"], screen: function (s) { return "tela: " + s; },
      keepHidden: "Manter oculto", release: "Publicar", keepHide: "Ocultar", keepRefuse: "Recusar a mudança", approveP: "Aprovar", publishChange: "Publicar a mudança",
      check: "Pedir uma verificação", hold: "Reter as contribuições", done: "Resolvido", keepAsIs: "Deixar assim", map: "Ver no mapa",
      toast: { release: "Publicado.", keep: "Continua oculto.", check: "Verificação pedida.", hold: "Contribuições retidas por 7 dias.", done: "Marcado como resolvido.",
               approved: "Aprovado: o parceiro é avisado.", refused: "Mudança recusada." },
      confirmPublish: "Publicar? O parceiro é avisado na hora, e isso não pode ser desfeito aqui.",
      changed: "O parceiro mudou a página desde então: nada foi desfeito.",
      noPower: "Esta conta não tem permissão para este tipo de linha.",
      aReview: "Uma avaliação", aPhoto: "Uma foto", aReviewAt: function (w) { return "Uma avaliação de " + w; }, aPhotoAt: function (w) { return "Uma foto de " + w; },
      autoHeld: function (w, r) { return w + ": retido automaticamente (" + r + ")"; },
      autoBlurred: function (w) { return w + ": rostos ou placas desfocados antes da publicação"; },
      autoAsked: function (w) { return w + ": verificação pedida"; }, autoRestrained: function (w) { return w + ": contribuições retidas por 7 dias"; },
      autoPublished: function (w) { return w + ": publicado depois de uma verificação sem problemas"; },
      autoExpiredG: function (w) { return w + ": sem novidades há 14 dias, retirado da lista"; },
      sumTitle: "O dia em uma frase", sumNone: "Nada urgente", sep: "; ",
      sumUrgent: function (s, n) { return s + " urgente" + (n === 1 ? "" : "s"); },
      sumBroken: function (s, n, c) { return s + " ponto" + (n === 1 ? "" : "s") + " de água provavelmente quebrado" + (n === 1 ? "" : "s") + (c ? " em " + c : ""); },
      sumPhotos: function (s, n) { return s + " foto" + (n === 1 ? "" : "s") + " duvidosa" + (n === 1 ? "" : "s"); },
      sumReviews: function (s, n) { return s + (n === 1 ? " avaliação oculta" : " avaliações ocultas"); },
      sumPoints: function (s, n) { return s + (n === 1 ? " ponto novo" : " pontos novos") + " a verificar"; },
      sumAccounts: function (s, n) { return s + " conta" + (n === 1 ? "" : "s") + " suspeita" + (n === 1 ? "" : "s"); },
      sumPages: function (s, n) { return s + (n === 1 ? " página ou evento" : " páginas ou eventos") + " de parceiros a verificar"; },
      sumBugs: function (s, n) { return s + " bug" + (n === 1 ? "" : "s") + " a classificar"; },
      sumChanges: function (s, n) { return s + (n === 1 ? " mudança incomum" : " mudanças incomuns"); },
      sumHeld: function (s, n) { return s + " conteúdo" + (n === 1 ? "" : "s") + " retido" + (n === 1 ? "" : "s") + " pelo escudo"; },
      aiLine: function (u, c) { return "Modelo de análise: " + u + " de " + c + " neurônios usados hoje (grátis até 10.000)."; },
      aiIdle: "Modelo de análise parado: as guardas aplicam suas regras e o resto espera a equipe.",
      aiOff: "Modelo de análise desligado (limite diário 0): as regras continuam funcionando.",
      modesL: function (l) { return "Guardas: " + l + "."; }, colon: false,
      mode: { on: "ativa", observe: "só observação", off: "desligada" },
      guard: { photo: "fotos", review: "avaliações", point: "pontos novos", account: "contas", partner: "parceiros e eventos", bugs: "relatos de bug" },
      dText: "A avaliação", dProposal: "O que o parceiro quer publicar", dScores: "O que o modelo viu", dShow: "Mostrar a foto",
      dShocking: "Desfocada: o modelo a considera chocante.", dSamples: "Últimos relatos", dCause: function (s) { return "Causa provável: " + s; },
      dVersions: function (s) { return "Versões do app: " + s; }, dNoPhoto: "A foto não pode ser exibida aqui.", dLinks: "Links",
      details: "Detalhes"
    },
    ja: {
      r: {
        link: "リンク", email: "メールアドレス", phone: "電話番号", insult: "侮辱", hate: "差別的な表現", spam: "宣伝",
        scam: "詐欺の言葉", sexual: "性的な内容", personal: "個人情報", threat: "脅し", shocking: "ショッキングな画像",
        not_water_people: "人物が中心で給水所が写っていない", not_water_screen: "スクリーンショットまたは画面", not_water_other: "給水所でもトイレでもない",
        stock: "ネットから取ったような画像", mostly_people: "人物が画像の大部分", face_unplaced: "ぼかしのために位置を特定できなかった顔",
        plate_unplaced: "ぼかしのために位置を特定できなかったナンバープレート", unchecked: "確認できなかった（1日の上限またはモデル停止）",
        capture_suspicious: "撮影記録が一致しない", duplicate: "25 m以内に同じ種類の地点", burst: "短時間に多数の地点",
        quick: "1時間以内に3地点", no_proof: "現地にいた証明なし", mock: "位置の偽装", not_on_site: "端末が現地にいなかった",
        campaign: "組織的なキャンペーンの一部", risky: "シールドがリスクありと判定", low_trust: "新しい投稿者",
        brand_new: "作成から1時間未満のアカウント", shield: "シールドが保留済み", shield_risk: "シールドのリスクスコア",
        shared_phone: "3つ以上のアカウントで共有の端末", network_burst: "同じネットワークから4つ以上のアカウントが投稿",
        disposable_email: "使い捨てメールアドレス", new_and_busy: "新しく非常に活発", machine_timing: "機械的に一定の間隔",
        never_sleeps: "24時間中20時間活動", emulator: "エミュレーター", faked_position: "今週偽装された位置",
        link_short: "短縮リンク", link_ip: "IPアドレスへのリンク", link_punycode: "似せたドメイン", link_login: "ログイン情報を隠したリンク",
        link_tld: "安価なドメインのリンク", link_brand: "WaterNowを装うリンク", link_http: "暗号化されていないリンク"
      },
      byModel: "モデルの判定", someone: "メンバー",
      photoHeld: function (w) { return "保留中の写真：" + w; }, photoSeen: function (w) { return "指摘された写真（観察のみ）：" + w; },
      reviewHeld: function (w) { return "非表示のレビュー：" + w; }, reviewSeen: function (w) { return "指摘されたレビュー（観察のみ）：" + w; },
      pointHeld: function (w) { return "保留中の新しい地点：" + w; }, pointSeen: function (w) { return "指摘された新しい地点（観察のみ）：" + w; },
      account: function (w, s) { return "不審なアカウント：" + w + "（スコア " + s + "）"; },
      ageNew: "今日作成されたアカウント", age: function (s) { return "作成から" + s + "日"; },
      partnerApply: function (w) { return "新しいパートナー申請：" + w; }, partnerPage: function (w) { return "保留中のページ変更：" + w; },
      partnerSeen: function (w) { return "指摘されたパートナーページ（観察のみ）：" + w; },
      event: function (w) { return "確認が必要なイベント：" + w; }, byPartner: function (p) { return "主催：" + p; }, eventFirst: "このパートナーの初めてのイベント",
      bugs: function (t, s) { return t + "（報告" + s + "件）"; }, bugNone: "バグ報告",
      sev: ["軽微", "機能が動かない", "クラッシュまたはデータ消失"], screen: function (s) { return "画面：" + s; },
      keepHidden: "非表示のままにする", release: "公開する", keepHide: "非表示にする", keepRefuse: "変更を却下", approveP: "承認", publishChange: "変更を公開",
      check: "確認を依頼", hold: "投稿を保留にする", done: "解決済み", keepAsIs: "このままにする", map: "地図で見る",
      toast: { release: "公開しました。", keep: "非表示のままにしました。", check: "確認を依頼しました。", hold: "投稿を7日間保留にしました。", done: "解決済みにしました。",
               approved: "承認しました：パートナーに通知されます。", refused: "変更を却下しました。" },
      confirmPublish: "公開しますか？パートナーにすぐ通知され、ここでは取り消せません。",
      changed: "パートナーがその後ページを変更したため、何も取り消していません。",
      noPower: "このアカウントには、この種類の項目を扱う権限がありません。",
      aReview: "レビュー", aPhoto: "写真", aReviewAt: function (w) { return w + " のレビュー"; }, aPhotoAt: function (w) { return w + " の写真"; },
      autoHeld: function (w, r) { return w + "：自動で保留（" + r + "）"; },
      autoBlurred: function (w) { return w + "：公開前に顔やナンバープレートをぼかしました"; },
      autoAsked: function (w) { return w + "：確認を依頼しました"; }, autoRestrained: function (w) { return w + "：投稿を7日間保留"; },
      autoPublished: function (w) { return w + "：問題のない確認の後に公開"; },
      autoExpiredG: function (w) { return w + "：14日間動きがなくリストから外しました"; },
      sumTitle: "今日のひとこと", sumNone: "急ぎのものはありません", sep: "、",
      sumUrgent: function (s) { return "緊急" + s + "件"; },
      sumBroken: function (s, n, c) { return (c ? c + "で" : "") + "故障の可能性がある給水所" + s + "か所"; },
      sumPhotos: function (s) { return "疑わしい写真" + s + "枚"; },
      sumReviews: function (s) { return "非表示のレビュー" + s + "件"; },
      sumPoints: function (s) { return "確認が必要な新しい地点" + s + "か所"; },
      sumAccounts: function (s) { return "不審なアカウント" + s + "件"; },
      sumPages: function (s) { return "確認が必要なパートナーのページ・イベント" + s + "件"; },
      sumBugs: function (s) { return "仕分けが必要なバグ" + s + "件"; },
      sumChanges: function (s) { return "異常な変化" + s + "件"; },
      sumHeld: function (s) { return "シールドが保留中のコンテンツ" + s + "件"; },
      aiLine: function (u, c) { return "分析モデル：今日は" + c + "ニューロン中" + u + "を使用（1万まで無料）。"; },
      aiIdle: "分析モデルは停止中です。ガードはルールで判断し、残りはチームを待ちます。",
      aiOff: "分析モデルはオフです（1日の上限 0）。ルールは引き続き動きます。",
      modesL: function (l) { return "ガード：" + l + "。"; }, colon: false,
      mode: { on: "オン", observe: "観察のみ", off: "オフ" },
      guard: { photo: "写真", review: "レビュー", point: "新しい地点", account: "アカウント", partner: "パートナーとイベント", bugs: "バグ報告" },
      dText: "レビュー本文", dProposal: "パートナーが公開したい内容", dScores: "モデルの判定", dShow: "写真を表示",
      dShocking: "ぼかし表示：モデルがショッキングと判定しました。", dSamples: "最近の報告", dCause: function (s) { return "考えられる原因：" + s; },
      dVersions: function (s) { return "アプリのバージョン：" + s; }, dNoPhoto: "ここでは写真を表示できません。", dLinks: "リンク",
      details: "詳細"
    },
    ro: {
      r: {
        link: "un link", email: "o adresă de e-mail", phone: "un număr de telefon", insult: "insulte", hate: "ură", spam: "reclamă",
        scam: "cuvinte de înșelătorie", sexual: "conținut sexual", personal: "date personale", threat: "o amenințare", shocking: "imagine șocantă",
        not_water_people: "mai ales persoane, nu punctul de apă", not_water_screen: "o captură sau un ecran", not_water_other: "nici punct de apă, nici toaletă",
        stock: "pare luată de pe internet", mostly_people: "persoanele umplu imaginea", face_unplaced: "o față pe care modelul n-a putut s-o localizeze pentru estompare",
        plate_unplaced: "un număr de înmatriculare pe care modelul n-a putut să-l localizeze pentru estompare", unchecked: "nu a putut fi verificat (limita zilei sau model oprit)",
        capture_suspicious: "dovada fotografierii nu se potrivește", duplicate: "un punct de același tip la mai puțin de 25 m", burst: "multe puncte în scurt timp",
        quick: "3 puncte în mai puțin de o oră", no_proof: "fără dovadă la fața locului", mock: "poziție simulată", not_on_site: "telefonul nu era acolo",
        campaign: "parte dintr-o campanie coordonată", risky: "scutul consideră contul riscant", low_trust: "contribuitor nou",
        brand_new: "cont creat acum mai puțin de o oră", shield: "deja reținut de scut", shield_risk: "scorul de risc al scutului",
        shared_phone: "un telefon folosit de 3 conturi sau mai multe", network_burst: "4 conturi sau mai multe scriu din aceeași rețea",
        disposable_email: "adresă de e-mail de unică folosință", new_and_busy: "nou și foarte activ", machine_timing: "un ritm regulat de mașină",
        never_sleeps: "activ 20 de ore din 24", emulator: "emulator", faked_position: "poziție falsificată săptămâna aceasta",
        link_short: "un link scurtat", link_ip: "un link către o adresă IP", link_punycode: "un domeniu care imită altul", link_login: "un link care ascunde un utilizator",
        link_tld: "un link pe un domeniu ieftin", link_brand: "un link care imită WaterNow", link_http: "un link necriptat"
      },
      byModel: "după model", someone: "un membru",
      photoHeld: function (w) { return "Fotografie reținută: " + w; }, photoSeen: function (w) { return "Fotografie semnalată (doar observare): " + w; },
      reviewHeld: function (w) { return "Recenzie ascunsă: " + w; }, reviewSeen: function (w) { return "Recenzie semnalată (doar observare): " + w; },
      pointHeld: function (w) { return "Punct nou reținut: " + w; }, pointSeen: function (w) { return "Punct nou semnalat (doar observare): " + w; },
      account: function (w, s) { return "Cont suspect: " + w + " (scor " + s + ")"; },
      ageNew: "cont creat azi", age: function (s, n) { return "cont creat acum " + s + (n === 1 ? " zi" : roDe(n) + " zile"); },
      partnerApply: function (w) { return "Cerere nouă de partener: " + w; }, partnerPage: function (w) { return "Schimbare de pagină reținută: " + w; },
      partnerSeen: function (w) { return "Pagină de partener semnalată (doar observare): " + w; },
      event: function (w) { return "Eveniment de verificat: " + w; }, byPartner: function (p) { return "de la " + p; }, eventFirst: "primul eveniment al acestui partener",
      bugs: function (t, s, n) { return t + " (" + s + (n === 1 ? " raport" : roDe(n) + " rapoarte") + ")"; }, bugNone: "Raport de eroare",
      sev: ["minoră", "ceva nu funcționează", "blocare sau date pierdute"], screen: function (s) { return "ecran: " + s; },
      keepHidden: "Păstrează ascuns", release: "Publică", keepHide: "Ascunde", keepRefuse: "Refuză schimbarea", approveP: "Aprobă", publishChange: "Publică schimbarea",
      check: "Cere o verificare", hold: "Reține contribuțiile", done: "Rezolvat", keepAsIs: "Lasă așa", map: "Vezi pe hartă",
      toast: { release: "Publicat.", keep: "Rămâne ascuns.", check: "Verificare cerută.", hold: "Contribuții reținute 7 zile.", done: "Marcat rezolvat.",
               approved: "Aprobat: partenerul este anunțat.", refused: "Schimbare refuzată." },
      confirmPublish: "Publici? Partenerul este anunțat imediat și asta nu se poate anula aici.",
      changed: "Partenerul a schimbat pagina între timp: nu s-a anulat nimic.",
      noPower: "Acest cont nu are dreptul pentru acest tip de rând.",
      aReview: "O recenzie", aPhoto: "O fotografie", aReviewAt: function (w) { return "O recenzie despre " + w; }, aPhotoAt: function (w) { return "O fotografie cu " + w; },
      autoHeld: function (w, r) { return w + ": reținut automat (" + r + ")"; },
      autoBlurred: function (w) { return w + ": fețe sau numere estompate înainte de publicare"; },
      autoAsked: function (w) { return w + ": verificare cerută"; }, autoRestrained: function (w) { return w + ": contribuții reținute 7 zile"; },
      autoPublished: function (w) { return w + ": publicat după o verificare fără probleme"; },
      autoExpiredG: function (w) { return w + ": fără noutăți de 14 zile, scos de pe listă"; },
      sumTitle: "Ziua într-o propoziție", sumNone: "Nimic urgent", sep: "; ",
      sumUrgent: function (s, n) { return s + (n === 1 ? " urgent" : roDe(n) + " urgente"); },
      sumBroken: function (s, n, c) { return s + (n === 1 ? " punct de apă probabil stricat" : roDe(n) + " puncte de apă probabil stricate") + (c ? " în " + c : ""); },
      sumPhotos: function (s, n) { return s + (n === 1 ? " fotografie îndoielnică" : roDe(n) + " fotografii îndoielnice"); },
      sumReviews: function (s, n) { return s + (n === 1 ? " recenzie ascunsă" : roDe(n) + " recenzii ascunse"); },
      sumPoints: function (s, n) { return s + (n === 1 ? " punct nou de verificat" : roDe(n) + " puncte noi de verificat"); },
      sumAccounts: function (s, n) { return s + (n === 1 ? " cont suspect" : roDe(n) + " conturi suspecte"); },
      sumPages: function (s, n) { return s + (n === 1 ? " pagină de partener sau eveniment de verificat" : roDe(n) + " pagini de partener sau evenimente de verificat"); },
      sumBugs: function (s, n) { return s + (n === 1 ? " eroare de sortat" : roDe(n) + " erori de sortat"); },
      sumChanges: function (s, n) { return s + (n === 1 ? " schimbare neobișnuită" : roDe(n) + " schimbări neobișnuite"); },
      sumHeld: function (s, n) { return s + (n === 1 ? " conținut reținut de scut" : roDe(n) + " conținuturi reținute de scut"); },
      aiLine: function (u, c) { return "Model de analiză: azi " + u + " din " + c + " neuroni folosiți (gratuit până la 10.000)."; },
      aiIdle: "Modelul de analiză nu rulează: gărzile aplică regulile, restul așteaptă echipa.",
      aiOff: "Modelul de analiză e oprit (limită zilnică 0): regulile merg mai departe.",
      modesL: function (l) { return "Gărzi: " + l + "."; }, colon: false,
      mode: { on: "pornită", observe: "doar observare", off: "oprită" },
      guard: { photo: "fotografii", review: "recenzii", point: "puncte noi", account: "conturi", partner: "parteneri și evenimente", bugs: "rapoarte de eroare" },
      dText: "Recenzia", dProposal: "Ce vrea partenerul să publice", dScores: "Ce a văzut modelul", dShow: "Arată fotografia",
      dShocking: "Estompată: modelul o consideră șocantă.", dSamples: "Ultimele rapoarte", dCause: function (s) { return "Cauză probabilă: " + s; },
      dVersions: function (s) { return "Versiuni ale aplicației: " + s; }, dNoPhoto: "Fotografia nu poate fi afișată aici.", dLinks: "Linkuri",
      details: "Detalii"
    }
  };

  // The photos' blob URLs (filled by the page part below), revoked once no open line shows them any more: closed, gone,
  // or drawn again without them (aujourdhui.js calls forget after each drawing with the photos still open).
  var blobs = {};
  function forget(keep) {
    Object.keys(blobs).forEach(function (u) {
      if (!keep || keep.indexOf(u) < 0) { URL.revokeObjectURL(blobs[u]); delete blobs[u]; }
    });
  }

  var api = { KINDS: KINDS, AUTOS: AUTOS, item: item, ai: ai, words: words, autoLine: autoLine, summary: summary, aiLines: aiLines,
              undoable: undoable, confirms: confirms, STRINGS: STRINGS, PHOTO: PHOTO, forget: forget, blobs: blobs };
  if (node) { module.exports = api; return; }

  // ---- The page: a guard line's details, built with textContent only (aujourdhui.js calls it) ----
  var doc = root.document;
  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  /** The photo, fetched (connect-src) and shown from a blob (img-src blob:): shocking ones blurred until « Afficher ». */
  function photo(G, g) {
    var box = el("div", "gd-photo" + (g.shocking ? " gd-shocking" : ""));
    if (!g.photo) { box.appendChild(el("p", "muted small", G.dNoPhoto)); return box; }
    var img = el("img");
    img.alt = "";
    img.decoding = "async";
    box.appendChild(img);
    if (g.shocking) {
      box.appendChild(el("p", "tiny muted", G.dShocking));
      var b = el("button", "ghost small-btn", G.dShow);
      b.type = "button";
      b.addEventListener("click", function () { box.classList.remove("gd-shocking"); b.remove(); });
      box.appendChild(b);
    }
    var url = g.photo.url;
    (blobs[url] ? Promise.resolve(blobs[url]) : fetch(url, { credentials: "omit" }).then(function (r) {
      if (!r.ok || !/^image\/jpeg/.test(r.headers.get("content-type") || "")) throw new Error("photo");
      return r.blob();
    }).then(function (bl) { return (blobs[url] = URL.createObjectURL(bl)); })).then(function (u) { img.src = u; }, function () {
      img.remove(); box.insertBefore(el("p", "muted small", G.dNoPhoto), box.firstChild);
    });
    return box;
  }
  function field(d, label, text) {
    if (!text) return;
    var p = el("p", "small");
    p.appendChild(el("b", null, label + " "));
    p.appendChild(doc.createTextNode(text));
    d.appendChild(p);
  }
  /** A guard line's details: the review's text, the photo, the partner's proposal, the bug's reports, the model's scores. */
  function detail(G, it, nf, openPoint) {
    var g = it.g, d = el("div", "td-sub gd-detail");
    if (it.kind === "review" && g.review) { var q = el("blockquote", "gd-quote", g.review.text); q.setAttribute("aria-label", G.dText); d.appendChild(q); }
    if (it.kind === "photo") d.appendChild(photo(G, g));
    if (it.kind === "partner" && g.partner) {
      d.appendChild(el("b", "small", G.dProposal));
      field(d, "", g.partner.tagline); field(d, "", g.partner.description); field(d, "", g.partner.website);
      if (g.partner.links.length) field(d, G.dLinks, g.partner.links.join(" · "));
    }
    if (it.kind === "event" && g.event) { field(d, "", g.event.tagline); field(d, "", g.event.description); }
    if (it.kind === "bugs" && g.bug) {
      if (g.bug.cause) d.appendChild(el("p", "small", G.dCause(g.bug.cause)));
      if (g.bug.versions.length) d.appendChild(el("p", "tiny muted", G.dVersions(g.bug.versions.join(", "))));
      if (g.bug.samples.length) {
        d.appendChild(el("b", "small", G.dSamples));
        var ul = el("ul", "gd-samples");
        g.bug.samples.forEach(function (s) { ul.appendChild(el("li", "small", s)); });
        d.appendChild(ul);
      }
    }
    var keys = Object.keys(g.scores).filter(function (k) { return k in G.r && g.scores[k] >= 0.05; });
    if (keys.length) {
      d.appendChild(el("p", "tiny muted", G.dScores + " : ".slice(G.colon ? 0 : 1) + keys.map(function (k) {
        return G.r[k] + " " + nf.format(Math.round(g.scores[k] * 100)) + " %";
      }).join(" · ")));
    }
    if (it.spot && openPoint) {
      var b = el("button", "ghost small-btn", G.map);
      b.type = "button";
      b.addEventListener("click", function () { openPoint(it.spot.id); });
      d.appendChild(b);
    }
    return d;
  }
  api.detail = detail;
  root.WNC_GARDES = api;
})(this);
