// Browser Asset Loader — loads generated weapon/UI/VFX PNGs from /assets-manifest.json
// AND the hand-painted Royal War artwork (battle-v5 scenery/textures, living-kings-v6 cutouts,
// cartoon-v1/v2/v3 cannons & kings).

import type { AssetManifest, AssetManifestEntry } from '@shared/types';
import type { AssetImageMap } from '@animation/rig';
import { battleArt } from '@sprites/battleArt';
import { cartoon } from '@sprites/cartoon';
import { kingReactions } from '@sprites/kingReactions';
import { livingKings } from '@sprites/livingKings';

export interface LoadedAssets {
  manifest: AssetManifest;
  entriesById: Map<string, AssetManifestEntry>;
  images: AssetImageMap;
  textureData: Map<string, ImageData>;
  loadedCount: number;
  failedIds: string[];
}

let cachedPromise: Promise<LoadedAssets> | null = null;
let cachedAssets: LoadedAssets | null = null;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load asset image: ${url}`));
    img.src = url;
  });
}

function extractImageData(img: HTMLImageElement): ImageData | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  if (c.width <= 0 || c.height <= 0) return null;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  try {
    return ctx.getImageData(0, 0, c.width, c.height);
  } catch {
    return null;
  }
}

export function getLoadedAssetsSync(): LoadedAssets | null {
  return cachedAssets;
}

export function getAssetUrl(assetId: string): string | null {
  const entry = cachedAssets?.entriesById.get(assetId);
  if (!entry) return null;
  return `/${entry.path}`;
}

export function loadAllAssets(): Promise<LoadedAssets> {
  if (cachedAssets) return Promise.resolve(cachedAssets);
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    const [res] = await Promise.all([
      fetch('/assets-manifest.json'),
      battleArt.load().catch(() => undefined),
      livingKings.load().catch(() => undefined),
      cartoon.load().catch(() => undefined),
      kingReactions.load().catch(() => undefined),
    ]);

    if (!res.ok) {
      throw new Error(`Failed to fetch /assets-manifest.json (${res.status})`);
    }
    const manifest = (await res.json()) as AssetManifest;
    const entriesById = new Map<string, AssetManifestEntry>();
    const images: AssetImageMap = {};
    const textureData = new Map<string, ImageData>();
    const failedIds: string[] = [];

    // Extract hand-painted terrain textures from battle-v5 artwork
    const paintedEarth = battleArt.get('earth');
    if (paintedEarth) {
      const idata = extractImageData(paintedEarth);
      if (idata) textureData.set('painted_earth', idata);
    }
    const paintedStone = battleArt.get('stone');
    if (paintedStone) {
      const idata = extractImageData(paintedStone);
      if (idata) textureData.set('painted_stone', idata);
    }
    const paintedGrass = battleArt.get('grass');
    if (paintedGrass) {
      const idata = extractImageData(paintedGrass);
      if (idata) textureData.set('painted_grass', idata);
    }

    const tasks = manifest.assets.map(async (entry) => {
      entriesById.set(entry.id, entry);
      const url = `/${entry.path}`;
      try {
        const img = await loadImage(url);
        images[entry.id] = img;
        // Pre-extract ImageData for tileable terrain & surface textures
        if (
          entry.id.endsWith('_soil') ||
          entry.id.endsWith('_stone') ||
          entry.id.endsWith('_bedrock') ||
          entry.id.startsWith('tex_')
        ) {
          const idata = extractImageData(img);
          if (idata) textureData.set(entry.id, idata);
        }
      } catch {
        failedIds.push(entry.id);
      }
    });

    await Promise.all(tasks);

    const loaded: LoadedAssets = {
      manifest,
      entriesById,
      images,
      textureData,
      loadedCount: Object.keys(images).length + battleArt.loaded + livingKings.loaded,
      failedIds,
    };
    cachedAssets = loaded;
    return loaded;
  })();

  return cachedPromise;
}
