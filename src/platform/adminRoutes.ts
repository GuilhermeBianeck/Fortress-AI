// Pure route and funnel helpers for the Royal Admin Portal (/admin and /admin/*).

import type { AdminSectionId, FunnelStepMetric } from '@shared/platformTypes';

export const ADMIN_SECTION_PATHS: Record<AdminSectionId, string> = {
  overview: '/admin',
  analytics: '/admin/analytics',
  quests: '/admin/quests',
  battles: '/admin/battles',
  players: '/admin/players',
  moderation: '/admin/moderation',
  campaigns: '/admin/campaigns',
  system: '/admin/system',
};

export function resolveAdminSectionFromPathname(pathname: string): AdminSectionId | null {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === '/admin') return 'overview';
  if (normalized === '/admin/analytics') return 'analytics';
  if (normalized === '/admin/quests') return 'quests';
  if (normalized === '/admin/battles') return 'battles';
  if (normalized === '/admin/players') return 'players';
  if (normalized === '/admin/moderation') return 'moderation';
  if (normalized === '/admin/campaigns') return 'campaigns';
  if (normalized === '/admin/system') return 'system';
  return null;
}

export function findBiggestDropStepId(steps: FunnelStepMetric[]): string | null {
  let maxDrop = 0;
  let winner: string | null = null;
  for (let i = 1; i < steps.length; i++) {
    const step = steps[i]!;
    if (step.dropOffFromPrevPct > maxDrop && steps[i - 1]!.count > 0) {
      maxDrop = step.dropOffFromPrevPct;
      winner = step.id;
    }
  }
  return winner;
}
