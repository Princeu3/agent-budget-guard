/**
 * agent-budget-guard — budget-aware degradation for cost-bounded AI agents.
 *
 * Map a spend balance to survival tiers, enforce per-call / hourly / daily /
 * session inference budgets, and downgrade the model when funds run low.
 */

export type {
  SurvivalTier,
  SurvivalThresholds,
  FinancialState,
  ModelStrategyConfig,
  InferenceCostRow,
} from "./types.js";
export { SURVIVAL_THRESHOLDS, DEFAULT_MODEL_STRATEGY_CONFIG } from "./types.js";

export {
  getSurvivalTier,
  formatCredits,
  canRunInference,
  getModelForTier,
  applyTierRestrictions,
  type TierHooks,
} from "./tiers.js";

export {
  TierManager,
  type ModeTransition,
  type TierManagerOptions,
  type TierUpdate,
} from "./tier-manager.js";

export {
  InferenceBudgetTracker,
  InMemoryCostStore,
  type CostStore,
  type BudgetDecision,
} from "./budget.js";
