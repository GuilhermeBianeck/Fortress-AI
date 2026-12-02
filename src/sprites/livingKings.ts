import manifest from '../../asset-workbench/living-kings-v6/manifest.json';

export type LivingKingSide = 'left' | 'right';
export type LivingKingPart = 'body' | 'chest' | 'cape' | 'arm' | 'head_open' | 'head_closed';

export interface LivingKingAssetMeta {
  name: string;
  side: string;
  part: string;
  path: string;
  width: number;
  height: number;
  anchor: { x: number; y: number };
  pivot: { x: number; y: number };
}

const urls = import.meta.glob<string>('../../asset-workbench/living-kings-v6/runtime/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const images = new Map<string, HTMLImageElement>();
let loading: Promise<void> | undefined;

const key = (side: LivingKingSide, part: LivingKingPart) =>
  `${side === 'left' ? 'ember' : 'ivory'}_${part}`;

export const livingKings = {
  unitHeight: manifest.unitHeight ?? 320,
  count: manifest.assets.length,
  url(side: LivingKingSide, part: LivingKingPart): string {
    return urls[`../../asset-workbench/living-kings-v6/runtime/${key(side, part)}.png`] ?? '';
  },
  metadata(side: LivingKingSide, part: LivingKingPart): LivingKingAssetMeta {
    return manifest.assets.find((asset) => asset.name === key(side, part)) as LivingKingAssetMeta;
  },
  get(side: LivingKingSide, part: LivingKingPart): HTMLImageElement | undefined {
    return images.get(key(side, part));
  },
  get loaded(): number {
    return images.size;
  },
  load(): Promise<void> {
    if (typeof Image === 'undefined') return Promise.resolve();
    return (loading ??= Promise.all(
      manifest.assets.map(
        (asset) =>
          new Promise<void>((resolve) => {
            const url = this.url(asset.side as LivingKingSide, asset.part as LivingKingPart);
            if (!url) {
              resolve();
              return;
            }
            const image = new Image();
            image.onload = () => {
              images.set(asset.name, image);
              resolve();
            };
            image.onerror = () => {
              console.warn(`[Living kings] Unavailable: ${asset.name}`);
              resolve();
            };
            image.src = url;
          }),
      ),
    ).then(() => {
      console.info(`[Living kings] Loaded ${images.size}/${manifest.assets.length}`);
    }));
  },
};
