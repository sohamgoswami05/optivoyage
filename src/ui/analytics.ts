import type {
  Artifacts,
  CorridorAllocation,
  PlanResult,
  RiskContext,
} from '../engine/types';
import {
  buildWaterfallProfile,
  candidatePriceFactors,
  evaluatePrice,
  type WaterfallProfile,
} from '../engine/pricingWaterfall';
import { buildRiskContext } from '../engine/riskCvar';

export const BUDGET_MIN_INR = 1_000_000;
export const BUDGET_MAX_INR = 10_000_000;
export const BUDGET_STEP_INR = 100_000;

export const BUDGET_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '₹30L', value: 3_000_000 },
  { label: '₹50L Default', value: 5_000_000 },
  { label: '₹80L', value: 8_000_000 },
];

export interface InspectorEngineContext {
  risk: RiskContext;
  profile: WaterfallProfile;
  priceFactors: number[];
}

const inspectorContextCache = new WeakMap<Artifacts, InspectorEngineContext>();

/**
 * Reuse exported pure engine helpers to inspect candidate price curves and
 * waterfall weights without modifying any math inside src/engine/.
 */
export function getInspectorEngineContext(artifact: Artifacts): InspectorEngineContext {
  const cached = inspectorContextCache.get(artifact);
  if (cached) {
    return cached;
  }
  const context: InspectorEngineContext = {
    risk: buildRiskContext(artifact),
    profile: buildWaterfallProfile(artifact.waterfall),
    priceFactors: candidatePriceFactors(),
  };
  inspectorContextCache.set(artifact, context);
  return context;
}

export interface PriceCurvePoint {
  factor: number;
  priceInr: number;
  deltaPct: number;
  meanProfitInr: number;
  isRecommended: boolean;
  isReference: boolean;
}

export function buildPriceCurve(
  allocation: CorridorAllocation,
  corridorIndex: number,
  context: InspectorEngineContext,
): PriceCurvePoint[] {
  const referencePrice = allocation.corridor.economics.referenceSellPriceInr;
  return context.priceFactors.map((factor) => {
    const priceInr = Math.round(referencePrice * factor);
    const evalResult = evaluatePrice(
      allocation.corridor,
      corridorIndex,
      allocation.prebuyUnits,
      allocation.spotCapacityUnits,
      priceInr,
      context.risk,
      context.profile,
    );
    return {
      factor,
      priceInr,
      deltaPct: Math.round((factor - 1) * 1000) / 10,
      meanProfitInr: evalResult.meanProfitInr,
      isRecommended: priceInr === allocation.recommendedPriceInr,
      isReference: Math.abs(factor - 1) < 1e-6,
    };
  });
}

export interface HistogramBin {
  x0: number;
  x1: number;
  mid: number;
  count: number;
  isTail: boolean;
}

export interface PnlHistogramData {
  bins: HistogramBin[];
  minValue: number;
  maxValue: number;
  maxCount: number;
  capLineValue: number;
  percentile05: number;
  median: number;
}

export function buildPnlHistogram(
  scenarioPnl: Float64Array,
  budgetInr: number,
  cvarCapPct: number,
  percentile05: number,
  median: number,
  binCount = 32,
): PnlHistogramData {
  let rawMin = Infinity;
  let rawMax = -Infinity;
  for (let i = 0; i < scenarioPnl.length; i += 1) {
    const v = scenarioPnl[i];
    if (v < rawMin) rawMin = v;
    if (v > rawMax) rawMax = v;
  }

  const capLineValue = -(cvarCapPct / 100) * budgetInr;
  // Ensure the vertical CVaR cap line is always framed inside the chart domain.
  const minValue = Math.min(rawMin, capLineValue * 1.08);
  const maxValue = Math.max(rawMax, minValue + 1);
  const width = (maxValue - minValue) / binCount;

  const counts = new Int32Array(binCount);
  for (let i = 0; i < scenarioPnl.length; i += 1) {
    const idx = Math.min(
      binCount - 1,
      Math.max(0, Math.floor((scenarioPnl[i] - minValue) / width)),
    );
    counts[idx] += 1;
  }

  let maxCount = 1;
  const bins: HistogramBin[] = [];
  for (let i = 0; i < binCount; i += 1) {
    const x0 = minValue + i * width;
    const x1 = x0 + width;
    const mid = (x0 + x1) / 2;
    const count = counts[i];
    if (count > maxCount) maxCount = count;
    bins.push({
      x0,
      x1,
      mid,
      count,
      isTail: x0 <= percentile05,
    });
  }

  return {
    bins,
    minValue,
    maxValue,
    maxCount,
    capLineValue,
    percentile05,
    median,
  };
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Deterministic UTC short date (e.g. "2027-01-02" -> "Jan 2"). */
export function formatShortDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = MONTH_SHORT[monthIdx];
  return month ? `${month} ${day}` : isoDate;
}

/** Deterministic UTC horizon range (e.g. "Feb 1–7, 2027"). */
export function formatHorizonRange(startIso: string, endIso: string): string {
  const s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso);
  const e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endIso);
  if (!s || !e) return `${startIso} to ${endIso}`;
  const sMonth = MONTH_SHORT[Number(s[2]) - 1] ?? s[2];
  const eMonth = MONTH_SHORT[Number(e[2]) - 1] ?? e[2];
  if (s[1] === e[1] && s[2] === e[2]) {
    return `${sMonth} ${Number(s[3])}–${Number(e[3])}, ${e[1]}`;
  }
  return `${sMonth} ${Number(s[3])}–${eMonth} ${Number(e[3])}, ${e[1]}`;
}

function csvCell(value: string | number): string {
  const str = String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

function numericCell(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  return decimals === 0 ? String(Math.round(value)) : value.toFixed(decimals);
}

/**
 * Download optivoyage_plan_<budget>.csv with properly quoted string fields
 * and clean unformatted numeric columns.
 */
export function exportPlanCsv(plan: PlanResult, artifact: Artifacts): void {
  const headers = [
    'corridor_id',
    'corridor_name',
    'inventory_type',
    'bucket',
    'event_label',
    'event_intensity',
    'budget_inr',
    'prebuy_qty',
    'prebuy_spend_inr',
    'spot_reserve_inr',
    'spot_cap_qty',
    'expected_spot_sold_qty',
    'expected_spot_spend_inr',
    'reference_price_inr',
    'recommended_price_inr',
    'price_delta_pct',
    'expected_net_demand_qty',
    'expected_leftover_qty',
    'expected_liquidation_recovery_inr',
    'expected_net_profit_inr',
    'expected_return_pct',
    'bookable_availability_pct',
    'buy_window_days',
    'latest_order_date',
    'portfolio_cvar_pct',
    'portfolio_cvar_cap_pct',
    'horizon_start',
    'horizon_end',
  ];

  const rows = plan.corridors.map((c) => [
    csvCell(c.corridorId),
    csvCell(c.corridor.name),
    csvCell(c.corridor.inventoryType),
    csvCell(c.corridor.bucket),
    csvCell(c.corridor.forecast.eventLabel ?? ''),
    numericCell(c.corridor.forecast.eventIntensity, 3),
    numericCell(plan.budgetInr),
    numericCell(c.prebuyUnits),
    numericCell(c.prebuySpendInr),
    numericCell(c.spotReserveInr),
    numericCell(c.spotCapacityUnits),
    numericCell(c.expectedSpotSoldUnits, 1),
    numericCell(c.expectedSpotSpendInr),
    numericCell(c.corridor.economics.referenceSellPriceInr),
    numericCell(c.recommendedPriceInr),
    numericCell(c.priceDeltaPct, 2),
    numericCell(c.expectedNetDemandUnits, 1),
    numericCell(c.expectedLeftoverUnits, 1),
    numericCell(c.expectedLiquidationRecoveryInr),
    numericCell(c.expectedNetProfitInr),
    numericCell(c.expectedReturnPct, 2),
    numericCell(c.expectedAvailabilityPct, 2),
    numericCell(c.recommendedBuyWindow.daysBeforeTravel),
    csvCell(c.recommendedBuyWindow.latestOrderDate),
    numericCell(plan.cvarPct, 2),
    numericCell(artifact.plan.cvarCapPct, 1),
    csvCell(artifact.plan.horizonStart),
    csvCell(artifact.plan.horizonEnd),
  ]);

  const csvContent = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `optivoyage_plan_${Math.round(plan.budgetInr)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
