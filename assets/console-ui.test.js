// node --test site/assets/console-ui.test.js  (the private console in the app's look: its tokens are the app's, every text
// pair reads at AA in light and dark, the app's Inter is self-hosted, no small capitals, nothing loops but a skeleton)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "..", "console");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/\r\n/g, "\n");
const css = read("console/console.css");
const tokens = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = tokens(/\n:root \{([^}]*)\}/.exec(css)[1]);
const dark = { ...light, ...tokens(/@media \(prefers-color-scheme: dark\) \{\n {2}:root \{([^}]*)\}/.exec(css)[1]) };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (hex) => rgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// color-mix(in srgb, c p%, transparent) laid on `under`.
const tint = (c, p, under) => "#" + rgb(c).map((v, i) => Math.round(v * p + rgb(under)[i] * (1 - p)).toString(16).padStart(2, "0")).join("");

test("the tokens are the app's (shared-ui theme/Color.kt and Theme.kt), light and dark", () => {
  const kt = fs.readFileSync(path.join(__dirname, "..", "..", "shared-ui/src/commonMain/kotlin/com/example/ui/theme/Color.kt"), "utf8");
  const k = (name) => "#" + new RegExp("val " + name + " = Color\\(0xFF([0-9A-F]{6})\\)").exec(kt)[1].toLowerCase();
  const zinc = (n) => "#" + new RegExp("z" + n + " = Color\\(0xFF([0-9A-F]{6})\\)").exec(kt)[1].toLowerCase();
  assert.deepEqual([light.bg, light.fg, light.muted, light.line, light.soft, light.outline, light.accent],
    ["#ffffff", zinc(950), k("MutedTextLight"), zinc(200), zinc(100), k("OutlineLight"), k("BluePrimaryLight")]);
  assert.deepEqual([dark.bg, dark.fg, dark.muted, dark.line, dark.soft, dark.outline, dark.accent],
    [zinc(950), zinc(50), zinc(400), zinc(800), zinc(800), zinc(500), k("BluePrimaryDark")]);
  assert.deepEqual([light["ok-text"], light["warn-text"], light["bad-fill"], dark["bad-text"]],
    [k("SuccessTextLight"), k("WarningTextLight"), k("DestructiveLight"), k("DestructiveTextDark")]);
  assert.match(css, /--r-sm: 8px; --radius: 12px; --r-lg: 16px; --r-xl: 20px;/, "WnShapes");
  assert.match(css, /--fast: 150ms; --medium: 250ms; --slow: 400ms;/, "WnMotion's durations");
  assert.match(css, /--ease: cubic-bezier\(\.2, 0, 0, 1\); --ease-in: cubic-bezier\(\.05, \.7, \.1, 1\); --ease-out: cubic-bezier\(\.3, 0, \.8, \.15\);/, "WnMotion's curves");
});

test("every text pair reads at AA (4.5:1) in light and dark, badges on their own tint, a field's edge at 3:1", () => {
  for (const [name, t] of [["light", light], ["dark", dark]]) {
    const pairs = [["fg", t.bg], ["fg", t.soft], ["muted", t.bg], ["muted", t.soft], ["accent", t.bg], ["accent", t.soft], ["on-accent", t.accent],
      ["ok", t.bg], ["ok", t.soft], ["warn", t.bg], ["warn", t.soft], ["bad", t.bg], ["bad", t.soft], ["on-accent-soft", t["accent-soft"]],
      ["on-inverse", t.inverse], ["ok-text", tint(t.ok, 0.14, t.card)], ["warn-text", tint(t.warn, 0.14, t.card)],
      ["bad-text", tint(t["bad-fill"], 0.14, t.card)], ["accent", tint(t.accent, name === "light" ? 0.1 : 0.18, t.card)]];
    for (const [fg, bg] of pairs) assert.ok(ratio(t[fg], bg) >= 4.5, `${name}: --${fg} on ${bg} is ${ratio(t[fg], bg).toFixed(2)}:1`);
    assert.ok(ratio("#ffffff", t["bad-fill"]) >= 4.5, name + ": white on the destructive fill");
    assert.ok(ratio(t.outline, t.bg) >= 3, name + ": a field's edge (WCAG 1.4.11)");
    // A busy primary button: muted on soft (aria-disabled, never faded).
    assert.ok(ratio(t.muted, t.soft) >= 4.5);
  }
  assert.match(css, /--tint: 10%;[\s\S]*--tint: 18%;/, "the Admin pill's tint, light then dark (AdminBadge.kt)");
});

test("Inter, self-hosted: the app's four weights, woff2 from the console's own folder, its licence beside them, font-src 'self' only", () => {
  const faces = [...css.matchAll(/@font-face \{[^}]*font-weight: (\d+);[^}]*src: url\(([^)]+)\) format\("woff2"\); \}/g)];
  assert.deepEqual(faces.map((m) => m[1]), ["400", "500", "600", "700"]);
  for (const [, , url] of faces) {
    assert.match(url, /^fonts\/inter-[a-z]+\.woff2$/);
    const buf = fs.readFileSync(path.join(dir, url));
    assert.equal(buf.toString("latin1", 0, 4), "wOF2", url);
    assert.equal(buf.readUInt32BE(8), buf.length, url + ": its header's length");
  }
  assert.match(fs.readFileSync(path.join(dir, "fonts", "OFL.txt"), "utf8"), /SIL Open Font License, Version 1\.1/);
  const html = read("console/index.html"), csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.match(csp, /font-src 'self';/);
  assert.doesNotMatch(csp + css, /fonts\.googleapis|fonts\.gstatic|use\.typekit|cdn\./);
  assert.match(css, /--font: "Inter", system-ui/);
  assert.match(read("console/intro.css"), /font: 14px\/20px "Inter", system-ui/, "the opening hands over in the same type");
});

test("the app's icons (Material Icons Rounded) as data: SVGs, one path in a 24 px box; nothing from elsewhere", () => {
  const icons = [...css.matchAll(/--([mi]-[\w-]+): url\("data:image\/svg\+xml,([^"]+)"\);/g)];
  assert.ok(icons.length >= 14, icons.length);
  for (const [, name, svg] of icons) {
    const s = decodeURIComponent(svg);
    assert.match(s, /^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' viewBox='0 0 24 24'><path (fill='#[0-9a-f]{6}' )?d='[MLHVCSQTAZmlhvcsqtaz0-9 .-]+'\/><\/svg>$/, name);
  }
  for (const f of ["console/console.css", "console/report.css", "assets/console-sim.css", "console/intro.css", "console/fontaine.css", "console/builders.css", "console/racines.css", "console/securite.css"]) {
    assert.doesNotMatch(read(f), /url\((["']?)https?:/, f + ": nothing fetched from another origin");
  }
});

test("the design rules: no small capitals or tracked labels, nothing loops but a skeleton's sweep, motion stops under reduced motion", () => {
  for (const f of ["console/console.css", "console/report.css", "assets/console-sim.css", "console/fontaine.css", "console/builders.css", "console/racines.css", "console/securite.css"]) {
    const s = read(f);
    // (a field where a country code is typed may show it in capitals: that is input, not a label)
    assert.doesNotMatch(s, /^(?!input)[^{}\n]*\{[^}]*text-transform: uppercase/m, f + ": no small uppercase label");
    for (const m of s.matchAll(/letter-spacing: (-?\.?\d*\.?\d+)em/g)) assert.ok(Math.abs(Number(m[1])) <= 0.06, f + ": letter-spacing " + m[1]);
    assert.deepEqual([...s.matchAll(/([^{}\n]+)\{[^}]*\binfinite\b/g)].map((m) => m[1].trim()), f === "console/console.css" ? [".skel::after"] : [], f);
    assert.doesNotMatch(s, /backdrop-filter|text-shadow/, f);
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n {2}\*, \*::before, \*::after \{ animation-duration: 0s !important;[^}]*transition-duration: 0s !important; \}/);
  // A panel's kind goes under its name, never above it as a kicker.
  assert.match(css, /#panelBody > \.ptitle \{ order: -1; \}/);
  assert.match(read("console/report.css"), /\.rpt-head h1 \{ order: -1; \}/);
  assert.match(read("assets/console-sim.css"), /\.simpanel \.card-head h2 \{ order: -1;/);
});
