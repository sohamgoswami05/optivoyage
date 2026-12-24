import { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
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
}

export function InspectorPanel({
  artifact,
  plan,
  allocation,
  corridorIndex,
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

  return (
    <aside
      aria-label="Corridor inspector"
      className="flex min-w-0 flex-col rounded-md border border-[#E2E8F0] bg-white p-3"
    >
      {/* Inspector Header */}
      <div className="border-b border-[#E2E8F0] pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <h2 className="truncate text-[13.5px] font-semibold text-[#0F172A]">
              {allocation.corridor.name}
            </h2>
            <span className="tabular-nums shrink-0 text-[10.5px] font-normal text-[#64748B]">
              {allocation.corridorId}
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
      </div>

      {/* 2x2 SVG Inspector Grid */}
      <div className="mt-2.5 grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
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
