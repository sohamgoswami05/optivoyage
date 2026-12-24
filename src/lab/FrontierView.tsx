import {
  formatInr,
  formatInrCompact,
  formatPct,
  formatSignedPct,
  formatUnits,
} from '../engine/format';
import type { FrontierPoint } from './scenarios';

interface FrontierViewProps {
  points: FrontierPoint[];
  currentBudgetInr: number;
  cvarCapPct: number;
  onSelectBudget: (budgetInr: number) => void;
}

export function FrontierView({
  points,
  currentBudgetInr,
  cvarCapPct,
  onSelectBudget,
}: FrontierViewProps) {
  const width = 560;
  const height = 230;
  const padL = 56;
  const padR = 20;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xOf = (idx: number) =>
    padL + (points.length > 1 ? (idx / (points.length - 1)) * plotW : plotW / 2);

  // Chart A domain: Net Profit + Unallocated
  const profitMax = Math.max(...points.map((p) => p.expectedNetProfitInr), 1);
  const idleMax = Math.max(...points.map((p) => p.unallocatedPrebuyInr), 0);
  const yMaxA = Math.max(profitMax, idleMax) * 1.12;
  const yOfA = (val: number) => padT + (1 - val / Math.max(1, yMaxA)) * plotH;

  const profitLine = points
    .map((p, i) => `${xOf(i).toFixed(1)},${yOfA(p.expectedNetProfitInr).toFixed(1)}`)
    .join(' ');
  const profitArea = `${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${profitLine} ${xOf(points.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)}`;
  const idleLine = points
    .map((p, i) => `${xOf(i).toFixed(1)},${yOfA(p.unallocatedPrebuyInr).toFixed(1)}`)
    .join(' ');

  // Chart B domain: Availability (0-100%) and CVaR (0..max(cap*1.25, maxCvar))
  const availMin = Math.max(0, Math.floor(Math.min(...points.map((p) => p.expectedAvailabilityPct)) / 10) * 10 - 5);
  const availMax = 100;
  const yOfAvail = (v: number) => padT + (1 - (v - availMin) / Math.max(1, availMax - availMin)) * plotH;
  const availLine = points
    .map((p, i) => `${xOf(i).toFixed(1)},${yOfAvail(p.expectedAvailabilityPct).toFixed(1)}`)
    .join(' ');

  const cvarMax = Math.max(cvarCapPct * 1.25, ...points.map((p) => p.cvarPct), 2);
  const yOfCvar = (v: number) => padT + (1 - v / cvarMax) * plotH;
  const cvarLine = points
    .map((p, i) => `${xOf(i).toFixed(1)},${yOfCvar(p.cvarPct).toFixed(1)}`)
    .join(' ');

  const activeIdx = points.findIndex((p) => p.budgetInr === currentBudgetInr);

  return (
    <div className="flex flex-1 flex-col gap-2">
      {/* Two side-by-side interactive SVG frontier charts */}
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {/* Chart A: Profit & Idle Capital */}
        <section className="rounded-md border border-[#E2E8F0] bg-white p-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
                Efficient Frontier — Net Profit vs. Idle Capital
              </h2>
              <p className="text-[10.5px] text-[#64748B]">
                Click any budget node to jump the live desk slider
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] text-[#475569]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-[#1D4ED8]" />
                Net Profit
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-[#D97706]" />
                Unallocated
              </span>
            </div>
          </div>

          <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Net profit and unallocated capital across budgets">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + t * plotH;
              const val = yMaxA * (1 - t);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeWidth={0.8} />
                  <text x={padL - 6} y={y + 3} fontSize="9.5" textAnchor="end" fill="#64748B" className="tabular-nums">
                    {formatInrCompact(val)}
                  </text>
                </g>
              );
            })}

            {activeIdx >= 0 && (
              <line
                x1={xOf(activeIdx)}
                y1={padT}
                x2={xOf(activeIdx)}
                y2={padT + plotH}
                stroke="#1D4ED8"
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
            )}

            <polygon points={profitArea} fill="#DBEAFE" opacity={0.45} />
            <polyline fill="none" stroke="#1D4ED8" strokeWidth={2.2} points={profitLine} />
            <polyline fill="none" stroke="#D97706" strokeWidth={1.8} strokeDasharray="5 3" points={idleLine} />

            {points.map((p, i) => {
              const isAct = p.budgetInr === currentBudgetInr;
              return (
                <g
                  key={p.budgetInr}
                  className="cursor-pointer"
                  onClick={() => onSelectBudget(p.budgetInr)}
                >
                  <circle cx={xOf(i)} cy={yOfA(p.expectedNetProfitInr)} r={isAct ? 6 : 3.5} fill={isAct ? '#1D4ED8' : '#FFFFFF'} stroke="#1D4ED8" strokeWidth={2} />
                  <circle cx={xOf(i)} cy={yOfA(p.unallocatedPrebuyInr)} r={isAct ? 4.5 : 2.5} fill={isAct ? '#D97706' : '#FFFFFF'} stroke="#D97706" strokeWidth={1.5} />
                  <text x={xOf(i)} y={height - 12} fontSize="9" textAnchor="middle" fill={isAct ? '#1D4ED8' : '#64748B'} fontWeight={isAct ? '700' : '400'} className="tabular-nums">
                    {`₹${p.budgetInr / 100_000}L`}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        {/* Chart B: Availability vs 95% Tail CVaR */}
        <section className="rounded-md border border-[#E2E8F0] bg-white p-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
                Availability vs. 95% Tail CVaR
              </h2>
              <p className="text-[10.5px] text-[#64748B]">
                Dashed red line marks active {formatPct(cvarCapPct, 1)} risk ceiling
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] text-[#475569]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-[#047857]" />
                Availability (L)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-[2px] bg-[#B91C1C]" />
                CVaR % (R)
              </span>
            </div>
          </div>

          <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Availability and CVaR across budgets">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + t * plotH;
              const av = availMax - t * (availMax - availMin);
              const cv = cvarMax * (1 - t);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={width - padR - 22} y2={y} stroke="#E2E8F0" strokeWidth={0.8} />
                  <text x={padL - 6} y={y + 3} fontSize="9.5" textAnchor="end" fill="#047857" className="tabular-nums">
                    {av.toFixed(0)}%
                  </text>
                  <text x={width - padR - 18} y={y + 3} fontSize="9.5" textAnchor="start" fill="#B91C1C" className="tabular-nums">
                    {cv.toFixed(1)}%
                  </text>
                </g>
              );
            })}

            {/* CVaR Cap horizontal dashed line */}
            <line
              x1={padL}
              y1={yOfCvar(cvarCapPct)}
              x2={width - padR - 22}
              y2={yOfCvar(cvarCapPct)}
              stroke="#B91C1C"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            <text x={padL + 6} y={yOfCvar(cvarCapPct) - 5} fontSize="9" fontWeight="600" fill="#B91C1C" className="tabular-nums">
              CVaR Cap {formatPct(cvarCapPct, 1)}
            </text>

            <polyline fill="none" stroke="#047857" strokeWidth={2.2} points={availLine} />
            <polyline fill="none" stroke="#B91C1C" strokeWidth={1.8} points={cvarLine} />

            {points.map((p, i) => {
              const isAct = p.budgetInr === currentBudgetInr;
              return (
                <g key={p.budgetInr} className="cursor-pointer" onClick={() => onSelectBudget(p.budgetInr)}>
                  <circle cx={xOf(i)} cy={yOfAvail(p.expectedAvailabilityPct)} r={isAct ? 5.5 : 3.2} fill={isAct ? '#047857' : '#FFFFFF'} stroke="#047857" strokeWidth={1.8} />
                  <circle cx={xOf(i)} cy={yOfCvar(p.cvarPct)} r={isAct ? 4.5 : 2.6} fill={isAct ? '#B91C1C' : '#FFFFFF'} stroke="#B91C1C" strokeWidth={1.5} />
                  <text x={xOf(i)} y={height - 12} fontSize="9" textAnchor="middle" fill={isAct ? '#1D4ED8' : '#64748B'} fontWeight={isAct ? '700' : '400'} className="tabular-nums">
                    {`₹${p.budgetInr / 100_000}L`}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>
      </div>

      {/* Marginal Return Sweep Table */}
      <section className="overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-1.5">
          <h3 className="text-[12px] font-semibold text-[#0F172A]">
            10-Point Budget Sweep &amp; Marginal Return Schedule
          </h3>
          <span className="text-[10.5px] text-[#64748B]">
            Click any row to load that budget on the Desk
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="py-1.5 pl-3 pr-2">Budget</th>
                <th className="px-2 py-1.5 text-right">Deployed</th>
                <th className="px-2 py-1.5 text-right">Unallocated</th>
                <th className="px-2 py-1.5 text-right">Net Profit</th>
                <th className="px-2 py-1.5 text-right">Δ Profit / +₹10L</th>
                <th className="px-2 py-1.5 text-right">Return</th>
                <th className="px-2 py-1.5 text-right">Avail.</th>
                <th className="px-2 py-1.5 text-right">CVaR</th>
                <th className="py-1.5 pl-2 pr-3 text-right">Pre-Buy Units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {points.map((p) => {
                const active = p.budgetInr === currentBudgetInr;
                const isFlat = p.marginalProfitPer10L !== null && p.marginalProfitPer10L < 40_000;
                return (
                  <tr
                    key={p.budgetInr}
                    onClick={() => onSelectBudget(p.budgetInr)}
                    className={
                      active
                        ? 'cursor-pointer bg-[#EFF6FF] font-medium'
                        : 'cursor-pointer bg-white hover:bg-[#F8FAFC]'
                    }
                  >
                    <td className={active ? 'tabular-nums border-l-2 border-l-[#1D4ED8] py-1.5 pl-2.5 pr-2 font-semibold text-[#1D4ED8]' : 'tabular-nums border-l-2 border-l-transparent py-1.5 pl-2.5 pr-2 font-medium text-[#0F172A]'}>
                      {formatInr(p.budgetInr)}
                    </td>
                    <td className="tabular-nums px-2 py-1.5 text-right">{formatInr(p.deployedCapitalInr)}</td>
                    <td className={p.unallocatedPrebuyInr > 10_000 ? 'tabular-nums px-2 py-1.5 text-right font-medium text-[#92400E]' : 'tabular-nums px-2 py-1.5 text-right text-[#64748B]'}>
                      {formatInr(p.unallocatedPrebuyInr)}
                    </td>
                    <td className="tabular-nums px-2 py-1.5 text-right font-semibold text-[#0F172A]">{formatInr(p.expectedNetProfitInr)}</td>
                    <td className={isFlat ? 'tabular-nums px-2 py-1.5 text-right text-[#92400E]' : 'tabular-nums px-2 py-1.5 text-right text-[#047857]'}>
                      {p.marginalProfitPer10L === null ? '—' : `${p.marginalProfitPer10L >= 0 ? '+' : ''}${formatInr(p.marginalProfitPer10L)}`}
                    </td>
                    <td className="tabular-nums px-2 py-1.5 text-right font-medium text-[#047857]">{formatSignedPct(p.expectedReturnPct, 1)}</td>
                    <td className="tabular-nums px-2 py-1.5 text-right">{formatPct(p.expectedAvailabilityPct, 1)}</td>
                    <td className={p.cvarPct >= cvarCapPct - 0.5 ? 'tabular-nums px-2 py-1.5 text-right font-semibold text-[#B91C1C]' : 'tabular-nums px-2 py-1.5 text-right'}>
                      {formatPct(p.cvarPct, 1)}
                    </td>
                    <td className="tabular-nums py-1.5 pl-2 pr-3 text-right">{formatUnits(p.totalPrebuyUnits)}</td>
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
