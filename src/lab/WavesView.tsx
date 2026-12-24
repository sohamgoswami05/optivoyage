import { useMemo, useState } from 'react';
import { formatInr, formatSignedPct, formatUnits } from '../engine/format';
import type { PlanResult } from '../engine/types';

interface WavesViewProps {
  plan: PlanResult;
}

type PaceMode = 'slow' | 'ontrack' | 'surge';

interface WaveSpec {
  id: 'T90' | 'T35' | 'T10';
  label: string;
  daysOut: string;
  lockFraction: number;
  uncertaintyScale: number;
  note: string;
}

const WAVES: ReadonlyArray<WaveSpec> = [
  {
    id: 'T90',
    label: 'Wave 1 · Early Lock',
    daysOut: 'T−90 days',
    lockFraction: 0.45,
    uncertaintyScale: 1.0,
    note: 'Commit core high-discount wholesale blocks first while preserving reserve optionality.',
  },
  {
    id: 'T35',
    label: 'Wave 2 · Mid-Cycle Rebalance',
    daysOut: 'T−35 days',
    lockFraction: 0.85,
    uncertaintyScale: 0.55,
    note: 'Observe actual booking pace, expand surging corridors, trim lagging pre-buy exposure.',
  },
  {
    id: 'T10',
    label: 'Wave 3 · Final Settlement',
    daysOut: 'T−10 days',
    lockFraction: 1.0,
    uncertaintyScale: 0.22,
    note: 'Cover residual gap via spot reserve and trigger Stage 1 markdown on projected leftovers.',
  },
];

const PACE_CONFIG: Record<PaceMode, { label: string; demandMult: number; spotMult: number }> = {
  slow: { label: 'Slow Pace (−15%)', demandMult: 0.85, spotMult: 0.94 },
  ontrack: { label: 'On-Track (Base)', demandMult: 1.0, spotMult: 1.0 },
  surge: { label: 'Hot Pace (+15%)', demandMult: 1.15, spotMult: 1.12 },
};

export function WavesView({ plan }: WavesViewProps) {
  const [activeWaveId, setActiveWaveId] = useState<'T90' | 'T35' | 'T10'>('T35');
  const [pace, setPace] = useState<PaceMode>('ontrack');

  const activeWave = WAVES.find((w) => w.id === activeWaveId) ?? WAVES[1];
  const paceCfg = PACE_CONFIG[pace];

  const rows = useMemo(() => {
    return plan.corridors.map((c) => {
      const targetQty = Math.round(c.prebuyUnits * activeWave.lockFraction);
      const realizedDemand = c.expectedNetDemandUnits * paceCfg.demandMult;
      const bookedSoFar = Math.min(
        c.corridor.capacityUnits,
        realizedDemand * (1 - activeWave.uncertaintyScale * 0.65),
      );
      const residualGap = Math.max(0, realizedDemand - targetQty);
      const projectedSpot = Math.min(c.spotCapacityUnits, residualGap * 0.65);
      const projectedLeftover = Math.max(0, targetQty - realizedDemand * 0.96);
      const estProfit =
        c.recommendedPriceInr * Math.min(realizedDemand, targetQty + projectedSpot) -
        targetQty * c.corridor.economics.wholesaleCostInr -
        projectedSpot * c.corridor.economics.spotCostInr * paceCfg.spotMult +
        projectedLeftover * c.corridor.economics.wholesaleCostInr * 0.342;
      const spend = targetQty * c.corridor.economics.wholesaleCostInr + projectedSpot * c.corridor.economics.spotCostInr * paceCfg.spotMult;
      return {
        corridorId: c.corridorId,
        name: c.corridor.name,
        bucket: c.corridor.bucket,
        targetQty,
        fullQty: c.prebuyUnits,
        bookedSoFar,
        residualGap,
        projectedSpot,
        projectedLeftover,
        estProfit,
        returnPct: spend > 0 ? (estProfit / spend) * 100 : 0,
      };
    });
  }, [plan, activeWave, paceCfg]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        locked: acc.locked + r.targetQty,
        full: acc.full + r.fullQty,
        spot: acc.spot + r.projectedSpot,
        leftover: acc.leftover + r.projectedLeftover,
        profit: acc.profit + r.estProfit,
      }),
      { locked: 0, full: 0, spot: 0, leftover: 0, profit: 0 },
    );
  }, [rows]);

  return (
    <div className="flex flex-1 flex-col gap-2">
      {/* Wave Stepper + Booking Pace */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          {WAVES.map((wave) => {
            const active = wave.id === activeWaveId;
            return (
              <button
                key={wave.id}
                type="button"
                onClick={() => setActiveWaveId(wave.id)}
                className={
                  active
                    ? 'rounded border border-[#1D4ED8] bg-[#EFF6FF] px-3 py-1.5 text-left transition-colors'
                    : 'rounded border border-[#E2E8F0] bg-white px-3 py-1.5 text-left hover:bg-[#F8FAFC]'
                }
              >
                <div className={active ? 'text-[11px] font-semibold text-[#1D4ED8]' : 'text-[11px] font-semibold text-[#0F172A]'}>
                  {wave.label}
                </div>
                <div className="tabular-nums text-[10px] text-[#64748B]">
                  {wave.daysOut} · {Math.round(wave.lockFraction * 100)}% committed
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
          {(Object.keys(PACE_CONFIG) as PaceMode[]).map((k) => {
            const active = pace === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setPace(k)}
                className={
                  active
                    ? 'whitespace-nowrap rounded-[3px] bg-[#0F172A] px-2.5 py-1 text-[10.5px] font-medium text-white'
                    : 'whitespace-nowrap rounded-[3px] px-2.5 py-1 text-[10.5px] font-medium text-[#64748B] hover:text-[#0F172A]'
                }
              >
                {PACE_CONFIG[k].label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Committed Units</p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#0F172A]">
            {formatUnits(totals.locked)} <span className="text-[11px] font-normal text-[#64748B]">/ {formatUnits(totals.full)}</span>
          </p>
        </div>
        <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Projected Spot Needed</p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#1D4ED8]">{formatUnits(totals.spot, 0)} u</p>
        </div>
        <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Projected Leftover</p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#92400E]">{formatUnits(totals.leftover, 1)} u</p>
        </div>
        <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Est. Wave Profit</p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#047857]">{formatInr(totals.profit)}</p>
        </div>
      </div>

      {/* Wave Action Table */}
      <section className="flex-1 overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-1.5">
          <h2 className="text-[12px] font-semibold text-[#0F172A]">
            {activeWave.label} ({activeWave.daysOut}) — Corridor Action Plan
          </h2>
          <span className="text-[10.5px] text-[#64748B]">{activeWave.note}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="py-1.5 pl-3 pr-2">Corridor</th>
                <th className="px-2 py-1.5 text-right">Locked / Plan</th>
                <th className="px-2 py-1.5 text-right">Booked So Far</th>
                <th className="px-2 py-1.5 text-right">Spot Fill Est.</th>
                <th className="px-2 py-1.5 text-right">Leftover Risk</th>
                <th className="px-2 py-1.5 text-right">Est. Profit</th>
                <th className="py-1.5 pl-2 pr-3 text-right">Recommended Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {rows.map((r) => {
                const action =
                  r.projectedLeftover > 8
                    ? { label: 'Hold / Trigger Markdown', cls: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]' }
                    : r.residualGap > 20
                      ? { label: 'Top-Up Pre-Buy / Spot', cls: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]' }
                      : { label: 'On Plan', cls: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]' };
                return (
                  <tr key={r.corridorId} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 pl-3 pr-2">
                      <span className="font-medium text-[#0F172A]">{r.name}</span>
                      <span className="tabular-nums ml-1.5 text-[10px] text-[#64748B]">{r.corridorId}</span>
                    </td>
                    <td className="tabular-nums px-2 py-2 text-right font-semibold text-[#0F172A]">
                      {formatUnits(r.targetQty)} / {formatUnits(r.fullQty)}
                    </td>
                    <td className="tabular-nums px-2 py-2 text-right">{formatUnits(r.bookedSoFar, 0)}</td>
                    <td className="tabular-nums px-2 py-2 text-right">{formatUnits(r.projectedSpot, 1)}</td>
                    <td className="tabular-nums px-2 py-2 text-right">{formatUnits(r.projectedLeftover, 1)}</td>
                    <td className="tabular-nums px-2 py-2 text-right">
                      <div className="font-semibold text-[#047857]">{formatInr(r.estProfit)}</div>
                      <div className="text-[10px] text-[#64748B]">{formatSignedPct(r.returnPct, 1)}</div>
                    </td>
                    <td className="py-2 pl-2 pr-3 text-right">
                      <span className={`inline-block rounded-[3px] border px-2 py-0.5 text-[10px] font-medium ${action.cls}`}>
                        {action.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
