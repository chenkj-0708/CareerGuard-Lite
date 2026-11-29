import { CONFIG_ID } from "./risk-rules.js";

const TIERS = new Set(["low", "uncertain", "elevated"]);

// Use one measured attempt per case so retries do not inflate the denominator.
export function dashboardMetrics(records = [], failures = []) {
  const first = new Map(), skipped = { forced: 0, warmup: 0, unidentified: 0, invalid_time: 0, repeats: 0 };
  const attempts = [];
  for (const [source, success] of [[records, true], [failures, false]]) {
    for (const record of source) {
      if (record.evaluationOverride || record.synthetic) { skipped.forced++; continue; }
      if (record.timingPhase === "warmup") { skipped.warmup++; continue; }
      if (record.timingBatchId) { skipped.repeats++; continue; }
      if (!record.scenarioId) { skipped.unidentified++; continue; }
      const time = Date.parse(record.startedAt || record.createdAt);
      if (!Number.isFinite(time)) { skipped.invalid_time++; continue; }
      attempts.push({ record, success, time });
    }
  }
  // Historical runs stay visible, but a rerun uses the first attempt under
  // the active configuration. Unversioned attempts retain their old ordering.
  const isHistorical = ({ record }) => record.configId != null && record.configId !== CONFIG_ID;
  attempts.sort((a, b) => Number(isHistorical(a)) - Number(isHistorical(b)) ||
    a.time - b.time || String(a.record.attemptId || a.record.id || "").localeCompare(String(b.record.attemptId || b.record.id || "")));
  for (const attempt of attempts) {
    if (first.has(attempt.record.scenarioId)) { skipped.repeats++; continue; }
    first.set(attempt.record.scenarioId, attempt);
  }
  const cases = first.size;
  return {
    cases, skipped,
    models: Object.fromEntries(["textOnly", "metadataOnly", "multiSignal"].map(key => {
      let matches = 0;
      let unavailable = 0;
      for (const { record, success } of first.values()) {
        const prediction = record.baselines?.[key]?.tier;
        if (!success || !TIERS.has(record.groundTruth) || !TIERS.has(prediction)) unavailable++;
        else if (prediction === record.groundTruth) matches++;
      }
      return [key, { matches, unavailable, matchRate: cases ? matches / cases : null }];
    }))
  };
}
