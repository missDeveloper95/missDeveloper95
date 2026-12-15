#!/usr/bin/env node
// Builds README.md and the small SVG pieces (link buttons, stack, project cards,
// avatar) from profile.json. Zero dependencies.
//   node scripts/readme.mjs [--out assets] [--html preview/artifact/readme.html]

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const OUT = opt("--out", "assets");
const HTML = opt("--html", null);
const LOGIN = process.env.GH_LOGIN || "missDeveloper95";
const P = JSON.parse(readFileSync("profile.json", "utf8"));

const F = "Inter, -apple-system, 'Segoe UI', Ubuntu, Arial, sans-serif";
const C = { bg0: "#0a0e17", bg1: "#0f1729", bg2: "#0c1d2b", line: "#1f3a5f", text: "#e6edf3", muted: "#8a96a8", acc: "#38bdf8", acc2: "#0ea5e9" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const tw = (s, px) => Math.ceil(String(s).length * px * 0.56); // rough text width

mkdirSync(OUT, { recursive: true });

// ---- link buttons ----
const ICON = {
  web: `<path d="M-5 4 L0 -5 L5 4 Z" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`,
  linkedin: `<rect x="-6" y="-6" width="12" height="12" rx="2.5" fill="none" stroke="#fff" stroke-width="1.5"/><text y="3.5" text-anchor="middle" style="font:700 8px ${F};fill:#fff">in</text>`,
  email: `<rect x="-6" y="-4.5" width="12" height="9" rx="1.5" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M-6 -3.5 L0 1 L6 -3.5" fill="none" stroke="#fff" stroke-width="1.5"/>`,
  github: `<circle r="6" fill="none" stroke="#fff" stroke-width="1.5"/><circle r="2" fill="#fff"/>`,
  link: `<path d="M-4 2 L2 -4 M-1 -4 H2 V-1" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
};
const ICON_BG = { web: "#1e293b", linkedin: "#0a66c2", email: "#dc2626", github: "#334155", link: "#0369a1" };
const links = (P.links || []).map((l, i) => {
  const w = 70 + tw(l.label, 15);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="46" viewBox="0 0 ${w} 46">
<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient></defs>
<rect x="1" y="1" width="${w - 2}" height="44" rx="22" fill="url(#g)" stroke="${C.line}" stroke-width="1.5"/>
<g transform="translate(24 23)"><circle r="15" fill="${ICON_BG[l.type] || ICON_BG.link}"/>${ICON[l.type] || ICON.link}</g>
<text x="50" y="28.5" style="font:500 15px ${F};fill:${C.text}">${esc(l.label)}</text></svg>`;
  writeFileSync(join(OUT, `link-${i}.svg`), svg);
  return { ...l, file: `link-${i}.svg` };
});

// ---- tech stack: featured main stack + "also work with" chips ----
if ((P.main_stack || []).length || (P.stack || []).length) {
  const W = 948, pad = 28, inner = W - 2 * pad;
  const main = P.main_stack || [];
  let y = pad;
  let body = "";
  if (main.length) {
    body += `<text x="${pad}" y="${y + 12}" class="lab">Main stack</text>`;
    y += 28;
    const gap = 14, cw = Math.floor((inner - gap * (main.length - 1)) / main.length), ch = 124;
    body += main.map((m, i) => {
      const x = pad + i * (cw + gap);
      return `<g transform="translate(${x} ${y})" class="card" style="animation-delay:${0.12 * i}s">
  <rect width="${cw}" height="${ch}" rx="14" fill="#ffffff" fill-opacity="0.035" stroke="${C.line}"/>
  <rect x="0.5" y="0.5" width="${cw - 1}" height="3" rx="1.5" fill="${esc(m.color)}" opacity="0.9"/>
  <rect x="18" y="20" width="42" height="42" rx="11" fill="${esc(m.color)}"/>
  <text x="39" y="47" text-anchor="middle" style="font:800 15px ${F};fill:${esc(m.ink || "#fff")}">${esc(m.badge)}</text>
  <text x="18" y="90" style="font:700 16px ${F};fill:${C.text}">${esc(m.name)}</text>
  <text x="18" y="110" style="font:500 12px ${F};fill:${C.muted}">${esc(m.sub)}</text>
</g>`;
    }).join("");
    y += ch + 26;
  }
  if ((P.stack || []).length) {
    body += `<text x="${pad}" y="${y + 12}" class="lab">Also work with</text>`;
    y += 26;
    const h = 34, gap = 10;
    let x = 0, row = 0;
    const chips = P.stack.map((s) => {
      const w = Math.ceil(String(s).length * 14 * 0.63) + 36;
      if (x + w > inner) { x = 0; row++; }
      const g = `<g transform="translate(${pad + x} ${y + row * (h + gap)})"><rect width="${w}" height="${h}" rx="8" fill="#ffffff" fill-opacity="0.03" stroke="${C.line}"/><circle cx="14" cy="${h / 2}" r="3.5" fill="${C.acc}"/><text x="24" y="22" style="font:500 14px ${F};fill:${C.text}">${esc(s)}</text></g>`;
      x += w + gap;
      return g;
    });
    body += chips.join("");
    y += (row + 1) * (h + gap) - gap;
  }
  const H = y + pad;
  writeFileSync(join(OUT, "stack.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tech stack">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.bg0}"/><stop offset="0.6" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient></defs>
<style>.lab{font:600 12px ${F};fill:${C.muted};letter-spacing:.4px}.card{animation:up .8s cubic-bezier(.2,.8,.2,1) both}@keyframes up{from{opacity:0;transform:translateY(10px)}}@media (prefers-reduced-motion: reduce){.card{animation:none}}</style>
<rect width="${W}" height="${H}" rx="18" fill="url(#g)"/><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="17.5" fill="none" stroke="#1f2a3c"/>
${body}</svg>`);
}

// ---- project cards ----
function wrap(s, max) {
  const out = [""];
  for (const w of String(s).split(/\s+/)) {
    if ((out[out.length - 1] + " " + w).trim().length > max) out.push(w);
    else out[out.length - 1] = (out[out.length - 1] + " " + w).trim();
  }
  return out.slice(0, 3);
}
const projects = (P.projects || []).map((p, i) => {
  const W = 440, H = 150;
  const lines = wrap(p.description, 52).map((l, k) => `<text x="24" y="${78 + k * 20}" style="font:400 14px ${F};fill:${C.muted}">${esc(l)}</text>`).join("");
  let x = 24;
  const tech = (p.tech || []).map((t) => { const g = `<g transform="translate(${x} 118)"><circle cx="5" cy="-4" r="4" fill="${C.acc}"/><text x="14" y="0" style="font:500 12px ${F};fill:${C.text}">${esc(t)}</text></g>`; x += tw(t, 12) + 32; return g; }).join("");
  writeFileSync(join(OUT, `project-${i}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(p.name)}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.bg0}"/><stop offset="0.6" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient></defs>
<rect width="${W}" height="${H}" rx="16" fill="url(#g)"/><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="15.5" fill="none" stroke="#1f2a3c"/>
<path d="M24 34 h8 l3 3 h11 v11 h-22 z" fill="none" stroke="${C.acc}" stroke-width="1.6" stroke-linejoin="round"/>
<text x="56" y="47" style="font:600 18px ${F};fill:${C.text}">${esc(p.name)}</text>
${lines}${tech}</svg>`);
  return { ...p, file: `project-${i}.svg` };
});

// ---- avatar (monogram) ----
{
  const initials = (P.name && !/^Your /.test(P.name) ? P.name : LOGIN).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  writeFileSync(join(OUT, "avatar.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="460" viewBox="0 0 460 460">
<defs><radialGradient id="g" cx="0.3" cy="0.25" r="0.9"><stop offset="0" stop-color="#38bdf8"/><stop offset="0.55" stop-color="#0c4a6e"/><stop offset="1" stop-color="${C.bg0}"/></radialGradient></defs>
<rect width="460" height="460" fill="url(#g)"/>
<circle cx="230" cy="230" r="170" fill="none" stroke="#7dd3fc" stroke-opacity="0.25" stroke-width="2"/>
<text x="230" y="${initials.length > 1 ? 272 : 278}" text-anchor="middle" style="font:700 ${initials.length > 1 ? 132 : 150}px ${F};fill:#f0f9ff;letter-spacing:-4px">${esc(initials)}</text></svg>`);
}

// ---- README ----
const img = (f, alt, w = "100%") => `<img src="./${OUT}/${f}" alt="${esc(alt)}" width="${w}"/>`;
const contrib = (P.contributions || []).length
  ? `## Merged in

Fixes I got merged in projects I don't own.

<table>
<tr><th>Project</th><th>What I fixed</th></tr>
${P.contributions.map((c) => `<tr><td><a href="${esc(c.url)}">${esc(c.project)}</a>${c.stars ? ` ★ ${esc(c.stars)}` : ""}</td><td>${c.items.map((it) => `<a href="${esc(it.url)}">${esc(it.pr)}</a> ${esc(it.text)}`).join(" · ")}</td></tr>`).join("\n")}
</table>
`
  : "";
const sec = (cond, text) => (cond ? text + "\n" : "");
const intro = P.headline || P.summary || (P.highlights || []).length;
const md = `<p align="center">
  ${img("header.svg", P.name || LOGIN)}
</p>

${sec(links.length, `<p align="center">
  ${links.map((l) => `<a href="${esc(l.url)}">${img(l.file, l.label, "auto")}</a>`).join("\n  ")}
</p>
`)}${sec(intro, `## Hi, I'm ${esc(P.first_name || P.name || LOGIN)}
${P.headline ? `\n**${esc(P.headline)}**\n` : ""}${P.summary ? `\n${esc(P.summary)}\n` : ""}${(P.highlights || []).length ? `\n${P.highlights.map((h) => `- ${esc(h).replace(/\*\*(.+?)\*\*/g, "**$1**")}`).join("\n")}\n` : ""}`)}${sec((P.stack || []).length || (P.main_stack || []).length, `## Tech stack

<p align="center">${img("stack.svg", "Tech stack: " + [...(P.main_stack || []).map((m) => m.name), ...(P.stack || [])].join(", "))}</p>
`)}${sec(projects.length, `## Featured projects

<p align="center">
  ${projects.map((p) => `<a href="${esc(p.url)}"><img src="./${OUT}/${p.file}" alt="${esc(p.name)}: ${esc(p.description)}" width="49%"/></a>`).join("\n  ")}
</p>
`)}${contrib}${(P.now || []).length ? `## Right now\n\n${P.now.map((n) => `- ${esc(n)}`).join("\n")}\n\n` : ""}## Activity

<p align="center">${img("city.svg", "Contribution activity in 3D with summary statistics")}</p>
<p align="center">${img("fish.svg", "A fish eating days with no contributions")}</p>

<p align="center"><sub>Updated daily via GitHub Actions</sub></p>
`;
writeFileSync("README.md", md);

// ---- profile settings cheat-sheet ----
writeFileSync("PROFILE-SETTINGS.md", `# Paste into GitHub → Settings → Public profile

| Field | Value |
|---|---|
| Profile picture | upload \`${OUT}/avatar.png\` (or your own photo) |
| Name | ${P.name} |
| Bio | ${P.bio} |
| Location | ${P.location} |
| URL | ${(P.links || []).find((l) => l.type === "web")?.url || ""} |
| Social: LinkedIn | ${(P.links || []).find((l) => l.type === "linkedin")?.url || ""} |
`);

const placeholders = JSON.stringify(P).match(/Your |example\.com|project-one|One sentence on/g);
console.log(`README.md built${placeholders ? "  ⚠ profile.json still has placeholder text — fill it in before pushing" : ""}`);
if (HTML) writeFileSync(HTML, md);
