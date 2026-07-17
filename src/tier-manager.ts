/**
 * TierManager — stateful wrapper around the pure tier functions.
 *
 * Detects tier changes (the generic idea extracted from the original resource
 * monitor, minus the Conway/DB specifics), applies restrictions via hooks, and
 * keeps a capped in-memory transition history.
 */

import type { SurvivalTier, SurvivalThresholds } from "./types.js";
import { SURVIVAL_THRESHOLDS } from "./types.js";
import {
  getSurvivalTier,
  applyTierRestrictions,
  canRunInference,
  type TierHooks,
} from "./tiers.js";

export interface ModeTransition {
  from: SurvivalTier;
  to: SurvivalTier;
  timestamp: string;
  creditsCents: number;
}

export interface TierManagerOptions {
  /** Balance thresholds; defaults to SURVIVAL_THRESHOLDS. */
  thresholds?: SurvivalThresholds;
  /** Hooks invoked when restrictions are applied. */
  hooks?: TierHooks;
  /** Max transitions to retain. Default 50. */
  maxHistory?: number;
}

export interface TierUpdate {
  tier: SurvivalTier;
  previousTier: SurvivalTier | null;
  tierChanged: boolean;
  transition: ModeTransition | null;
}

export class TierManager {
  private readonly thresholds: SurvivalThresholds;
  private readonly hooks: TierHooks;
  private readonly maxHistory: number;
  private currentTier: SurvivalTier | null = null;
  private history: ModeTransition[] = [];

  constructor(options: TierManagerOptions = {}) {
    this.thresholds = options.thresholds ?? SURVIVAL_THRESHOLDS;
    this.hooks = options.hooks ?? {};
    this.maxHistory = options.maxHistory ?? 50;
  }

  /** Map a balance (cents) to a tier using the configured thresholds. */
  getTier(creditsCents: number): SurvivalTier {
    return getSurvivalTier(creditsCents, this.thresholds);
  }

  /**
   * Reconcile against a new balance: compute the tier, detect a change,
   * record a transition, and apply restrictions. Returns what happened.
   */
  update(creditsCents: number): TierUpdate {
    const tier = this.getTier(creditsCents);
    const previousTier = this.currentTier;
    const tierChanged = previousTier !== null && previousTier !== tier;

    let transition: ModeTransition | null = null;
    if (tierChanged) {
      transition = this.recordTransition(previousTier as SurvivalTier, tier, creditsCents);
    }

    applyTierRestrictions(tier, this.hooks);
    this.currentTier = tier;

    return { tier, previousTier, tierChanged, transition };
  }

  /** Append a transition to history, capped at `maxHistory` (drops oldest). */
  recordTransition(from: SurvivalTier, to: SurvivalTier, creditsCents: number): ModeTransition {
    const transition: ModeTransition = {
      from,
      to,
      timestamp: new Date().toISOString(),
      creditsCents,
    };
    this.history.push(transition);
    if (this.history.length > this.maxHistory) {
      this.history.splice(0, this.history.length - this.maxHistory);
    }
    return transition;
  }

  /** Copy of the transition history (oldest first). */
  getHistory(): ModeTransition[] {
    return [...this.history];
  }

  /** The last observed tier, or null before the first update(). */
  getCurrentTier(): SurvivalTier | null {
    return this.currentTier;
  }

  /** Whether inference is allowed in the current tier (false only when dead). */
  canRunInference(): boolean {
    return this.currentTier !== null && canRunInference(this.currentTier);
  }
}
