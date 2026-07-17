import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getSurvivalTier,
  getModelForTier,
  canRunInference,
  TierManager,
  InferenceBudgetTracker,
  InMemoryCostStore,
  DEFAULT_MODEL_STRATEGY_CONFIG,
  type ModelStrategyConfig,
  type InferenceCostRow,
} from "./index.js";

// (1) getSurvivalTier boundary values → high/normal/low_compute/critical/dead.
test("getSurvivalTier maps boundary balances to the right tier", () => {
  assert.equal(getSurvivalTier(1000), "high"); // > 500
  assert.equal(getSurvivalTier(501), "high");
  assert.equal(getSurvivalTier(500), "normal"); // boundary: not > 500
  assert.equal(getSurvivalTier(51), "normal");
  assert.equal(getSurvivalTier(50), "low_compute"); // boundary: not > 50
  assert.equal(getSurvivalTier(11), "low_compute");
  assert.equal(getSurvivalTier(10), "critical"); // boundary: not > 10
  assert.equal(getSurvivalTier(1), "critical");
  assert.equal(getSurvivalTier(0), "critical"); // zero → critical (alive)
  assert.equal(getSurvivalTier(-1), "dead"); // negative → dead
  assert.equal(getSurvivalTier(-500), "dead");
});

test("getSurvivalTier honors custom thresholds", () => {
  const thresholds = { high: 100, normal: 20, low_compute: 5, critical: 0, dead: -1 };
  assert.equal(getSurvivalTier(150, thresholds), "high");
  assert.equal(getSurvivalTier(50, thresholds), "normal");
  assert.equal(getSurvivalTier(3, thresholds), "critical");
});

// (2) checkBudget denies over per-call ceiling and over hourly budget.
test("checkBudget denies over per-call ceiling", () => {
  const config: ModelStrategyConfig = {
    ...DEFAULT_MODEL_STRATEGY_CONFIG,
    perCallCeilingCents: 50,
  };
  const tracker = new InferenceBudgetTracker(config);
  assert.equal(tracker.checkBudget(40).allowed, true);
  const denied = tracker.checkBudget(60);
  assert.equal(denied.allowed, false);
  assert.match(denied.reason ?? "", /ceiling/);
});

test("checkBudget denies over hourly budget using recorded costs", () => {
  const config: ModelStrategyConfig = {
    ...DEFAULT_MODEL_STRATEGY_CONFIG,
    hourlyBudgetCents: 100,
  };
  const store = new InMemoryCostStore();
  const tracker = new InferenceBudgetTracker(config, store);

  const row = (costCents: number): Omit<InferenceCostRow, "id" | "createdAt"> => ({
    sessionId: "s1",
    turnId: null,
    model: "gpt-5.2",
    provider: "openai",
    inputTokens: 0,
    outputTokens: 0,
    costCents,
    latencyMs: 0,
    tier: "high",
    taskType: "chat",
    cacheHit: false,
  });

  tracker.recordCost(row(80)); // 80c already spent this hour
  assert.equal(tracker.getHourlyCost(), 80);
  assert.equal(tracker.checkBudget(15).allowed, true); // 80 + 15 = 95 <= 100
  const denied = tracker.checkBudget(30); // 80 + 30 = 110 > 100
  assert.equal(denied.allowed, false);
  assert.match(denied.reason ?? "", /Hourly/);
});

// (3) Tier transition recorded + history capped.
test("TierManager records transitions on tier change", () => {
  const seen: string[] = [];
  const mgr = new TierManager({ hooks: { onTier: (t) => seen.push(t) } });

  assert.equal(mgr.update(1000).tierChanged, false); // first observation, no change
  const drop = mgr.update(5); // high → critical
  assert.equal(drop.tierChanged, true);
  assert.equal(drop.transition?.from, "high");
  assert.equal(drop.transition?.to, "critical");
  assert.equal(mgr.getHistory().length, 1);
  assert.deepEqual(seen, ["high", "critical"]);
});

test("TierManager caps transition history at maxHistory (50)", () => {
  const mgr = new TierManager();
  for (let i = 0; i < 60; i++) {
    mgr.recordTransition("high", "normal", 100);
  }
  assert.equal(mgr.getHistory().length, 50);
});

// (4) getModelForTier returns cheap model in low_compute/critical, default otherwise.
test("getModelForTier downgrades to the cheap model when low", () => {
  const def = "gpt-5.2";
  const cheap = "gpt-5-mini";
  assert.equal(getModelForTier("high", def, cheap), def);
  assert.equal(getModelForTier("normal", def, cheap), def);
  assert.equal(getModelForTier("low_compute", def, cheap), cheap);
  assert.equal(getModelForTier("critical", def, cheap), cheap);
  // cheap-model name is configurable, not hardcoded
  assert.equal(getModelForTier("critical", def, "haiku"), "haiku");
  assert.equal(getModelForTier("low_compute", def), "gpt-5-mini"); // default cheap
});

// (5) canRunInference is false only when dead.
test("canRunInference is false only when dead", () => {
  assert.equal(canRunInference("high"), true);
  assert.equal(canRunInference("normal"), true);
  assert.equal(canRunInference("low_compute"), true);
  assert.equal(canRunInference("critical"), true);
  assert.equal(canRunInference("dead"), false);
});
