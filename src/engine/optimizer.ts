import type {
  Artifacts,
  CorridorAllocation,
  PlanResult,
  PriceEvaluation,
  RiskContext,
} from "./types";
import { buildRiskContext, computeRiskMetrics } from "./riskCvar";
import {
  buildRecommendedBuyWindow,
  buildWaterfallProfile,
  candidatePriceFactors,
  evaluatePrice,
  optimizePrice,
  type PriceOptimization,
  type WaterfallProfile,
} from "./pricingWaterfall";

const ALLOCATION_ROUNDS = 3;
const RISK_BISECTION_STEPS = 18;
const RISK_ENFORCEMENT_ATTEMPTS = 3;
const MIN_MARGINAL_PROFIT_INR = 1e-6;

interface EngineState {
  risk: RiskContext;
  profile: WaterfallProfile;
  /** Fixed share of the spot reserve routed to each corridor. */
  reserveShares: Float64Array;
}

/**
 * One precomputed scenario matrix per artifact object. The React app imports
 * the artifact once, so every slider edit reuses this state; only allocations,
 * prices, and path P&L are recalculated inside solve().
 */
const stateCache = new WeakMap<Artifacts, EngineState>();

function getEngineState(artifact: Artifacts): EngineState {
  const cached = stateCache.get(artifact);
  if (cached) {
    return cached;
  }

  const risk = buildRiskContext(artifact);
  const profile = buildWaterfallProfile(artifact.waterfall);
  const corridorCount = artifact.corridors.length;
  const weights = new Float64Array(corridorCount);
  let weightTotal = 0;

  // Reserve is distributed by reference-price expected net demand value
  // (expected net units x spot cost), so reserve capacity follows exposure.
  for (let c = 0; c < corridorCount; c += 1) {
    const offset = c * risk.paths;
    let netDemandSum = 0;
    for (let p = 0; p < risk.paths; p += 1) {
      netDemandSum += risk.baseNetDemand[offset + p];
    }
    const expectedNetDemand = netDemandSum / risk.paths;
    const weight = Math.max(0, expectedNetDemand) * artifact.corridors[c].economics.spotCostInr;
    weights[c] = weight;
    weightTotal += weight;
  }

  const reserveShares = new Float64Array(corridorCount);
  if (weightTotal > 0) {
    for (let c = 0; c < corridorCount; c += 1) {
      reserveShares[c] = weights[c] / weightTotal;
    }
  } else {
    const equalShare = corridorCount > 0 ? 1 / corridorCount : 0;
    reserveShares.fill(equalShare);
  }

  const state: EngineState = { risk, profile, reserveShares };
  stateCache.set(artifact, state);
  return state;
}

function distributeReserve(
  spotReserveBudgetInr: number,
  shares: Float64Array,
): Float64Array {
  const count = shares.length;
  const reserves = new Float64Array(count);
  let allocated = 0;
  for (let c = 0; c < count - 1; c += 1) {
    const amount = Math.floor(spotReserveBudgetInr * shares[c]);
    reserves[c] = Math.max(0, amount);
    allocated += reserves[c];
  }
  if (count > 0) {
    reserves[count - 1] = Math.max(0, spotReserveBudgetInr - allocated);
  }
  return reserves;
}

function reserveCapacityUnits(
  artifact: Artifacts,
  corridorIndex: number,
  reserveInr: number,
): number {
  const corridor = artifact.corridors[corridorIndex];
  const fillRate = Math.min(1, Math.max(0, corridor.supplier.spotFillRatePct / 100));
  const spotCost = Math.max(1, corridor.economics.spotCostInr);
  const affordable = Math.floor((reserveInr * fillRate) / spotCost + 1e-9);
  return Math.max(0, Math.min(corridor.capacityUnits, affordable));
}

function spotCapacityFor(
  corridorIndex: number,
  prebuyUnits: number,
  artifact: Artifacts,
  reserveCapUnits: Int32Array,
): number {
  const physicalRoom = artifact.corridors[corridorIndex].capacityUnits - prebuyUnits;
  return Math.max(0, Math.min(physicalRoom, reserveCapUnits[corridorIndex]));
}

/**
 * Expected shortfall E[(ND - x)+] from an ascending-sorted net demand sample.
 * prefix[i] is the sum of the first i samples.
 */
function expectedShortfall(
  sorted: Float64Array,
  prefix: Float64Array,
  sampleCount: number,
  x: number,
): number {
  let low = 0;
  let high = sampleCount;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] <= x) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const tailSum = prefix[sampleCount] - prefix[low];
  const tailCount = sampleCount - low;
  return (tailSum - x * tailCount) / sampleCount;
}

/**
 * Analytic expected profit curve at a fixed price, using the exact same payoff
 * as evaluatePrice():
 *   profit(q) = price * E[min(ND, q)]
 *             + (price - spotCost) * E[min((ND - q)+, spotCapacity(q))]
 *             - q * wholesaleCost
 *             + recoveryPerUnit * E[max(q - ND, 0)]
 * where spotCapacity(q) = min(capacityUnits - q, reserveCapUnits).
 * Marginal profit is the first difference profit(q+1) - profit(q).
 */
function buildMarginalCurves(
  artifact: Artifacts,
  state: EngineState,
  planningPrices: Float64Array,
  reserveCaps: Int32Array,
): Float64Array[] {
  const { risk, profile } = state;
  const paths = risk.paths;
  const curves: Float64Array[] = [];

  for (let c = 0; c < artifact.corridors.length; c += 1) {
    const corridor = artifact.corridors[c];
    const economics = corridor.economics;
    const referencePrice = economics.referenceSellPriceInr;
    const price = planningPrices[c];
    const demandMultiplier = Math.pow(price / referencePrice, economics.priceElasticity);
    const offset = c * paths;
    const sorted = new Float64Array(paths);
    for (let p = 0; p < paths; p += 1) {
      sorted[p] = risk.baseNetDemand[offset + p] * demandMultiplier;
    }
    sorted.sort();

    const prefix = new Float64Array(paths + 1);
    for (let p = 0; p < paths; p += 1) {
      prefix[p + 1] = prefix[p] + sorted[p];
    }
    const meanNetDemand = prefix[paths] / paths;
    const recoveryPerUnit = profile.recoveryPerUnitInr(economics.wholesaleCostInr);
    const capacity = corridor.capacityUnits;
    const profits = new Float64Array(capacity + 1);

    for (let q = 0; q <= capacity; q += 1) {
      const shortfallAtQ = expectedShortfall(sorted, prefix, paths, q);
      const spotCap = Math.max(0, Math.min(capacity - q, reserveCaps[c]));
      const spotSpillover = expectedShortfall(sorted, prefix, paths, q + spotCap);
      const expectedSpotSold = Math.max(0, shortfallAtQ - spotSpillover);
      const expectedPrebuySold = meanNetDemand - shortfallAtQ;
      const expectedLeftover = q - expectedPrebuySold;
      profits[q] =
        price * expectedPrebuySold +
        (price - economics.spotCostInr) * expectedSpotSold -
        q * economics.wholesaleCostInr +
        recoveryPerUnit * expectedLeftover;
    }

    const marginal = new Float64Array(capacity);
    for (let q = 0; q < capacity; q += 1) {
      marginal[q] = profits[q + 1] - profits[q];
    }
    curves.push(marginal);
  }
  return curves;
}

/**
 * Deterministic integer-unit allocation: repeatedly buy the next unit with the
 * highest marginal expected profit per rupee of pre-buy cost, subject to the
 * pre-buy budget cap, per-corridor capacity, and positive marginal profit.
 */
function allocatePrebuy(
  artifact: Artifacts,
  state: EngineState,
  planningPrices: Float64Array,
  reserveCaps: Int32Array,
  prebuyBudgetInr: number,
): Int32Array {
  const corridorCount = artifact.corridors.length;
  const curves = buildMarginalCurves(artifact, state, planningPrices, reserveCaps);
  const quantities = new Int32Array(corridorCount);
  let remaining = prebuyBudgetInr;

  while (true) {
    let bestCorridor = -1;
    let bestRatio = -Infinity;
    let bestDelta = 0;

    for (let c = 0; c < corridorCount; c += 1) {
      const q = quantities[c];
      const cost = artifact.corridors[c].economics.wholesaleCostInr;
      if (q >= curves[c].length || cost <= 0 || cost > remaining) {
        continue;
      }
      const delta = curves[c][q];
      if (delta <= MIN_MARGINAL_PROFIT_INR) {
        continue;
      }
      const ratio = delta / cost;
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestCorridor = c;
        bestDelta = delta;
      }
    }

    if (bestCorridor < 0 || bestDelta <= MIN_MARGINAL_PROFIT_INR) {
      break;
    }
    const cost = artifact.corridors[bestCorridor].economics.wholesaleCostInr;
    quantities[bestCorridor] += 1;
    remaining -= cost;
  }

  return quantities;
}

function scenarioPnlForQuantities(
  artifact: Artifacts,
  state: EngineState,
  prices: Float64Array,
  reserveCaps: Int32Array,
  quantities: Int32Array,
  existingEvaluations?: Array<PriceEvaluation | undefined>,
): Float64Array {
  const { risk, profile } = state;
  const pnl = new Float64Array(risk.paths);
  for (let c = 0; c < artifact.corridors.length; c += 1) {
    const spotCap = spotCapacityFor(c, quantities[c], artifact, reserveCaps);
    const evaluation =
      existingEvaluations?.[c] ??
      evaluatePrice(
        artifact.corridors[c],
        c,
        quantities[c],
        spotCap,
        prices[c],
        risk,
        profile,
      );
    for (let p = 0; p < risk.paths; p += 1) {
      pnl[p] += evaluation.scenarioProfit[p];
    }
  }
  return pnl;
}

function sameQuantities(a: Int32Array, b: Int32Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function samePrices(a: Float64Array, b: Float64Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Deterministic warm start for the price/allocation fixed-point loop.
 *
 * The unconstrained constant-elasticity profit maximum is
 *   price* = wholesaleCost * e / (1 + e)   (for e < -1),
 * which is then snapped to the nearest allowed price-grid factor. Starting
 * near the margin-optimal quote lets the first allocation round converge in
 * one pass for most corridors; the solver still verifies the fixed point and
 * continues for up to ALLOCATION_ROUNDS if prices move.
 */
function initialPlanningPrices(artifact: Artifacts): Float64Array {
  const factors = candidatePriceFactors();
  const prices = new Float64Array(artifact.corridors.length);
  for (let c = 0; c < artifact.corridors.length; c += 1) {
    const corridor = artifact.corridors[c];
    const economics = corridor.economics;
    const referencePrice = economics.referenceSellPriceInr;
    const elasticity = economics.priceElasticity;
    const targetFactor =
      elasticity < -1
        ? (economics.wholesaleCostInr / referencePrice) * (elasticity / (1 + elasticity))
        : Infinity;

    let bestFactor = factors[0];
    let bestDistance = Math.abs(bestFactor - targetFactor);
    for (let i = 1; i < factors.length; i += 1) {
      const factor = factors[i];
      const distance = Math.abs(factor - targetFactor);
      if (
        distance < bestDistance - 1e-12 ||
        (Math.abs(distance - bestDistance) <= 1e-12 &&
          Math.abs(factor - 1) < Math.abs(bestFactor - 1))
      ) {
        bestFactor = factor;
        bestDistance = distance;
      }
    }
    prices[c] = Math.round(referencePrice * bestFactor);
  }
  return prices;
}

function optimizeQuantitiesAtPrices(
  artifact: Artifacts,
  state: EngineState,
  quantities: Int32Array,
  reserveCaps: Int32Array,
): { optimizations: PriceOptimization[]; prices: Float64Array } {
  const count = artifact.corridors.length;
  const optimizations: PriceOptimization[] = [];
  const prices = new Float64Array(count);
  for (let c = 0; c < count; c += 1) {
    const spotCap = spotCapacityFor(c, quantities[c], artifact, reserveCaps);
    const optimization = optimizePrice(
      artifact.corridors[c],
      c,
      quantities[c],
      spotCap,
      state.risk,
      state.profile,
    );
    optimizations.push(optimization);
    prices[c] = optimization.priceInr;
  }
  return { optimizations, prices };
}

function buildAllocations(
  artifact: Artifacts,
  state: EngineState,
  quantities: Int32Array,
  optimizations: PriceOptimization[],
  reserveCaps: Int32Array,
  spotReserves: Float64Array,
): { allocations: CorridorAllocation[]; pnl: Float64Array } {
  const { risk, profile } = state;
  const pathCount = risk.paths;
  const pnl = new Float64Array(pathCount);
  const allocations: CorridorAllocation[] = [];

  for (let c = 0; c < artifact.corridors.length; c += 1) {
    const corridor = artifact.corridors[c];
    const prebuyUnits = quantities[c];
    const evaluation = optimizations[c].evaluation;
    const spotCapacityUnits = spotCapacityFor(c, prebuyUnits, artifact, reserveCaps);
    const prebuySpendInr = prebuyUnits * corridor.economics.wholesaleCostInr;
    const expectedSpotSpendInr = evaluation.expectedSpotSpendInr;
    const expectedPrebuySoldUnits = Math.max(
      0,
      evaluation.expectedSoldUnits - evaluation.expectedSpotSoldUnits,
    );
    const deployed = prebuySpendInr + expectedSpotSpendInr;
    const expectedAvailabilityPct =
      evaluation.expectedNetDemandUnits > 0
        ? Math.min(
            100,
            Math.max(
              0,
              (evaluation.expectedSoldUnits / evaluation.expectedNetDemandUnits) * 100,
            ),
          )
        : 100;

    for (let p = 0; p < pathCount; p += 1) {
      pnl[p] += evaluation.scenarioProfit[p];
    }

    allocations.push({
      corridorId: corridor.id,
      corridor,
      prebuyUnits,
      prebuySpendInr,
      spotReserveInr: spotReserves[c],
      spotCapacityUnits,
      expectedSpotSpendInr,
      recommendedPriceInr: optimizations[c].priceInr,
      priceDeltaPct: evaluation.priceDeltaPct,
      expectedNetDemandUnits: evaluation.expectedNetDemandUnits,
      expectedPrebuySoldUnits,
      expectedSpotSoldUnits: evaluation.expectedSpotSoldUnits,
      expectedFulfilledUnits: evaluation.expectedSoldUnits,
      expectedLeftoverUnits: evaluation.expectedLeftoverUnits,
      expectedLiquidationRecoveryInr: evaluation.expectedLiquidationRecoveryInr,
      expectedNetProfitInr: evaluation.meanProfitInr,
      expectedAvailabilityPct,
      expectedReturnPct:
        deployed > 0 ? (evaluation.meanProfitInr / deployed) * 100 : 0,
      recommendedBuyWindow: buildRecommendedBuyWindow(
        corridor,
        prebuyUnits,
        artifact.plan.horizonStart,
      ),
      waterfall: profile.stages.map((stage, index) => ({
        stage: stage.stage,
        name: stage.name,
        units: evaluation.waterfallUnits[index],
        recoveryInr: evaluation.waterfallRecoveryInr[index],
      })),
    });
  }

  return { allocations, pnl };
}

/**
 * Deterministic budget solver — the single source of truth for the UI,
 * verification script, and chart export.
 *
 * Return on deployed capital:
 *   expectedReturnPct = expectedNetProfitInr
 *                     / (prebuySpendInr + expectedSpotSpendInr) * 100
 * The denominator is total capital actually deployed: pre-bought inventory
 * plus realized spot purchases. Unspent pre-buy budget and unused spot
 * reserve are excluded because they are never at risk.
 *
 * CVaR is enforced against the maximum input budget: 0 <= cvarPct <= cvarCapPct.
 */
export function solve(artifact: Artifacts, budgetInr: number): PlanResult {
  if (!Number.isFinite(budgetInr) || budgetInr < 0) {
    throw new RangeError("budgetInr must be a finite non-negative number");
  }

  const state = getEngineState(artifact);
  const plan = artifact.plan;
  const corridorCount = artifact.corridors.length;
  const budget = budgetInr;

  const prebuyBudgetInr = Math.floor(budget * plan.prebuyShare);
  const spotReserveBudgetInr = Math.max(0, budget - prebuyBudgetInr);
  const spotReserves = distributeReserve(spotReserveBudgetInr, state.reserveShares);

  const reserveCaps = new Int32Array(corridorCount);
  for (let c = 0; c < corridorCount; c += 1) {
    reserveCaps[c] = reserveCapacityUnits(artifact, c, spotReserves[c]);
  }

  // Alternate price quotes and integer allocation for a bounded number of
  // rounds; stop early once prices are a fixed point of the allocation.
  let planningPrices: Float64Array<ArrayBufferLike> = initialPlanningPrices(artifact);
  let quantities: Int32Array<ArrayBufferLike> = new Int32Array(corridorCount);
  let optimizations: PriceOptimization[] = [];

  for (let round = 0; round < ALLOCATION_ROUNDS; round += 1) {
    const pricesUsed = planningPrices;
    const nextQuantities = allocatePrebuy(
      artifact,
      state,
      pricesUsed,
      reserveCaps,
      prebuyBudgetInr,
    );
    const optimized = optimizeQuantitiesAtPrices(artifact, state, nextQuantities, reserveCaps);
    quantities = nextQuantities;
    optimizations = optimized.optimizations;
    planningPrices = optimized.prices;

    // Fixed point: quantities were selected at pricesUsed and re-optimizing
    // prices at those quantities reproduces exactly pricesUsed.
    if (samePrices(optimized.prices, pricesUsed)) {
      break;
    }
  }

  // Hard CVaR guardrail: if the draft plan breaches the cap, bisect a uniform
  // pre-buy scale factor (at fixed prices), then re-optimize prices. A
  // spot-only fallback is always available because it carries no fixed
  // pre-buy cost and therefore zero downside loss.
  let pnl = scenarioPnlForQuantities(
    artifact,
    state,
    planningPrices,
    reserveCaps,
    quantities,
    optimizations.map((item) => item.evaluation),
  );
  let riskMetrics = computeRiskMetrics(pnl, budget, plan.cvarTailAlpha);

  for (
    let attempt = 0;
    attempt < RISK_ENFORCEMENT_ATTEMPTS &&
    riskMetrics.cvarPct > plan.cvarCapPct + 1e-9;
    attempt += 1
  ) {
    const baseQuantities = Int32Array.from(quantities);
    const fixedPrices = Float64Array.from(optimizations.map((item) => item.priceInr));
    let low = 0;
    let high = 1;

    for (let step = 0; step < RISK_BISECTION_STEPS; step += 1) {
      const mid = (low + high) / 2;
      const candidate = new Int32Array(corridorCount);
      for (let c = 0; c < corridorCount; c += 1) {
        candidate[c] = Math.floor(baseQuantities[c] * mid);
      }
      const candidatePnl = scenarioPnlForQuantities(
        artifact,
        state,
        fixedPrices,
        reserveCaps,
        candidate,
      );
      const candidateMetrics = computeRiskMetrics(candidatePnl, budget, plan.cvarTailAlpha);
      if (candidateMetrics.cvarPct <= plan.cvarCapPct + 1e-9) {
        low = mid;
      } else {
        high = mid;
      }
    }

    const scaled = new Int32Array(corridorCount);
    for (let c = 0; c < corridorCount; c += 1) {
      scaled[c] = Math.floor(baseQuantities[c] * low);
    }
    quantities = sameQuantities(scaled, baseQuantities)
      ? new Int32Array(corridorCount)
      : scaled;
    const reoptimized = optimizeQuantitiesAtPrices(artifact, state, quantities, reserveCaps);
    optimizations = reoptimized.optimizations;
    planningPrices = reoptimized.prices;
    pnl = scenarioPnlForQuantities(
      artifact,
      state,
      planningPrices,
      reserveCaps,
      quantities,
      optimizations.map((item) => item.evaluation),
    );
    riskMetrics = computeRiskMetrics(pnl, budget, plan.cvarTailAlpha);
  }

  if (riskMetrics.cvarPct > plan.cvarCapPct + 1e-9) {
    // Guaranteed safe fallback: spot-only allocation, no pre-buy fixed cost.
    quantities = new Int32Array(corridorCount);
    const fallback = optimizeQuantitiesAtPrices(artifact, state, quantities, reserveCaps);
    optimizations = fallback.optimizations;
    planningPrices = fallback.prices;
    pnl = scenarioPnlForQuantities(
      artifact,
      state,
      planningPrices,
      reserveCaps,
      quantities,
      optimizations.map((item) => item.evaluation),
    );
    riskMetrics = computeRiskMetrics(pnl, budget, plan.cvarTailAlpha);
  }

  const { allocations, pnl: allocationPnl } = buildAllocations(
    artifact,
    state,
    quantities,
    optimizations,
    reserveCaps,
    spotReserves,
  );
  pnl = allocationPnl;
  riskMetrics = computeRiskMetrics(pnl, budget, plan.cvarTailAlpha);

  let prebuySpendInr = 0;
  let expectedSpotSpendInr = 0;
  let expectedNetProfitInr = 0;
  let expectedFulfilledUnits = 0;
  let expectedNetDemandUnits = 0;
  for (const allocation of allocations) {
    prebuySpendInr += allocation.prebuySpendInr;
    expectedSpotSpendInr += allocation.expectedSpotSpendInr;
    expectedNetProfitInr += allocation.expectedNetProfitInr;
    expectedFulfilledUnits += allocation.expectedFulfilledUnits;
    expectedNetDemandUnits += allocation.expectedNetDemandUnits;
  }
  const deployedCapitalInr = prebuySpendInr + expectedSpotSpendInr;
  const expectedReturnPct =
    deployedCapitalInr > 0 ? (expectedNetProfitInr / deployedCapitalInr) * 100 : 0;
  const expectedAvailabilityPct =
    expectedNetDemandUnits > 0
      ? Math.min(100, Math.max(0, (expectedFulfilledUnits / expectedNetDemandUnits) * 100))
      : 100;

  return {
    budgetInr: budget,
    prebuyBudgetInr,
    spotReserveBudgetInr,
    prebuySpendInr,
    unallocatedPrebuyInr: Math.max(0, prebuyBudgetInr - prebuySpendInr),
    expectedSpotSpendInr,
    deployedCapitalInr,
    expectedNetProfitInr,
    expectedReturnPct,
    expectedAvailabilityPct,
    cvarPct: riskMetrics.cvarPct,
    varPct: riskMetrics.varPct,
    cvarAmountInr: riskMetrics.cvarAmountInr,
    scenarioPnl: pnl,
    scenarioSummary: riskMetrics.scenarioSummary,
    corridors: allocations,
  };
}
