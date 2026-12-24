import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatInr, formatPct } from "../src/engine/format";
import { solve } from "../src/engine/optimizer";
import type { Artifacts } from "../src/engine/types";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACT_PATH = path.join(ROOT, "src", "data", "ml_artifacts.json");
const OUTPUT_PATH = path.join(ROOT, "ml", "data", "budget_sensitivity.json");
const MIN_BUDGET_INR = 2_000_000;
const MAX_BUDGET_INR = 10_000_000;
const BUDGET_STEP_INR = 200_000;
const CHECKPOINTS = new Set([3_000_000, 5_000_000, 8_000_000]);

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function main(): void {
  const artifact = JSON.parse(readFileSync(ARTIFACT_PATH, "utf8")) as Artifacts;
  const runs = [];

  for (
    let budgetInr = MIN_BUDGET_INR;
    budgetInr <= MAX_BUDGET_INR;
    budgetInr += BUDGET_STEP_INR
  ) {
    const result = solve(artifact, budgetInr);
    if (result.cvarPct < 0 || result.cvarPct > artifact.plan.cvarCapPct + 1e-9) {
      throw new Error(
        `CVaR cap breached at ${formatInr(budgetInr)}: ${result.cvarPct.toFixed(4)}%`,
      );
    }
    let totalPrebuyUnits = 0;
    let totalSpotCapacityUnits = 0;
    for (const allocation of result.corridors) {
      totalPrebuyUnits += allocation.prebuyUnits;
      totalSpotCapacityUnits += allocation.spotCapacityUnits;
    }
    runs.push({
      budgetInr: result.budgetInr,
      prebuyBudgetInr: result.prebuyBudgetInr,
      spotReserveBudgetInr: result.spotReserveBudgetInr,
      prebuySpendInr: result.prebuySpendInr,
      unallocatedPrebuyInr: result.unallocatedPrebuyInr,
      expectedSpotSpendInr: roundTo(result.expectedSpotSpendInr, 2),
      deployedCapitalInr: roundTo(result.deployedCapitalInr, 2),
      expectedNetProfitInr: roundTo(result.expectedNetProfitInr, 2),
      expectedReturnPct: roundTo(result.expectedReturnPct, 4),
      expectedAvailabilityPct: roundTo(result.expectedAvailabilityPct, 4),
      cvarPct: roundTo(result.cvarPct, 4),
      varPct: roundTo(result.varPct, 4),
      cvarAmountInr: roundTo(result.cvarAmountInr, 2),
      totalPrebuyUnits,
      totalSpotCapacityUnits,
    });
  }

  const payload = {
    schemaVersion: "1.0.0",
    provenance:
      "scripts/export_sensitivity.ts — exact deterministic TypeScript solve() outputs; consumed by ml/plot_charts.py",
    cvarCapPct: artifact.plan.cvarCapPct,
    sweep: {
      minBudgetInr: MIN_BUDGET_INR,
      maxBudgetInr: MAX_BUDGET_INR,
      stepInr: BUDGET_STEP_INR,
      runs: runs.length,
    },
    runs,
  };

  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(
    `Wrote ${path.relative(ROOT, OUTPUT_PATH)} — ${runs.length} deterministic runs from ${formatInr(MIN_BUDGET_INR)} to ${formatInr(MAX_BUDGET_INR)} in ${formatInr(BUDGET_STEP_INR)} steps.`,
  );

  for (const run of runs) {
    if (CHECKPOINTS.has(run.budgetInr)) {
      console.log(
        `  ${formatInr(run.budgetInr)}: return ${formatPct(run.expectedReturnPct)} | CVaR ${formatPct(run.cvarPct)} | pre-buy ${formatInr(run.prebuySpendInr)} | availability ${formatPct(run.expectedAvailabilityPct)}`,
      );
    }
  }
}

main();
