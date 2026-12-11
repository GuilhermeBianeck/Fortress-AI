// Tactical Items (6) and AP Combo Modifiers (3) with explicit Turn-Delay trade-offs.
// Pure headless TypeScript — zero DOM imports.

import type { TypedEventBus } from '@shared/events';
import type { ComboModifierId, EngineState, ItemId, UnitState } from '@shared/types';
import { getComboModifierConfig, getItemConfig } from '@core/configLoader';

export interface ItemUseResult {
  accepted: boolean;
  reason?: string;
}

export function applyTacticalItem(
  state: EngineState,
  unit: UnitState,
  itemId: ItemId,
  events: TypedEventBus,
): ItemUseResult {
  const cfg = getItemConfig(itemId);
  const remaining = unit.itemUses[itemId] ?? 0;
  if (remaining <= 0) {
    return { accepted: false, reason: `No uses remaining for ${cfg.name}` };
  }
  if (unit.ap < cfg.apCost) {
    return { accepted: false, reason: `Need ${cfg.apCost} AP (have ${unit.ap})` };
  }

  unit.ap -= cfg.apCost;
  unit.itemUses[itemId] = remaining - 1;
  unit.turnDelay += cfg.turnDelay;
  events.emit('TURN_DELAYED', {
    unitId: unit.id,
    addedDelay: cfg.turnDelay,
    totalDelay: unit.turnDelay,
    reason: cfg.name,
  });

  switch (itemId) {
    case 'paper_plane':
      unit.teleportArmed = true;
      break;
    case 'shield':
      unit.shieldHp = Math.min(450, unit.shieldHp + 220);
      if (!unit.statuses.some((s) => s.type === 'shielded')) {
        unit.statuses.push({ type: 'shielded', turnsRemaining: 2, magnitude: 220 });
      }
      break;
    case 'heal': {
      const healAmount = 260;
      unit.hp = Math.min(unit.maxHp, unit.hp + healAmount);
      unit.statuses = unit.statuses.filter((s) => s.type !== 'burning' && s.type !== 'oiled');
      break;
    }
    case 'wind_reversal': {
      const prev = state.wind;
      const scale = Math.min(1, Math.max(0.2, state.windScale ?? 1));
      state.wind = prev === 0 ? Math.round(4.5 * scale * 10) / 10 : -prev;
      events.emit('WIND_CHANGED', { previousWind: prev, wind: state.wind });
      break;
    }
    case 'digging_charge':
      unit.diggingChargeActive = true;
      break;
    case 'power_boost':
      unit.powerBoostActive = true;
      break;
  }

  return { accepted: true };
}

export function toggleComboModifier(
  unit: UnitState,
  modifierId: ComboModifierId,
): ItemUseResult {
  const cfg = getComboModifierConfig(modifierId);
  const idx = unit.activeModifiers.indexOf(modifierId);
  if (idx >= 0) {
    unit.activeModifiers.splice(idx, 1);
    unit.ap = Math.min(unit.maxAp, unit.ap + cfg.apCost);
    return { accepted: true };
  }

  if (unit.ap < cfg.apCost) {
    return { accepted: false, reason: `Need ${cfg.apCost} AP for ${cfg.name}` };
  }
  unit.ap -= cfg.apCost;
  unit.activeModifiers.push(modifierId);
  return { accepted: true };
}

export interface ComputedShotCombo {
  damageMultiplier: number;
  carveMultiplier: number;
  volleyCount: number;
  grantsExtraTurn: boolean;
  extraTurnDelay: number;
}

export function computeShotCombo(unit: UnitState, ultimateDamageMult: number, ultimateCarveMult: number): ComputedShotCombo {
  let damageMultiplier = 1;
  let carveMultiplier = 1;
  let volleyCount = 1;
  let grantsExtraTurn = false;
  let extraTurnDelay = 0;

  for (const modId of unit.activeModifiers) {
    const cfg = getComboModifierConfig(modId);
    damageMultiplier *= cfg.damageMultiplier;
    volleyCount += cfg.extraShots;
    if (cfg.grantsExtraTurn) grantsExtraTurn = true;
    extraTurnDelay += cfg.turnDelay;
  }

  if (unit.powerBoostActive) {
    damageMultiplier *= 1.5;
  }
  if (unit.diggingChargeActive) {
    carveMultiplier *= 1.85;
  }
  if (unit.ultimateArmed && unit.rage >= unit.maxRage) {
    damageMultiplier *= ultimateDamageMult;
    carveMultiplier *= ultimateCarveMult;
  }

  return {
    damageMultiplier,
    carveMultiplier,
    volleyCount,
    grantsExtraTurn,
    extraTurnDelay,
  };
}
