import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  formatInr,
  formatPct,
  formatSignedPct,
  formatUnits,
} from "../src/engine/format";
import { solve } from "../src/engine/optimizer";
import type { Artifacts, PlanResult } from "../src/engine/types";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACT_PATH = path.join(ROOT, "src", "data", "ml_artifacts.json");
const GOLDEN_PATH = path.join(ROOT, "scripts", "preset_golden.json");
const BUDGETS = [3_000_000, 5_000_000, 8_000_000] as const;
const EXPECTED_CORRIDORS = 8;
const WARMUP_RUNS = 5;
const TIMED_RUNS = 30;
const MIN_SOLVE_BUDGET_MS = 30;

function fail(message: string): never {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

function check(condition: boolean, message: string): void {
  if (!condition) {
    fail(message);
  }
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function serializeFull(result: PlanResult): string {
  return JSON.stringify(result, (_key, value: unknown) => {
    if (value instanceof Float64Array) {
      return Array.from(value);
    }
    return value;
  });
}

function percentile(sorted: number[], quantile: number): number {
  const lastIndex = sorted.length - 1;
  const position = quantile * lastIndex;
  const lower = Math.floor(position);
  const upper = Math.min(lastIndex, lower + 1);
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

interface LatencySummary {
  p50Ms: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
}

function measureLatency(artifact: Artifacts, budgetInr: number): LatencySummary {
  for (let i = 0; i < WARMUP_RUNS; i += 1) {
    solve(artifact, budgetInr);
  }
  const samples: number[] = [];
  for (let i = 0; i < TIMED_RUNS; i += 1) {
    const start = performance.now();
    solve(artifact, budgetInr);
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
  };
}

function assertFinite(value: number, label: string): void {
  check(Number.isFinite(value), `${label} must be finite (got ${value})`);
}

function validateResult(artifact: Artifacts, result: PlanResult): void {
  const budget = result.budgetInr;
  const budgetLabel = formatInr(budget);
  const plan = artifact.plan;
  const tolerance = 1e-6;

  check(Number.isInteger(budget) && budget > 0, `${budgetLabel}: budget must be a positive integer`);
  assertFinite(result.expectedNetProfitInr, `${budgetLabel}: expectedNetProfitInr`);
  assertFinite(result.expectedReturnPct, `${budgetLabel}: expectedReturnPct`);
  assertFinite(result.expectedAvailabilityPct, `${budgetLabel}: expectedAvailabilityPct`);
  assertFinite(result.cvarPct, `${budgetLabel}: cvarPct`);
  assertFinite(result.varPct, `${budgetLabel}: varPct`);
  assertFinite(result.cvarAmountInr, `${budgetLabel}: cvarAmountInr`);
  assertFinite(result.expectedSpotSpendInr, `${budgetLabel}: expectedSpotSpendInr`);

  check(
    result.corridors.length === EXPECTED_CORRIDORS,
    `${budgetLabel}: expected ${EXPECTED_CORRIDORS} corridors, got ${result.corridors.length}`,
  );
  check(
    result.corridors.length === artifact.corridors.length,
    `${budgetLabel}: result corridor count must match artifact`,
  );
  check(
    result.prebuySpendInr <= budget * plan.prebuyShare + tolerance,
    `${budgetLabel}: prebuySpendInr ${result.prebuySpendInr} exceeds budget * prebuyShare ${budget * plan.prebuyShare}`,
  );
  check(
    result.prebuySpendInr <= result.prebuyBudgetInr + tolerance,
    `${budgetLabel}: prebuySpendInr exceeds prebuyBudgetInr`,
  );
  check(
    result.prebuyBudgetInr + result.spotReserveBudgetInr === budget,
    `${budgetLabel}: prebuyBudgetInr + spotReserveBudgetInr must equal budget`,
  );
  const totalAllocated = result.prebuySpendInr + result.spotReserveBudgetInr;
  check(
    totalAllocated <= budget + tolerance,
    `${budgetLabel}: totalAllocated ${totalAllocated} exceeds budget ${budget}`,
  );
  check(
    result.expectedSpotSpendInr <= result.spotReserveBudgetInr + tolerance,
    `${budgetLabel}: expectedSpotSpendInr exceeds spot reserve budget`,
  );
  check(
    result.deployedCapitalInr <= budget + tolerance,
    `${budgetLabel}: deployedCapitalInr exceeds budget`,
  );
  check(
    result.prebuySpendInr >= 0 && result.unallocatedPrebuyInr >= 0,
    `${budgetLabel}: pre-buy spend and unallocated pre-buy must be non-negative`,
  );
  check(
    Math.abs(result.unallocatedPrebuyInr - (result.prebuyBudgetInr - result.prebuySpendInr)) <= tolerance,
    `${budgetLabel}: unallocatedPrebuyInr does not reconcile`,
  );
  check(
    result.cvarPct >= 0 && result.cvarPct <= plan.cvarCapPct + 1e-9,
    `${budgetLabel}: cvarPct ${result.cvarPct} outside [0, ${plan.cvarCapPct}]`,
  );
  check(
    result.expectedAvailabilityPct >= 0 && result.expectedAvailabilityPct <= 100 + 1e-9,
    `${budgetLabel}: expectedAvailabilityPct ${result.expectedAvailabilityPct} outside [0, 100]`,
  );
  check(
    Math.abs(result.deployedCapitalInr - (result.prebuySpendInr + result.expectedSpotSpendInr)) <= tolerance,
    `${budgetLabel}: deployedCapitalInr must equal prebuySpendInr + expectedSpotSpendInr`,
  );
  const deployed = result.prebuySpendInr + result.expectedSpotSpendInr;
  const expectedReturn = deployed > 0 ? (result.expectedNetProfitInr / deployed) * 100 : 0;
  check(
    Math.abs(result.expectedReturnPct - expectedReturn) <= 1e-8,
    `${budgetLabel}: expectedReturnPct does not match expectedNetProfit / (pre-buy + expected spot)`,
  );
  check(
    result.scenarioPnl.length === plan.mcPaths,
    `${budgetLabel}: scenarioPnl must contain ${plan.mcPaths} paths`,
  );
  const summary = result.scenarioSummary;
  assertFinite(summary.minimumInr, `${budgetLabel}: scenarioSummary.minimumInr`);
  assertFinite(summary.percentile05Inr, `${budgetLabel}: scenarioSummary.percentile05Inr`);
  assertFinite(summary.medianInr, `${budgetLabel}: scenarioSummary.medianInr`);
  assertFinite(summary.percentile95Inr, `${budgetLabel}: scenarioSummary.percentile95Inr`);
  assertFinite(summary.maximumInr, `${budgetLabel}: scenarioSummary.maximumInr`);
  check(
    summary.minimumInr <= summary.percentile05Inr &&
      summary.percentile05Inr <= summary.medianInr &&
      summary.medianInr <= summary.percentile95Inr &&
      summary.percentile95Inr <= summary.maximumInr,
    `${budgetLabel}: scenario summary percentiles are not monotonic`,
  );

  let prebuySpendSum = 0;
  let spotReserveSum = 0;
  let spotSpendSum = 0;
  let profitSum = 0;
  let fulfilledSum = 0;
  let demandSum = 0;
  const seenIds = new Set<string>();

  for (const allocation of result.corridors) {
    const id = allocation.corridorId;
    const label = `${budgetLabel} ${id}`;
    check(!seenIds.has(id), `${label}: duplicate corridor id`);
    seenIds.add(id);
    const corridor = allocation.corridor;
    check(corridor.id === id, `${label}: corridor id mismatch`);
    check(
      corridor.bucket === "Core" || corridor.bucket === "Event Surge",
      `${label}: invalid bucket ${String(corridor.bucket)}`,
    );
    check(Number.isInteger(allocation.prebuyUnits), `${label}: prebuyUnits must be whole units`);
    check(
      allocation.prebuyUnits >= 0 && allocation.prebuyUnits <= corridor.capacityUnits,
      `${label}: prebuyUnits ${allocation.prebuyUnits} outside [0, capacity ${corridor.capacityUnits}]`,
    );
    check(
      Number.isInteger(allocation.spotCapacityUnits) && allocation.spotCapacityUnits >= 0,
      `${label}: spotCapacityUnits must be a non-negative whole number`,
    );
    check(
      allocation.prebuyUnits + allocation.spotCapacityUnits <= corridor.capacityUnits,
      `${label}: pre-buy + spot capacity exceeds corridor capacity`,
    );
    check(
      Number.isInteger(allocation.spotReserveInr) && allocation.spotReserveInr >= 0,
      `${label}: spotReserveInr must be a non-negative integer`,
    );
    check(
      allocation.prebuySpendInr === allocation.prebuyUnits * corridor.economics.wholesaleCostInr,
      `${label}: prebuySpendInr does not equal units * wholesale cost`,
    );
    check(
      allocation.recommendedPriceInr > 0 && Number.isFinite(allocation.recommendedPriceInr),
      `${label}: recommendedPriceInr must be positive`,
    );
    assertFinite(allocation.expectedNetProfitInr, `${label}: expectedNetProfitInr`);
    assertFinite(allocation.expectedReturnPct, `${label}: expectedReturnPct`);
    check(
      allocation.expectedAvailabilityPct >= 0 && allocation.expectedAvailabilityPct <= 100 + 1e-9,
      `${label}: expectedAvailabilityPct outside [0, 100]`,
    );
    const allocationDeployed = allocation.prebuySpendInr + allocation.expectedSpotSpendInr;
    const allocationReturn =
      allocationDeployed > 0 ? (allocation.expectedNetProfitInr / allocationDeployed) * 100 : 0;
    check(
      Math.abs(allocation.expectedReturnPct - allocationReturn) <= 1e-8,
      `${label}: expectedReturnPct does not match corridor deployed-capital denominator`,
    );
    check(
      allocation.expectedSpotSpendInr >= 0 &&
        allocation.expectedSpotSpendInr <= allocation.spotReserveInr + tolerance,
      `${label}: expectedSpotSpendInr exceeds corridor spot reserve`,
    );
    check(
      allocation.expectedLeftoverUnits >= 0 && allocation.expectedFulfilledUnits >= 0,
      `${label}: expected leftover/fulfilled units must be non-negative`,
    );
    const waterfall = allocation.waterfall;
    check(waterfall.length === 4, `${label}: waterfall must contain 4 stages`);
    const waterfallUnits = waterfall.reduce((sum, stage) => sum + stage.units, 0);
    const waterfallRecovery = waterfall.reduce((sum, stage) => sum + stage.recoveryInr, 0);
    check(
      Math.abs(waterfallUnits - allocation.expectedLeftoverUnits) <= 1e-6,
      `${label}: waterfall units must sum to expected leftover units`,
    );
    check(
      Math.abs(waterfallRecovery - allocation.expectedLiquidationRecoveryInr) <= 1e-4,
      `${label}: waterfall recovery must sum to expected liquidation recovery`,
    );

    const buyWindow = allocation.recommendedBuyWindow;
    check(
      Number.isInteger(buyWindow.daysBeforeTravel) && buyWindow.daysBeforeTravel >= 0,
      `${label}: recommendedBuyWindow.daysBeforeTravel must be a non-negative integer`,
    );
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(buyWindow.latestOrderDate),
      `${label}: recommendedBuyWindow.latestOrderDate must be YYYY-MM-DD`,
    );
    check(
      buyWindow.rationale.length > 0,
      `${label}: recommendedBuyWindow.rationale must not be empty`,
    );
    if (allocation.prebuyUnits === 0) {
      check(
        buyWindow.rationale.startsWith("Spot only"),
        `${label}: zero pre-buy allocation must use a Spot only buy window`,
      );
    } else {
      check(
        !buyWindow.rationale.startsWith("Spot only"),
        `${label}: positive pre-buy allocation must use a pre-buy window`,
      );
    }

    prebuySpendSum += allocation.prebuySpendInr;
    spotReserveSum += allocation.spotReserveInr;
    spotSpendSum += allocation.expectedSpotSpendInr;
    profitSum += allocation.expectedNetProfitInr;
    fulfilledSum += allocation.expectedFulfilledUnits;
    demandSum += allocation.expectedNetDemandUnits;
  }

  check(
    Math.abs(prebuySpendSum - result.prebuySpendInr) <= tolerance,
    `${budgetLabel}: corridor pre-buy spend does not sum to result prebuySpendInr`,
  );
  check(
    Math.abs(spotReserveSum - result.spotReserveBudgetInr) <= tolerance,
    `${budgetLabel}: corridor spot reserves do not sum to spotReserveBudgetInr`,
  );
  check(
    Math.abs(spotSpendSum - result.expectedSpotSpendInr) <= 1e-4,
    `${budgetLabel}: corridor expected spot spend does not sum to result`,
  );
  check(
    Math.abs(profitSum - result.expectedNetProfitInr) <= 1e-4,
    `${budgetLabel}: corridor expected profit does not sum to result`,
  );
  const portfolioAvailability = demandSum > 0 ? (fulfilledSum / demandSum) * 100 : 100;
  check(
    Math.abs(portfolioAvailability - result.expectedAvailabilityPct) <= 1e-6,
    `${budgetLabel}: portfolio availability does not reconcile`,
  );
}

interface GoldenCorridor {
  corridorId: string;
  bucket: string;
  prebuyUnits: number;
  prebuySpendInr: number;
  spotCapacityUnits: number;
  spotReserveInr: number;
  expectedSpotSpendInr: number;
  expectedSpotSoldUnits: number;
  recommendedPriceInr: number;
  priceDeltaPct: number;
  expectedNetProfitInr: number;
  expectedReturnPct: number;
  expectedAvailabilityPct: number;
  expectedLeftoverUnits: number;
  buyWindowDays: number;
  latestOrderDate: string;
  buyWindowRationale: string;
}

interface GoldenFixture {
  budgetInr: number;
  prebuyBudgetInr: number;
  spotReserveBudgetInr: number;
  prebuySpendInr: number;
  unallocatedPrebuyInr: number;
  expectedSpotSpendInr: number;
  deployedCapitalInr: number;
  expectedNetProfitInr: number;
  expectedReturnPct: number;
  expectedAvailabilityPct: number;
  cvarPct: number;
  varPct: number;
  cvarAmountInr: number;
  totalPrebuyUnits: number;
  totalSpotCapacityUnits: number;
  corridors: GoldenCorridor[];
}

function buildGoldenFixture(result: PlanResult): GoldenFixture {
  let totalPrebuyUnits = 0;
  let totalSpotCapacityUnits = 0;
  const corridors: GoldenCorridor[] = result.corridors.map((allocation) => {
    totalPrebuyUnits += allocation.prebuyUnits;
    totalSpotCapacityUnits += allocation.spotCapacityUnits;
    return {
      corridorId: allocation.corridorId,
      bucket: allocation.corridor.bucket,
      prebuyUnits: allocation.prebuyUnits,
      prebuySpendInr: allocation.prebuySpendInr,
      spotCapacityUnits: allocation.spotCapacityUnits,
      spotReserveInr: allocation.spotReserveInr,
      expectedSpotSpendInr: roundTo(allocation.expectedSpotSpendInr, 2),
      expectedSpotSoldUnits: roundTo(allocation.expectedSpotSoldUnits, 4),
      recommendedPriceInr: allocation.recommendedPriceInr,
      priceDeltaPct: roundTo(allocation.priceDeltaPct, 4),
      expectedNetProfitInr: roundTo(allocation.expectedNetProfitInr, 2),
      expectedReturnPct: roundTo(allocation.expectedReturnPct, 4),
      expectedAvailabilityPct: roundTo(allocation.expectedAvailabilityPct, 4),
      expectedLeftoverUnits: roundTo(allocation.expectedLeftoverUnits, 4),
      buyWindowDays: allocation.recommendedBuyWindow.daysBeforeTravel,
      latestOrderDate: allocation.recommendedBuyWindow.latestOrderDate,
      buyWindowRationale: allocation.recommendedBuyWindow.rationale,
    };
  });

  return {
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
    corridors,
  };
}

function printFixture(
  fixture: GoldenFixture,
  result: PlanResult,
  latency: LatencySummary,
  cvarCapPct: number,
): void {
  console.log("");
  console.log(`Budget: ${formatInr(fixture.budgetInr)}`);
  console.log(
    `  Pre-buy: ${formatInr(fixture.prebuySpendInr)} spent of ${formatInr(fixture.prebuyBudgetInr)} cap | unallocated ${formatInr(fixture.unallocatedPrebuyInr)}`,
  );
  console.log(
    `  Spot reserve: ${formatInr(fixture.spotReserveBudgetInr)} budgeted | ${formatInr(fixture.expectedSpotSpendInr)} expected spend`,
  );
  console.log(
    `  Deployed capital: ${formatInr(fixture.deployedCapitalInr)} = pre-buy spend + expected spot spend`,
  );
  console.log(`  Expected net profit: ${formatInr(fixture.expectedNetProfitInr)}`);
  console.log(
    `  Expected return: ${formatPct(fixture.expectedReturnPct)} = expected net profit / deployed capital`,
  );
  console.log(`  Expected availability: ${formatPct(fixture.expectedAvailabilityPct)}`);
  console.log(
    `  CVaR (95% tail, cap ${formatPct(cvarCapPct)}): ${formatPct(fixture.cvarPct)} of budget | VaR ${formatPct(fixture.varPct)} | tail loss ${formatInr(fixture.cvarAmountInr)}`,
  );
  console.log(
    `  Units: pre-buy ${formatUnits(fixture.totalPrebuyUnits)} | spot capacity ${formatUnits(fixture.totalSpotCapacityUnits)}`,
  );
  console.log(
    `  Solve latency (${TIMED_RUNS} runs after ${WARMUP_RUNS} warm-ups): p50=${latency.p50Ms.toFixed(3)}ms p95=${latency.p95Ms.toFixed(3)}ms min=${latency.minMs.toFixed(3)}ms max=${latency.maxMs.toFixed(3)}ms`,
  );
  console.log("  Corridors:");
  console.log(
    "    ID   Bucket       Qty  Price              Delta    SpotCap  SpotSold  NetProfit          Return   Availability  Leftover  BuyWindow",
  );
  for (const allocation of result.corridors) {
    const fixtureCorridor = fixture.corridors.find(
      (item) => item.corridorId === allocation.corridorId,
    );
    if (!fixtureCorridor) {
      fail(`Missing golden corridor ${allocation.corridorId}`);
    }
    console.log(
      `    ${fixtureCorridor.corridorId.padEnd(4)} ${fixtureCorridor.bucket.padEnd(12)} ${String(fixtureCorridor.prebuyUnits).padStart(3)}  ${formatInr(fixtureCorridor.recommendedPriceInr).padEnd(11)}  ${formatSignedPct(fixtureCorridor.priceDeltaPct).padStart(7)}  ${String(fixtureCorridor.spotCapacityUnits).padStart(7)}  ${formatUnits(fixtureCorridor.expectedSpotSoldUnits).padStart(8)}  ${formatInr(fixtureCorridor.expectedNetProfitInr).padEnd(17)} ${formatPct(fixtureCorridor.expectedReturnPct).padStart(7)}  ${formatPct(fixtureCorridor.expectedAvailabilityPct).padStart(12)}  ${fixtureCorridor.expectedLeftoverUnits.toFixed(1).padStart(8)}  ${fixtureCorridor.buyWindowDays}d (${fixtureCorridor.latestOrderDate})`,
    );
  }
  const spotOnlyCount = result.corridors.filter(
    (allocation) => allocation.prebuyUnits === 0,
  ).length;
  console.log(
    `  Buy windows: ${result.corridors.length - spotOnlyCount} pre-buy lead windows, ${spotOnlyCount} spot-only; rationales recorded in golden.`,
  );
}

function main(): void {
  const artifact = JSON.parse(readFileSync(ARTIFACT_PATH, "utf8")) as Artifacts;
  const cvarCapPct = artifact.plan.cvarCapPct;

  console.log("OptiVoyage AI — deterministic preset verification");
  console.log(
    `Artifact: synthetic rows=${artifact.provenance.rows} corridors=${artifact.corridors.length} paths=${artifact.plan.mcPaths} seed=${artifact.plan.mcSeed} cvarCap=${formatPct(cvarCapPct)}`,
  );

  const results: PlanResult[] = [];
  const fixtures: GoldenFixture[] = [];
  const latencies: LatencySummary[] = [];
  const signatures: string[] = [];

  for (const budget of BUDGETS) {
    const first = solve(artifact, budget);
    const second = solve(artifact, budget);
    validateResult(artifact, first);

    const firstBytes = serializeFull(first);
    const secondBytes = serializeFull(second);
    check(
      firstBytes === secondBytes,
      `${formatInr(budget)}: two solves were not byte-identical (${firstBytes.length} vs ${secondBytes.length} bytes)`,
    );

    const fixture = buildGoldenFixture(first);
    results.push(first);
    fixtures.push(fixture);
    latencies.push(measureLatency(artifact, budget));
    signatures.push(
      JSON.stringify({
        budget: fixture.budgetInr,
        prebuySpendInr: fixture.prebuySpendInr,
        expectedNetProfitInr: fixture.expectedNetProfitInr,
        expectedReturnPct: fixture.expectedReturnPct,
        expectedAvailabilityPct: fixture.expectedAvailabilityPct,
        cvarPct: fixture.cvarPct,
        prebuyUnits: fixture.corridors.map((item) => item.prebuyUnits),
        prices: fixture.corridors.map((item) => item.recommendedPriceInr),
      }),
    );
    console.log(
      `Determinism: ${formatInr(budget)} two solves byte-identical (${firstBytes.length} bytes each).`,
    );
  }

  check(
    new Set(signatures).size === BUDGETS.length,
    "Changing the budget across the three presets must change deterministic outputs",
  );

  const golden = {
    schemaVersion: "1.0.0",
    provenance: "scripts/verify_preset.ts — deterministic TypeScript engine output; do not hand-edit",
    artifact: {
      rows: artifact.provenance.rows,
      seed: artifact.provenance.seed,
      mcPaths: artifact.plan.mcPaths,
      mcSeed: artifact.plan.mcSeed,
      cvarCapPct: artifact.plan.cvarCapPct,
      prebuyShare: artifact.plan.prebuyShare,
    },
    fixtures,
  };
  const goldenText = `${JSON.stringify(golden, null, 2)}\n`;

  if (!existsSync(GOLDEN_PATH)) {
    mkdirSync(path.dirname(GOLDEN_PATH), { recursive: true });
    writeFileSync(GOLDEN_PATH, goldenText, "utf8");
    console.log(`Golden: created ${path.relative(ROOT, GOLDEN_PATH)}`);
  } else {
    const existing = readFileSync(GOLDEN_PATH, "utf8");
    check(
      existing === goldenText,
      `Golden mismatch: ${path.relative(ROOT, GOLDEN_PATH)} differs from the current deterministic engine output`,
    );
    console.log(`Golden: match (${path.relative(ROOT, GOLDEN_PATH)})`);
  }

  for (let i = 0; i < results.length; i += 1) {
    printFixture(fixtures[i], results[i], latencies[i], cvarCapPct);
  }

  const maxP95 = Math.max(...latencies.map((item) => item.p95Ms));
  console.log("");
  console.log(
    `PASS: all invariants, byte-identical determinism, golden match, and budget sensitivity verified. Max p95 solve latency ${maxP95.toFixed(3)}ms (target < ${MIN_SOLVE_BUDGET_MS}ms).`,
  );
  if (maxP95 >= MIN_SOLVE_BUDGET_MS) {
    fail(`p95 solve latency ${maxP95.toFixed(3)}ms exceeds ${MIN_SOLVE_BUDGET_MS}ms target`);
  }
}

main();
