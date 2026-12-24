export type InventoryType = "hotel" | "flight_block";
export type SupplierMode = "API" | "EDI" | "Manual";
export type Season = "peak" | "shoulder" | "off";
export type DemandBucket = "Core" | "Event Surge";

export interface WaterfallStage {
  stage: 1 | 2 | 3 | 4;
  name: string;
  triggerDaysBeforeTravel: number;
  takeRateOfRemaining: number;
  realizationPctOfCost: number;
}

export interface CorridorArtifact {
  id: string;
  name: string;
  inventoryType: InventoryType;
  origin: string | null;
  destination: string;
  unitLabel: string;
  bucket: DemandBucket;
  capacityUnits: number;
  forecast: {
    q10: number;
    q50: number;
    q90: number;
    lookToBook: number;
    trailingSoldOutPct: number;
    eventLabel: string | null;
    eventIntensity: number;
    season: Season;
  };
  economics: {
    wholesaleCostInr: number;
    spotCostInr: number;
    referenceSellPriceInr: number;
    priceElasticity: number;
    expectedCancellationPct: number;
    cancelRateSigma: number;
  };
  supplier: {
    mode: SupplierMode;
    contractLeadTimeDays: number;
    spotLeadTimeDays: number;
    apiLatencyHours: number;
    spotFillRatePct: number;
  };
}

export interface Artifacts {
  schemaVersion: "1.0.0";
  provenance: {
    source: "synthetic";
    rows: number;
    seed: number;
    trainWeeks: [string, string];
    testWeeks: [string, string];
  };
  model: {
    estimator: "GradientBoostingRegressor";
    loss: "quantile";
    quantiles: [number, number, number];
    features: string[];
    holdout: {
      mapePct: number;
      maeUnits: number;
      r2: number;
      intervalCoverage80Pct: number;
    };
    featureImportances: Array<{ feature: string; importance: number }>;
  };
  plan: {
    horizonStart: string;
    horizonEnd: string;
    horizonDays: number;
    currency: "INR";
    defaultBudgetInr: number;
    prebuyShare: number;
    cvarCapPct: number;
    cvarTailAlpha: number;
    mcPaths: number;
    mcSeed: number;
  };
  corridors: CorridorArtifact[];
  waterfall: WaterfallStage[];
  risk: {
    correlationMatrix: number[][];
    commonShockWeight: number;
  };
}

export interface RiskContext {
  paths: number;
  corridorCount: number;
  /** Reference-price gross demand per path and corridor (corridor-major). */
  baseGrossDemand: Float64Array;
  /** Realized cancellation rate per path and corridor (corridor-major). */
  cancellationRates: Float64Array;
  /** Precomputed baseGrossDemand * (1 - cancellationRates) per path, corridor-major. */
  baseNetDemand: Float64Array;
  demandSigmas: Float64Array;
}

export interface PriceEvaluation {
  priceInr: number;
  priceDeltaPct: number;
  scenarioProfit: Float64Array;
  meanProfitInr: number;
  expectedNetDemandUnits: number;
  expectedSoldUnits: number;
  expectedLeftoverUnits: number;
  expectedLiquidationRecoveryInr: number;
  expectedSpotSoldUnits: number;
  expectedSpotSpendInr: number;
  waterfallUnits: number[];
  waterfallRecoveryInr: number[];
}

export interface BuyWindow {
  daysBeforeTravel: number;
  latestOrderDate: string;
  rationale: string;
}

export interface CorridorAllocation {
  corridorId: string;
  corridor: CorridorArtifact;
  prebuyUnits: number;
  prebuySpendInr: number;
  spotReserveInr: number;
  spotCapacityUnits: number;
  expectedSpotSpendInr: number;
  recommendedPriceInr: number;
  priceDeltaPct: number;
  expectedNetDemandUnits: number;
  expectedPrebuySoldUnits: number;
  expectedSpotSoldUnits: number;
  expectedFulfilledUnits: number;
  expectedLeftoverUnits: number;
  expectedLiquidationRecoveryInr: number;
  expectedNetProfitInr: number;
  expectedAvailabilityPct: number;
  expectedReturnPct: number;
  recommendedBuyWindow: BuyWindow;
  waterfall: Array<{
    stage: number;
    name: string;
    units: number;
    recoveryInr: number;
  }>;
}

export interface ScenarioSummary {
  minimumInr: number;
  percentile05Inr: number;
  medianInr: number;
  percentile95Inr: number;
  maximumInr: number;
}

export interface PlanResult {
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
  scenarioPnl: Float64Array;
  scenarioSummary: ScenarioSummary;
  corridors: CorridorAllocation[];
}
