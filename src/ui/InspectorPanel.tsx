import { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { formatInr } from '../engine/format';
import type { Artifacts, CorridorAllocation, PlanResult } from '../engine/types';
import {
  buildPnlHistogram,
  buildPriceCurve,
  getInspectorEngineContext,
} from './analytics';
import {
  DemandBandChart,
  LiquidationWaterfallChart,
  PnlHistogramChart,
  PriceElasticityChart,
} from './InspectorCharts';

interface InspectorPanelProps {
  artifact: Artifacts;
  plan: PlanResult;
  allocation: CorridorAllocation;
  corridorIndex: number;
  isFilteredOut?: boolean;
}

export function InspectorPanel({
  artifact,
  plan,
  allocation,
  corridorIndex,
  isFilteredOut = false,
}: InspectorPanelProps) {
  const inspectorCtx = useMemo(() => getInspectorEngineContext(artifact), [artifact]);

  const priceCurve = useMemo(
    () => buildPriceCurve(allocation, corridorIndex, inspectorCtx),
    [allocation, corridorIndex, inspectorCtx],
  );

  const pnlHistogram = useMemo(
    () =>
      buildPnlHistogram(
        plan.scenarioPnl,
        plan.budgetInr,
        artifact.plan.cvarCapPct,
        plan.scenarioSummary.percentile05Inr,
        plan.scenarioSummary.medianInr,
        32,
      ),
    [
      plan.scenarioPnl,
      plan.budgetInr,
      artifact.plan.cvarCapPct,
      plan.scenarioSummary.percentile05Inr,
      plan.scenarioSummary.medianInr,
    ],
  );

  const isSurge = allocation.corridor.bucket === 'Event Surge';
  const effectiveRecoveryPct = inspectorCtx.profile.recoveryFractionOfCost * 100;
  const { economics, supplier } = allocation.corridor;

  const signalStripText = `Supplier ${supplier.mode} · Wholesale ${formatInr(
    economics.wholesaleCostInr,
  )} vs Spot ${formatInr(
    economics.spotCostInr,
  )} · Elasticity ${economics.priceElasticity.toFixed(
    2,
  )} · Cancel σ ${economics.cancelRateSigma.toFixed(
    2,
  )} · Lead ${supplier.contractLeadTimeDays}d`;

  return (
    <aside
      aria-label="Corridor inspector"
      className="flex min-w-0 flex-col rounded-md border border-[#E2E8F0] bg-white p-2.5"
    >
      {/* Inspector Header */}
      <div className="border-b border-[#E2E8F0] pb-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <h2 className="truncate text-[13.5px] font-semibold text-[#0F172A]">
              {allocation.corridor.name}
            </h2>
            <span className="tabular-nums shrink-0 text-[10.5px] font-normal text-[#64748B]">
              {allocation.corridorId}
              {isFilteredOut && (
                <span className="ml-1 text-[#94A3B8]">(filtered)</span>
              )}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isSurge ? (
              <span className="inline-block rounded-[3px] border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-medium text-[#92400E]">
                Event Surge
              </span>
            ) : (
              <span className="text-[10.5px] text-[#64748B]">Core</span>
            )}
            {isSurge && allocation.corridor.forecast.eventLabel && (
              <span className="tabular-nums text-[10.5px] text-[#92400E]">
                {allocation.corridor.forecast.eventLabel} ·{' '}
                {allocation.corridor.forecast.eventIntensity.toFixed(2)}
              </span>
            )}
          </div>
        </div>

        <p className="mt-1 flex items-start gap-1.5 text-[10.5px] leading-snug text-[#475569]">
          <CalendarClock className="mt-0.5 h-3 w-3 shrink-0 text-[#475569]" strokeWidth={1.6} />
          <span>{allocation.recommendedBuyWindow.rationale}</span>
        </p>

        <p
          className="tabular-nums mt-0.5 truncate text-[10.5px] font-normal text-[#64748B]"
          title={signalStripText}
        >
          {signalStripText}
        </p>
      </div>

      {/* 2x2 SVG Inspector Grid */}
      <div className="mt-2 grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
        <DemandBandChart allocation={allocation} />
        <PriceElasticityChart
          points={priceCurve}
          corridorName={allocation.corridor.name}
          referencePriceInr={allocation.corridor.economics.referenceSellPriceInr}
        />
        <PnlHistogramChart
          histogram={pnlHistogram}
          plan={plan}
          cvarCapPct={artifact.plan.cvarCapPct}
        />
        <LiquidationWaterfallChart
          allocation={allocation}
          artifact={artifact}
          stageWeights={inspectorCtx.profile.stageWeights}
          effectiveRecoveryPct={effectiveRecoveryPct}
        />
      </div>
    </aside>
  );
}
