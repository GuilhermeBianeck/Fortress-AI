// Reusable Battle Recap, Timeline & Per-Game Performance Review Modal.
// Used in PostMatchModal (immediate post-battle review), Account -> Career Stats (user history),
// and Admin Portal -> Battles & Performance (/admin/battles).

import React from 'react';
import {
  Activity,
  Award,
  Clock,
  Cpu,
  Crosshair,
  Flame,
  Gauge,
  Monitor,
  Shield,
  Skull,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import type { BattleReviewDetail, PerformanceGrade } from '@shared/platformTypes';
import type { MapId } from '@shared/types';
import { resolveMapRealmArt } from '@sprites/aaaArt';
import { formatDurationSec } from '../platform/matchPerformanceTracker';

export interface BattleReviewModalProps {
  battle: BattleReviewDetail;
  isAdminView?: boolean;
  onClose: () => void;
}

const GRADE_STYLE: Record<PerformanceGrade, { badge: string; label: string }> = {
  S: {
    badge: 'border-[#5cf2a4] bg-[#0a3c29] text-[#8effca]',
    label: 'Silky Smooth',
  },
  A: {
    badge: 'border-[#72e6ff] bg-[#0c355c] text-[#b4f2ff]',
    label: 'Very Smooth',
  },
  B: {
    badge: 'border-[#ffe078] bg-[#4a3208] text-[#fff0b3]',
    label: 'Playable',
  },
  C: {
    badge: 'border-[#ffaa44] bg-[#4d2508] text-[#ffd49e]',
    label: 'Frame Drops',
  },
  D: {
    badge: 'border-[#ff7366] bg-[#591218] text-[#ffc4be]',
    label: 'Heavy Lag',
  },
};

function formatTimelineClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const BattleReviewModal: React.FC<BattleReviewModalProps> = ({
  battle,
  isAdminView = false,
  onClose,
}) => {
  const perf = battle.performance;
  const recap = battle.recap;
  const accuracy =
    battle.shotsFired > 0
      ? Math.round((battle.shotsHit / battle.shotsFired) * 100)
      : recap?.accuracyPct ?? 0;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#040d1d]/82 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Battle Recap and Performance Review"
      data-testid="battle-review-modal"
    >
      <div className="royal-plaque-shell max-w-4xl">
        <span className="royal-plaque-corner is-tl" aria-hidden="true" />
        <span className="royal-plaque-corner is-tr" aria-hidden="true" />
        <span className="royal-plaque-corner is-bl" aria-hidden="true" />
        <span className="royal-plaque-corner is-br" aria-hidden="true" />

        <div className="royal-plaque-body flex max-h-[90dvh] w-full flex-col overflow-hidden">
          {/* Header with Painted Realm Art Backdrop */}
          <div className="relative flex items-center justify-between gap-3 overflow-hidden border-b-2 border-[#c6933d] bg-[#0e2a4a] px-4 py-3.5 text-[#fff3cd]">
            <img
              src={resolveMapRealmArt((battle.mapId as MapId) || 'floating_islands')}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#07162e]/95 via-[#0b2347]/78 to-[#07162e]/92"
            />
            <div className="relative z-10 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md border px-2 py-0.5 font-royal text-[11px] font-black uppercase ${
                    battle.winnerTeam === 'draw'
                      ? 'border-[#ffe078] bg-[#4a3208] text-[#fff0b3]'
                      : battle.won
                        ? 'border-[#5cf2a4] bg-[#0a3c29] text-[#8effca]'
                        : 'border-[#ff7366] bg-[#591218] text-[#ffc4be]'
                  }`}
                >
                  {battle.winnerTeam === 'draw'
                    ? 'DRAW'
                    : battle.won
                      ? 'VICTORY'
                      : 'DEFEAT'}
                </span>
                <h2 className="truncate font-royal text-base font-black tracking-wide text-[#ffe8a3] sm:text-lg">
                  Battle Recap &amp; Performance Review
                </h2>
              </div>
              <p className="mt-0.5 text-[11px] font-semibold text-[#cde2f5]">
                {battle.mode.replace(/_/g, ' ')} • {battle.mapId.replace(/_/g, ' ')} •{' '}
                {new Date(battle.createdAt).toLocaleString()}
                {isAdminView && battle.displayName ? ` • Commander: ${battle.displayName}` : ''}
                {isAdminView && battle.email ? ` (${battle.email})` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Battle Review"
              data-testid="battle-review-close-btn"
              className="royal-btn-brass relative z-10 !min-h-[36px] !min-w-[36px] !p-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs text-[#e7f0fb] sm:px-5">
            {/* Key Battle Summary Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  label: 'Duration',
                  val: formatDurationSec(battle.durationSec),
                  icon: Clock,
                  color: 'text-[#ffe799]',
                },
                {
                  label: 'Turns',
                  val: String(battle.turns),
                  icon: Swords,
                  color: 'text-[#72e6ff]',
                },
                {
                  label: 'Damage Dealt',
                  val: battle.damageDealt.toLocaleString(),
                  icon: Flame,
                  color: 'text-[#ff9b8f]',
                },
                {
                  label: 'Accuracy',
                  val: `${accuracy}%`,
                  sub: `${battle.shotsHit}/${battle.shotsFired} hits`,
                  icon: Crosshair,
                  color: 'text-[#5cf2a4]',
                },
                {
                  label: 'Pitfalls / 65°+',
                  val: `${battle.pitfallKills} / ${battle.highAngleHits}`,
                  icon: Zap,
                  color: 'text-[#e5a8ff]',
                },
                {
                  label: 'Combos',
                  val: String(battle.elementalReactions),
                  icon: Sparkles,
                  color: 'text-[#ffd369]',
                },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="royal-parchment-inset p-2.5 text-center">
                    <div className="flex items-center justify-center gap-1 text-[10px] font-bold tracking-wider text-[#9bb8d8] uppercase">
                      <Icon className="h-3 w-3 text-[#72e6ff]" />
                      {stat.label}
                    </div>
                    <div className={`mt-1 font-royal text-lg font-black ${stat.color}`}>
                      {stat.val}
                    </div>
                    {'sub' in stat && stat.sub && (
                      <div className="text-[10px] text-[#8ea9c9]">{stat.sub}</div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Highlights Badges */}
            {recap && recap.highlights.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="flex items-center gap-1 text-[11px] font-extrabold text-[#ffe694]">
                  <Award className="h-3.5 w-3.5 text-[#ffd262]" />
                  Highlights:
                </span>
                {recap.highlights.map((h) => (
                  <span
                    key={h}
                    className="rounded-full border border-[#e4b144]/55 bg-[#12284c] px-2.5 py-0.5 text-[11px] font-bold text-[#fff1c2]"
                  >
                    {h}
                  </span>
                ))}
              </div>
            )}

            {/* Per-Game Client Performance Telemetry */}
            <section className="royal-parchment space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                  <Gauge className="h-4 w-4 text-[#72e6ff]" />
                  Game Performance Telemetry
                </h3>
                {perf ? (
                  <span
                    data-testid="battle-review-perf-grade"
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-black ${GRADE_STYLE[perf.grade].badge}`}
                  >
                    Grade {perf.grade} • {GRADE_STYLE[perf.grade].label}
                  </span>
                ) : (
                  <span className="rounded-full border border-[#6e8bb0]/40 bg-[#0d1f3c] px-2.5 py-0.5 text-[10px] font-bold text-[#9bb8d8]">
                    Legacy match (pre-telemetry)
                  </span>
                )}
              </div>

              {perf ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="royal-parchment-inset p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-[#8ea9c9] uppercase">
                      <Activity className="h-3 w-3 text-[#5cf2a4]" />
                      Avg / Min FPS
                    </div>
                    <div className="mt-0.5 font-mono text-base font-black text-[#5cf2a4]">
                      {perf.avgFps} <span className="text-xs text-[#9bb8d8]">/ {perf.minFps}</span>
                    </div>
                  </div>
                  <div className="royal-parchment-inset p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-[#8ea9c9] uppercase">
                      <Gauge className="h-3 w-3 text-[#72e6ff]" />
                      p95 / Max Frame
                    </div>
                    <div className="mt-0.5 font-mono text-base font-black text-[#72e6ff]">
                      {perf.p95FrameMs}ms{' '}
                      <span className="text-xs text-[#9bb8d8]">/ {perf.maxFrameMs}ms</span>
                    </div>
                  </div>
                  <div className="royal-parchment-inset p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-[#8ea9c9] uppercase">
                      <Cpu className="h-3 w-3 text-[#ffd262]" />
                      Jank / Physics
                    </div>
                    <div className="mt-0.5 font-mono text-base font-black text-[#ffd262]">
                      {perf.jankFrames}{' '}
                      <span className="text-xs text-[#9bb8d8]">• {perf.avgPhysicsTickMs}ms</span>
                    </div>
                  </div>
                  <div className="royal-parchment-inset p-2.5">
                    <div className="flex items-center gap-1 text-[10px] text-[#8ea9c9] uppercase">
                      <Monitor className="h-3 w-3 text-[#e5a8ff]" />
                      Device / Particles
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-[#e5a8ff]">
                      {perf.deviceClass} ({perf.viewport})
                    </div>
                    <div className="font-mono text-[10px] text-[#9bb8d8]">
                      {perf.framesRendered.toLocaleString()} frames • peak {perf.maxParticles} VFX
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-[#9bb8d8]">
                  This match was played before per-game FPS &amp; frame-pacing telemetry was enabled.
                  All new matches automatically capture FPS, p95 frame time, jank count, and device class.
                </p>
              )}
            </section>

            {/* Combatants Scoreboard */}
            {recap && recap.units.length > 0 && (
              <section className="royal-parchment space-y-2.5 p-4">
                <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                  <Shield className="h-4 w-4 text-[#ffd262]" />
                  Combatants Scoreboard
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {recap.units.map((u) => {
                    const hpPct = u.maxHp > 0 ? Math.max(0, Math.round((u.hp / u.maxHp) * 100)) : 0;
                    const isAlpha = u.team === 'alpha';
                    return (
                      <div
                        key={u.id}
                        className="royal-parchment-inset space-y-1.5 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                                isAlpha
                                  ? 'bg-[#0e427a] text-[#9ce5ff]'
                                  : 'bg-[#5c1820] text-[#ffc4be]'
                              }`}
                            >
                              {u.team}
                            </span>
                            <strong className="text-[#f4f8ff]">{u.name}</strong>
                            {u.isBoss && <Skull className="h-3.5 w-3.5 text-[#ffd262]" />}
                            {u.isAI && !u.isBoss && (
                              <span className="text-[10px] text-[#8ea9c9]">(AI)</span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-[#c6dcf2]">
                            {u.weaponId.replace(/_/g, ' ')}
                          </span>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#061124]">
                          <div
                            className={`h-full rounded-full ${
                              u.alive ? 'bg-[#4ee89d]' : 'bg-[#ff5f56]/50'
                            }`}
                            style={{ width: `${hpPct}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#b8d0eb]">
                          <span>
                            {u.alive ? `${u.hp}/${u.maxHp} HP` : `KO (${u.koReason ?? 'defeated'})`}
                          </span>
                          <span className="text-[#ff9b8f]">{u.damageDealt} DMG</span>
                          <span className="text-[#72e6ff]">
                            {u.shotsHit}/{u.shotsFired} ({u.accuracyPct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Turn-by-Turn Battle Timeline */}
            {recap && recap.timeline.length > 0 && (
              <section className="royal-parchment space-y-2.5 p-4">
                <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                  <Clock className="h-4 w-4 text-[#5cf2a4]" />
                  Battle Play-by-Play Timeline ({recap.timeline.length} events)
                </h3>
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {recap.timeline.map((ev, idx) => (
                    <div
                      key={`${ev.turn}-${idx}`}
                      className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-1.5 text-[11px] ${
                        ev.highlight
                          ? 'border-[#f5c85c]/55 bg-[#13294d] text-[#fff4d4]'
                          : 'border-[#e4b144]/20 bg-[#081730] text-[#c6dcf2]'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <span className="shrink-0 rounded bg-[#0c203f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#72e6ff]">
                          T{ev.turn}
                        </span>
                        <span>{ev.summary}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-[#8ea9c9]">
                        {formatTimelineClock(ev.elapsedSec)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Deterministic Audit Footer */}
            <div className="royal-parchment-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-[10px] text-[#8ea9c9]">
              <span>Match ID: {battle.matchId}</span>
              <span>
                Seed: {battle.seed} • Hash: {battle.finalStateHash.slice(0, 12)}
                {battle.commandsCount > 0 ? ` • ${battle.commandsCount} cmds` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-[#e4b144]/35 bg-[#09162e] px-4 py-3">
            <button
              type="button"
              onClick={onClose}
              className="royal-btn-gold !min-h-[38px] px-5 text-xs"
            >
              Close Recap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
