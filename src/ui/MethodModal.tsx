import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Artifacts } from '../engine/types';
import { formatPct, formatUnits } from '../engine/format';
import { getInspectorEngineContext } from './analytics';

interface MethodModalProps {
  artifact: Artifacts;
  isOpen: boolean;
  onClose: () => void;
}

function formatFeatureName(raw: string): string {
  return raw.replace(/^(numeric|categorical)__/, '').replace(/_/g, ' ');
}

/**
 * Documented engine floor from src/engine/riskCvar.ts (not exported on artifact JSON).
 * Kept in sync with STRESS_DEMAND_SIGMA_FLOOR = 0.42.
 */
const ENGINE_STRESS_SIGMA_FLOOR = 0.42;

export function MethodModal({ artifact, isOpen, onClose }: MethodModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const ctx = getInspectorEngineContext(artifact);
  const factors = ctx.priceFactors;
  const minDeltaPct = factors.length > 0 ? Math.round((factors[0] - 1) * 100) : null;
  const maxDeltaPct =
    factors.length > 0 ? Math.round((factors[factors.length - 1] - 1) * 100) : null;
  const stepPct =
    factors.length > 1 ? Math.round((factors[1] - factors[0]) * 100) : null;

  const effectiveRecoveryPct = ctx.profile.recoveryFractionOfCost * 100;
  const prebuyCapPct = Math.round(artifact.plan.prebuyShare * 100);
  const spotCapPct = 100 - prebuyCapPct;
  const topFeatures = artifact.model.featureImportances.slice(0, 5);
  const quantilesLabel = artifact.model.quantiles.map((q) => q.toFixed(2)).join(' / ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="method-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85svh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-[#E2E8F0] bg-white shadow-sm"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
          <div>
            <h2
              id="method-modal-title"
              className="text-[14px] font-semibold text-[#0F172A]"
            >
              Methodology &amp; Guardrails
            </h2>
            <p className="text-[11px] font-normal text-[#475569]">
              Artifact schema v{artifact.schemaVersion} · Source: {artifact.provenance.source} · Deterministic engine
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close methodology dialog"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#E2E8F0] bg-white text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {/* 2-Column Body */}
        <div className="grid grid-cols-1 gap-4 overflow-y-auto px-4 py-3.5 sm:grid-cols-2">
          {/* 1. Dataset & Horizon */}
          <section className="space-y-1.5 border-b border-[#E2E8F0] pb-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
              1. Dataset &amp; Horizon
            </h3>
            <dl className="space-y-1 text-[11.5px] text-[#475569]">
              <div className="flex justify-between gap-2">
                <dt>Weekly rows</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {formatUnits(artifact.provenance.rows)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Active corridors</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.corridors.length}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Train window</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.provenance.trainWeeks[0]} to {artifact.provenance.trainWeeks[1]}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Holdout split</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.provenance.testWeeks[0]} to {artifact.provenance.testWeeks[1]}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Planning horizon</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.plan.horizonStart} to {artifact.plan.horizonEnd} ({artifact.plan.horizonDays}d)
                </dd>
              </div>
            </dl>
          </section>

          {/* 2. Holdout Validation */}
          <section className="space-y-1.5 border-b border-[#E2E8F0] pb-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
              2. Holdout Validation
            </h3>
            <dl className="space-y-1 text-[11.5px] text-[#475569]">
              <div className="flex justify-between gap-2">
                <dt>MAPE</dt>
                <dd className="tabular-nums font-semibold text-[#0F172A]">
                  {formatPct(artifact.model.holdout.mapePct, 2)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>MAE</dt>
                <dd className="tabular-nums font-semibold text-[#0F172A]">
                  {artifact.model.holdout.maeUnits.toFixed(2)} units
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>R² score</dt>
                <dd className="tabular-nums font-semibold text-[#0F172A]">
                  {artifact.model.holdout.r2.toFixed(3)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>80% interval coverage</dt>
                <dd className="tabular-nums font-semibold text-[#0F172A]">
                  {formatPct(artifact.model.holdout.intervalCoverage80Pct, 1)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Dataset seed</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.provenance.seed}
                </dd>
              </div>
            </dl>
          </section>

          {/* 3. Demand Forecast Model */}
          <section className="space-y-1.5 border-b border-[#E2E8F0] pb-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
              3. Demand Forecast Model
            </h3>
            <dl className="space-y-1 text-[11.5px] text-[#475569]">
              <div className="flex justify-between gap-2">
                <dt>Estimator</dt>
                <dd className="font-medium text-[#0F172A]">{artifact.model.estimator}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Loss &amp; quantiles</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.model.loss} (α = {quantilesLabel})
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Encoded features</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.model.features.length}
                </dd>
              </div>
            </dl>
            <div className="pt-1">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                Top Features (GBDT Importance)
              </p>
              <ul className="space-y-0.5 text-[11px] text-[#475569]">
                {topFeatures.map((item) => (
                  <li key={item.feature} className="flex justify-between gap-2">
                    <span className="truncate">{formatFeatureName(item.feature)}</span>
                    <span className="tabular-nums shrink-0 font-medium text-[#0F172A]">
                      {(item.importance * 100).toFixed(1)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* 4. Monte Carlo & Risk */}
          <section className="space-y-1.5 border-b border-[#E2E8F0] pb-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
              4. Monte Carlo &amp; Risk
            </h3>
            <dl className="space-y-1 text-[11.5px] text-[#475569]">
              <div className="flex justify-between gap-2">
                <dt>Simulated paths</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {formatUnits(artifact.plan.mcPaths)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Deterministic seed</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.plan.mcSeed}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Common shock weight</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {artifact.risk.commonShockWeight.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Stress demand σ floor</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {ENGINE_STRESS_SIGMA_FLOOR.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Tail CVaR cap (α = {artifact.plan.cvarTailAlpha})</dt>
                <dd className="tabular-nums font-semibold text-[#B91C1C]">
                  {formatPct(artifact.plan.cvarCapPct, 1)} of budget
                </dd>
              </div>
            </dl>
          </section>

          {/* 5. Allocation & Pricing Guardrails */}
          <section className="space-y-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
              5. Allocation &amp; Pricing Guardrails
            </h3>
            <dl className="space-y-1 text-[11.5px] text-[#475569]">
              <div className="flex justify-between gap-2">
                <dt>Policy split cap</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {prebuyCapPct}% pre-buy / {spotCapPct}% spot
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Price search grid</dt>
                <dd className="tabular-nums font-medium text-[#0F172A]">
                  {minDeltaPct !== null && maxDeltaPct !== null && stepPct !== null
                    ? `${minDeltaPct}% to +${maxDeltaPct}% (${stepPct}% step)`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Event Surge rule</dt>
                <dd className="tabular-nums font-medium text-[#92400E]">
                  event_intensity ≥ 0.6
                </dd>
              </div>
            </dl>
            <p className="pt-0.5 text-[10.5px] leading-snug text-[#64748B]">
              Buy window = contract lead + event buffer (round(intensity × 10d)) + allocation buffer (round(share × 7d)).
            </p>
          </section>

          {/* 6. 4-Stage Liquidation Waterfall */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
                6. Liquidation Waterfall
              </h3>
              <span className="tabular-nums text-[10.5px] font-semibold text-[#047857]">
                Eff. {formatPct(effectiveRecoveryPct, 1)}
              </span>
            </div>
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-[9.5px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-1 pr-2">Stage</th>
                  <th className="py-1 px-1 text-right">Recov.</th>
                  <th className="py-1 px-1 text-right">Take</th>
                  <th className="py-1 pl-1 text-right">T−</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {artifact.waterfall.map((stage) => (
                  <tr key={stage.stage} className="text-[#475569]">
                    <td className="py-1 pr-2 text-[#0F172A]">{stage.name}</td>
                    <td className="tabular-nums py-1 px-1 text-right">
                      {Math.round(stage.realizationPctOfCost * 100)}%
                    </td>
                    <td className="tabular-nums py-1 px-1 text-right">
                      {Math.round(stage.takeRateOfRemaining * 100)}%
                    </td>
                    <td className="tabular-nums py-1 pl-1 text-right">
                      {stage.triggerDaysBeforeTravel}d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-[10.5px] text-[#64748B]">
          <span>Return = Expected Net Profit ÷ (Pre-Buy + Exp. Spot)</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
