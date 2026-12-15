#!/usr/bin/env node
// Generates the animated SVG panels for the GitHub profile README.
// Zero dependencies. Node 18+.
//   node scripts/generate.mjs                 -> real data into ./assets
//   node scripts/generate.mjs --demo --out d  -> synthetic data (for previews)
// Uses GraphQL when GITHUB_TOKEN is set, otherwise scrapes the public calendar.

import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);

const LOGIN = opt("--user", process.env.GH_LOGIN || "missDeveloper95");
const OUT = opt("--out", "assets");
const DEMO = flag("--demo");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

// ---------- theme ----------
const T = {
  bg: ["#0a0e17", "#0f1729", "#0c1d2b"],
  stroke: "#1f2a3c",
  text: "#e6edf3",
  muted: "#8a96a8",
  accent: "#38bdf8",
  accent2: "#7dd3fc",
  // contribution levels 0..4 (top face colours)
  lv: ["#18202e", "#0c4a6e", "#0369a1", "#0ea5e9", "#7dd3fc"],
  font: "Inter, -apple-system, 'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif",
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const r1 = (n) => Math.round(n * 10) / 10;

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function panelDefs(id) {
  return `
  <linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${T.bg[0]}"/>
    <stop offset="0.55" stop-color="${T.bg[1]}"/>
    <stop offset="1" stop-color="${T.bg[2]}"/>
  </linearGradient>
  <radialGradient id="${id}-glow" cx="0.85" cy="0" r="0.8">
    <stop offset="0" stop-color="${T.accent}" stop-opacity="0.10"/>
    <stop offset="1" stop-color="${T.accent}" stop-opacity="0"/>
  </radialGradient>`;
}
function panelBg(id, w, h) {
  return `<rect width="${w}" height="${h}" rx="18" fill="url(#${id}-bg)"/>
  <rect width="${w}" height="${h}" rx="18" fill="url(#${id}-glow)"/>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="17.5" fill="none" stroke="${T.stroke}"/>`;
}

// ---------- data ----------
async function fetchGraphQL() {
  const query = `query($login:String!){ user(login:$login){
    login name followers{totalCount}
    repositories(ownerAffiliations:OWNER, privacy:PUBLIC, first:100, isFork:false){ totalCount nodes{ stargazerCount } }
    contributionsCollection{ contributionCalendar{ totalContributions
      weeks{ contributionDays{ date contributionCount contributionLevel weekday } } } } } }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-alive" },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const j = await res.json();
  if (!j.data?.user) throw new Error("GraphQL failed: " + JSON.stringify(j.errors || j));
  const u = j.data.user;
  const L = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  const days = [];
  u.contributionsCollection.contributionCalendar.weeks.forEach((wk, w) =>
    wk.contributionDays.forEach((d) => days.push({ date: d.date, count: d.contributionCount, level: L[d.contributionLevel] ?? 0, w, d: d.weekday }))
  );
  return {
    login: u.login,
    name: u.name || u.login,
    followers: u.followers.totalCount,
    repos: u.repositories.totalCount,
    stars: u.repositories.nodes.reduce((a, n) => a + n.stargazerCount, 0),
    days,
  };
}

async function fetchPublic() {
  const html = await (await fetch(`https://github.com/users/${LOGIN}/contributions`, { headers: { "User-Agent": "profile-alive" } })).text();
  const tips = {};
  for (const m of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)</g)) {
    const n = m[2].match(/^(\d[\d,]*) contribution/);
    tips[m[1]] = n ? parseInt(n[1].replace(/,/g, ""), 10) : 0;
  }
  const raw = [];
  for (const m of html.matchAll(/<td[^>]*class="ContributionCalendar-day"[^>]*>/g)) {
    const tag = m[0];
    const date = tag.match(/data-date="([^"]+)"/)?.[1];
    const id = tag.match(/id="([^"]+)"/)?.[1];
    const level = +(tag.match(/data-level="(\d)"/)?.[1] ?? 0);
    if (date) raw.push({ date, count: tips[id] ?? 0, level });
  }
  raw.sort((a, b) => a.date.localeCompare(b.date));
  const days = toWeeks(raw);
  let user = {};
  try {
    user = await (await fetch(`https://api.github.com/users/${LOGIN}`, { headers: { "User-Agent": "profile-alive" } })).json();
  } catch {}
  let stars = 0;
  try {
    const repos = await (await fetch(`https://api.github.com/users/${LOGIN}/repos?per_page=100`, { headers: { "User-Agent": "profile-alive" } })).json();
    if (Array.isArray(repos)) stars = repos.filter((r) => !r.fork).reduce((a, r) => a + r.stargazers_count, 0);
  } catch {}
  return { login: LOGIN, name: user.name || LOGIN, followers: user.followers ?? 0, repos: user.public_repos ?? 0, stars, days };
}

function toWeeks(raw) {
  if (!raw.length) return [];
  const t0 = Date.parse(raw[0].date + "T00:00:00Z");
  const start = t0 - new Date(t0).getUTCDay() * 864e5; // Sunday of first week
  return raw.map((x) => {
    const t = Date.parse(x.date + "T00:00:00Z");
    return { ...x, w: Math.floor((t - start) / (7 * 864e5)), d: new Date(t).getUTCDay() };
  });
}

function demoData() {
  let s = 95;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const today = new Date();
  const raw = [];
  for (let i = 364; i >= 0; i--) {
    const dt = new Date(today.getTime() - i * 864e5);
    const wkend = dt.getUTCDay() % 6 === 0;
    const wave = 0.5 + 0.5 * Math.sin(i / 23);
    let c = rnd() < (wkend ? 0.55 : 0.25) ? 0 : Math.round(rnd() ** 2 * 14 * wave + rnd() * 3);
    if (rnd() < 0.02) c += 20;
    raw.push({ date: dt.toISOString().slice(0, 10), count: c });
  }
  const max = Math.max(...raw.map((r) => r.count));
  raw.forEach((r) => (r.level = r.count === 0 ? 0 : Math.min(4, 1 + Math.floor((r.count / max) * 4))));
  return { login: LOGIN, name: LOGIN, followers: 128, repos: 24, stars: 342, days: toWeeks(raw) };
}

function stats(days) {
  const total = days.reduce((a, d) => a + d.count, 0);
  const active = days.filter((d) => d.count > 0).length;
  let longest = 0, run = 0;
  for (const d of days) { run = d.count > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  const rev = [...days].reverse();
  // today with no contributions yet doesn't break a streak
  let i = rev[0]?.count === 0 ? 1 : 0;
  for (; i < rev.length && rev[i].count > 0; i++) current++;
  const best = days.reduce((b, d) => (d.count > (b?.count ?? -1) ? d : b), null);
  return { total, active, empty: days.length - active, longest, current, best, n: days.length };
}

// ---------- header ----------
function headerSVG(data, st) {
  const W = 900, H = 180;
  // weekly totals for the last 12 weeks -> sparkline
  const byWeek = {};
  data.days.forEach((d) => (byWeek[d.w] = (byWeek[d.w] || 0) + d.count));
  const wk = Object.keys(byWeek).map(Number).sort((a, b) => a - b).slice(-12).map((k) => byWeek[k]);
  const sx = 590, sy = 52, sw = 260, sh = 70, mx = Math.max(1, ...wk);
  const pts = wk.map((v, i) => [sx + (i / Math.max(1, wk.length - 1)) * sw, sy + sh - (v / mx) * sh]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${r1(p[0])} ${r1(p[1])}`).join(" ");
  const area = `${line} L${sx + sw} ${sy + sh} L${sx} ${sy + sh} Z`;
  const last = pts[pts.length - 1];
  const updated = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const facts = [
    `${st.total.toLocaleString("en-US")} contribution${st.total === 1 ? "" : "s"} in the past year`,
    `${st.longest}-day longest streak`,
    `${data.repos} public repo${data.repos === 1 ? "" : "s"}`,
  ].join("  ·  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(data.login)}">
<defs>${panelDefs("h")}
  <linearGradient id="h-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.accent}" stop-opacity="0.35"/><stop offset="1" stop-color="${T.accent}" stop-opacity="0"/></linearGradient>
</defs>
<style>
  .lab{font:600 11px ${T.font};fill:${T.muted};letter-spacing:2.4px;}
  .name{font:700 42px ${T.font};fill:${T.text};letter-spacing:-0.5px;}
  .facts{font:500 14px ${T.font};fill:${T.muted};}
  .cap{font:500 11px ${T.font};fill:${T.muted};}
  .bar{animation:grow 1.2s cubic-bezier(.2,.8,.2,1) .2s both;transform-box:fill-box;transform-origin:left;}
  .spark{stroke-dasharray:600;stroke-dashoffset:600;animation:draw 1.8s ease-out .4s forwards;}
  .area{animation:fade 1s ease-out 1.4s both;}
  @keyframes grow{from{transform:scaleX(0)}}
  @keyframes draw{to{stroke-dashoffset:0}}
  @keyframes fade{from{opacity:0}}
  @media (prefers-reduced-motion: reduce){.bar,.area{animation:none}.spark{animation:none;stroke-dashoffset:0}}
</style>
${panelBg("h", W, H)}
<text x="48" y="54" class="lab">${esc((data.role || "GitHub profile").toUpperCase())}</text>
<text x="48" y="100" class="name">${esc(data.name)}</text>
<rect x="48" y="114" width="64" height="3" rx="1.5" fill="${T.accent}" class="bar"/>
<text x="48" y="146" class="facts">${esc(facts)}</text>
<line x1="555" y1="36" x2="555" y2="144" stroke="${T.stroke}"/>
<text x="${sx}" y="40" class="lab">WEEKLY ACTIVITY</text>
<line x1="${sx}" y1="${sy + sh}" x2="${sx + sw}" y2="${sy + sh}" stroke="${T.stroke}"/>
<path d="${area}" fill="url(#h-area)" class="area"/>
<path d="${line}" fill="none" stroke="${T.accent}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" class="spark"/>
<circle cx="${r1(last[0])}" cy="${r1(last[1])}" r="3.5" fill="${T.accent}"><animate attributeName="opacity" values="1;0.4;1" dur="2.4s" repeatCount="indefinite"/></circle>
<text x="${sx}" y="146" class="cap">Last 12 weeks · updated ${updated}</text>
</svg>`;
}
const r3 = (n) => Math.round(n * 1000) / 1000;

// ---------- 3D city ----------
function citySVG(data, st) {
  const W = 1000, H = 470;
  const a = 9; // half tile width
  const days = data.days;
  const max = Math.max(1, ...days.map((d) => d.count));
  const weeks = Math.max(1, ...days.map((d) => d.w + 1));
  // iso origin so the strip is centred in the right part
  const ox = 445, oy = 122;
  const iso = (w, d) => [ox + (w - d) * a, oy + (w + d) * (a / 2)];
  const sorted = [...days].sort((p, q) => p.w + p.d - (q.w + q.d) || p.w - q.w);
  const topN = new Set([...days].filter((d) => d.count > 0).sort((p, q) => q.count - p.count).slice(0, 12).map((d) => d.date));
  const last = days[days.length - 1];

  const blocks = sorted
    .map((day) => {
      const [x, y] = iso(day.w, day.d);
      const h = day.count > 0 ? 4 + Math.sqrt(day.count / max) * 92 : 1.5;
      const c = T.lv[day.level];
      const P = (pts) => pts.map((p) => p.map(r1).join(",")).join(" ");
      const top = P([[x, y - h], [x + a, y + a / 2 - h], [x, y + a - h], [x - a, y + a / 2 - h]]);
      const left = P([[x - a, y + a / 2], [x, y + a], [x, y + a - h], [x - a, y + a / 2 - h]]);
      const right = P([[x, y + a], [x + a, y + a / 2], [x + a, y + a / 2 - h], [x, y + a - h]]);
      const delay = r3(day.w * 0.035 + day.d * 0.01);
      let win = "";
      if (topN.has(day.date) && h > 30) {
        // a column of twinkling windows on the right face
        for (let k = 8; k < h - 6; k += 9) {
          win += `<rect x="${r1(x + 2.5)}" y="${r1(y + a / 2 - k)}" width="2" height="3" fill="#e0f2fe" opacity="0.55" style="animation-delay:${r3((k * 0.37 + day.w * 0.21) % 3)}s"/>`;
        }
      }
      return `<g class="b" style="animation-delay:${delay}s"><title>${day.date}: ${day.count} contribution${day.count === 1 ? "" : "s"}</title>` +
        `<polygon points="${left}" fill="${shade(c, 0.62)}"/><polygon points="${right}" fill="${shade(c, 0.8)}"/><polygon points="${top}" fill="${c}"/>${win}</g>`;
    })
    .join("");

  // beacon on the latest day
  let beacon = "";
  if (last) {
    const [x, y] = iso(last.w, last.d);
    const h = last.count > 0 ? 4 + Math.sqrt(last.count / max) * 92 : 1.5;
    beacon = `<g transform="translate(${r1(x)} ${r1(y + a / 2 - h)})">
      <circle r="3" fill="${T.accent2}"/>
      <circle r="3" fill="none" stroke="${T.accent2}"><animate attributeName="r" values="3;14" dur="1.8s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="1.8s" repeatCount="indefinite"/></circle>
      <text y="-12" text-anchor="middle" class="lbl">Today</text></g>`;
  }

  const fmtDate = (s) => new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const cards = [
    ["Contributions", st.total.toLocaleString("en-US"), "past 12 months"],
    ["Current streak", `${st.current} day${st.current === 1 ? "" : "s"}`, "consecutive days"],
    ["Longest streak", `${st.longest} day${st.longest === 1 ? "" : "s"}`, "consecutive days"],
    ["Best day", st.best && st.best.count > 0 ? `${st.best.count}` : "—", st.best && st.best.count > 0 ? fmtDate(st.best.date) : "no activity yet"],
    ["Active days", `${st.active}/${st.n}`, `${Math.round((st.active / Math.max(1, st.n)) * 100)}% of days active`],
    ["Repos · Stars", `${data.repos} · ${data.stars}`, `${data.followers} follower${data.followers === 1 ? "" : "s"}`],
  ];
  const cardSvg = cards
    .map(([k, v, s], i) => {
      const cx = 32 + (i % 2) * 150, cy = 92 + Math.floor(i / 2) * 112;
      return `<g transform="translate(${cx} ${cy})" class="card" style="animation-delay:${0.15 * i}s">
        <rect width="138" height="98" rx="10" fill="#ffffff" fill-opacity="0.025" stroke="${T.stroke}"/>
        <rect x="14" y="0" width="22" height="2" fill="${T.accent}"/>
        <text x="14" y="26" class="k">${esc(k)}</text>
        <text x="14" y="60" class="v">${esc(v)}</text>
        <text x="14" y="82" class="s">${esc(s)}</text></g>`;
    })
    .join("");

  const legend = T.lv
    .map((c, i) => `<rect x="${W - 170 + i * 16}" y="${H - 34}" width="12" height="12" rx="2" fill="${c}"/>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="3D contribution city for ${esc(data.login)}">
<defs>${panelDefs("c")}
  <radialGradient id="c-ground" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${T.accent}" stop-opacity="0.18"/><stop offset="1" stop-color="${T.accent}" stop-opacity="0"/></radialGradient>
</defs>
<style>
  .title{font:700 20px ${T.font};fill:${T.text};}
  .hint{font:500 12px ${T.font};fill:${T.muted};}
  .k{font:600 11px ${T.font};fill:${T.muted};letter-spacing:.5px;text-transform:uppercase;}
  .v{font:700 26px ${T.font};fill:${T.text};}
  .s{font:500 11px ${T.font};fill:${T.muted};}
  .lbl{font:600 10px ${T.font};fill:${T.accent2};}
  .b{animation:rise .9s cubic-bezier(.2,.8,.2,1) both;}
  .card{animation:fade .8s ease-out both;}
  @keyframes rise{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
  @keyframes fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  @media (prefers-reduced-motion: reduce){.b,.card{animation:none}}
</style>
${panelBg("c", W, H)}
<text x="32" y="50" class="title">Contribution Activity</text>
<text x="32" y="70" class="hint">Past 12 months · building height reflects daily contributions</text>
<ellipse cx="${ox + (weeks / 2 - 3.5) * a}" cy="${oy + ((weeks + 6) / 2) * (a / 2) + 10}" rx="360" ry="150" fill="url(#c-ground)"/>
${blocks}
${beacon}
${cardSvg}
<text x="${W - 210}" y="${H - 24}" class="hint">Less</text>${legend}<text x="${W - 88}" y="${H - 24}" class="hint">More</text>
</svg>`;
}

// ---------- fish that eats empty days ----------
function fishSVG(data, st) {
  const days = data.days;
  const P = 14, S = 11; // pitch, cell size
  const left = 64, topY = 64;
  const weeks = Math.max(1, ...days.map((d) => d.w + 1));
  const W = Math.max(860, left * 2 + weeks * P), H = 220;
  const pos = (d) => [left + d.w * P, topY + d.d * P];

  // swim row by row (serpentine), eating only empty days
  const order = [...days].sort((p, q) => p.d - q.d || (p.d % 2 ? q.w - p.w : p.w - q.w));
  const food = order.filter((d) => d.count === 0);
  const n = food.length;
  const step = n ? Math.min(0.2, 26 / n) : 1;
  const D = r3(Math.max(6, n * step + 3));
  const idx = new Map(food.map((d, i) => [d.date, i]));

  const cells = days.map((d) => {
    const [x, y] = pos(d);
    const i = idx.get(d.date);
    let anim = "";
    if (i !== undefined) {
      const t = ((i + 1) * step) / D;
      anim = `<animate attributeName="opacity" dur="${D}s" repeatCount="indefinite" keyTimes="0;${r3(t)};${r3(t + 0.006)};0.96;1" values="1;1;0;0;1"/>`;
    }
    return `<rect x="${x}" y="${y}" width="${S}" height="${S}" rx="2.5" fill="${T.lv[d.level]}"><title>${d.date}: ${d.count}</title>${anim}</rect>`;
  }).join("");

  let move = "", face = "";
  if (n) {
    const pts = food.map((d) => pos(d).map((v) => v + S / 2));
    const dir = (d) => (d.d % 2 ? -1 : 1);
    const kt = [0, ...food.map((_, i) => r3(((i + 1) * step) / D)), 0.96, 1];
    for (let i = 1; i < kt.length; i++) if (kt[i] <= kt[i - 1]) kt[i] = r3(kt[i - 1] + 0.0005);
    kt[kt.length - 1] = 1;
    const vals = [pts[0], ...pts, pts[n - 1], pts[0]].map((p) => `${p[0]} ${p[1]}`).join(";");
    const dirs = [dir(food[0]), ...food.map(dir), dir(food[n - 1]), dir(food[0])].map((s) => `${s} 1`).join(";");
    move = `<animateTransform attributeName="transform" type="translate" dur="${D}s" repeatCount="indefinite" keyTimes="${kt.join(";")}" values="${vals}"/>`;
    face = `<animateTransform attributeName="transform" type="scale" calcMode="discrete" dur="${D}s" repeatCount="indefinite" keyTimes="${kt.join(";")}" values="${dirs}"/>`;
  } else {
    const last = days[days.length - 1];
    const [x, y] = last ? pos(last) : [left, topY];
    move = `<animateTransform attributeName="transform" type="translate" values="${x - 40} ${y + S / 2};${x + 10} ${y + S / 2};${x - 40} ${y + S / 2}" dur="10s" repeatCount="indefinite"/>`;
  }

  // the fish: mouth at (0,0), facing +x, ~48 units long
  const fish = `<g filter="url(#f-shadow)"><g>${face}<g transform="scale(0.95)">
    <animateTransform attributeName="transform" type="rotate" values="-3;3;-3" dur="1.1s" repeatCount="indefinite" additive="sum"/>
    <g transform="translate(-34 0)">
      <path d="M2 0 C-4 -3 -8 -10 -13 -13 C-11 -6 -11 6 -13 13 C-8 10 -4 3 2 0 Z" fill="url(#f-fin)" stroke="#075985" stroke-width="0.6">
        <animateTransform attributeName="transform" type="rotate" values="-16;16;-16" dur="0.55s" repeatCount="indefinite"/>
      </path>
    </g>
    <path d="M-12 -10.2 C-15 -16.5 -22 -18 -28 -15.5 C-25 -13 -22 -10.5 -20 -9.6 Z" fill="url(#f-fin)" stroke="#075985" stroke-width="0.5"/>
    <path d="M-16 -14.5 L-18 -10 M-21 -15.6 L-21.5 -9.8 M-25 -15.4 L-24 -10.2" stroke="#0c4a6e" stroke-width="0.4" opacity="0.6"/>
    <path d="M-18 9.6 C-20 13.5 -25 14.5 -28 12.5 C-25 11.4 -22.5 10.4 -21 9.2 Z" fill="url(#f-fin)" stroke="#075985" stroke-width="0.5"/>
    <path id="f-body" d="M0 0 C-2 -7 -10 -11.5 -19 -11 C-27 -10.5 -32 -5.5 -35 0 C-32 5.5 -27 10.5 -19 11 C-10 11.5 -2 7 0 0 Z" fill="url(#f-skin)" stroke="#0c4a6e" stroke-width="0.7"/>
    <g clip-path="url(#f-clip)">
      <rect x="-36" y="-12" width="37" height="24" fill="url(#f-scales)" opacity="0.5"/>
      <path d="M-36 -1 C-26 -3 -14 -3 -3 -1" stroke="#e0f2fe" stroke-width="0.6" fill="none" opacity="0.55"/>
      <ellipse cx="-17" cy="-6" rx="12" ry="2.6" fill="#ffffff" opacity="0.22"/>
    </g>
    <path d="M-9.5 -8 C-6.5 -4 -6.5 4 -9.5 8" stroke="#075985" stroke-width="0.8" fill="none" opacity="0.8"/>
    <path d="M-13 2 C-17 4 -20 8 -19 10 C-16 8.5 -13.5 6 -11.5 3.5 Z" fill="url(#f-fin)" stroke="#075985" stroke-width="0.5">
      <animateTransform attributeName="transform" type="rotate" values="0 -12 2.5;14 -12 2.5;0 -12 2.5" dur="0.8s" repeatCount="indefinite"/>
    </path>
    <circle cx="-5" cy="-3.6" r="2.5" fill="#f8fafc" stroke="#0c4a6e" stroke-width="0.5"/>
    <circle cx="-4.6" cy="-3.5" r="1.5" fill="#0b1220"/>
    <circle cx="-4.1" cy="-4.1" r="0.5" fill="#fff"/>
    <path d="M0.4 0 L-3.6 -1.6 L-3.6 1.6 Z" fill="#0b1220">
      <animateTransform attributeName="transform" type="scale" values="1 0.15;1 1;1 0.15" dur="0.3s" repeatCount="indefinite"/>
    </path>
  </g>
  ${[0, 1, 2].map((k) => `<circle cx="3" cy="-3" r="${1 + k * 0.4}" fill="none" stroke="#bae6fd" stroke-width="0.7" opacity="0">
    <animate attributeName="cy" values="-3;-16" dur="1.8s" begin="${k * 0.6}s" repeatCount="indefinite"/>
    <animate attributeName="cx" values="3;5;2" dur="1.8s" begin="${k * 0.6}s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0;0.9;0" dur="1.8s" begin="${k * 0.6}s" repeatCount="indefinite"/></circle>`).join("")}
  </g></g>`;

  // ambient bubbles drifting up through the panel
  const ambient = Array.from({ length: 10 }, (_, i) => {
    const x = left + ((i * 97) % (W - 2 * left)), r = 1 + (i % 3) * 0.6, dur = 6 + (i % 4) * 1.5;
    return `<circle cx="${x}" cy="${H}" r="${r}" fill="none" stroke="#7dd3fc" stroke-width="0.6" opacity="0">
      <animate attributeName="cy" values="${H - 10};${topY - 20}" dur="${dur}s" begin="${i * 0.9}s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0;0.35;0" dur="${dur}s" begin="${i * 0.9}s" repeatCount="indefinite"/></circle>`;
  }).join("");

  const msg = n === 0
    ? "No days without contributions in the past year."
    : st.active === 0
      ? `${n} days without contributions · no active days yet`
      : `${n} days without contributions eaten  ·  ${st.active} active day${st.active === 1 ? "" : "s"} left untouched`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="A fish eating empty contribution days">
<defs>${panelDefs("f")}
  <filter id="f-shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#000" flood-opacity="0.5"/></filter>
  <linearGradient id="f-skin" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0c4a6e"/><stop offset="0.35" stop-color="#0284c7"/><stop offset="0.62" stop-color="#7dd3fc"/><stop offset="1" stop-color="#f0f9ff"/>
  </linearGradient>
  <linearGradient id="f-fin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.95"/><stop offset="1" stop-color="#bae6fd" stop-opacity="0.7"/></linearGradient>
  <pattern id="f-scales" width="3.2" height="2.6" patternUnits="userSpaceOnUse"><path d="M0 2.6 A1.6 1.6 0 0 1 3.2 2.6" fill="none" stroke="#e0f2fe" stroke-width="0.35"/><path d="M-1.6 1.3 A1.6 1.6 0 0 1 1.6 1.3 M1.6 1.3 A1.6 1.6 0 0 1 4.8 1.3" fill="none" stroke="#e0f2fe" stroke-width="0.35"/></pattern>
  <clipPath id="f-clip"><use href="#f-body"/></clipPath>
  <linearGradient id="f-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.06"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0"/></linearGradient>
</defs>
<style>
  .title{font:700 18px ${T.font};fill:${T.text};}
  .hint{font:500 12px ${T.font};fill:${T.muted};}
</style>
${panelBg("f", W, H)}
<rect x="1" y="50" width="${W - 2}" height="${H - 51}" rx="17" fill="url(#f-water)"/>
${ambient}
<text x="${left}" y="40" class="title">Empty-Day Eater</text>
<text x="${W - left}" y="40" class="hint" text-anchor="end">The fish eats days with no contributions · active days stay</text>
${cells}
<g>${move}${fish}</g>
<text x="${left}" y="${topY + 7 * P + 30}" class="hint">${esc(msg)}</text>
</svg>`;
}

// ---------- main ----------
const data = DEMO ? demoData() : TOKEN ? await fetchGraphQL().catch((e) => (console.warn(e.message, "-> falling back to public scrape"), fetchPublic())) : await fetchPublic();
if (!data.days.length) throw new Error("No contribution data found for " + LOGIN);
const PROFILE = existsSync("profile.json") ? JSON.parse(readFileSync("profile.json", "utf8")) : {};
if (PROFILE.name) data.name = PROFILE.name;
if (PROFILE.role) data.role = PROFILE.role.split(" · e.g.")[0];
const st = stats(data.days);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "header.svg"), headerSVG(data, st));
writeFileSync(join(OUT, "city.svg"), citySVG(data, st));
writeFileSync(join(OUT, "fish.svg"), fishSVG(data, st));
console.log(`${DEMO ? "[demo] " : ""}${data.login}: ${st.total} contributions, ${st.active} active / ${st.empty} empty days, streak ${st.current} (best ${st.longest}) -> ${OUT}/`);
