// Per-Match Game Performance Tracker & Turn-by-Turn Battle Recap Recorder.
// Tracks real-time FPS, 1-second minimum FPS, p95 frame time, jank frames (>33.3ms),
// physics tick cost, peak particles, wall-clock duration, unit scoreboard, and key battle moments.

import type { GameEngine } from '@core/engine';
import type {
  BattleReviewDetail,
  MatchPerformanceSummary,
  MatchRecapPayload,
  MatchRecapTimelineEvent,
  MatchRecapUnitSummary,
  PerformanceGrade,
} from '@shared/platformTypes';
import type { TeamId, WeaponId } from '@shared/types';

const MAX_FRAME_SAMPLES = 12_000;
const MAX_TIMELINE_EVENTS = 80;
const LOCAL_BATTLE_RECAPS_KEY = 'fortress_ai_battle_recaps_v1';

export function computePerformanceGrade(avgFps: number, p95FrameMs: number): PerformanceGrade {
  if (avgFps >= 55 && p95FrameMs <= 22) return 'S';
  if (avgFps >= 48 && p95FrameMs <= 28) return 'A';
  if (avgFps >= 38 && p95FrameMs <= 36) return 'B';
  if (avgFps >= 25) return 'C';
  return 'D';
}

export function formatDurationSec(durationSec: number): string {
  const safe = Math.max(0, Math.round(durationSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function detectDeviceClass(): 'desktop' | 'tablet' | 'mobile' {
  if (typeof window === 'undefined') return 'desktop';
  const w = Math.min(window.innerWidth || 1280, window.screen?.width || 1280);
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (w < 640 || (coarse && w < 768)) return 'mobile';
  if (coarse || w < 1024) return 'tablet';
  return 'desktop';
}

function detectViewportLabel(): string {
  if (typeof window === 'undefined') return '1280x720@1x';
  const w = Math.round(window.innerWidth || 1280);
  const h = Math.round(window.innerHeight || 720);
  const dpr = Math.round((window.devicePixelRatio || 1) * 10) / 10;
  return `${w}x${h}@${dpr}x`;
}

export class MatchPerformanceTracker {
  readonly startedAt: number;
  private frameSamplesMs: number[] = [];
  private framesRendered = 0;
  private frameMsSum = 0;
  private maxFrameMs = 0;
  private jankFrames = 0;
  private physicsMsSum = 0;
  private physicsSamples = 0;
  private maxParticles = 0;

  // 1-second sliding window for minFps
  private bucketElapsedMs = 0;
  private bucketFrames = 0;
  private minWindowFps = 120;
  private hasCompletedWindow = false;

  private timeline: MatchRecapTimelineEvent[] = [];
  private detachListeners: Array<() => void> = [];

  constructor(startedAt = Date.now()) {
    this.startedAt = startedAt;
  }

  attachEngine(engine: GameEngine): () => void {
    const unitName = (id?: string): string => {
      if (!id) return 'Unknown';
      return engine.getUnit(id)?.name ?? id;
    };
    const elapsedSec = () => Math.max(0, Math.round((Date.now() - this.startedAt) / 1000));
    const pushEvent = (ev: MatchRecapTimelineEvent) => {
      if (this.timeline.length >= MAX_TIMELINE_EVENTS) return;
      this.timeline.push(ev);
    };

    const offs = [
      engine.events.on('PROJECTILE_FIRED', (ev) => {
        const actor = unitName(ev.ownerId);
        pushEvent({
          turn: engine.state.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'shot',
          actorName: actor,
          summary: `${actor} fired ${ev.weaponId.replace(/_/g, ' ')} (${Math.round(ev.angleDeg)}° · ${Math.round(ev.power)}% pwr)${ev.isUltimate ? ' [ULTIMATE]' : ''}`,
          highlight: ev.isUltimate,
        });
      }),
      engine.events.on('UNIT_DAMAGED', (ev) => {
        if (ev.amount <= 0) return;
        const target = unitName(ev.unitId);
        const actor = ev.attackerId ? unitName(ev.attackerId) : undefined;
        const tags: string[] = [];
        if (ev.isCrit) tags.push('CRIT');
        if (ev.isHighAngle) tags.push('HIGH-ANGLE');
        const tagSuffix = tags.length > 0 ? ` [${tags.join(' · ')}]` : '';
        pushEvent({
          turn: engine.state.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'damage',
          actorName: actor,
          targetName: target,
          value: Math.round(ev.amount),
          summary: `${actor ? `${actor} hit ` : ''}${target} for ${Math.round(ev.amount)} DMG${tagSuffix}${ev.remainingHp <= 0 ? ' — KO!' : ''}`,
          highlight: ev.isCrit || ev.isHighAngle || ev.remainingHp <= 0,
        });
      }),
      engine.events.on('ELEMENT_TRIGGERED', (ev) => {
        const actor = unitName(ev.sourceUnitId);
        pushEvent({
          turn: engine.state.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'reaction',
          actorName: actor,
          summary: `${actor} triggered ${ev.reaction.replace(/_/g, ' ').toUpperCase()} elemental combo!`,
          highlight: true,
        });
      }),
      engine.events.on('UNIT_FELL', (ev) => {
        const target = unitName(ev.unitId);
        const actor = ev.attackerId ? unitName(ev.attackerId) : undefined;
        pushEvent({
          turn: engine.state.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'ko',
          actorName: actor,
          targetName: target,
          value: Math.round(ev.damage),
          summary: `${target} fell (${ev.reason.replace(/_/g, ' ')})${ev.ko ? ' — ELIMINATED!' : ` (-${Math.round(ev.damage)} HP)`}`,
          highlight: ev.ko,
        });
      }),
      engine.events.on('ULTIMATE_TRIGGERED', (ev) => {
        pushEvent({
          turn: engine.state.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'ultimate',
          actorName: ev.unitName,
          summary: `${ev.unitName} unleashed Royal Ultimate (${ev.weaponId.replace(/_/g, ' ')})!`,
          highlight: true,
        });
      }),
      engine.events.on('BOSS_PHASE_CHANGED', (ev) => {
        pushEvent({
          turn: engine.state.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'boss_phase',
          actorName: unitName(ev.bossId),
          summary: `Boss entered Phase ${ev.phase} (${Math.round(ev.hp)} HP remaining)!`,
          highlight: true,
        });
      }),
      engine.events.on('SUDDEN_DEATH_STARTED', (ev) => {
        pushEvent({
          turn: ev.turnNumber,
          elapsedSec: elapsedSec(),
          kind: 'sudden_death',
          summary: `Sudden Death triggered on Turn ${ev.turnNumber} — rising waters!`,
          highlight: true,
        });
      }),
    ];

    this.detachListeners.push(...offs);
    return () => {
      for (const off of offs) off();
    };
  }

  detachAll(): void {
    for (const off of this.detachListeners) off();
    this.detachListeners = [];
  }

  recordFrame(frameDeltaMs: number, physicsTickMs: number, activeParticles: number): void {
    // Clamp extreme tab-background pauses (>250ms) so switching tabs doesn't corrupt FPS stats
    if (!Number.isFinite(frameDeltaMs) || frameDeltaMs <= 0 || frameDeltaMs > 250) {
      return;
    }

    this.framesRendered++;
    this.frameMsSum += frameDeltaMs;
    if (frameDeltaMs > this.maxFrameMs) this.maxFrameMs = frameDeltaMs;
    if (frameDeltaMs > 33.34) this.jankFrames++;

    if (this.frameSamplesMs.length < MAX_FRAME_SAMPLES) {
      this.frameSamplesMs.push(frameDeltaMs);
    } else if (this.framesRendered % 4 === 0) {
      // Reservoir-style overwrite for very long matches
      this.frameSamplesMs[this.framesRendered % MAX_FRAME_SAMPLES] = frameDeltaMs;
    }

    if (Number.isFinite(physicsTickMs) && physicsTickMs >= 0) {
      this.physicsMsSum += physicsTickMs;
      this.physicsSamples++;
    }
    if (activeParticles > this.maxParticles) {
      this.maxParticles = activeParticles;
    }

    this.bucketElapsedMs += frameDeltaMs;
    this.bucketFrames++;
    if (this.bucketElapsedMs >= 1000) {
      const windowFps = (this.bucketFrames * 1000) / this.bucketElapsedMs;
      if (windowFps < this.minWindowFps) this.minWindowFps = windowFps;
      this.hasCompletedWindow = true;
      this.bucketElapsedMs = 0;
      this.bucketFrames = 0;
    }
  }

  getElapsedSec(now = Date.now()): number {
    return Math.max(1, Math.round((now - this.startedAt) / 1000));
  }

  buildPerformanceSummary(): MatchPerformanceSummary {
    const frames = this.framesRendered;
    const avgFrameMs = frames > 0 ? this.frameMsSum / frames : 16.67;
    const avgFps = Math.min(240, Math.round((1000 / Math.max(1, avgFrameMs)) * 10) / 10);

    let p95FrameMs = avgFrameMs;
    if (this.frameSamplesMs.length > 0) {
      const sorted = [...this.frameSamplesMs].sort((a, b) => a - b);
      const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
      p95FrameMs = sorted[p95Idx]!;
    }

    const minFps = this.hasCompletedWindow
      ? Math.min(avgFps, Math.round(this.minWindowFps * 10) / 10)
      : avgFps;
    const avgPhysicsTickMs =
      this.physicsSamples > 0
        ? Math.round((this.physicsMsSum / this.physicsSamples) * 100) / 100
        : 0;

    const roundedP95 = Math.round(p95FrameMs * 10) / 10;
    return {
      avgFps,
      minFps,
      p95FrameMs: roundedP95,
      maxFrameMs: Math.round(this.maxFrameMs * 10) / 10,
      jankFrames: this.jankFrames,
      framesRendered: frames,
      avgPhysicsTickMs,
      maxParticles: this.maxParticles,
      viewport: detectViewportLabel(),
      deviceClass: detectDeviceClass(),
      grade: computePerformanceGrade(avgFps, roundedP95),
    };
  }

  buildRecapPayload(params: {
    engine: GameEngine;
    playerUnitIds: Set<string>;
    playerTeam: TeamId;
    won: boolean;
    bossDefeated: boolean;
    performance: MatchPerformanceSummary;
  }): MatchRecapPayload {
    const endedAt = Date.now();
    const durationSec = this.getElapsedSec(endedAt);
    const { engine, playerUnitIds, won, bossDefeated, performance } = params;

    const units: MatchRecapUnitSummary[] = engine.state.units.map((u) => {
      const fired = engine.state.stats.shotsFired[u.id] ?? 0;
      const hit = engine.state.stats.shotsHit[u.id] ?? 0;
      return {
        id: u.id,
        name: u.name,
        team: u.team,
        isAI: u.isAI,
        isBoss: u.isBoss,
        weaponId: u.weaponId,
        alive: u.alive,
        hp: Math.max(0, Math.round(u.hp)),
        maxHp: Math.round(u.maxHp),
        damageDealt: Math.round(engine.state.stats.damageDealt[u.id] ?? 0),
        shotsFired: fired,
        shotsHit: hit,
        accuracyPct: fired > 0 ? Math.round((hit / fired) * 100) : 0,
        pitfallKills: engine.state.stats.pitfallKills[u.id] ?? 0,
        highAngleHits: engine.state.stats.highAngleHits[u.id] ?? 0,
        elementalReactions: engine.state.stats.elementalReactions[u.id] ?? 0,
        koReason: u.koReason,
      };
    });

    let shotsFired = 0;
    let shotsHit = 0;
    let pitfalls = 0;
    let highAngles = 0;
    let reactions = 0;
    for (const id of playerUnitIds) {
      shotsFired += engine.state.stats.shotsFired[id] ?? 0;
      shotsHit += engine.state.stats.shotsHit[id] ?? 0;
      pitfalls += engine.state.stats.pitfallKills[id] ?? 0;
      highAngles += engine.state.stats.highAngleHits[id] ?? 0;
      reactions += engine.state.stats.elementalReactions[id] ?? 0;
    }
    const accuracyPct = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 0;
    const primaryUnit = engine.state.units.find((u) => playerUnitIds.has(u.id));
    const weaponId: WeaponId = primaryUnit?.weaponId ?? 'mortar';

    const highlights: string[] = [];
    if (bossDefeated && won) highlights.push('Boss Slain');
    if (won && durationSec <= 90) highlights.push('Blitz Victory');
    if (shotsFired >= 2 && accuracyPct >= 75) highlights.push(`Sharpshooter (${accuracyPct}%)`);
    if (pitfalls > 0) highlights.push(`Pitfall KO x${pitfalls}`);
    if (highAngles > 0) highlights.push(`High-Angle x${highAngles}`);
    if (reactions > 0) highlights.push(`Elemental Combo x${reactions}`);
    if (performance.grade === 'S') highlights.push(`Silky ${Math.round(performance.avgFps)} FPS`);
    else if (performance.grade === 'C' || performance.grade === 'D') {
      highlights.push(`Low FPS Alert (${Math.round(performance.avgFps)} FPS)`);
    }

    return {
      version: 1,
      startedAt: this.startedAt,
      endedAt,
      durationSec,
      weaponId,
      shotsFired,
      shotsHit,
      accuracyPct,
      units,
      timeline: this.timeline.slice(0, MAX_TIMELINE_EVENTS),
      highlights,
    };
  }
}

export function saveLocalBattleRecap(detail: BattleReviewDetail): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = listLocalBattleRecaps().filter((r) => r.matchId !== detail.matchId);
    const next = [detail, ...existing].slice(0, 25);
    window.localStorage.setItem(LOCAL_BATTLE_RECAPS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function listLocalBattleRecaps(): BattleReviewDetail[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BATTLE_RECAPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BattleReviewDetail[]) : [];
  } catch {
    return [];
  }
}

export function findLocalBattleRecap(matchId: string): BattleReviewDetail | null {
  return listLocalBattleRecaps().find((r) => r.matchId === matchId) ?? null;
}
