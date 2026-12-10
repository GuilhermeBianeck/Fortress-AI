import type { EmoteId, HeroSkinTheme, WeaponConfig } from '../src/shared/types';

export interface SkinPalette {
  id: HeroSkinTheme;
  gender: 'male' | 'female';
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

export const ALL_HERO_SKINS: HeroSkinTheme[] = [
  'recruit',
  'cyber_vanguard',
  'volcanic_raider',
  'frost_knight',
  'yeoman_archer',
  'shieldmaiden',
  'court_magician',
  'pyro_sorceress',
  'valkyrie_captain',
  'highland_maiden',
  'shadow_rogue',
  'musketeer',
  'siege_engineer',
  'sovereign_queen',
];

export const MEDIEVAL_SKIN_PALETTES: Record<HeroSkinTheme, SkinPalette> = {
  recruit: {
    id: 'recruit',
    gender: 'male',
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
    gender: 'male',
    armorLight: '#475569',
    armorMid: '#1e293b',
    armorDark: '#0f172a',
    trimLight: '#67e8f9',
    trimDark: '#0891b2',
    clothLight: '#22d3ee',
    clothMid: '#0e7490',
    clothDark: '#164e63',
    accentGlow: '#a855f7',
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
    gender: 'male',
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
    gender: 'male',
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
  yeoman_archer: {
    id: 'yeoman_archer',
    gender: 'male',
    armorLight: '#4ade80',
    armorMid: '#15803d',
    armorDark: '#14532d',
    trimLight: '#f59e0b',
    trimDark: '#92400e',
    clothLight: '#22c55e',
    clothMid: '#166534',
    clothDark: '#052e16',
    accentGlow: '#ef4444',
    accentCore: '#fef08a',
    skinLight: '#fde0c6',
    skinMid: '#eeb389',
    skinShadow: '#bd7c52',
    eyeColor: '#16a34a',
    eyeDark: '#052e16',
    hairColor: '#7c4a21',
    bootLight: '#92400e',
    bootDark: '#451a03',
    outline: '#131b15',
  },
  shieldmaiden: {
    id: 'shieldmaiden',
    gender: 'female',
    armorLight: '#cbd5e1',
    armorMid: '#64748b',
    armorDark: '#334155',
    trimLight: '#facc15',
    trimDark: '#a16207',
    clothLight: '#3b82f6',
    clothMid: '#1d4ed8',
    clothDark: '#1e3a8a',
    accentGlow: '#7dd3fc',
    accentCore: '#fef9c3',
    skinLight: '#ffe8d8',
    skinMid: '#f6c3a4',
    skinShadow: '#c78c6d',
    eyeColor: '#0284c7',
    eyeDark: '#0c4a6e',
    hairColor: '#facc15',
    bootLight: '#78350f',
    bootDark: '#3b1b08',
    outline: '#111827',
  },
  court_magician: {
    id: 'court_magician',
    gender: 'male',
    armorLight: '#6366f1',
    armorMid: '#3730a3',
    armorDark: '#1e1b4b',
    trimLight: '#fde047',
    trimDark: '#b45309',
    clothLight: '#818cf8',
    clothMid: '#4338ca',
    clothDark: '#1e1b4b',
    accentGlow: '#38bdf8',
    accentCore: '#fef9c3',
    skinLight: '#fae2d0',
    skinMid: '#e6ba9c',
    skinShadow: '#b58468',
    eyeColor: '#38bdf8',
    eyeDark: '#1e3a8a',
    hairColor: '#e2e8f0',
    bootLight: '#4338ca',
    bootDark: '#1e1b4b',
    outline: '#10102a',
  },
  pyro_sorceress: {
    id: 'pyro_sorceress',
    gender: 'female',
    armorLight: '#f43f5e',
    armorMid: '#be123c',
    armorDark: '#4c0519',
    trimLight: '#fbbf24',
    trimDark: '#b45309',
    clothLight: '#fb923c',
    clothMid: '#ea580c',
    clothDark: '#7c2d12',
    accentGlow: '#fde047',
    accentCore: '#fff7ed',
    skinLight: '#f7d3ba',
    skinMid: '#dda37c',
    skinShadow: '#a46a47',
    eyeColor: '#f97316',
    eyeDark: '#7c2d12',
    hairColor: '#b91c1c',
    bootLight: '#7f1d1d',
    bootDark: '#2b0909',
    outline: '#1b0b0e',
  },
  valkyrie_captain: {
    id: 'valkyrie_captain',
    gender: 'female',
    armorLight: '#f8fafc',
    armorMid: '#e2e8f0',
    armorDark: '#64748b',
    trimLight: '#fef08a',
    trimDark: '#ca8a04',
    clothLight: '#ef4444',
    clothMid: '#b91c1c',
    clothDark: '#7f1d1d',
    accentGlow: '#fde047',
    accentCore: '#ffffff',
    skinLight: '#ffe7d6',
    skinMid: '#f2bd9b',
    skinShadow: '#be8462',
    eyeColor: '#2563eb',
    eyeDark: '#1e3a8a',
    hairColor: '#fde047',
    bootLight: '#eab308',
    bootDark: '#713f12',
    outline: '#141926',
  },
  highland_maiden: {
    id: 'highland_maiden',
    gender: 'female',
    armorLight: '#94a3b8',
    armorMid: '#475569',
    armorDark: '#1e293b',
    trimLight: '#f59e0b',
    trimDark: '#92400e',
    clothLight: '#dc2626',
    clothMid: '#15803d',
    clothDark: '#14532d',
    accentGlow: '#38bdf8',
    accentCore: '#fef9c3',
    skinLight: '#ffe4d4',
    skinMid: '#f2baa0',
    skinShadow: '#be826a',
    eyeColor: '#16a34a',
    eyeDark: '#14532d',
    hairColor: '#ea580c',
    bootLight: '#78350f',
    bootDark: '#2c1306',
    outline: '#151821',
  },
  shadow_rogue: {
    id: 'shadow_rogue',
    gender: 'female',
    armorLight: '#475569',
    armorMid: '#1e293b',
    armorDark: '#090d16',
    trimLight: '#cbd5e1',
    trimDark: '#475569',
    clothLight: '#e11d48',
    clothMid: '#9f1239',
    clothDark: '#4c0519',
    accentGlow: '#f43f5e',
    accentCore: '#ffe4e6',
    skinLight: '#f6d8c4',
    skinMid: '#daa889',
    skinShadow: '#a07055',
    eyeColor: '#f43f5e',
    eyeDark: '#4c0519',
    hairColor: '#1e1b4b',
    bootLight: '#334155',
    bootDark: '#090d16',
    outline: '#090b12',
  },
  musketeer: {
    id: 'musketeer',
    gender: 'male',
    armorLight: '#3b82f6',
    armorMid: '#1d4ed8',
    armorDark: '#1e3a8a',
    trimLight: '#fde047',
    trimDark: '#b45309',
    clothLight: '#f43f5e',
    clothMid: '#be123c',
    clothDark: '#881337',
    accentGlow: '#fef08a',
    accentCore: '#ffffff',
    skinLight: '#fae0ca',
    skinMid: '#e6b38b',
    skinShadow: '#b47d56',
    eyeColor: '#451a03',
    eyeDark: '#1c0a02',
    hairColor: '#3b2112',
    bootLight: '#78350f',
    bootDark: '#2b1306',
    outline: '#121826',
  },
  siege_engineer: {
    id: 'siege_engineer',
    gender: 'male',
    armorLight: '#b45309',
    armorMid: '#78350f',
    armorDark: '#451a03',
    trimLight: '#fbbf24',
    trimDark: '#92400e',
    clothLight: '#64748b',
    clothMid: '#334155',
    clothDark: '#0f172a',
    accentGlow: '#facc15',
    accentCore: '#fef9c3',
    skinLight: '#f5cfa8',
    skinMid: '#dda072',
    skinShadow: '#a66b43',
    eyeColor: '#0284c7',
    eyeDark: '#082f49',
    hairColor: '#c2410c',
    bootLight: '#475569',
    bootDark: '#1e293b',
    outline: '#16110e',
  },
  sovereign_queen: {
    id: 'sovereign_queen',
    gender: 'female',
    armorLight: '#fef08a',
    armorMid: '#eab308',
    armorDark: '#854d0e',
    trimLight: '#ffffff',
    trimDark: '#d97706',
    clothLight: '#e11d48',
    clothMid: '#9f1239',
    clothDark: '#4c0519',
    accentGlow: '#38bdf8',
    accentCore: '#ffffff',
    skinLight: '#ffe9db',
    skinMid: '#f3c1a2',
    skinShadow: '#bd8464',
    eyeColor: '#0ea5e9',
    eyeDark: '#1e3a8a',
    hairColor: '#5c2d16',
    bootLight: '#facc15',
    bootDark: '#713f12',
    outline: '#16101c',
  },
  santa_sovereign: {
    id: 'santa_sovereign',
    gender: 'male',
    armorLight: '#ef4444',
    armorMid: '#b91c1c',
    armorDark: '#7f1d1d',
    trimLight: '#ffffff',
    trimDark: '#e2e8f0',
    clothLight: '#dc2626',
    clothMid: '#991b1b',
    clothDark: '#450a0a',
    accentGlow: '#fde047',
    accentCore: '#ffffff',
    skinLight: '#ffe4cf',
    skinMid: '#eab38c',
    skinShadow: '#b47852',
    eyeColor: '#0284c7',
    eyeDark: '#0c4a6e',
    hairColor: '#f8fafc',
    bootLight: '#78350f',
    bootDark: '#291205',
    outline: '#1a0c0c',
  },
};

function svgWrap(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (factor >= 0) {
    return rgbToHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
  }
  const f = 1 + factor;
  return rgbToHex(r * f, g * f, b * f);
}

/** Extra head features (braids, wizard beards, d'Artagnan mustache, feminine locks, warpaint) */
export function svgHeroHeadExtras(p: SkinPalette): string {
  switch (p.id) {
    case 'shieldmaiden':
      return `
        <!-- Norse golden twin braids draping past jaw -->
        <path d="M16 26 C11 35 12 48 15 56 L20 53 C18 45 18 36 20 29 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="1.8"/>
        <path d="M14 38 L19 38 M14 46 L19 46" stroke="${p.trimDark}" stroke-width="1.6"/>
        <ellipse cx="22" cy="40" rx="4.5" ry="2.4" fill="#fb7185" opacity="0.34"/>
        <ellipse cx="44" cy="40" rx="4.5" ry="2.4" fill="#fb7185" opacity="0.34"/>`;
    case 'valkyrie_captain':
      return `
        <!-- Radiant golden locks -->
        <path d="M15 24 C10 34 11 46 16 54 L22 49 C19 42 19 34 21 26 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="1.8"/>
        <ellipse cx="23" cy="40" rx="4.5" ry="2.3" fill="#fb7185" opacity="0.32"/>
        <ellipse cx="44" cy="40" rx="4.5" ry="2.3" fill="#fb7185" opacity="0.32"/>`;
    case 'highland_maiden':
      return `
        <!-- Swept fiery auburn ponytail + cobalt Pictish war-paint -->
        <path d="M14 24 C6 28 4 40 10 50 C14 45 15 38 18 30 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="2"/>
        <path d="M21 38 L27 38 M22 41 L26 41" stroke="#0284c7" stroke-width="2" stroke-linecap="round"/>
        <path d="M41 38 L47 38 M42 41 L46 41" stroke="#0284c7" stroke-width="2" stroke-linecap="round"/>`;
    case 'pyro_sorceress':
      return `
        <!-- Flowing ember-auburn locks -->
        <path d="M15 25 C10 34 11 47 16 55 L21 50 C19 42 19 34 21 27 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="1.8"/>
        <ellipse cx="22" cy="40" rx="4" ry="2.2" fill="#f97316" opacity="0.32"/>
        <ellipse cx="44" cy="40" rx="4" ry="2.2" fill="#f97316" opacity="0.32"/>`;
    case 'sovereign_queen':
      return `
        <!-- Lustrous chestnut royal curls & pearl earring -->
        <path d="M15 24 C9 35 11 49 17 57 L22 52 C19 43 19 35 21 27 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="1.8"/>
        <circle cx="15" cy="42" r="2.2" fill="#ffffff" stroke="${p.trimDark}" stroke-width="1.1"/>
        <ellipse cx="23" cy="40" rx="4.5" ry="2.4" fill="#fb7185" opacity="0.35"/>
        <ellipse cx="44" cy="40" rx="4.5" ry="2.4" fill="#fb7185" opacity="0.35"/>`;
    case 'shadow_rogue':
      return `
        <!-- Crimson assassin lower face mask -->
        <path d="M19 40 Q34 45 49 39 L47 50 Q34 55 21 50 Z" fill="${p.clothMid}" stroke="${p.outline}" stroke-width="1.8"/>
        <path d="M23 44 Q34 48 45 43" fill="none" stroke="${p.clothLight}" stroke-width="1.4" opacity="0.7"/>`;
    case 'court_magician':
      return `
        <!-- Flowing silver archmage wizard beard -->
        <path d="M21 43 Q35 46 48 43 L44 58 Q35 63 26 58 Z" fill="#f1f5f9" stroke="${p.outline}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M28 47 L29 56 M35 48 L35 59 M41 47 L40 56" stroke="#cbd5e1" stroke-width="1.5" stroke-linecap="round"/>`;
    case 'siege_engineer':
      return `
        <!-- Bushy ginger blacksmith beard -->
        <path d="M20 42 Q34 45 48 42 L45 55 Q34 59 23 55 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M26 46 L27 53 M35 47 L35 55 M42 46 L41 53" stroke="${shadeHex(p.hairColor, -0.25)}" stroke-width="1.5"/>`;
    case 'musketeer':
      return `
        <!-- Curled royal musketeer mustache & goatee -->
        <path d="M26 41 Q31 38 36 41 Q41 38 46 41 Q43 44 36 42 Q29 44 26 41 Z" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="1.4"/>
        <polygon points="34,47 38,47 36,53" fill="${p.hairColor}" stroke="${p.outline}" stroke-width="1.2"/>`;
    case 'yeoman_archer':
      return `
        <!-- Cheek roguish highlight -->
        <ellipse cx="22" cy="40" rx="4" ry="2.2" fill="#fb7185" opacity="0.28"/>
        <ellipse cx="44" cy="40" rx="4" ry="2.2" fill="#fb7185" opacity="0.28"/>`;
    default:
      return '';
  }
}

/** Bespoke medieval headgear for the 10 new Hero archetypes */
export function svgMedievalHeroHat(p: SkinPalette): string | null {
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

  switch (p.id) {
    case 'yeoman_archer':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Sweeping crimson hawk feather -->
        <path d="M18 18 C7 8 10 1 26 9 C24 14 21 17 18 18 Z" fill="#ef4444" stroke="${p.outline}" stroke-width="2"/>
        <path d="M15 11 L22 14" stroke="#fef08a" stroke-width="1.4" stroke-linecap="round"/>
        <!-- Lincoln-green forest ranger hood / Robin cap -->
        <path d="M9 36 C11 16 24 8 44 10 L56 17 L48 25 L55 34 C42 38 20 39 9 36 Z"
          fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M11 32 Q32 27 52 33" fill="none" stroke="url(#trimG)" stroke-width="3.2" stroke-linecap="round"/>`
      );
    case 'shieldmaiden':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Fur-lined Norse steel helm with sweeping golden wings -->
        <path d="M13 24 C4 16 5 6 15 7 C17 13 19 16 24 18 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2"/>
        <path d="M51 24 C59 16 58 6 48 7 C46 13 44 16 40 18 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2"/>
        <path d="M12 35 C12 16 21 10 33 10 C45 10 53 17 54 34 L33 31 Z"
          fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Etched gold brow band + noseguard -->
        <path d="M12 31 Q33 26 54 31 L53 35 Q33 30 13 35 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
        <polygon points="31,30 35,30 34,39 32,39" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.5"/>`
      );
    case 'court_magician':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Wide wizard brim -->
        <ellipse cx="33" cy="35" rx="28" ry="8" fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.4"/>
        <!-- Tall crooked starweaver wizard cone -->
        <path d="M14 34 L25 9 L14 3 L38 6 L48 34 Z" fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Gold hatband + crescent moon & stars -->
        <path d="M16 30 Q32 34 48 30 L49 35 Q32 39 15 35 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.7"/>
        <path d="M31 15 A5 5 0 1 0 36 22 A3.6 3.6 0 1 1 31 15 Z" fill="#fef08a"/>
        <circle cx="40" cy="22" r="2" fill="#38bdf8"/>
        <circle cx="23" cy="24" r="1.6" fill="#fef9c3"/>`
      );
    case 'pyro_sorceress':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Crimson mystic sorceress hood -->
        <path d="M9 36 C10 14 21 7 33 7 C45 7 55 15 56 36 C46 31 20 31 9 36 Z"
          fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5" stroke-linejoin="round"/>
        <!-- Blazing golden phoenix flame circlet -->
        <polygon points="18,30 23,19 28,26 33,12 38,26 43,19 48,30" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.9" stroke-linejoin="round"/>
        <polygon points="33,20 36.5,26 33,31 29.5,26" fill="#fb923c" stroke="${p.outline}" stroke-width="1.3"/>`
      );
    case 'valkyrie_captain':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Sculpted feathered golden Valkyrie wings -->
        <path d="M15 26 C3 19 2 4 14 3 C18 8 19 15 25 18 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2.1"/>
        <path d="M49 26 C61 19 62 4 50 3 C46 8 45 15 39 18 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2.1"/>
        <path d="M8 12 L18 16 M56 12 L46 16" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>
        <!-- Ivory & Gold royal helm -->
        <path d="M14 35 C14 16 22 9 32 9 C42 9 50 16 50 35 L32 30 Z"
          fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M15 31 Q32 25 49 31 L48 35 Q32 29 16 35 Z" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.8"/>
        <circle cx="32" cy="24" r="3.4" fill="#ef4444" stroke="${p.outline}" stroke-width="1.4"/>`
      );
    case 'highland_maiden':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Celtic braided iron circlet with emerald brooch & flowing auburn crown hair -->
        <path d="M11 33 C12 14 21 8 33 8 C45 8 53 15 54 33 C45 27 20 27 11 33 Z"
          fill="${p.hairColor}" stroke="${p.outline}" stroke-width="2.4"/>
        <path d="M13 28 Q33 22 53 28 L52 34 Q33 28 14 34 Z" fill="url(#hatG)" stroke="${p.outline}" stroke-width="2"/>
        <path d="M18 30 Q33 26 48 30" fill="none" stroke="url(#trimG)" stroke-width="2.2" stroke-dasharray="4 2"/>
        <polygon points="33,21 37,27 33,33 29,27" fill="#22c55e" stroke="${p.outline}" stroke-width="1.6"/>`
      );
    case 'shadow_rogue':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Deep pointed assassin shadow hood -->
        <path d="M7 38 C9 15 21 6 36 6 L57 22 L53 36 C43 30 22 30 7 38 Z"
          fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M12 31 Q32 24 52 30" fill="none" stroke="url(#plumeG)" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M22 14 L38 14" stroke="#ffffff" stroke-width="1.5" opacity="0.22" stroke-linecap="round"/>`
      );
    case 'musketeer':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Sweeping scarlet ostrich feather plume -->
        <path d="M16 17 C4 6 12 1 32 7 C28 13 22 17 16 17 Z" fill="url(#plumeG)" stroke="${p.outline}" stroke-width="2.1"/>
        <!-- Wide upturned Cavalier Musketeer hat -->
        <path d="M5 32 Q32 24 59 31 Q48 40 32 39 Q14 39 5 32 Z" fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5"/>
        <path d="M17 31 L20 14 Q32 10 45 14 L48 31 Z" fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.4"/>
        <!-- Gold hatband + fleur-de-lis pin -->
        <rect x="18" y="25" width="29" height="5" rx="2" fill="url(#trimG)" stroke="${p.outline}" stroke-width="1.6"/>
        <circle cx="33" cy="21" r="3" fill="#fef08a" stroke="${p.outline}" stroke-width="1.3"/>`
      );
    case 'siege_engineer':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Riveted leather artillery skullcap -->
        <path d="M11 34 C11 15 21 9 33 9 C45 9 54 16 54 34 L11 34 Z" fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.5"/>
        <!-- Twin brass magnifying siege goggles -->
        <path d="M11 26 L54 26" stroke="#1e293b" stroke-width="4.5"/>
        <circle cx="29" cy="25" r="7" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2"/>
        <circle cx="29" cy="25" r="4.4" fill="url(#lensG)"/>
        <circle cx="44" cy="25" r="6.8" fill="url(#trimG)" stroke="${p.outline}" stroke-width="2"/>
        <circle cx="44" cy="25" r="4.2" fill="url(#lensG)"/>
        <circle cx="27.5" cy="23.5" r="1.4" fill="#ffffff"/>
        <circle cx="42.5" cy="23.5" r="1.4" fill="#ffffff"/>`
      );
    case 'sovereign_queen':
      return svgWrap(
        64,
        48,
        `${defs}
        <!-- Lustrous crown hair base -->
        <path d="M12 35 C13 18 22 14 33 14 C44 14 52 18 53 35 C44 30 22 30 12 35 Z"
          fill="${p.hairColor}" stroke="${p.outline}" stroke-width="2.3"/>
        <!-- Imperial Golden Sovereign Diadem Crown -->
        <path d="M14 31 L12 13 L23 22 L32 5 L41 22 L52 13 L50 31 Z"
          fill="url(#hatG)" stroke="${p.outline}" stroke-width="2.3" stroke-linejoin="round"/>
        <rect x="15" y="27" width="34" height="6" rx="2" fill="url(#plumeG)" stroke="${p.outline}" stroke-width="1.8"/>
        <!-- Crown jewels -->
        <polygon points="32,12 35,18 32,24 29,18" fill="#38bdf8" stroke="${p.outline}" stroke-width="1.3"/>
        <circle cx="22" cy="24" r="2.4" fill="#ef4444" stroke="${p.outline}" stroke-width="1.1"/>
        <circle cx="42" cy="24" r="2.4" fill="#ef4444" stroke="${p.outline}" stroke-width="1.1"/>
        <circle cx="32" cy="5" r="2.6" fill="#ffffff" stroke="${p.outline}" stroke-width="1.2"/>`
      );
    default:
      return null;
  }
}

/** Authentic Old-Age Medieval SVG weapons for all 17 WeaponIds */
export function svgMedievalWeapon(w: WeaponConfig): string {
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
      <stop offset="0%" stop-color="#e2e8f0"/>
      <stop offset="45%" stop-color="#64748b"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="brassG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="50%" stop-color="#eab308"/>
      <stop offset="100%" stop-color="#854d0e"/>
    </linearGradient>
    <linearGradient id="glowG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="${tLight}"/>
      <stop offset="100%" stop-color="${cMid}"/>
    </linearGradient>
    <linearGradient id="woodG" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#b45309"/>
      <stop offset="55%" stop-color="#78350f"/>
      <stop offset="100%" stop-color="#451a03"/>
    </linearGradient>
  </defs>`;

  switch (w.id) {
    case 'longbow':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Taut linen bowstring -->
        <path d="M40 5 L22 22 L40 39" fill="none" stroke="#fef3c7" stroke-width="2"/>
        <!-- Curved laminated yew-wood longbow stave -->
        <path d="M40 4 C56 9 62 15 62 22 C62 29 56 35 40 40 C48 33 52 28 52 22 C52 16 48 11 40 4 Z"
          fill="url(#woodG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Leather grip & brass nocks -->
        <rect x="52" y="18" width="8" height="8" rx="2" fill="url(#brassG)" stroke="${outline}" stroke-width="1.5"/>
        <!-- Nocked broadhead arrow -->
        <line x1="20" y1="22" x2="72" y2="22" stroke="#d97706" stroke-width="3.2" stroke-linecap="round"/>
        <polygon points="78,22 65,16 68,22 65,28" fill="url(#steelG)" stroke="${outline}" stroke-width="1.6"/>
        <polygon points="18,22 26,17 24,22 26,27" fill="#ef4444" stroke="${outline}" stroke-width="1.3"/>`
      );
    case 'war_sling':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Braided leather shepherd sling cords -->
        <path d="M12 22 C24 8 44 8 58 17" fill="none" stroke="#a16207" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M12 22 C24 36 44 36 58 27" fill="none" stroke="#78350f" stroke-width="3.2" stroke-linecap="round"/>
        <!-- Wrist loop -->
        <circle cx="12" cy="22" r="5" fill="none" stroke="url(#brassG)" stroke-width="2.4"/>
        <!-- Stitched leather sling pouch cradling gleaming lead bullet -->
        <path d="M52 13 C64 12 72 17 72 22 C72 27 64 32 52 31 C56 26 56 18 52 13 Z"
          fill="url(#woodG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="63" cy="22" r="7.5" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="60.5" cy="19.5" r="2.2" fill="#ffffff" opacity="0.7"/>`
      );
    case 'throwing_knives':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Three fanned assassin throwing stilettos -->
        <g transform="rotate(-16 32 22)">
          <rect x="14" y="19" width="16" height="5" rx="2" fill="#9f1239" stroke="${outline}" stroke-width="1.6"/>
          <polygon points="30,17 70,21.5 30,26" fill="url(#steelG)" stroke="${outline}" stroke-width="1.8"/>
        </g>
        <g transform="rotate(16 32 22)">
          <rect x="14" y="19" width="16" height="5" rx="2" fill="#9f1239" stroke="${outline}" stroke-width="1.6"/>
          <polygon points="30,17 70,21.5 30,26" fill="url(#steelG)" stroke="${outline}" stroke-width="1.8"/>
        </g>
        <!-- Center master blade -->
        <rect x="10" y="18.5" width="19" height="7" rx="2.5" fill="#e11d48" stroke="${outline}" stroke-width="2"/>
        <rect x="27" y="14" width="4.5" height="16" rx="1.5" fill="url(#brassG)" stroke="${outline}" stroke-width="1.6"/>
        <polygon points="31,17 76,22 31,27" fill="url(#steelG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
        <line x1="34" y1="22" x2="66" y2="22" stroke="#ffffff" stroke-width="1.6" opacity="0.75"/>`
      );
    case 'flintlock_musket':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Sculpted walnut musket buttstock -->
        <path d="M4 27 L25 21 L29 29 L12 38 L5 35 Z" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Long walnut forearm & steel barrel -->
        <rect x="22" y="19" width="44" height="8" rx="2" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <rect x="24" y="14" width="52" height="7.5" rx="2" fill="url(#steelG)" stroke="${outline}" stroke-width="2.2"/>
        <!-- Brass barrel bands & cocked flintlock hammer -->
        <rect x="38" y="13" width="5" height="14" rx="1" fill="url(#brassG)" stroke="${outline}" stroke-width="1.5"/>
        <rect x="57" y="13" width="5" height="14" rx="1" fill="url(#brassG)" stroke="${outline}" stroke-width="1.5"/>
        <path d="M26 14 L23 7 L31 11" fill="none" stroke="url(#brassG)" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="31" cy="11" r="2.2" fill="#fde047"/>`
      );
    case 'blunderbuss':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Curved dragoon pistol stock -->
        <path d="M6 27 L24 20 L28 30 L15 39 L7 36 Z" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Wide flared bronze bell-muzzle barrel -->
        <path d="M22 15 L58 13 L75 7 L75 35 L58 29 L22 27 Z" fill="url(#brassG)" stroke="${outline}" stroke-width="2.4" stroke-linejoin="round"/>
        <rect x="33" y="14" width="7" height="14" rx="1.5" fill="url(#steelG)" stroke="${outline}" stroke-width="1.8"/>
        <ellipse cx="74" cy="21" rx="3.5" ry="12" fill="url(#glowG)" stroke="${outline}" stroke-width="1.8"/>
        <line x1="28" y1="17.5" x2="62" y2="14" stroke="#ffffff" stroke-width="1.8" opacity="0.55" stroke-linecap="round"/>`
      );
    case 'mortar':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Royal Onager Catapult timber chassis + spoked wheels -->
        <rect x="10" y="25" width="56" height="9" rx="3" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2"/>
        <path d="M22 25 L34 11 L46 25 Z" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Tension throwing arm & iron cup with flaming boulder -->
        <line x1="36" y1="24" x2="64" y2="11" stroke="#b45309" stroke-width="5" stroke-linecap="round"/>
        <circle cx="66" cy="12" r="7.5" fill="url(#glowG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="22" cy="34" r="7.5" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="22" cy="34" r="3" fill="url(#brassG)"/>
        <circle cx="56" cy="34" r="7.5" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="56" cy="34" r="3" fill="url(#brassG)"/>`
      );
    case 'gravity_mortar':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Grand Counterweight Trebuchet (Trabuco) -->
        <rect x="8" y="31" width="62" height="7" rx="2.5" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2"/>
        <path d="M22 31 L38 7 L54 31" fill="none" stroke="url(#woodG)" stroke-width="6" stroke-linejoin="round"/>
        <path d="M22 31 L38 7 L54 31" fill="none" stroke="${outline}" stroke-width="1.8" stroke-linejoin="round"/>
        <!-- Heavy swinging lever arm + iron counterweight box -->
        <line x1="16" y1="20" x2="68" y2="11" stroke="#92400e" stroke-width="4.5" stroke-linecap="round"/>
        <rect x="10" y="18" width="13" height="12" rx="2" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>
        <!-- Banded siege stone in sling -->
        <circle cx="68" cy="14" r="7" fill="url(#bodyG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="38" cy="12" r="3.5" fill="url(#brassG)" stroke="${outline}" stroke-width="1.5"/>`
      );
    case 'bunker_buster':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Heavy Siege Windlass Arbalest Crossbow -->
        <path d="M6 24 L26 19 L58 19 L58 26 L26 26 L12 34 Z" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Heavy forged-steel prod arms -->
        <path d="M48 6 Q60 14 60 22 Q60 30 48 38" fill="none" stroke="url(#steelG)" stroke-width="5.5" stroke-linecap="round"/>
        <line x1="48" y1="7" x2="28" y2="22" stroke="#e2e8f0" stroke-width="1.8"/>
        <line x1="48" y1="37" x2="28" y2="22" stroke="#e2e8f0" stroke-width="1.8"/>
        <!-- Massive armor-piercing quarrel bolt -->
        <line x1="28" y1="22" x2="72" y2="22" stroke="url(#bodyG)" stroke-width="4"/>
        <polygon points="78,22 63,14 66,22 63,30" fill="url(#steelG)" stroke="${outline}" stroke-width="2"/>`
      );
    case 'scatter_cannon':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Triple-nocked Flaming Composite Bow -->
        <path d="M36 5 L22 22 L36 39" fill="none" stroke="#fef3c7" stroke-width="2"/>
        <path d="M36 4 C54 7 60 15 60 22 C60 29 54 37 36 40 C45 33 49 28 49 22 C49 16 45 11 36 4 Z"
          fill="url(#brassG)" stroke="${outline}" stroke-width="2.2"/>
        <!-- Three blazing arrows fanned out -->
        <line x1="22" y1="22" x2="68" y2="11" stroke="#b45309" stroke-width="2.6"/>
        <line x1="22" y1="22" x2="72" y2="22" stroke="#b45309" stroke-width="2.8"/>
        <line x1="22" y1="22" x2="68" y2="33" stroke="#b45309" stroke-width="2.6"/>
        <circle cx="70" cy="11" r="4.2" fill="url(#glowG)" stroke="#b91c1c" stroke-width="1.3"/>
        <circle cx="74" cy="22" r="4.5" fill="url(#glowG)" stroke="#b91c1c" stroke-width="1.3"/>
        <circle cx="70" cy="33" r="4.2" fill="url(#glowG)" stroke="#b91c1c" stroke-width="1.3"/>`
      );
    case 'boomerang':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Runic War Claymore Greatsword -->
        <circle cx="10" cy="22" r="5" fill="url(#brassG)" stroke="${outline}" stroke-width="2"/>
        <rect x="13" y="19" width="15" height="6" rx="2" fill="#7c2d12" stroke="${outline}" stroke-width="1.8"/>
        <!-- Winged Scottish Claymore crossguard -->
        <path d="M26 8 L33 18 L33 26 L26 36 L30 22 Z" fill="url(#brassG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Broad silver-steel runed blade -->
        <polygon points="31,15 69,16 77,22 69,28 31,29" fill="url(#steelG)" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M36 22 L66 22" stroke="url(#glowG)" stroke-width="3" stroke-linecap="round"/>`
      );
    case 'ricochet_disc':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Curved Francisca Throwing Battle Axe -->
        <path d="M10 34 Q36 26 62 18" fill="none" stroke="url(#woodG)" stroke-width="7" stroke-linecap="round"/>
        <path d="M10 34 Q36 26 62 18" fill="none" stroke="${outline}" stroke-width="2" stroke-linecap="round"/>
        <!-- Sweeping forged crescent axe head -->
        <path d="M46 13 C57 5 71 7 75 21 C71 33 58 37 46 31 C52 25 53 19 46 13 Z"
          fill="url(#steelG)" stroke="${outline}" stroke-width="2.3" stroke-linejoin="round"/>
        <path d="M68 11 C73 17 73 26 67 32" fill="none" stroke="url(#glowG)" stroke-width="2.4" stroke-linecap="round"/>`
      );
    case 'oil_canister':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Wooden alchemist sling & clay pitch amphora -->
        <path d="M10 26 L44 26 L50 18 L50 32 L10 32 Z" fill="url(#woodG)" stroke="${outline}" stroke-width="2.2"/>
        <ellipse cx="56" cy="22" rx="14" ry="12" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.3"/>
        <rect x="66" y="17" width="8" height="10" rx="2" fill="#a16207" stroke="${outline}" stroke-width="1.8"/>
        <polygon points="56,14 62,22 56,30 50,22" fill="#facc15" stroke="${outline}" stroke-width="1.5"/>
        <circle cx="56" cy="22" r="2.6" fill="#0f172a"/>`
      );
    case 'cluster_bomb':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Greek Fire Cluster Amphora Cage -->
        <rect x="8" y="21" width="32" height="7" rx="3" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <circle cx="54" cy="22" r="14" fill="url(#bodyG)" stroke="${outline}" stroke-width="2.3"/>
        <circle cx="49" cy="18" r="4" fill="#fde047" stroke="${outline}" stroke-width="1.4"/>
        <circle cx="59" cy="18" r="4" fill="#4ade80" stroke="${outline}" stroke-width="1.4"/>
        <circle cx="54" cy="27" r="4" fill="#fb923c" stroke="${outline}" stroke-width="1.4"/>
        <path d="M64 13 Q71 7 75 11" fill="none" stroke="#fde047" stroke-width="3" stroke-linecap="round"/>`
      );
    case 'freeze_ray':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Glacial Grimoire Archmage Staff -->
        <rect x="8" y="19" width="48" height="6.5" rx="3" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <path d="M52 10 C64 10 68 16 68 22 C68 28 64 34 52 34" fill="none" stroke="url(#steelG)" stroke-width="3.5" stroke-linecap="round"/>
        <!-- Floating faceted glacier crystal -->
        <polygon points="64,7 77,22 64,37 54,22" fill="url(#glowG)" stroke="${outline}" stroke-width="2.1" stroke-linejoin="round"/>
        <polygon points="64,13 71,22 64,31 59,22" fill="#ffffff" opacity="0.72"/>`
      );
    case 'tesla_coil':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Tempest Wizard Lightning Scepter -->
        <rect x="8" y="19" width="46" height="6.5" rx="3" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <rect x="46" y="15" width="7" height="14" rx="2" fill="url(#brassG)" stroke="${outline}" stroke-width="1.8"/>
        <!-- Golden storm cage & crackling orb -->
        <circle cx="64" cy="22" r="12" fill="none" stroke="url(#brassG)" stroke-width="3"/>
        <circle cx="64" cy="22" r="7.5" fill="url(#glowG)" stroke="${outline}" stroke-width="1.8"/>
        <path d="M56 14 L64 21 L72 13 M58 31 L65 23 L73 30" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>`
      );
    case 'air_strike':
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Illuminated Astral Meteor Spell Scroll -->
        <rect x="12" y="8" width="54" height="28" rx="4" fill="#fef3c7" stroke="${outline}" stroke-width="2.3"/>
        <rect x="8" y="6" width="8" height="32" rx="3.5" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <rect x="62" y="6" width="8" height="32" rx="3.5" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <!-- Blazing meteor sigil on parchment -->
        <circle cx="39" cy="22" r="9.5" fill="url(#bodyG)" stroke="${outline}" stroke-width="1.8"/>
        <polygon points="39,14 42,20 48,22 42,24 39,30 36,24 30,22 36,20" fill="#fef9c3"/>
        <circle cx="71" cy="22" r="4" fill="#ef4444" stroke="${outline}" stroke-width="1.5"/>`
      );
    case 'gravity_well':
    default:
      return svgWrap(
        80,
        44,
        `${defs}
        <!-- Archmage Void Astrolabe Scepter -->
        <rect x="8" y="19" width="44" height="6.5" rx="3" fill="url(#woodG)" stroke="${outline}" stroke-width="2"/>
        <path d="M48 10 C60 8 72 13 72 22 C72 31 60 36 48 34" fill="none" stroke="url(#brassG)" stroke-width="3.5" stroke-linecap="round"/>
        <ellipse cx="63" cy="22" rx="11" ry="13" fill="none" stroke="url(#glowG)" stroke-width="2.2"/>
        <circle cx="63" cy="22" r="7" fill="#1e1033" stroke="${tLight}" stroke-width="2"/>
        <circle cx="63" cy="22" r="3" fill="#e879f9"/>`
      );
  }
}

/** Authentic Old-Age Medieval Projectiles for all 17 WeaponIds */
export function svgMedievalProjectile(w: WeaponConfig): string {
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
    case 'longbow':
      return svgWrap(
        40,
        40,
        `${defs}
        <line x1="5" y1="20" x2="31" y2="20" stroke="#b45309" stroke-width="3.6" stroke-linecap="round"/>
        <polygon points="38,20 26,13 29,20 26,27" fill="url(#metalG)" stroke="${outline}" stroke-width="1.8"/>
        <polygon points="3,20 12,14 10,20 12,26" fill="#ef4444" stroke="${outline}" stroke-width="1.5"/>`
      );
    case 'war_sling':
      return svgWrap(
        40,
        40,
        `${defs}
        <ellipse cx="20" cy="20" rx="12" ry="9.5" fill="url(#metalG)" stroke="${outline}" stroke-width="2.3"/>
        <path d="M12 16 Q20 12 28 16" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.6"/>`
      );
    case 'throwing_knives':
      return svgWrap(
        40,
        40,
        `${defs}
        <rect x="4" y="17.5" width="11" height="5" rx="2" fill="#e11d48" stroke="${outline}" stroke-width="1.8"/>
        <rect x="14" y="13" width="3.5" height="14" rx="1" fill="#eab308" stroke="${outline}" stroke-width="1.4"/>
        <polygon points="17,16 38,20 17,24" fill="url(#metalG)" stroke="${outline}" stroke-width="1.9" stroke-linejoin="round"/>`
      );
    case 'flintlock_musket':
      return svgWrap(
        40,
        40,
        `${defs}
        <path d="M4 20 L16 14 L14 20 L16 26 Z" fill="url(#coreG)"/>
        <circle cx="24" cy="20" r="9.5" fill="url(#metalG)" stroke="${outline}" stroke-width="2.3"/>
        <circle cx="21" cy="17" r="3" fill="#ffffff" opacity="0.72"/>`
      );
    case 'blunderbuss':
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="20" r="11" fill="url(#coreG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="15" cy="15" r="4" fill="#fef08a"/>
        <circle cx="25" cy="24" r="3.2" fill="#7c2d12"/>`
      );
    case 'mortar':
      return svgWrap(
        40,
        40,
        `${defs}
        <!-- Flaming Catapult Siege Boulder -->
        <path d="M4 20 L15 10 L13 20 L15 30 Z" fill="url(#coreG)"/>
        <circle cx="23" cy="20" r="12" fill="url(#metalG)" stroke="${outline}" stroke-width="2.3"/>
        <path d="M16 15 L23 20 L30 14 M17 26 L24 21 L29 27" stroke="#f97316" stroke-width="2" stroke-linecap="round"/>`
      );
    case 'gravity_mortar':
      return svgWrap(
        40,
        40,
        `${defs}
        <!-- Iron-Banded Grand Trebuchet Boulder -->
        <circle cx="20" cy="20" r="13.5" fill="url(#metalG)" stroke="${outline}" stroke-width="2.4"/>
        <path d="M8 20 L32 20 M20 7 L20 33" stroke="#eab308" stroke-width="3"/>
        <circle cx="20" cy="20" r="4.5" fill="url(#coreG)" stroke="${outline}" stroke-width="1.5"/>`
      );
    case 'bunker_buster':
      return svgWrap(
        40,
        40,
        `${defs}
        <polygon points="3,15 11,18 11,22 3,25" fill="#d97706" stroke="${outline}" stroke-width="1.6"/>
        <line x1="9" y1="20" x2="27" y2="20" stroke="#78350f" stroke-width="5"/>
        <polygon points="22,12 38,20 22,28" fill="url(#metalG)" stroke="${outline}" stroke-width="2.1" stroke-linejoin="round"/>`
      );
    case 'scatter_cannon':
      return svgWrap(
        40,
        40,
        `${defs}
        <line x1="5" y1="20" x2="29" y2="20" stroke="#92400e" stroke-width="3.2"/>
        <polygon points="3,20 11,15 9,20 11,25" fill="#fbbf24" stroke="${outline}" stroke-width="1.4"/>
        <circle cx="31" cy="20" r="7" fill="url(#coreG)" stroke="#b91c1c" stroke-width="1.8"/>`
      );
    case 'boomerang':
      return svgWrap(
        40,
        40,
        `${defs}
        <!-- Spinning Runic War Claymore -->
        <g transform="rotate(-35 20 20)">
          <rect x="3" y="18" width="9" height="4" rx="1.5" fill="#78350f" stroke="${outline}" stroke-width="1.5"/>
          <rect x="11" y="11" width="3.5" height="18" rx="1" fill="#eab308" stroke="${outline}" stroke-width="1.4"/>
          <polygon points="14,16 33,17 38,20 33,23 14,24" fill="url(#metalG)" stroke="${outline}" stroke-width="1.8"/>
          <line x1="16" y1="20" x2="32" y2="20" stroke="url(#coreG)" stroke-width="2.4"/>
        </g>`
      );
    case 'ricochet_disc':
      return svgWrap(
        40,
        40,
        `${defs}
        <!-- Spinning Francisca Battle Axe -->
        <line x1="8" y1="30" x2="26" y2="12" stroke="#92400e" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M18 8 C29 5 36 12 35 23 C31 28 24 29 19 25 C23 20 23 14 18 8 Z"
          fill="url(#metalG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M31 10 C34 15 34 21 30 25" fill="none" stroke="url(#coreG)" stroke-width="2.2"/>`
      );
    case 'oil_canister':
      return svgWrap(
        40,
        40,
        `${defs}
        <ellipse cx="20" cy="22" rx="11.5" ry="12" fill="url(#accentG)" stroke="${outline}" stroke-width="2.2"/>
        <rect x="15" y="7" width="10" height="5" rx="2" fill="#92400e" stroke="${outline}" stroke-width="1.8"/>
        <polygon points="20,15 26,22 20,29 14,22" fill="#facc15" stroke="${outline}" stroke-width="1.5"/>`
      );
    case 'cluster_bomb':
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="22" r="12.5" fill="url(#accentG)" stroke="${outline}" stroke-width="2.3"/>
        <circle cx="20" cy="22" r="5.5" fill="url(#coreG)" stroke="${outline}" stroke-width="1.6"/>
        <path d="M20 9 Q24 4 29 6" fill="none" stroke="#fde047" stroke-width="2.8" stroke-linecap="round"/>`
      );
    case 'freeze_ray':
      return svgWrap(
        40,
        40,
        `${defs}
        <polygon points="20,4 27,13 36,20 27,27 20,36 13,27 4,20 13,13" fill="url(#coreG)" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
        <polygon points="20,10 25,20 20,30 15,20" fill="#ffffff" opacity="0.72"/>`
      );
    case 'tesla_coil':
      return svgWrap(
        40,
        40,
        `${defs}
        <circle cx="20" cy="20" r="13" fill="url(#coreG)" opacity="0.88"/>
        <path d="M6 16 L14 19 L11 25 L20 20 L27 27 L25 18 L34 14" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="20" cy="20" r="7.5" fill="url(#coreG)" stroke="${outline}" stroke-width="2"/>`
      );
    case 'air_strike':
      return svgWrap(
        40,
        40,
        `${defs}
        <path d="M4 20 L16 11 L13 20 L16 29 Z" fill="#fb923c"/>
        <circle cx="24" cy="20" r="11" fill="url(#coreG)" stroke="${outline}" stroke-width="2.2"/>
        <circle cx="21" cy="17" r="3.5" fill="#ffffff" opacity="0.75"/>`
      );
    case 'gravity_well':
    default:
      return svgWrap(
        40,
        40,
        `${defs}
        <ellipse cx="20" cy="20" rx="16" ry="7" transform="rotate(-24 20 20)" fill="none" stroke="url(#coreG)" stroke-width="2.8"/>
        <circle cx="20" cy="20" r="10" fill="#170a2b" stroke="${tLight}" stroke-width="2.4"/>
        <circle cx="20" cy="20" r="5" fill="#e879f9"/>`
      );
  }
}

/** 4 Companion Mascots rendered in Store/Wardrobe AND beside Hero on Battlefield */
export function svgCompanionSprite(
  id: 'ui_pet_none' | 'pet_war_falcon' | 'pet_arcane_owl' | 'pet_siege_hound' | 'pet_baby_dragon',
): string {
  const outline = '#121826';

  if (id === 'ui_pet_none') {
    return svgWrap(
      64,
      64,
      `<rect x="6" y="6" width="52" height="52" rx="14" fill="#1e293b" stroke="#64748b" stroke-width="2.5"/>
       <circle cx="32" cy="32" r="16" fill="none" stroke="#94a3b8" stroke-width="3" stroke-dasharray="6 4"/>
       <line x1="21" y1="21" x2="43" y2="43" stroke="#94a3b8" stroke-width="3.2" stroke-linecap="round"/>`
    );
  }

  if (id === 'pet_war_falcon') {
    return svgWrap(
      64,
      64,
      `<defs>
        <linearGradient id="fBody" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#d97706"/>
          <stop offset="55%" stop-color="#92400e"/>
          <stop offset="100%" stop-color="#451a03"/>
        </linearGradient>
        <linearGradient id="fGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="100%" stop-color="#ca8a04"/>
        </linearGradient>
      </defs>
      <!-- Sweeping wings -->
      <path d="M8 22 C16 14 26 18 30 28 L16 36 C10 34 6 28 8 22 Z" fill="url(#fBody)" stroke="${outline}" stroke-width="2.2"/>
      <path d="M56 20 C48 13 38 18 34 28 L48 36 C54 34 58 27 56 20 Z" fill="url(#fBody)" stroke="${outline}" stroke-width="2.2"/>
      <!-- Chest & tail -->
      <polygon points="27,46 37,46 35,58 29,58" fill="#78350f" stroke="${outline}" stroke-width="2"/>
      <ellipse cx="32" cy="35" rx="11" ry="13" fill="#fef3c7" stroke="${outline}" stroke-width="2.2"/>
      <!-- Hooded royal falcon head -->
      <circle cx="32" cy="21" r="10" fill="url(#fBody)" stroke="${outline}" stroke-width="2.2"/>
      <path d="M23 19 Q32 13 41 19 L39 24 Q32 20 25 24 Z" fill="url(#fGold)" stroke="${outline}" stroke-width="1.6"/>
      <polygon points="32,23 36,27 32,30 28,27" fill="#facc15" stroke="${outline}" stroke-width="1.5"/>
      <circle cx="28" cy="22" r="2" fill="#ffffff"/><circle cx="28.4" cy="22" r="1" fill="#090d16"/>
      <circle cx="36" cy="22" r="2" fill="#ffffff"/><circle cx="36.4" cy="22" r="1" fill="#090d16"/>`
    );
  }

  if (id === 'pet_arcane_owl') {
    return svgWrap(
      64,
      64,
      `<defs>
        <linearGradient id="oBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="60%" stop-color="#bae6fd"/>
          <stop offset="100%" stop-color="#0284c7"/>
        </linearGradient>
      </defs>
      <!-- Wings -->
      <path d="M12 30 C8 38 12 48 20 49 L24 34 Z" fill="#7dd3fc" stroke="${outline}" stroke-width="2.2"/>
      <path d="M52 30 C56 38 52 48 44 49 L40 34 Z" fill="#7dd3fc" stroke="${outline}" stroke-width="2.2"/>
      <!-- Plump snowy owl body -->
      <ellipse cx="32" cy="38" rx="14" ry="16" fill="url(#oBody)" stroke="${outline}" stroke-width="2.4"/>
      <!-- Wizard scarf -->
      <path d="M20 29 Q32 35 44 29 L42 35 Q32 40 22 35 Z" fill="#6366f1" stroke="${outline}" stroke-width="1.8"/>
      <!-- Owl head & glowing cyan eyes -->
      <circle cx="32" cy="21" r="12" fill="#f8fafc" stroke="${outline}" stroke-width="2.4"/>
      <polygon points="20,12 26,15 22,20" fill="#bae6fd" stroke="${outline}" stroke-width="1.8"/>
      <polygon points="44,12 38,15 42,20" fill="#bae6fd" stroke="${outline}" stroke-width="1.8"/>
      <circle cx="27" cy="21" r="4.2" fill="#fef08a" stroke="${outline}" stroke-width="1.6"/>
      <circle cx="27" cy="21" r="2" fill="#0f172a"/>
      <circle cx="37" cy="21" r="4.2" fill="#fef08a" stroke="${outline}" stroke-width="1.6"/>
      <circle cx="37" cy="21" r="2" fill="#0f172a"/>
      <polygon points="32,23 35,27 29,27" fill="#f59e0b" stroke="${outline}" stroke-width="1.4"/>
      <!-- Tiny wizard hat -->
      <polygon points="24,11 33,2 40,12" fill="#4338ca" stroke="${outline}" stroke-width="1.8"/>`
    );
  }

  if (id === 'pet_siege_hound') {
    return svgWrap(
      64,
      64,
      `<defs>
        <linearGradient id="hFur" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#d97706"/>
          <stop offset="60%" stop-color="#92400e"/>
          <stop offset="100%" stop-color="#451a03"/>
        </linearGradient>
      </defs>
      <!-- Body & legs -->
      <rect x="14" y="34" width="32" height="16" rx="7" fill="url(#hFur)" stroke="${outline}" stroke-width="2.4"/>
      <rect x="16" y="45" width="8" height="11" rx="3" fill="#78350f" stroke="${outline}" stroke-width="2"/>
      <rect x="36" y="45" width="8" height="11" rx="3" fill="#78350f" stroke="${outline}" stroke-width="2"/>
      <!-- Steel saddle armor -->
      <rect x="20" y="32" width="18" height="12" rx="3" fill="#64748b" stroke="${outline}" stroke-width="2"/>
      <circle cx="29" cy="38" r="2.6" fill="#facc15"/>
      <!-- Head & floppy ears -->
      <circle cx="44" cy="26" r="11" fill="url(#hFur)" stroke="${outline}" stroke-width="2.4"/>
      <ellipse cx="36" cy="25" rx="4.2" ry="7.5" fill="#451a03" stroke="${outline}" stroke-width="1.8"/>
      <circle cx="47" cy="24" r="2.2" fill="#090d16"/>
      <circle cx="46.4" cy="23.2" r="0.8" fill="#ffffff"/>
      <ellipse cx="53" cy="28" rx="4.5" ry="3.2" fill="#fef3c7" stroke="${outline}" stroke-width="1.8"/>
      <circle cx="55.5" cy="27" r="2.2" fill="#090d16"/>
      <!-- Wagging tail -->
      <path d="M14 38 Q7 30 11 24" fill="none" stroke="#92400e" stroke-width="4.5" stroke-linecap="round"/>`
    );
  }

  // pet_baby_dragon (Mythic Ember Drake)
  return svgWrap(
    64,
    64,
    `<defs>
      <linearGradient id="drG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f43f5e"/>
        <stop offset="55%" stop-color="#b91c1c"/>
        <stop offset="100%" stop-color="#4c0519"/>
      </linearGradient>
      <linearGradient id="drGold" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="100%" stop-color="#d97706"/>
      </linearGradient>
    </defs>
    <!-- Bat-like golden-edged dragon wings -->
    <path d="M8 20 L24 28 L12 39 L6 31 Z" fill="#f97316" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M56 18 L40 28 L52 39 L58 30 Z" fill="#f97316" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
    <!-- Fiery curling tail -->
    <path d="M18 46 Q8 52 14 58" fill="none" stroke="#b91c1c" stroke-width="4.5" stroke-linecap="round"/>
    <circle cx="13" cy="57" r="4" fill="#fde047"/>
    <!-- Armored belly & body -->
    <ellipse cx="32" cy="39" rx="13" ry="13" fill="url(#drG)" stroke="${outline}" stroke-width="2.4"/>
    <ellipse cx="32" cy="41" rx="7.5" ry="9" fill="url(#drGold)" stroke="${outline}" stroke-width="1.6"/>
    <!-- Horned baby dragon head -->
    <polygon points="22,14 18,5 27,12" fill="url(#drGold)" stroke="${outline}" stroke-width="1.8"/>
    <polygon points="42,14 46,5 37,12" fill="url(#drGold)" stroke="${outline}" stroke-width="1.8"/>
    <circle cx="32" cy="22" r="11.5" fill="url(#drG)" stroke="${outline}" stroke-width="2.4"/>
    <circle cx="27" cy="21" r="3" fill="#fef08a" stroke="${outline}" stroke-width="1.5"/>
    <circle cx="27.5" cy="21" r="1.3" fill="#090d16"/>
    <circle cx="37" cy="21" r="3" fill="#fef08a" stroke="${outline}" stroke-width="1.5"/>
    <circle cx="37.5" cy="21" r="1.3" fill="#090d16"/>
    <!-- Puff of fire spark -->
    <circle cx="48" cy="27" r="3.5" fill="#fde047"/>
    <circle cx="52" cy="25" r="2.2" fill="#fb923c"/>`
  );
}

/** Medieval Emote additions: bullseye, tavern, jester */
export function svgExtraMedievalEmote(id: EmoteId): string | null {
  const outline = '#121826';
  if (id === 'bullseye') {
    return svgWrap(
      72,
      72,
      `<circle cx="36" cy="36" r="28" fill="#ef4444" stroke="${outline}" stroke-width="2.8"/>
       <circle cx="36" cy="36" r="20" fill="#fef3c7" stroke="${outline}" stroke-width="2"/>
       <circle cx="36" cy="36" r="12" fill="#ef4444" stroke="${outline}" stroke-width="2"/>
       <circle cx="36" cy="36" r="5" fill="#facc15" stroke="${outline}" stroke-width="1.8"/>
       <!-- Arrow stuck dead center -->
       <line x1="36" y1="36" x2="62" y2="12" stroke="#78350f" stroke-width="4.5" stroke-linecap="round"/>
       <polygon points="56,10 66,8 63,18" fill="#22c55e" stroke="${outline}" stroke-width="1.8"/>`
    );
  }
  if (id === 'tavern') {
    return svgWrap(
      72,
      72,
      `<!-- Foaming medieval oak ale tankard -->
       <path d="M48 28 C59 28 60 48 48 48" fill="none" stroke="#eab308" stroke-width="6" stroke-linecap="round"/>
       <rect x="16" y="22" width="34" height="38" rx="6" fill="#92400e" stroke="${outline}" stroke-width="2.8"/>
       <rect x="16" y="30" width="34" height="6" fill="#eab308" stroke="${outline}" stroke-width="1.8"/>
       <rect x="16" y="48" width="34" height="6" fill="#eab308" stroke="${outline}" stroke-width="1.8"/>
       <!-- Creamy foam crown -->
       <circle cx="22" cy="20" r="8" fill="#fefce8" stroke="${outline}" stroke-width="2"/>
       <circle cx="33" cy="17" r="9.5" fill="#ffffff" stroke="${outline}" stroke-width="2"/>
       <circle cx="44" cy="20" r="8" fill="#fefce8" stroke="${outline}" stroke-width="2"/>`
    );
  }
  if (id === 'jester') {
    return svgWrap(
      72,
      72,
      `<!-- Medieval Royal Jester Cap -->
       <path d="M16 46 C10 24 22 14 36 28 C50 14 62 24 56 46 Z" fill="#a855f7" stroke="${outline}" stroke-width="2.8" stroke-linejoin="round"/>
       <path d="M36 28 C44 10 56 10 58 26 L44 46 Z" fill="#ef4444" stroke="${outline}" stroke-width="2.4" stroke-linejoin="round"/>
       <path d="M22 46 L36 12 L50 46 Z" fill="#facc15" stroke="${outline}" stroke-width="2.4" stroke-linejoin="round"/>
       <rect x="14" y="44" width="44" height="11" rx="4" fill="#1e293b" stroke="${outline}" stroke-width="2.4"/>
       <!-- Golden jester bells -->
       <circle cx="14" cy="24" r="5" fill="#fde047" stroke="${outline}" stroke-width="1.8"/>
       <circle cx="36" cy="10" r="5.5" fill="#fde047" stroke="${outline}" stroke-width="1.8"/>
       <circle cx="58" cy="24" r="5" fill="#fde047" stroke="${outline}" stroke-width="1.8"/>`
    );
  }
  return null;
}

/** Extra Medieval Store Icons (new Weapon Skins, Trails, Explosions, Banners, Scenery Thumbnails) */
export function svgExtraMedievalIcon(id: string): string {
  const outline = '#121826';
  const map: Record<string, { bg: string; c1: string; c2: string; c3: string; shape: 'banner' | 'scene' | 'trail' | 'exp' }> = {
    ui_trail_embers: { bg: '#2b120b', c1: '#fef08a', c2: '#fb923c', c3: '#dc2626', shape: 'trail' },
    ui_trail_frost: { bg: '#082f49', c1: '#ffffff', c2: '#7dd3fc', c3: '#0284c7', shape: 'trail' },
    ui_trail_valkyrie: { bg: '#2c1f05', c1: '#ffffff', c2: '#fde047', c3: '#ea580c', shape: 'trail' },
    ui_trail_dragon: { bg: '#2c0a12', c1: '#fef08a', c2: '#f43f5e', c3: '#7f1d1d', shape: 'trail' },
    ui_exp_alchemy: { bg: '#062c1e', c1: '#fef9c3', c2: '#4ade80', c3: '#15803d', shape: 'exp' },
    ui_exp_valkyrie: { bg: '#2e1d04', c1: '#ffffff', c2: '#facc15', c3: '#d97706', shape: 'exp' },
    ui_exp_dragon: { bg: '#2b090e', c1: '#fef08a', c2: '#fb923c', c3: '#991b1b', shape: 'exp' },
    ui_banner_standard: { bg: '#132445', c1: '#fef08a', c2: '#3b82f6', c3: '#1e3a8a', shape: 'banner' },
    ui_banner_archer: { bg: '#0b2b18', c1: '#fef08a', c2: '#22c55e', c3: '#14532d', shape: 'banner' },
    ui_banner_shieldmaiden: { bg: '#0c2340', c1: '#e0f2fe', c2: '#38bdf8', c3: '#1d4ed8', shape: 'banner' },
    ui_banner_inferno: { bg: '#2f1108', c1: '#fef08a', c2: '#f97316', c3: '#b91c1c', shape: 'banner' },
    ui_banner_archmage: { bg: '#1e1342', c1: '#f0abfc', c2: '#818cf8', c3: '#4338ca', shape: 'banner' },
    ui_banner_celestial: { bg: '#301b05', c1: '#ffffff', c2: '#facc15', c3: '#b45309', shape: 'banner' },
    ui_scene_sunlit: { bg: '#1d4ed8', c1: '#fef08a', c2: '#38bdf8', c3: '#d97706', shape: 'scene' },
    ui_scene_winter: { bg: '#0c4a6e', c1: '#ffffff', c2: '#7dd3fc', c3: '#1d4ed8', shape: 'scene' },
    ui_scene_wizard: { bg: '#1e1b4b', c1: '#38bdf8', c2: '#818cf8', c3: '#6b21a8', shape: 'scene' },
    ui_scene_ember: { bg: '#450a0a', c1: '#fef08a', c2: '#f97316', c3: '#991b1b', shape: 'scene' },
  };
  const cfg = map[id] ?? { bg: '#1e293b', c1: '#ffffff', c2: '#facc15', c3: '#b45309', shape: 'banner' };

  if (cfg.shape === 'scene') {
    return svgWrap(
      64,
      64,
      `<defs>
        <linearGradient id="scSky" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${cfg.bg}"/>
          <stop offset="100%" stop-color="${cfg.c2}"/>
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="12" fill="url(#scSky)" stroke="${cfg.c1}" stroke-width="2.5"/>
      <circle cx="32" cy="20" r="8" fill="${cfg.c1}" opacity="0.9"/>
      <!-- Castle silhouette -->
      <path d="M8 54 L8 26 L15 26 L15 31 L20 31 L20 26 L26 26 L26 38 L38 38 L38 26 L44 26 L44 31 L49 31 L49 26 L56 26 L56 54 Z"
        fill="#1e293b" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M27 54 L27 44 A5 5 0 0 1 37 44 L37 54 Z" fill="${cfg.c3}"/>`
    );
  }

  if (cfg.shape === 'banner') {
    return svgWrap(
      64,
      64,
      `<rect x="4" y="4" width="56" height="56" rx="12" fill="${cfg.bg}" stroke="${cfg.c1}" stroke-width="2.5"/>
       <line x1="14" y1="12" x2="50" y2="12" stroke="#eab308" stroke-width="4" stroke-linecap="round"/>
       <path d="M18 13 L46 13 L46 44 L32 54 L18 44 Z" fill="${cfg.c2}" stroke="${outline}" stroke-width="2.2" stroke-linejoin="round"/>
       <path d="M22 17 L42 17 L42 42 L32 49 L22 42 Z" fill="none" stroke="${cfg.c1}" stroke-width="1.6"/>
       <polygon points="32,22 35,29 42,29.5 36.5,34 38,41 32,37 26,41 27.5,34 22,29.5 29,29" fill="${cfg.c1}"/>`
    );
  }

  if (cfg.shape === 'trail') {
    return svgWrap(
      64,
      64,
      `<rect x="4" y="4" width="56" height="56" rx="12" fill="${cfg.bg}" stroke="${cfg.c2}" stroke-width="2.5"/>
       <path d="M11 50 Q24 27 48 16" fill="none" stroke="${cfg.c2}" stroke-width="11" stroke-linecap="round"/>
       <path d="M13 50 Q26 29 48 16" fill="none" stroke="${cfg.c1}" stroke-width="3.6" stroke-linecap="round"/>
       <circle cx="48" cy="16" r="8.5" fill="${cfg.c1}" stroke="${outline}" stroke-width="2"/>`
    );
  }

  return svgWrap(
    64,
    64,
    `<rect x="4" y="4" width="56" height="56" rx="12" fill="${cfg.bg}" stroke="${cfg.c1}" stroke-width="2.5"/>
     <polygon points="32,8 37,22 52,16 42,29 56,36 41,40 46,54 32,44 18,54 23,40 8,36 22,29 12,16 27,22"
       fill="${cfg.c2}" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
     <circle cx="32" cy="32" r="8.5" fill="${cfg.c1}"/>`
  );
}
