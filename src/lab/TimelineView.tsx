import { Building2, Plane } from 'lucide-react';
import { formatInr, formatUnits } from '../engine/format';
import type { CorridorAllocation } from '../engine/types';
import { formatShortDate } from '../ui/analytics';

interface TimelineViewProps {
  allocations: CorridorAllocation[];
  horizonStart: string;
  horizonEnd: string;
  onInspectCorridor: (corridorId: string) => void;
}

const TIMELINE_START_MS = Date.UTC(2026, 11, 20); // Dec 20, 2026
const TIMELINE_END_MS = Date.UTC(2027, 1, 8);    // Feb 8, 2027
const TOTAL_SPAN_DAYS = (TIMELINE_END_MS - TIMELINE_START_MS) / 86_400_000;
const REF_TODAY_MS = Date.UTC(2026, 11, 24);      // Dec 24, 2026

function toUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function pctOf(iso: string): number {
  return Math.min(100, Math.max(0, ((toUtcMs(iso) - TIMELINE_START_MS) / 86_400_000 / TOTAL_SPAN_DAYS) * 100));
}

const TICKS = [
  { iso: '2026-12-20', label: 'Dec 20' },
  { iso: '2026-12-27', label: 'Dec 27' },
  { iso: '2027-01-03', label: 'Jan 3' },
  { iso: '2027-01-10', label: 'Jan 10' },
  { iso: '2027-01-17', label: 'Jan 17' },
  { iso: '2027-01-24', label: 'Jan 24' },
  { iso: '2027-02-01', label: 'Feb 1 (Travel)' },
];

export function TimelineView({
  allocations,
  horizonStart,
  horizonEnd,
  onInspectCorridor,
}: TimelineViewProps) {
  const sorted = [...allocations].sort((a, b) =>
    a.recommendedBuyWindow.latestOrderDate.localeCompare(b.recommendedBuyWindow.latestOrderDate),
  );

  const todayPct = ((REF_TODAY_MS - TIMELINE_START_MS) / 86_400_000 / TOTAL_SPAN_DAYS) * 100;
  const travelLeftPct = pctOf(horizonStart);
  const travelWidthPct = Math.max(2, pctOf(horizonEnd) - travelLeftPct + (1 / TOTAL_SPAN_DAYS) * 100);

  let urgentSpend = 0;
  let upcomingSpend = 0;
  let scheduledSpend = 0;
  for (const row of sorted) {
    const daysAway = Math.round((toUtcMs(row.recommendedBuyWindow.latestOrderDate) - REF_TODAY_MS) / 86_400_000);
    if (daysAway <= 7) urgentSpend += row.prebuySpendInr;
    else if (daysAway <= 14) upcomingSpend += row.prebuySpendInr;
    else scheduledSpend += row.prebuySpendInr;
  }

  return (
    <div className="flex flex-1 flex-col gap-2">
      {/* Urgency Capital Summary */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#92400E]">
            Immediate Action (≤ 7d from Dec 24)
          </p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#0F172A]">
            {formatInr(urgentSpend)}
          </p>
        </div>
        <div className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
            Upcoming Window (8–14d)
          </p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#0F172A]">
            {formatInr(upcomingSpend)}
          </p>
        </div>
        <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Scheduled (15d+ out)
          </p>
          <p className="tabular-nums mt-0.5 text-[18px] font-semibold text-[#0F172A]">
            {formatInr(scheduledSpend)}
          </p>
        </div>
      </div>

      {/* Gantt Calendar */}
      <section className="flex flex-1 flex-col overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-2">
          <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
            Pre-Buy Execution Timeline (Dec 20, 2026 → Feb 7, 2027)
          </h2>
          <span className="text-[10.5px] text-[#64748B]">
            Sorted by earliest order deadline · Click any row to open in Desk
          </span>
        </div>

        {/* Axis Row */}
        <div className="grid grid-cols-[240px_minmax(0,1fr)_120px] items-center border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
          <div>Corridor &amp; Supplier</div>
          <div className="relative h-4">
            {TICKS.map((tick) => (
              <span
                key={tick.iso}
                className="tabular-nums absolute top-0 -translate-x-1/2 whitespace-nowrap text-[9.5px] font-medium text-[#64748B]"
                style={{ left: `${pctOf(tick.iso)}%` }}
              >
                {tick.label}
              </span>
            ))}
          </div>
          <div className="text-right">Pre-Buy Spend</div>
        </div>

        {/* Corridor Gantt Rows */}
        <div className="divide-y divide-[#E2E8F0]">
          {sorted.map((row) => {
            const isSurge = row.corridor.bucket === 'Event Surge';
            const isFlight = row.corridor.inventoryType === 'flight_block';
            const orderPct = pctOf(row.recommendedBuyWindow.latestOrderDate);
            const leadBarWidth = Math.max(2, travelLeftPct - orderPct);
            const daysAway = Math.round(
              (toUtcMs(row.recommendedBuyWindow.latestOrderDate) - REF_TODAY_MS) / 86_400_000,
            );

            return (
              <div
                key={row.corridorId}
                onClick={() => onInspectCorridor(row.corridorId)}
                className="grid cursor-pointer grid-cols-[240px_minmax(0,1fr)_120px] items-center px-3 py-2.5 transition-colors hover:bg-[#F8FAFC]"
              >
                <div className="flex min-w-0 items-center gap-2 pr-2">
                  {isFlight ? (
                    <Plane className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.6} />
                  ) : (
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.6} />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[11.5px] font-medium text-[#0F172A]">
                        {row.corridor.name}
                      </span>
                      {isSurge && (
                        <span className="rounded-[2px] border border-[#FDE68A] bg-[#FFFBEB] px-1 text-[9px] font-medium text-[#92400E]">
                          Surge
                        </span>
                      )}
                    </div>
                    <p className="tabular-nums text-[10px] text-[#64748B]">
                      {row.corridorId} · {row.corridor.supplier.mode} · Order{' '}
                      {formatShortDate(row.recommendedBuyWindow.latestOrderDate)} ({row.recommendedBuyWindow.daysBeforeTravel}d lead)
                    </p>
                  </div>
                </div>

                {/* Timeline track */}
                <div className="relative h-6 rounded bg-[#F8FAFC]">
                  {/* Today reference line */}
                  <div
                    className="absolute top-0 bottom-0 w-px bg-[#B91C1C]/60"
                    style={{ left: `${todayPct}%` }}
                    title="Reference date: Dec 24, 2026"
                  />
                  {/* Travel horizon band */}
                  <div
                    className="absolute top-0 bottom-0 rounded-r bg-[#DBEAFE]/70 border-l border-[#1D4ED8]/40"
                    style={{ left: `${travelLeftPct}%`, width: `${travelWidthPct}%` }}
                    title={`Travel horizon: ${horizonStart} to ${horizonEnd}`}
                  />
                  {/* Lead time bar */}
                  <div
                    className={
                      isSurge
                        ? 'absolute top-2 h-2 rounded-l bg-[#D97706]'
                        : 'absolute top-2 h-2 rounded-l bg-[#1D4ED8]'
                    }
                    style={{ left: `${orderPct}%`, width: `${leadBarWidth}%` }}
                  />
                  {/* Order deadline marker dot */}
                  <div
                    className={
                      daysAway <= 7
                        ? 'absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-[#B91C1C]'
                        : isSurge
                          ? 'absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-[#92400E]'
                          : 'absolute top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-[#1D4ED8]'
                    }
                    style={{ left: `${orderPct}%` }}
                    title={`Order deadline: ${row.recommendedBuyWindow.latestOrderDate} (${daysAway}d away)`}
                  />
                </div>

                <div className="tabular-nums text-right">
                  <div className="text-[11.5px] font-semibold text-[#0F172A]">
                    {formatInr(row.prebuySpendInr)}
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    {formatUnits(row.prebuyUnits)} units
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[10px] text-[#475569]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#B91C1C]" />
            Urgent (≤7d from Dec 24)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#92400E]" />
            Event Surge
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1D4ED8]" />
            Core Pre-Buy
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-4 rounded-sm bg-[#DBEAFE] border border-[#1D4ED8]/40" />
            Travel Horizon ({horizonStart} – {horizonEnd})
          </span>
        </div>
      </section>
    </div>
  );
}
