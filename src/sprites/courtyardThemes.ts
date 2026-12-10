// Maps equippable Courtyard Scenery cosmetic IDs to both panoramic 16:9 (Desktop/Landscape)
// and bespoke vertical 9:16 (iPhone, iPad Portrait, Foldable Duo) Nano Banana AAA backdrops.
import { royalMenu } from './royalMenu';
import winterCourtyardUrl from '../assets/art/courtyard-winter.webp';
import wizardCourtyardUrl from '../assets/art/courtyard-wizard.webp';
import emberCourtyardUrl from '../assets/art/courtyard-ember.webp';
import christmasCourtyardUrl from '../assets/art/courtyard-christmas.webp';
import sunlitMobileUrl from '../assets/art/courtyard-mobile-sunlit.webp';
import winterMobileUrl from '../assets/art/courtyard-mobile-winter.webp';
import wizardMobileUrl from '../assets/art/courtyard-mobile-wizard.webp';
import emberMobileUrl from '../assets/art/courtyard-mobile-ember.webp';
import christmasMobileUrl from '../assets/art/courtyard-mobile-christmas.webp';

export interface CourtyardThemeMeta {
  id: string;
  name: string;
  imageUrl: string;
  mobileImageUrl: string;
  vignetteTint: string;
  accentGlow: string;
  particlePrimary: string;
  particleSecondary: string;
  rayTint: string;
  isFestiveSnow?: boolean;
}

export const COURTYARD_THEMES: Record<string, CourtyardThemeMeta> = {
  scene_sunlit_courtyard: {
    id: 'scene_sunlit_courtyard',
    name: 'Sunlit Royal Courtyard',
    imageUrl: royalMenu.url('courtyard'),
    mobileImageUrl: sunlitMobileUrl,
    vignetteTint: 'rgba(8, 17, 36, 0.28)',
    accentGlow: '#f5b82e',
    particlePrimary: '#ffe37a',
    particleSecondary: '#ff9632',
    rayTint: 'rgba(255, 224, 130, 0.16)',
  },
  scene_winter_bastion: {
    id: 'scene_winter_bastion',
    name: 'Frostpeak Winter Citadel',
    imageUrl: winterCourtyardUrl,
    mobileImageUrl: winterMobileUrl,
    vignetteTint: 'rgba(10, 26, 52, 0.32)',
    accentGlow: '#7dd3fc',
    particlePrimary: '#e0f7ff',
    particleSecondary: '#5ef2c8',
    rayTint: 'rgba(110, 240, 220, 0.14)',
  },
  scene_wizard_observatory: {
    id: 'scene_wizard_observatory',
    name: 'Starweaver Twilight Spire',
    imageUrl: wizardCourtyardUrl,
    mobileImageUrl: wizardMobileUrl,
    vignetteTint: 'rgba(15, 16, 48, 0.34)',
    accentGlow: '#c084fc',
    particlePrimary: '#e4b8ff',
    particleSecondary: '#6ce8ff',
    rayTint: 'rgba(174, 132, 255, 0.16)',
  },
  scene_ember_citadel: {
    id: 'scene_ember_citadel',
    name: 'Obsidian Ember Stronghold',
    imageUrl: emberCourtyardUrl,
    mobileImageUrl: emberMobileUrl,
    vignetteTint: 'rgba(34, 12, 10, 0.34)',
    accentGlow: '#fb923c',
    particlePrimary: '#ffb347',
    particleSecondary: '#ff4d2e',
    rayTint: 'rgba(255, 136, 56, 0.16)',
  },
  scene_christmas_wonderland: {
    id: 'scene_christmas_wonderland',
    name: 'Christmas Royal Citadel',
    imageUrl: christmasCourtyardUrl,
    mobileImageUrl: christmasMobileUrl,
    vignetteTint: 'rgba(9, 20, 44, 0.26)',
    accentGlow: '#ef4444',
    particlePrimary: '#ffffff',
    particleSecondary: '#fde047',
    rayTint: 'rgba(110, 248, 202, 0.18)',
    isFestiveSnow: true,
  },
};

export function resolveCourtyardTheme(courtyardThemeId?: string): CourtyardThemeMeta {
  if (courtyardThemeId && courtyardThemeId in COURTYARD_THEMES) {
    return COURTYARD_THEMES[courtyardThemeId]!;
  }
  return COURTYARD_THEMES.scene_sunlit_courtyard!;
}
