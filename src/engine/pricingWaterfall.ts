import type {
  BuyWindow,
  CorridorArtifact,
  PriceEvaluation,
  RiskContext,
  WaterfallStage,
} from "./types";

/**
 * Price search guardrail: test 3% steps from -12% to +15% around the corridor
 * reference selling price (10 candidates, including the reference price).
 * Demand follows constant elasticity:
 *   quantityMultiplier = (price / referenceSellPriceInr) ^ priceElasticity
 * with a negative elasticity, so higher prices reduce gross demand.
 */
const MIN_PRICE_FACTOR = 0.88;
const MAX_PRICE_FACTOR = 1.15;
const PRICE_FACTOR_STEP = 0.03;

export interface WaterfallProfile {
  stages: WaterfallStage[];
  /** Fraction of total leftover inventory disposed of at each stage. */
  stageWeights: number[];
  /** INR recovered per unsold pre-bought unit, including all liquidation stages. */
  recoveryPerUnitInr: (wholesaleCostInr: number) => number;
  /** Recovery as a fraction of wholesale cost (pre-multiplier). */
  recoveryFractionOfCost: number;
}

/**
 * The waterfall is linear in leftover units: each stage takes a fixed share
 * of the remaining balance. Therefore stage volumes and recovery are exact
 * multiples of expected leftover units, not approximations.
 */
export function buildWaterfallProfile(stages: WaterfallStage[]): WaterfallProfile {
  const ordered = [...stages].sort((a, b) => a.stage - b.stage);
  const stageWeights: number[] = [];
  let remaining = 1;
  let recoveryFraction = 0;

  for (const stage of ordered) {
    const takeRate = Math.min(1, Math.max(0, stage.takeRateOfRemaining));
    const weight = remaining * takeRate;
    stageWeights.push(weight);
    recoveryFraction += weight * stage.realizationPctOfCost;
    remaining -= weight;
  }

  return {
    stages: ordered,
    stageWeights,
    recoveryPerUnitInr: (wholesaleCostInr: number) => wholesaleCostInr * recoveryFraction,
    recoveryFractionOfCost: recoveryFraction,
  };
}

export function candidatePriceFactors(): number[] {
  const factors: number[] = [];
  const steps = Math.round((MAX_PRICE_FACTOR - MIN_PRICE_FACTOR) / PRICE_FACTOR_STEP);
  for (let i = 0; i <= steps; i += 1) {
    const factor = MIN_PRICE_FACTOR + i * PRICE_FACTOR_STEP;
    factors.push(Math.round(factor * 100) / 100);
  }
  return factors;
}

export function evaluatePrice(
  corridor: CorridorArtifact,
  corridorIndex: number,
  prebuyUnits: number,
  spotCapacityUnits: number,
  priceInr: number,
  context: RiskContext,
  profile: WaterfallProfile,
): PriceEvaluation {
  const paths = context.paths;
  const offset = corridorIndex * paths;
  const economics = corridor.economics;
  const wholesaleCost = economics.wholesaleCostInr;
  const spotCost = economics.spotCostInr;
  const referencePrice = economics.referenceSellPriceInr;
  const priceFactor = priceInr / referencePrice;
  const demandMultiplier = Math.pow(priceFactor, economics.priceElasticity);
  const effectiveSpotCapacity = Math.max(
    0,
    Math.min(spotCapacityUnits, corridor.capacityUnits - prebuyUnits),
  );
  const prebuySpend = prebuyUnits * wholesaleCost;
  const recoveryPerUnit = profile.recoveryPerUnitInr(wholesaleCost);

  const scenarioProfit = new Float64Array(paths);
  const baseNetDemand = context.baseNetDemand;
  let netDemandSum = 0;
  let prebuySoldSum = 0;
  let spotSoldSum = 0;
  let leftoverSum = 0;
  let profitSum = 0;

  for (let p = 0; p < paths; p += 1) {
    const netDemand = baseNetDemand[offset + p] * demandMultiplier;
    const prebuySold = netDemand < prebuyUnits ? netDemand : prebuyUnits;
    const excessDemand = netDemand - prebuySold;
    const spotSold =
      excessDemand < effectiveSpotCapacity ? excessDemand : effectiveSpotCapacity;
    const leftover = prebuyUnits - prebuySold;
    const fulfilled = prebuySold + spotSold;
    const profit =
      priceInr * fulfilled -
      prebuySpend -
      spotSold * spotCost +
      leftover * recoveryPerUnit;

    scenarioProfit[p] = profit;
    netDemandSum += netDemand;
    prebuySoldSum += prebuySold;
    spotSoldSum += spotSold;
    leftoverSum += leftover;
    profitSum += profit;
  }

  const expectedLeftoverUnits = leftoverSum / paths;
  const waterfallUnits = profile.stageWeights.map((weight) => expectedLeftoverUnits * weight);
  const waterfallRecoveryInr = profile.stages.map(
    (stage, index) => waterfallUnits[index] * stage.realizationPctOfCost * wholesaleCost,
  );

  return {
    priceInr,
    priceDeltaPct: (priceInr / referencePrice - 1) * 100,
    scenarioProfit,
    meanProfitInr: profitSum / paths,
    expectedNetDemandUnits: netDemandSum / paths,
    expectedSoldUnits: (prebuySoldSum + spotSoldSum) / paths,
    expectedLeftoverUnits,
    expectedLiquidationRecoveryInr: expectedLeftoverUnits * recoveryPerUnit,
    expectedSpotSoldUnits: spotSoldSum / paths,
    expectedSpotSpendInr: (spotSoldSum / paths) * spotCost,
    waterfallUnits,
    waterfallRecoveryInr,
  };
}

export interface PriceOptimization {
  priceInr: number;
  evaluation: PriceEvaluation;
}

/**
 * Fast expected-profit-only evaluation used while searching the price grid.
 * It skips scenario-array writes and distribution metrics, which are only
 * needed once for the winning price.
 */
function expectedProfitAtPrice(
  corridor: CorridorArtifact,
  corridorIndex: number,
  prebuyUnits: number,
  spotCapacityUnits: number,
  priceInr: number,
  context: RiskContext,
  profile: WaterfallProfile,
): number {
  const paths = context.paths;
  const offset = corridorIndex * paths;
  const economics = corridor.economics;
  const wholesaleCost = economics.wholesaleCostInr;
  const spotCost = economics.spotCostInr;
  const demandMultiplier = Math.pow(
    priceInr / economics.referenceSellPriceInr,
    economics.priceElasticity,
  );
  const effectiveSpotCapacity = Math.max(
    0,
    Math.min(spotCapacityUnits, corridor.capacityUnits - prebuyUnits),
  );
  const prebuySpend = prebuyUnits * wholesaleCost;
  const recoveryPerUnit = profile.recoveryPerUnitInr(wholesaleCost);
  const baseNetDemand = context.baseNetDemand;
  let profitSum = 0;

  for (let p = 0; p < paths; p += 1) {
    const netDemand = baseNetDemand[offset + p] * demandMultiplier;
    const prebuySold = netDemand < prebuyUnits ? netDemand : prebuyUnits;
    const excessDemand = netDemand - prebuySold;
    const spotSold =
      excessDemand < effectiveSpotCapacity ? excessDemand : effectiveSpotCapacity;
    const leftover = prebuyUnits - prebuySold;
    const fulfilled = prebuySold + spotSold;
    profitSum +=
      priceInr * fulfilled -
      prebuySpend -
      spotSold * spotCost +
      leftover * recoveryPerUnit;
  }
  return profitSum / paths;
}

/**
 * Deterministic grid search maximizing expected net profit for the given
 * pre-buy quantity and spot capacity. Ties prefer the price closest to the
 * reference price, then the lower price.
 */
export function optimizePrice(
  corridor: CorridorArtifact,
  corridorIndex: number,
  prebuyUnits: number,
  spotCapacityUnits: number,
  context: RiskContext,
  profile: WaterfallProfile,
): PriceOptimization {
  const referencePrice = corridor.economics.referenceSellPriceInr;
  let bestPrice: number | null = null;
  let bestProfit = -Infinity;

  for (const factor of candidatePriceFactors()) {
    const priceInr = Math.round(referencePrice * factor);
    const meanProfit = expectedProfitAtPrice(
      corridor,
      corridorIndex,
      prebuyUnits,
      spotCapacityUnits,
      priceInr,
      context,
      profile,
    );

    if (bestPrice === null) {
      bestPrice = priceInr;
      bestProfit = meanProfit;
      continue;
    }

    const profitGap = meanProfit - bestProfit;
    const isBetter =
      profitGap > 1e-7 ||
      (Math.abs(profitGap) <= 1e-7 &&
        (Math.abs(priceInr - referencePrice) < Math.abs(bestPrice - referencePrice) ||
          (Math.abs(priceInr - referencePrice) === Math.abs(bestPrice - referencePrice) &&
            priceInr < bestPrice)));

    if (isBetter) {
      bestPrice = priceInr;
      bestProfit = meanProfit;
    }
  }

  if (bestPrice === null) {
    throw new Error("Price optimization produced no candidates");
  }
  const evaluation = evaluatePrice(
    corridor,
    corridorIndex,
    prebuyUnits,
    spotCapacityUnits,
    bestPrice,
    context,
    profile,
  );
  return { priceInr: bestPrice, evaluation };
}

function subtractDaysIso(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/**
 * Recommended pre-buy timing formula (deterministic, integer days):
 *
 *   if prebuyUnits === 0:
 *     daysBeforeTravel = spotLeadTimeDays
 *     window = "Spot only"
 *   else:
 *     eventBufferDays     = round(eventIntensity * 10)            // 0..10 days
 *     allocationBufferDays = round((prebuyUnits / capacityUnits) * 7) // 0..7 days
 *     daysBeforeTravel    = contractLeadTimeDays
 *                         + eventBufferDays
 *                         + allocationBufferDays
 *     latestOrderDate     = plan.horizonStart - daysBeforeTravel
 *
 * A larger pre-buy commitment or a stronger event signal pulls the order
 * earlier, while the contract lead time is the irreducible base lead time.
 * A zero pre-buy allocation is a spot-only corridor ordered within its spot
 * lead time. All dates are calendar ISO dates in UTC (no local timezone use).
 */
export function buildRecommendedBuyWindow(
  corridor: CorridorArtifact,
  prebuyUnits: number,
  horizonStart: string,
): BuyWindow {
  const supplier = corridor.supplier;
  const capacity = Math.max(1, corridor.capacityUnits);
  const allocationFraction = Math.min(1, Math.max(0, prebuyUnits / capacity));

  if (prebuyUnits === 0) {
    const daysBeforeTravel = supplier.spotLeadTimeDays;
    return {
      daysBeforeTravel,
      latestOrderDate: subtractDaysIso(horizonStart, daysBeforeTravel),
      rationale: `Spot only — source within ${supplier.spotLeadTimeDays}d spot lead time via ${supplier.mode} feed; no pre-buy commitment.`,
    };
  }

  const eventBufferDays = Math.round(corridor.forecast.eventIntensity * 10);
  const allocationBufferDays = Math.round(allocationFraction * 7);
  const daysBeforeTravel =
    supplier.contractLeadTimeDays + eventBufferDays + allocationBufferDays;

  return {
    daysBeforeTravel,
    latestOrderDate: subtractDaysIso(horizonStart, daysBeforeTravel),
    rationale: `Contract lead ${supplier.contractLeadTimeDays}d + event buffer ${eventBufferDays}d + allocation buffer ${allocationBufferDays}d (${Math.round(allocationFraction * 100)}% of capacity pre-bought).`,
  };
}
