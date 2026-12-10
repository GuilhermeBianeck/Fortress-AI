// Reactive Single-Player Story Campaign Store (progress, stars, timed PvE perks,
// tactical supply grants, and unlockable custom Sound Packs).
// Zero DOM imports — compatible with React useSyncExternalStore and pure Node Vitest tests.

import { createSafeStorage, type StorageAdapter } from '@economy/ledger';
import type { ProfileStore } from '@economy/profileStore';
import type { ItemId, StorySoundId } from '@shared/types';
import {
  STORY_PERKS,
  STORY_QUESTS,
  STORY_SOUNDS,
  getStoryStage,
  type StoryPerkDef,
  type StoryPerkId,
  type StorySoundDef,
  type StoryStageDef,
} from './storyData';

const DEFAULT_STORY_STORAGE_KEY = 'fortress_ai:story:v1';

export interface StoryStageRecord {
  stage: number;
  stars: 1 | 2 | 3;
  bestTurns: number;
  objectiveCompleted: boolean;
  completedAt: number;
}

export interface ActiveStoryPerk {
  perkId: StoryPerkId;
  activatedAt: number;
  expiresAt: number;
}

export interface StoryBattleMetrics {
  won: boolean;
  turns: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  usedItemCount: number;
  usedModifierCount: number;
  remainingHpPct: number; // 0..100
  bossDefeated: boolean;
}

export interface StoryCompletionSummary {
  stage: number;
  stageTitle: string;
  won: boolean;
  firstClear: boolean;
  starsEarned: 0 | 1 | 2 | 3;
  bestStars: 0 | 1 | 2 | 3;
  objectiveCompleted: boolean;
  objectiveLabel: string;
  speedBonusEarned: boolean;
  goldAwarded: number;
  xpAwarded: number;
  goldMultiplierApplied: number;
  xpMultiplierApplied: number;
  activatedPerk: StoryPerkDef | null;
  perkExpiresAt: number | null;
  unlockedSound: StorySoundDef | null;
  soundNewlyUnlocked: boolean;
  grantedCosmeticId: string | null;
  cosmeticNewlyUnlocked: boolean;
  grantedSupplyLabel: string | null;
  nextStageUnlocked: number | null;
}

export interface AggregatePvEPerkEffects {
  extendedAimSight: boolean;
  openingShieldHp: number;
  bonusMaxAp: number;
  goldMultiplier: number;
  xpMultiplier: number;
  extraItemUses: Partial<Record<ItemId, number>>;
  activePerkIds: StoryPerkId[];
}

export interface StorySnapshot {
  version: number;
  highestUnlockedStage: number;
  completedStages: Readonly<Record<number, StoryStageRecord>>;
  activePerks: readonly ActiveStoryPerk[];
  unlockedSounds: readonly StorySoundId[];
  equippedSoundId: StorySoundId | null;
  supplyBonuses: Readonly<Partial<Record<ItemId, number>>>;
  totalStars: number;
  maxStars: number;
  completedCount: number;
}

interface PersistedStoryState {
  highestUnlockedStage: number;
  completedStages: Record<number, StoryStageRecord>;
  activePerks: Record<string, ActiveStoryPerk>;
  unlockedSounds: StorySoundId[];
  equippedSoundId: StorySoundId | null;
  supplyBonuses: Partial<Record<ItemId, number>>;
}

export type StoryListener = () => void;

export function evaluateProObjective(
  stage: StoryStageDef,
  metrics: StoryBattleMetrics,
): boolean {
  const obj = stage.objective;
  switch (obj.type) {
    case 'damage_dealt':
      return metrics.damageDealt >= obj.target;
    case 'accuracy_pct': {
      if (metrics.shotsFired <= 0) return false;
      const pct = (metrics.shotsHit / metrics.shotsFired) * 100;
      return pct >= obj.target;
    }
    case 'use_item':
      return metrics.usedItemCount >= obj.target;
    case 'use_modifier':
      return metrics.usedModifierCount >= obj.target;
    case 'use_item_or_pitfall':
      return metrics.usedItemCount >= obj.target || metrics.pitfallKills >= obj.target;
    case 'use_item_or_modifier':
      return metrics.usedItemCount >= obj.target || metrics.usedModifierCount >= obj.target;
    case 'elemental_reaction':
      return metrics.elementalReactions >= obj.target;
    case 'high_angle_hit':
      return metrics.highAngleHits >= obj.target;
    case 'high_angle_or_reaction':
      return metrics.highAngleHits >= obj.target || metrics.elementalReactions >= obj.target;
    case 'pitfall_or_high_angle':
      return metrics.pitfallKills >= obj.target || metrics.highAngleHits >= obj.target;
    case 'win_within_turns':
      return metrics.won && metrics.turns <= obj.target;
    case 'hp_remaining_pct':
      return metrics.won && metrics.remainingHpPct >= obj.target;
    case 'boss_slayer':
      return metrics.won && (metrics.bossDefeated || stage.stage === 20);
  }
}

export class StoryStore {
  private readonly storage: StorageAdapter;
  private readonly storageKey: string;
  private readonly listeners = new Set<StoryListener>();

  private highestUnlockedStage = 1;
  private completedStages: Record<number, StoryStageRecord> = {};
  private activePerks: Record<string, ActiveStoryPerk> = {};
  private unlockedSounds = new Set<StorySoundId>();
  private equippedSoundId: StorySoundId | null = null;
  private supplyBonuses: Partial<Record<ItemId, number>> = {};

  private version = 0;
  private cachedSnapshot: StorySnapshot | null = null;

  constructor(options: { storage?: StorageAdapter; storageKey?: string } = {}) {
    this.storage = options.storage ?? createSafeStorage();
    this.storageKey = options.storageKey ?? DEFAULT_STORY_STORAGE_KEY;
    this.load();
  }

  subscribe = (listener: StoryListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): StorySnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const now = Date.now();
    const active = this.getActivePerks(now);
    const records = Object.values(this.completedStages);
    const totalStars = records.reduce((sum, r) => sum + r.stars, 0);

    const snapshot: StorySnapshot = Object.freeze({
      version: this.version,
      highestUnlockedStage: this.highestUnlockedStage,
      completedStages: Object.freeze({ ...this.completedStages }),
      activePerks: Object.freeze(active),
      unlockedSounds: Object.freeze(Array.from(this.unlockedSounds)),
      equippedSoundId: this.equippedSoundId,
      supplyBonuses: Object.freeze({ ...this.supplyBonuses }),
      totalStars,
      maxStars: STORY_QUESTS.length * 3,
      completedCount: records.length,
    });
    this.cachedSnapshot = snapshot;
    return snapshot;
  };

  isStageUnlocked(stageNumber: number): boolean {
    return stageNumber >= 1 && stageNumber <= this.highestUnlockedStage;
  }

  getStageRecord(stageNumber: number): StoryStageRecord | undefined {
    return this.completedStages[stageNumber];
  }

  getTotalStars(): number {
    return Object.values(this.completedStages).reduce((s, r) => s + r.stars, 0);
  }

  getActivePerks(now = Date.now()): ActiveStoryPerk[] {
    const out: ActiveStoryPerk[] = [];
    for (const p of Object.values(this.activePerks)) {
      if (p.expiresAt > now) {
        out.push({ ...p });
      }
    }
    out.sort((a, b) => b.expiresAt - a.expiresAt);
    return out;
  }

  hasActivePerk(perkId: StoryPerkId, now = Date.now()): boolean {
    const entry = this.activePerks[perkId];
    return Boolean(entry && entry.expiresAt > now);
  }

  getPerkRemainingMs(perkId: StoryPerkId, now = Date.now()): number {
    const entry = this.activePerks[perkId];
    if (!entry) return 0;
    return Math.max(0, entry.expiresAt - now);
  }

  /**
   * Computes combined active limited-time PvE perks + earned supply bonuses.
   * STRICTLY scoped to Story Campaign & local Skirmish (NEVER PvP — Zero-P2W!).
   */
  getAggregatePvEPerkEffects(now = Date.now()): AggregatePvEPerkEffects {
    let extendedAimSight = false;
    let openingShieldHp = 0;
    let bonusMaxAp = 0;
    let goldMultiplier = 1;
    let xpMultiplier = 1;
    const extraItemUses: Partial<Record<ItemId, number>> = {};
    const activePerkIds: StoryPerkId[] = [];

    // Include earned supply bonuses (capped at +2 per item)
    for (const [itemId, count] of Object.entries(this.supplyBonuses) as Array<[ItemId, number]>) {
      if (count > 0) {
        extraItemUses[itemId] = Math.min(2, (extraItemUses[itemId] ?? 0) + count);
      }
    }

    for (const active of this.getActivePerks(now)) {
      const def = STORY_PERKS[active.perkId];
      if (!def) continue;
      activePerkIds.push(active.perkId);
      if (def.effects.extendedAimSight) extendedAimSight = true;
      if (def.effects.openingShieldHp) {
        openingShieldHp = Math.max(openingShieldHp, def.effects.openingShieldHp);
      }
      if (def.effects.bonusMaxAp) {
        bonusMaxAp = Math.max(bonusMaxAp, def.effects.bonusMaxAp);
      }
      if (def.effects.goldMultiplier) {
        goldMultiplier = Math.max(goldMultiplier, def.effects.goldMultiplier);
      }
      if (def.effects.xpMultiplier) {
        xpMultiplier = Math.max(xpMultiplier, def.effects.xpMultiplier);
      }
      if (def.effects.extraItemUses) {
        for (const [itemId, bonus] of Object.entries(def.effects.extraItemUses) as Array<
          [ItemId, number]
        >) {
          if (bonus > 0) {
            extraItemUses[itemId] = Math.min(2, (extraItemUses[itemId] ?? 0) + bonus);
          }
        }
      }
    }

    return {
      extendedAimSight,
      openingShieldHp,
      bonusMaxAp,
      goldMultiplier,
      xpMultiplier,
      extraItemUses,
      activePerkIds,
    };
  }

  activatePerk(perkId: StoryPerkId, now = Date.now()): ActiveStoryPerk {
    const def = STORY_PERKS[perkId];
    const durationMs = def.durationMinutes * 60_000;
    const existing = this.activePerks[perkId];
    const base = existing && existing.expiresAt > now ? existing.expiresAt : now;
    // Cap extension to 2x perk duration so replaying stays bounded & meaningful
    const maxCap = now + durationMs * 2;
    const expiresAt = Math.min(maxCap, base + durationMs);
    const record: ActiveStoryPerk = {
      perkId,
      activatedAt: now,
      expiresAt,
    };
    this.activePerks[perkId] = record;
    this.persistAndNotify();
    return record;
  }

  isSoundUnlocked(soundId: StorySoundId): boolean {
    return this.unlockedSounds.has(soundId);
  }

  getEquippedSoundId(): StorySoundId | null {
    return this.equippedSoundId;
  }

  equipSound(soundId: StorySoundId | null): boolean {
    if (soundId === null) {
      this.equippedSoundId = null;
      this.persistAndNotify();
      return true;
    }
    if (!this.unlockedSounds.has(soundId)) {
      return false;
    }
    this.equippedSoundId = soundId;
    this.persistAndNotify();
    return true;
  }

  /**
   * Settles a Story Campaign match: evaluates 1–3★ stars, activates timed perk,
   * grants Story Gold/BP XP (scaled by active PvE multipliers), unlocks cosmetics/supplies/sounds,
   * and advances the Castle Path frontier!
   */
  completeStage(
    stageNumber: number,
    metrics: StoryBattleMetrics,
    profileStore: ProfileStore,
    now = Date.now(),
  ): StoryCompletionSummary {
    const stage = getStoryStage(stageNumber);
    if (!stage) {
      throw new Error(`Unknown story stage: ${stageNumber}`);
    }

    const objectiveCompleted = evaluateProObjective(stage, metrics);
    if (!metrics.won) {
      const prev = this.completedStages[stage.stage];
      return {
        stage: stage.stage,
        stageTitle: stage.title,
        won: false,
        firstClear: false,
        starsEarned: 0,
        bestStars: prev?.stars ?? 0,
        objectiveCompleted,
        objectiveLabel: stage.objective.label,
        speedBonusEarned: false,
        goldAwarded: 0,
        xpAwarded: 0,
        goldMultiplierApplied: 1,
        xpMultiplierApplied: 1,
        activatedPerk: null,
        perkExpiresAt: null,
        unlockedSound: null,
        soundNewlyUnlocked: false,
        grantedCosmeticId: null,
        cosmeticNewlyUnlocked: false,
        grantedSupplyLabel: null,
        nextStageUnlocked: null,
      };
    }

    const prevRecord = this.completedStages[stage.stage];
    const firstClear = !prevRecord;
    const speedBonusEarned =
      stage.objective.type === 'win_within_turns'
        ? metrics.remainingHpPct >= 45
        : metrics.turns <= stage.twoStarTurnLimit;

    let stars: 1 | 2 | 3 = 1;
    if (objectiveCompleted && speedBonusEarned) {
      stars = 3;
    } else if (objectiveCompleted || speedBonusEarned) {
      stars = 2;
    }

    const bestStars = Math.max(prevRecord?.stars ?? 0, stars) as 1 | 2 | 3;
    const bestTurns = prevRecord ? Math.min(prevRecord.bestTurns, metrics.turns) : metrics.turns;
    this.completedStages[stage.stage] = {
      stage: stage.stage,
      stars: bestStars,
      bestTurns,
      objectiveCompleted: Boolean(prevRecord?.objectiveCompleted || objectiveCompleted),
      completedAt: now,
    };

    let nextStageUnlocked: number | null = null;
    if (stage.stage < STORY_QUESTS.length && this.highestUnlockedStage <= stage.stage) {
      this.highestUnlockedStage = stage.stage + 1;
      nextStageUnlocked = this.highestUnlockedStage;
    }

    // Apply active PvE multipliers BEFORE activating the new stage's perk
    const currentEffects = this.getAggregatePvEPerkEffects(now);
    const replayFactor = firstClear ? 1 : 0.4;
    const starBonusFactor = stars === 3 ? 1.2 : stars === 2 ? 1.1 : 1.0;

    const goldAwarded = Math.round(
      stage.reward.gold * replayFactor * starBonusFactor * currentEffects.goldMultiplier,
    );
    const xpAwarded = Math.round(
      stage.reward.xp * replayFactor * starBonusFactor * currentEffects.xpMultiplier,
    );

    const rewardKey = `story:${stage.id}:${now}:${Math.floor(Math.random() * 100000)}`;
    if (goldAwarded > 0) {
      profileStore.ledger.credit({
        itemId: `story_clear_${stage.id}`,
        currency: 'gold',
        amount: goldAwarded,
        idempotencyKey: `${rewardKey}:gold`,
        reason: `Story Stage ${stage.stage} (${stage.title}) Victory`,
      });
    }
    if (xpAwarded > 0) {
      profileStore.addBattlePassXp(xpAwarded);
    }

    // Activate / refresh the stage's Limited-Time Perk
    const perkDef = STORY_PERKS[stage.reward.perkId];
    const activePerk = this.activatePerk(stage.reward.perkId, now);

    // Grant cosmetic reward on first clear (or +250 Gold if already owned)
    let grantedCosmeticId: string | null = null;
    let cosmeticNewlyUnlocked = false;
    if (stage.reward.cosmeticItemId && firstClear) {
      grantedCosmeticId = stage.reward.cosmeticItemId;
      cosmeticNewlyUnlocked = profileStore.grantCosmetic(stage.reward.cosmeticItemId);
      if (!cosmeticNewlyUnlocked) {
        profileStore.ledger.credit({
          itemId: `story_dup_${stage.reward.cosmeticItemId}`,
          currency: 'gold',
          amount: 250,
          idempotencyKey: `${rewardKey}:dup_cosmetic`,
          reason: `Story Stage ${stage.stage} duplicate cosmetic bonus`,
        });
      }
    }

    // Grant tactical supply bonus (capped at +2 per item across PvE)
    let grantedSupplyLabel: string | null = null;
    if (stage.reward.supplyGrant) {
      const { itemId, count, label } = stage.reward.supplyGrant;
      this.supplyBonuses[itemId] = Math.min(2, (this.supplyBonuses[itemId] ?? 0) + count);
      grantedSupplyLabel = label;
    }

    // Unlock Story Sound Pack & auto-equip if user has no sound pack equipped yet
    let unlockedSound: StorySoundDef | null = null;
    let soundNewlyUnlocked = false;
    if (stage.reward.soundId) {
      unlockedSound = STORY_SOUNDS[stage.reward.soundId];
      if (!this.unlockedSounds.has(stage.reward.soundId)) {
        this.unlockedSounds.add(stage.reward.soundId);
        soundNewlyUnlocked = true;
        if (!this.equippedSoundId) {
          this.equippedSoundId = stage.reward.soundId;
        }
      }
    }

    this.persistAndNotify();

    return {
      stage: stage.stage,
      stageTitle: stage.title,
      won: true,
      firstClear,
      starsEarned: stars,
      bestStars,
      objectiveCompleted,
      objectiveLabel: stage.objective.label,
      speedBonusEarned,
      goldAwarded,
      xpAwarded,
      goldMultiplierApplied: currentEffects.goldMultiplier,
      xpMultiplierApplied: currentEffects.xpMultiplier,
      activatedPerk: perkDef,
      perkExpiresAt: activePerk.expiresAt,
      unlockedSound,
      soundNewlyUnlocked,
      grantedCosmeticId,
      cosmeticNewlyUnlocked,
      grantedSupplyLabel,
      nextStageUnlocked,
    };
  }

  /** Prunes expired perks and notifies subscribers if any expired. */
  pruneExpiredPerks(now = Date.now()): void {
    let changed = false;
    for (const [id, entry] of Object.entries(this.activePerks)) {
      if (entry.expiresAt <= now) {
        delete this.activePerks[id];
        changed = true;
      }
    }
    if (changed) {
      this.persistAndNotify();
    }
  }

  private load(): void {
    const raw = this.storage.getItem(this.storageKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedStoryState>;
      if (
        typeof parsed.highestUnlockedStage === 'number' &&
        Number.isFinite(parsed.highestUnlockedStage)
      ) {
        this.highestUnlockedStage = Math.max(
          1,
          Math.min(STORY_QUESTS.length, Math.floor(parsed.highestUnlockedStage)),
        );
      }
      if (parsed.completedStages && typeof parsed.completedStages === 'object') {
        for (const [k, rec] of Object.entries(parsed.completedStages)) {
          const stageNum = Number(k);
          if (
            Number.isInteger(stageNum) &&
            stageNum >= 1 &&
            stageNum <= STORY_QUESTS.length &&
            rec &&
            typeof rec.stars === 'number'
          ) {
            this.completedStages[stageNum] = {
              stage: stageNum,
              stars: Math.max(1, Math.min(3, Math.floor(rec.stars))) as 1 | 2 | 3,
              bestTurns: Math.max(1, Math.floor(rec.bestTurns || 1)),
              objectiveCompleted: Boolean(rec.objectiveCompleted),
              completedAt: Number(rec.completedAt) || Date.now(),
            };
          }
        }
      }
      if (parsed.activePerks && typeof parsed.activePerks === 'object') {
        const now = Date.now();
        for (const [k, entry] of Object.entries(parsed.activePerks)) {
          if (
            k in STORY_PERKS &&
            entry &&
            typeof entry.expiresAt === 'number' &&
            entry.expiresAt > now
          ) {
            this.activePerks[k] = {
              perkId: k as StoryPerkId,
              activatedAt: Number(entry.activatedAt) || now,
              expiresAt: entry.expiresAt,
            };
          }
        }
      }
      if (Array.isArray(parsed.unlockedSounds)) {
        for (const sId of parsed.unlockedSounds) {
          if (typeof sId === 'string' && sId in STORY_SOUNDS) {
            this.unlockedSounds.add(sId as StorySoundId);
          }
        }
      }
      if (
        typeof parsed.equippedSoundId === 'string' &&
        this.unlockedSounds.has(parsed.equippedSoundId as StorySoundId)
      ) {
        this.equippedSoundId = parsed.equippedSoundId as StorySoundId;
      }
      if (parsed.supplyBonuses && typeof parsed.supplyBonuses === 'object') {
        for (const [itemId, count] of Object.entries(parsed.supplyBonuses)) {
          if (typeof count === 'number' && count > 0) {
            this.supplyBonuses[itemId as ItemId] = Math.min(2, Math.floor(count));
          }
        }
      }
    } catch {
      // Ignore corrupt storage cleanly
    }
  }

  private persistAndNotify(): void {
    const payload: PersistedStoryState = {
      highestUnlockedStage: this.highestUnlockedStage,
      completedStages: this.completedStages,
      activePerks: this.activePerks,
      unlockedSounds: Array.from(this.unlockedSounds),
      equippedSoundId: this.equippedSoundId,
      supplyBonuses: this.supplyBonuses,
    };
    this.storage.setItem(this.storageKey, JSON.stringify(payload));
    this.version++;
    this.cachedSnapshot = null;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}

let singletonStoryStore: StoryStore | null = null;

export function createStoryStore(storage?: StorageAdapter, storageKey?: string): StoryStore {
  return new StoryStore({ storage: storage ?? createSafeStorage(), storageKey });
}

export function getStoryStore(): StoryStore {
  if (!singletonStoryStore) {
    singletonStoryStore = createStoryStore();
  }
  return singletonStoryStore;
}

export function resetStoryStoreSingleton(): void {
  singletonStoryStore = null;
}
