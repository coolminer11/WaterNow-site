/*
 * WaterNow Statistics, private console: « Sécurité » for admins (the shield, sections 101-102,
 * docs/migrations/2026-11-24_bouclier_core.sql and _content.sql).
 * The threat level (global and per zone) and its history, the signature setting, the shield's active answers with their
 * reasons and an Undo, the queue of held content (approve / reject), rollback of a member's or a place's changes, the
 * nightly campaigns (neutralize / dismiss), the highest scores and the logs' integrity check. Admin holding « switches »
 * (Emergency switches) in an aal2 session, checked by the server; every write lands in admin_log and the action chain.
 * The session and calls are console.js's (window.WNCAPP). Text through textContent only. Pure helpers shared with the
 * node test (module.exports).
 */
(function (root) {
  "use strict";
  var node = typeof module === "object" && module.exports;
  var ISO = /^\d{4}-\d{2}-\d{2}T/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var ENTITIES = ["user", "device", "ip", "asn", "cell", "key", "global", "zone", "spot", "held", "campaign", "action"];
  var ACTIONS = ["slow", "challenge", "summary", "mirror", "block", "pending", "shadow", "pause", "feature_off", "level", "enforce",
                 "undo", "rollback", "approve", "reject", "note"];
  var KINDS = ["spot", "spot_edit", "review", "photo", "check", "report", "closure", "idea", "suggestion"];
  var HOLDS = ["shadow", "pending", "delay"];
  var MODES = ["off", "log", "writes", "all"];
  var CAMPAIGNS = ["shared_device", "network_swarm", "risky_cluster", "scraper", "account_cluster"];
  var CSTATUS = ["open", "neutralized", "dismissed"];

  function when(v) { return typeof v === "string" && ISO.test(v) && !isNaN(Date.parse(v)) ? v : null; }
  // Section 120's console sign-ins, newest first: only the shapes the server sends (anything else dropped).
  var ROLES = ["owner", "admin", "partner", "city"];
  function signins(v) {
    return (Array.isArray(v) ? v : []).filter(function (x) {
      return x && when(x.at) && ROLES.indexOf(x.role) >= 0 && /^[a-z]{2,8} [a-z]{2,8}$/.test(x.device || "");
    }).slice(0, 500).map(function (x) {
      return { at: x.at, role: x.role, device: x.device, net: /^[0-9a-f]{8}$/.test(x.net || "") ? x.net : null,
               who: typeof x.who === "string" ? x.who.slice(0, 80) : "", scope: typeof x.scope === "string" ? x.scope.slice(0, 160) : "" };
    });
  }
  var SYSTEMS = { windows: "Windows", mac: "Mac", linux: "Linux", android: "Android", ios: "iOS", chromeos: "ChromeOS" };
  var BROWSERS = { chrome: "Chrome", edge: "Edge", firefox: "Firefox", safari: "Safari" };
  function deviceText(d, other) { var p = d.split(" "); return (SYSTEMS[p[0]] || other) + " · " + (BROWSERS[p[1]] || other); }
  function int(v, lo, hi) { return typeof v === "number" && Number.isSafeInteger(v) && v >= lo && v <= hi ? v : null; }
  function str(v, max) { return typeof v === "string" ? v.slice(0, max) : ""; }
  /** A whole number typed in a field, within [lo, hi], or null. */
  function intIn(text, lo, hi) {
    var s = String(text == null ? "" : text).trim();
    return /^\d{1,7}$/.test(s) ? int(Number(s), lo, hi) : null;
  }
  function uuid(text) { var s = String(text == null ? "" : text).trim().toLowerCase(); return UUID.test(s) ? s : null; }
  /** A place id typed in a field (13 digits at most), or null. */
  function pointId(text) { var s = String(text == null ? "" : text).trim(); return /^\d{1,16}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null; }

  /** Why the shield acted, in a few words: the rule ("why"), a score, the first reason. */
  function reasonText(r) {
    if (!r || typeof r !== "object") return "";
    var bits = [];
    if (typeof r.why === "string") bits.push(r.why.slice(0, 40));
    if (typeof r.score === "number") bits.push(String(Math.round(r.score)));
    if (typeof r.level === "number") bits.push("L" + r.level);
    if (typeof r.mode === "string") bits.push(r.mode.slice(0, 10));
    if (Array.isArray(r.top) && r.top[0] && typeof r.top[0].k === "string") bits.push(r.top[0].k.slice(0, 40));
    if (typeof r.campaign === "number") bits.push("#" + r.campaign);
    return bits.join(" · ");
  }

  function action(a) {
    if (!a || !Number.isSafeInteger(a.id) || ENTITIES.indexOf(a.entity_type) < 0 || ACTIONS.indexOf(a.action) < 0) return null;
    return { id: a.id, entity: a.entity_type, entityId: str(a.entity_id, 64), action: a.action, reason: reasonText(a.reason),
             created_at: when(a.created_at), expires_at: when(a.expires_at),
             by: a.created_by === "shield" ? "shield" : "admin", undone: !!when(a.undone_at) };
  }

  /** sec_admin_status's answer, cleaned (anything malformed dropped). */
  function status(o) {
    o = o && typeof o === "object" ? o : {};
    var zones = [];
    if (o.zone_levels && typeof o.zone_levels === "object") {
      Object.keys(o.zone_levels).forEach(function (k) {
        var z = o.zone_levels[k];
        if (/^z\d{1,7}$/.test(k) && z && int(z.level, 0, 4) != null) zones.push({ zone: k, level: z.level, until: when(z.until) });
      });
    }
    return {
      level: int(o.level, 0, 4) == null ? 0 : o.level,
      until: when(o.level_until),
      zones: zones,
      enforce: MODES.indexOf(o.enforce_signatures) >= 0 ? o.enforce_signatures : "log",
      setting: MODES.indexOf(o.enforce_setting) >= 0 ? o.enforce_setting : (MODES.indexOf(o.enforce_signatures) >= 0 ? o.enforce_signatures : "log"),
      share: typeof o.signed_share === "number" && o.signed_share >= 0 && o.signed_share <= 1 ? Math.round(o.signed_share * 100) : null,
      actions: (Array.isArray(o.active_actions) ? o.active_actions : []).map(action).filter(Boolean),
      history: (Array.isArray(o.history) ? o.history : []).map(action).filter(Boolean),
      pending: (Array.isArray(o.pending) ? o.pending : []).filter(function (p) {
        return p && Number.isSafeInteger(p.id) && KINDS.indexOf(p.kind) >= 0 && HOLDS.indexOf(p.hold) >= 0;
      }).map(function (p) {
        return { id: p.id, kind: p.kind, hold: p.hold, user: UUID.test(p.user_id || "") ? p.user_id : null, created_at: when(p.created_at),
                 summary: str(p.summary, 120) };
      }),
      campaigns: (Array.isArray(o.campaigns) ? o.campaigns : []).filter(function (c) {
        return c && Number.isSafeInteger(c.id) && CAMPAIGNS.indexOf(c.kind) >= 0 && CSTATUS.indexOf(c.status) >= 0;
      }).map(function (c) {
        var ev = c.evidence && typeof c.evidence === "object" ? c.evidence : {};
        return { id: c.id, kind: c.kind, status: c.status, size: int(c.size, 0, 1e6) || 0, first_at: when(c.first_at), last_at: when(c.last_at),
                 events: int(ev.events, 0, 1e9) || 0 };
      }),
      geo: (o.options && Array.isArray(o.options.geo_block) ? o.options.geo_block : []).filter(function (c) { return typeof c === "string" && /^[A-Z]{2}$/.test(c); }),
      // Section 113's launch options, with the server's defaults when unset (3, and 10 sign-ups per network an hour).
      autoMax: o.options && int(o.options.auto_max_level, 0, 3) != null ? o.options.auto_max_level : 3,
      signupIp: o.options && int(o.options.signup_ip_hour, 1, 1000) != null ? o.options.signup_ip_hour : 10,
      risk: (Array.isArray(o.risk_top) ? o.risk_top : []).filter(function (r) {
        return r && ["user", "device", "ip", "asn", "cell"].indexOf(r.type) >= 0 && int(r.score, 0, 100) != null;
      }).map(function (r) {
        return { type: r.type, id: str(r.id, 64), score: r.score,
                 why: Array.isArray(r.reasons) && r.reasons[0] && typeof r.reasons[0].k === "string" ? r.reasons[0].k.slice(0, 40) : "" };
      })
    };
  }

  // Sections 127-128 (docs/work/bouclier-copie-2026-12-10.md): a trap found elsewhere, and the readers who read like machines.
  var MATCH_KINDS = ["personal", "shared", "point", "edge"];
  var REASONS = ["sweep", "breadth", "sustained", "volume", "flood", "forged", "unsigned_member", "datacenter", "trap_probe", "tripwire", "teleport", "risk"];
  function ymd(v) { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; }
  function readers(v) {
    return (Array.isArray(v) ? v : []).filter(function (s) { return s && typeof s.reader === "string"; }).slice(0, 20)
      .map(function (s) { return { reader: s.reader.slice(0, 80), who: str(s.who, 80) }; });
  }
  /** admin_trap_whois's matches, cleaned (anything malformed dropped). */
  function trapMatches(o) {
    return (o && Array.isArray(o.matches) ? o.matches : []).filter(function (m) { return m && MATCH_KINDS.indexOf(m.kind) >= 0; })
      .slice(0, 50).map(function (m) {
        return { kind: m.kind, id: Number.isSafeInteger(m.id) ? m.id : null, name: str(m.name, 80),
                 dist: typeof m.distance_m === "number" && isFinite(m.distance_m) ? m.distance_m : null,
                 reader: str(m.reader, 80), who: str(m.who, 80), net: /^n:[0-9a-f]{32}$/.test(m.net || "") ? m.net.slice(2, 10) : null,
                 first: ymd(m.first_day), last: ymd(m.last_day), suspects: readers(m.suspects) };
      });
  }
  /** scrape_admin_flags' flags, cleaned. */
  function scrapeFlags(o) {
    return (o && Array.isArray(o.flags) ? o.flags : []).filter(function (f) {
      return f && typeof f.reader === "string" && /^(u|i|ip):[0-9a-f-]{8,64}$/.test(f.reader) && ymd(f.day) && int(f.score, 0, 100) != null;
    }).slice(0, 200).map(function (f) {
      return { reader: f.reader, who: str(f.who, 80), day: f.day, score: f.score,
               reasons: (Array.isArray(f.reasons) ? f.reasons : []).filter(function (r) { return REASONS.indexOf(r) >= 0; }),
               slowed: int(f.slowed, 0, 1e9) || 0, traps: int(f.traps, 0, 1e9) || 0,
               verdict: f.verdict === "human" || f.verdict === "scraper" ? f.verdict : null };
    });
  }
  // Section 131 (docs/work/niveaux-2026-12-11.md): what each community read got, or would get, counted per day; the edge's
  // decoys and tile budgets (section 129).
  var LV_REASONS = ["near", "saved", "tap", "device", "roaming", "far", "no_hint", "over_budget", "over_taps"];
  var LV_DEVICES = ["attested", "iphone", "weak", "unsigned", "failing"];
  /** admin_read_levels's answer, cleaned: the mode, per day the reads and the approximate ones by reason, the phones' mix, the edge's events, the decoy's readers. */
  function readLevels(o) {
    o = o || {};
    var byDay = {}, devices = {};
    (Array.isArray(o.stats) ? o.stats : []).forEach(function (s) {
      var n = s && int(s.reads, 0, 1e9);
      if (n == null || !ymd(s.day) || LV_REASONS.indexOf(s.reason) < 0 || LV_DEVICES.indexOf(s.device) < 0 || ["precise", "approx"].indexOf(s.level) < 0) return;
      var d = byDay[s.day] || (byDay[s.day] = { day: s.day, reads: 0, approx: 0, reasons: {} });
      d.reads += n;
      if (s.level === "approx") { d.approx += n; d.reasons[s.reason] = (d.reasons[s.reason] || 0) + n; }
      devices[s.device] = (devices[s.device] || 0) + n;
    });
    return {
      mode: ["observe", "enforce", "off"].indexOf(o.mode) >= 0 ? o.mode : "observe",
      days: Object.keys(byDay).sort().reverse().map(function (k) { return byDay[k]; }),
      devices: devices,
      events: (Array.isArray(o.events) ? o.events : []).filter(function (e) {
        return e && ymd(e.day) && (e.kind === "tripwire_hit" || e.kind === "tile_budget_over") && int(e.n, 0, 1e9) != null;
      }).map(function (e) { return { day: e.day, kind: e.kind, n: e.n }; }),
      trips: (Array.isArray(o.tripwires) ? o.tripwires : []).filter(function (f) {
        return f && typeof f.reader === "string" && /^(u|i|ip):[0-9a-f-]{8,64}$/.test(f.reader) && ymd(f.day);
      }).slice(0, 50).map(function (f) { return { reader: f.reader, who: str(f.who, 80), day: f.day }; })
    };
  }
  /** A latitude or longitude typed in a field ("48.8566", "-73,57"), within ±[max], or null. */
  function coord(text, max) {
    var s = String(text == null ? "" : text).trim().replace(",", ".");
    if (!/^-?\d{1,3}(\.\d{1,12})?$/.test(s)) return null;
    var v = Number(s);
    return Math.abs(v) <= max ? v : null;
  }

  /** The tone of a level's chip. */
  function tone(level) { return level >= 3 ? "bad" : level === 2 ? "warn" : level === 1 ? "watch" : "ok"; }
  /** Undo makes sense for the answers still in force (never for decisions, notes, undos). */
  function undoable(a) { return !a.undone && ["undo", "note", "rollback", "approve", "reject"].indexOf(a.action) < 0; }

  // The console's 7 languages (docs/translations-glossary.md): French says "tu", Romanian writes ș ț, Japanese never あなた.
  var STRINGS = {
    en: {
      signins: "Console sign-ins", signinsLead: "Each sign-in that reached the figures (password and code), newest first, kept 180 days: the device in broad terms and the network as a code, never an address.",
      noSignins: "No sign-in yet.", roles: { owner: "Owner", admin: "Admin", partner: "Partner", city: "City" }, other: "other", net: function (h) { return "network " + h; },
      colon: ": ", title: "Security (Bouclier)", lead: "The shield watches for attacks and answers by itself; every answer expires and can be undone here. It can pause admins too (an hour at most, the owner told); every change here asks a fresh code.",
      unavailable: "The shield isn't on the server yet (sections 101-102).", forbidden: "This account can't manage security (it needs Emergency switches).",
      refused: "The server refused this change.", done: "Done.", level: "Threat level", untilT: function (t) { return "until " + t; }, noUntil: "until changed",
      levels: { 0: "Calm", 1: "Watch", 2: "Alert", 3: "Attack", 4: "Siege" },
      levelHelp: { 0: "Nothing unusual.", 1: "Logged and summarized.", 2: "Tighter limits for new accounts, SMS off, anti-robot challenge.",
                   3: "New accounts read-only; writes of low-trust accounts wait for review.", 4: "The whole app read-only except admins; sign-ups closed." },
      zones: "Zones", setLevel: "Set the level", minutes: "Minutes (0 = until changed)", apply: "Apply",
      confirmSiege: "Siege: the whole app becomes read-only for everyone but admins. Continue?",
      enforcement: "Signatures", modes: { off: "Off", log: "Log only", writes: "Required for writes", all: "Required everywhere" },
      enforceHelp: "Every app since 1.1833 signs once its phone is registered. Require signatures for writes once the share below stays above 95 %; « Required everywhere » refuses unsigned member calls (guests are never refused).",
      share: function (p) { return p + " % of the last day's member calls were signed (guests never sign)"; },
      launch: "Launch", launchHelp: "The shield raises the level by itself, up to the cap below. For a launch, keep it at 1: a crowd of real new members looks like an attack to it until it learns the new normal. Raise it again after a quiet week.",
      autoMax: "Highest level the shield sets by itself", signupIp: "Sign-ups per network per hour", confirmEnforce: "App versions that don't sign won't be able to write. Continue?",
      history: "History (30 days)", actions: "Active answers", noActions: "No active answer.", undo: "Undo",
      by: { shield: "by the shield", admin: "by an admin" }, ends: function (t) { return "ends " + t; },
      entities: { user: "Member", device: "Phone", ip: "Network", asn: "Provider", cell: "Area", key: "Key", global: "Everywhere", zone: "Zone",
                  spot: "Place", held: "Held item", campaign: "Campaign", action: "Answer" },
      names: { slow: "Slowed down", challenge: "Anti-robot challenge", summary: "Summary data only", mirror: "Mirror (fake data)", block: "Blocked",
               pending: "Writes held", shadow: "Shadow mode", pause: "Paused", feature_off: "Feature off", level: "Level", enforce: "Signatures",
               undo: "Undo", rollback: "Rollback", approve: "Approved", reject: "Rejected", note: "Note" },
      pending: "Waiting for review", noPending: "Nothing waiting.", approve: "Approve", reject: "Reject",
      kinds: { spot: "New place", spot_edit: "Place edit", review: "Review", photo: "Photo", check: "Check", report: "Report",
               closure: "Road works report", idea: "Idea", suggestion: "Correction" },
      holds: { shadow: "Shadow", pending: "Pending", delay: "Delayed" },
      rollback: "Roll back", rollbackLead: "Reverts changes to places while nobody changed them since; conflicts are reported, never overwritten.",
      member: "Member id", point: "Place id", hours: "Hours (1-720)", rollbackMember: "Roll back the member", rollbackPoint: "Roll back the place",
      confirmRollback: "Revert these changes?", rolled: function (n, c) { return n + " changes reverted, " + c + " conflicts"; },
      badInput: "Check the fields.", campaigns: "Campaigns", noCampaigns: "No campaign in 30 days.", neutralize: "Neutralize", dismiss: "Dismiss",
      confirmNeutralize: "Shadow these accounts and block their network or phone for 72 h? Each answer can be undone.",
      ckinds: { shared_device: "One phone, several accounts", network_swarm: "New accounts behind one network", risky_cluster: "Risky accounts together",
                scraper: "Scraper", account_cluster: "Tight cluster of new accounts" },
      cstatus: { open: "Open", neutralized: "Neutralized", dismissed: "Dismissed" }, size: function (n) { return n + " accounts"; },
      risk: "Highest scores", noRisk: "No notable score.", chain: "Check the logs' integrity", chainOk: "Both logs are intact.", chainBad: "A log was altered: tell the owner.",
      fresh: "Enter a fresh code from your authenticator app to confirm this change.", freshGo: "Confirm", freshWrong: "Wrong or expired code.",
      geo: "Forbidden countries", geoLead: "Two-letter codes, separated by commas. Hong Kong (HK), Macau (MO) and Taiwan (TW) are not in the default list (KP, RU, CN).",
      geoSave: "Save the list", geoNone: "none",
      reveal: "Reveal an identity", revealLead: "E-mails and names are kept encrypted and shown masked. Each reveal is logged and the owner is told: write why.",
      revealKinds: { partner_email: "Partner e-mail (partner id)", event_name: "Registration name (registration id)", donor_name: "Donor name (donation id)", member_email: "Member e-mail (member id)" },
      revealRef: "Id", revealReason: "Reason (10 characters or more)", revealGo: "Reveal", revealNone: "Nothing found under this number.",
      breakGlass: "Break-glass: lift every action on my account", breakDone: function (n) { return n + " action(s) lifted."; },
      cp: {
        traps: "Copies and trap points",
        trapsLead: "Found one of our points in another app, site or map? Type where it is (and its name, or its number if it shows one). WaterNow tells you which reader received that trap, and when. Each check is logged.",
        lat: "Latitude", lon: "Longitude", name: "Name, or a word in it", id: "Point number", find: "Check", none: "No trap and no copied point here.",
        kinds: { personal: "Personal trap", shared: "Shared trap", point: "A member's point, copied", edge: "Edge trap (unsigned client)" },
        by: function (w) { return "received by " + w; }, days: function (a, b) { return "first served " + a + ", last " + b; },
        dist: function (s) { return s + " m from the position typed"; }, suspects: "Readers whose mark it carries", noSuspect: "No reader's mark matches.",
        network: "network", readers: "Suspicious readers",
        readersLead: "Readers whose reading looked like a machine's (scored by the server, never on one sign alone). Nobody is ever banned for it; slowdowns end by themselves. Your call: a person (no slowdown for 90 days) or a scraper (kept 400 days).",
        noReaders: "No suspicious reader in 7 days.",
        reasons: { sweep: "even grid", breadth: "very wide area", sustained: "hours on end", volume: "beyond any person", flood: "far beyond",
                   forged: "forged signature", unsigned_member: "unsigned member", datacenter: "datacenter network", trap_probe: "wrote to a trap", tripwire: "hit a decoy in the app", teleport: "impossible travel", risk: "shield score" },
        slowed: function (s, n) { return "slowed " + s + (Number(n) === 1 ? " time" : " times"); },
        trapsN: function (s, n) { return s + (Number(n) === 1 ? " personal trap" : " personal traps"); },
        human: "A person", scraper: "A scraper", verdicts: { human: "A person, said the owner", scraper: "A scraper, said the owner" },
        readerKinds: { u: "Member", i: "App without an account", ip: "Network" }, notYet: "Sections 127-128 aren't on the server yet."
      },
      lv: { title: "Read levels", lead: "What each community read gets: exact near the phone and for an offline area being saved; approximate (about 1 km) far away, past the day's exact reads, or for a phone that failed its check. Nobody is ever refused. In observation the server only counts it and still answers exactly.",
        modes: { observe: "Observation", enforce: "Applied", off: "Off" }, reads: "Reads", approx: "approximate",
        reasons: { near: "near", saved: "offline area", tap: "point opened", device: "phone refused", roaming: "too many places", far: "far away", no_hint: "no position", over_budget: "past the day's areas", over_taps: "past the day's points" },
        devices: { attested: "attested phone", iphone: "iPhone", weak: "unproven phone", unsigned: "unsigned", failing: "refused" }, mix: "Phones",
        none: "No community read counted yet.", edge: "Edge", tripHits: "Decoys hit", tileOver: "Tile budgets passed", noEvents: "No decoy hit and no tile budget passed.",
        trips: "Readers a decoy flagged", noTrips: "No reader hit a decoy.", notYet: "Section 131 isn't on the server yet." }
    },
    fr: {
      signins: "Connexions à la console", signinsLead: "Chaque connexion arrivée jusqu'aux chiffres (mot de passe et code), la plus récente d'abord, gardée 180 jours : l'appareil en gros et le réseau sous forme de code, jamais une adresse.",
      noSignins: "Aucune connexion pour l'instant.", roles: { owner: "Propriétaire", admin: "Admin", partner: "Partenaire", city: "Ville" }, other: "autre", net: function (h) { return "réseau " + h; },
      colon: " : ", title: "Sécurité (Bouclier)", lead: "Le bouclier guette les attaques et répond tout seul ; chaque réponse expire et s'annule ici. Il peut aussi mettre un admin en pause (une heure au plus, le propriétaire prévenu) ; chaque changement ici demande un code frais.",
      unavailable: "Le bouclier n'est pas encore sur le serveur (sections 101-102).", forbidden: "Ce compte ne peut pas gérer la sécurité (il faut « Interrupteurs d'urgence »).",
      refused: "Le serveur a refusé cette modification.", done: "C'est fait.", level: "Niveau de menace", untilT: function (t) { return "jusqu'au " + t; }, noUntil: "jusqu'à nouvel ordre",
      levels: { 0: "Calme", 1: "Attention", 2: "Alerte", 3: "Attaque", 4: "Siège" },
      levelHelp: { 0: "Rien d'inhabituel.", 1: "Journal et résumé.", 2: "Limites resserrées pour les nouveaux comptes, SMS coupés, défi anti-robot.",
                   3: "Nouveaux comptes en lecture seule ; écritures des comptes peu fiables en attente.", 4: "Toute l'app en lecture seule sauf les admins ; inscriptions fermées." },
      zones: "Zones", setLevel: "Changer le niveau", minutes: "Minutes (0 = jusqu'à nouvel ordre)", apply: "Appliquer",
      confirmSiege: "Siège : toute l'app passe en lecture seule, sauf pour les admins. Continuer ?",
      enforcement: "Signatures", modes: { off: "Coupées", log: "Journal seulement", writes: "Exigées pour écrire", all: "Exigées partout" },
      enforceHelp: "Toutes les versions depuis 1.1833 signent dès que leur téléphone est enregistré. Exige les signatures pour écrire quand la part ci-dessous reste au-dessus de 95 % ; « Exigées partout » refuse les appels non signés des membres (jamais les invités).",
      share: function (p) { return p + " % des appels des membres du dernier jour étaient signés (les invités ne signent jamais)"; },
      launch: "Lancement", launchHelp: "Le bouclier monte le niveau tout seul, jusqu'au plafond ci-dessous. Pour un lancement, garde-le à 1 : une foule de vrais nouveaux membres ressemble à une attaque tant qu'il n'a pas appris la nouvelle normale. Remonte-le après une semaine calme.",
      autoMax: "Niveau le plus haut que le bouclier met tout seul", signupIp: "Inscriptions par réseau et par heure", confirmEnforce: "Les versions de l'app qui ne signent pas ne pourront plus écrire. Continuer ?",
      history: "Historique (30 jours)", actions: "Réponses actives", noActions: "Aucune réponse active.", undo: "Annuler",
      by: { shield: "par le bouclier", admin: "par un admin" }, ends: function (t) { return "fin " + t; },
      entities: { user: "Membre", device: "Téléphone", ip: "Réseau", asn: "Fournisseur", cell: "Secteur", key: "Clé", global: "Partout", zone: "Zone",
                  spot: "Lieu", held: "Contenu retenu", campaign: "Campagne", action: "Réponse" },
      names: { slow: "Ralenti", challenge: "Défi anti-robot", summary: "Données résumées", mirror: "Miroir (fausses données)", block: "Bloqué",
               pending: "Écritures en attente", shadow: "Mode ombre", pause: "En pause", feature_off: "Fonction coupée", level: "Niveau", enforce: "Signatures",
               undo: "Annulation", rollback: "Retour arrière", approve: "Approuvé", reject: "Refusé", note: "Note" },
      pending: "En attente de vérification", noPending: "Rien en attente.", approve: "Approuver", reject: "Refuser",
      kinds: { spot: "Nouveau lieu", spot_edit: "Modification d'un lieu", review: "Avis", photo: "Photo", check: "Vérification", report: "Signalement",
               closure: "Signalement de travaux", idea: "Idée", suggestion: "Correction" },
      holds: { shadow: "Ombre", pending: "En attente", delay: "Différé" },
      rollback: "Retour arrière", rollbackLead: "Annule les modifications de lieux tant que personne ne les a changés depuis ; les conflits sont signalés, jamais écrasés.",
      member: "Identifiant du membre", point: "Identifiant du lieu", hours: "Heures (1-720)", rollbackMember: "Annuler ce membre", rollbackPoint: "Annuler ce lieu",
      confirmRollback: "Annuler ces modifications ?", rolled: function (n, c) { return n + " modifications annulées, " + c + " conflits"; },
      badInput: "Vérifie les champs.", campaigns: "Campagnes", noCampaigns: "Aucune campagne en 30 jours.", neutralize: "Neutraliser", dismiss: "Écarter",
      confirmNeutralize: "Passer ces comptes en mode ombre et bloquer leur réseau ou leur téléphone 72 h ? Chaque réponse s'annule.",
      ckinds: { shared_device: "Un téléphone, plusieurs comptes", network_swarm: "Nouveaux comptes derrière un même réseau", risky_cluster: "Comptes à risque ensemble",
                scraper: "Aspirateur de données", account_cluster: "Groupe serré de nouveaux comptes" },
      cstatus: { open: "Ouverte", neutralized: "Neutralisée", dismissed: "Écartée" }, size: function (n) { return n + " comptes"; },
      risk: "Scores les plus hauts", noRisk: "Aucun score notable.", chain: "Vérifier l'intégrité des journaux", chainOk: "Les deux journaux sont intacts.",
      chainBad: "Un journal a été modifié : préviens le propriétaire.",
      fresh: "Entre un code frais de ton app d'authentification pour confirmer ce changement.", freshGo: "Confirmer", freshWrong: "Code erroné ou expiré.",
      geo: "Pays interdits", geoLead: "Codes de deux lettres, séparés par des virgules. Hong Kong (HK), Macao (MO) et Taïwan (TW) ne sont pas dans la liste par défaut (KP, RU, CN).",
      geoSave: "Enregistrer la liste", geoNone: "aucun",
      reveal: "Révéler une identité", revealLead: "Les courriels et les noms sont gardés chiffrés et affichés masqués. Chaque révélation est journalisée et le propriétaire est prévenu : écris pourquoi.",
      revealKinds: { partner_email: "Courriel d'un partenaire (n° du partenaire)", event_name: "Nom d'une inscription (n° de l'inscription)", donor_name: "Nom d'un donateur (n° du don)", member_email: "Courriel d'un membre (id du membre)" },
      revealRef: "N°", revealReason: "Raison (10 caractères ou plus)", revealGo: "Révéler", revealNone: "Rien trouvé sous ce numéro.",
      breakGlass: "Bris de glace : lever toutes les actions sur mon compte", breakDone: function (n) { return n + " action(s) levée(s)."; },
      cp: {
        traps: "Copies et points pièges",
        trapsLead: "Tu as trouvé un de nos points dans une autre app, un site ou une carte ? Écris où il est (et son nom, ou son numéro s'il l'affiche). WaterNow te dit quel lecteur a reçu ce piège, et quand. Chaque vérification est notée.",
        lat: "Latitude", lon: "Longitude", name: "Nom, ou un mot du nom", id: "Numéro du point", find: "Vérifier", none: "Aucun piège ni point copié ici.",
        kinds: { personal: "Piège personnel", shared: "Piège commun", point: "Point d'un membre, copié", edge: "Piège de la passerelle (client non signé)" },
        by: function (w) { return "reçu par " + w; }, days: function (a, b) { return "servi la première fois le " + a + ", la dernière le " + b; },
        dist: function (s) { return s + " m de la position écrite"; }, suspects: "Lecteurs dont il porte la marque", noSuspect: "Aucune marque de lecteur ne correspond.",
        network: "réseau", readers: "Lecteurs suspects",
        readersLead: "Les lecteurs dont la lecture ressemblait à celle d'une machine (notés par le serveur, jamais sur un seul signe). Personne n'est jamais banni pour ça ; les ralentissements finissent tout seuls. À toi de trancher : une personne (aucun ralentissement pendant 90 jours) ou un aspirateur (gardé 400 jours).",
        noReaders: "Aucun lecteur suspect depuis 7 jours.",
        reasons: { sweep: "grille régulière", breadth: "zone très large", sustained: "des heures d'affilée", volume: "au-delà de toute personne", flood: "très au-delà",
                   forged: "signature falsifiée", unsigned_member: "membre non signé", datacenter: "réseau de centre de données", trap_probe: "a écrit sur un piège", tripwire: "a touché un leurre de l'app", teleport: "déplacement impossible", risk: "score du bouclier" },
        slowed: function (s) { return "ralenti " + s + " fois"; },
        trapsN: function (s, n) { return s + (Number(n) === 1 ? " piège personnel" : " pièges personnels"); },
        human: "Une personne", scraper: "Un aspirateur", verdicts: { human: "Une personne, selon le propriétaire", scraper: "Un aspirateur, selon le propriétaire" },
        readerKinds: { u: "Membre", i: "App sans compte", ip: "Réseau" }, notYet: "Les sections 127-128 ne sont pas encore sur le serveur."
      },
      lv: { title: "Niveaux de lecture", lead: "Ce que reçoit chaque lecture des points de la communauté : exact près du téléphone et pour une zone hors ligne qu'on enregistre ; approximatif (environ 1 km) au loin, une fois les lectures exactes du jour passées, ou pour un téléphone qui échoue sa vérification. Personne n'est jamais refusé. En observation, le serveur ne fait que compter et répond toujours exactement.",
        modes: { observe: "Observation", enforce: "Appliqué", off: "Arrêté" }, reads: "Lectures", approx: "approximatives",
        reasons: { near: "près", saved: "zone hors ligne", tap: "point ouvert", device: "téléphone refusé", roaming: "trop d'endroits", far: "au loin", no_hint: "sans position", over_budget: "zones du jour passées", over_taps: "points du jour passés" },
        devices: { attested: "téléphone attesté", iphone: "iPhone", weak: "téléphone non prouvé", unsigned: "non signé", failing: "refusé" }, mix: "Téléphones",
        none: "Aucune lecture de la communauté comptée pour l'instant.", edge: "Bordure", tripHits: "Leurres touchés", tileOver: "Budgets de tuiles dépassés", noEvents: "Aucun leurre touché, aucun budget de tuiles dépassé.",
        trips: "Lecteurs signalés par un leurre", noTrips: "Aucun lecteur n'a touché de leurre.", notYet: "La section 131 n'est pas encore sur le serveur." }
    },
    es: {
      signins: "Inicios de sesión en la consola", signinsLead: "Cada inicio de sesión que llegó a las cifras (contraseña y código), el más reciente primero, guardado 180 días: el dispositivo a grandes rasgos y la red como un código, nunca una dirección.",
      noSignins: "Aún no hay inicios de sesión.", roles: { owner: "Propietario", admin: "Administrador", partner: "Socio", city: "Ciudad" }, other: "otro", net: function (h) { return "red " + h; },
      colon: ": ", title: "Seguridad (Bouclier)", lead: "El escudo vigila los ataques y responde solo; cada respuesta caduca y se puede deshacer aquí. También puede pausar a un administrador (una hora como máximo, con aviso al propietario); cada cambio aquí pide un código nuevo.",
      unavailable: "El escudo aún no está en el servidor (secciones 101-102).", forbidden: "Esta cuenta no puede gestionar la seguridad (necesita «Interruptores de emergencia»).",
      refused: "El servidor rechazó este cambio.", done: "Hecho.", level: "Nivel de amenaza", untilT: function (t) { return "hasta " + t; }, noUntil: "hasta nuevo aviso",
      levels: { 0: "Calma", 1: "Atención", 2: "Alerta", 3: "Ataque", 4: "Asedio" },
      levelHelp: { 0: "Nada inusual.", 1: "Registro y resumen.", 2: "Límites más estrictos para cuentas nuevas, SMS cortados, desafío antirrobot.",
                   3: "Cuentas nuevas en solo lectura; las escrituras de cuentas poco fiables esperan revisión.", 4: "Toda la app en solo lectura salvo los administradores; registros cerrados." },
      zones: "Zonas", setLevel: "Cambiar el nivel", minutes: "Minutos (0 = hasta nuevo aviso)", apply: "Aplicar",
      confirmSiege: "Asedio: toda la app pasa a solo lectura, salvo para los administradores. ¿Continuar?",
      enforcement: "Firmas", modes: { off: "Desactivadas", log: "Solo registro", writes: "Exigidas para escribir", all: "Exigidas en todo" },
      enforceHelp: "Todas las versiones desde la 1.1833 firman en cuanto su teléfono queda registrado. Exige las firmas para escribir cuando la proporción de abajo se mantenga por encima del 95 %; «Exigidas en todo» rechaza las llamadas sin firmar de los miembros (nunca las de los invitados).",
      share: function (p) { return "el " + p + " % de las llamadas de los miembros del último día estaban firmadas (los invitados nunca firman)"; },
      launch: "Lanzamiento", launchHelp: "El escudo sube el nivel por sí solo, hasta el tope de abajo. Para un lanzamiento, déjalo en 1: una multitud de miembros nuevos reales le parece un ataque hasta que aprende la nueva normalidad. Vuelve a subirlo tras una semana tranquila.",
      autoMax: "Nivel más alto que el escudo pone por sí solo", signupIp: "Registros por red y por hora", confirmEnforce: "Las versiones de la app que no firman ya no podrán escribir. ¿Continuar?",
      history: "Historial (30 días)", actions: "Respuestas activas", noActions: "Ninguna respuesta activa.", undo: "Deshacer",
      by: { shield: "por el escudo", admin: "por un administrador" }, ends: function (t) { return "termina " + t; },
      entities: { user: "Miembro", device: "Teléfono", ip: "Red", asn: "Proveedor", cell: "Área", key: "Clave", global: "En todas partes", zone: "Zona",
                  spot: "Lugar", held: "Contenido retenido", campaign: "Campaña", action: "Respuesta" },
      names: { slow: "Ralentizado", challenge: "Desafío antirrobot", summary: "Solo datos resumidos", mirror: "Espejo (datos falsos)", block: "Bloqueado",
               pending: "Escrituras en espera", shadow: "Modo sombra", pause: "En pausa", feature_off: "Función cortada", level: "Nivel", enforce: "Firmas",
               undo: "Deshecho", rollback: "Reversión", approve: "Aprobado", reject: "Rechazado", note: "Nota" },
      pending: "En espera de revisión", noPending: "Nada en espera.", approve: "Aprobar", reject: "Rechazar",
      kinds: { spot: "Lugar nuevo", spot_edit: "Cambio de un lugar", review: "Reseña", photo: "Foto", check: "Comprobación", report: "Denuncia",
               closure: "Aviso de obras", idea: "Idea", suggestion: "Corrección" },
      holds: { shadow: "Sombra", pending: "En espera", delay: "Diferido" },
      rollback: "Revertir", rollbackLead: "Revierte los cambios en lugares mientras nadie los haya cambiado después; los conflictos se indican, nunca se sobrescriben.",
      member: "Id del miembro", point: "Id del lugar", hours: "Horas (1-720)", rollbackMember: "Revertir al miembro", rollbackPoint: "Revertir el lugar",
      confirmRollback: "¿Revertir estos cambios?", rolled: function (n, c) { return n + " cambios revertidos, " + c + " conflictos"; },
      badInput: "Revisa los campos.", campaigns: "Campañas", noCampaigns: "Ninguna campaña en 30 días.", neutralize: "Neutralizar", dismiss: "Descartar",
      confirmNeutralize: "¿Poner estas cuentas en modo sombra y bloquear su red o teléfono 72 h? Cada respuesta se puede deshacer.",
      ckinds: { shared_device: "Un teléfono, varias cuentas", network_swarm: "Cuentas nuevas tras una misma red", risky_cluster: "Cuentas de riesgo juntas",
                scraper: "Extractor de datos", account_cluster: "Grupo compacto de cuentas nuevas" },
      cstatus: { open: "Abierta", neutralized: "Neutralizada", dismissed: "Descartada" }, size: function (n) { return n + " cuentas"; },
      risk: "Puntuaciones más altas", noRisk: "Ninguna puntuación notable.", chain: "Comprobar la integridad de los registros", chainOk: "Ambos registros están intactos.",
      chainBad: "Se alteró un registro: avisa al propietario.",
      fresh: "Escribe un código nuevo de tu app de autenticación para confirmar este cambio.", freshGo: "Confirmar", freshWrong: "Código incorrecto o caducado.",
      geo: "Países prohibidos", geoLead: "Códigos de dos letras, separados por comas. Hong Kong (HK), Macao (MO) y Taiwán (TW) no están en la lista por defecto (KP, RU, CN).",
      geoSave: "Guardar la lista", geoNone: "ninguno",
      reveal: "Revelar una identidad", revealLead: "Los correos y los nombres se guardan cifrados y se muestran enmascarados. Cada revelación queda registrada y se avisa al propietario: escribe por qué.",
      revealKinds: { partner_email: "Correo de un socio (n.º del socio)", event_name: "Nombre de una inscripción (n.º de la inscripción)", donor_name: "Nombre de un donante (n.º de la donación)", member_email: "Correo de un miembro (id del miembro)" },
      revealRef: "N.º", revealReason: "Motivo (10 caracteres o más)", revealGo: "Revelar", revealNone: "No se encontró nada con este número.",
      breakGlass: "Romper el cristal: levantar todas las acciones sobre mi cuenta", breakDone: function (n) { return n + " acción(es) levantada(s)."; },
      cp: {
        traps: "Copias y puntos trampa",
        trapsLead: "¿Encontraste uno de nuestros puntos en otra app, un sitio o un mapa? Escribe dónde está (y su nombre, o su número si lo muestra). WaterNow te dice qué lector recibió esa trampa, y cuándo. Cada consulta queda registrada.",
        lat: "Latitud", lon: "Longitud", name: "Nombre, o una palabra del nombre", id: "Número del punto", find: "Comprobar", none: "Ninguna trampa ni punto copiado aquí.",
        kinds: { personal: "Trampa personal", shared: "Trampa común", point: "Punto de un miembro, copiado", edge: "Trampa de la pasarela (cliente sin firma)" },
        by: function (w) { return "recibida por " + w; }, days: function (a, b) { return "servida por primera vez el " + a + ", por última vez el " + b; },
        dist: function (s) { return s + " m de la posición escrita"; }, suspects: "Lectores cuya marca lleva", noSuspect: "Ninguna marca de lector coincide.",
        network: "red", readers: "Lectores sospechosos",
        readersLead: "Lectores cuya lectura parecía la de una máquina (puntuados por el servidor, nunca por una sola señal). Nadie es expulsado por ello; las ralentizaciones terminan solas. Tú decides: una persona (sin ralentización durante 90 días) o un extractor (se guarda 400 días).",
        noReaders: "Ningún lector sospechoso en 7 días.",
        reasons: { sweep: "cuadrícula regular", breadth: "zona muy amplia", sustained: "horas seguidas", volume: "más allá de cualquier persona", flood: "muy por encima",
                   forged: "firma falsificada", unsigned_member: "miembro sin firma", datacenter: "red de centro de datos", trap_probe: "escribió en una trampa", tripwire: "tocó un señuelo de la app", teleport: "viaje imposible", risk: "puntuación del escudo" },
        slowed: function (s, n) { return "ralentizado " + s + (Number(n) === 1 ? " vez" : " veces"); },
        trapsN: function (s, n) { return s + (Number(n) === 1 ? " trampa personal" : " trampas personales"); },
        human: "Una persona", scraper: "Un extractor", verdicts: { human: "Una persona, según el propietario", scraper: "Un extractor, según el propietario" },
        readerKinds: { u: "Miembro", i: "App sin cuenta", ip: "Red" }, notYet: "Las secciones 127-128 aún no están en el servidor."
      },
      lv: { title: "Niveles de lectura", lead: "Lo que recibe cada lectura de los puntos de la comunidad: exacto cerca del teléfono y para un área sin conexión que se guarda; aproximado (cerca de 1 km) lejos, al pasar las lecturas exactas del día, o para un teléfono que no pasa su verificación. Nunca se rechaza a nadie. En observación, el servidor solo cuenta y sigue respondiendo con exactitud.",
        modes: { observe: "Observación", enforce: "Aplicado", off: "Apagado" }, reads: "Lecturas", approx: "aproximadas",
        reasons: { near: "cerca", saved: "área sin conexión", tap: "punto abierto", device: "teléfono rechazado", roaming: "demasiados lugares", far: "lejos", no_hint: "sin posición", over_budget: "áreas del día pasadas", over_taps: "puntos del día pasados" },
        devices: { attested: "teléfono certificado", iphone: "iPhone", weak: "teléfono sin prueba", unsigned: "sin firma", failing: "rechazado" }, mix: "Teléfonos",
        none: "Aún no se contó ninguna lectura de la comunidad.", edge: "Borde", tripHits: "Señuelos tocados", tileOver: "Presupuestos de teselas superados", noEvents: "Ningún señuelo tocado ni presupuesto de teselas superado.",
        trips: "Lectores señalados por un señuelo", noTrips: "Ningún lector tocó un señuelo.", notYet: "La sección 131 aún no está en el servidor." }
    },
    de: {
      signins: "Anmeldungen an der Konsole", signinsLead: "Jede Anmeldung bis zu den Zahlen (Passwort und Code), die neueste zuerst, 180 Tage aufbewahrt: das Gerät grob und das Netz als Code, nie eine Adresse.",
      noSignins: "Noch keine Anmeldung.", roles: { owner: "Inhaber", admin: "Admin", partner: "Partner", city: "Stadt" }, other: "andere", net: function (h) { return "Netz " + h; },
      colon: ": ", title: "Sicherheit (Bouclier)", lead: "Der Schutzschild erkennt Angriffe und reagiert selbst; jede Reaktion läuft ab und lässt sich hier rückgängig machen. Er kann auch Admins pausieren (höchstens eine Stunde, der Inhaber wird benachrichtigt); jede Änderung hier verlangt einen frischen Code.",
      unavailable: "Der Schutzschild ist noch nicht auf dem Server (Abschnitte 101-102).", forbidden: "Dieses Konto kann die Sicherheit nicht verwalten (es braucht „Notschalter“).",
      refused: "Der Server hat diese Änderung abgelehnt.", done: "Erledigt.", level: "Bedrohungsstufe", untilT: function (t) { return "bis " + t; }, noUntil: "bis auf Weiteres",
      levels: { 0: "Ruhig", 1: "Achtung", 2: "Alarm", 3: "Angriff", 4: "Belagerung" },
      levelHelp: { 0: "Nichts Ungewöhnliches.", 1: "Protokoll und Zusammenfassung.", 2: "Strengere Grenzen für neue Konten, SMS aus, Anti-Bot-Prüfung.",
                   3: "Neue Konten nur lesend; Schreibvorgänge wenig vertrauenswürdiger Konten warten auf Prüfung.", 4: "Die ganze App nur lesend außer für Admins; Registrierung geschlossen." },
      zones: "Zonen", setLevel: "Stufe ändern", minutes: "Minuten (0 = bis auf Weiteres)", apply: "Anwenden",
      confirmSiege: "Belagerung: Die ganze App wird für alle außer Admins schreibgeschützt. Fortfahren?",
      enforcement: "Signaturen", modes: { off: "Aus", log: "Nur protokollieren", writes: "Zum Schreiben nötig", all: "Überall nötig" },
      enforceHelp: "Jede Version seit 1.1833 signiert, sobald ihr Telefon registriert ist. Verlange Signaturen zum Schreiben, wenn der Anteil unten über 95 % bleibt; „Überall nötig“ lehnt unsignierte Aufrufe von Mitgliedern ab (Gäste nie).",
      share: function (p) { return p + " % der Aufrufe von Mitgliedern am letzten Tag waren signiert (Gäste signieren nie)"; },
      launch: "Start", launchHelp: "Der Schutzschild erhöht die Stufe selbst, bis zur Obergrenze unten. Lass sie für einen Start auf 1: Eine Menge echter neuer Mitglieder sieht für ihn wie ein Angriff aus, bis er das neue Normal gelernt hat. Erhöhe sie nach einer ruhigen Woche wieder.",
      autoMax: "Höchste Stufe, die der Schutzschild selbst setzt", signupIp: "Registrierungen pro Netz und Stunde", confirmEnforce: "App-Versionen ohne Signatur können dann nicht mehr schreiben. Fortfahren?",
      history: "Verlauf (30 Tage)", actions: "Aktive Reaktionen", noActions: "Keine aktive Reaktion.", undo: "Rückgängig",
      by: { shield: "vom Schutzschild", admin: "von einem Admin" }, ends: function (t) { return "endet " + t; },
      entities: { user: "Mitglied", device: "Telefon", ip: "Netz", asn: "Anbieter", cell: "Gebiet", key: "Schlüssel", global: "Überall", zone: "Zone",
                  spot: "Ort", held: "Zurückgehaltener Inhalt", campaign: "Kampagne", action: "Reaktion" },
      names: { slow: "Verlangsamt", challenge: "Anti-Bot-Prüfung", summary: "Nur zusammengefasste Daten", mirror: "Spiegel (falsche Daten)", block: "Gesperrt",
               pending: "Schreiben zurückgehalten", shadow: "Schattenmodus", pause: "Pausiert", feature_off: "Funktion aus", level: "Stufe", enforce: "Signaturen",
               undo: "Rückgängig", rollback: "Zurückgesetzt", approve: "Freigegeben", reject: "Abgelehnt", note: "Notiz" },
      pending: "Wartet auf Prüfung", noPending: "Nichts wartet.", approve: "Freigeben", reject: "Ablehnen",
      kinds: { spot: "Neuer Ort", spot_edit: "Änderung eines Orts", review: "Bewertung", photo: "Foto", check: "Prüfung", report: "Meldung",
               closure: "Baustellen-Meldung", idea: "Idee", suggestion: "Korrektur" },
      holds: { shadow: "Schatten", pending: "Wartend", delay: "Verzögert" },
      rollback: "Zurücksetzen", rollbackLead: "Setzt Änderungen an Orten zurück, solange niemand sie seither geändert hat; Konflikte werden gemeldet, nie überschrieben.",
      member: "Mitglieds-ID", point: "Orts-ID", hours: "Stunden (1-720)", rollbackMember: "Mitglied zurücksetzen", rollbackPoint: "Ort zurücksetzen",
      confirmRollback: "Diese Änderungen zurücksetzen?", rolled: function (n, c) { return n + " Änderungen zurückgesetzt, " + c + " Konflikte"; },
      badInput: "Prüf die Felder.", campaigns: "Kampagnen", noCampaigns: "Keine Kampagne in 30 Tagen.", neutralize: "Neutralisieren", dismiss: "Verwerfen",
      confirmNeutralize: "Diese Konten in den Schattenmodus versetzen und ihr Netz oder Telefon 72 h sperren? Jede Reaktion lässt sich rückgängig machen.",
      ckinds: { shared_device: "Ein Telefon, mehrere Konten", network_swarm: "Neue Konten hinter einem Netz", risky_cluster: "Riskante Konten zusammen",
                scraper: "Daten-Abgreifer", account_cluster: "Enge Gruppe neuer Konten" },
      cstatus: { open: "Offen", neutralized: "Neutralisiert", dismissed: "Verworfen" }, size: function (n) { return n + " Konten"; },
      risk: "Höchste Werte", noRisk: "Kein auffälliger Wert.", chain: "Unversehrtheit der Protokolle prüfen", chainOk: "Beide Protokolle sind unversehrt.",
      chainBad: "Ein Protokoll wurde verändert: Sag es dem Inhaber.",
      fresh: "Gib einen frischen Code aus deiner Authenticator-App ein, um diese Änderung zu bestätigen.", freshGo: "Bestätigen", freshWrong: "Falscher oder abgelaufener Code.",
      geo: "Gesperrte Länder", geoLead: "Zweistellige Codes, durch Kommas getrennt. Hongkong (HK), Macau (MO) und Taiwan (TW) stehen nicht auf der Standardliste (KP, RU, CN).",
      geoSave: "Liste speichern", geoNone: "keine",
      reveal: "Eine Identität aufdecken", revealLead: "E-Mail-Adressen und Namen werden verschlüsselt gespeichert und maskiert angezeigt. Jedes Aufdecken wird protokolliert und der Inhaber benachrichtigt: Schreib den Grund.",
      revealKinds: { partner_email: "E-Mail eines Partners (Partner-Nr.)", event_name: "Name einer Anmeldung (Anmelde-Nr.)", donor_name: "Name einer spendenden Person (Spenden-Nr.)", member_email: "E-Mail eines Mitglieds (Mitglieds-ID)" },
      revealRef: "Nr.", revealReason: "Grund (mindestens 10 Zeichen)", revealGo: "Aufdecken", revealNone: "Unter dieser Nummer gibt es nichts.",
      breakGlass: "Notfallzugang: alle Maßnahmen gegen mein Konto aufheben", breakDone: function (n) { return n + " Maßnahme(n) aufgehoben."; },
      cp: {
        traps: "Kopien und Fallenpunkte",
        trapsLead: "Einen unserer Punkte in einer anderen App, auf einer Website oder Karte gefunden? Gib ein, wo er liegt (und seinen Namen oder seine Nummer, falls sie angezeigt wird). WaterNow sagt dir, welcher Leser diese Falle bekommen hat und wann. Jede Prüfung wird protokolliert.",
        lat: "Breitengrad", lon: "Längengrad", name: "Name oder ein Wort daraus", id: "Punktnummer", find: "Prüfen", none: "Hier gibt es keine Falle und keinen kopierten Punkt.",
        kinds: { personal: "Persönliche Falle", shared: "Gemeinsame Falle", point: "Punkt eines Mitglieds, kopiert", edge: "Falle des Edge-Servers (Client ohne Signatur)" },
        by: function (w) { return "erhalten von " + w; }, days: function (a, b) { return "zuerst ausgeliefert am " + a + ", zuletzt am " + b; },
        dist: function (s) { return s + " m von der eingegebenen Position"; }, suspects: "Leser, deren Markierung er trägt", noSuspect: "Keine Lesermarkierung passt.",
        network: "Netz", readers: "Verdächtige Leser",
        readersLead: "Leser, deren Lesen wie das einer Maschine aussah (vom Server bewertet, nie nach einem einzigen Zeichen). Niemand wird dafür gesperrt; Verlangsamungen enden von selbst. Du entscheidest: ein Mensch (90 Tage keine Verlangsamung) oder ein Scraper (400 Tage aufbewahrt).",
        noReaders: "Seit 7 Tagen kein verdächtiger Leser.",
        reasons: { sweep: "gleichmäßiges Raster", breadth: "sehr großes Gebiet", sustained: "stundenlang", volume: "jenseits jedes Menschen", flood: "weit darüber",
                   forged: "gefälschte Signatur", unsigned_member: "Mitglied ohne Signatur", datacenter: "Rechenzentrumsnetz", trap_probe: "hat in eine Falle geschrieben", tripwire: "hat einen Köder der App ausgelöst", teleport: "unmögliche Reise", risk: "Schutzschild-Wert" },
        slowed: function (s) { return s + "-mal verlangsamt"; },
        trapsN: function (s, n) { return s + (Number(n) === 1 ? " persönliche Falle" : " persönliche Fallen"); },
        human: "Ein Mensch", scraper: "Ein Scraper", verdicts: { human: "Ein Mensch, laut Inhaber", scraper: "Ein Scraper, laut Inhaber" },
        readerKinds: { u: "Mitglied", i: "App ohne Konto", ip: "Netz" }, notYet: "Die Abschnitte 127-128 sind noch nicht auf dem Server."
      },
      lv: { title: "Lesestufen", lead: "Was jede Abfrage der Community-Orte bekommt: genau in der Nähe des Telefons und für ein Offline-Gebiet, das gespeichert wird; ungefähr (etwa 1 km) in der Ferne, nach den genauen Abfragen des Tages oder für ein Telefon, das seine Prüfung nicht besteht. Niemand wird je abgewiesen. In der Beobachtung zählt der Server nur und antwortet weiter genau.",
        modes: { observe: "Beobachtung", enforce: "Angewendet", off: "Aus" }, reads: "Abfragen", approx: "ungefähr",
        reasons: { near: "in der Nähe", saved: "Offline-Gebiet", tap: "Ort geöffnet", device: "Telefon abgewiesen", roaming: "zu viele Orte", far: "in der Ferne", no_hint: "ohne Position", over_budget: "Gebiete des Tages überschritten", over_taps: "Orte des Tages überschritten" },
        devices: { attested: "geprüftes Telefon", iphone: "iPhone", weak: "unbewiesenes Telefon", unsigned: "unsigniert", failing: "abgewiesen" }, mix: "Telefone",
        none: "Noch keine Abfrage der Community gezählt.", edge: "Rand", tripHits: "Ausgelöste Köder", tileOver: "Überschrittene Kachel-Budgets", noEvents: "Kein Köder ausgelöst, kein Kachel-Budget überschritten.",
        trips: "Von einem Köder gemeldete Leser", noTrips: "Kein Leser hat einen Köder ausgelöst.", notYet: "Abschnitt 131 ist noch nicht auf dem Server." }
    },
    pt: {
      signins: "Entradas no console", signinsLead: "Cada entrada que chegou aos números (senha e código), a mais recente primeiro, guardada por 180 dias: o aparelho em linhas gerais e a rede como um código, nunca um endereço.",
      noSignins: "Nenhuma entrada ainda.", roles: { owner: "Proprietário", admin: "Administrador", partner: "Parceiro", city: "Cidade" }, other: "outro", net: function (h) { return "rede " + h; },
      colon: ": ", title: "Segurança (Bouclier)", lead: "O escudo vigia os ataques e responde sozinho; cada resposta expira e pode ser desfeita aqui. Ele também pode pausar um administrador (uma hora no máximo, com aviso ao proprietário); cada mudança aqui pede um código novo.",
      unavailable: "O escudo ainda não está no servidor (seções 101-102).", forbidden: "Esta conta não pode gerenciar a segurança (precisa de \"Interruptores de emergência\").",
      refused: "O servidor recusou esta alteração.", done: "Feito.", level: "Nível de ameaça", untilT: function (t) { return "até " + t; }, noUntil: "até nova ordem",
      levels: { 0: "Calmo", 1: "Atenção", 2: "Alerta", 3: "Ataque", 4: "Cerco" },
      levelHelp: { 0: "Nada fora do comum.", 1: "Registro e resumo.", 2: "Limites mais rígidos para contas novas, SMS desligado, desafio antirrobô.",
                   3: "Contas novas só leitura; as gravações de contas pouco confiáveis aguardam revisão.", 4: "O app inteiro só leitura, exceto para administradores; cadastros fechados." },
      zones: "Zonas", setLevel: "Mudar o nível", minutes: "Minutos (0 = até nova ordem)", apply: "Aplicar",
      confirmSiege: "Cerco: o app inteiro fica só leitura para todos, exceto administradores. Continuar?",
      enforcement: "Assinaturas", modes: { off: "Desligadas", log: "Só registro", writes: "Exigidas para gravar", all: "Exigidas em tudo" },
      enforceHelp: "Todas as versões desde a 1.1833 assinam assim que o telefone é registrado. Exija as assinaturas para gravar quando a parcela abaixo ficar acima de 95 %; \"Exigidas em tudo\" recusa as chamadas sem assinatura dos membros (nunca as dos convidados).",
      share: function (p) { return p + " % das chamadas dos membros do último dia estavam assinadas (os convidados nunca assinam)"; },
      launch: "Lançamento", launchHelp: "O escudo sobe o nível sozinho, até o teto abaixo. Para um lançamento, deixe em 1: uma multidão de membros novos de verdade parece um ataque até ele aprender o novo normal. Suba de novo depois de uma semana tranquila.",
      autoMax: "Nível mais alto que o escudo define sozinho", signupIp: "Cadastros por rede e por hora", confirmEnforce: "As versões do app que não assinam não poderão mais gravar. Continuar?",
      history: "Histórico (30 dias)", actions: "Respostas ativas", noActions: "Nenhuma resposta ativa.", undo: "Desfazer",
      by: { shield: "pelo escudo", admin: "por um administrador" }, ends: function (t) { return "termina " + t; },
      entities: { user: "Membro", device: "Telefone", ip: "Rede", asn: "Provedor", cell: "Área", key: "Chave", global: "Em todo lugar", zone: "Zona",
                  spot: "Local", held: "Conteúdo retido", campaign: "Campanha", action: "Resposta" },
      names: { slow: "Desacelerado", challenge: "Desafio antirrobô", summary: "Só dados resumidos", mirror: "Espelho (dados falsos)", block: "Bloqueado",
               pending: "Gravações retidas", shadow: "Modo sombra", pause: "Pausado", feature_off: "Função desligada", level: "Nível", enforce: "Assinaturas",
               undo: "Desfeito", rollback: "Reversão", approve: "Aprovado", reject: "Recusado", note: "Nota" },
      pending: "Aguardando revisão", noPending: "Nada aguardando.", approve: "Aprovar", reject: "Recusar",
      kinds: { spot: "Local novo", spot_edit: "Alteração de um local", review: "Avaliação", photo: "Foto", check: "Verificação", report: "Denúncia",
               closure: "Aviso de obras", idea: "Ideia", suggestion: "Correção" },
      holds: { shadow: "Sombra", pending: "Aguardando", delay: "Adiado" },
      rollback: "Reverter", rollbackLead: "Desfaz as alterações em locais enquanto ninguém as mudou depois; os conflitos são indicados, nunca sobrescritos.",
      member: "Id do membro", point: "Id do local", hours: "Horas (1-720)", rollbackMember: "Reverter o membro", rollbackPoint: "Reverter o local",
      confirmRollback: "Reverter estas alterações?", rolled: function (n, c) { return n + " alterações revertidas, " + c + " conflitos"; },
      badInput: "Confira os campos.", campaigns: "Campanhas", noCampaigns: "Nenhuma campanha em 30 dias.", neutralize: "Neutralizar", dismiss: "Descartar",
      confirmNeutralize: "Colocar estas contas em modo sombra e bloquear a rede ou o telefone delas por 72 h? Cada resposta pode ser desfeita.",
      ckinds: { shared_device: "Um telefone, várias contas", network_swarm: "Contas novas atrás de uma mesma rede", risky_cluster: "Contas de risco juntas",
                scraper: "Coletor de dados", account_cluster: "Grupo fechado de contas novas" },
      cstatus: { open: "Aberta", neutralized: "Neutralizada", dismissed: "Descartada" }, size: function (n) { return n + " contas"; },
      risk: "Pontuações mais altas", noRisk: "Nenhuma pontuação notável.", chain: "Verificar a integridade dos registros", chainOk: "Os dois registros estão intactos.",
      chainBad: "Um registro foi alterado: avise o proprietário.",
      fresh: "Digite um código novo do seu app autenticador para confirmar esta mudança.", freshGo: "Confirmar", freshWrong: "Código errado ou expirado.",
      geo: "Países proibidos", geoLead: "Códigos de duas letras, separados por vírgulas. Hong Kong (HK), Macau (MO) e Taiwan (TW) não estão na lista padrão (KP, RU, CN).",
      geoSave: "Salvar a lista", geoNone: "nenhum",
      reveal: "Revelar uma identidade", revealLead: "E-mails e nomes ficam guardados criptografados e aparecem mascarados. Cada revelação é registrada e o proprietário é avisado: escreva o motivo.",
      revealKinds: { partner_email: "E-mail de um parceiro (n.º do parceiro)", event_name: "Nome de uma inscrição (n.º da inscrição)", donor_name: "Nome de um doador (n.º da doação)", member_email: "E-mail de um membro (id do membro)" },
      revealRef: "N.º", revealReason: "Motivo (10 caracteres ou mais)", revealGo: "Revelar", revealNone: "Nada encontrado com este número.",
      breakGlass: "Quebra-vidro: suspender todas as ações sobre minha conta", breakDone: function (n) { return n + " ação(ões) suspensa(s)."; },
      cp: {
        traps: "Cópias e pontos-armadilha",
        trapsLead: "Achou um dos nossos pontos em outro app, site ou mapa? Escreva onde ele está (e o nome, ou o número se aparecer). O WaterNow diz qual leitor recebeu essa armadilha, e quando. Cada consulta fica registrada.",
        lat: "Latitude", lon: "Longitude", name: "Nome, ou uma palavra dele", id: "Número do ponto", find: "Verificar", none: "Nenhuma armadilha nem ponto copiado aqui.",
        kinds: { personal: "Armadilha pessoal", shared: "Armadilha comum", point: "Ponto de um membro, copiado", edge: "Armadilha do servidor de borda (cliente sem assinatura)" },
        by: function (w) { return "recebida por " + w; }, days: function (a, b) { return "servida pela primeira vez em " + a + ", pela última em " + b; },
        dist: function (s) { return s + " m da posição digitada"; }, suspects: "Leitores cuja marca ele carrega", noSuspect: "Nenhuma marca de leitor corresponde.",
        network: "rede", readers: "Leitores suspeitos",
        readersLead: "Leitores cuja leitura parecia a de uma máquina (pontuados pelo servidor, nunca por um único sinal). Ninguém é banido por isso; as lentidões terminam sozinhas. Você decide: uma pessoa (sem lentidão por 90 dias) ou um raspador (guardado por 400 dias).",
        noReaders: "Nenhum leitor suspeito em 7 dias.",
        reasons: { sweep: "grade regular", breadth: "área muito ampla", sustained: "horas a fio", volume: "além de qualquer pessoa", flood: "muito além",
                   forged: "assinatura falsificada", unsigned_member: "membro sem assinatura", datacenter: "rede de data center", trap_probe: "escreveu em uma armadilha", tripwire: "acionou uma isca do app", teleport: "viagem impossível", risk: "pontuação do escudo" },
        slowed: function (s, n) { return "desacelerado " + s + (Number(n) === 1 ? " vez" : " vezes"); },
        trapsN: function (s, n) { return s + (Number(n) === 1 ? " armadilha pessoal" : " armadilhas pessoais"); },
        human: "Uma pessoa", scraper: "Um raspador", verdicts: { human: "Uma pessoa, segundo o proprietário", scraper: "Um raspador, segundo o proprietário" },
        readerKinds: { u: "Membro", i: "App sem conta", ip: "Rede" }, notYet: "As seções 127-128 ainda não estão no servidor."
      },
      lv: { title: "Níveis de leitura", lead: "O que cada leitura dos pontos da comunidade recebe: exato perto do celular e para uma área offline que está sendo salva; aproximado (cerca de 1 km) longe, depois das leituras exatas do dia ou para um celular que falha na verificação. Ninguém é recusado. Em observação, o servidor só conta e continua respondendo com exatidão.",
        modes: { observe: "Observação", enforce: "Aplicado", off: "Desligado" }, reads: "Leituras", approx: "aproximadas",
        reasons: { near: "perto", saved: "área offline", tap: "ponto aberto", device: "celular recusado", roaming: "lugares demais", far: "longe", no_hint: "sem posição", over_budget: "áreas do dia passadas", over_taps: "pontos do dia passados" },
        devices: { attested: "celular atestado", iphone: "iPhone", weak: "celular sem prova", unsigned: "sem assinatura", failing: "recusado" }, mix: "Celulares",
        none: "Nenhuma leitura da comunidade contada ainda.", edge: "Borda", tripHits: "Iscas acionadas", tileOver: "Orçamentos de blocos passados", noEvents: "Nenhuma isca acionada e nenhum orçamento de blocos passado.",
        trips: "Leitores sinalizados por uma isca", noTrips: "Nenhum leitor acionou uma isca.", notYet: "A seção 131 ainda não está no servidor." }
    },
    ja: {
      signins: "コンソールへのログイン", signinsLead: "数値の画面まで進んだログイン（パスワードとコード）を新しい順に180日間保存します。端末はおおまかな種類のみ、ネットワークはコードで表示し、アドレスは保存しません。",
      noSignins: "まだログインはありません。", roles: { owner: "オーナー", admin: "管理者", partner: "パートナー", city: "自治体" }, other: "その他", net: function (h) { return "ネットワーク " + h; },
      colon: "：", title: "セキュリティ（Bouclier）", lead: "シールドが攻撃を監視し、自動で対応します。どの対応も期限付きで、ここで取り消せます。管理者も一時停止できます（最長1時間、オーナーに通知）。ここでの変更には毎回新しいコードが必要です。",
      unavailable: "シールドはまだサーバーにありません（セクション101-102）。", forbidden: "このアカウントではセキュリティを管理できません（「緊急スイッチ」の権限が必要です）。",
      refused: "サーバーがこの変更を拒否しました。", done: "完了しました。", level: "脅威レベル", untilT: function (t) { return t + "まで"; }, noUntil: "変更するまで",
      levels: { 0: "平穏", 1: "注意", 2: "警戒", 3: "攻撃", 4: "包囲" },
      levelHelp: { 0: "異常はありません。", 1: "記録と要約。", 2: "新規アカウントの制限を強化、SMS停止、ボット対策チャレンジ。",
                   3: "新規アカウントは閲覧のみ。信頼の低いアカウントの書き込みは確認待ち。", 4: "管理者以外はアプリ全体が閲覧のみ。新規登録停止。" },
      zones: "ゾーン", setLevel: "レベルを変更", minutes: "分（0 = 変更するまで）", apply: "適用",
      confirmSiege: "包囲：管理者以外はアプリ全体が閲覧のみになります。続けますか？",
      enforcement: "署名", modes: { off: "オフ", log: "記録のみ", writes: "書き込みに必須", all: "すべてに必須" },
      enforceHelp: "1.1833以降のすべてのバージョンは、端末が登録されるとすぐに署名します。下の割合が95%を超えたままになったら、書き込みに署名を必須にしてください。「すべてに必須」は署名のないメンバーの呼び出しを拒否します（ゲストは拒否しません）。",
      share: function (p) { return "直近1日のメンバーの呼び出しの" + p + "%が署名済み（ゲストは署名しません）"; },
      launch: "ローンチ", launchHelp: "シールドは下の上限までレベルを自動で上げます。ローンチ中は1にしてください。新しい日常を学ぶまでは、本物の新規メンバーの大群も攻撃に見えます。落ち着いた1週間のあとで戻してください。",
      autoMax: "シールドが自動で設定する最高レベル", signupIp: "ネットワークごとの1時間あたりの登録数", confirmEnforce: "署名しないバージョンのアプリは書き込めなくなります。続けますか？",
      history: "履歴（30日）", actions: "有効な対応", noActions: "有効な対応はありません。", undo: "取り消す",
      by: { shield: "シールドによる", admin: "管理者による" }, ends: function (t) { return t + "に終了"; },
      entities: { user: "メンバー", device: "端末", ip: "ネットワーク", asn: "プロバイダー", cell: "地域", key: "キー", global: "全体", zone: "ゾーン",
                  spot: "場所", held: "保留中のコンテンツ", campaign: "キャンペーン", action: "対応" },
      names: { slow: "低速化", challenge: "ボット対策チャレンジ", summary: "要約データのみ", mirror: "ミラー（偽データ）", block: "ブロック",
               pending: "書き込み保留", shadow: "シャドーモード", pause: "一時停止", feature_off: "機能停止", level: "レベル", enforce: "署名",
               undo: "取り消し", rollback: "ロールバック", approve: "承認", reject: "却下", note: "メモ" },
      pending: "確認待ち", noPending: "確認待ちはありません。", approve: "承認", reject: "却下",
      kinds: { spot: "新しい場所", spot_edit: "場所の編集", review: "レビュー", photo: "写真", check: "確認", report: "報告",
               closure: "工事の報告", idea: "アイデア", suggestion: "修正" },
      holds: { shadow: "シャドー", pending: "保留", delay: "延期" },
      rollback: "ロールバック", rollbackLead: "その後誰も変更していない場所の変更を元に戻します。競合は報告され、上書きされることはありません。",
      member: "メンバーID", point: "場所ID", hours: "時間（1-720）", rollbackMember: "メンバーを元に戻す", rollbackPoint: "場所を元に戻す",
      confirmRollback: "これらの変更を元に戻しますか？", rolled: function (n, c) { return n + "件を元に戻しました、競合" + c + "件"; },
      badInput: "入力内容を確認してください。", campaigns: "キャンペーン", noCampaigns: "30日間キャンペーンはありません。", neutralize: "無力化", dismiss: "却下",
      confirmNeutralize: "これらのアカウントをシャドーモードにし、ネットワークまたは端末を72時間ブロックしますか？各対応は取り消せます。",
      ckinds: { shared_device: "1台の端末に複数アカウント", network_swarm: "同じネットワークの新規アカウント群", risky_cluster: "リスクの高いアカウント群",
                scraper: "データ収集ボット", account_cluster: "新規アカウントの密集グループ" },
      cstatus: { open: "未対応", neutralized: "無力化済み", dismissed: "却下済み" }, size: function (n) { return n + "アカウント"; },
      risk: "最も高いスコア", noRisk: "目立ったスコアはありません。", chain: "ログの完全性を確認", chainOk: "両方のログは改ざんされていません。",
      chainBad: "ログが改ざんされました。オーナーに連絡してください。",
      fresh: "この変更を確定するには、認証アプリの新しいコードを入力してください。", freshGo: "確定", freshWrong: "コードが違うか、期限切れです。",
      geo: "利用禁止の国", geoLead: "2文字のコードをカンマで区切って入力します。香港（HK）、マカオ（MO）、台湾（TW）は既定のリスト（KP、RU、CN）に含まれません。",
      geoSave: "リストを保存", geoNone: "なし",
      reveal: "本人情報を表示", revealLead: "メールアドレスと名前は暗号化して保管され、伏せ字で表示されます。表示するたびに記録され、オーナーに通知されます。理由を書いてください。",
      revealKinds: { partner_email: "パートナーのメール（パートナー番号）", event_name: "申込者の名前（申込番号）", donor_name: "寄付者の名前（寄付番号）", member_email: "メンバーのメール（メンバーID）" },
      revealRef: "番号", revealReason: "理由（10文字以上）", revealGo: "表示する", revealNone: "この番号では見つかりませんでした。",
      breakGlass: "緊急解除：自分のアカウントへの措置をすべて解除", breakDone: function (n) { return n + "件の措置を解除しました。"; },
      cp: {
        traps: "コピーとトラップ地点",
        trapsLead: "ほかのアプリやサイト、地図で WaterNow の地点を見つけましたか？その場所（と名前、表示されていれば番号）を入力してください。どの閲覧者がいつそのトラップを受け取ったかを WaterNow が示します。確認はすべて記録されます。",
        lat: "緯度", lon: "経度", name: "名前、またはその中の語", id: "地点番号", find: "確認する", none: "ここにはトラップもコピーされた地点もありません。",
        kinds: { personal: "個別トラップ", shared: "共通トラップ", point: "メンバーの地点（コピー）", edge: "エッジのトラップ（署名なしのクライアント）" },
        by: function (w) { return w + " が受け取りました"; }, days: function (a, b) { return "初回 " + a + "、最終 " + b; },
        dist: function (s) { return "入力した位置から " + s + " m"; }, suspects: "この地点に印が残る閲覧者", noSuspect: "一致する閲覧者の印はありません。",
        network: "ネットワーク", readers: "疑わしい閲覧者",
        readersLead: "機械のような読み方をした閲覧者です（サーバーが採点し、ひとつの兆候だけでは判断しません）。これで利用停止になることはなく、減速は自然に終わります。人（90日間減速なし）か、スクレイパー（400日間保存）かを選んでください。",
        noReaders: "この7日間、疑わしい閲覧者はいません。",
        reasons: { sweep: "規則的な格子", breadth: "非常に広い範囲", sustained: "何時間も続けて", volume: "人の範囲を超える量", flood: "はるかに超える量",
                   forged: "偽造された署名", unsigned_member: "署名なしのメンバー", datacenter: "データセンターのネットワーク", trap_probe: "トラップに書き込んだ", tripwire: "アプリのおとりに触れた", teleport: "ありえない移動", risk: "シールドのスコア" },
        slowed: function (s) { return s + "回減速"; },
        trapsN: function (s) { return "個別トラップ " + s + "件"; },
        human: "人", scraper: "スクレイパー", verdicts: { human: "人（オーナーの判断）", scraper: "スクレイパー（オーナーの判断）" },
        readerKinds: { u: "メンバー", i: "アカウントなしのアプリ", ip: "ネットワーク" }, notYet: "セクション 127〜128 はまだサーバーにありません。"
      },
      lv: { title: "読み取りレベル", lead: "コミュニティのスポットの読み取りごとに返す内容：端末の近くと、保存中のオフラインエリアは正確に。遠い場所、その日の正確な読み取りを使い切った後、確認に失敗した端末にはおおよそ（約1 km）で返します。拒否することはありません。観察中はサーバーが数えるだけで、これまでどおり正確に返します。",
        modes: { observe: "観察", enforce: "適用中", off: "オフ" }, reads: "読み取り", approx: "おおよそ",
        reasons: { near: "近く", saved: "オフラインエリア", tap: "スポットを開いた", device: "端末を拒否", roaming: "場所が多すぎる", far: "遠く", no_hint: "位置なし", over_budget: "その日のエリアを超過", over_taps: "その日のスポットを超過" },
        devices: { attested: "証明済みの端末", iphone: "iPhone", weak: "未証明の端末", unsigned: "署名なし", failing: "拒否" }, mix: "端末",
        none: "コミュニティの読み取りはまだ数えられていません。", edge: "エッジ", tripHits: "触れられたおとり", tileOver: "超過したタイル枠", noEvents: "おとりへの接触もタイル枠の超過もありません。",
        trips: "おとりで報告された閲覧者", noTrips: "おとりに触れた閲覧者はいません。", notYet: "セクション 131 はまだサーバーにありません。" }
    },
    ro: {
      signins: "Conectări la consolă", signinsLead: "Fiecare conectare care a ajuns la cifre (parolă și cod), cea mai recentă prima, păstrată 180 de zile: dispozitivul în linii mari și rețeaua sub formă de cod, niciodată o adresă.",
      noSignins: "Încă nicio conectare.", roles: { owner: "Proprietar", admin: "Administrator", partner: "Partener", city: "Oraș" }, other: "altul", net: function (h) { return "rețea " + h; },
      colon: ": ", title: "Securitate (Bouclier)", lead: "Scutul urmărește atacurile și răspunde singur; fiecare răspuns expiră și poate fi anulat aici. Poate pune și un administrator pe pauză (cel mult o oră, cu anunțarea proprietarului); fiecare schimbare de aici cere un cod nou.",
      unavailable: "Scutul nu este încă pe server (secțiunile 101-102).", forbidden: "Acest cont nu poate gestiona securitatea (îi trebuie „Întrerupătoare de urgență”).",
      refused: "Serverul a refuzat această modificare.", done: "Gata.", level: "Nivel de amenințare", untilT: function (t) { return "până la " + t; }, noUntil: "până la noi ordine",
      levels: { 0: "Calm", 1: "Atenție", 2: "Alertă", 3: "Atac", 4: "Asediu" },
      levelHelp: { 0: "Nimic neobișnuit.", 1: "Jurnal și rezumat.", 2: "Limite mai stricte pentru conturile noi, SMS oprit, provocare anti-robot.",
                   3: "Conturile noi doar citesc; scrierile conturilor de încredere scăzută așteaptă verificare.", 4: "Toată aplicația doar în citire, cu excepția administratorilor; înscrieri închise." },
      zones: "Zone", setLevel: "Schimbă nivelul", minutes: "Minute (0 = până la noi ordine)", apply: "Aplică",
      confirmSiege: "Asediu: toată aplicația trece în citire pentru toți, cu excepția administratorilor. Continui?",
      enforcement: "Semnături", modes: { off: "Oprite", log: "Doar jurnal", writes: "Cerute pentru scriere", all: "Cerute peste tot" },
      enforceHelp: "Toate versiunile de la 1.1833 semnează imediat ce telefonul e înregistrat. Cere semnături pentru scriere când proporția de mai jos rămâne peste 95 %; „Cerute peste tot” refuză apelurile nesemnate ale membrilor (niciodată pe ale invitaților).",
      share: function (p) { return p + " % din apelurile membrilor din ultima zi au fost semnate (invitații nu semnează niciodată)"; },
      launch: "Lansare", launchHelp: "Scutul ridică singur nivelul, până la plafonul de mai jos. Pentru o lansare, lasă-l la 1: o mulțime de membri noi reali arată ca un atac până învață noua normalitate. Ridică-l din nou după o săptămână liniștită.",
      autoMax: "Cel mai înalt nivel pe care scutul îl pune singur", signupIp: "Înscrieri pe rețea și pe oră", confirmEnforce: "Versiunile aplicației care nu semnează nu vor mai putea scrie. Continui?",
      history: "Istoric (30 de zile)", actions: "Răspunsuri active", noActions: "Niciun răspuns activ.", undo: "Anulează",
      by: { shield: "de scut", admin: "de un administrator" }, ends: function (t) { return "se termină " + t; },
      entities: { user: "Membru", device: "Telefon", ip: "Rețea", asn: "Furnizor", cell: "Zonă mică", key: "Cheie", global: "Peste tot", zone: "Zonă",
                  spot: "Loc", held: "Conținut reținut", campaign: "Campanie", action: "Răspuns" },
      names: { slow: "Încetinit", challenge: "Provocare anti-robot", summary: "Doar date rezumate", mirror: "Oglindă (date false)", block: "Blocat",
               pending: "Scrieri reținute", shadow: "Mod umbră", pause: "În pauză", feature_off: "Funcție oprită", level: "Nivel", enforce: "Semnături",
               undo: "Anulare", rollback: "Revenire", approve: "Aprobat", reject: "Respins", note: "Notă" },
      pending: "În așteptarea verificării", noPending: "Nimic în așteptare.", approve: "Aprobă", reject: "Respinge",
      kinds: { spot: "Loc nou", spot_edit: "Modificarea unui loc", review: "Recenzie", photo: "Fotografie", check: "Verificare", report: "Semnalare",
               closure: "Semnalare de lucrări", idea: "Idee", suggestion: "Corectură" },
      holds: { shadow: "Umbră", pending: "În așteptare", delay: "Amânat" },
      rollback: "Revenire", rollbackLead: "Anulează modificările locurilor cât timp nimeni nu le-a schimbat de atunci; conflictele sunt semnalate, niciodată suprascrise.",
      member: "Id-ul membrului", point: "Id-ul locului", hours: "Ore (1-720)", rollbackMember: "Anulează membrul", rollbackPoint: "Anulează locul",
      confirmRollback: "Anulezi aceste modificări?", rolled: function (n, c) { return n + " modificări anulate, " + c + " conflicte"; },
      badInput: "Verifică câmpurile.", campaigns: "Campanii", noCampaigns: "Nicio campanie în 30 de zile.", neutralize: "Neutralizează", dismiss: "Respinge",
      confirmNeutralize: "Treci aceste conturi în mod umbră și blochezi rețeaua sau telefonul lor 72 h? Fiecare răspuns poate fi anulat.",
      ckinds: { shared_device: "Un telefon, mai multe conturi", network_swarm: "Conturi noi în spatele aceleiași rețele", risky_cluster: "Conturi riscante împreună",
                scraper: "Colector de date", account_cluster: "Grup strâns de conturi noi" },
      cstatus: { open: "Deschisă", neutralized: "Neutralizată", dismissed: "Respinsă" }, size: function (n) { return n + " conturi"; },
      risk: "Cele mai mari scoruri", noRisk: "Niciun scor notabil.", chain: "Verifică integritatea jurnalelor", chainOk: "Ambele jurnale sunt intacte.",
      chainBad: "Un jurnal a fost modificat: anunță proprietarul.",
      fresh: "Introdu un cod nou din aplicația de autentificare ca să confirmi această schimbare.", freshGo: "Confirmă", freshWrong: "Cod greșit sau expirat.",
      geo: "Țări interzise", geoLead: "Coduri din două litere, separate prin virgulă. Hong Kong (HK), Macao (MO) și Taiwan (TW) nu sunt în lista implicită (KP, RU, CN).",
      geoSave: "Salvează lista", geoNone: "niciuna",
      reveal: "Dezvăluie o identitate", revealLead: "Adresele de e-mail și numele sunt păstrate criptate și afișate mascat. Fiecare dezvăluire e înregistrată și proprietarul e anunțat: scrie de ce.",
      revealKinds: { partner_email: "E-mailul unui partener (nr. partenerului)", event_name: "Numele unei înscrieri (nr. înscrierii)", donor_name: "Numele unui donator (nr. donației)", member_email: "E-mailul unui membru (id-ul membrului)" },
      revealRef: "Nr.", revealReason: "Motiv (cel puțin 10 caractere)", revealGo: "Dezvăluie", revealNone: "Nu s-a găsit nimic sub acest număr.",
      breakGlass: "Spargerea geamului: ridică toate acțiunile asupra contului meu", breakDone: function (n) { return n + " acțiune(i) ridicată(e)."; },
      cp: {
        traps: "Copii și puncte-capcană",
        trapsLead: "Ai găsit unul dintre punctele noastre în altă aplicație, pe un site sau pe o hartă? Scrie unde este (și numele, sau numărul dacă îl afișează). WaterNow îți spune ce cititor a primit capcana și când. Fiecare verificare e înregistrată.",
        lat: "Latitudine", lon: "Longitudine", name: "Nume, sau un cuvânt din el", id: "Numărul punctului", find: "Verifică", none: "Nicio capcană și niciun punct copiat aici.",
        kinds: { personal: "Capcană personală", shared: "Capcană comună", point: "Punctul unui membru, copiat", edge: "Capcana porții (client nesemnat)" },
        by: function (w) { return "primită de " + w; }, days: function (a, b) { return "servită prima dată pe " + a + ", ultima dată pe " + b; },
        dist: function (s) { return s + " m de poziția scrisă"; }, suspects: "Cititori al căror semn îl poartă", noSuspect: "Niciun semn de cititor nu se potrivește.",
        network: "rețea", readers: "Cititori suspecți",
        readersLead: "Cititori a căror citire semăna cu a unei mașini (notați de server, niciodată după un singur semn). Nimeni nu e interzis pentru asta; încetinirile se termină singure. Tu decizi: o persoană (fără încetinire 90 de zile) sau un extractor (păstrat 400 de zile).",
        noReaders: "Niciun cititor suspect în 7 zile.",
        reasons: { sweep: "grilă regulată", breadth: "zonă foarte largă", sustained: "ore în șir", volume: "peste orice persoană", flood: "mult peste",
                   forged: "semnătură falsificată", unsigned_member: "membru nesemnat", datacenter: "rețea de centru de date", trap_probe: "a scris într-o capcană", tripwire: "a atins o momeală din aplicație", teleport: "deplasare imposibilă", risk: "scorul scutului" },
        slowed: function (s, n) { n = Number(n); return "încetinit " + s + (n === 1 ? " dată" : (n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : "") + " ori"); },
        trapsN: function (s, n) { n = Number(n); return s + (n === 1 ? " capcană personală" : (n % 100 >= 20 || (n > 0 && n % 100 === 0) ? " de" : "") + " capcane personale"); },
        human: "O persoană", scraper: "Un extractor", verdicts: { human: "O persoană, după proprietar", scraper: "Un extractor, după proprietar" },
        readerKinds: { u: "Membru", i: "Aplicație fără cont", ip: "Rețea" }, notYet: "Secțiunile 127-128 nu sunt încă pe server."
      },
      lv: { title: "Niveluri de citire", lead: "Ce primește fiecare citire a punctelor comunității: exact lângă telefon și pentru o zonă offline care se salvează; aproximativ (cam 1 km) departe, după citirile exacte ale zilei sau pentru un telefon care nu trece verificarea. Nimeni nu e refuzat. În observare, serverul doar numără și răspunde în continuare exact.",
        modes: { observe: "Observare", enforce: "Aplicat", off: "Oprit" }, reads: "Citiri", approx: "aproximative",
        reasons: { near: "aproape", saved: "zonă offline", tap: "punct deschis", device: "telefon refuzat", roaming: "prea multe locuri", far: "departe", no_hint: "fără poziție", over_budget: "zonele zilei depășite", over_taps: "punctele zilei depășite" },
        devices: { attested: "telefon atestat", iphone: "iPhone", weak: "telefon nedovedit", unsigned: "nesemnat", failing: "refuzat" }, mix: "Telefoane",
        none: "Nicio citire a comunității numărată încă.", edge: "Margine", tripHits: "Momeli atinse", tileOver: "Bugete de dale depășite", noEvents: "Nicio momeală atinsă, niciun buget de dale depășit.",
        trips: "Cititori semnalați de o momeală", noTrips: "Niciun cititor n-a atins o momeală.", notYet: "Secțiunea 131 nu e încă pe server." }
    }
  };

  var REVEAL = ["partner_email", "event_name", "donor_name", "member_email"];
  var api = { REVEAL: REVEAL, STRINGS: STRINGS, status: status, signins: signins, deviceText: deviceText, reasonText: reasonText, intIn: intIn, uuid: uuid, pointId: pointId, tone: tone, undoable: undoable,
              MATCH_KINDS: MATCH_KINDS, REASONS: REASONS, trapMatches: trapMatches, scrapeFlags: scrapeFlags, coord: coord,
              LV_REASONS: LV_REASONS, LV_DEVICES: LV_DEVICES, readLevels: readLevels,
              KINDS: KINDS, HOLDS: HOLDS, MODES: MODES, CAMPAIGNS: CAMPAIGNS, CSTATUS: CSTATUS, ENTITIES: ENTITIES, ACTIONS: ACTIONS };
  if (node) { module.exports = api; return; }

  // ---- The page ----
  var A = root.WNCAPP;
  if (!A) return;
  var T = STRINGS[A.lang] || STRINGS.en, nf = new Intl.NumberFormat(A.lang);
  var fmt = new Intl.DateTimeFormat(A.lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
  function clear(x) { while (x.firstChild) x.removeChild(x.firstChild); return x; }
  function btn(parent, t, cls) { var b = el("button", cls || "ghost small-btn", t); b.type = "button"; parent.appendChild(b); return b; }
  function day(s) { return s ? fmt.format(new Date(s)) : "—"; }
  function field(parent, label, attrs) {
    var w = el("label", "sec-field sec-" + ((attrs && attrs.type) || "text")), i = el("input");
    w.appendChild(el("span", "muted small", label));
    Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    w.appendChild(i);
    parent.appendChild(w);
    return i;
  }
  function pick(parent, label, values, names, current) {
    var w = el("label", "sec-field sec-select"), s = el("select");
    w.appendChild(el("span", "muted small", label));
    values.forEach(function (v) { var o = el("option", null, names[v]); o.value = String(v); if (String(v) === String(current)) o.selected = true; s.appendChild(o); });
    w.appendChild(s);
    parent.appendChild(w);
    return s;
  }
  function section(t) { var s = el("div", "sec-block"); s.appendChild(el("h3", null, t)); box.appendChild(s); return s; }

  var box = document.getElementById("securite"), st = null, log = null, flags = null, levels = null, msg = null, inited = false, busy = false;
  var dfmt = new Intl.DateTimeFormat(A.lang, { day: "numeric", month: "short", timeZone: "UTC" });
  function ymdText(s) { return s ? dfmt.format(new Date(s + "T12:00:00Z")) : "—"; }
  /** A reader as the owner reads it: a member by name, an app or a network by the first digits of its hashed key. */
  function whoText(reader, who) {
    var k = reader.split(":")[0], id = reader.slice(k.length + 1);
    if (k === "u") return T.cp.readerKinds.u + " " + (who ? who + " · " : "") + id.slice(0, 8);
    if (k === "d") return T.entities.device + " " + id.slice(0, 8);
    return (T.cp.readerKinds[k] || T.cp.readerKinds.ip) + " " + id.slice(0, 8);
  }
  function say(t, cls) { if (msg) { msg.textContent = t || ""; msg.className = "msg" + (cls ? " " + cls : ""); } }
  function fatal(e) {
    if (e.status === 401) { A.lost(); return true; }
    if (e.code === "WNMFA") { A.showMfa(); return true; }
    return false;
  }
  function denied(e) { return e.code === "42501" || e.status === 403; }

  async function load() {
    try {
      st = status(await A.rpc("sec_admin_status", {}));
      // The console's sign-ins (section 120): none before it is applied, and never in the way of the rest.
      log = await A.rpc("sec_admin_console_signins", {}).then(signins, function () { return null; });
      // Section 128's suspicious readers: none before it is applied, and never in the way of the rest.
      flags = await A.rpc("scrape_admin_flags", { p_days: 7 }).then(scrapeFlags, function () { return null; });
      // Section 131's read levels: none before it is applied, and never in the way of the rest.
      levels = await A.rpc("admin_read_levels", { p_days: 14 }).then(readLevels, function () { return null; });
    } catch (e) {
      if (fatal(e)) return;
      clear(box);
      box.appendChild(el("h2", null, T.title));
      box.appendChild(el("p", "note", e.status === 404 ? T.unavailable : denied(e) ? T.forbidden : e.code === "offline" ? A.T.offline : T.refused));
      box.classList.remove("hidden");
      return;
    }
    render();
  }

  // One write, then the card again; [after] (optional) words the answer.
  async function act(name, args, after) {
    if (busy) return;
    busy = true;
    try {
      var out = await A.rpc(name, args);
      if (!out || out.result !== "ok") { say(T.refused, "err"); return; }
      await load();
      say(after ? after(out) : T.done, "ok");
    } catch (e) {
      if (e.code === "WNTOTP") { busy = false; fresh(function () { act(name, args, after); }); return; }
      if (!fatal(e)) say(denied(e) ? T.forbidden : e.code === "offline" ? A.T.offline : T.refused, "err");
    } finally { busy = false; }
  }

  // Section 105: a shield change wants a code verified in the last 5 minutes; asked here, then [again] runs once more.
  function fresh(again) {
    var old = document.getElementById("sec-fresh");
    if (old) old.parentNode.removeChild(old);
    var f = el("div", "sec-form sec-fresh");
    f.id = "sec-fresh";
    f.setAttribute("role", "group");
    f.appendChild(el("p", "small", T.fresh));
    var i = field(f, T.fresh, { type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "7" });
    var go = btn(f, T.freshGo);
    go.addEventListener("click", async function () {
      var d = String(i.value).replace(/\D/g, "").slice(0, 6);
      if (d.length !== 6) { say(T.freshWrong, "err"); return; }
      var r = await A.freshCode(d).catch(function () { return "failed"; });
      if (r !== "ok") { say(T.freshWrong, "err"); i.value = ""; i.focus(); return; }
      f.parentNode.removeChild(f);
      again();
    });
    box.insertBefore(f, box.children[1] || null);
    i.focus();
  }

  function actionLine(ul, a, withUndo) {
    var li = el("li"), top = el("div", "rc-item-top");
    top.appendChild(el("b", null, (T.names[a.action] || a.action) + " · " + (T.entities[a.entity] || a.entity) + (a.entityId && a.entityId !== "*" ? " " + a.entityId.slice(0, 12) : "")));
    top.appendChild(el("span", "chip" + (a.by === "shield" ? " sec-watch" : ""), T.by[a.by]));
    li.appendChild(top);
    var meta = [day(a.created_at)];
    if (a.expires_at) meta.push(T.ends(day(a.expires_at)));
    if (a.reason) meta.push(a.reason);
    li.appendChild(el("div", "muted small", meta.join(" · ")));
    if (withUndo && undoable(a)) btn(li, T.undo).addEventListener("click", function () { act("sec_admin_undo", { p_action_id: a.id }); });
    ul.appendChild(li);
  }

  function render() {
    clear(box);
    box.classList.remove("hidden");
    var head = el("div", "card-head"), hl = el("div");
    hl.appendChild(el("h2", null, T.title));
    hl.appendChild(el("p", "muted small", T.lead));
    head.appendChild(hl);
    box.appendChild(head);

    // The level, its zones, the setting.
    var lv = section(T.level), now = el("div", "sec-level");
    now.appendChild(el("span", "chip sec-" + tone(st.level), st.level + " · " + T.levels[st.level]));
    now.appendChild(el("span", "muted small", st.until ? T.untilT(day(st.until)) : st.level > 0 ? T.noUntil : ""));
    lv.appendChild(now);
    lv.appendChild(el("p", "muted small", T.levelHelp[st.level]));
    if (st.zones.length) {
      lv.appendChild(el("p", "muted small", T.zones + T.colon + st.zones.map(function (z) { return z.zone + " " + z.level + " · " + T.levels[z.level]; }).join(", ")));
    }
    var form = el("div", "sec-form");
    var lsel = pick(form, T.setLevel, [0, 1, 2, 3, 4], T.levels, st.level);
    var mins = field(form, T.minutes, { type: "number", min: "0", max: "43200", value: "60", inputmode: "numeric" });
    btn(form, T.apply, "ghost small-btn").addEventListener("click", function () {
      var level = intIn(lsel.value, 0, 4), m = intIn(mins.value, 0, 43200);
      if (level == null || m == null) { say(T.badInput, "err"); return; }
      if (level === 4 && !root.confirm(T.confirmSiege)) return;
      act("sec_admin_set_level", { p_level: level, p_minutes: m });
    });
    lv.appendChild(form);

    var en = section(T.enforcement);
    en.appendChild(el("p", "muted small", T.enforceHelp + (st.share != null ? " " + T.share(nf.format(st.share)) + "." : "")));
    var eform = el("div", "sec-form"), esel = pick(eform, T.enforcement, MODES, T.modes, st.setting);
    btn(eform, T.apply, "ghost small-btn").addEventListener("click", function () {
      var mode = esel.value;
      if (MODES.indexOf(mode) < 0) return;
      if ((mode === "writes" || mode === "all") && !root.confirm(T.confirmEnforce)) return;
      act("sec_admin_set_enforcement", { p_mode: mode });
    });
    en.appendChild(eform);

    // Section 113: the launch's two levers (the shield's own ceiling, sign-ups per network), behind a fresh code.
    var la = section(T.launch);
    la.appendChild(el("p", "muted small", T.launchHelp));
    var lform = el("div", "sec-form"), caps = {};
    [0, 1, 2, 3].forEach(function (n) { caps[n] = n + " · " + T.levels[n]; });
    var asel = pick(lform, T.autoMax, [0, 1, 2, 3], caps, st.autoMax);
    var sip = field(lform, T.signupIp, { type: "number", min: "1", max: "1000", value: String(st.signupIp), inputmode: "numeric" });
    btn(lform, T.apply, "ghost small-btn").addEventListener("click", function () {
      var a = intIn(asel.value, 0, 3), s = intIn(sip.value, 1, 1000);
      if (a == null || s == null) { say(T.badInput, "err"); return; }
      act("sec_admin_set_options", { p_patch: { auto_max_level: a, signup_ip_hour: s } });
    });
    la.appendChild(lform);

    // The shield's answers in force, then the history of levels.
    var ac = section(T.actions);
    var live = st.actions.filter(function (a) { return a.action !== "level" || a.entity !== "global"; });
    if (!live.length) ac.appendChild(el("p", "note", T.noActions));
    else { var ul = el("ul", "rc-list"); live.forEach(function (a) { actionLine(ul, a, true); }); ac.appendChild(ul); }
    if (st.history.length) {
      var hi = section(T.history), hul = el("ul", "rc-list");
      st.history.forEach(function (a) { actionLine(hul, a, true); });
      hi.appendChild(hul);
    }

    // Who opened the console: when, the role, the device in broad terms, the network as a code.
    if (log) {
      var si = section(T.signins);
      si.appendChild(el("p", "muted small", T.signinsLead));
      if (!log.length) si.appendChild(el("p", "note", T.noSignins));
      else {
        var sul = el("ul", "rc-list");
        log.forEach(function (x) {
          var li = el("li"), top = el("div", "rc-item-top");
          top.appendChild(el("b", null, x.who || T.roles[x.role]));
          top.appendChild(el("span", "chip", T.roles[x.role]));
          li.appendChild(top);
          li.appendChild(el("div", "muted small", [day(x.at), x.scope, deviceText(x.device, T.other), x.net ? T.net(x.net) : ""].filter(Boolean).join(" · ")));
          sul.appendChild(li);
        });
        si.appendChild(sul);
      }
    }

    // Held content.
    var pe = section(T.pending);
    if (!st.pending.length) pe.appendChild(el("p", "note", T.noPending));
    else {
      var pul = el("ul", "rc-list");
      st.pending.forEach(function (p) {
        var li = el("li"), top = el("div", "rc-item-top");
        top.appendChild(el("b", null, T.kinds[p.kind]));
        top.appendChild(el("span", "chip sec-" + (p.hold === "shadow" ? "bad" : p.hold === "pending" ? "warn" : "watch"), T.holds[p.hold]));
        li.appendChild(top);
        if (p.summary) li.appendChild(el("div", "small", p.summary));
        li.appendChild(el("div", "muted small", day(p.created_at) + (p.user ? " · " + p.user.slice(0, 8) : "")));
        var row = el("div", "rc-acts");
        btn(row, T.approve).addEventListener("click", function () { act("sec_admin_pending_decide", { p_id: p.id, p_approve: true }); });
        btn(row, T.reject, "ghost small-btn rc-danger").addEventListener("click", function () { act("sec_admin_pending_decide", { p_id: p.id, p_approve: false }); });
        li.appendChild(row);
        pul.appendChild(li);
      });
      pe.appendChild(pul);
    }

    // Rollback.
    var rb = section(T.rollback);
    rb.appendChild(el("p", "muted small", T.rollbackLead));
    var rf = el("div", "sec-form");
    var who = field(rf, T.member, { type: "text", autocomplete: "off", spellcheck: "false", maxlength: "36" });
    var wh = field(rf, T.hours, { type: "number", min: "1", max: "720", value: "24", inputmode: "numeric" });
    btn(rf, T.rollbackMember, "ghost small-btn rc-danger").addEventListener("click", function () {
      var u = uuid(who.value), h = intIn(wh.value, 1, 720);
      if (!u || h == null) { say(T.badInput, "err"); return; }
      if (!root.confirm(T.confirmRollback)) return;
      act("sec_admin_rollback", { p_user_id: u, p_hours: h }, function (o) { return T.rolled(nf.format(o.reverted || 0), nf.format(o.conflicts || 0)); });
    });
    rb.appendChild(rf);
    var pf = el("div", "sec-form");
    var pid = field(pf, T.point, { type: "text", autocomplete: "off", inputmode: "numeric", maxlength: "16" });
    var ph = field(pf, T.hours, { type: "number", min: "1", max: "720", value: "24", inputmode: "numeric" });
    btn(pf, T.rollbackPoint, "ghost small-btn rc-danger").addEventListener("click", function () {
      var p = pointId(pid.value), h = intIn(ph.value, 1, 720);
      if (p == null || h == null) { say(T.badInput, "err"); return; }
      if (!root.confirm(T.confirmRollback)) return;
      act("sec_admin_rollback_point", { p_spot_id: p, p_hours: h }, function (o) { return T.rolled(nf.format(o.reverted || 0), nf.format(o.conflicts || 0)); });
    });
    rb.appendChild(pf);

    // Campaigns.
    var ca = section(T.campaigns);
    if (!st.campaigns.length) ca.appendChild(el("p", "note", T.noCampaigns));
    else {
      var cul = el("ul", "rc-list");
      st.campaigns.forEach(function (c) {
        var li = el("li"), top = el("div", "rc-item-top");
        top.appendChild(el("b", null, T.ckinds[c.kind]));
        top.appendChild(el("span", "chip" + (c.status === "open" ? " sec-warn" : ""), T.cstatus[c.status]));
        li.appendChild(top);
        li.appendChild(el("div", "muted small", T.size(nf.format(c.size)) + " · " + day(c.first_at) + " → " + day(c.last_at)));
        if (c.status === "open") {
          var row = el("div", "rc-acts");
          btn(row, T.neutralize, "ghost small-btn rc-danger").addEventListener("click", function () {
            if (root.confirm(T.confirmNeutralize)) act("sec_admin_campaign_decide", { p_id: c.id, p_neutralize: true });
          });
          btn(row, T.dismiss).addEventListener("click", function () { act("sec_admin_campaign_decide", { p_id: c.id, p_neutralize: false }); });
          li.appendChild(row);
        }
        cul.appendChild(li);
      });
      ca.appendChild(cul);
    }

    // Sections 127-128: who received a trap found elsewhere; the readers who read like machines, for the owner to judge.
    var tp = section(T.cp.traps);
    tp.appendChild(el("p", "muted small", T.cp.trapsLead));
    var tf = el("div", "sec-form");
    var tla = field(tf, T.cp.lat, { type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", maxlength: "20" });
    var tlo = field(tf, T.cp.lon, { type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", maxlength: "20" });
    var tnm = field(tf, T.cp.name, { type: "text", autocomplete: "off", spellcheck: "false", maxlength: "120" });
    var tno = field(tf, T.cp.id, { type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "16" });
    var tres = el("ul", "rc-list");
    btn(tf, T.cp.find, "ghost small-btn").addEventListener("click", function () {
      var la = String(tla.value).trim(), lo = String(tlo.value).trim(), nm = String(tnm.value).trim(), no = String(tno.value).trim();
      var lat = la ? coord(la, 90) : null, lon = lo ? coord(lo, 180) : null, id = no ? pointId(no) : null;
      if ((la && lat == null) || (lo && lon == null) || (lat == null) !== (lon == null) || (no && id == null)
          || (nm && (nm.length < 3 || nm.length > 120)) || (lat == null && !nm && id == null)) { say(T.badInput, "err"); return; }
      A.rpc("admin_trap_whois", { p_lat: lat, p_lon: lon, p_name: nm || null, p_id: id }).then(function (o) {
        if (!o || o.result !== "ok") { say(o && o.result === "bad_request" ? T.badInput : T.refused, "err"); return; }
        clear(tres);
        var found = trapMatches(o);
        if (!found.length) tres.appendChild(el("li", "note", T.cp.none));
        found.forEach(function (m) {
          var li = el("li"), top = el("div", "rc-item-top");
          top.appendChild(el("b", null, T.cp.kinds[m.kind] + (m.name ? " · " + m.name : "")));
          if (m.dist != null) top.appendChild(el("span", "chip", T.cp.dist(nf.format(Math.round(m.dist)))));
          li.appendChild(top);
          var meta = [];
          if (m.reader) meta.push(T.cp.by(whoText(m.reader, m.who) + (m.net ? " · " + T.cp.network + " " + m.net : "")));
          if (m.first) meta.push(m.last ? T.cp.days(ymdText(m.first), ymdText(m.last)) : ymdText(m.first));
          if (meta.length) li.appendChild(el("div", "muted small", meta.join(" · ")));
          if (m.kind === "shared" || m.kind === "point") {
            li.appendChild(el("div", "muted small", m.suspects.length
              ? T.cp.suspects + T.colon + m.suspects.map(function (s) { return whoText(s.reader, s.who); }).join(", ") : T.cp.noSuspect));
          }
          tres.appendChild(li);
        });
        say(T.done, "ok");
      }).catch(function (e) {
        if (!fatal(e)) say(e.status === 404 ? T.cp.notYet : denied(e) ? T.forbidden : e.code === "offline" ? A.T.offline : T.refused, "err");
      });
    });
    tp.appendChild(tf);
    tp.appendChild(tres);

    var sr = section(T.cp.readers);
    sr.appendChild(el("p", "muted small", T.cp.readersLead));
    if (flags === null) sr.appendChild(el("p", "note", T.cp.notYet));
    else if (!flags.length) sr.appendChild(el("p", "note", T.cp.noReaders));
    else {
      var sul = el("ul", "rc-list");
      flags.forEach(function (f) {
        var li = el("li"), top = el("div", "rc-item-top");
        top.appendChild(el("b", null, whoText(f.reader, f.who)));
        top.appendChild(el("span", "chip sec-" + (f.score >= 80 ? "bad" : f.score >= 60 ? "warn" : "watch"), nf.format(f.score)));
        li.appendChild(top);
        var meta = [ymdText(f.day)].concat(f.reasons.map(function (r) { return T.cp.reasons[r]; }));
        if (f.slowed) meta.push(T.cp.slowed(nf.format(f.slowed), f.slowed));
        if (f.traps) meta.push(T.cp.trapsN(nf.format(f.traps), f.traps));
        li.appendChild(el("div", "muted small", meta.join(" · ")));
        if (f.verdict) li.appendChild(el("span", "chip", T.cp.verdicts[f.verdict]));
        else {
          var row = el("div", "rc-acts");
          btn(row, T.cp.human).addEventListener("click", function () { act("scrape_admin_review", { p_reader: f.reader, p_day: f.day, p_verdict: "human" }); });
          btn(row, T.cp.scraper, "ghost small-btn rc-danger").addEventListener("click", function () {
            act("scrape_admin_review", { p_reader: f.reader, p_day: f.day, p_verdict: "scraper" });
          });
          li.appendChild(row);
        }
        sul.appendChild(li);
      });
      sr.appendChild(sul);
    }

    // Section 131: what the community's reads got (or would get), the phones behind them, the edge's decoys and tile budgets.
    var lv = section(T.lv.title);
    lv.appendChild(el("p", "muted small", T.lv.lead));
    if (levels === null) lv.appendChild(el("p", "note", T.lv.notYet));
    else {
      var pf = new Intl.NumberFormat(A.lang, { style: "percent", maximumFractionDigits: 0 });
      lv.appendChild(el("span", "chip" + (levels.mode === "enforce" ? " sec-warn" : ""), T.lv.modes[levels.mode]));
      if (!levels.days.length) lv.appendChild(el("p", "note", T.lv.none));
      else {
        var lul = el("ul", "rc-list");
        levels.days.forEach(function (d) {
          var li = el("li"), top = el("div", "rc-item-top");
          top.appendChild(el("b", null, ymdText(d.day)));
          top.appendChild(el("span", "chip" + (d.approx ? " sec-watch" : ""), pf.format(d.reads ? d.approx / d.reads : 0) + " " + T.lv.approx));
          li.appendChild(top);
          var meta = [T.lv.reads + T.colon + nf.format(d.reads)].concat(LV_REASONS.filter(function (r) { return d.reasons[r]; })
            .map(function (r) { return T.lv.reasons[r] + " " + nf.format(d.reasons[r]); }));
          li.appendChild(el("div", "muted small", meta.join(" · ")));
          lul.appendChild(li);
        });
        lv.appendChild(lul);
        var all = LV_DEVICES.reduce(function (s, k) { return s + (levels.devices[k] || 0); }, 0);
        lv.appendChild(el("p", "muted small", T.lv.mix + T.colon + LV_DEVICES.filter(function (k) { return levels.devices[k]; })
          .map(function (k) { return T.lv.devices[k] + " " + pf.format(levels.devices[k] / all); }).join(" · ")));
      }
      lv.appendChild(el("h4", null, T.lv.edge));
      if (!levels.events.length) lv.appendChild(el("p", "note", T.lv.noEvents));
      else {
        var eul = el("ul", "rc-list"), days = {};
        levels.events.forEach(function (e) { (days[e.day] = days[e.day] || {})[e.kind] = e.n; });
        Object.keys(days).sort().reverse().forEach(function (k) {
          var parts = [];
          if (days[k].tripwire_hit) parts.push(T.lv.tripHits + T.colon + nf.format(days[k].tripwire_hit));
          if (days[k].tile_budget_over) parts.push(T.lv.tileOver + T.colon + nf.format(days[k].tile_budget_over));
          var li = el("li");
          li.appendChild(el("b", null, ymdText(k)));
          li.appendChild(el("div", "muted small", parts.join(" · ")));
          eul.appendChild(li);
        });
        lv.appendChild(eul);
      }
      lv.appendChild(el("h4", null, T.lv.trips));
      if (!levels.trips.length) lv.appendChild(el("p", "note", T.lv.noTrips));
      else {
        var tul = el("ul", "rc-list");
        levels.trips.forEach(function (f) {
          var li = el("li");
          li.appendChild(el("b", null, whoText(f.reader, f.who)));
          li.appendChild(el("div", "muted small", ymdText(f.day) + " · " + T.cp.reasons.tripwire));
          tul.appendChild(li);
        });
        lv.appendChild(tul);
      }
    }

    // Section 105: forbidden countries (a fresh code each change), an identity reveal, the owner's break-glass.
    var ge = section(T.geo);
    ge.appendChild(el("p", "muted small", T.geoLead));
    var gf = el("div", "sec-form");
    var gl = field(gf, T.geo, { type: "text", autocomplete: "off", spellcheck: "false", maxlength: "200", value: st.geo.length ? st.geo.join(", ") : "" });
    gl.setAttribute("placeholder", T.geoNone);
    btn(gf, T.geoSave, "ghost small-btn").addEventListener("click", function () {
      var list = String(gl.value).toUpperCase().split(/[\s,;]+/).filter(Boolean);
      if (list.some(function (c) { return !/^[A-Z]{2}$/.test(c); }) || list.length > 60) { say(T.badInput, "err"); return; }
      act("sec_admin_set_geo", { p_countries: list });
    });
    ge.appendChild(gf);
    var rv = section(T.reveal);
    rv.appendChild(el("p", "muted small", T.revealLead));
    var rvf = el("div", "sec-form");
    var rk = pick(rvf, T.reveal, REVEAL, T.revealKinds, "partner_email");
    var rr = field(rvf, T.revealRef, { type: "text", autocomplete: "off", spellcheck: "false", maxlength: "36" });
    var rw = field(rvf, T.revealReason, { type: "text", autocomplete: "off", maxlength: "300" });
    var shown = el("p", "small sec-revealed");
    btn(rvf, T.revealGo, "ghost small-btn").addEventListener("click", function reveal() {
      var kind = rk.value, ref = String(rr.value).trim(), why = String(rw.value).trim();
      if (REVEAL.indexOf(kind) < 0 || !ref || why.length < 10) { say(T.badInput, "err"); return; }
      A.rpc("sec_admin_reveal_identity", { p_kind: kind, p_ref: ref, p_reason: why }).then(function (o) {
        var ok = !!o && o.result === "ok";
        shown.textContent = ok ? String(o.value) : "";
        say(ok ? T.done : o && o.result === "not_found" ? T.revealNone : o && o.result === "bad_request" ? T.badInput : T.refused, ok ? "ok" : "err");
      }).catch(function (e) {
        if (e.code === "WNTOTP") { fresh(reveal); return; }
        if (!fatal(e)) say(denied(e) ? T.forbidden : e.code === "offline" ? A.T.offline : T.refused, "err");
      });
    });
    rv.appendChild(rvf);
    rv.appendChild(shown);
    // A.owner() is a promise (racines_admin_overview's is_owner): the owner's button once it says so, never for a co-admin.
    if (A.owner) A.owner().then(function (yes) {
      if (!yes || !rv.isConnected) return;
      btn(rv, T.breakGlass, "ghost small-btn rc-danger").addEventListener("click", function () {
        act("sec_break_glass", {}, function (o) { return T.breakDone(nf.format(o.lifted || 0)); });
      });
    });

    // Highest scores, the logs' integrity.
    var rs = section(T.risk);
    if (!st.risk.length) rs.appendChild(el("p", "note", T.noRisk));
    else {
      var rul = el("ul", "rc-list");
      st.risk.forEach(function (r) {
        var li = el("li"), top = el("div", "rc-item-top");
        top.appendChild(el("b", null, T.entities[r.type] + " " + r.id.slice(0, 12)));
        top.appendChild(el("span", "chip sec-" + (r.score >= 80 ? "bad" : r.score >= 60 ? "warn" : "watch"), nf.format(r.score)));
        li.appendChild(top);
        if (r.why) li.appendChild(el("div", "muted small", r.why));
        rul.appendChild(li);
      });
      rs.appendChild(rul);
    }
    var cr = el("div", "rc-acts");
    btn(cr, T.chain).addEventListener("click", async function () {
      try {
        var o = await A.rpc("sec_admin_chain_check", {});
        var ok = o && o.sec_actions && o.sec_actions.ok === true && o.admin_log && o.admin_log.ok === true;
        say(ok ? T.chainOk : T.chainBad, ok ? "ok" : "err");
      } catch (e) { if (!fatal(e)) say(denied(e) ? T.forbidden : e.code === "offline" ? A.T.offline : T.refused, "err"); }
    });
    rs.appendChild(cr);

    msg = el("p", "msg");
    msg.setAttribute("role", "status");
    box.appendChild(msg);
  }

  // Admins (the server asks « switches » and the second factor again); once the console has drawn its first figures.
  function start() {
    if (inited || !A.admin || !A.admin() || (A.later && A.later(box))) return; // its category opened (cats.js)
    inited = true;
    load();
  }
  document.addEventListener("wnc:render", start);
  document.addEventListener("wnc:open", start);
  if (root.WNC_PAGE && root.WNC_PAGE.data && root.WNC_PAGE.data()) start();
})(this);
