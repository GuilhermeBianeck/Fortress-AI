// Daily & Weekly Quest tracking and reward claiming service.
// Automatically subscribes to live combat events via TypedEventBus and rewards Gold + Battle Pass XP.

import questsConfigJson from '@config/quests.json';
import type { TypedEventBus } from '@shared/events';
import type {
  LedgerTransaction,
  QuestDefinition,
  QuestProgress,
  TeamId,
} from '@shared/types';
import type { AddXpResult, BattlePassService } from './battlePass';
import { createSafeStorage, type CurrencyLedger, type StorageAdapter } from './ledger';

export type QuestMetric = QuestDefinition['metric'];

export interface QuestWithProgress extends QuestDefinition, QuestProgress {}

export interface MatchQuestSummary {
  won: boolean;
  damageDealt: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  bossDefeated: boolean;
}

export type ClaimQuestError =
  | 'QUEST_NOT_FOUND'
  | 'QUEST_NOT_COMPLETED'
  | 'QUEST_ALREADY_CLAIMED'
  | 'LEDGER_ERROR';

export interface QuestClaimResult {
  success: boolean;
  quest?: QuestDefinition;
  rewardGold?: number;
  rewardXp?: number;
  transaction?: LedgerTransaction;
  battlePassProgress?: AddXpResult;
  error?: ClaimQuestError;
  message?: string;
}

export interface QuestResetTimers {
  dailyPeriodKey: string;
  weeklyPeriodKey: string;
  nextDailyResetMs: number;
  nextWeeklyResetMs: number;
}

export interface QuestServiceOptions {
  ledger: CurrencyLedger;
  battlePass: BattlePassService;
  eventBus?: TypedEventBus;
  storage?: StorageAdapter;
  storageKey?: string;
  definitions?: QuestDefinition[];
  nowProvider?: () => number;
  onChange?: () => void;
}

const DEFAULT_QUESTS_STORAGE_KEY = 'fortress_ai:quests:v1';

/** Returns the UTC day key `YYYY-MM-DD` for Daily Quest rollover at 00:00 UTC. */
export function getUtcDailyPeriodKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Returns the ISO-8601 UTC week key `YYYY-Www` for Weekly Quest rollover every Monday 00:00 UTC. */
export function getUtcWeeklyPeriodKey(nowMs = Date.now()): string {
  const d = new Date(Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), new Date(nowMs).getUTCDate()));
  const dayNum = d.getUTCDay() || 7; // Mon=1 .. Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Computes milliseconds remaining until next Daily (00:00 UTC) and Weekly (Monday 00:00 UTC) resets. */
export function getQuestResetTimers(nowMs = Date.now()): QuestResetTimers {
  const d = new Date(nowMs);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  const dayOfWeek = d.getUTCDay(); // Sun=0, Mon=1 .. Sat=6
  const daysUntilMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  const nextMonday = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + daysUntilMonday,
    0,
    0,
    0,
    0,
  );
  return {
    dailyPeriodKey: getUtcDailyPeriodKey(nowMs),
    weeklyPeriodKey: getUtcWeeklyPeriodKey(nowMs),
    nextDailyResetMs: Math.max(0, nextMidnight - nowMs),
    nextWeeklyResetMs: Math.max(0, nextMonday - nowMs),
  };
}

interface PersistedQuestBundle {
  dailyPeriodKey: string;
  weeklyPeriodKey: string;
  progress: QuestProgress[];
}

export function loadDefaultQuestDefinitions(): QuestDefinition[] {
  const raw = questsConfigJson as { quests: QuestDefinition[] };
  return raw.quests.map((q) => ({ ...q }));
}

export class QuestService {
  private readonly ledger: CurrencyLedger;
  private readonly battlePass: BattlePassService;
  private readonly eventBus?: TypedEventBus;
  private readonly storage: StorageAdapter;
  private readonly storageKey: string;
  private readonly nowProvider: () => number;
  private readonly onChange?: () => void;
  private readonly definitions: QuestDefinition[];
  private readonly definitionsById = new Map<string, QuestDefinition>();
  private readonly progressById = new Map<string, QuestProgress>();
  private dailyPeriodKey: string;
  private weeklyPeriodKey: string;

  constructor(options: QuestServiceOptions) {
    this.ledger = options.ledger;
    this.battlePass = options.battlePass;
    this.eventBus = options.eventBus;
    this.storage = options.storage ?? createSafeStorage();
    this.storageKey = options.storageKey ?? DEFAULT_QUESTS_STORAGE_KEY;
    this.nowProvider = options.nowProvider ?? (() => Date.now());
    this.onChange = options.onChange;

    const nowMs = this.nowProvider();
    this.dailyPeriodKey = getUtcDailyPeriodKey(nowMs);
    this.weeklyPeriodKey = getUtcWeeklyPeriodKey(nowMs);

    this.definitions = (options.definitions ?? loadDefaultQuestDefinitions()).map((q) =>
      Object.freeze({ ...q }),
    );
    for (const def of this.definitions) {
      this.definitionsById.set(def.id, def);
    }

    this.reload();
  }

  /**
   * Automatically resets Daily quests at 00:00 UTC and Weekly quests every Monday 00:00 UTC.
   * Returns true if any cadence rolled over.
   */
  checkAndResetExpiredQuests(nowMs = this.nowProvider()): boolean {
    const curDaily = getUtcDailyPeriodKey(nowMs);
    const curWeekly = getUtcWeeklyPeriodKey(nowMs);
    const resetDaily = curDaily !== this.dailyPeriodKey;
    const resetWeekly = curWeekly !== this.weeklyPeriodKey;
    if (!resetDaily && !resetWeekly) return false;

    for (const def of this.definitions) {
      if ((def.cadence === 'daily' && resetDaily) || (def.cadence === 'weekly' && resetWeekly)) {
        this.progressById.set(def.id, {
          questId: def.id,
          current: 0,
          completed: false,
          claimed: false,
        });
      }
    }
    this.dailyPeriodKey = curDaily;
    this.weeklyPeriodKey = curWeekly;
    this.persist();
    this.onChange?.();
    return true;
  }

  getResetTimers(nowMs = this.nowProvider()): QuestResetTimers {
    return getQuestResetTimers(nowMs);
  }

  getDefinitions(): readonly QuestDefinition[] {
    return this.definitions;
  }

  getDefinition(questId: string): QuestDefinition | undefined {
    return this.definitionsById.get(questId);
  }

  getProgress(): QuestProgress[] {
    return this.definitions.map((def) => {
      const p = this.progressById.get(def.id);
      return p
        ? { ...p }
        : { questId: def.id, current: 0, completed: false, claimed: false };
    });
  }

  getQuestProgress(questId: string): QuestProgress | undefined {
    const p = this.progressById.get(questId);
    return p ? { ...p } : undefined;
  }

  getQuestsWithProgress(): QuestWithProgress[] {
    this.checkAndResetExpiredQuests();
    return this.definitions.map((def) => {
      const p = this.progressById.get(def.id) ?? {
        questId: def.id,
        current: 0,
        completed: false,
        claimed: false,
      };
      return {
        ...def,
        ...p,
      };
    });
  }

  getClaimableQuests(): QuestWithProgress[] {
    return this.getQuestsWithProgress().filter((q) => q.completed && !q.claimed);
  }

  /**
   * Increments all quests matching `metric` by `delta`.
   * Emits QUEST_COMPLETED when a quest crosses its target threshold.
   */
  incrementMetric(
    metric: QuestMetric,
    delta: number,
    emitBus?: TypedEventBus,
  ): QuestDefinition[] {
    this.checkAndResetExpiredQuests();
    if (!Number.isFinite(delta) || delta <= 0) return [];
    const amount = Math.floor(delta);
    if (amount <= 0) return [];

    let changed = false;
    const newlyCompleted: QuestDefinition[] = [];

    for (const def of this.definitions) {
      if (def.metric !== metric) continue;

      const progress = this.ensureProgress(def.id);
      if (progress.completed) continue;

      const nextValue = Math.min(def.target, progress.current + amount);
      if (nextValue !== progress.current) {
        progress.current = nextValue;
        changed = true;
      }

      if (progress.current >= def.target && !progress.completed) {
        progress.completed = true;
        changed = true;
        newlyCompleted.push(def);
      }
    }

    if (changed) {
      this.persist();
      this.onChange?.();
    }

    for (const completedQuest of newlyCompleted) {
      const payload = {
        questId: completedQuest.id,
        title: completedQuest.title,
        rewardGold: completedQuest.rewardGold,
        rewardXp: completedQuest.rewardXp,
      };
      if (emitBus) {
        emitBus.emit('QUEST_COMPLETED', payload);
      }
      if (this.eventBus && this.eventBus !== emitBus) {
        this.eventBus.emit('QUEST_COMPLETED', payload);
      }
    }

    return newlyCompleted;
  }

  /**
   * Attaches live combat event listeners on TypedEventBus to auto-track all 6 quest metrics.
   * Returns a clean detach function to prevent listener leaks between matches.
   */
  attachEventBus(
    bus: TypedEventBus,
    playerUnitIdsProvider: () => Set<string>,
    playerTeam: TeamId = 'alpha',
  ): () => void {
    const offDamaged = bus.on('UNIT_DAMAGED', (payload) => {
      const playerIds = playerUnitIdsProvider();
      if (!payload.attackerId || !playerIds.has(payload.attackerId)) return;
      if (playerIds.has(payload.unitId)) return; // ignore self / friendly fire

      const dealt = Math.max(0, Math.round(payload.amount));
      if (dealt > 0) {
        this.incrementMetric('damage_dealt', dealt, bus);
      }
      if (payload.isHighAngle && (payload.amount > 0 || payload.shieldAbsorbed > 0)) {
        this.incrementMetric('high_angle_shots', 1, bus);
      }
    });

    const offElement = bus.on('ELEMENT_TRIGGERED', (payload) => {
      const playerIds = playerUnitIdsProvider();
      if (!playerIds.has(payload.sourceUnitId)) return;
      this.incrementMetric('elemental_reactions', 1, bus);
    });

    const offFell = bus.on('UNIT_FELL', (payload) => {
      if (!payload.ko) return;
      if (
        payload.reason !== 'pitfall' &&
        payload.reason !== 'water' &&
        payload.reason !== 'lava'
      ) {
        return;
      }

      const playerIds = playerUnitIdsProvider();
      if (playerIds.has(payload.unitId)) return; // ignore player own deaths
      if (payload.attackerId !== undefined && !playerIds.has(payload.attackerId)) {
        return; // enemy-attributed fall
      }

      this.incrementMetric('pitfall_kills', 1, bus);
    });

    const offMatchEnded = bus.on('MATCH_ENDED', (payload) => {
      if (payload.winnerTeam === playerTeam) {
        this.incrementMetric('matches_won', 1, bus);
      }
      if (payload.bossDefeated) {
        this.incrementMetric('boss_defeats', 1, bus);
      }
    });

    return () => {
      offDamaged();
      offElement();
      offFell();
      offMatchEnded();
    };
  }

  /**
   * Applies an end-of-match summary directly to quest progress (for headless or post-match flows).
   * Returns all quests that transitioned to completed as a result.
   */
  recordMatchSummary(summary: MatchQuestSummary): QuestDefinition[] {
    const newlyCompleted: QuestDefinition[] = [];

    if (summary.won) {
      newlyCompleted.push(...this.incrementMetric('matches_won', 1));
    }
    if (summary.damageDealt > 0) {
      newlyCompleted.push(...this.incrementMetric('damage_dealt', Math.round(summary.damageDealt)));
    }
    if (summary.pitfallKills > 0) {
      newlyCompleted.push(...this.incrementMetric('pitfall_kills', summary.pitfallKills));
    }
    if (summary.elementalReactions > 0) {
      newlyCompleted.push(
        ...this.incrementMetric('elemental_reactions', summary.elementalReactions),
      );
    }
    if (summary.highAngleHits > 0) {
      newlyCompleted.push(...this.incrementMetric('high_angle_shots', summary.highAngleHits));
    }
    if (summary.bossDefeated) {
      newlyCompleted.push(...this.incrementMetric('boss_defeats', 1));
    }

    return newlyCompleted;
  }

  /**
   * Claims a completed quest, crediting rewardGold to the CurrencyLedger and rewardXp to BattlePass.
   */
  claimQuest(questId: string): QuestClaimResult {
    this.checkAndResetExpiredQuests();
    const def = this.definitionsById.get(questId);
    if (!def) {
      return {
        success: false,
        error: 'QUEST_NOT_FOUND',
        message: `Quest "${questId}" does not exist.`,
      };
    }

    const progress = this.ensureProgress(def.id);
    if (!progress.completed) {
      return {
        success: false,
        quest: def,
        error: 'QUEST_NOT_COMPLETED',
        message: `Quest "${def.title}" is not yet completed (${progress.current}/${def.target}).`,
      };
    }

    if (progress.claimed) {
      return {
        success: false,
        quest: def,
        error: 'QUEST_ALREADY_CLAIMED',
        message: `Quest "${def.title}" reward has already been claimed.`,
      };
    }

    const periodKey = def.cadence === 'daily' ? this.dailyPeriodKey : this.weeklyPeriodKey;
    const creditResult = this.ledger.credit({
      itemId: `quest_${def.id}`,
      currency: 'gold',
      amount: def.rewardGold,
      idempotencyKey: `quest:claim:${def.id}:${periodKey}`,
      reason: `Quest reward (${def.cadence} ${periodKey}): ${def.title}`,
    });

    if (!creditResult.applied && !creditResult.duplicate) {
      return {
        success: false,
        quest: def,
        error: 'LEDGER_ERROR',
        message: `Failed to credit quest Gold reward (${creditResult.error ?? 'UNKNOWN_ERROR'}).`,
      };
    }

    const battlePassProgress = this.battlePass.addXp(def.rewardXp);
    progress.claimed = true;
    this.persist();
    this.onChange?.();

    return {
      success: true,
      quest: def,
      rewardGold: def.rewardGold,
      rewardXp: def.rewardXp,
      transaction: creditResult.transaction,
      battlePassProgress,
      message: `Claimed ${def.rewardGold} Gold & ${def.rewardXp} Battle Pass XP!`,
    };
  }

  reload(): void {
    this.progressById.clear();
    for (const def of this.definitions) {
      this.progressById.set(def.id, {
        questId: def.id,
        current: 0,
        completed: false,
        claimed: false,
      });
    }

    const nowMs = this.nowProvider();
    const curDaily = getUtcDailyPeriodKey(nowMs);
    const curWeekly = getUtcWeeklyPeriodKey(nowMs);
    this.dailyPeriodKey = curDaily;
    this.weeklyPeriodKey = curWeekly;

    const raw = this.storage.getItem(this.storageKey);
    if (!raw) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      let entries: unknown[] = [];
      let savedDaily = curDaily;
      let savedWeekly = curWeekly;

      if (Array.isArray(parsed)) {
        // Legacy format migration: treat existing saved entries as current cycle
        entries = parsed;
      } else if (typeof parsed === 'object' && parsed !== null) {
        const bundle = parsed as Partial<PersistedQuestBundle>;
        if (typeof bundle.dailyPeriodKey === 'string') savedDaily = bundle.dailyPeriodKey;
        if (typeof bundle.weeklyPeriodKey === 'string') savedWeekly = bundle.weeklyPeriodKey;
        if (Array.isArray(bundle.progress)) entries = bundle.progress;
      } else {
        return;
      }

      for (const entry of entries) {
        if (typeof entry !== 'object' || entry === null) continue;
        const candidate = entry as Partial<QuestProgress>;
        if (typeof candidate.questId !== 'string') continue;
        const def = this.definitionsById.get(candidate.questId);
        if (!def) continue;

        // Skip expired period entries so rolled-over dailies/weeklies start fresh!
        if (def.cadence === 'daily' && savedDaily !== curDaily) continue;
        if (def.cadence === 'weekly' && savedWeekly !== curWeekly) continue;

        const current =
          typeof candidate.current === 'number' && Number.isFinite(candidate.current)
            ? Math.max(0, Math.min(def.target, Math.floor(candidate.current)))
            : 0;
        const completed = Boolean(candidate.completed) || current >= def.target;
        const claimed = completed && Boolean(candidate.claimed);

        this.progressById.set(def.id, {
          questId: def.id,
          current,
          completed,
          claimed,
        });
      }
    } catch {
      // Keep clean default quest progress on corrupt storage.
    }
  }

  private ensureProgress(questId: string): QuestProgress {
    let progress = this.progressById.get(questId);
    if (!progress) {
      progress = { questId, current: 0, completed: false, claimed: false };
      this.progressById.set(questId, progress);
    }
    return progress;
  }

  private persist(): void {
    const payload: PersistedQuestBundle = {
      dailyPeriodKey: this.dailyPeriodKey,
      weeklyPeriodKey: this.weeklyPeriodKey,
      progress: this.getProgress(),
    };
    this.storage.setItem(this.storageKey, JSON.stringify(payload));
  }
}
