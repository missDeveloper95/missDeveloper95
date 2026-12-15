#!/usr/bin/env node
// Builds preview/artifact/: a profile-overview style page around README.md.
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync } from "node:fs";

const P = JSON.parse(readFileSync("profile.json", "utf8"));
const LOGIN = "missDeveloper95";
const md = readFileSync("README.md", "utf8").replace(/\r\n/g, "\n");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// tiny markdown -> html for the subset README.md uses
const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
const html = md.split(/\n{2,}/).map((b) => {
  b = b.trim();
  if (!b) return "";
  if (b.startsWith("## ")) return `<h2>${inline(b.slice(3))}</h2>`;
  if (b.startsWith("- ")) return `<ul>${b.split("\n").map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
  if (b.startsWith("<")) return b;
  return `<p>${inline(b)}</p>`;
}).join("\n").replace(/src="\.\/assets\//g, 'src="assets/');

const out = "preview/artifact";
mkdirSync(out + "/assets", { recursive: true });
mkdirSync(out + "/demo", { recursive: true });
cpSync("assets", out + "/assets", { recursive: true });
for (const f of readdirSync("preview/demo")) cpSync("preview/demo/" + f, out + "/demo/" + f);

const icon = { web: "△", linkedin: "in", email: "✉", github: "◎", link: "↗" };
const side = (P.links || []).map((l) => `<li><span class="i">${icon[l.type] || "↗"}</span>${esc(l.label)}</li>`).join("");
const placeholder = /Your |example\.com|One sentence on/.test(JSON.stringify(P));

writeFileSync(out + "/index.html", `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Profile preview</title>
<meta name="claude:search" content="A preview of a developer profile overview: a sidebar with avatar, name, bio, location and links, beside a README with link buttons, an intro, a tech stack, featured project cards and animated dark activity panels including a 3D contribution city and a tracker that clears empty days. A toggle switches the activity panels between real data and a demo year. It resembles a code-hosting profile page.">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:dark;--bg:#0d1117;--card:#0d1117;--line:#30363d;--ink:#e6edf3;--mute:#8b949e;--acc:#0ea5e9}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,-apple-system,"Segoe UI",sans-serif;overflow-x:clip}
.top{border-bottom:1px solid var(--line);background:#010409}
.bar{max-width:1280px;margin:0 auto;padding:12px 20px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.bar small{color:var(--mute);font-size:13px}
.seg{display:flex;border:1px solid var(--line);border-radius:10px;padding:3px}
.seg button{font:500 14px Inter,sans-serif;color:var(--mute);background:none;border:0;border-radius:7px;padding:0 14px;min-height:40px;cursor:pointer}
.seg button[aria-pressed=true]{background:var(--acc);color:#fff}
.seg button:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.warn{max-width:1280px;margin:14px auto 0;padding:10px 16px;border:1px solid #9e6a03;background:#2b2111;border-radius:8px;color:#e3b341;font-size:14px}
main{max-width:1280px;margin:0 auto;padding:24px 20px 56px;display:grid;grid-template-columns:minmax(0,296px) minmax(0,1fr);gap:32px}
aside img{width:100%;max-width:296px;border-radius:50%;border:1px solid var(--line);display:block}
aside h1{font-size:26px;line-height:1.25;margin:16px 0 0;font-weight:600}
aside .u{color:var(--mute);font-size:20px;font-weight:300;margin:0 0 16px}
aside .follow{display:block;width:100%;text-align:center;border:1px solid var(--line);background:#21262d;border-radius:6px;padding:6px;font-size:14px;font-weight:500;margin-bottom:16px}
aside .bio{margin:0 0 14px}
aside .f{color:var(--mute);font-size:14px;margin:0 0 14px}
aside ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:14px}
aside .i{display:inline-block;width:22px;color:var(--mute);font-size:12px}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:16px;font-size:14px}
.tabs span{padding:8px 14px}.tabs .on{border-bottom:2px solid #f78166;font-weight:600}
.readme{border:1px solid var(--line);border-radius:6px;padding:24px}
.readme .h{font-size:12px;color:var(--mute);margin:-8px 0 16px}
.readme h2{font-size:24px;font-weight:600;border-bottom:1px solid #21262d;padding-bottom:8px;margin:28px 0 16px}
.readme p[align=center]{text-align:center}
.readme p[align=center] img{max-width:100%;height:auto;vertical-align:middle;margin:3px}
.readme table{border-collapse:collapse;width:100%}.readme td,.readme th{border:1px solid var(--line);padding:8px 12px;font-size:14px}
.readme sub{color:var(--mute)}
@media(max-width:820px){main{grid-template-columns:minmax(0,1fr)}aside{display:grid;grid-template-columns:96px minmax(0,1fr);gap:0 16px;align-items:center}aside h1{margin:0}aside .follow,aside .bio,aside .f,aside ul{grid-column:1/-1}}
</style></head><body>
<div class="top"><div class="bar"><div><strong>Profile preview</strong> <small>· overview as visitors will see it</small></div>
<div class="seg" role="group" aria-label="Activity data"><button id="real" aria-pressed="true">Real activity</button><button id="demo" aria-pressed="false">Demo: an active year</button></div></div></div>

<main>
<aside>
  <img src="assets/avatar.png" alt="Profile picture">
  <div><h1>${esc(P.name || LOGIN)}</h1><p class="u">${LOGIN}</p></div>
  <span class="follow">Follow</span>
  ${P.bio ? `<p class="bio">${esc(P.bio)}</p>` : ""}
  <p class="f">0 followers · 0 following</p>
  <ul>${P.location ? `<li><span class="i">◉</span>${esc(P.location)}</li>` : ""}${side}</ul>
</aside>
<section>
  <div class="tabs"><span class="on">Overview</span><span>Repositories</span><span>Projects</span><span>Stars</span></div>
  <div class="readme"><div class="h">${LOGIN} / README.md</div>
${html}
  </div>
</section>
</main>
<script>
{
  const swap = (k) => {
    for (const im of document.querySelectorAll('.readme img')) {
      const m = im.getAttribute('src').match(/(?:assets|demo)\\/(header|city|fish)\\.svg$/);
      if (m) im.src = (k === 'demo' ? 'demo/' : 'assets/') + m[1] + '.svg';
    }
    for (const id of ['real', 'demo']) document.getElementById(id).setAttribute('aria-pressed', id === k);
  };
  document.getElementById('real').addEventListener('click', () => swap('real'));
  document.getElementById('demo').addEventListener('click', () => swap('demo'));
}
</script></body></html>
`);
console.log("preview built ->", out);
