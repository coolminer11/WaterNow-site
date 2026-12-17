// node --test site/assets/stats.test.js  (stats/: WaterNow Statistics is private; the page asks no server for anything)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { STRINGS } = require("./stats.js");
const { LANGS } = require("./spot-params.js");

const site = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(site, f), "utf8");

test("the page asks no server for anything: no connect-src, no fetch, no Supabase, no map", () => {
  const html = read("stats/index.html"), js = read("assets/stats.js");
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.match(csp, /^default-src 'none'; script-src 'self';/);
  assert.doesNotMatch(csp, /connect-src|unsafe-|https?:/, "nowhere to connect to");
  assert.doesNotMatch(js, /fetch|XMLHttpRequest|WebSocket|sendBeacon|supabase|rpc|apikey|sb_publishable/i);
  assert.doesNotMatch(html, /maplibre|qrcodegen|motion\.js|stats\.css|supabase/i);
  assert.deepEqual([...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]), ["../assets/hold.js", "../assets/spot-params.js", "../assets/stats.js"]);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.ok(!fs.existsSync(path.join(site, "assets", "stats.css")), "the old page's styles are gone");
});

test("it says the statistics are private, in the 7 languages, with a way home", () => {
  const html = read("stats/index.html"), js = read("assets/stats.js");
  for (const l of LANGS) {
    assert.deepEqual(Object.keys(STRINGS[l]), ["title", "text", "home"], l);
    for (const v of Object.values(STRINGS[l])) assert.ok(typeof v === "string" && v.length > 8, l);
  }
  for (const id of Object.keys(STRINGS.en)) assert.match(html, new RegExp('id="' + id + '"'), id + " is on the page");
  assert.equal(STRINGS.en.title, /<h1 id="title">([^<]+)</.exec(html)[1], "the no-script text is the English one");
  assert.match(html, /<a class="btn primary wide" id="home" href="\.\.\/">/);
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(Object.values(STRINGS.fr).join(" "), /\bvous\b/);
  assert.match(STRINGS.ro.text, /ș/);
  assert.match(STRINGS.ro.text, /ț/);
  assert.doesNotMatch(JSON.stringify(STRINGS.ro), /[şţŞŢ]/, "the comma below, never the cedilla");
  assert.doesNotMatch(Object.values(STRINGS.ja).join(""), /あなた/);
  assert.doesNotMatch(Object.values(STRINGS.pt).join(" "), /\bnum|numa\b/);
});

test("no public page links to it any more, and none calls the old impact RPC", () => {
  for (const f of ["index.html", "assets/home.js", "sitemap.xml", "404.html"]) assert.doesNotMatch(read(f), /stats\//, f);
  assert.doesNotMatch(read("assets/site.css"), /\.stats-link/, "the home link's styles are gone");
  for (const f of fs.readdirSync(path.join(site, "assets")).filter((f) => /\.js$/.test(f) && !/\.test\.js$/.test(f))) {
    assert.doesNotMatch(read("assets/" + f), /get_public_impact/, f);
  }
});

test("the vendored QR encoder (the console's) keeps its MIT notice", () => {
  const src = fs.readFileSync(path.join(__dirname, "vendor", "qrcodegen", "qrcodegen.js"), "utf8");
  assert.match(src, /Copyright \(c\) Project Nayuki\. \(MIT License\)/);
  assert.match(src, /Permission is hereby granted, free of charge/);
});
