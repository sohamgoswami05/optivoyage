import { useMemo, useState } from 'react';
import { formatInr, formatPct, formatUnits } from '../engine/format';
import type { CorridorAllocation } from '../engine/types';

interface RmsOpsViewProps {
  allocations: CorridorAllocation[];
  selectedCorridorId: string;
  onSelectCorridor: (corridorId: string) => void;
}

const PACE_DAYS = [90, 75, 60, 45, 30, 15, 7, 0] as const;

export function RmsOpsView({
  allocations,
  selectedCorridorId,
  onSelectCorridor,
}: RmsOpsViewProps) {
  const active =
    allocations.find((a) => a.corridorId === selectedCorridorId) ?? allocations[0];

  // Displacement Analysis (Group / MICE block evaluator)
  const [groupQty, setGroupQty] = useState(40);
  const [groupDiscountPct, setGroupDiscountPct] = useState(14);
  const [ancillaryPerUnit, setAncillaryPerUnit] = useState(350);

  const disp = useMemo(() => {
    const refPrice = active.corridor.economics.referenceSellPriceInr;
    const wholesale = active.corridor.economics.wholesaleCostInr;
    const groupRate = Math.round(refPrice * (1 - groupDiscountPct / 100));
    const groupMargin = (groupRate + ancillaryPerUnit - wholesale) * groupQty;

    // Estimated displaced transient units based on utilization ratio
    const util = Math.min(1, active.expectedNetDemandUnits / Math.max(1, active.corridor.capacityUnits));
    const displacedUnits = Math.round(groupQty * Math.min(0.95, Math.max(0.15, util * 0.85)));
    const displacedMargin = displacedUnits * (active.recommendedPriceInr - wholesale);
    const netDelta = groupMargin - displacedMargin;
    const verdict =
      netDelta >= 15_000
        ? { label: 'Accept Block · Accretive', cls: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]' }
        : netDelta >= -15_000
          ? { label: 'Negotiate Rate · Borderline', cls: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]' }
          : { label: 'Reject Block · Displacing', cls: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]' };

    return { groupRate, groupMargin, displacedUnits, displacedMargin, netDelta, verdict };
  }, [active, groupQty, groupDiscountPct, ancillaryPerUnit]);

  // Pickup Curve (OTB vs LY historical curve)
  const pickup = useMemo(() => {
    const cap = Math.max(1, active.corridor.capacityUnits);
    const targetFinal = Math.min(cap, active.expectedNetDemandUnits);
    const surgeBoost = active.corridor.bucket === 'Event Surge' ? 1.12 : 1.0;
    const shape = [0.10, 0.19, 0.30, 0.45, 0.62, 0.78, 0.91, 1.0];
    return PACE_DAYS.map((d, i) => ({
      day: d,
      ly: Math.round(targetFinal * shape[i] * 0.92),
      otb: Math.min(cap, Math.round(targetFinal * shape[i] * surgeBoost)),
    }));
  }, [active]);

  const width = 460;
  const height = 165;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const yMax = Math.max(active.corridor.capacityUnits, ...pickup.map((p) => p.otb), 1) * 1.08;
  const xOf = (i: number) => padL + (i / (pickup.length - 1)) * plotW;
  const yOf = (v: number) => padT + (1 - v / yMax) * plotH;
  const otbLine = pickup.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.otb).toFixed(1)}`).join(' ');
  const lyLine = pickup.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.ly).toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-1 flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {/* 1. Displacement Analysis Calculator */}
        <section className="craft-surface rounded-md border border-[var(--border-hair)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
                Displacement Analysis — Group / MICE Block
              </h2>
              <p className="text-[10.5px] text-[#64748B]">
                Weighs bulk block revenue (+ ancillary TRevPAR) against displaced transient demand
              </p>
            </div>
            <span className={`craft-bleed-highlight rounded-[3px] border px-2 py-0.5 text-[10.5px] font-semibold ${disp.verdict.cls}`}>
              {disp.verdict.label}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <label className="text-[10.5px] text-[#475569]">
              <span className="font-medium">Corridor</span>
              <select
                value={active.corridorId}
                onChange={(e) => onSelectCorridor(e.target.value)}
                className="mt-1 w-full rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
              >
                {allocations.map((c) => (
                  <option key={c.corridorId} value={c.corridorId}>
                    {c.corridorId} · {c.corridor.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[10.5px] text-[#475569]">
              <span className="flex justify-between font-medium">
                <span>Block Size</span>
                <span className="tabular-nums text-[#0F172A]">{groupQty}u</span>
              </span>
              <input
                type="range"
                min={10}
                max={120}
                step={5}
                value={groupQty}
                onChange={(e) => setGroupQty(Number(e.target.value))}
                className="budget-slider mt-2 w-full"
              />
            </label>

            <label className="text-[10.5px] text-[#475569]">
              <span className="flex justify-between font-medium">
                <span>Discount</span>
                <span className="tabular-nums text-[#0F172A]">{groupDiscountPct}%</span>
              </span>
              <input
                type="range"
                min={5}
                max={30}
                step={1}
                value={groupDiscountPct}
                onChange={(e) => setGroupDiscountPct(Number(e.target.value))}
                className="budget-slider mt-2 w-full"
              />
            </label>

            <label className="text-[10.5px] text-[#475569]">
              <span className="flex justify-between font-medium">
                <span>Ancillary / u</span>
                <span className="tabular-nums text-[#0F172A]">₹{ancillaryPerUnit}</span>
              </span>
              <input
                type="range"
                min={0}
                max={1200}
                step={50}
                value={ancillaryPerUnit}
                onChange={(e) => setAncillaryPerUnit(Number(e.target.value))}
                className="budget-slider mt-2 w-full"
              />
            </label>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 rounded border border-[var(--border-hair)] bg-[#F8FAFC] p-2.5 text-[11px]">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                Group Net Margin
              </p>
              <p className="tabular-nums mt-0.5 text-[15px] font-semibold text-[#0F172A]">
                {formatInr(disp.groupMargin)}
              </p>
              <p className="tabular-nums text-[10px] text-[#64748B]">
                {formatInr(disp.groupRate)}/u + ₹{ancillaryPerUnit} anc.
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                Displaced Transient
              </p>
              <p className="tabular-nums mt-0.5 text-[15px] font-semibold text-[#0F172A]">
                {formatInr(disp.displacedMargin)}
              </p>
              <p className="tabular-nums text-[10px] text-[#64748B]">
                ~{disp.displacedUnits}u displaced
              </p>
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                Net Displacement Δ
              </p>
              <p
                className={
                  disp.netDelta >= 0
                    ? 'tabular-nums mt-0.5 text-[15px] font-semibold text-[#047857]'
                    : 'tabular-nums mt-0.5 text-[15px] font-semibold text-[#B91C1C]'
                }
              >
                {disp.netDelta >= 0 ? '+' : ''}
                {formatInr(disp.netDelta)}
              </p>
              <p className="text-[10px] text-[#64748B]">vs. pure transient</p>
            </div>
          </div>
        </section>

        {/* 2. OTB Pickup Curve */}
        <section className="craft-surface rounded-md border border-[var(--border-hair)] p-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
                Pickup Curve — {active.corridor.name}
              </h2>
              <p className="text-[10.5px] text-[#64748B]">
                On-the-Books booking velocity (T−90 → T−0) vs. last-year pace
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] text-[#475569]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-[2px] bg-[#1D4ED8]" />
                Current OTB
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-0.5 w-3 border-t border-dashed border-[#64748B]" />
                Last Year
              </span>
            </div>
          </div>

          <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Pickup curve OTB versus last year">
            {[0, 0.5, 1].map((t) => {
              const y = padT + t * plotH;
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeWidth={0.8} />
                  <text x={padL - 5} y={y + 3} fontSize="9" textAnchor="end" fill="#64748B" className="tabular-nums">
                    {formatUnits(Math.round(yMax * (1 - t)))}
                  </text>
                </g>
              );
            })}
            <polyline fill="none" stroke="#64748B" strokeWidth={1.5} strokeDasharray="4 3" points={lyLine} />
            <polyline fill="none" stroke="#1D4ED8" strokeWidth={2.2} points={otbLine} />
            {pickup.map((p, i) => (
              <g key={p.day}>
                <circle cx={xOf(i)} cy={yOf(p.otb)} r={3} fill="#1D4ED8" />
                <text x={xOf(i)} y={height - 8} fontSize="9" textAnchor="middle" fill="#64748B" className="tabular-nums">
                  {p.day === 0 ? 'T−0' : `T−${p.day}`}
                </text>
              </g>
            ))}
          </svg>
        </section>
      </div>

      {/* 3. Attrition Risk, MLOS / Stop-Sell & Rate Parity Watchtower */}
      <section className="craft-surface flex-1 overflow-hidden rounded-md border border-[var(--border-hair)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hair)] px-3 py-2">
          <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
            Allotment Controls, Attrition Risk &amp; Rate Parity Watchtower
          </h2>
          <span className="text-[10.5px] text-[#64748B]">
            Urgency communicated explicitly in words · Click any row to load above
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[var(--border-hair)] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="py-1.5 pl-3 pr-2">Corridor</th>
                <th className="px-2 py-1.5 text-right">Utilization</th>
                <th className="px-2 py-1.5 text-right">Attrition Risk</th>
                <th className="px-2 py-1.5">Stay / Control Rule</th>
                <th className="px-2 py-1.5">Rate Parity Check</th>
                <th className="py-1.5 pl-2 pr-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hair)]">
              {allocations.map((row) => {
                const utilPct = (row.expectedFulfilledUnits / Math.max(1, row.corridor.capacityUnits)) * 100;
                const attritionPct =
                  row.prebuyUnits > 0
                    ? (row.expectedLeftoverUnits / row.prebuyUnits) * 100
                    : 0;
                const isStopSell = utilPct >= 78 && row.corridor.bucket === 'Event Surge';
                const isMlos = utilPct >= 66 && row.corridor.inventoryType === 'hotel';
                const control = isStopSell
                  ? 'Stop-Sell Low-Tier OTAs'
                  : isMlos
                    ? 'MLOS 2 nights · CTA open'
                    : 'Open · Standard Allotment';

                const parityDrift = row.corridor.supplier.apiLatencyHours > 3.5;
                const status = isStopSell
                  ? { label: 'Urgent · Protect Peak', cls: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]' }
                  : attritionPct >= 7.5 || parityDrift
                    ? { label: 'Watch · Attrition / Drift', cls: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]' }
                    : { label: 'Healthy · Parity OK', cls: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]' };

                return (
                  <tr
                    key={row.corridorId}
                    onClick={() => onSelectCorridor(row.corridorId)}
                    className={
                      row.corridorId === active.corridorId
                        ? 'cursor-pointer bg-[#EFF6FF]'
                        : 'cursor-pointer hover:bg-[#F8FAFC]'
                    }
                  >
                    <td className="py-2 pl-3 pr-2">
                      <span className="font-medium text-[#0F172A]">{row.corridor.name}</span>
                      <span className="tabular-nums ml-1.5 text-[10px] text-[#64748B]">{row.corridorId}</span>
                    </td>
                    <td className="tabular-nums px-2 py-2 text-right font-medium">{formatPct(utilPct, 1)}</td>
                    <td className="tabular-nums px-2 py-2 text-right">{formatPct(attritionPct, 1)} leftover</td>
                    <td className="px-2 py-2 text-[#475569]">{control}</td>
                    <td className="px-2 py-2 text-[#475569]">
                      {parityDrift ? 'Watch · EDI sync lag' : 'Clean · No public leak'}
                    </td>
                    <td className="py-2 pl-2 pr-3 text-right">
                      <span className={`inline-block whitespace-nowrap rounded-[3px] border px-2 py-0.5 text-[10px] font-semibold ${status.cls}`}>
                        {status.label}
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
