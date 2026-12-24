import {
  formatInr,
  formatInrCompact,
  formatPct,
  formatSignedPct,
  formatUnits,
} from '../engine/format';
import type { Artifacts, CorridorAllocation, PlanResult } from '../engine/types';
import type { PnlHistogramData, PriceCurvePoint } from './analytics';

/** Format axis tick using a single consistent unit scale across the whole axis. */
function formatAxisValue(value: number, useLakhs: boolean): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (useLakhs) {
    return `${sign}₹${(abs / 100_000).toFixed(2)}L`;
  }
  return `${sign}₹${(abs / 1_000).toFixed(1)}k`;
}

interface DemandBandChartProps {
  allocation: CorridorAllocation;
}

export function DemandBandChart({ allocation }: DemandBandChartProps) {
  const { corridor, prebuyUnits, spotCapacityUnits } = allocation;
  const { q10, q50, q90 } = corridor.forecast;
  const capacity = corridor.capacityUnits;
  const totalCovered = prebuyUnits + spotCapacityUnits;

  const maxDomain = Math.max(capacity, q90, totalCovered, 1) * 1.06;
  const width = 260;
  const height = 114;
  const padL = 10;
  const padR = 10;
  const plotW = width - padL - padR;
  const xOf = (val: number) => padL + Math.min(1, Math.max(0, val / maxDomain)) * plotW;

  const barY = 44;
  const barH = 20;

  return (
    <div className="flex flex-col rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="truncate whitespace-nowrap text-[11px] font-semibold text-[#0F172A]">
          Demand vs Allocation
        </h3>
        <span className="tabular-nums shrink-0 whitespace-nowrap text-[9.5px] font-medium text-[#64748B]">
          Cap {formatUnits(capacity)} units
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[112px] w-full"
        role="img"
        aria-label={`Demand forecast P10 to P90 versus capacity and pre-buy allocation for ${corridor.name}`}
      >
        {/* Capacity bar */}
        <rect
          x={xOf(0)}
          y={barY}
          width={Math.max(2, xOf(capacity) - xOf(0))}
          height={barH}
          rx={2}
          fill="#E2E8F0"
        />

        {/* P10-P90 forecast band */}
        <rect
          x={xOf(q10)}
          y={barY + 3}
          width={Math.max(3, xOf(q90) - xOf(q10))}
          height={barH - 6}
          rx={2}
          fill="#93C5FD"
          stroke="#1D4ED8"
          strokeWidth={1}
        />

        {/* P50 median marker */}
        <line
          x1={xOf(q50)}
          y1={barY}
          x2={xOf(q50)}
          y2={barY + barH}
          stroke="#1E3A8A"
          strokeWidth={2}
        />

        {/* Pre-buy marker */}
        <line
          x1={xOf(prebuyUnits)}
          y1={barY - 14}
          x2={xOf(prebuyUnits)}
          y2={barY + barH + 10}
          stroke="#047857"
          strokeWidth={2}
        />
        <text
          x={Math.min(width - 42, Math.max(padL, xOf(prebuyUnits) - 20))}
          y={barY - 18}
          fontSize="8.8"
          fontWeight="600"
          fill="#047857"
          className="tabular-nums"
        >
          PB {formatUnits(prebuyUnits)}
        </text>

        {/* Pre-buy + Spot Cap marker */}
        <line
          x1={xOf(totalCovered)}
          y1={barY - 6}
          x2={xOf(totalCovered)}
          y2={barY + barH + 12}
          stroke="#1D4ED8"
          strokeWidth={1.5}
          strokeDasharray="3 2"
        />
        <text
          x={Math.min(width - 62, Math.max(padL, xOf(totalCovered) - 34))}
          y={barY + barH + 22}
          fontSize="8.3"
          fontWeight="600"
          fill="#1D4ED8"
          className="tabular-nums"
        >
          +Spot {formatUnits(totalCovered)}
        </text>

        {/* X-axis baseline & ticks */}
        <line x1={padL} y1={92} x2={width - padR} y2={92} stroke="#CBD5E1" strokeWidth={1} />
        <text x={padL} y={106} fontSize="8" fill="#64748B" className="tabular-nums">
          0
        </text>
        <text
          x={width / 2}
          y={106}
          fontSize="7.8"
          textAnchor="middle"
          fill="#64748B"
          className="tabular-nums"
        >
          P10 {formatUnits(q10)} · P50 {formatUnits(q50)} · P90 {formatUnits(q90)}
        </text>
        <text
          x={width - padR}
          y={106}
          fontSize="8"
          textAnchor="end"
          fill="#64748B"
          className="tabular-nums"
        >
          {formatUnits(Math.round(maxDomain))}
        </text>
      </svg>

      <div className="mt-1 flex items-center justify-between text-[9.5px] font-normal text-[#475569]">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2 w-2 rounded-[2px] border border-[#1D4ED8] bg-[#93C5FD]" />
          P10–P90 Band
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2 w-0.5 bg-[#047857]" />
          Pre-Buy
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-0.5 w-2.5 border-t border-dashed border-[#1D4ED8]" />
          Pre-Buy+Spot
        </span>
      </div>
    </div>
  );
}

interface PriceElasticityChartProps {
  points: PriceCurvePoint[];
  corridorName: string;
  referencePriceInr: number;
}

export function PriceElasticityChart({
  points,
  corridorName,
  referencePriceInr,
}: PriceElasticityChartProps) {
  const width = 260;
  const height = 114;
  const padL = 42;
  const padR = 10;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const profits = points.map((p) => p.meanProfitInr);
  const rawMin = Math.min(...profits);
  const rawMax = Math.max(...profits);
  const span = Math.max(rawMax - rawMin, 1);
  const yMin = rawMin - span * 0.14;
  const yMax = rawMax + span * 0.18;

  // Consistent unit scale across BOTH Y-axis ticks (both lakhs or both ₹k).
  const useLakhs = Math.max(Math.abs(yMax), Math.abs(yMin)) >= 100_000;

  const xOf = (idx: number) =>
    padL + (points.length > 1 ? (idx / (points.length - 1)) * plotW : plotW / 2);
  const yOf = (val: number) => padT + (1 - (val - yMin) / (yMax - yMin)) * plotH;

  const polyline = points
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.meanProfitInr).toFixed(1)}`)
    .join(' ');

  const refIdx = points.findIndex((p) => p.isReference);
  const recIdx = points.findIndex((p) => p.isRecommended);
  const recPoint = recIdx >= 0 ? points[recIdx] : null;

  return (
    <div className="flex flex-col rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="truncate whitespace-nowrap text-[11px] font-semibold text-[#0F172A]">
          Price Elasticity &amp; Profit
        </h3>
        <span className="tabular-nums shrink-0 whitespace-nowrap text-[9.5px] font-medium text-[#64748B]">
          Ref {formatInr(referencePriceInr)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[112px] w-full"
        role="img"
        aria-label={`Expected net profit across candidate prices for ${corridorName}`}
      >
        {/* Subtle grid lines */}
        <line x1={padL} y1={padT} x2={width - padR} y2={padT} stroke="#E2E8F0" strokeWidth={0.8} />
        <line
          x1={padL}
          y1={padT + plotH / 2}
          x2={width - padR}
          y2={padT + plotH / 2}
          stroke="#E2E8F0"
          strokeWidth={0.8}
        />
        <line
          x1={padL}
          y1={padT + plotH}
          x2={width - padR}
          y2={padT + plotH}
          stroke="#CBD5E1"
          strokeWidth={1}
        />

        {/* Y labels (identical unit scale) */}
        <text
          x={padL - 4}
          y={padT + 4}
          fontSize="8"
          textAnchor="end"
          fill="#64748B"
          className="tabular-nums"
        >
          {formatAxisValue(yMax, useLakhs)}
        </text>
        <text
          x={padL - 4}
          y={padT + plotH}
          fontSize="8"
          textAnchor="end"
          fill="#64748B"
          className="tabular-nums"
        >
          {formatAxisValue(yMin, useLakhs)}
        </text>

        {/* Reference price vertical dashed line */}
        {refIdx >= 0 && (
          <line
            x1={xOf(refIdx)}
            y1={padT}
            x2={xOf(refIdx)}
            y2={padT + plotH}
            stroke="#64748B"
            strokeWidth={1}
            strokeDasharray="3 2"
          />
        )}

        {/* Curve */}
        <polyline
          fill="none"
          stroke="#1D4ED8"
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />

        {/* Candidate dots */}
        {points.map((p, i) => (
          <circle
            key={p.factor}
            cx={xOf(i)}
            cy={yOf(p.meanProfitInr)}
            r={p.isRecommended ? 4 : 2}
            fill={p.isRecommended ? '#047857' : '#FFFFFF'}
            stroke={p.isRecommended ? '#FFFFFF' : '#1D4ED8'}
            strokeWidth={p.isRecommended ? 1.5 : 1.1}
          />
        ))}

        {/* Active price annotation */}
        {recPoint && recIdx >= 0 && (
          <text
            x={Math.min(width - 4, Math.max(padL + 26, xOf(recIdx)))}
            y={Math.max(10, yOf(recPoint.meanProfitInr) - 7)}
            fontSize="8.3"
            fontWeight="600"
            textAnchor={recIdx >= points.length - 2 ? 'end' : 'middle'}
            fill="#047857"
            className="tabular-nums"
          >
            {formatSignedPct(recPoint.deltaPct, 0)} · {formatAxisValue(recPoint.meanProfitInr, useLakhs)}
          </text>
        )}

        {/* X labels */}
        <text x={padL} y={height - 6} fontSize="8" fill="#64748B" className="tabular-nums">
          -12%
        </text>
        {refIdx >= 0 && (
          <text
            x={xOf(refIdx)}
            y={height - 6}
            fontSize="8"
            textAnchor="middle"
            fill="#64748B"
            className="tabular-nums"
          >
            0%
          </text>
        )}
        <text
          x={width - padR}
          y={height - 6}
          fontSize="8"
          textAnchor="end"
          fill="#64748B"
          className="tabular-nums"
        >
          +15%
        </text>
      </svg>

      <div className="mt-1 flex items-center justify-between text-[9.5px] font-normal text-[#475569]">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2 w-2 rounded-full bg-[#047857]" />
          Recommended
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-0.5 w-2.5 border-t border-dashed border-[#64748B]" />
          Ref Price (0%)
        </span>
        <span className="tabular-nums whitespace-nowrap">Step 3%</span>
      </div>
    </div>
  );
}

interface PnlHistogramChartProps {
  histogram: PnlHistogramData;
  plan: PlanResult;
  cvarCapPct: number;
}

export function PnlHistogramChart({
  histogram,
  plan,
  cvarCapPct,
}: PnlHistogramChartProps) {
  const width = 260;
  const height = 114;
  const padL = 10;
  const padR = 10;
  const padT = 16;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const span = Math.max(histogram.maxValue - histogram.minValue, 1);
  const xOf = (val: number) => padL + ((val - histogram.minValue) / span) * plotW;
  const binW = plotW / histogram.bins.length;
  const capX = xOf(histogram.capLineValue);
  const zeroInView = histogram.minValue < 0 && histogram.maxValue > 0;
  const zeroX = xOf(0);

  return (
    <div className="flex flex-col rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="truncate whitespace-nowrap text-[11px] font-semibold text-[#0F172A]">
          Portfolio P&amp;L &amp; CVaR
        </h3>
        <span className="tabular-nums shrink-0 whitespace-nowrap text-[9.5px] font-semibold text-[#B91C1C]">
          {formatPct(plan.cvarPct, 1)} / {formatPct(cvarCapPct, 1)} cap
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[112px] w-full"
        role="img"
        aria-label="5,000-path portfolio P&L distribution with worst 5 percent tail shaded and CVaR cap line"
      >
        {/* Zero line */}
        {zeroInView && (
          <line
            x1={zeroX}
            y1={padT}
            x2={zeroX}
            y2={padT + plotH}
            stroke="#94A3B8"
            strokeWidth={0.9}
          />
        )}

        {/* Histogram bars */}
        {histogram.bins.map((bin, idx) => {
          const h = (bin.count / histogram.maxCount) * (plotH - 2);
          const x = padL + idx * binW;
          const y = padT + plotH - h;
          return (
            <rect
              key={idx}
              x={x + 0.5}
              y={y}
              width={Math.max(1, binW - 1)}
              height={Math.max(0, h)}
              fill={bin.isTail ? '#FCA5A5' : '#BFDBFE'}
              stroke={bin.isTail ? '#B91C1C' : '#3B82F6'}
              strokeWidth={0.4}
            />
          );
        })}

        {/* Baseline */}
        <line
          x1={padL}
          y1={padT + plotH}
          x2={width - padR}
          y2={padT + plotH}
          stroke="#CBD5E1"
          strokeWidth={1}
        />

        {/* CVaR Cap vertical dashed line */}
        <line
          x1={capX}
          y1={padT - 2}
          x2={capX}
          y2={padT + plotH}
          stroke="#B91C1C"
          strokeWidth={1.6}
          strokeDasharray="3 2"
        />
        <text
          x={Math.min(width - 52, Math.max(padL, capX + 3))}
          y={11}
          fontSize="8.3"
          fontWeight="600"
          fill="#B91C1C"
          className="tabular-nums"
        >
          Cap -{formatPct(cvarCapPct, 1)}
        </text>

        {/* X ticks cleanly below the baseline */}
        <text x={padL} y={height - 6} fontSize="8" fill="#64748B" className="tabular-nums">
          {formatInrCompact(histogram.minValue)}
        </text>
        <text
          x={width / 2}
          y={height - 6}
          fontSize="8"
          textAnchor="middle"
          fill="#64748B"
          className="tabular-nums"
        >
          Med {formatInrCompact(histogram.median)}
        </text>
        <text
          x={width - padR}
          y={height - 6}
          fontSize="8"
          textAnchor="end"
          fill="#64748B"
          className="tabular-nums"
        >
          {formatInrCompact(histogram.maxValue)}
        </text>
      </svg>

      <div className="mt-1 flex items-center justify-between text-[9.5px] font-normal text-[#475569]">
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="inline-block h-2 w-2 rounded-[2px] border border-[#B91C1C] bg-[#FCA5A5]" />
          Worst 5% Tail
        </span>
        <span className="tabular-nums whitespace-nowrap">VaR {formatPct(plan.varPct, 1)}</span>
        <span className="tabular-nums whitespace-nowrap">
          Loss {formatInrCompact(plan.cvarAmountInr)}
        </span>
      </div>
    </div>
  );
}

interface LiquidationWaterfallChartProps {
  allocation: CorridorAllocation;
  artifact: Artifacts;
  stageWeights: number[];
  effectiveRecoveryPct: number;
}

const STAGE_COLORS = ['#1D4ED8', '#60A5FA', '#D97706', '#CBD5E1'] as const;
const STAGE_TEXT = ['#FFFFFF', '#0F172A', '#FFFFFF', '#334155'] as const;

export function LiquidationWaterfallChart({
  allocation,
  artifact,
  stageWeights,
  effectiveRecoveryPct,
}: LiquidationWaterfallChartProps) {
  const stages = artifact.waterfall;
  const barW = 240;
  const barX = 10;
  const barY = 18;
  const barH = 22;

  let cursorX = barX;
  const segments = stages.map((stage, idx) => {
    const share = stageWeights[idx] ?? 0;
    const segW = share * barW;
    const x = cursorX;
    cursorX += segW;
    const units = allocation.waterfall[idx]?.units ?? 0;
    return {
      stage,
      share,
      x,
      segW,
      units,
      color: STAGE_COLORS[idx] ?? '#94A3B8',
      textColor: STAGE_TEXT[idx] ?? '#0F172A',
    };
  });

  return (
    <div className="flex flex-col rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="truncate whitespace-nowrap text-[11px] font-semibold text-[#0F172A]">
          4-Stage Liquidation
        </h3>
        <span className="tabular-nums shrink-0 whitespace-nowrap text-[9.5px] font-semibold text-[#047857]">
          Recovery {formatPct(effectiveRecoveryPct, 1)}
        </span>
      </div>

      <svg
        viewBox="0 0 260 44"
        className="h-[42px] w-full"
        role="img"
        aria-label="4-stage liquidation waterfall stacked bar showing recovery rates"
      >
        <text x={10} y={11} fontSize="8.3" fill="#475569" className="tabular-nums">
          Exp. leftover: {formatUnits(allocation.expectedLeftoverUnits, 1)} units (
          {formatInrCompact(allocation.expectedLiquidationRecoveryInr)} recovered)
        </text>
        {segments.map((seg) => (
          <g key={seg.stage.stage}>
            <rect
              x={seg.x}
              y={barY}
              width={Math.max(1, seg.segW)}
              height={barH}
              fill={seg.color}
              stroke="#FFFFFF"
              strokeWidth={1}
            />
            {seg.segW >= 34 && (
              <text
                x={seg.x + seg.segW / 2}
                y={barY + 14}
                fontSize="8.5"
                fontWeight="600"
                textAnchor="middle"
                fill={seg.textColor}
                className="tabular-nums"
              >
                {Math.round(seg.stage.realizationPctOfCost * 100)}%
              </text>
            )}
          </g>
        ))}
      </svg>

      {/* Clean 1-column 4-row breakdown so every stage label reads in full */}
      <div className="mt-1 divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
        {segments.map((seg) => (
          <div
            key={seg.stage.stage}
            className="flex items-center justify-between gap-2 py-0.5 text-[10px]"
          >
            <span className="inline-flex min-w-0 items-center gap-1.5 text-[#334155]">
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: seg.color }}
              />
              <span className="whitespace-nowrap font-normal">{seg.stage.name}</span>
            </span>
            <span className="tabular-nums shrink-0 whitespace-nowrap font-medium text-[#0F172A]">
              {Math.round(seg.stage.realizationPctOfCost * 100)}% ·{' '}
              {formatUnits(seg.units, 1)}u
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
