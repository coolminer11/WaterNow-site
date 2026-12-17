// node --test site/assets/legal-signals.test.js  (the site's machine-readable legal signals, no browser needed)
// Search engines are welcome; AI training crawlers and bulk scrapers are not; text and data mining is reserved (TDMRep:
// .well-known/tdmrep.json and each public page's tdm-reservation tag, terms of use section 9); « © 2026 WaterNow » and
// the terms sit at the foot of the home page and the city pages.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SITE = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(SITE, file), "utf8");
const cityPages = () => ["montreal", "quebec"].flatMap((c) => ["", "en/", "es/", "de/", "pt/", "ja/", "ro/"].map((l) => `villes/${c}/${l}index.html`));

/** robots.txt as groups: the user-agents that share rules, and their Disallow paths. */
function robotsGroups(text) {
  const groups = [];
  for (const line of text.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean)) {
    const key = line.slice(0, line.indexOf(":")).trim().toLowerCase(), value = line.slice(line.indexOf(":") + 1).trim();
    if (key === "user-agent") {
      if (!groups.length || groups[groups.length - 1].rules.length) groups.push({ agents: [], rules: [] });
      groups[groups.length - 1].agents.push(value);
    } else if (key === "disallow" && groups.length) groups[groups.length - 1].rules.push(value);
  }
  return groups;
}

test("robots.txt keeps search engines welcome and turns AI crawlers and scrapers away", () => {
  const groups = robotsGroups(read("robots.txt"));
  const all = groups.filter((g) => g.agents.includes("*"));
  assert.equal(all.length, 1);
  assert.deepEqual(all[0].rules, ["/console/", "/WaterNow-site/console/"], "everyone else: only the console is out");
  const ai = groups.find((g) => g.agents.includes("GPTBot"));
  assert.deepEqual(ai.rules, ["/"]);
  for (const bot of ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "Meta-ExternalAgent", "PerplexityBot", "Scrapy"]) {
    assert.ok(ai.agents.includes(bot), bot);
  }
  // A product token is one word (RFC 9309): a name with a space or a slash would never match.
  for (const g of groups) for (const a of g.agents) assert.match(a, /^(\*|[A-Za-z0-9_-]+)$/, a);
  // Search engines are named nowhere: they follow "*".
  const named = groups.flatMap((g) => g.agents.map((a) => a.toLowerCase()));
  for (const engine of ["googlebot", "bingbot", "duckduckbot", "applebot", "yandexbot", "baiduspider"]) assert.ok(!named.includes(engine), engine);
});

test("TDMRep: the well-known file and every public page reserve text and data mining", () => {
  assert.deepEqual(JSON.parse(read(".well-known/tdmrep.json")), [{ location: "/*", "tdm-reservation": 1 }]);
  for (const page of ["index.html", "terms/index.html", "privacy/index.html", ...cityPages()]) {
    const html = read(page);
    assert.match(html, /<meta name="tdm-reservation" content="1">/, page);
    assert.match(html, /<meta name="robots" content="noai, noimageai">/, page);
    assert.doesNotMatch(html, /noindex/, page + ": still for search engines");
  }
});

test("the home page and the city pages carry « © 2026 WaterNow » and a way to the terms", () => {
  const home = read("index.html");
  assert.match(home, /<footer class="site-foot muted waiting" id="foot"><span>© 2026 WaterNow<\/span> · <a id="footTerms" href="terms\/">Terms of use<\/a><\/footer>/);
  const js = read("assets/home.js");
  assert.equal((js.match(/^ {8}footTerms: "[^"]+",$/gm) || []).length, 7, "the footer link in every language");
  assert.match(js, /\$\("foot"\)\.classList\.remove\("waiting"\)/, "the footer waits with the cards above it, then shows");
  for (const page of cityPages()) {
    const html = read(page);
    assert.match(html, /<p class="muted small">© 2026 WaterNow · /, page);
    assert.match(html, /href="\.\.\/\.\.\/(\.\.\/)?terms\/#[a-z]{2}"/, page);
  }
});

test("the legal pages keep OpenStreetMap's attribution and licence", () => {
  for (const page of ["terms/index.html", "privacy/index.html"]) assert.match(read(page), /OpenStreetMap/, page);
  assert.match(read("terms/index.html"), /ODbL/);
  assert.match(read("terms/index.html"), /WPdx, CC BY-SA/);
});
