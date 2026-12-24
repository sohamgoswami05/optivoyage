import { useState } from 'react';
import { formatInr, formatPct } from '../engine/format';
import type { Artifacts, CorridorAllocation } from '../engine/types';

interface CorrelationHeatmapViewProps {
  artifact: Artifacts;
  allocations: CorridorAllocation[];
  onInspectCorridor: (corridorId: string) => void;
}

function cellBg(val: number): string {
  if (val >= 0.99) return '#1D4ED8';
  if (val >= 0.7) return '#3B82F6';
  if (val >= 0.55) return '#60A5FA';
  if (val >= 0.45) return '#BFDBFE';
  if (val >= 0.25) return '#DBEAFE';
  return '#F1F5F9';
}

function cellText(val: number): string {
  return val >= 0.55 ? '#FFFFFF' : '#0F172A';
}

export function CorrelationHeatmapView({
  artifact,
  allocations,
  onInspectCorridor,
}: CorrelationHeatmapViewProps) {
  const [hovered, setHovered] = useState<{ r: number; c: number } | null>(null);
  const matrix = artifact.risk.correlationMatrix;
  const corridors = artifact.corridors;

  const avgOffDiag = (() => {
    let sum = 0;
    let count = 0;
    for (let r = 0; r < matrix.length; r += 1) {
      for (let c = 0; c < matrix[r].length; c += 1) {
        if (r !== c) {
          sum += matrix[r][c];
          count += 1;
        }
      }
    }
    return count > 0 ? sum / count : 0;
  })();

  const activePair =
    hovered && hovered.r !== hovered.c
      ? {
          a: corridors[hovered.r],
          b: corridors[hovered.c],
          rho: matrix[hovered.r][hovered.c],
        }
      : null;

  return (
    <div className="grid flex-1 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,48fr)_minmax(0,52fr)]">
      {/* Left: Interactive 8x8 Correlation Heatmap */}
      <section className="flex flex-col rounded-md border border-[#E2E8F0] bg-white p-3">
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
              8×8 Corridor Demand Correlation Matrix
            </h2>
            <p className="text-[10.5px] text-[#64748B]">
              Avg off-diagonal ρ ={' '}
              <span className="tabular-nums font-semibold text-[#0F172A]">
                {avgOffDiag.toFixed(2)}
              </span>{' '}
              · Common shock weight{' '}
              <span className="tabular-nums font-semibold text-[#0F172A]">
                {artifact.risk.commonShockWeight.toFixed(2)}
              </span>
            </p>
          </div>
          <span className="rounded-[3px] border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-[#475569]">
            Hover any cell
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-center text-[10.5px]">
            <thead>
              <tr>
                <th className="w-12" />
                {corridors.map((c) => (
                  <th
                    key={c.id}
                    className="tabular-nums py-1 text-[10px] font-semibold text-[#475569]"
                    title={c.name}
                  >
                    {c.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, r) => (
                <tr key={corridors[r].id}>
                  <th
                    className="tabular-nums pr-1 text-right text-[10px] font-semibold text-[#475569]"
                    title={corridors[r].name}
                  >
                    {corridors[r].id}
                  </th>
                  {row.map((val, c) => {
                    const isHi = hovered !== null && (hovered.r === r || hovered.c === c);
                    return (
                      <td
                        key={`${r}-${c}`}
                        onMouseEnter={() => setHovered({ r, c })}
                        onMouseLeave={() => setHovered(null)}
                        onClick={() => onInspectCorridor(corridors[r].id)}
                        title={`${corridors[r].name} ↔ ${corridors[c].name}: ρ = ${val.toFixed(2)}`}
                        className="tabular-nums cursor-pointer rounded-[3px] py-2 font-semibold transition-transform"
                        style={{
                          backgroundColor: cellBg(val),
                          color: cellText(val),
                          outline: isHi ? '2px solid #0F172A' : 'none',
                          outlineOffset: '-1px',
                        }}
                      >
                        {val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] text-[#475569]">
          {activePair ? (
            <span>
              <strong className="text-[#0F172A]">{activePair.a.name}</strong> ↔{' '}
              <strong className="text-[#0F172A]">{activePair.b.name}</strong>:{' '}
              <span className="tabular-nums font-semibold text-[#1D4ED8]">
                ρ = {activePair.rho.toFixed(2)}
              </span>{' '}
              —{' '}
              {activePair.rho >= 0.6
                ? 'High co-movement; shocks hit both corridors together.'
                : activePair.rho >= 0.4
                  ? 'Moderate shared demand exposure across macro swings.'
                  : 'Meaningful diversification benefit in downside scenarios.'}
            </span>
          ) : (
            <span>
              Hover any cell to inspect pairwise demand shock correlation driving the 5,000-path Monte Carlo CVaR engine. Click a cell to open that corridor in Desk.
            </span>
          )}
        </div>
      </section>

      {/* Right: Supplier Reliability & Resilience Scorecard */}
      <section className="flex flex-col overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
        <div className="border-b border-[#E2E8F0] px-3 py-2">
          <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
            Supplier Risk &amp; Execution Scorecard
          </h2>
          <p className="text-[10.5px] text-[#64748B]">
            Composite readiness score from API latency, spot fill rate, cancellation σ &amp; wholesale edge
          </p>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="py-1.5 pl-3 pr-2">Corridor</th>
                <th className="px-2 py-1.5">Feed</th>
                <th className="px-2 py-1.5 text-right">Latency</th>
                <th className="px-2 py-1.5 text-right">Spot Fill</th>
                <th className="px-2 py-1.5 text-right">Cancel %</th>
                <th className="px-2 py-1.5 text-right">Whs Edge</th>
                <th className="py-1.5 pl-2 pr-3 text-right">Readiness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {allocations.map((row) => {
                const { supplier, economics } = row.corridor;
                const whsPct =
                  economics.spotCostInr > 0
                    ? Math.round(((economics.spotCostInr - economics.wholesaleCostInr) / economics.spotCostInr) * 100)
                    : 0;
                // Deterministic 0–100 composite score from artifact fields
                const feedPts = supplier.mode === 'API' ? 28 : 18;
                const fillPts = (supplier.spotFillRatePct / 100) * 32;
                const latPts = Math.max(0, 20 - supplier.apiLatencyHours * 2.5);
                const cancelPts = Math.max(0, 20 - economics.expectedCancellationPct * 1.1);
                const score = Math.round(Math.min(100, feedPts + fillPts + latPts + cancelPts));

                return (
                  <tr
                    key={row.corridorId}
                    onClick={() => onInspectCorridor(row.corridorId)}
                    className="cursor-pointer hover:bg-[#F8FAFC]"
                  >
                    <td className="py-2 pl-3 pr-2">
                      <div className="font-medium text-[#0F172A]">{row.corridor.name}</div>
                      <div className="tabular-nums text-[10px] text-[#64748B]">
                        {row.corridorId} · {formatInr(economics.wholesaleCostInr)} vs {formatInr(economics.spotCostInr)}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <span
                        className={
                          supplier.mode === 'API'
                            ? 'rounded-[3px] border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-medium text-[#1D4ED8]'
                            : 'rounded-[3px] border border-[#E2E8F0] bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]'
                        }
                      >
                        {supplier.mode}
                      </span>
                    </td>
                    <td className="tabular-nums px-2 py-2 text-right">{supplier.apiLatencyHours.toFixed(1)}h</td>
                    <td className="tabular-nums px-2 py-2 text-right">{formatPct(supplier.spotFillRatePct, 1)}</td>
                    <td className="tabular-nums px-2 py-2 text-right">{formatPct(economics.expectedCancellationPct, 1)}</td>
                    <td className="tabular-nums px-2 py-2 text-right font-medium text-[#047857]">−{whsPct}%</td>
                    <td className="tabular-nums py-2 pl-2 pr-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-12 overflow-hidden rounded-full bg-[#E2E8F0]">
                          <span
                            className="block h-full"
                            style={{
                              width: `${score}%`,
                              backgroundColor: score >= 78 ? '#047857' : score >= 62 ? '#1D4ED8' : '#D97706',
                            }}
                          />
                        </span>
                        <span className="w-6 font-semibold text-[#0F172A]">{score}</span>
                      </div>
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
