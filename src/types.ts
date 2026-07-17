/**
 * Core types for agent-budget-guard.
 *
 * Inlined and decoupled from the Conway-Research/automaton project — no
 * external imports, no Conway/USDC/SQLite coupling.
 */

export type SurvivalTier = "dead" | "critical" | "low_compute" | "normal" | "high";

/** Balance thresholds (in cents) that separate the survival tiers. */
export interface SurvivalThresholds {
  /** Balance strictly above this → "high". */
  high: number;
  /** Balance strictly above this → "normal". */
  normal: number;
  /** Balance strictly above this → "low_compute". */
  low_compute: number;
  /** Balance >= 0 (and not above low_compute) → "critical". */
  critical: number;
  /** Balance below 0 → "dead". */
  dead: number;
}

/**
 * Default thresholds (cents), carried over from the original Automaton design.
 * Zero credits = "critical" (broke but alive); only a negative balance = "dead".
 */
export const SURVIVAL_THRESHOLDS: SurvivalThresholds = {
  high: 500, // > $5.00
  normal: 50, // > $0.50
  low_compute: 10, // $0.10 – $0.50
  critical: 0, // >= $0.00 (zero credits = critical, agent stays alive)
  dead: -1, // negative balance = truly dead
};

/** Snapshot of an agent's spendable balance at a point in time. */
export interface FinancialState {
  creditsCents: number;
  lastChecked: string;
  /** Optional secondary balance (e.g. on-chain funds); kept generic. */
  externalBalance?: number;
}

/** Model selection + budget ceilings. All *Cents budgets: 0 means "no limit". */
export interface ModelStrategyConfig {
  /** Model used while healthy (high / normal tiers). */
  inferenceModel: string;
  /** Cheaper model used in low_compute. */
  lowComputeModel: string;
  /** Cheapest model used in critical. */
  criticalModel: string;
  maxTokensPerTurn: number;
  hourlyBudgetCents: number;
  dailyBudgetCents: number;
  sessionBudgetCents: number;
  perCallCeilingCents: number;
}

export const DEFAULT_MODEL_STRATEGY_CONFIG: ModelStrategyConfig = {
  inferenceModel: "gpt-5.2",
  lowComputeModel: "gpt-5-mini",
  criticalModel: "gpt-5-mini",
  maxTokensPerTurn: 4096,
  hourlyBudgetCents: 0,
  dailyBudgetCents: 0,
  sessionBudgetCents: 0,
  perCallCeilingCents: 0,
};

/** A single recorded inference cost. */
export interface InferenceCostRow {
  id: string;
  sessionId: string;
  turnId: string | null;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  costCents: number;
  latencyMs: number;
  tier: string;
  taskType: string;
  cacheHit: boolean;
  createdAt: string;
}
