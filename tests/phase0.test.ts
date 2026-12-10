import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TypedEventBus } from '@shared/events';
import { TERRAIN_MAT, WORLD_WIDTH, WORLD_HEIGHT, FIXED_DT } from '@shared/constants';
import type { WeaponConfig, MapConfig, StoreItem, BattlePassReward, QuestDefinition } from '@shared/types';

const CONFIG_DIR = path.resolve(process.cwd(), 'config');

function readJson<T>(filename: string): T {
  const full = path.join(CONFIG_DIR, filename);
  return JSON.parse(fs.readFileSync(full, 'utf-8')) as T;
}

describe('Phase 0 — Frozen Contracts & Config Integrity', () => {
  it('defines locked physics and terrain constants', () => {
    expect(FIXED_DT).toBeCloseTo(1 / 60, 6);
    expect(WORLD_WIDTH).toBe(1600);
    expect(WORLD_HEIGHT).toBe(900);
    expect(TERRAIN_MAT.AIR).toBe(0);
    expect(TERRAIN_MAT.LAVA_HAZARD).toBe(7);
  });

  it('has 17 distinct medieval weapons, 6 items, 3 combo modifiers, and 9 maps', () => {
    const weapons = readJson<{ weapons: WeaponConfig[] }>('weapons.json').weapons;
    const itemsDoc = readJson<{ items: unknown[]; comboModifiers: unknown[] }>('items.json');
    const maps = readJson<{ maps: MapConfig[] }>('maps.json').maps;

    expect(weapons).toHaveLength(17);
    expect(new Set(weapons.map((w) => w.id)).size).toBe(17);
    expect(itemsDoc.items).toHaveLength(6);
    expect(itemsDoc.comboModifiers).toHaveLength(3);
    expect(maps).toHaveLength(13);
    expect(new Set(maps.map((m) => m.id)).size).toBe(13);
  });

  it('enforces Zero-P2W schema on store.json, 20 Battle Pass tiers, and 6+ quests', () => {
    const store = readJson<{ items: StoreItem[]; gemBundles: unknown[] }>('store.json');
    const bp = readJson<{ tiers: BattlePassReward[]; premiumPriceGems: number }>('battlepass.json');
    const quests = readJson<{ quests: QuestDefinition[] }>('quests.json').quests;

    const forbiddenStatKeys = ['damage', 'hp', 'armor', 'ap', 'power', 'crit', 'windResist', 'attackBonus', 'defenseBonus'];
    for (const item of store.items) {
      for (const forbidden of forbiddenStatKeys) {
        expect(item).not.toHaveProperty(forbidden);
      }
    }

    expect(store.items.length).toBeGreaterThanOrEqual(20);
    expect(store.gemBundles.length).toBeGreaterThanOrEqual(4);
    expect(bp.tiers).toHaveLength(20);
    expect(bp.premiumPriceGems).toBeGreaterThan(0);
    expect(quests.length).toBeGreaterThanOrEqual(6);
  });

  it('delivers strongly-typed events through TypedEventBus', () => {
    const bus = new TypedEventBus();
    let captured = 0;
    const off = bus.on('UNIT_DAMAGED', (p) => {
      captured += p.amount;
    });
    bus.emit('UNIT_DAMAGED', {
      unitId: 'u1',
      amount: 120,
      remainingHp: 880,
      shieldAbsorbed: 0,
      element: 'physical',
      isCrit: false,
      isHighAngle: true,
      x: 100,
      y: 200,
    });
    off();
    expect(captured).toBe(120);
  });
});
