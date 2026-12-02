import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import type {
  AssetManifest,
  AssetManifestEntry,
  EmoteId,
  MapConfig,
  MapId,
  WeaponConfig,
} from '../src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '..');
const ASSETS_DIR = join(ROOT_DIR, 'public');

interface WeaponsFile {
  weapons: WeaponConfig[];
}

interface MapsFile {
  maps: MapConfig[];
}

type SkinId = 'recruit' | 'cyber_vanguard' | 'volcanic_raider' | 'frost_knight';
type FaceMood = 'neutral' | 'aim' | 'shocked' | 'victory' | 'lowhp';

interface SkinPalette {
  id: SkinId;
  armorLight: string;
  armorMid: string;
  armorDark: string;
  trimLight: string;
  trimDark: string;
  clothLight: string;
  clothMid: string;
  clothDark: string;
  accentGlow: string;
  accentCore: string;
  skinLight: string;
  skinMid: string;
  skinShadow: string;
  eyeColor: string;
  eyeDark: string;
  hairColor: string;
  bootLight: string;
  bootDark: string;
  outline: string;
}

const SKIN_PALETTES: Record<SkinId, SkinPalette> = {
  recruit: {
    id: 'recruit',
    armorLight: '#60a5fa',
    armorMid: '#2563eb',
    armorDark: '#1e3a8a',
    trimLight: '#fde047',
    trimDark: '#b45309',
    clothLight: '#ef4444',
    clothMid: '#b91c1c',
    clothDark: '#7f1d1d',
    accentGlow: '#fbbf24',
    accentCore: '#fef9c3',
    skinLight: '#fde1c8',
    skinMid: '#f2b88f',
    skinShadow: '#c78358',
    eyeColor: '#2563eb',
    eyeDark: '#172554',
    hairColor: '#5c3a21',
    bootLight: '#64748b',
    bootDark: '#1e293b',
    outline: '#131826',
  },
  cyber_vanguard: {
    id: 'cyber_vanguard',
    armorLight: '#475569',
    armorMid: '#1e293b',
    armorDark: '#0f172a',
    trimLight: '#67e8f9',
    trimDark: '#0891b2',
    clothLight: '#22d3ee',
    clothMid: '#0e7490',
    clothDark: '#164e63',
    accentGlow: '#e879f9',
    accentCore: '#ecfeff',
    skinLight: '#f8dfd2',
    skinMid: '#e2b59f',
    skinShadow: '#a67b67',
    eyeColor: '#06b6d4',
    eyeDark: '#083344',
    hairColor: '#1e293b',
    bootLight: '#334155',
    bootDark: '#090d16',
    outline: '#0b101d',
  },
  volcanic_raider: {
    id: 'volcanic_raider',
    armorLight: '#574642',
    armorMid: '#2f2422',
    armorDark: '#171110',
    trimLight: '#fb923c',
    trimDark: '#9a3412',
    clothLight: '#f97316',
    clothMid: '#c2410c',
    clothDark: '#5c1808',
    accentGlow: '#fde047',
    accentCore: '#fff7ed',
    skinLight: '#e8b38c',
    skinMid: '#c98659',
    skinShadow: '#8c512f',
    eyeColor: '#f59e0b',
    eyeDark: '#451a03',
    hairColor: '#291c18',
    bootLight: '#44332f',
    bootDark: '#140d0c',
    outline: '#140c0a',
  },
  frost_knight: {
    id: 'frost_knight',
    armorLight: '#f1f5f9',
    armorMid: '#94a3b8',
    armorDark: '#475569',
    trimLight: '#7dd3fc',
    trimDark: '#0369a1',
    clothLight: '#38bdf8',
    clothMid: '#0284c7',
    clothDark: '#0c4a6e',
    accentGlow: '#bae6fd',
    accentCore: '#ffffff',
    skinLight: '#fce7df',
    skinMid: '#edc2b4',
    skinShadow: '#bc8a7c',
    eyeColor: '#0ea5e9',
    eyeDark: '#0c4a6e',
    hairColor: '#cbd5e1',
    bootLight: '#cbd5e1',
    bootDark: '#334155',
    outline: '#121b2b',
  },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function svgWrap(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (factor >= 0) {
    return rgbToHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
  }
  const f = 1 + factor;
  return rgbToHex(r * f, g * f, b * f);
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

// ============================================================================
// 1. CHARACTER SKIN PARTS (4 Skins x 13 Parts = 52 Assets)
// ============================================================================

function svgCharHead(p: SkinPalette): string {
  const cheekDetail =
    p.id === 'cyber_vanguard'
      ? `<path d="M16 37 L22 39 L24 44" fill="none" stroke="${p.trimLight}" stroke-width="1.6" stroke-linecap="round"/>
         <circle cx="16" cy="37" r="1.8" fill="${p.accentGlow}"/>
         <path d="M46 36 L42 38" fill="none" stroke="${p.trimLight}" stroke-width="1.5" stroke-linecap="round"/>`
      : p.id === 'volcanic_raider'
        ? `<path d="M17 34 L23 39 M19 33 L21 40" stroke="#7c2d12" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
           <ellipse cx="42" cy="40" rx="4.5" ry="2.6" fill="#ea580c" opacity="0.25"/>`
        : p.id === 'frost_knight'
          ? `<ellipse cx="22" cy="40" rx="4.5" ry="2.5" fill="#f472b6" opacity="0.28"/>
             <ellipse cx="43" cy="40" rx="4.5" ry="2.5" fill="#f472b6" opacity="0.28"/>`
          : `<ellipse cx="21" cy="40" rx="4.2" ry="2.4" fill="#fb7185" opacity="0.26"/>
             <ellipse cx="43" cy="40" rx="4.2" ry="2.4" fill="#fb7185" opacity="0.26"/>`;

  return svgWrap(
    64,
    64,
    `<defs>
      <radialGradient id="skinG" cx="42%" cy="34%" r="65%">
        <stop offset="0%" stop-color="${p.skinLight}"/>
        <stop offset="62%" stop-color="${p.skinMid}"/>
        <stop offset="100%" stop-color="${p.skinShadow}"/>
      </radialGradient>
      <linearGradient id="collarG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.armorLight}"/>
        <stop offset="55%" stop-color="${p.armorMid}"/>
        <stop offset="100%" stop-color="${p.armorDark}"/>
      </linearGradient>
      <linearGradient id="earG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${p.skinMid}"/>
        <stop offset="100%" stop-color="${p.skinShadow}"/>
      </linearGradient>
      <linearGradient id="hairG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${shadeHex(p.hairColor, 0.25)}"/>
        <stop offset="65%" stop-color="${p.hairColor}"/>
        <stop offset="100%" stop-color="${shadeHex(p.hairColor, -0.35)}"/>
      </linearGradient>
    </defs>
    <!-- Neck & tactical collar base -->
    <rect x="25" y="48" width="14" height="10" rx="4" fill="${p.skinShadow}" stroke="${p.outline}" stroke-width="2.2"/>
    <path d="M21 52 Q32 58 43 52 L45 58 Q32 62 19 58 Z" fill="url(#collarG)" stroke="${p.outline}" stroke-width="2"/>
    <!-- Back ear -->
    <ellipse cx="14" cy="36" rx="5.5" ry="7" fill="url(#earG)" stroke="${p.outline}" stroke-width="2.4"/>
    <path d="M13 33 Q15.5 36 13 39" fill="none" stroke="${p.skinShadow}" stroke-width="1.6" stroke-linecap="round"/>
    <!-- Main sculpted head -->
    <path d="M16 32 C16 17 24 12 34 12 C45 12 51 19 51 32 C51 44 45 52 33 52 C22 52 16 45 16 32 Z"
      fill="url(#skinG)" stroke="${p.outline}" stroke-width="2.6"/>
    <!-- Subtle jaw & brow shading -->
    <path d="M18 39 C20 48 28 50 38 49 C45 48 48 43 49 38 C46 44 40 47 33 47 C25 47 20 44 18 39 Z"
      fill="${p.skinShadow}" opacity="0.38"/>
    <!-- Forehead specular highlight -->
    <ellipse cx="30" cy="21" rx="9" ry="4" fill="#ffffff" opacity="0.28"/>
    <!-- Sideburn / hair tuft peeking under helmet -->
    <path d="M15 28 C14 20 20 12 31 11 C40 10 47 14 50 22 C46 18 38 17 30 18 C23 19 20 24 19 31 C17 31 15.5 30 15 28 Z"
      fill="url(#hairG)" stroke="${p.outline}" stroke-width="2"/>
    <!-- Ear comms / metallic ear guard -->
    <rect x="11" y="31" width="5.5" height="9" rx="2.5" fill="url(#collarG)" stroke="${p.outline}" stroke-width="1.8"/>
    <circle cx="13.8" cy="35.5" r="1.6" fill="${p.trimLight}"/>
    ${cheekDetail}`
  );
}

function svgCharFace(p: SkinPalette, mood: FaceMood): string {
  const defs = `<defs>
    <radialGradient id="irisG" cx="40%" cy="35%" r="65%">
      <stop offset="0%" stop-color="${shadeHex(p.eyeColor, 0.45)}"/>
      <stop offset="55%" stop-color="${p.eyeColor}"/>
      <stop offset="100%" stop-color="${p.eyeDark}"/>
    </radialGradient>
    <linearGradient id="visorG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.trimLight}" stop-opacity="0.72"/>
      <stop offset="50%" stop-color="${p.accentGlow}" stop-opacity="0.36"/>
      <stop offset="100%" stop-color="${p.trimDark}" stop-opacity="0.62"/>
    </linearGradient>
    <linearGradient id="sweatG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e0f2fe"/>
      <stop offset="55%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#0284c7"/>
    </linearGradient>
    <linearGradient id="mouthG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#7f1d1d"/>
      <stop offset="60%" stop-color="#b91c1c"/>
      <stop offset="100%" stop-color="#f43f5e"/>
    </linearGradient>
    <linearGradient id="browG" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${shadeHex(p.hairColor, 0.2)}"/>
      <stop offset="100%" stop-color="${shadeHex(p.hairColor, -0.35)}"/>
    </linearGradient>
    <radialGradient id="blushG" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fb7185" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#fb7185" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

  const cyberVisorOverlay =
    p.id === 'cyber_vanguard'
      ? `<path d="M23 27 L49 27 C50 32 48 36 43 36 L27 36 C23 36 22 32 23 27 Z" fill="url(#visorG)" stroke="${p.trimLight}" stroke-width="1.3" opacity="0.6"/>
         <line x1="27" y1="29" x2="34" y2="34" stroke="#ffffff" stroke-width="1.2" opacity="0.6"/>`
      : '';

  if (mood === 'neutral') {
    return svgWrap(
      64,
      64,
      `${defs}
      <!-- Soft warm cheeks for tonal richness -->
      <ellipse cx="24" cy="39" rx="4.5" ry="2.8" fill="url(#blushG)"/>
      <ellipse cx="45" cy="39" rx="4.5" ry="2.8" fill="url(#blushG)"/>
      <!-- Left & Right expressive eyes (character faces right) -->
      <ellipse cx="29" cy="33" rx="4.2" ry="4.8" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
      <ellipse cx="30" cy="33.2" rx="2.7" ry="3.3" fill="url(#irisG)"/>
      <circle cx="30.2" cy="33.5" r="1.4" fill="#090d16"/>
      <circle cx="28.7" cy="31.5" r="1.15" fill="#ffffff"/>
      <circle cx="31.3" cy="34.8" r="0.55" fill="#e0f2fe"/>

      <ellipse cx="42.5" cy="33" rx="3.9" ry="4.7" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
      <ellipse cx="43.3" cy="33.2" rx="2.5" ry="3.2" fill="url(#irisG)"/>
      <circle cx="43.5" cy="33.5" r="1.3" fill="#090d16"/>
      <circle cx="42.1" cy="31.5" r="1.1" fill="#ffffff"/>
      <circle cx="44.5" cy="34.7" r="0.5" fill="#e0f2fe"/>

      <!-- Brows -->
      <path d="M24 26.5 Q29 24.5 34 26.2" fill="none" stroke="url(#browG)" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M38.5 26.2 Q43 24.5 47.5 26.5" fill="none" stroke="url(#browG)" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Nose shading -->
      <path d="M36 35 L38 38.2 L35.2 38.8" fill="none" stroke="${p.skinShadow}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Confident smirk -->
      <path d="M31 43.2 Q37 46 42.5 42.8" fill="none" stroke="${p.outline}" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M33 44.3 Q37 45.8 40.5 44.1" fill="none" stroke="#f43f5e" stroke-width="1" opacity="0.45"/>
      ${cyberVisorOverlay}`
    );
  }

  if (mood === 'aim') {
    return svgWrap(
      64,
      64,
      `${defs}
      <ellipse cx="24" cy="39" rx="4.2" ry="2.4" fill="url(#blushG)"/>
      <ellipse cx="45" cy="39" rx="4.2" ry="2.4" fill="url(#blushG)"/>
      <!-- Focused squinting aiming eyes -->
      <path d="M24.5 31.5 L34 33 L33.2 36.2 Q28.5 37.5 24.5 35 Z" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
      <ellipse cx="30.2" cy="34" rx="2.3" ry="2.2" fill="url(#irisG)"/>
      <circle cx="30.6" cy="34.1" r="1.1" fill="#090d16"/>
      <circle cx="29.3" cy="33" r="0.85" fill="#ffffff"/>

      <!-- Narrowed right eye with targeting glint -->
      <path d="M38.8 33 L47 31.5 L46.6 35.5 Q42.8 37 38.8 35.5 Z" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
      <ellipse cx="43.5" cy="34" rx="2.1" ry="2" fill="url(#irisG)"/>
      <circle cx="43.8" cy="34" r="1" fill="#090d16"/>
      <circle cx="42.7" cy="33" r="0.8" fill="#ffffff"/>

      <!-- Determined furrowed brows -->
      <path d="M24 26 L34.5 29.8" fill="none" stroke="url(#browG)" stroke-width="3" stroke-linecap="round"/>
      <path d="M38 29.8 L48 25.8" fill="none" stroke="url(#browG)" stroke-width="3" stroke-linecap="round"/>
      <!-- Tactical targeting lens gleam over aiming eye -->
      <circle cx="43.5" cy="33.8" r="5.2" fill="none" stroke="${p.accentGlow}" stroke-width="1.4" opacity="0.85"/>
      <line x1="43.5" y1="27.5" x2="43.5" y2="30.5" stroke="${p.accentCore}" stroke-width="1.2"/>
      <line x1="43.5" y1="37" x2="43.5" y2="40" stroke="${p.accentCore}" stroke-width="1.2"/>
      <!-- Gritted teeth determination -->
      <path d="M30 42.2 L43 41.8 Q42 46.2 36.5 46.2 Q31 46.2 30 42.2 Z" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
      <line x1="34" y1="42.2" x2="34" y2="45.6" stroke="#cbd5e1" stroke-width="1.1"/>
      <line x1="38.5" y1="42.1" x2="38.5" y2="45.6" stroke="#cbd5e1" stroke-width="1.1"/>
      ${cyberVisorOverlay}`
    );
  }

  if (mood === 'shocked') {
    return svgWrap(
      64,
      64,
      `${defs}
      <!-- Wide startled eyes -->
      <circle cx="29" cy="32.5" r="5.4" fill="#ffffff" stroke="${p.outline}" stroke-width="1.9"/>
      <circle cx="29.6" cy="32.8" r="2.2" fill="url(#irisG)"/>
      <circle cx="29.6" cy="32.8" r="1" fill="#090d16"/>
      <circle cx="28" cy="30.8" r="1.1" fill="#ffffff"/>

      <circle cx="42.8" cy="32.5" r="5.1" fill="#ffffff" stroke="${p.outline}" stroke-width="1.9"/>
      <circle cx="43.3" cy="32.8" r="2.1" fill="url(#irisG)"/>
      <circle cx="43.3" cy="32.8" r="0.95" fill="#090d16"/>
      <circle cx="41.8" cy="30.8" r="1.05" fill="#ffffff"/>

      <!-- Raised shocked brows -->
      <path d="M23.5 24 Q28.5 21 33.5 24.5" fill="none" stroke="url(#browG)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M38.5 24.5 Q43 21 48 24" fill="none" stroke="url(#browG)" stroke-width="2.4" stroke-linecap="round"/>

      <!-- Open gasping mouth -->
      <ellipse cx="36.5" cy="44" rx="5.2" ry="5.6" fill="url(#mouthG)" stroke="${p.outline}" stroke-width="2"/>
      <ellipse cx="36.5" cy="47.2" rx="3.2" ry="1.8" fill="#fb7185"/>
      <path d="M33 40.3 Q36.5 41.8 40 40.3" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>

      <!-- Sweat drop -->
      <path d="M20 22 C20 22 23 26.5 23 28.5 A3 3 0 0 1 17 28.5 C17 26.5 20 22 20 22 Z"
        fill="url(#sweatG)" stroke="${p.outline}" stroke-width="1.3"/>
      <circle cx="19" cy="27.8" r="0.9" fill="#ffffff"/>`
    );
  }

  if (mood === 'victory') {
    return svgWrap(
      64,
      64,
      `${defs}
      <ellipse cx="24" cy="38.5" rx="5" ry="3" fill="url(#blushG)"/>
      <ellipse cx="45.5" cy="38.5" rx="5" ry="3" fill="url(#blushG)"/>
      <!-- Happy curved laughing eyes -->
      <path d="M24.5 34 Q29.5 28 34.5 34" fill="none" stroke="${p.outline}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M38.5 34 Q43 28 47.5 34" fill="none" stroke="${p.outline}" stroke-width="2.8" stroke-linecap="round"/>
      <!-- Joyful raised brows -->
      <path d="M24.5 26 Q29.5 23 34 26" fill="none" stroke="url(#browG)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M38.8 26 Q43 23 47.5 26" fill="none" stroke="url(#browG)" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Big triumphant grin -->
      <path d="M28.5 40.5 Q36.5 42.5 44.5 40.2 C44 47.5 40.5 50 36.5 50 C32 50 29 47.2 28.5 40.5 Z"
        fill="url(#mouthG)" stroke="${p.outline}" stroke-width="2"/>
      <path d="M29.8 41.2 Q36.5 43.2 43.2 41 L42.8 43.6 Q36.5 45 30.2 43.6 Z" fill="#ffffff"/>
      <ellipse cx="36.5" cy="47.8" rx="4.2" ry="1.8" fill="#fb7185"/>
      <!-- Victory sparkle stars -->
      <path d="M51 22 L52.5 25.5 L56 27 L52.5 28.5 L51 32 L49.5 28.5 L46 27 L49.5 25.5 Z"
        fill="#fde047" stroke="#b45309" stroke-width="1"/>
      <path d="M20 24 L21 26.2 L23.2 27.2 L21 28.2 L20 30.4 L19 28.2 L16.8 27.2 L19 26.2 Z"
        fill="${p.accentCore}" stroke="${p.trimDark}" stroke-width="0.9"/>`
    );
  }

  // lowhp — battered, panting, band-aid, dizzy/weary eyes
  return svgWrap(
    64,
    64,
    `${defs}
    <!-- Weary half-lidded eyes -->
    <ellipse cx="29" cy="33.8" rx="4" ry="3.8" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
    <ellipse cx="29.6" cy="34.6" rx="2.2" ry="2.2" fill="url(#irisG)"/>
    <circle cx="29.6" cy="34.6" r="1" fill="#090d16"/>
    <path d="M24.2 32 L33.8 33.8" stroke="${p.outline}" stroke-width="2.2" stroke-linecap="round"/>

    <ellipse cx="42.5" cy="33.8" rx="3.8" ry="3.8" fill="#ffffff" stroke="${p.outline}" stroke-width="1.8"/>
    <ellipse cx="43" cy="34.6" rx="2.1" ry="2.1" fill="url(#irisG)"/>
    <circle cx="43" cy="34.6" r="0.95" fill="#090d16"/>
    <path d="M38.2 33.8 L47 32" stroke="${p.outline}" stroke-width="2.2" stroke-linecap="round"/>

    <!-- Strained brows -->
    <path d="M24 28.5 Q28.5 26 33.5 25" fill="none" stroke="url(#browG)" stroke-width="2.3" stroke-linecap="round"/>
    <path d="M39 25 Q43.5 26 48 28.5" fill="none" stroke="url(#browG)" stroke-width="2.3" stroke-linecap="round"/>

    <!-- Cheek bandage -->
    <g transform="rotate(-14 23 41)">
      <rect x="18" y="38.5" width="10" height="4.8" rx="1.6" fill="#fef3c7" stroke="#92400e" stroke-width="1.2"/>
      <rect x="21.5" y="39.2" width="3" height="3.4" fill="#fde68a"/>
    </g>

    <!-- Panting mouth -->
    <path d="M31.5 44.5 Q36.5 41.2 41.8 44.5 Q40.5 48.2 36.5 48.2 Q32.5 48.2 31.5 44.5 Z"
      fill="url(#mouthG)" stroke="${p.outline}" stroke-width="1.8"/>
    <ellipse cx="36.6" cy="46.8" rx="3" ry="1.4" fill="#fb7185"/>

    <!-- Heavy sweat drop -->
    <path d="M49.5 23 C49.5 23 52.8 27.5 52.8 29.8 A3.3 3.3 0 0 1 46.2 29.8 C46.2 27.5 49.5 23 49.5 23 Z"
      fill="url(#sweatG)" stroke="${p.outline}" stroke-width="1.3"/>
    <circle cx="48.5" cy="29" r="0.95" fill="#ffffff"/>`
  );
}

function svgCharTorso(p: SkinPalette): string {
  const chestEmblem =
    p.id === 'cyber_vanguard'
      ? `<polygon points="32,20 39,25 39,34 32,39 25,34 25,25" fill="${p.armorDark}" stroke="${p.trimLight}" stroke-width="2"/>
         <polygon points="32,23 36,26.5 36,32.5 32,36 28,32.5 28,26.5" fill="${p.accentGlow}"/>
         <circle cx="32" cy="29.5" r="2.6" fill="${p.accentCore}"/>`
      : p.id === 'volcanic_raider'
        ? `<path d="M25 22 L32 18 L39 22 L37 36 L32 39 L27 36 Z" fill="#1c110d" stroke="${p.trimLight}" stroke-width="2"/>
           <path d="M28 25 L36 25 M27 30 L37 30 M29 35 L35 35" stroke="${p.accentGlow}" stroke-width="2.4" stroke-linecap="round"/>
           <circle cx="32" cy="30" r="2.2" fill="${p.accentCore}"/>`
        : p.id === 'frost_knight'
          ? `<polygon points="32,17 40,29 32,41 24,29" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
             <polygon points="32,21 36.5,29 32,37 27.5,29" fill="${p.accentCore}" opacity="0.88"/>`
          : `<polygon points="32,19 34.4,25.4 41,25.8 35.8,30 37.6,36.5 32,32.8 26.4,36.5 28.2,30 23,25.8 29.6,25.4"
              fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.6"/>`;

  return svgWrap(
    64,
    64,
    `<defs>
      <linearGradient id="armorG" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stop-color="${p.armorLight}"/>
        <stop offset="50%" stop-color="${p.armorMid}"/>
        <stop offset="100%" stop-color="${p.armorDark}"/>
      </linearGradient>
      <linearGradient id="trimG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.accentCore}"/>
        <stop offset="40%" stop-color="${p.trimLight}"/>
        <stop offset="100%" stop-color="${p.trimDark}"/>
      </linearGradient>
      <linearGradient id="clothG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${p.clothLight}"/>
        <stop offset="55%" stop-color="${p.clothMid}"/>
        <stop offset="100%" stop-color="${p.clothDark}"/>
      </linearGradient>
    </defs>
    <!-- Lower tunic / waist guard -->
    <path d="M18 46 L46 46 L49 58 Q32 62 15 58 Z" fill="url(#clothG)" stroke="${p.outline}" stroke-width="2.4"/>
    <!-- Main armored torso cuirass -->
    <path d="M14 17 C16 11 24 9 32 9 C40 9 48 11 50 17 L47 47 C40 51 24 51 17 47 Z"
      fill="url(#armorG)" stroke="${p.outline}" stroke-width="2.6"/>
    <!-- Specular breastplate ridge -->
    <path d="M18 18 Q32 13 46 18 L44 26 Q32 22 20 26 Z" fill="#ffffff" opacity="0.16"/>
    <!-- Shoulder pauldrons -->
    <path d="M9 20 C9 12 16 9 23 12 L21 24 C15 25 10 24 9 20 Z" fill="url(#armorG)" stroke="${p.outline}" stroke-width="2.3"/>
    <path d="M55 20 C55 12 48 9 41 12 L43 24 C49 25 54 24 55 20 Z" fill="url(#armorG)" stroke="${p.outline}" stroke-width="2.3"/>
    <path d="M11 19 Q16 15 21 16" fill="none" stroke="url(#trimG)" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M53 19 Q48 15 43 16" fill="none" stroke="url(#trimG)" stroke-width="2.2" stroke-linecap="round"/>
    <!-- Collar scarf / mantle -->
    <path d="M18 13 Q32 21 46 13 Q43 8 32 8 Q21 8 18 13 Z" fill="url(#clothG)" stroke="${p.outline}" stroke-width="2"/>
    <!-- Chest emblem -->
    ${chestEmblem}
    <!-- Tactical utility belt & buckle -->
    <rect x="16" y="42" width="32" height="7.5" rx="2.5" fill="${p.bootDark}" stroke="${p.outline}" stroke-width="2"/>
    <rect x="27" y="41" width="10" height="9.5" rx="2" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
    <rect x="30" y="43.5" width="4" height="4.5" rx="0.8" fill="${p.armorDark}"/>
    <!-- Side ammo pouch & rivets -->
    <rect x="18" y="42.5" width="6.5" height="7" rx="1.4" fill="${p.trimDark}" stroke="${p.outline}" stroke-width="1.4"/>
    <circle cx="21" cy="21" r="1.4" fill="${p.trimLight}"/>
    <circle cx="43" cy="21" r="1.4" fill="${p.trimLight}"/>
    <circle cx="20" cy="36" r="1.4" fill="${p.trimLight}"/>
    <circle cx="44" cy="36" r="1.4" fill="${p.trimLight}"/>`
  );
}

function svgCharArm(p: SkinPalette, isBack: boolean): string {
  const shade = isBack ? -0.22 : 0;
  const aLight = shadeHex(p.armorLight, shade);
  const aMid = shadeHex(p.armorMid, shade);
  const aDark = shadeHex(p.armorDark, shade);
  const gLight = shadeHex(p.bootLight, shade);
  const gDark = shadeHex(p.bootDark, shade);

  return svgWrap(
    40,
    40,
    `<defs>
      <linearGradient id="armG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${aLight}"/>
        <stop offset="55%" stop-color="${aMid}"/>
        <stop offset="100%" stop-color="${aDark}"/>
      </linearGradient>
      <linearGradient id="gloveG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${gLight}"/>
        <stop offset="100%" stop-color="${gDark}"/>
      </linearGradient>
      <linearGradient id="cuffG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${p.trimLight}"/>
        <stop offset="100%" stop-color="${p.trimDark}"/>
      </linearGradient>
    </defs>
    <!-- Upper sleeve & shoulder cap -->
    <path d="M9 11 C9 7 17 6 19 11 L26 22 C27 25 23 29 19 27 L10 18 C8.5 16 8.5 13 9 11 Z"
      fill="url(#armG)" stroke="${p.outline}" stroke-width="2.2"/>
    <!-- Highlight ridge -->
    <path d="M12 11 L19 19" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.28"/>
    <!-- Bracer cuff -->
    <rect x="17" y="18" width="10" height="6" rx="2" transform="rotate(35 22 21)"
      fill="url(#cuffG)" stroke="${p.outline}" stroke-width="1.8"/>
    <!-- Armored gauntlet fist -->
    <circle cx="27" cy="27" r="6.8" fill="url(#gloveG)" stroke="${p.outline}" stroke-width="2.2"/>
    <path d="M24 24 Q27 22 30 24" fill="none" stroke="${p.trimLight}" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="14" cy="13" r="1.5" fill="${p.trimLight}"/>`
  );
}

function svgCharLeg(p: SkinPalette, isBack: boolean): string {
  const shade = isBack ? -0.22 : 0;
  const aLight = shadeHex(p.armorLight, shade);
  const aMid = shadeHex(p.armorMid, shade);
  const aDark = shadeHex(p.armorDark, shade);
  const bLight = shadeHex(p.bootLight, shade);
  const bDark = shadeHex(p.bootDark, shade);

  return svgWrap(
    40,
    40,
    `<defs>
      <linearGradient id="legG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${aLight}"/>
        <stop offset="55%" stop-color="${aMid}"/>
        <stop offset="100%" stop-color="${aDark}"/>
      </linearGradient>
      <linearGradient id="bootG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${bLight}"/>
        <stop offset="100%" stop-color="${bDark}"/>
      </linearGradient>
      <linearGradient id="kneeG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.trimLight}"/>
        <stop offset="100%" stop-color="${p.trimDark}"/>
      </linearGradient>
    </defs>
    <!-- Armored greave thigh/shin -->
    <path d="M13 6 L26 6 L25 25 L14 25 Z" fill="url(#legG)" stroke="${p.outline}" stroke-width="2.2"/>
    <!-- Kneepad -->
    <rect x="13.5" y="13" width="12.5" height="6.5" rx="2.6" fill="url(#kneeG)" stroke="${p.outline}" stroke-width="1.8"/>
    <circle cx="19.8" cy="16.2" r="1.4" fill="${p.accentCore}"/>
    <!-- Heavy artillery boot -->
    <path d="M12 24 L26 24 L29 29 C33 30 34 35 30 36 L12 36 C10 36 10 32 11 28 Z"
      fill="url(#bootG)" stroke="${p.outline}" stroke-width="2.3"/>
    <!-- Sole & toe cap -->
    <path d="M11 33.5 L31.5 33.5" stroke="${p.trimLight}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M15 26.5 L23 26.5" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" opacity="0.3"/>`
  );
}

function svgCharCape(p: SkinPalette): string {
  const pattern =
    p.id === 'cyber_vanguard'
      ? `<path d="M36 16 L24 28 L28 38 L16 50" fill="none" stroke="${p.accentCore}" stroke-width="1.8" opacity="0.85"/>
         <circle cx="24" cy="28" r="2.2" fill="${p.accentGlow}"/>
         <circle cx="16" cy="50" r="2.2" fill="${p.trimLight}"/>`
      : p.id === 'volcanic_raider'
        ? `<path d="M10 49 L17 42 L24 52 L31 44 L38 53" fill="none" stroke="${p.accentGlow}" stroke-width="2.4" stroke-linecap="round"/>
           <circle cx="19" cy="36" r="2" fill="${p.accentGlow}"/>
           <circle cx="29" cy="40" r="1.7" fill="${p.accentCore}"/>`
        : p.id === 'frost_knight'
          ? `<path d="M35 8 Q42 8 44 14 Q36 17 29 14 Q30 9 35 8 Z" fill="#f8fafc" stroke="${p.outline}" stroke-width="1.6"/>
             <path d="M14 48 Q26 44 38 51" fill="none" stroke="#e0f2fe" stroke-width="2.4" stroke-dasharray="4 3"/>`
          : `<path d="M14 48 Q26 43 39 50" fill="none" stroke="${p.trimLight}" stroke-width="2.5" stroke-linecap="round"/>
             <path d="M18 42 Q28 38 38 44" fill="none" stroke="${p.trimLight}" stroke-width="1.4" opacity="0.7"/>`;

  return svgWrap(
    56,
    64,
    `<defs>
      <linearGradient id="capeG" x1="85%" y1="5%" x2="10%" y2="95%">
        <stop offset="0%" stop-color="${p.clothLight}"/>
        <stop offset="52%" stop-color="${p.clothMid}"/>
        <stop offset="100%" stop-color="${p.clothDark}"/>
      </linearGradient>
      <linearGradient id="capeFoldG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.clothDark}" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="${p.clothLight}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <!-- Flowing layered cape anchored near top-right (shoulder) -->
    <path d="M41 8 C31 12 20 26 8 49 C14 55 21 52 26 57 C33 56 38 51 44 54 C44 37 45 21 44 10 Z"
      fill="url(#capeG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
    <!-- Cloth folds for depth -->
    <path d="M39 13 C31 24 23 36 16 51 C21 51 24 53 26 55 C31 39 36 25 41 14 Z" fill="url(#capeFoldG)"/>
    <path d="M40 12 C33 21 25 32 15 45" fill="none" stroke="#ffffff" stroke-width="1.8" opacity="0.22" stroke-linecap="round"/>
    <!-- Shoulder clasp -->
    <circle cx="41" cy="11" r="4.2" fill="${p.trimLight}" stroke="${p.outline}" stroke-width="1.8"/>
    <circle cx="41" cy="11" r="1.6" fill="${p.accentCore}"/>
    ${pattern}`
  );
}

function svgCharHat(p: SkinPalette): string {
  const defs = `<defs>
    <linearGradient id="hatG" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="${p.armorLight}"/>
      <stop offset="50%" stop-color="${p.armorMid}"/>
      <stop offset="100%" stop-color="${p.armorDark}"/>
    </linearGradient>
    <linearGradient id="trimG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.accentCore}"/>
      <stop offset="45%" stop-color="${p.trimLight}"/>
      <stop offset="100%" stop-color="${p.trimDark}"/>
    </linearGradient>
    <linearGradient id="plumeG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.clothLight}"/>
      <stop offset="60%" stop-color="${p.clothMid}"/>
      <stop offset="100%" stop-color="${p.clothDark}"/>
    </linearGradient>
    <radialGradient id="lensG" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="35%" stop-color="${p.accentGlow}"/>
      <stop offset="100%" stop-color="${p.trimDark}"/>
    </radialGradient>
  </defs>`;

  if (p.id === 'recruit') {
    return svgWrap(
      64,
      48,
      `${defs}
      <!-- Crimson plume cockade -->
      <path d="M18 14 C10 6 19 2 29 7 C26 11 23 14 18 14 Z" fill="url(#plumeG)" stroke="${p.outline}" stroke-width="2"/>
      <!-- Rounded artillery steel helmet -->
      <path d="M10 34 C10 15 21 8 34 8 C46 8 54 16 55 32 L59 35 C47 39 19 40 7 35 Z"
        fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M18 17 Q32 10 46 17" fill="none" stroke="#ffffff" stroke-width="2.2" opacity="0.28" stroke-linecap="round"/>
      <!-- Goggle strap & twin brass goggles -->
      <path d="M10 27 Q33 23 55 28" fill="none" stroke="${p.bootDark}" stroke-width="4.5"/>
      <circle cx="31" cy="25" r="6.8" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2"/>
      <circle cx="31" cy="25" r="4.5" fill="url(#lensG)"/>
      <circle cx="45" cy="25.5" r="6.4" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2"/>
      <circle cx="45" cy="25.5" r="4.2" fill="url(#lensG)"/>
      <circle cx="29.5" cy="23.5" r="1.4" fill="#ffffff"/>
      <circle cx="43.5" cy="24" r="1.3" fill="#ffffff"/>`
    );
  }

  if (p.id === 'cyber_vanguard') {
    return svgWrap(
      64,
      48,
      `${defs}
      <!-- Twin comms antenna -->
      <line x1="17" y1="18" x2="12" y2="5" stroke="${p.trimLight}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="12" cy="5" r="2.6" fill="${p.accentGlow}" stroke="${p.outline}" stroke-width="1.3"/>
      <!-- Sleek angular cyber helmet -->
      <path d="M11 35 L14 17 L27 9 L45 10 L56 22 L57 34 L45 38 L15 37 Z"
        fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
      <!-- Glowing photonic crest fin -->
      <path d="M22 11 L34 4 L43 10 L35 15 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
      <!-- Glowing visor strip -->
      <path d="M25 25 L55 24 L53 32 L27 33 Z" fill="url(#lensG)" stroke="${p.outline}" stroke-width="1.8"/>
      <path d="M29 27 L49 26.5" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>
      <!-- Side neon circuit lines -->
      <path d="M15 26 L22 26 L25 30" fill="none" stroke="${p.trimLight}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="15" cy="26" r="2" fill="${p.accentGlow}"/>`
    );
  }

  if (p.id === 'volcanic_raider') {
    return svgWrap(
      64,
      48,
      `${defs}
      <!-- Swept obsidian forge horns -->
      <path d="M17 20 C7 15 4 7 12 4 C13 10 17 12 23 13 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2.2"/>
      <path d="M47 19 C56 14 59 6 51 4 C50 10 47 12 42 13 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2.2"/>
      <!-- Fiery cinder crest -->
      <path d="M26 11 C28 3 34 2 38 11 C35 13 29 13 26 11 Z" fill="url(#plumeG)" stroke="${p.outline}" stroke-width="1.8"/>
      <!-- Heavy dark obsidian forge helm -->
      <path d="M11 35 C12 16 21 10 33 10 C45 10 53 17 55 34 L45 38 L33 34 L21 38 Z"
        fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.6" stroke-linejoin="round"/>
      <!-- Glowing magma cracks & iron brow -->
      <path d="M15 31 L33 27 L52 31 L50 36 L33 32 L17 36 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
      <path d="M24 18 L28 24 L25 27 M41 17 L39 24 L43 27" fill="none" stroke="${p.accentGlow}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="33" cy="20" r="2.8" fill="${p.accentGlow}" stroke="${p.outline}" stroke-width="1.4"/>`
    );
  }

  // frost_knight
  return svgWrap(
    64,
    48,
    `${defs}
    <!-- Flowing crystalline winter plume -->
    <path d="M24 12 C13 7 11 1 23 3 C29 4 36 6 39 12 Z" fill="url(#plumeG)" stroke="${p.outline}" stroke-width="2"/>
    <!-- Fluted silver citadel knight helm -->
    <path d="M11 35 C11 16 21 9 33 9 C45 9 54 16 55 34 L49 38 L33 34 L17 38 Z"
      fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
    <!-- Ice crown spikes -->
    <polygon points="22,22 25,11 29,21 34,9 39,21 44,12 47,23" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8" stroke-linejoin="round"/>
    <!-- Etched brow band & sapphire jewel -->
    <path d="M13 31 Q33 26 53 31 L52 35 Q33 30 14 35 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
    <polygon points="34,24 38,29 34,34 30,29" fill="${p.accentCore}" stroke="${p.trimDark}" stroke-width="1.5"/>`
  );
}

// ============================================================================
// 2. WEAPONS (12) + WEAPON SKINS (4) + PROJECTILES (13)
// ============================================================================

function svgWeapon(w: WeaponConfig): string {
  const cLight = shadeHex(w.color, 0.35);
  const cMid = w.color;
  const cDark = shadeHex(w.color, -0.42);
  const tLight = w.trailColor;
  const outline = '#121826';

  const defs = `<defs>
    <linearGradient id="bodyG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${cLight}"/>
      <stop offset="48%" stop-color="${cMid}"/>
      <stop offset="100%" stop-color="${cDark}"/>
    </linearGradient>
    <linearGradient id="steelG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#cbd5e1"/>
      <stop offset="45%" stop-color="#64748b"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="glowG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="${tLight}"/>
      <stop offset="100%" stop-color="${cMid}"/>
    </linearGradient>
    <linearGradient id="woodG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#a16207"/>
      <stop offset="55%" stop-color="#713f12"/>
      <stop offset="100%" stop-color="#422006"/>
    </linearGradient>
  </defs>`;

  const stock = `<path d="M5 24 L20 20 L23 31 L14 37 L6 35 Z" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M22 28 L29 28 L27 38 L21 37 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>`;

  switch (w.id) {
    case 'mortar':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <path d="M18 14 L67 11 L71 15 L71 29 L67 33 L18 30 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2.4"/>
        <rect x="24" y="13" width="12" height="18" rx="2" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="48" y="12" width="10" height="20" rx="2" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="65" y="9" width="8" height="26" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.2"/>
        <ellipse cx="73" cy="22" rx="3" ry="10" fill="url(#glowG)" stroke="${outline}" stroke-width="1.6"/>
        <line x1="22" y1="17" x2="62" y2="15" stroke="#ffffff" stroke-width="1.8" opacity="0.45" stroke-linecap="round"/>
        <circle cx="30" cy="22" r="2.2" fill="#fde047"/>`
      );
    case 'cluster_bomb':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Rotary 4-cell bomb drum -->
        <rect x="20" y="10" width="24" height="24" rx="5" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.3"/>
        <circle cx="28" cy="17" r="3.6" fill="url(#glowG)" stroke="${outline}" stroke-width="1.4"/>
        <circle cx="37" cy="17" r="3.6" fill="url(#glowG)" stroke="${outline}" stroke-width="1.4"/>
        <circle cx="28" cy="27" r="3.6" fill="url(#glowG)" stroke="${outline}" stroke-width="1.4"/>
        <circle cx="37" cy="27" r="3.6" fill="url(#glowG)" stroke="${outline}" stroke-width="1.4"/>
        <!-- Wide muzzle chute -->
        <path d="M44 13 L72 10 L74 34 L44 31 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2.3"/>
        <path d="M52 13 L58 13 L54 31 L48 31 Z" fill="#facc15"/>
        <path d="M62 12 L68 12 L64 32 L58 32 Z" fill="#facc15"/>`
      );
    case 'bunker_buster':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <rect x="18" y="13" width="35" height="19" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.3"/>
        <rect x="23" y="16" width="24" height="5" rx="1.5" fill="url(#steelG)"/>
        <rect x="23" y="25" width="24" height="4" rx="1.5" fill="#1e293b"/>
        <!-- Protruding fluted spiral drill head -->
        <polygon points="52,10 77,22 52,35" fill="url(#steelG)" stroke="${outline}" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M55 14 L60 31 M61 16 L66 28 M67 19 L70 25" stroke="url(#glowG)" stroke-width="2.4" stroke-linecap="round"/>`
      );
    case 'boomerang':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Magnetic launch rail -->
        <rect x="18" y="16" width="44" height="12" rx="3" fill="url(#steelG)" stroke="${outline}" stroke-width="2.2"/>
        <rect x="24" y="19" width="34" height="6" rx="2" fill="url(#glowG)"/>
        <!-- Mounted curved boomerang blade -->
        <path d="M46 6 C64 6 75 14 75 22 C75 30 64 38 46 38 C56 32 61 27 61 22 C61 17 56 12 46 6 Z"
          fill="url(#bodyG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M54 11 C64 13 69 17 69 22 C69 27 64 31 54 33" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.7" stroke-linecap="round"/>`
      );
    case 'freeze_ray':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Dual liquid-nitrogen canisters -->
        <rect x="20" y="9" width="24" height="11" rx="5" fill="url(#glowG)" stroke="${outline}" stroke-width="2"/>
        <rect x="20" y="24" width="24" height="11" rx="5" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <line x1="25" y1="13" x2="39" y2="13" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
        <!-- Cryo barrel & frost emitter prongs -->
        <rect x="42" y="15" width="24" height="14" rx="2" fill="url(#steelG)" stroke="${outline}" stroke-width="2.2"/>
        <polygon points="64,11 77,15 66,20" fill="url(#glowG)" stroke="${outline}" stroke-width="1.8"/>
        <polygon points="64,33 77,29 66,24" fill="url(#glowG)" stroke="${outline}" stroke-width="1.8"/>
        <circle cx="71" cy="22" r="4" fill="#ffffff" stroke="${cMid}" stroke-width="1.8"/>`
      );
    case 'gravity_well':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <path d="M18 15 L52 12 L52 32 L18 29 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2.3"/>
        <rect x="25" y="17" width="20" height="10" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="1.6"/>
        <!-- Magnetic containment prongs cradling singularity -->
        <path d="M51 12 L68 9 L72 15 M51 32 L68 35 L72 29" fill="none" stroke="url(#steelG)" stroke-width="3.6" stroke-linecap="round"/>
        <ellipse cx="66" cy="22" rx="9" ry="12" fill="none" stroke="url(#glowG)" stroke-width="2.2"/>
        <circle cx="66" cy="22" r="6.5" fill="#1e1033" stroke="${tLight}" stroke-width="2"/>
        <circle cx="66" cy="22" r="3" fill="${cMid}"/>`
      );
    case 'air_strike':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Compact radar dish & flare designator -->
        <path d="M23 13 C23 6 33 5 37 13 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="1.8"/>
        <line x1="30" y1="8" x2="34" y2="4" stroke="${tLight}" stroke-width="2" stroke-linecap="round"/>
        <rect x="18" y="13" width="46" height="18" rx="4" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.3"/>
        <rect x="24" y="17" width="16" height="10" rx="2" fill="#1e293b" stroke="${outline}" stroke-width="1.5"/>
        <circle cx="32" cy="22" r="3.2" fill="url(#glowG)"/>
        <rect x="62" y="14" width="12" height="16" rx="2.5" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="74" cy="22" r="3.4" fill="#fef08a" stroke="${cMid}" stroke-width="1.6"/>`
      );
    case 'oil_canister':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Pressurized crude drum tank -->
        <rect x="20" y="9" width="28" height="25" rx="6" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.3"/>
        <polygon points="34,13 41,21 34,29 27,21" fill="#facc15" stroke="${outline}" stroke-width="1.6"/>
        <path d="M34 17 C36 20 36.5 22 34 24.5 C31.5 22 32 20 34 17 Z" fill="#0f172a"/>
        <!-- Heavy nozzle & dripping crude -->
        <path d="M48 16 L71 14 L74 28 L48 27 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2.2"/>
        <path d="M70 28 C70 28 73 33 73 35.5 A3 3 0 0 1 67 35.5 C67 33 70 28 70 28 Z" fill="#1e293b" stroke="${outline}" stroke-width="1.4"/>`
      );
    case 'tesla_coil':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <rect x="18" y="14" width="24" height="16" rx="3" fill="url(#steelG)" stroke="${outline}" stroke-width="2.2"/>
        <rect x="23" y="17" width="14" height="10" rx="2" fill="url(#bodyG)" stroke="${outline}" stroke-width="1.5"/>
        <!-- Copper Tesla rings -->
        <rect x="42" y="10" width="7" height="24" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="52" y="12" width="7" height="20" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="62" y="14" width="6" height="16" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <!-- Crackling electric prongs -->
        <path d="M68 17 L76 13 L73 22 L77 28 L68 27" fill="none" stroke="url(#glowG)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="72" cy="22" r="3.4" fill="#ffffff" stroke="${cMid}" stroke-width="1.6"/>`
      );
    case 'scatter_cannon':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Triple-barrel fanned blunderbuss -->
        <rect x="19" y="10" width="46" height="8" rx="3" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>
        <rect x="19" y="18" width="52" height="8" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="19" y="26" width="46" height="8" rx="3" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>
        <!-- Brass binding straps -->
        <rect x="28" y="9" width="8" height="26" rx="2" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="52" y="9" width="8" height="26" rx="2" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <path d="M68 15 L75 12 L75 32 L68 29 Z" fill="url(#glowG)" stroke="${outline}" stroke-width="1.8"/>`
      );
    case 'ricochet_disc':
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Slotted industrial launcher -->
        <path d="M18 13 L60 12 L63 32 L18 31 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2.3"/>
        <rect x="24" y="16" width="28" height="12" rx="3" fill="url(#bodyG)" stroke="${outline}" stroke-width="1.8"/>
        <!-- Protruding spinning saw disc -->
        <circle cx="65" cy="22" r="11" fill="url(#glowG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="65" cy="22" r="5.2" fill="url(#bodyG)" stroke="${outline}" stroke-width="1.6"/>
        <circle cx="65" cy="22" r="2" fill="#ffffff"/>
        <path d="M65 9 L68 13 M77 17 L73 20 M75 31 L71 27 M58 32 L60 28" stroke="${outline}" stroke-width="2" stroke-linecap="round"/>`
      );
    case 'gravity_mortar':
    default:
      return svgWrap(
        80,
        44,
        `${defs}${stock}
        <!-- Heavy seismic howitzer -->
        <path d="M16 11 L65 8 L73 14 L73 30 L65 36 L16 33 Z" fill="url(#steelG)" stroke="${outline}" stroke-width="2.5"/>
        <!-- Recoil spring ribs -->
        <rect x="24" y="10" width="9" height="24" rx="2.5" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="37" y="10" width="9" height="24" rx="2.5" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <rect x="50" y="9" width="11" height="26" rx="2.5" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <ellipse cx="72" cy="22" rx="4" ry="11" fill="url(#glowG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="72" cy="22" r="3" fill="#ffffff"/>`
      );
  }
}

function svgWeaponSkin(
  skinId: 'wskin_neon_pulse' | 'wskin_molten_core' | 'wskin_glacial_prism' | 'wskin_gilded_royal'
): string {
  const themes = {
    wskin_neon_pulse: {
      bodyLight: '#334155',
      bodyMid: '#1e293b',
      bodyDark: '#090d16',
      trimLight: '#67e8f9',
      trimMid: '#06b6d4',
      trimDark: '#0e7490',
      glow: '#e879f9',
    },
    wskin_molten_core: {
      bodyLight: '#574642',
      bodyMid: '#291e1b',
      bodyDark: '#120a09',
      trimLight: '#fde047',
      trimMid: '#f97316',
      trimDark: '#9a3412',
      glow: '#ef4444',
    },
    wskin_glacial_prism: {
      bodyLight: '#f1f5f9',
      bodyMid: '#94a3b8',
      bodyDark: '#334155',
      trimLight: '#e0f2fe',
      trimMid: '#38bdf8',
      trimDark: '#0369a1',
      glow: '#bae6fd',
    },
    wskin_gilded_royal: {
      bodyLight: '#fef08a',
      bodyMid: '#eab308',
      bodyDark: '#854d0e',
      trimLight: '#ffffff',
      trimMid: '#f43f5e',
      trimDark: '#881337',
      glow: '#fde047',
    },
  };
  const t = themes[skinId];
  const outline = '#0f1420';

  return svgWrap(
    80,
    44,
    `<defs>
      <linearGradient id="bG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${t.bodyLight}"/>
        <stop offset="50%" stop-color="${t.bodyMid}"/>
        <stop offset="100%" stop-color="${t.bodyDark}"/>
      </linearGradient>
      <linearGradient id="trG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${t.trimLight}"/>
        <stop offset="50%" stop-color="${t.trimMid}"/>
        <stop offset="100%" stop-color="${t.trimDark}"/>
      </linearGradient>
      <radialGradient id="glG" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="50%" stop-color="${t.trimLight}"/>
        <stop offset="100%" stop-color="${t.glow}"/>
      </radialGradient>
    </defs>
    <!-- Ergonomic premium stock & grip -->
    <path d="M5 23 L21 19 L25 32 L13 38 L6 34 Z" fill="url(#bG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M22 28 L30 28 L28 38 L21 37 Z" fill="url(#trG)" stroke="${outline}" stroke-width="2"/>
    <!-- Sculpted heavy receiver -->
    <path d="M18 13 L64 10 L75 16 L75 28 L64 34 L18 31 Z" fill="url(#bG)" stroke="${outline}" stroke-width="2.5" stroke-linejoin="round"/>
    <!-- Decorative upper holographic sight / crest -->
    <path d="M26 12 L34 6 L48 6 L54 11 Z" fill="url(#trG)" stroke="${outline}" stroke-width="2"/>
    <!-- Glowing energy core & vent strips -->
    <rect x="24" y="18" width="26" height="8" rx="3" fill="url(#glG)" stroke="${outline}" stroke-width="1.6"/>
    <rect x="54" y="13" width="6" height="18" rx="2" fill="url(#trG)" stroke="${outline}" stroke-width="1.8"/>
    <rect x="63" y="12" width="6" height="20" rx="2" fill="url(#trG)" stroke="${outline}" stroke-width="1.8"/>
    <!-- Muzzle emitter glow -->
    <ellipse cx="74" cy="22" rx="3.2" ry="8.5" fill="url(#glG)" stroke="${outline}" stroke-width="1.6"/>
    <line x1="22" y1="15.5" x2="60" y2="14" stroke="#ffffff" stroke-width="1.6" opacity="0.55" stroke-linecap="round"/>`
  );
}

function svgProjectile(w: WeaponConfig): string {
  const cLight = shadeHex(w.color, 0.35);
  const cMid = w.color;
  const cDark = shadeHex(w.color, -0.45);
  const tLight = w.trailColor;
  const outline = '#121826';

  const defs = `<defs>
    <radialGradient id="coreG" cx="38%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="35%" stop-color="${tLight}"/>
      <stop offset="72%" stop-color="${cMid}"/>
      <stop offset="100%" stop-color="${cDark}"/>
    </radialGradient>
    <linearGradient id="metalG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e2e8f0"/>
      <stop offset="50%" stop-color="#64748b"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="accentG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${cLight}"/>
      <stop offset="55%" stop-color="${cMid}"/>
      <stop offset="100%" stop-color="${cDark}"/>
    </linearGradient>
  </defs>`;

  switch (w.id) {
    case 'mortar':
      return svgWrap(
        40,
        40,
        `${defs}
        <path d="M4 20 L13 13 L11 20 L13 27 Z" fill="url(#coreG)"/>
        <path d="M11 13 L26 11 C33 11 37 15 37 20 C37 25 33 29 26 29 L11 27 Z" fill="url(#metalG)" stroke="${outline}" stroke-width="2.2"/>
        <rect x="17" y="12" width="6" height="16" fill="url(#accentG)" stroke="${outline}" stroke-width="1.6"/>
        <circle cx="30" cy="18" r="2.2" fill="#ffffff" opacity="0.65"/>`
      );
    case 'cluster_bomb':
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="21" r="13" fill="url(#accentG)" stroke="${outline}" stroke-width="2.3"/>
        <path d="M8 21 L32 21 M20 8 L20 34" stroke="${outline}" stroke-width="2"/>
        <circle cx="20" cy="21" r="5" fill="url(#coreG)" stroke="${outline}" stroke-width="1.6"/>
        <path d="M20 8 L23 4 L27 6" fill="none" stroke="#fde047" stroke-width="2.4" stroke-linecap="round"/>`
      );
    case 'bunker_buster':
      return svgWrap(
        40,
        40,
        `${defs}
        <polygon points="6,14 14,17 14,23 6,26" fill="url(#accentG)" stroke="${outline}" stroke-width="1.8"/>
        <polygon points="12,11 37,20 12,29" fill="url(#metalG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M16 14 L20 26 M22 15.5 L26 24.5 M28 17.5 L30.5 22.5" stroke="url(#coreG)" stroke-width="2.4" stroke-linecap="round"/>`
      );
    case 'boomerang':
      return svgWrap(
        40,
        40,
        `${defs}
        <path d="M7 9 C24 6 34 15 33 32 C26 24 21 20 15 19 C12 16 9 13 7 9 Z" fill="url(#accentG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M12 12 C23 11 29 17 29 27" fill="none" stroke="url(#coreG)" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="22" cy="18" r="3" fill="#ffffff" stroke="${outline}" stroke-width="1.4"/>`
      );
    case 'freeze_ray':
      return svgWrap(
        40,
        40,
        `${defs}
        <polygon points="20,4 27,13 36,20 27,27 20,36 13,27 4,20 13,13" fill="url(#coreG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
        <polygon points="20,10 25,20 20,30 15,20" fill="#ffffff" opacity="0.72"/>
        <circle cx="20" cy="20" r="3.5" fill="${cMid}"/>`
      );
    case 'gravity_well':
      return svgWrap(
        40,
        40,
        `${defs}
        <ellipse cx="20" cy="20" rx="16" ry="7" transform="rotate(-24 20 20)" fill="none" stroke="url(#coreG)" stroke-width="2.8"/>
        <circle cx="20" cy="20" r="10" fill="#170a2b" stroke="${tLight}" stroke-width="2.4"/>
        <circle cx="20" cy="20" r="5.5" fill="url(#accentG)"/>
        <circle cx="17.5" cy="17.5" r="2" fill="#ffffff"/>`
      );
    case 'air_strike':
      return svgWrap(
        40,
        40,
        `${defs}
        <polygon points="5,13 14,17 14,23 5,27" fill="url(#metalG)" stroke="${outline}" stroke-width="1.8"/>
        <path d="M12 14 L28 14 C34 14 37 17 37 20 C37 23 34 26 28 26 L12 26 Z" fill="url(#accentG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="29" cy="20" r="4" fill="url(#coreG)" stroke="${outline}" stroke-width="1.4"/>
        <line x1="17" y1="14" x2="17" y2="26" stroke="#ffffff" stroke-width="2"/>`
      );
    case 'oil_canister':
      return svgWrap(
        40,
        40,
        `${defs}
        <rect x="9" y="10" width="22" height="20" rx="5" fill="url(#metalG)" stroke="${outline}" stroke-width="2.2"/>
        <polygon points="20,13 26,20 20,27 14,20" fill="#facc15" stroke="${outline}" stroke-width="1.5"/>
        <circle cx="20" cy="20" r="2.6" fill="#0f172a"/>
        <path d="M29 26 C32 29 33 32 30 34 C27 32 27.5 29 29 26 Z" fill="#1e293b" stroke="${outline}" stroke-width="1.3"/>`
      );
    case 'tesla_coil':
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="20" r="13" fill="url(#coreG)" opacity="0.88"/>
        <path d="M6 16 L14 19 L11 25 L20 20 L27 27 L25 18 L34 14" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="20" cy="20" r="7.5" fill="url(#coreG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="18" cy="18" r="2.5" fill="#ffffff"/>`
      );
    case 'scatter_cannon':
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="20" r="12.5" fill="url(#accentG)" stroke="${outline}" stroke-width="2.3"/>
        <path d="M10 15 Q20 20 30 15" fill="none" stroke="#fde047" stroke-width="2.4"/>
        <circle cx="16" cy="15" r="3.4" fill="#ffffff" opacity="0.55"/>
        <circle cx="25" cy="25" r="2" fill="${cDark}"/>`
      );
    case 'ricochet_disc':
      return svgWrap(
        40,
        40,
        `${defs}
        <polygon points="20,3 24,10 32,7 30,15 37,20 30,25 32,33 24,30 20,37 16,30 8,33 10,25 3,20 10,15 8,7 16,10"
          fill="url(#coreG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="20" cy="20" r="8" fill="url(#accentG)" stroke="${outline}" stroke-width="1.8"/>
        <circle cx="20" cy="20" r="3.2" fill="#ffffff"/>`
      );
    case 'gravity_mortar':
    default:
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="20" r="13" fill="url(#metalG)" stroke="${outline}" stroke-width="2.3"/>
        <path d="M12 14 L20 20 L28 13 M14 27 L20 20 L27 28" stroke="url(#coreG)" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="20" cy="20" r="5" fill="url(#coreG)" stroke="${outline}" stroke-width="1.6"/>`
      );
  }
}

function svgPaperPlane(): string {
  return svgWrap(
    48,
    32,
    `<defs>
      <linearGradient id="topWing" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="55%" stop-color="#e0f2fe"/>
        <stop offset="100%" stop-color="#93c5fd"/>
      </linearGradient>
      <linearGradient id="midFold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#93c5fd"/>
        <stop offset="100%" stop-color="#3b82f6"/>
      </linearGradient>
      <linearGradient id="lowWing" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#dbeafe"/>
        <stop offset="100%" stop-color="#60a5fa"/>
      </linearGradient>
    </defs>
    <!-- Teleport rune shimmer behind tail -->
    <path d="M3 16 L12 13 L10 19 Z" fill="#38bdf8" opacity="0.65"/>
    <!-- Upper wing -->
    <polygon points="4,10 45,15 13,18" fill="url(#topWing)" stroke="#1e293b" stroke-width="2" stroke-linejoin="round"/>
    <!-- Inner shadowed crease -->
    <polygon points="13,18 45,15 16,27" fill="url(#midFold)" stroke="#1e293b" stroke-width="1.8" stroke-linejoin="round"/>
    <!-- Lower wing -->
    <polygon points="16,27 24,21 45,15 10,25" fill="url(#lowWing)" stroke="#1e293b" stroke-width="2" stroke-linejoin="round"/>
    <!-- Accent squadron stripe -->
    <path d="M16 14 L34 15.5" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round"/>`
  );
}

// ============================================================================
// 3. MAPS: 3 PARALLAX LAYERS + 3 TILEABLE TERRAIN TEXTURES + 4 SHARED TEXTURES
// ============================================================================

function svgMapBgFar(map: MapConfig): string {
  const rng = mulberry32(hashString(`${map.id}_far`));
  const p = map.palette;
  const skyMid = mixHex(p.skyTop, p.skyBottom, 0.52);

  let extraDefs = '';
  let celestial = '';
  let mountains = '';

  if (map.theme === 'sky') {
    extraDefs = `
      <radialGradient id="sunHalo" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.95"/>
        <stop offset="35%" stop-color="#fde047" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#fde047" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="farIsle" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${mixHex(p.stoneLight, p.skyBottom, 0.35)}"/>
        <stop offset="55%" stop-color="${mixHex(p.stoneDark, p.skyBottom, 0.4)}"/>
        <stop offset="100%" stop-color="${mixHex(p.bedrock, p.skyBottom, 0.45)}"/>
      </linearGradient>`;
    celestial = `
      <circle cx="515" cy="84" r="78" fill="url(#sunHalo)"/>
      <circle cx="515" cy="84" r="26" fill="#fef9c3" opacity="0.92"/>
      <!-- Sculpted layered cumulus clouds -->
      <path d="M55 112 C55 98 76 92 92 98 C102 82 132 80 148 94 C168 88 196 96 196 112 Z" fill="#ffffff" opacity="0.28"/>
      <path d="M72 112 C72 103 88 99 102 103 C112 92 136 91 149 101 C164 98 182 103 182 112 Z" fill="#e0f2fe" opacity="0.3"/>
      <path d="M350 144 C350 132 370 126 385 131 C396 116 426 116 440 129 C458 124 480 132 480 144 Z" fill="#ffffff" opacity="0.24"/>`;
    mountains = `
      <!-- Distant jagged floating sky-spires -->
      <path d="M62 214 Q118 196 176 216 L160 236 L146 274 L126 254 L114 292 L95 256 L78 242 Z" fill="url(#farIsle)" opacity="0.72"/>
      <path d="M64 214 Q118 198 174 216 Q118 224 64 214 Z" fill="${mixHex(p.soilTop, p.skyBottom, 0.28)}" opacity="0.82"/>
      <path d="M122 218 L126 218 L125 360 L121 360 Z" fill="#bae6fd" opacity="0.28"/>
      <path d="M424 186 Q494 162 568 188 L548 216 L526 266 L502 238 L484 278 L462 238 L442 218 Z" fill="url(#farIsle)" opacity="0.7"/>
      <path d="M428 185 Q494 166 564 187 Q494 198 428 185 Z" fill="${mixHex(p.soilTop, p.skyBottom, 0.25)}" opacity="0.84"/>`;
  } else if (map.theme === 'citadel') {
    extraDefs = `
      <radialGradient id="moonHalo" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.9"/>
        <stop offset="40%" stop-color="#7dd3fc" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#7dd3fc" stop-opacity="0"/>
      </radialGradient>`;
    celestial = `
      <circle cx="145" cy="78" r="68" fill="url(#moonHalo)"/>
      <circle cx="145" cy="78" r="24" fill="#e0f2fe" opacity="0.92"/>
      <circle cx="154" cy="72" r="20" fill="${p.skyTop}" opacity="0.22"/>`;
    mountains = `
      <polygon points="0,360 0,255 95,165 190,240 290,145 405,235 520,155 640,245 640,360" fill="${mixHex(p.skyBottom, p.stoneDark, 0.55)}" opacity="0.8"/>
      <polygon points="95,165 128,196 105,192 84,202" fill="#e2e8f0" opacity="0.72"/>
      <polygon points="290,145 328,178 302,174 268,186" fill="#e2e8f0" opacity="0.76"/>
      <polygon points="520,155 554,188 528,182 496,192" fill="#e2e8f0" opacity="0.7"/>`;
  } else if (map.theme === 'cavern') {
    extraDefs = `
      <radialGradient id="magmaGlow" cx="50%" cy="100%" r="72%">
        <stop offset="0%" stop-color="#fb923c" stop-opacity="0.76"/>
        <stop offset="48%" stop-color="#b91c1c" stop-opacity="0.36"/>
        <stop offset="100%" stop-color="#240b18" stop-opacity="0"/>
      </radialGradient>`;
    celestial = `<rect x="0" y="120" width="640" height="240" fill="url(#magmaGlow)"/>`;
    mountains = `
      <polygon points="0,0 640,0 640,72 560,128 495,55 410,140 340,68 245,132 155,58 75,118 0,68" fill="#180710" opacity="0.9"/>
      <polygon points="0,360 0,270 120,210 230,275 350,205 480,265 640,215 640,360" fill="#2c1016" opacity="0.85"/>`;
  } else if (map.theme === 'canyon') {
    extraDefs = `
      <radialGradient id="canyonSun" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.92"/>
        <stop offset="45%" stop-color="#fb923c" stop-opacity="0.42"/>
        <stop offset="100%" stop-color="#fb923c" stop-opacity="0"/>
      </radialGradient>`;
    celestial = `
      <circle cx="320" cy="185" r="105" fill="url(#canyonSun)"/>
      <circle cx="320" cy="185" r="42" fill="#fed7aa" opacity="0.9"/>`;
    mountains = `
      <polygon points="0,360 0,210 110,210 140,255 245,255 275,220 370,220 395,260 495,260 530,195 640,195 640,360"
        fill="${mixHex(p.skyBottom, p.soilDeep, 0.54)}" opacity="0.85"/>`;
  } else {
    extraDefs = `
      <radialGradient id="fortMoon" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.8"/>
        <stop offset="45%" stop-color="#38bdf8" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
      </radialGradient>`;
    celestial = `
      <circle cx="490" cy="92" r="76" fill="url(#fortMoon)"/>
      <circle cx="490" cy="92" r="22" fill="#e0f2fe" opacity="0.82"/>
      <polygon points="110,360 185,40 245,40 155,360" fill="#7dd3fc" opacity="0.1"/>
      <polygon points="440,360 365,30 415,30 490,360" fill="#7dd3fc" opacity="0.1"/>`;
    mountains = `
      <polygon points="0,360 0,245 75,245 75,205 125,205 125,245 220,245 220,180 285,180 285,235 415,235 415,190 480,190 480,240 570,240 570,210 640,210 640,360"
        fill="${mixHex(p.skyBottom, p.bedrock, 0.58)}" opacity="0.78"/>`;
  }

  let stars = '';
  for (let i = 0; i < 30; i++) {
    const sx = Math.round(rng() * 640);
    const sy = Math.round(rng() * 170);
    const sr = (0.8 + rng() * 1.6).toFixed(1);
    const op = (0.25 + rng() * 0.6).toFixed(2);
    stars += `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="#ffffff" opacity="${op}"/>`;
  }

  return svgWrap(
    640,
    360,
    `<defs>
      <linearGradient id="skyG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${p.skyTop}"/>
        <stop offset="56%" stop-color="${skyMid}"/>
        <stop offset="100%" stop-color="${p.skyBottom}"/>
      </linearGradient>
      ${extraDefs}
    </defs>
    <rect x="0" y="0" width="640" height="360" fill="url(#skyG)"/>
    ${stars}
    ${celestial}
    ${mountains}`
  );
}

function svgMapBgMid(map: MapConfig): string {
  const p = map.palette;
  const dark = mixHex(p.stoneDark, p.bedrock, 0.45);
  const light = mixHex(p.stoneLight, p.skyBottom, 0.25);

  let shapes = '';
  if (map.theme === 'sky') {
    shapes = `
      <!-- Mid jagged floating islands with glowing waterfalls -->
      <path d="M178 232 Q255 210 332 236 L312 268 L294 316 L268 286 L252 332 L232 288 L208 310 L194 266 Z" fill="url(#midRock)"/>
      <path d="M182 232 Q255 213 328 235 Q255 247 182 232 Z" fill="${p.soilTop}"/>
      <rect x="251" y="236" width="13" height="124" fill="#7dd3fc" opacity="0.6"/>
      <rect x="255" y="236" width="4" height="124" fill="#e0f2fe" opacity="0.78"/>
      <path d="M505 244 Q574 222 638 248 L620 282 L602 324 L576 296 L558 334 L536 296 L518 274 Z" fill="url(#midRock)"/>
      <path d="M510 244 Q574 226 634 247 Q574 259 510 244 Z" fill="${p.soilTop}"/>
      <path d="M10 302 C10 286 38 280 58 287 C72 270 112 270 132 286 C158 280 186 288 186 302 Z" fill="#ffffff" opacity="0.32"/>
      <path d="M340 318 C340 302 372 296 396 303 C414 284 462 284 486 302 C516 296 548 304 548 318 Z" fill="#e0f2fe" opacity="0.28"/>`;
  } else if (map.theme === 'citadel') {
    shapes = `
      <!-- Mid fortress towers & alpine ridge -->
      <path d="M0 360 L0 278 L120 235 L260 282 L410 242 L540 275 L640 232 L640 360 Z" fill="url(#midRock)"/>
      <rect x="92" y="168" width="42" height="105" fill="${dark}"/>
      <polygon points="86,168 113,134 140,168" fill="${light}"/>
      <rect x="108" y="186" width="10" height="16" rx="4" fill="#fde047" opacity="0.78"/>
      <rect x="496" y="176" width="44" height="104" fill="${dark}"/>
      <polygon points="490,176 518,140 546,176" fill="${light}"/>
      <rect x="513" y="196" width="10" height="16" rx="4" fill="#fde047" opacity="0.78"/>`;
  } else if (map.theme === 'cavern') {
    shapes = `
      <!-- Massive subterranean pillars & magma falls -->
      <path d="M85 0 L132 0 L118 360 L72 360 Z" fill="url(#midRock)"/>
      <path d="M475 0 L535 0 L548 360 L488 360 Z" fill="url(#midRock)"/>
      <path d="M260 360 C270 250 370 250 380 360 Z" fill="${dark}"/>
      <path d="M100 60 L108 360" stroke="#fb923c" stroke-width="5" opacity="0.72"/>
      <path d="M510 85 L516 360" stroke="#fde047" stroke-width="4" opacity="0.62"/>`;
  } else if (map.theme === 'canyon') {
    shapes = `
      <!-- Layered sandstone mesas & suspension cables -->
      <path d="M0 360 L0 235 L155 235 L185 288 L465 288 L495 225 L640 225 L640 360 Z" fill="url(#midRock)"/>
      <path d="M0 265 L165 265 M482 256 L640 256" stroke="${p.soilTop}" stroke-width="6" opacity="0.55"/>
      <path d="M150 236 Q325 298 500 228" fill="none" stroke="${p.bedrock}" stroke-width="3" opacity="0.65"/>`;
  } else {
    shapes = `
      <!-- Industrial bastion cranes & ramparts -->
      <path d="M0 360 L0 260 L180 260 L210 225 L430 225 L460 260 L640 260 L640 360 Z" fill="url(#midRock)"/>
      <rect x="64" y="175" width="24" height="90" fill="${dark}"/>
      <rect x="540" y="168" width="28" height="96" fill="${dark}"/>
      <path d="M76 175 L152 145 L152 210" fill="none" stroke="${light}" stroke-width="3.2"/>
      <circle cx="152" cy="212" r="5" fill="#f59e0b"/>
      <rect x="260" y="236" width="18" height="10" fill="#38bdf8" opacity="0.7"/>
      <rect x="305" y="236" width="18" height="10" fill="#38bdf8" opacity="0.7"/>
      <rect x="350" y="236" width="18" height="10" fill="#38bdf8" opacity="0.7"/>`;
  }

  return svgWrap(
    640,
    360,
    `<defs>
      <linearGradient id="midRock" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${light}"/>
        <stop offset="55%" stop-color="${p.stoneDark}"/>
        <stop offset="100%" stop-color="${dark}"/>
      </linearGradient>
    </defs>
    ${shapes}`
  );
}

function svgMapBgNear(map: MapConfig): string {
  const p = map.palette;
  const nearDark = shadeHex(p.bedrock, -0.15);
  const nearRim = mixHex(p.stoneLight, p.soilTop, 0.35);

  let details = '';
  if (map.theme === 'sky') {
    details = `
      <ellipse cx="110" cy="338" rx="145" ry="26" fill="#ffffff" opacity="0.38"/>
      <ellipse cx="345" cy="346" rx="165" ry="24" fill="#e0f2fe" opacity="0.34"/>
      <ellipse cx="560" cy="336" rx="125" ry="25" fill="#ffffff" opacity="0.38"/>
      <path d="M0 360 L0 315 Q38 300 72 332 L72 360 Z" fill="url(#nearG)"/>
      <path d="M565 360 L585 322 Q615 304 640 316 L640 360 Z" fill="url(#nearG)"/>`;
  } else if (map.theme === 'citadel') {
    details = `
      <path d="M0 360 L0 302 L38 302 L38 320 L74 320 L74 302 L112 302 L112 360 Z" fill="url(#nearG)"/>
      <path d="M528 360 L528 302 L566 302 L566 320 L602 320 L602 302 L640 302 L640 360 Z" fill="url(#nearG)"/>
      <ellipse cx="320" cy="346" rx="220" ry="18" fill="#bae6fd" opacity="0.28"/>`;
  } else if (map.theme === 'cavern') {
    details = `
      <polygon points="0,360 0,295 45,330 85,278 128,360" fill="url(#nearG)"/>
      <polygon points="512,360 558,284 598,328 640,292 640,360" fill="url(#nearG)"/>
      <ellipse cx="320" cy="355" rx="210" ry="14" fill="#fb923c" opacity="0.45"/>
      <ellipse cx="320" cy="356" rx="140" ry="8" fill="#fde047" opacity="0.52"/>`;
  } else if (map.theme === 'canyon') {
    details = `
      <polygon points="0,360 0,285 62,315 110,360" fill="url(#nearG)"/>
      <polygon points="535,360 582,310 640,282 640,360" fill="url(#nearG)"/>
      <ellipse cx="320" cy="346" rx="240" ry="18" fill="#fed7aa" opacity="0.26"/>`;
  } else {
    details = `
      <path d="M0 360 L0 290 L88 332 L88 360 Z" fill="url(#nearG)"/>
      <path d="M552 360 L552 332 L640 290 L640 360 Z" fill="url(#nearG)"/>
      <line x1="0" y1="304" x2="88" y2="346" stroke="${nearRim}" stroke-width="3"/>
      <line x1="640" y1="304" x2="552" y2="346" stroke="${nearRim}" stroke-width="3"/>
      <ellipse cx="320" cy="348" rx="200" ry="15" fill="#38bdf8" opacity="0.24"/>`;
  }

  return svgWrap(
    640,
    360,
    `<defs>
      <linearGradient id="nearG" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${nearRim}"/>
        <stop offset="45%" stop-color="${p.bedrock}"/>
        <stop offset="100%" stop-color="${nearDark}"/>
      </linearGradient>
    </defs>
    ${details}`
  );
}

function wrapOffsets(x: number, y: number, r: number, size: number): Array<[number, number]> {
  const xs = [x];
  const ys = [y];
  if (x - r < 0) xs.push(x + size);
  if (x + r > size) xs.push(x - size);
  if (y - r < 0) ys.push(y + size);
  if (y + r > size) ys.push(y - size);
  const out: Array<[number, number]> = [];
  for (const ox of xs) {
    for (const oy of ys) {
      out.push([ox, oy]);
    }
  }
  return out;
}

function svgTerrainSoil(map: MapConfig): string {
  const rng = mulberry32(hashString(`${map.id}_soil`));
  const base = map.palette.soilDeep;
  const top = map.palette.soilTop;
  const dark = shadeHex(base, -0.35);
  const light = mixHex(base, top, 0.45);
  const size = 128;

  let strata = '';
  for (let i = 0; i < 6; i++) {
    const y = i * 22 + 8;
    const col = i % 2 === 0 ? shadeHex(base, 0.12) : shadeHex(base, -0.15);
    strata += `<path d="M0 ${y} Q32 ${y + 6} 64 ${y} T128 ${y} L128 ${y + 11} Q96 ${y + 16} 64 ${y + 11} T0 ${y + 11} Z" fill="${col}" opacity="0.48"/>`;
  }

  let pebbles = '';
  for (let i = 0; i < 36; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 2.5 + rng() * 6.5;
    const ry = 2 + rng() * 4.5;
    const tone = rng();
    const fill = tone < 0.33 ? dark : tone < 0.7 ? light : top;
    const op = (0.35 + rng() * 0.45).toFixed(2);
    for (const [ox, oy] of wrapOffsets(x, y, Math.max(rx, ry) + 2, size)) {
      pebbles += `<ellipse cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${fill}" opacity="${op}"/>`;
    }
  }

  return svgWrap(
    size,
    size,
    `<defs>
      <linearGradient id="soilG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${shadeHex(base, 0.15)}"/>
        <stop offset="50%" stop-color="${base}"/>
        <stop offset="100%" stop-color="${dark}"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="128" height="128" fill="url(#soilG)"/>
    ${strata}
    ${pebbles}`
  );
}

function svgTerrainStone(map: MapConfig): string {
  const rng = mulberry32(hashString(`${map.id}_stone`));
  const sLight = map.palette.stoneLight;
  const sDark = map.palette.stoneDark;
  const mortar = shadeHex(sDark, -0.45);
  const size = 128;

  let blocks = '';
  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    for (let c = -1; c <= 2; c++) {
      const x = c * 64 + offset;
      const y = r * rowH;
      const tone = mixHex(sDark, sLight, 0.25 + rng() * 0.65);
      const hi = shadeHex(tone, 0.22);
      const lo = shadeHex(tone, -0.24);
      blocks += `
        <rect x="${x + 2}" y="${y + 2}" width="60" height="${rowH - 4}" rx="3" fill="${tone}" stroke="${mortar}" stroke-width="2"/>
        <path d="M${x + 4} ${y + 4} L${x + 60} ${y + 4} M${x + 4} ${y + 4} L${x + 4} ${y + rowH - 5}" stroke="${hi}" stroke-width="2" opacity="0.55"/>
        <path d="M${x + 4} ${y + rowH - 4} L${x + 60} ${y + rowH - 4} M${x + 60} ${y + 4} L${x + 60} ${y + rowH - 4}" stroke="${lo}" stroke-width="2" opacity="0.55"/>`;
    }
  }

  let speckles = '';
  for (let i = 0; i < 28; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 1.5 + rng() * 3.5;
    const col = rng() > 0.5 ? sLight : mortar;
    for (const [ox, oy] of wrapOffsets(x, y, rad + 1, size)) {
      speckles += `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="${rad.toFixed(1)}" fill="${col}" opacity="0.32"/>`;
    }
  }

  return svgWrap(
    size,
    size,
    `<rect x="0" y="0" width="128" height="128" fill="${mortar}"/>
    ${blocks}
    ${speckles}`
  );
}

function svgTerrainBedrock(map: MapConfig): string {
  const rng = mulberry32(hashString(`${map.id}_bedrock`));
  const base = map.palette.bedrock;
  const hi = shadeHex(base, 0.34);
  const mid = shadeHex(base, 0.14);
  const lo = shadeHex(base, -0.45);
  const size = 128;

  let plates = '';
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      const x = c * 64;
      const y = r * 64;
      plates += `
        <rect x="${x + 2}" y="${y + 2}" width="60" height="60" rx="4" fill="url(#bedG)" stroke="${lo}" stroke-width="2.5"/>
        <line x1="${x + 8}" y1="${y + 56}" x2="${x + 56}" y2="${y + 8}" stroke="${lo}" stroke-width="3" opacity="0.45"/>
        <line x1="${x + 9}" y1="${y + 57}" x2="${x + 57}" y2="${y + 9}" stroke="${hi}" stroke-width="1.3" opacity="0.4"/>
        <circle cx="${x + 10}" cy="${y + 10}" r="2.6" fill="${hi}" stroke="${lo}" stroke-width="1"/>
        <circle cx="${x + 54}" cy="${y + 10}" r="2.6" fill="${hi}" stroke="${lo}" stroke-width="1"/>
        <circle cx="${x + 10}" cy="${y + 54}" r="2.6" fill="${hi}" stroke="${lo}" stroke-width="1"/>
        <circle cx="${x + 54}" cy="${y + 54}" r="2.6" fill="${hi}" stroke="${lo}" stroke-width="1"/>`;
    }
  }

  let facets = '';
  for (let i = 0; i < 18; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 2 + rng() * 5;
    facets += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${mid}" opacity="0.28"/>`;
  }

  return svgWrap(
    size,
    size,
    `<defs>
      <linearGradient id="bedG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${hi}"/>
        <stop offset="45%" stop-color="${base}"/>
        <stop offset="100%" stop-color="${lo}"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="128" height="128" fill="${lo}"/>
    ${plates}
    ${facets}`
  );
}

function svgSharedTexture(kind: 'tex_oil' | 'tex_ice' | 'tex_water' | 'tex_lava'): string {
  const rng = mulberry32(hashString(kind));
  const size = 128;

  if (kind === 'tex_oil') {
    let ripples = '';
    const iridescence = ['#4c1d95', '#0e7490', '#065f46', '#701a75', '#1d4ed8'];
    for (let i = 0; i < 16; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = 10 + rng() * 18;
      const ry = 4 + rng() * 7;
      const col = iridescence[i % iridescence.length];
      for (const [ox, oy] of wrapOffsets(x, y, rx + 2, size)) {
        ripples += `<ellipse cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${col}" opacity="0.34"/>`;
      }
    }
    return svgWrap(
      size,
      size,
      `<defs>
        <linearGradient id="oilG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="50%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#020617"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="128" height="128" fill="url(#oilG)"/>
      ${ripples}
      <path d="M0 32 Q32 22 64 32 T128 32" fill="none" stroke="#94a3b8" stroke-width="2.2" opacity="0.45"/>
      <path d="M0 96 Q32 86 64 96 T128 96" fill="none" stroke="#a855f7" stroke-width="2" opacity="0.42"/>`
    );
  }

  if (kind === 'tex_ice') {
    return svgWrap(
      size,
      size,
      `<defs>
        <linearGradient id="iceG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#e0f2fe"/>
          <stop offset="45%" stop-color="#7dd3fc"/>
          <stop offset="100%" stop-color="#0284c7"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="128" height="128" fill="url(#iceG)"/>
      <polygon points="0,0 56,0 0,56" fill="#ffffff" opacity="0.32"/>
      <polygon points="64,0 128,0 128,64 64,128 0,128 0,64" fill="#bae6fd" opacity="0.28"/>
      <path d="M12 18 L52 44 L86 24 L118 68 M24 98 L62 72 L106 108" fill="none" stroke="#ffffff" stroke-width="2.2" opacity="0.72" stroke-linecap="round"/>
      <path d="M0 64 L44 48 L72 96 L128 64" fill="none" stroke="#0369a1" stroke-width="1.6" opacity="0.4"/>`
    );
  }

  if (kind === 'tex_water') {
    let waves = '';
    for (let i = 0; i < 5; i++) {
      const y = i * 26 + 10;
      waves += `<path d="M0 ${y} Q16 ${y - 7} 32 ${y} T64 ${y} T96 ${y} T128 ${y}" fill="none" stroke="#bae6fd" stroke-width="3" opacity="0.58"/>`;
      waves += `<path d="M0 ${y + 9} Q16 ${y + 3} 32 ${y + 9} T64 ${y + 9} T96 ${y + 9} T128 ${y + 9}" fill="none" stroke="#0369a1" stroke-width="2.5" opacity="0.45"/>`;
    }
    return svgWrap(
      size,
      size,
      `<defs>
        <linearGradient id="watG" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8"/>
          <stop offset="50%" stop-color="#0284c7"/>
          <stop offset="100%" stop-color="#0c4a6e"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="128" height="128" fill="url(#watG)"/>
      ${waves}`
    );
  }

  // tex_lava
  let crusts = '';
  for (let i = 0; i < 14; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 8 + rng() * 14;
    const ry = 6 + rng() * 10;
    for (const [ox, oy] of wrapOffsets(x, y, rx + 2, size)) {
      crusts += `<ellipse cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="#451a03" stroke="#f97316" stroke-width="1.8" opacity="0.72"/>`;
    }
  }
  return svgWrap(
    size,
    size,
    `<defs>
      <linearGradient id="lavG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="45%" stop-color="#f97316"/>
        <stop offset="100%" stop-color="#b91c1c"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="128" height="128" fill="url(#lavG)"/>
    ${crusts}
    <path d="M0 44 Q32 28 64 44 T128 44 M0 102 Q32 88 64 102 T128 102" fill="none" stroke="#fef9c3" stroke-width="3.2" opacity="0.78"/>`
  );
}

// ============================================================================
// 4. PVE BOSS RIG PARTS (6 Assets)
// ============================================================================

function svgBossChassis(): string {
  const outline = '#0f141e';
  return svgWrap(
    160,
    140,
    `<defs>
      <linearGradient id="hullG" x1="15%" y1="0%" x2="85%" y2="100%">
        <stop offset="0%" stop-color="#64748b"/>
        <stop offset="48%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
      <linearGradient id="ironTrim" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fde047"/>
        <stop offset="45%" stop-color="#d97706"/>
        <stop offset="100%" stop-color="#78350f"/>
      </linearGradient>
      <radialGradient id="furnaceG" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="#fef9c3"/>
        <stop offset="45%" stop-color="#f97316"/>
        <stop offset="100%" stop-color="#7f1d1d"/>
      </radialGradient>
    </defs>
    <!-- Twin shoulder exhaust stacks -->
    <rect x="24" y="8" width="18" height="36" rx="4" fill="url(#hullG)" stroke="${outline}" stroke-width="2.6"/>
    <rect x="118" y="8" width="18" height="36" rx="4" fill="url(#hullG)" stroke="${outline}" stroke-width="2.6"/>
    <rect x="22" y="10" width="22" height="7" rx="2" fill="url(#ironTrim)" stroke="${outline}" stroke-width="1.8"/>
    <rect x="116" y="10" width="22" height="7" rx="2" fill="url(#ironTrim)" stroke="${outline}" stroke-width="1.8"/>
    <!-- Heavy armored treads / hover pods -->
    <rect x="14" y="102" width="46" height="28" rx="10" fill="#1e293b" stroke="${outline}" stroke-width="2.8"/>
    <rect x="100" y="102" width="46" height="28" rx="10" fill="#1e293b" stroke="${outline}" stroke-width="2.8"/>
    <circle cx="28" cy="116" r="7.5" fill="url(#ironTrim)" stroke="${outline}" stroke-width="2"/>
    <circle cx="46" cy="116" r="7.5" fill="url(#ironTrim)" stroke="${outline}" stroke-width="2"/>
    <circle cx="114" cy="116" r="7.5" fill="url(#ironTrim)" stroke="${outline}" stroke-width="2"/>
    <circle cx="132" cy="116" r="7.5" fill="url(#ironTrim)" stroke="${outline}" stroke-width="2"/>
    <!-- Main dreadnought armored chassis hull -->
    <path d="M16 48 L36 24 L124 24 L144 48 L148 96 L124 114 L36 114 L12 96 Z"
      fill="url(#hullG)" stroke="${outline}" stroke-width="3" stroke-linejoin="round"/>
    <!-- Upper beveled crown & menacing red visor slit -->
    <path d="M40 28 L120 28 L130 46 L30 46 Z" fill="#1e293b" stroke="${outline}" stroke-width="2.2"/>
    <rect x="46" y="34" width="68" height="9" rx="4" fill="url(#furnaceG)" stroke="${outline}" stroke-width="1.8"/>
    <!-- Central reactor socket housing -->
    <circle cx="80" cy="74" r="27" fill="#0f172a" stroke="url(#ironTrim)" stroke-width="4"/>
    <circle cx="80" cy="74" r="20" fill="url(#furnaceG)" opacity="0.5"/>
    <!-- Hazard chevron trim & armor rivets -->
    <path d="M22 92 L50 92 L46 104 L26 104 Z" fill="#facc15" stroke="${outline}" stroke-width="1.8"/>
    <path d="M110 92 L138 92 L134 104 L114 104 Z" fill="#facc15" stroke="${outline}" stroke-width="1.8"/>
    <line x1="28" y1="92" x2="34" y2="104" stroke="${outline}" stroke-width="3"/>
    <line x1="38" y1="92" x2="44" y2="104" stroke="${outline}" stroke-width="3"/>
    <line x1="116" y1="92" x2="122" y2="104" stroke="${outline}" stroke-width="3"/>
    <line x1="126" y1="92" x2="132" y2="104" stroke="${outline}" stroke-width="3"/>
    <circle cx="28" cy="56" r="2.8" fill="#cbd5e1"/>
    <circle cx="132" cy="56" r="2.8" fill="#cbd5e1"/>
    <circle cx="26" cy="80" r="2.8" fill="#cbd5e1"/>
    <circle cx="134" cy="80" r="2.8" fill="#cbd5e1"/>`
  );
}

function svgBossPlate(cracked: boolean): string {
  const outline = '#0f141e';
  const cracks = cracked
    ? `<path d="M18 8 L28 24 L21 34 L34 49 M28 24 L44 19 M26 30 L11 36" fill="none" stroke="#1c0a05" stroke-width="4" stroke-linecap="round"/>
       <path d="M18 8 L28 24 L21 34 L34 49 M28 24 L44 19" fill="none" stroke="#fb923c" stroke-width="1.8" stroke-linecap="round"/>
       <circle cx="28" cy="24" r="4" fill="#fde047" opacity="0.8"/>`
    : `<path d="M12 14 L44 14" stroke="#ffffff" stroke-width="2.2" opacity="0.4" stroke-linecap="round"/>
       <rect x="17" y="21" width="22" height="14" rx="2" fill="#facc15" stroke="${outline}" stroke-width="1.6"/>
       <line x1="22" y1="21" x2="27" y2="35" stroke="${outline}" stroke-width="2.6"/>
       <line x1="31" y1="21" x2="36" y2="35" stroke="${outline}" stroke-width="2.6"/>`;

  const poly = cracked
    ? '14,7 41,7 50,18 47,43 38,50 15,49 7,38 9,18'
    : '14,6 42,6 50,16 50,40 42,50 14,50 6,40 6,16';

  return svgWrap(
    56,
    56,
    `<defs>
      <linearGradient id="plG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${cracked ? '#64748b' : '#94a3b8'}"/>
        <stop offset="50%" stop-color="${cracked ? '#334155' : '#475569'}"/>
        <stop offset="100%" stop-color="#1e293b"/>
      </linearGradient>
    </defs>
    <polygon points="${poly}" fill="url(#plG)" stroke="${outline}" stroke-width="2.6" stroke-linejoin="round"/>
    <circle cx="15" cy="14" r="2.2" fill="#fde047" stroke="${outline}" stroke-width="1"/>
    <circle cx="41" cy="14" r="2.2" fill="#fde047" stroke="${outline}" stroke-width="1"/>
    <circle cx="15" cy="42" r="2.2" fill="#fde047" stroke="${outline}" stroke-width="1"/>
    <circle cx="41" cy="42" r="2.2" fill="#fde047" stroke="${outline}" stroke-width="1"/>
    ${cracks}`
  );
}

function svgBossCore(): string {
  return svgWrap(
    64,
    64,
    `<defs>
      <radialGradient id="coreGlow" cx="42%" cy="40%" r="60%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="28%" stop-color="#fef08a"/>
        <stop offset="62%" stop-color="#f97316"/>
        <stop offset="100%" stop-color="#991b1b"/>
      </radialGradient>
      <linearGradient id="ringG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fde047"/>
        <stop offset="55%" stop-color="#b45309"/>
        <stop offset="100%" stop-color="#451a03"/>
      </linearGradient>
    </defs>
    <circle cx="32" cy="32" r="27" fill="url(#ringG)" stroke="#0f141e" stroke-width="2.6"/>
    <circle cx="32" cy="32" r="20.5" fill="url(#coreGlow)" stroke="#0f141e" stroke-width="2"/>
    <!-- Energy veins & turbine iris fins -->
    <path d="M18 24 Q32 32 46 24 M18 40 Q32 32 46 40" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.72"/>
    <polygon points="32,6 36,14 28,14" fill="#334155" stroke="#0f141e" stroke-width="1.4"/>
    <polygon points="32,58 36,50 28,50" fill="#334155" stroke="#0f141e" stroke-width="1.4"/>
    <polygon points="6,32 14,36 14,28" fill="#334155" stroke="#0f141e" stroke-width="1.4"/>
    <polygon points="58,32 50,36 50,28" fill="#334155" stroke="#0f141e" stroke-width="1.4"/>
    <circle cx="27" cy="27" r="4.5" fill="#ffffff" opacity="0.65"/>`
  );
}

function svgBossTelegraph(): string {
  return svgWrap(
    128,
    128,
    `<defs>
      <radialGradient id="telG" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fef08a" stop-opacity="0.7"/>
        <stop offset="45%" stop-color="#ef4444" stop-opacity="0.35"/>
        <stop offset="85%" stop-color="#991b1b" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#ef4444" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="64" cy="64" r="58" fill="url(#telG)"/>
    <circle cx="64" cy="64" r="52" fill="none" stroke="#ef4444" stroke-width="4" stroke-dasharray="14 9"/>
    <circle cx="64" cy="64" r="36" fill="none" stroke="#fb923c" stroke-width="2.8" stroke-dasharray="8 6"/>
    <circle cx="64" cy="64" r="14" fill="none" stroke="#fef08a" stroke-width="2.8"/>
    <!-- Directional tactical brackets -->
    <path d="M64 4 L72 18 L56 18 Z M64 124 L72 110 L56 110 Z M4 64 L18 56 L18 72 Z M124 64 L110 56 L110 72 Z"
      fill="#facc15" stroke="#7f1d1d" stroke-width="2" stroke-linejoin="round"/>
    <line x1="64" y1="24" x2="64" y2="48" stroke="#fef08a" stroke-width="2.4"/>
    <line x1="64" y1="80" x2="64" y2="104" stroke="#fef08a" stroke-width="2.4"/>
    <line x1="24" y1="64" x2="48" y2="64" stroke="#fef08a" stroke-width="2.4"/>
    <line x1="80" y1="64" x2="104" y2="64" stroke="#fef08a" stroke-width="2.4"/>`
  );
}

function svgBossMinion(): string {
  const outline = '#101520';
  return svgWrap(
    64,
    64,
    `<defs>
      <linearGradient id="drBody" x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stop-color="#94a3b8"/>
        <stop offset="50%" stop-color="#475569"/>
        <stop offset="100%" stop-color="#1e293b"/>
      </linearGradient>
      <radialGradient id="eyeGlow" cx="40%" cy="38%" r="60%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="35%" stop-color="#fb7185"/>
        <stop offset="75%" stop-color="#ef4444"/>
        <stop offset="100%" stop-color="#7f1d1d"/>
      </radialGradient>
      <linearGradient id="brassG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fde047"/>
        <stop offset="100%" stop-color="#b45309"/>
      </linearGradient>
    </defs>
    <!-- Twin thruster wings -->
    <path d="M5 24 L18 18 L18 38 L7 34 Z" fill="url(#brassG)" stroke="${outline}" stroke-width="2.2"/>
    <path d="M59 24 L46 18 L46 38 L57 34 Z" fill="url(#brassG)" stroke="${outline}" stroke-width="2.2"/>
    <!-- Thruster exhaust flames -->
    <polygon points="8,36 14,36 11,48" fill="#fb923c"/>
    <polygon points="50,36 56,36 53,48" fill="#fb923c"/>
    <!-- Underslung mini-mortar -->
    <rect x="25" y="45" width="14" height="12" rx="3" fill="#334155" stroke="${outline}" stroke-width="2"/>
    <!-- Armored spherical drone shell -->
    <circle cx="32" cy="30" r="19" fill="url(#drBody)" stroke="${outline}" stroke-width="2.6"/>
    <path d="M17 20 Q32 12 47 20" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.35"/>
    <!-- Glowing red cyclops optic -->
    <circle cx="32" cy="30" r="9.5" fill="#0f172a" stroke="url(#brassG)" stroke-width="2.4"/>
    <circle cx="32" cy="30" r="6.4" fill="url(#eyeGlow)"/>
    <circle cx="29.5" cy="27.8" r="2" fill="#ffffff"/>`
  );
}

// ============================================================================
// 5. UI ICONS, CURRENCY, RARITY FRAMES, STORE ICONS & 6 EMOTES
// ============================================================================

function svgItemIcon(
  id:
    | 'icon_paper_plane'
    | 'icon_shield'
    | 'icon_heal'
    | 'icon_wind_reversal'
    | 'icon_digging_charge'
    | 'icon_power_boost'
): string {
  const outline = '#121826';
  const badge = (c1: string, c2: string) => `<defs>
    <radialGradient id="bgG" cx="35%" cy="30%" r="72%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </radialGradient>
  </defs>
  <rect x="3" y="3" width="42" height="42" rx="11" fill="url(#bgG)" stroke="${outline}" stroke-width="2.4"/>
  <rect x="6" y="6" width="36" height="36" rx="8" fill="none" stroke="#ffffff" stroke-width="1.3" opacity="0.32"/>`;

  switch (id) {
    case 'icon_paper_plane':
      return svgWrap(
        48,
        48,
        `${badge('#38bdf8', '#1e3a8a')}
        <path d="M8 31 Q15 27 20 33" fill="none" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
        <polygon points="10,20 39,12 20,27" fill="#ffffff" stroke="${outline}" stroke-width="1.8" stroke-linejoin="round"/>
        <polygon points="20,27 39,12 25,36" fill="#93c5fd" stroke="${outline}" stroke-width="1.8" stroke-linejoin="round"/>
        <polygon points="25,36 28,28 39,12 18,32" fill="#dbeafe" stroke="${outline}" stroke-width="1.6" stroke-linejoin="round"/>`
      );
    case 'icon_shield':
      return svgWrap(
        48,
        48,
        `${badge('#60a5fa', '#1e1b4b')}
        <path d="M24 8 L38 14 L36 28 C35 34 30 38 24 41 C18 38 13 34 12 28 L10 14 Z"
          fill="#38bdf8" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M24 11 L35 16 L33 27 C32 32 28 35 24 38 Z" fill="#0284c7" opacity="0.7"/>
        <polygon points="24,15 28,23 24,31 20,23" fill="#fef08a" stroke="${outline}" stroke-width="1.4"/>`
      );
    case 'icon_heal':
      return svgWrap(
        48,
        48,
        `${badge('#4ade80', '#064e3b')}
        <rect x="10" y="13" width="28" height="24" rx="4" fill="#f8fafc" stroke="${outline}" stroke-width="2.2"/>
        <path d="M18 13 L18 9 L30 9 L30 13" fill="none" stroke="#e2e8f0" stroke-width="2.5"/>
        <rect x="21" y="17" width="6" height="16" rx="1.2" fill="#ef4444"/>
        <rect x="16" y="22" width="16" height="6" rx="1.2" fill="#ef4444"/>
        <circle cx="37" cy="11" r="2.2" fill="#fef08a"/>`
      );
    case 'icon_wind_reversal':
      return svgWrap(
        48,
        48,
        `${badge('#2dd4bf', '#134e4a')}
        <path d="M10 19 Q24 11 36 19" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>
        <polygon points="39,19 31,13 32,24" fill="#fde047" stroke="${outline}" stroke-width="1.5"/>
        <path d="M38 29 Q24 37 12 29" fill="none" stroke="#bae6fd" stroke-width="3.2" stroke-linecap="round"/>
        <polygon points="9,29 17,24 16,35" fill="#fde047" stroke="${outline}" stroke-width="1.5"/>`
      );
    case 'icon_digging_charge':
      return svgWrap(
        48,
        48,
        `${badge('#fbbf24', '#78350f')}
        <polygon points="14,10 34,10 24,39" fill="#94a3b8" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M16 15 L32 19 M18 22 L30 25 M20 29 L28 31" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="13" cy="34" r="3" fill="#fef08a"/>
        <circle cx="35" cy="33" r="2.6" fill="#f97316"/>`
      );
    case 'icon_power_boost':
      return svgWrap(
        48,
        48,
        `${badge('#fb923c', '#7f1d1d')}
        <polygon points="27,7 13,26 23,26 19,41 35,21 25,21" fill="#fef08a" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="26,12 18,24 24,24 22,34 31,22 25,22" fill="#ffffff" opacity="0.72"/>`
      );
  }
}

function svgCurrencyBadge(id: 'ui_gold' | 'ui_gems' | 'ui_bp_badge'): string {
  const outline = '#121826';
  if (id === 'ui_gold') {
    return svgWrap(
      48,
      48,
      `<defs>
        <radialGradient id="coinG" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#fef9c3"/>
          <stop offset="45%" stop-color="#facc15"/>
          <stop offset="85%" stop-color="#ca8a04"/>
          <stop offset="100%" stop-color="#713f12"/>
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="20" fill="url(#coinG)" stroke="${outline}" stroke-width="2.5"/>
      <circle cx="24" cy="24" r="14.5" fill="none" stroke="#fef08a" stroke-width="2" opacity="0.85"/>
      <polygon points="24,13 27,20 34,20.5 28.5,25 30,32 24,28 18,32 19.5,25 14,20.5 21,20"
        fill="#fef9c3" stroke="#92400e" stroke-width="1.5"/>`
    );
  }
  if (id === 'ui_gems') {
    return svgWrap(
      48,
      48,
      `<defs>
        <linearGradient id="gemG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ecfeff"/>
          <stop offset="35%" stop-color="#22d3ee"/>
          <stop offset="75%" stop-color="#6366f1"/>
          <stop offset="100%" stop-color="#c026d3"/>
        </linearGradient>
      </defs>
      <polygon points="14,9 34,9 43,20 24,42 5,20" fill="url(#gemG)" stroke="${outline}" stroke-width="2.4" stroke-linejoin="round"/>
      <polygon points="14,9 34,9 30,20 18,20" fill="#ffffff" opacity="0.52"/>
      <polygon points="18,20 30,20 24,42" fill="#38bdf8" opacity="0.48"/>
      <line x1="5" y1="20" x2="43" y2="20" stroke="#ffffff" stroke-width="1.5" opacity="0.7"/>
      <path d="M36 6 L37.5 9.5 L41 11 L37.5 12.5 L36 16 L34.5 12.5 L31 11 L34.5 9.5 Z" fill="#ffffff"/>`
    );
  }
  return svgWrap(
    48,
    48,
    `<defs>
      <linearGradient id="bpG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="45%" stop-color="#f59e0b"/>
        <stop offset="100%" stop-color="#b45309"/>
      </linearGradient>
      <linearGradient id="bpCore" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#38bdf8"/>
        <stop offset="100%" stop-color="#1d4ed8"/>
      </linearGradient>
    </defs>
    <!-- Wings -->
    <polygon points="3,16 14,14 14,28 5,26" fill="url(#bpG)" stroke="${outline}" stroke-width="1.8"/>
    <polygon points="45,16 34,14 34,28 43,26" fill="url(#bpG)" stroke="${outline}" stroke-width="1.8"/>
    <!-- Royal crest shield -->
    <path d="M24 5 L38 11 L36 30 C35 36 30 40 24 43 C18 40 13 36 12 30 L10 11 Z" fill="url(#bpG)" stroke="${outline}" stroke-width="2.2"/>
    <path d="M24 10 L33 14 L32 28 C31 33 28 36 24 38 C20 36 17 33 16 28 L15 14 Z" fill="url(#bpCore)" stroke="${outline}" stroke-width="1.6"/>
    <polygon points="24,14 26.5,20 32,20.5 27.8,24.5 29,30 24,27 19,30 20.2,24.5 16,20.5 21.5,20" fill="#fef9c3"/>`
  );
}

function svgRarityFrame(tier: 'common' | 'rare' | 'epic' | 'legendary'): string {
  const palettes = {
    common: { c1: '#e2e8f0', c2: '#94a3b8', c3: '#475569', gem: '#cbd5e1', bg: '#1e293b' },
    rare: { c1: '#bae6fd', c2: '#38bdf8', c3: '#0369a1', gem: '#e0f2fe', bg: '#0c2340' },
    epic: { c1: '#f0abfc', c2: '#a855f7', c3: '#6b21a8', gem: '#fae8ff', bg: '#271042' },
    legendary: { c1: '#fef9c3', c2: '#facc15', c3: '#b45309', gem: '#ffffff', bg: '#3b1d06' },
  };
  const p = palettes[tier];
  const crown =
    tier === 'legendary'
      ? `<polygon points="22,8 26,3 32,8 38,3 42,8 40,12 24,12" fill="url(#frG)" stroke="#121826" stroke-width="1.6"/>`
      : tier === 'epic'
        ? `<polygon points="27,5 32,2 37,5 32,11" fill="${p.gem}" stroke="#121826" stroke-width="1.4"/>`
        : '';

  return svgWrap(
    64,
    64,
    `<defs>
      <linearGradient id="frG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.c1}"/>
        <stop offset="50%" stop-color="${p.c2}"/>
        <stop offset="100%" stop-color="${p.c3}"/>
      </linearGradient>
      <radialGradient id="inG" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="${p.c2}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="${p.bg}" stop-opacity="0.88"/>
      </radialGradient>
    </defs>
    <rect x="6" y="6" width="52" height="52" rx="11" fill="url(#inG)" stroke="url(#frG)" stroke-width="5.5"/>
    <rect x="10" y="10" width="44" height="44" rx="7" fill="none" stroke="#121826" stroke-width="1.8"/>
    <circle cx="11" cy="11" r="3.4" fill="${p.gem}" stroke="#121826" stroke-width="1.3"/>
    <circle cx="53" cy="11" r="3.4" fill="${p.gem}" stroke="#121826" stroke-width="1.3"/>
    <circle cx="11" cy="53" r="3.4" fill="${p.gem}" stroke="#121826" stroke-width="1.3"/>
    <circle cx="53" cy="53" r="3.4" fill="${p.gem}" stroke="#121826" stroke-width="1.3"/>
    ${crown}`
  );
}

function svgStoreEffectIcon(
  id:
    | 'ui_trail_standard'
    | 'ui_trail_plasma'
    | 'ui_trail_solar'
    | 'ui_trail_aurora'
    | 'ui_exp_standard'
    | 'ui_exp_cyber'
    | 'ui_exp_frost'
    | 'ui_exp_gold'
): string {
  const outline = '#121826';

  if (id.startsWith('ui_trail_')) {
    const cfg = {
      ui_trail_standard: { c1: '#ffffff', c2: '#cbd5e1', c3: '#64748b', orb: '#f97316', bg: '#1e293b' },
      ui_trail_plasma: { c1: '#ecfeff', c2: '#22d3ee', c3: '#0284c7', orb: '#e879f9', bg: '#082f49' },
      ui_trail_solar: { c1: '#fef9c3', c2: '#fb923c', c3: '#dc2626', orb: '#fde047', bg: '#451a03' },
      ui_trail_aurora: { c1: '#a7f3d0', c2: '#34d399', c3: '#a855f7', orb: '#ffffff', bg: '#1e1b4b' },
    }[id as 'ui_trail_standard' | 'ui_trail_plasma' | 'ui_trail_solar' | 'ui_trail_aurora'];

    return svgWrap(
      64,
      64,
      `<defs>
        <linearGradient id="trG" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${cfg.c3}" stop-opacity="0.35"/>
          <stop offset="55%" stop-color="${cfg.c2}"/>
          <stop offset="100%" stop-color="${cfg.c1}"/>
        </linearGradient>
        <radialGradient id="orbG" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="50%" stop-color="${cfg.orb}"/>
          <stop offset="100%" stop-color="${cfg.c3}"/>
        </radialGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="12" fill="${cfg.bg}" stroke="${cfg.c2}" stroke-width="2.5"/>
      <path d="M10 50 Q22 28 48 16" fill="none" stroke="url(#trG)" stroke-width="11" stroke-linecap="round"/>
      <path d="M12 50 Q24 30 48 16" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.72"/>
      <circle cx="16" cy="43" r="4.5" fill="${cfg.c2}" opacity="0.7"/>
      <circle cx="27" cy="31" r="5" fill="${cfg.c1}" opacity="0.65"/>
      <circle cx="48" cy="16" r="8.5" fill="url(#orbG)" stroke="${outline}" stroke-width="2"/>`
    );
  }

  const expCfg = {
    ui_exp_standard: { c1: '#fef9c3', c2: '#fb923c', c3: '#dc2626', ring: '#fde047', bg: '#2b120b' },
    ui_exp_cyber: { c1: '#ecfeff', c2: '#22d3ee', c3: '#c026d3', ring: '#67e8f9', bg: '#0c1938' },
    ui_exp_frost: { c1: '#ffffff', c2: '#7dd3fc', c3: '#0284c7', ring: '#bae6fd', bg: '#082640' },
    ui_exp_gold: { c1: '#ffffff', c2: '#fde047', c3: '#d97706', ring: '#fef08a', bg: '#2e1a04' },
  }[id as 'ui_exp_standard' | 'ui_exp_cyber' | 'ui_exp_frost' | 'ui_exp_gold'];

  return svgWrap(
    64,
    64,
    `<defs>
      <radialGradient id="exG" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="${expCfg.c1}"/>
        <stop offset="48%" stop-color="${expCfg.c2}"/>
        <stop offset="100%" stop-color="${expCfg.c3}"/>
      </radialGradient>
    </defs>
    <rect x="4" y="4" width="56" height="56" rx="12" fill="${expCfg.bg}" stroke="${expCfg.ring}" stroke-width="2.5"/>
    <circle cx="32" cy="32" r="22" fill="none" stroke="${expCfg.ring}" stroke-width="2.4" stroke-dasharray="6 4"/>
    <polygon points="32,8 37,22 52,16 42,29 56,36 41,40 46,54 32,44 18,54 23,40 8,36 22,29 12,16 27,22"
      fill="url(#exG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="8" fill="#ffffff" opacity="0.88"/>`
  );
}

function svgEmote(id: EmoteId): string {
  const outline = '#121826';

  if (id === 'gg') {
    return svgWrap(
      72,
      72,
      `<defs>
        <radialGradient id="ggBg" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#86efac"/>
          <stop offset="55%" stop-color="#22c55e"/>
          <stop offset="100%" stop-color="#14532d"/>
        </radialGradient>
        <linearGradient id="goldL" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#fef9c3"/>
          <stop offset="55%" stop-color="#facc15"/>
          <stop offset="100%" stop-color="#ca8a04"/>
        </linearGradient>
      </defs>
      <polygon points="36,4 44,14 58,10 56,24 68,32 58,42 62,56 48,56 40,68 32,58 18,62 18,48 6,40 16,30 12,16 26,16"
        fill="url(#ggBg)" stroke="${outline}" stroke-width="2.8" stroke-linejoin="round"/>
      <!-- Vector stylized G G letters (font-free deterministic paths) -->
      <path d="M31 24 C23 22 17 28 17 36 C17 44 23 49 32 47 L32 36 L25 36" fill="none" stroke="${outline}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M31 24 C23 22 17 28 17 36 C17 44 23 49 32 47 L32 36 L25 36" fill="none" stroke="url(#goldL)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M54 24 C46 22 40 28 40 36 C40 44 46 49 55 47 L55 36 L48 36" fill="none" stroke="${outline}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M54 24 C46 22 40 28 40 36 C40 44 46 49 55 47 L55 36 L48 36" fill="none" stroke="url(#goldL)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M58 14 L60 18 L64 20 L60 22 L58 26 L56 22 L52 20 L56 18 Z" fill="#ffffff"/>`
    );
  }

  if (id === 'boom') {
    return svgWrap(
      72,
      72,
      `<defs>
        <radialGradient id="bmG" cx="50%" cy="48%" r="55%">
          <stop offset="0%" stop-color="#fef9c3"/>
          <stop offset="45%" stop-color="#fb923c"/>
          <stop offset="85%" stop-color="#ef4444"/>
          <stop offset="100%" stop-color="#7f1d1d"/>
        </radialGradient>
      </defs>
      <polygon points="36,3 44,18 62,10 53,27 69,36 53,45 62,62 44,54 36,69 28,54 10,62 19,45 3,36 19,27 10,10 28,18"
        fill="url(#bmG)" stroke="${outline}" stroke-width="2.6" stroke-linejoin="round"/>
      <!-- Bold comic bomb & spark exclamation -->
      <circle cx="34" cy="40" r="14" fill="#1e293b" stroke="${outline}" stroke-width="2.4"/>
      <circle cx="29" cy="35" r="4" fill="#64748b"/>
      <rect x="30" y="22" width="8" height="6" rx="1.5" fill="#475569" stroke="${outline}" stroke-width="1.8"/>
      <path d="M35 22 Q41 14 48 18" fill="none" stroke="#fde047" stroke-width="3" stroke-linecap="round"/>
      <polygon points="48,11 51,16 57,16 52,20 54,26 48,22 43,26 45,20 40,16 46,16" fill="#fef08a" stroke="#b91c1c" stroke-width="1.4"/>`
    );
  }

  if (id === 'sweat') {
    return svgWrap(
      72,
      72,
      `<defs>
        <radialGradient id="faceY" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#fef9c3"/>
          <stop offset="58%" stop-color="#facc15"/>
          <stop offset="100%" stop-color="#d97706"/>
        </radialGradient>
        <linearGradient id="dropG" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#e0f2fe"/>
          <stop offset="55%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#0284c7"/>
        </linearGradient>
      </defs>
      <circle cx="35" cy="37" r="28" fill="url(#faceY)" stroke="${outline}" stroke-width="2.8"/>
      <ellipse cx="21" cy="42" rx="5.5" ry="3.2" fill="#fb7185" opacity="0.5"/>
      <ellipse cx="49" cy="42" rx="5.5" ry="3.2" fill="#fb7185" opacity="0.5"/>
      <!-- Worried eyes & brows -->
      <ellipse cx="26" cy="34" rx="4.5" ry="5.5" fill="#ffffff" stroke="${outline}" stroke-width="2"/>
      <circle cx="27" cy="35" r="2.2" fill="${outline}"/>
      <ellipse cx="44" cy="34" rx="4.5" ry="5.5" fill="#ffffff" stroke="${outline}" stroke-width="2"/>
      <circle cx="45" cy="35" r="2.2" fill="${outline}"/>
      <path d="M18 27 Q24 23 30 22 M52 27 Q46 23 40 22" fill="none" stroke="${outline}" stroke-width="2.8" stroke-linecap="round"/>
      <!-- Wavy nervous mouth -->
      <path d="M23 50 Q29 45 35 50 T47 50" fill="none" stroke="${outline}" stroke-width="3" stroke-linecap="round"/>
      <!-- Big gleaming sweat drop -->
      <path d="M58 10 C58 10 66 20 66 25 A8 8 0 0 1 50 25 C50 20 58 10 58 10 Z" fill="url(#dropG)" stroke="${outline}" stroke-width="2.2"/>
      <circle cx="55.5" cy="23.5" r="2.2" fill="#ffffff"/>`
    );
  }

  if (id === 'taunt') {
    return svgWrap(
      72,
      72,
      `<defs>
        <radialGradient id="tauntG" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#fed7aa"/>
          <stop offset="55%" stop-color="#fb923c"/>
          <stop offset="100%" stop-color="#c2410c"/>
        </radialGradient>
      </defs>
      <circle cx="36" cy="36" r="28" fill="url(#tauntG)" stroke="${outline}" stroke-width="2.8"/>
      <!-- Cocky raised brow & wink -->
      <path d="M18 25 Q25 19 32 25" fill="none" stroke="${outline}" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="25" cy="34" rx="4.6" ry="5.2" fill="#ffffff" stroke="${outline}" stroke-width="2"/>
      <circle cx="26.5" cy="34" r="2.4" fill="${outline}"/>
      <circle cx="25.2" cy="32.2" r="1" fill="#ffffff"/>
      <path d="M40 33 L51 30 M40 33 L50 37" fill="none" stroke="${outline}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Smug grin & playful tongue -->
      <path d="M22 45 Q36 56 51 43" fill="none" stroke="${outline}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M38 48 C40 57 49 56 48 46 Z" fill="#fb7185" stroke="${outline}" stroke-width="2"/>
      <path d="M58 12 L60 17 L65 19 L60 21 L58 26 L56 21 L51 19 L56 17 Z" fill="#fef08a" stroke="${outline}" stroke-width="1.3"/>`
    );
  }

  if (id === 'crown') {
    return svgWrap(
      72,
      72,
      `<defs>
        <linearGradient id="crG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fef9c3"/>
          <stop offset="45%" stop-color="#facc15"/>
          <stop offset="100%" stop-color="#b45309"/>
        </linearGradient>
      </defs>
      <g transform="rotate(-7 36 38)">
        <path d="M14 54 L10 22 L25 34 L36 14 L47 34 L62 22 L58 54 Z" fill="url(#crG)" stroke="${outline}" stroke-width="2.8" stroke-linejoin="round"/>
        <rect x="13" y="48" width="46" height="9" rx="3" fill="#b91c1c" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="36" cy="39" r="5" fill="#ef4444" stroke="${outline}" stroke-width="1.8"/>
        <circle cx="22" cy="41" r="3.6" fill="#38bdf8" stroke="${outline}" stroke-width="1.6"/>
        <circle cx="50" cy="41" r="3.6" fill="#38bdf8" stroke="${outline}" stroke-width="1.6"/>
        <circle cx="10" cy="20" r="3.8" fill="#fef08a" stroke="${outline}" stroke-width="1.6"/>
        <circle cx="36" cy="12" r="4.5" fill="#fef08a" stroke="${outline}" stroke-width="1.6"/>
        <circle cx="62" cy="20" r="3.8" fill="#fef08a" stroke="${outline}" stroke-width="1.6"/>
      </g>
      <path d="M58 10 L60 15 L65 17 L60 19 L58 24 L56 19 L51 17 L56 15 Z" fill="#ffffff"/>`
    );
  }

  // freeze
  return svgWrap(
    72,
    72,
    `<defs>
      <linearGradient id="iceBox" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#e0f2fe"/>
        <stop offset="50%" stop-color="#7dd3fc"/>
        <stop offset="100%" stop-color="#0284c7"/>
      </linearGradient>
    </defs>
    <rect x="7" y="7" width="58" height="58" rx="10" fill="url(#iceBox)" stroke="${outline}" stroke-width="2.8"/>
    <polygon points="10,10 38,10 10,38" fill="#ffffff" opacity="0.45"/>
    <!-- Shivering frosted face inside ice cube -->
    <circle cx="36" cy="37" r="20" fill="#bae6fd" stroke="${outline}" stroke-width="2.2"/>
    <circle cx="28" cy="33" r="3.5" fill="#ffffff" stroke="${outline}" stroke-width="1.8"/>
    <circle cx="28" cy="33" r="1.4" fill="${outline}"/>
    <circle cx="44" cy="33" r="3.5" fill="#ffffff" stroke="${outline}" stroke-width="1.8"/>
    <circle cx="44" cy="33" r="1.4" fill="${outline}"/>
    <!-- Chattering teeth -->
    <rect x="26" y="42" width="20" height="8" rx="2.5" fill="#ffffff" stroke="${outline}" stroke-width="2"/>
    <line x1="31" y1="42" x2="31" y2="50" stroke="${outline}" stroke-width="1.5"/>
    <line x1="36" y1="42" x2="36" y2="50" stroke="${outline}" stroke-width="1.5"/>
    <line x1="41" y1="42" x2="41" y2="50" stroke="${outline}" stroke-width="1.5"/>
    <line x1="26" y1="46" x2="46" y2="46" stroke="${outline}" stroke-width="1.5"/>
    <!-- Hanging icicles -->
    <polygon points="14,7 22,7 18,19" fill="#ffffff" stroke="#0369a1" stroke-width="1.3"/>
    <polygon points="50,7 58,7 54,17" fill="#ffffff" stroke="#0369a1" stroke-width="1.3"/>`
  );
}

// ============================================================================
// RASTERIZER & MANIFEST WRITER
// ============================================================================

interface AssetJob {
  id: string;
  relPath: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  category: AssetManifestEntry['category'];
  svg: string;
}

function rasterizeSvgToPng(svg: string, width: number): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    background: 'rgba(0, 0, 0, 0)',
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}

function buildAllAssetJobs(): AssetJob[] {
  const weaponsFile = JSON.parse(
    readFileSync(join(ROOT_DIR, 'config', 'weapons.json'), 'utf-8')
  ) as WeaponsFile;
  const mapsFile = JSON.parse(
    readFileSync(join(ROOT_DIR, 'config', 'maps.json'), 'utf-8')
  ) as MapsFile;

  const jobs: AssetJob[] = [];

  // 1. 4 Character Skins
  const skins: SkinId[] = ['recruit', 'cyber_vanguard', 'volcanic_raider', 'frost_knight'];
  const moods: FaceMood[] = ['neutral', 'aim', 'shocked', 'victory', 'lowhp'];
  for (const skin of skins) {
    const palette = SKIN_PALETTES[skin];
    jobs.push({
      id: `char_${skin}_head`,
      relPath: `visuals/characters/char_${skin}_head.png`,
      width: 64,
      height: 64,
      anchorX: 0.5,
      anchorY: 0.58,
      category: 'character',
      svg: svgCharHead(palette),
    });
    for (const mood of moods) {
      jobs.push({
        id: `char_${skin}_face_${mood}`,
        relPath: `visuals/characters/char_${skin}_face_${mood}.png`,
        width: 64,
        height: 64,
        anchorX: 0.5,
        anchorY: 0.58,
        category: 'character',
        svg: svgCharFace(palette, mood),
      });
    }
    jobs.push(
      {
        id: `char_${skin}_torso`,
        relPath: `visuals/characters/char_${skin}_torso.png`,
        width: 64,
        height: 64,
        anchorX: 0.5,
        anchorY: 0.55,
        category: 'character',
        svg: svgCharTorso(palette),
      },
      {
        id: `char_${skin}_arm_front`,
        relPath: `visuals/characters/char_${skin}_arm_front.png`,
        width: 40,
        height: 40,
        anchorX: 0.35,
        anchorY: 0.35,
        category: 'character',
        svg: svgCharArm(palette, false),
      },
      {
        id: `char_${skin}_arm_back`,
        relPath: `visuals/characters/char_${skin}_arm_back.png`,
        width: 40,
        height: 40,
        anchorX: 0.35,
        anchorY: 0.35,
        category: 'character',
        svg: svgCharArm(palette, true),
      },
      {
        id: `char_${skin}_leg_front`,
        relPath: `visuals/characters/char_${skin}_leg_front.png`,
        width: 40,
        height: 40,
        anchorX: 0.5,
        anchorY: 0.25,
        category: 'character',
        svg: svgCharLeg(palette, false),
      },
      {
        id: `char_${skin}_leg_back`,
        relPath: `visuals/characters/char_${skin}_leg_back.png`,
        width: 40,
        height: 40,
        anchorX: 0.5,
        anchorY: 0.25,
        category: 'character',
        svg: svgCharLeg(palette, true),
      },
      {
        id: `char_${skin}_cape`,
        relPath: `visuals/characters/char_${skin}_cape.png`,
        width: 56,
        height: 64,
        anchorX: 0.72,
        anchorY: 0.14,
        category: 'character',
        svg: svgCharCape(palette),
      },
      {
        id: `char_${skin}_hat`,
        relPath: `visuals/characters/char_${skin}_hat.png`,
        width: 64,
        height: 48,
        anchorX: 0.5,
        anchorY: 0.72,
        category: 'character',
        svg: svgCharHat(palette),
      }
    );
  }

  // 2. 12 Weapons + 4 Weapon Skins + 12 Projectiles + Paper Plane
  for (const weapon of weaponsFile.weapons) {
    jobs.push({
      id: `weapon_${weapon.id}`,
      relPath: `visuals/weapons/weapon_${weapon.id}.png`,
      width: 80,
      height: 44,
      anchorX: 0.32,
      anchorY: 0.54,
      category: 'weapon',
      svg: svgWeapon(weapon),
    });
    jobs.push({
      id: `proj_${weapon.id}`,
      relPath: `visuals/projectiles/proj_${weapon.id}.png`,
      width: 40,
      height: 40,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'projectile',
      svg: svgProjectile(weapon),
    });
  }

  const weaponSkins: Array<
    'wskin_neon_pulse' | 'wskin_molten_core' | 'wskin_glacial_prism' | 'wskin_gilded_royal'
  > = ['wskin_neon_pulse', 'wskin_molten_core', 'wskin_glacial_prism', 'wskin_gilded_royal'];
  for (const wsId of weaponSkins) {
    jobs.push({
      id: wsId,
      relPath: `visuals/weapons/${wsId}.png`,
      width: 80,
      height: 44,
      anchorX: 0.32,
      anchorY: 0.54,
      category: 'weapon',
      svg: svgWeaponSkin(wsId),
    });
  }

  jobs.push({
    id: 'proj_paper_plane',
    relPath: 'visuals/projectiles/proj_paper_plane.png',
    width: 48,
    height: 32,
    anchorX: 0.5,
    anchorY: 0.5,
    category: 'projectile',
    svg: svgPaperPlane(),
  });

  // 3. 5 Maps (3 Parallax + 3 Tileable Textures each) + 4 Shared Textures
  const mapOrder: MapId[] = [
    'floating_islands',
    'twin_towers',
    'destructible_cavern',
    'narrow_bridge',
    'multi_tier_fortress',
  ];
  const mapsById = new Map(mapsFile.maps.map((m) => [m.id, m]));
  for (const mapId of mapOrder) {
    const mapCfg = mapsById.get(mapId);
    if (!mapCfg) throw new Error(`Missing map config for ${mapId}`);
    jobs.push(
      {
        id: `map_${mapId}_bg_far`,
        relPath: `visuals/maps/map_${mapId}_bg_far.png`,
        width: 640,
        height: 360,
        anchorX: 0,
        anchorY: 0,
        category: 'map',
        svg: svgMapBgFar(mapCfg),
      },
      {
        id: `map_${mapId}_bg_mid`,
        relPath: `visuals/maps/map_${mapId}_bg_mid.png`,
        width: 640,
        height: 360,
        anchorX: 0,
        anchorY: 0,
        category: 'map',
        svg: svgMapBgMid(mapCfg),
      },
      {
        id: `map_${mapId}_bg_near`,
        relPath: `visuals/maps/map_${mapId}_bg_near.png`,
        width: 640,
        height: 360,
        anchorX: 0,
        anchorY: 0,
        category: 'map',
        svg: svgMapBgNear(mapCfg),
      },
      {
        id: `map_${mapId}_soil`,
        relPath: `visuals/maps/map_${mapId}_soil.png`,
        width: 128,
        height: 128,
        anchorX: 0,
        anchorY: 0,
        category: 'map',
        svg: svgTerrainSoil(mapCfg),
      },
      {
        id: `map_${mapId}_stone`,
        relPath: `visuals/maps/map_${mapId}_stone.png`,
        width: 128,
        height: 128,
        anchorX: 0,
        anchorY: 0,
        category: 'map',
        svg: svgTerrainStone(mapCfg),
      },
      {
        id: `map_${mapId}_bedrock`,
        relPath: `visuals/maps/map_${mapId}_bedrock.png`,
        width: 128,
        height: 128,
        anchorX: 0,
        anchorY: 0,
        category: 'map',
        svg: svgTerrainBedrock(mapCfg),
      }
    );
  }

  const sharedTextures: Array<'tex_oil' | 'tex_ice' | 'tex_water' | 'tex_lava'> = [
    'tex_oil',
    'tex_ice',
    'tex_water',
    'tex_lava',
  ];
  for (const texId of sharedTextures) {
    jobs.push({
      id: texId,
      relPath: `visuals/maps/${texId}.png`,
      width: 128,
      height: 128,
      anchorX: 0,
      anchorY: 0,
      category: 'map',
      svg: svgSharedTexture(texId),
    });
  }

  // 4. PvE Boss Rig Parts
  jobs.push(
    {
      id: 'boss_chassis',
      relPath: 'visuals/boss/boss_chassis.png',
      width: 160,
      height: 140,
      anchorX: 0.5,
      anchorY: 0.58,
      category: 'boss',
      svg: svgBossChassis(),
    },
    {
      id: 'boss_plate_intact',
      relPath: 'visuals/boss/boss_plate_intact.png',
      width: 56,
      height: 56,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'boss',
      svg: svgBossPlate(false),
    },
    {
      id: 'boss_plate_cracked',
      relPath: 'visuals/boss/boss_plate_cracked.png',
      width: 56,
      height: 56,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'boss',
      svg: svgBossPlate(true),
    },
    {
      id: 'boss_core',
      relPath: 'visuals/boss/boss_core.png',
      width: 64,
      height: 64,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'boss',
      svg: svgBossCore(),
    },
    {
      id: 'boss_telegraph',
      relPath: 'visuals/boss/boss_telegraph.png',
      width: 128,
      height: 128,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'boss',
      svg: svgBossTelegraph(),
    },
    {
      id: 'boss_minion',
      relPath: 'visuals/boss/boss_minion.png',
      width: 64,
      height: 64,
      anchorX: 0.5,
      anchorY: 0.55,
      category: 'boss',
      svg: svgBossMinion(),
    }
  );

  // 5. UI, Store & Emotes
  const itemIcons: Array<
    | 'icon_paper_plane'
    | 'icon_shield'
    | 'icon_heal'
    | 'icon_wind_reversal'
    | 'icon_digging_charge'
    | 'icon_power_boost'
  > = [
    'icon_paper_plane',
    'icon_shield',
    'icon_heal',
    'icon_wind_reversal',
    'icon_digging_charge',
    'icon_power_boost',
  ];
  for (const iconId of itemIcons) {
    jobs.push({
      id: iconId,
      relPath: `visuals/ui/${iconId}.png`,
      width: 48,
      height: 48,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'ui',
      svg: svgItemIcon(iconId),
    });
  }

  const badges: Array<'ui_gold' | 'ui_gems' | 'ui_bp_badge'> = ['ui_gold', 'ui_gems', 'ui_bp_badge'];
  for (const badgeId of badges) {
    jobs.push({
      id: badgeId,
      relPath: `visuals/ui/${badgeId}.png`,
      width: 48,
      height: 48,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'ui',
      svg: svgCurrencyBadge(badgeId),
    });
  }

  const rarities: Array<'common' | 'rare' | 'epic' | 'legendary'> = [
    'common',
    'rare',
    'epic',
    'legendary',
  ];
  for (const r of rarities) {
    jobs.push({
      id: `ui_rarity_${r}`,
      relPath: `visuals/ui/ui_rarity_${r}.png`,
      width: 64,
      height: 64,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'ui',
      svg: svgRarityFrame(r),
    });
  }

  const storeEffects: Array<
    | 'ui_trail_standard'
    | 'ui_trail_plasma'
    | 'ui_trail_solar'
    | 'ui_trail_aurora'
    | 'ui_exp_standard'
    | 'ui_exp_cyber'
    | 'ui_exp_frost'
    | 'ui_exp_gold'
  > = [
    'ui_trail_standard',
    'ui_trail_plasma',
    'ui_trail_solar',
    'ui_trail_aurora',
    'ui_exp_standard',
    'ui_exp_cyber',
    'ui_exp_frost',
    'ui_exp_gold',
  ];
  for (const effId of storeEffects) {
    jobs.push({
      id: effId,
      relPath: `visuals/ui/${effId}.png`,
      width: 64,
      height: 64,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'ui',
      svg: svgStoreEffectIcon(effId),
    });
  }

  const emotes: EmoteId[] = ['gg', 'boom', 'sweat', 'taunt', 'crown', 'freeze'];
  for (const emote of emotes) {
    jobs.push({
      id: `emote_${emote}`,
      relPath: `visuals/emotes/emote_${emote}.png`,
      width: 72,
      height: 72,
      anchorX: 0.5,
      anchorY: 0.5,
      category: 'emote',
      svg: svgEmote(emote),
    });
  }

  return jobs;
}

function main(): void {
  const jobs = buildAllAssetJobs();
  const manifestEntries: AssetManifestEntry[] = [];

  for (const job of jobs) {
    const outPath = join(ASSETS_DIR, job.relPath);
    mkdirSync(dirname(outPath), { recursive: true });
    const png = rasterizeSvgToPng(job.svg, job.width);
    writeFileSync(outPath, png);

    manifestEntries.push({
      id: job.id,
      path: job.relPath,
      width: job.width,
      height: job.height,
      anchorX: job.anchorX,
      anchorY: job.anchorY,
      category: job.category,
    });
  }

  const manifest: AssetManifest = {
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    assets: manifestEntries,
  };

  writeFileSync(join(ASSETS_DIR, 'assets-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');
  console.log(`Generated ${manifestEntries.length} PNG assets and public/assets-manifest.json`);
}

main();
