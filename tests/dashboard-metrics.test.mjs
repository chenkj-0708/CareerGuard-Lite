import assert from "node:assert/strict";
import { dashboardMetrics } from "../lib/dashboard-metrics.js";
import { CONFIG_ID, LEGACY_CONFIG_ID } from "../lib/risk-rules.js";

const row = (id, overrides = {}) => ({
  id, scenarioId: id, createdAt: "2026-11-13T00:00:01Z", configId: CONFIG_ID,
  groundTruth: "low", reference: { recordedBeforePrediction: true },
  page: { pageStatus: "scoreable", extractionStatus: "reliable" },
  baselines: Object.fromEntries(["textOnly", "metadataOnly", "multiSignal"].map(key => [key, { score: 5, tier: "low" }])),
  ...overrides
});
const first = row("one");
first.baselines.textOnly = { score: 70, tier: "elevated" };
const records = [row("one", { id: "retry", createdAt: "2026-11-13T00:00:02Z" }), first,
  row("insufficient", { groundTruth: "reference-insufficient" }), row("unlabelled", { groundTruth: null }),
  row("late", { reference: { recordedBeforePrediction: false } }), row("no-reference", { reference: null }),
  row("old", { configId: "old" }), row("failed", { createdAt: "2026-11-13T00:00:02Z" }),
  row("partial", { baselines: { multiSignal: { tier: "low" } } }),
  row("forced", { evaluationOverride: true }), row("warmup", { timingPhase: "warmup" }),
  row("no-id", { scenarioId: null }), row("bad-time", { createdAt: null }),
  row("unsupported", { page: { pageStatus: "unsupported" } })];
const metrics = dashboardMetrics(records, [{ scenarioId: "failed", id: "failed-first", createdAt: "2026-11-13T00:00:00Z" }]);
assert.equal(metrics.cases, 9);
assert.deepEqual(metrics.models.textOnly, { matches: 4, unavailable: 4, matchRate: 4 / 9 });
assert.deepEqual(metrics.models.metadataOnly, { matches: 5, unavailable: 4, matchRate: 5 / 9 });
assert.deepEqual(metrics.models.multiSignal, { matches: 6, unavailable: 3, matchRate: 6 / 9 });
assert.equal(metrics.skipped.repeats, 2);
assert.deepEqual([metrics.skipped.forced, metrics.skipped.warmup, metrics.skipped.unidentified, metrics.skipped.invalid_time], [1, 1, 1, 1]);
assert.equal(dashboardMetrics([]).models.multiSignal.matchRate, null);
assert.equal(dashboardMetrics([row("rerun", { configId: LEGACY_CONFIG_ID }), row("rerun", {
  createdAt: "2026-11-13T00:00:02Z",
  groundTruth: "elevated",
})]).models.multiSignal.matchRate, 0);
assert.deepEqual(dashboardMetrics([...records].reverse(), [{ scenarioId: "failed", id: "failed-first", createdAt: "2026-11-13T00:00:00Z" }]), metrics);
console.log("all-case reference matching, unavailable cases and retry ordering passed");
