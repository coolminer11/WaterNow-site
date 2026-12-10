/*
 * stats/: WaterNow Statistics is private (the team, partner places and member cities, each in the console; the owner,
 * 2026-12-04: no statistics without signing in). The page that showed the community's live impact here asks no server
 * for anything now: it says so in the reader's language, with a way home. Shared with the node test (module.exports).
 */
(function (root) {
  "use strict";

  // One table per app language (WN.LANGS); keys are element ids.
  var STRINGS = {
    en: { title: "WaterNow's statistics are private", text: "They are for the WaterNow team, our partner places and member cities, each in its own private space. Nothing here is public.", home: "Go to WaterNow's home page" },
    fr: { title: "Les statistiques de WaterNow sont privées", text: "Elles sont réservées à l'équipe WaterNow, aux lieux partenaires et aux villes membres, chacun dans son propre espace privé. Rien n'est public ici.", home: "Aller à l'accueil de WaterNow" },
    es: { title: "Las estadísticas de WaterNow son privadas", text: "Son para el equipo de WaterNow, los lugares asociados y las ciudades miembro, cada uno en su propio espacio privado. Aquí no hay nada público.", home: "Ir al inicio de WaterNow" },
    de: { title: "Die Statistiken von WaterNow sind privat", text: "Sie sind für das WaterNow-Team, Partnerorte und Mitgliedsstädte bestimmt, jeweils in einem eigenen privaten Bereich. Hier ist nichts öffentlich.", home: "Zur Startseite von WaterNow" },
    pt: { title: "As estatísticas do WaterNow são privadas", text: "Elas são para a equipe do WaterNow, os locais parceiros e as cidades membros, cada um em seu próprio espaço privado. Nada aqui é público.", home: "Ir para o início do WaterNow" },
    ja: { title: "WaterNowの統計は非公開です", text: "統計はWaterNowのチーム、パートナーの施設、加盟自治体だけが、それぞれ専用の非公開スペースで利用します。ここで公開しているものはありません。", home: "WaterNowのホームへ" },
    ro: { title: "Statisticile WaterNow sunt private", text: "Sunt pentru echipa WaterNow, locurile partenere și orașele membre, fiecare în propriul spațiu privat. Nimic de aici nu este public.", home: "Mergi la pagina principală WaterNow" }
  };

  if (typeof module === "object" && module.exports) {
    module.exports = { STRINGS: STRINGS };
    return;
  }

  var WN = root.WN, lang = WN.lang(WN.browserLangs(navigator)), T = STRINGS[lang];
  document.documentElement.lang = lang;
  document.title = T.title;
  document.documentElement.classList.add("wn-ready"); // main.hold shows now, in this language (site.css)
  Object.keys(T).forEach(function (id) { document.getElementById(id).textContent = T[id]; });
})(this);
