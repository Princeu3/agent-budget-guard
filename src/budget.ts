/**
 * InferenceBudgetTracker — enforces per-call, hourly, daily and session
 * inference budgets.
 *
 * Storage is decoupled behind the `CostStore` interface; `InMemoryCostStore`
 * is the zero-dependency default. Swap in a SQLite/Redis-backed store by
 * implementing `CostStore`.
 */

import { randomUUID } from "node:crypto";
import type { InferenceCostRow, ModelStrategyConfig } from "./types.js";

export interface BudgetDecision {
  allowed: boolean;
  reason?: string;
}

/** Pluggable persistence for recorded inference costs. */
export interface CostStore {
  /** Persist a cost row (id + createdAt assigned by the store); returns the id. */
  insert(row: Omit<InferenceCostRow, "id" | "createdAt">): string;
  getSessionCosts(sessionId: string): InferenceCostRow[];
  getDailyCost(date?: string): number;
  getHourlyCost(): number;
  getModelCosts(model: string, days?: number): { totalCents: number; callCount: number };
}

/** In-memory CostStore. Zero dependencies; ids via crypto.randomUUID(). */
export class InMemoryCostStore implements CostStore {
  private rows: InferenceCostRow[] = [];

  insert(row: Omit<InferenceCostRow, "id" | "createdAt">): string {
    const id = randomUUID();
    this.rows.push({ ...row, id, createdAt: new Date().toISOString() });
    return id;
  }

  getSessionCosts(sessionId: string): InferenceCostRow[] {
    return this.rows.filter((r) => r.sessionId === sessionId);
  }

  getDailyCost(date?: string): number {
    const target = date ?? new Date().toISOString().slice(0, 10);
    return this.rows
      .filter((r) => r.createdAt.slice(0, 10) === target)
      .reduce((sum, r) => sum + r.costCents, 0);
  }

  getHourlyCost(): number {
    const start = new Date();
    start.setMinutes(0, 0, 0); // start of the current hour
    const startMs = start.getTime();
    return this.rows
      .filter((r) => new Date(r.createdAt).getTime() >= startMs)
      .reduce((sum, r) => sum + r.costCents, 0);
  }

  getModelCosts(model: string, days?: number): { totalCents: number; callCount: number } {
    const since = days ? Date.now() - days * 86_400_000 : 0;
    const matched = this.rows.filter(
      (r) => r.model === model && new Date(r.createdAt).getTime() >= since,
    );
    return {
      totalCents: matched.reduce((sum, r) => sum + r.costCents, 0),
      callCount: matched.length,
    };
  }
}

export class InferenceBudgetTracker {
  readonly config: ModelStrategyConfig;
  private readonly store: CostStore;

  constructor(config: ModelStrategyConfig, store: CostStore = new InMemoryCostStore()) {
    this.config = config;
    this.store = store;
  }

  /**
   * Check whether a call with `estimatedCostCents` fits within budget.
   * Enforces (in order) the per-call ceiling, hourly, daily and — when a
   * sessionId is supplied — session budgets. Each budget of 0 means no limit.
   */
  checkBudget(
    estimatedCostCents: number,
    _model?: string,
    sessionId?: string,
  ): BudgetDecision {
    const c = this.config;

    if (c.perCallCeilingCents > 0 && estimatedCostCents > c.perCallCeilingCents) {
      return {
        allowed: false,
        reason: `Per-call cost ${estimatedCostCents}c exceeds ceiling of ${c.perCallCeilingCents}c`,
      };
    }

    if (c.hourlyBudgetCents > 0) {
      const spent = this.store.getHourlyCost();
      if (spent + estimatedCostCents > c.hourlyBudgetCents) {
        return {
          allowed: false,
          reason: `Hourly budget exhausted: ${spent}c spent + ${estimatedCostCents}c estimated > ${c.hourlyBudgetCents}c limit`,
        };
      }
    }

    if (c.dailyBudgetCents > 0) {
      const spent = this.store.getDailyCost();
      if (spent + estimatedCostCents > c.dailyBudgetCents) {
        return {
          allowed: false,
          reason: `Daily budget exhausted: ${spent}c spent + ${estimatedCostCents}c estimated > ${c.dailyBudgetCents}c limit`,
        };
      }
    }

    if (c.sessionBudgetCents > 0 && sessionId) {
      const spent = this.getSessionCost(sessionId);
      if (spent + estimatedCostCents > c.sessionBudgetCents) {
        return {
          allowed: false,
          reason: `Session budget exhausted: ${spent}c spent + ${estimatedCostCents}c estimated > ${c.sessionBudgetCents}c limit`,
        };
      }
    }

    return { allowed: true };
  }

  /** Record a completed inference cost. Returns the stored row id. */
  recordCost(cost: Omit<InferenceCostRow, "id" | "createdAt">): string {
    return this.store.insert(cost);
  }

  getHourlyCost(): number {
    return this.store.getHourlyCost();
  }

  getDailyCost(date?: string): number {
    return this.store.getDailyCost(date);
  }

  getSessionCost(sessionId: string): number {
    return this.store.getSessionCosts(sessionId).reduce((sum, c) => sum + c.costCents, 0);
  }

  getModelCosts(model: string, days?: number): { totalCents: number; callCount: number } {
    return this.store.getModelCosts(model, days);
  }
}
