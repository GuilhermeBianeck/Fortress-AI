// Maps equippable Courtyard Scenery cosmetic IDs to their painted 16:9 AAA backdrops.
import { royalMenu } from './royalMenu';
import winterCourtyardUrl from '../assets/art/courtyard-winter.webp';
import wizardCourtyardUrl from '../assets/art/courtyard-wizard.webp';
import emberCourtyardUrl from '../assets/art/courtyard-ember.webp';

export interface CourtyardThemeMeta {
  id: string;
  name: string;
  imageUrl: string;
  vignetteTint: string;
  accentGlow: string;
}

export const COURTYARD_THEMES: Record<string, CourtyardThemeMeta> = {
  scene_sunlit_courtyard: {
    id: 'scene_sunlit_courtyard',
    name: 'Sunlit Royal Courtyard',
    imageUrl: royalMenu.url('courtyard'),
    vignetteTint: 'rgba(8, 17, 36, 0.34)',
    accentGlow: '#f5b82e',
  },
  scene_winter_bastion: {
    id: 'scene_winter_bastion',
    name: 'Frostpeak Winter Citadel',
    imageUrl: winterCourtyardUrl,
    vignetteTint: 'rgba(10, 26, 52, 0.38)',
    accentGlow: '#7dd3fc',
  },
  scene_wizard_observatory: {
    id: 'scene_wizard_observatory',
    name: 'Starweaver Twilight Spire',
    imageUrl: wizardCourtyardUrl,
    vignetteTint: 'rgba(15, 16, 48, 0.42)',
    accentGlow: '#c084fc',
  },
  scene_ember_citadel: {
    id: 'scene_ember_citadel',
    name: 'Obsidian Ember Stronghold',
    imageUrl: emberCourtyardUrl,
    vignetteTint: 'rgba(34, 12, 10, 0.40)',
    accentGlow: '#fb923c',
  },
};

export function resolveCourtyardTheme(courtyardThemeId?: string): CourtyardThemeMeta {
  if (courtyardThemeId && courtyardThemeId in COURTYARD_THEMES) {
    return COURTYARD_THEMES[courtyardThemeId]!;
  }
  return COURTYARD_THEMES.scene_sunlit_courtyard!;
}
