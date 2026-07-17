/**
 * Pure tier functions: map a balance to a survival tier, pick a model for a
 * tier, and apply tier restrictions via injected hooks.
 *
 * Everything here is configurable — thresholds and the cheap-model name are
 * parameters, never hardcoded constants baked into the logic.
 */

import type { SurvivalTier, SurvivalThresholds } from "./types.js";
import { SURVIVAL_THRESHOLDS } from "./types.js";

/**
 * Determine the survival tier for a balance (cents).
 * Checked in descending order: high > normal > low_compute > critical > dead.
 * Zero → "critical" (broke but alive); negative → "dead".
 */
export function getSurvivalTier(
  creditsCents: number,
  thresholds: SurvivalThresholds = SURVIVAL_THRESHOLDS,
): SurvivalTier {
  if (creditsCents > thresholds.high) return "high";
  if (creditsCents > thresholds.normal) return "normal";
  if (creditsCents > thresholds.low_compute) return "low_compute";
  if (creditsCents >= 0) return "critical";
  return "dead";
}

/** Format a cents amount for display, e.g. 512 → "$5.12". */
export function formatCredits(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Inference is allowed in every tier except "dead". */
export function canRunInference(tier: SurvivalTier): boolean {
  return tier !== "dead";
}

/**
 * Pick the model for a tier. Downgrades to `cheapModel` once funds run low
 * (low_compute / critical / dead); uses `defaultModel` while healthy.
 * `cheapModel` is a config option (default "gpt-5-mini"), not hardcoded logic.
 */
export function getModelForTier(
  tier: SurvivalTier,
  defaultModel: string,
  cheapModel = "gpt-5-mini",
): string {
  switch (tier) {
    case "high":
    case "normal":
      return defaultModel;
    case "low_compute":
    case "critical":
    case "dead":
      return cheapModel;
  }
}

/** Hooks the caller injects to react to tier changes (decoupled from any DB). */
export interface TierHooks {
  /** Called with `true` to enter low-compute mode, `false` to leave it. */
  setLowComputeMode?: (on: boolean) => void;
  /** Called with the tier every time restrictions are applied. */
  onTier?: (tier: SurvivalTier) => void;
}

/**
 * Apply tier restrictions through injected hooks.
 * high/normal → low-compute off; low_compute/critical/dead → low-compute on.
 */
export function applyTierRestrictions(tier: SurvivalTier, hooks: TierHooks = {}): void {
  const lowCompute = tier === "low_compute" || tier === "critical" || tier === "dead";
  hooks.setLowComputeMode?.(lowCompute);
  hooks.onTier?.(tier);
}
