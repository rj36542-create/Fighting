#!/usr/bin/env node
// Generates the 2.5D fighter token, weapon and projectile sprite set into public/assets/.
// Every sprite is original layered vector art (metallic gradients, bevel rim, dark ink outline,
// specular highlight) built around the game's built-in CC BY 3.0 game-icons.net silhouettes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = join(ROOT, 'public/assets/icons');
const OUT = join(ROOT, 'public/assets');

const PALETTE = {
  sword: ['#ef4444', '#ffc4bd', '#7f1d1d'],
  dagger: ['#22d3ee', '#cffafe', '#0e7490'],
  hammer: ['#f97316', '#fde68a', '#7c2d12'],
  bow: ['#eab308', '#fef08a', '#713f12'],
  clone: ['#06b6d4', '#a5f3fc', '#155e75'],
  shield: ['#38bdf8', '#e0f2fe', '#075985'],
  boomerang: ['#fbbf24', '#fef3c7', '#78350f'],
  laser: ['#e879f9', '#fae8ff', '#701a75'],
  magnet: ['#3b82f6', '#dbeafe', '#1e3a8a'],
  poison: ['#22c55e', '#bbf7d0', '#14532d'],
  vampire: ['#dc2626', '#fecaca', '#450a0a'],
  wildcard: ['#a855f7', '#f5d0fe', '#4c1d95'],
};

function iconPath(name) {
  const raw = readFileSync(join(ICONS, `${name}.svg`), 'utf8');
  const m = raw.match(/<path[^>]*\sd="([^"]+)"/);
  if (!m) throw new Error(`no path in ${name}.svg`);
  return m[1];
}

function fighterToken(id) {
  const [c1, c2, c3] = PALETTE[id];
  const d = iconPath(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <radialGradient id="g" cx="38%" cy="28%" r="80%">
      <stop offset="0" stop-color="${c2}"/><stop offset="0.42" stop-color="${c1}"/><stop offset="1" stop-color="${c3}"/>
    </radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="0.35" stop-color="#94a3b8"/><stop offset="0.7" stop-color="#1e293b"/><stop offset="1" stop-color="#020617"/>
    </linearGradient>
    <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/>
    </linearGradient>
    <filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#000000" flood-opacity="0.65"/></filter>
  </defs>
  <g filter="url(#sh)">
    <circle cx="128" cy="124" r="112" fill="#020617"/>
    <circle cx="128" cy="120" r="110" fill="url(#rim)"/>
    <circle cx="128" cy="120" r="96" fill="url(#g)" stroke="#020617" stroke-width="6"/>
    <circle cx="128" cy="120" r="96" fill="none" stroke="${c2}" stroke-opacity="0.55" stroke-width="3"/>
    <path d="M52 82 A90 90 0 0 1 168 36" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="8" stroke-linecap="round"/>
    <g transform="translate(128 120) scale(0.155) translate(-226 -236)">
      <path d="${d}" fill="#020617" transform="translate(10 12)" opacity="0.85"/>
      <path d="${d}" fill="url(#steel)" stroke="#020617" stroke-width="22" stroke-linejoin="round"/>
    </g>
  </g>
</svg>`;
}

function weaponSprite(id) {
  const [c1, c2, c3] = PALETTE[id];
  const d = iconPath(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="w" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.28" stop-color="${c2}"/><stop offset="0.68" stop-color="${c1}"/><stop offset="1" stop-color="${c3}"/>
    </linearGradient>
    <filter id="wsh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="6" flood-color="${c1}" flood-opacity="0.6"/></filter>
  </defs>
  <g filter="url(#wsh)" transform="translate(128 128) scale(0.38) translate(-245 -245) rotate(-12 245 245)">
    <path d="${d}" fill="#020617" stroke="#020617" stroke-width="34" stroke-linejoin="round" transform="translate(8 10)"/>
    <path d="${d}" fill="url(#w)" stroke="#0b1120" stroke-width="18" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="6" stroke-linejoin="round" transform="translate(-4 -5)"/>
  </g>
</svg>`;
}

function projectileSprite(kind) {
  const bodies = {
    bat: `<path d="M128 92 C104 52 58 44 24 62 C46 76 54 104 50 136 C76 124 104 124 128 142 C152 124 180 124 206 136 C202 104 210 76 232 62 C198 44 152 52 128 92 Z" fill="url(#p)" stroke="#020617" stroke-width="10" stroke-linejoin="round"/><circle cx="118" cy="118" r="6" fill="#fecaca"/><circle cx="138" cy="118" r="6" fill="#fecaca"/>`,
    arrow: `<path d="M128 14 L150 78 L136 78 L136 212 L120 212 L120 78 L106 78 Z" fill="url(#p)" stroke="#020617" stroke-width="9" stroke-linejoin="round"/><path d="M96 212 L128 166 L160 212 L146 206 L128 184 L110 206 Z" fill="#fef08a" stroke="#020617" stroke-width="7"/>`,
    glaive: `<path d="M24 150 C70 60 182 44 236 92 C196 100 166 124 148 162 C142 122 96 108 24 150 Z" fill="url(#p)" stroke="#020617" stroke-width="10" stroke-linejoin="round"/><circle cx="44" cy="150" r="12" fill="#fef3c7" stroke="#020617" stroke-width="6"/>`,
    orb: `<circle cx="128" cy="128" r="84" fill="url(#p)" stroke="#020617" stroke-width="10"/><circle cx="98" cy="98" r="22" fill="#ffffff" opacity="0.75"/>`,
  };
  const cols = {
    bat: ['#fecaca', '#dc2626', '#450a0a'],
    arrow: ['#fef08a', '#eab308', '#713f12'],
    glaive: ['#fef3c7', '#fbbf24', '#78350f'],
    orb: ['#fae8ff', '#e879f9', '#701a75'],
  }[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="128" height="128">
  <defs>
    <radialGradient id="p" cx="36%" cy="30%" r="80%"><stop offset="0" stop-color="${cols[0]}"/><stop offset="0.5" stop-color="${cols[1]}"/><stop offset="1" stop-color="${cols[2]}"/></radialGradient>
    <filter id="psh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="${cols[1]}" flood-opacity="0.75"/></filter>
  </defs>
  <g filter="url(#psh)">${bodies[kind]}</g>
</svg>`;
}

mkdirSync(join(OUT, 'fighters'), { recursive: true });
mkdirSync(join(OUT, 'weapons'), { recursive: true });
mkdirSync(join(OUT, 'projectiles'), { recursive: true });
for (const id of Object.keys(PALETTE)) {
  writeFileSync(join(OUT, 'fighters', `${id}.svg`), fighterToken(id));
  writeFileSync(join(OUT, 'weapons', `${id}.svg`), weaponSprite(id));
}
for (const kind of ['bat', 'arrow', 'glaive', 'orb']) {
  writeFileSync(join(OUT, 'projectiles', `${kind}.svg`), projectileSprite(kind));
}
console.log(`Wrote ${Object.keys(PALETTE).length * 2 + 4} sprites to public/assets/{fighters,weapons,projectiles}`);
