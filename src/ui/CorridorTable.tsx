import { Building2, Plane } from 'lucide-react';
import {
  formatInr,
  formatPct,
  formatSignedPct,
  formatUnits,
} from '../engine/format';
import type { CorridorAllocation } from '../engine/types';
import { formatShortDate } from './analytics';

interface CorridorTableProps {
  allocations: CorridorAllocation[];
  selectedCorridorId: string;
  cvarCapPct: number;
  prebuySharePct: number;
  onSelectCorridor: (corridorId: string) => void;
}

const UPPER_PRICE_CAP_PCT = 14.95;

export function CorridorTable({
  allocations,
  selectedCorridorId,
  cvarCapPct,
  prebuySharePct,
  onSelectCorridor,
}: CorridorTableProps) {
  const spotSharePct = 100 - prebuySharePct;

  return (
    <section
      aria-label="Corridor allocation table"
      className="flex min-w-0 flex-col overflow-hidden rounded-md border border-[#E2E8F0] bg-white"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-3 py-1.5">
        <h2 className="whitespace-nowrap text-[12.5px] font-semibold text-[#0F172A]">
          Corridor Allocation Plan
          <span className="tabular-nums ml-1.5 font-normal text-[#64748B]">
            — {allocations.length} corridors
          </span>
        </h2>
        <span className="hidden whitespace-nowrap text-[10.5px] font-normal text-[#64748B] sm:inline">
          Inspecting {selectedCorridorId} · Click any row to switch
        </span>
      </div>

      <div className="flex-1 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
              <th className="py-1.5 pl-3 pr-2">Corridor</th>
              <th className="px-2 py-1.5">Bucket</th>
              <th className="px-2 py-1.5 text-right leading-tight">
                <span className="whitespace-nowrap">Pre-Buy</span>
                <br />
                Qty
              </th>
              <th className="whitespace-nowrap px-2 py-1.5 text-right">Rec. Price</th>
              <th className="px-2 py-1.5 text-right leading-tight">
                <span className="whitespace-nowrap">Spot Cap</span>
                <br />/ Sold
              </th>
              <th className="px-2 py-1.5 text-right leading-tight">
                <span className="whitespace-nowrap">Net Profit</span>
                <br />/ Ret.
              </th>
              <th className="whitespace-nowrap px-2 py-1.5 text-right">Avail.</th>
              <th className="px-2 py-1.5 pl-2 pr-3 text-right leading-tight">
                <span className="whitespace-nowrap">Buy</span>
                <br />
                Window
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {allocations.map((row) => {
              const isSelected = row.corridorId === selectedCorridorId;
              const isSurge = row.corridor.bucket === 'Event Surge';
              const isFlight = row.corridor.inventoryType === 'flight_block';
              const isAtUpperPriceCap = row.priceDeltaPct >= UPPER_PRICE_CAP_PCT;
              const isAtLowerPriceCap = row.priceDeltaPct <= -11.95;

              return (
                <tr
                  key={row.corridorId}
                  onClick={() => onSelectCorridor(row.corridorId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCorridor(row.corridorId);
                    }
                  }}
                  tabIndex={0}
                  aria-selected={isSelected}
                  className={
                    isSelected
                      ? 'cursor-pointer bg-[#EFF6FF] transition-colors focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-[-2px]'
                      : 'cursor-pointer bg-white transition-colors hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-[-2px]'
                  }
                >
                  {/* Corridor */}
                  <td
                    className={
                      isSelected
                        ? 'border-l-2 border-l-[#1D4ED8] py-1.5 pl-2.5 pr-2'
                        : 'border-l-2 border-l-transparent py-1.5 pl-2.5 pr-2'
                    }
                  >
                    <div className="flex items-center gap-1.5">
                      {isFlight ? (
                        <Plane className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.6} />
                      ) : (
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.6} />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-[11.5px] font-medium text-[#0F172A] xl:text-[12px]">
                          {row.corridor.name}
                        </div>
                        <div className="tabular-nums truncate text-[10px] font-normal text-[#64748B]">
                          {row.corridorId} · {isFlight ? 'Flight Block' : 'Hotel'} ·{' '}
                          {row.corridor.supplier.mode}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Bucket */}
                  <td className="whitespace-nowrap px-2 py-1.5">
                    {isSurge ? (
                      <span className="inline-block rounded-[3px] border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-medium text-[#92400E]">
                        Event Surge
                      </span>
                    ) : (
                      <span className="text-[10.5px] font-normal text-[#64748B]">Core</span>
                    )}
                  </td>

                  {/* Pre-Buy Qty */}
                  <td className="tabular-nums whitespace-nowrap px-2 py-1.5 text-right">
                    <div className="text-[11.5px] font-semibold text-[#0F172A] xl:text-[12px]">
                      {formatUnits(row.prebuyUnits)}
                    </div>
                    <div className="text-[10px] font-normal text-[#64748B]">
                      of {formatUnits(row.corridor.capacityUnits)}
                    </div>
                  </td>

                  {/* Recommended Price + Delta */}
                  <td className="tabular-nums whitespace-nowrap px-2 py-1.5 text-right">
                    <div className="text-[11.5px] font-medium text-[#0F172A] xl:text-[12px]">
                      {formatInr(row.recommendedPriceInr)}
                    </div>
                    <div className="mt-0.5 text-[10px] leading-none">
                      {isAtUpperPriceCap || isAtLowerPriceCap ? (
                        <span
                          className="font-medium text-[#92400E]"
                          title="Price reached the guardrail boundary"
                        >
                          {formatSignedPct(row.priceDeltaPct, 1)} cap
                        </span>
                      ) : (
                        <span
                          className="font-medium text-[#1D4ED8]"
                          title="Interior optimal price strictly inside guardrail bounds"
                        >
                          {formatSignedPct(row.priceDeltaPct, 1)}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Spot Cap / Exp. Sold */}
                  <td className="tabular-nums whitespace-nowrap px-2 py-1.5 text-right">
                    <div className="text-[11.5px] font-medium text-[#0F172A] xl:text-[12px]">
                      {formatUnits(row.spotCapacityUnits)}
                    </div>
                    <div className="text-[10px] font-normal text-[#64748B]">
                      exp. {formatUnits(row.expectedSpotSoldUnits, 1)}
                    </div>
                  </td>

                  {/* Net Profit + Return % */}
                  <td className="tabular-nums whitespace-nowrap px-2 py-1.5 text-right">
                    <div
                      className={
                        row.expectedNetProfitInr >= 0
                          ? 'text-[11.5px] font-semibold text-[#047857] xl:text-[12px]'
                          : 'text-[11.5px] font-semibold text-[#B91C1C] xl:text-[12px]'
                      }
                    >
                      {formatInr(row.expectedNetProfitInr)}
                    </div>
                    <div
                      className={
                        row.expectedReturnPct >= 0
                          ? 'text-[10px] font-normal text-[#047857]'
                          : 'text-[10px] font-normal text-[#B91C1C]'
                      }
                    >
                      {formatSignedPct(row.expectedReturnPct, 1)}
                    </div>
                  </td>

                  {/* Availability % */}
                  <td className="tabular-nums whitespace-nowrap px-2 py-1.5 text-right">
                    <span className="text-[11.5px] font-medium text-[#0F172A] xl:text-[12px]">
                      {formatPct(row.expectedAvailabilityPct, 1)}
                    </span>
                  </td>

                  {/* Buy Window */}
                  <td className="tabular-nums whitespace-nowrap py-1.5 pl-2 pr-3 text-right">
                    <div className="whitespace-nowrap text-[11.5px] font-medium text-[#0F172A] xl:text-[12px]">
                      Order {formatShortDate(row.recommendedBuyWindow.latestOrderDate)}
                    </div>
                    <div className="text-[10px] font-normal text-[#64748B]">
                      {row.prebuyUnits === 0
                        ? `${row.recommendedBuyWindow.daysBeforeTravel}d spot`
                        : `${row.recommendedBuyWindow.daysBeforeTravel}d lead`}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="overflow-hidden text-ellipsis whitespace-nowrap border-t border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-[10px] font-normal text-[#475569]">
        Return = Net Profit ÷ (Pre-Buy + Exp. Spot) · {prebuySharePct}/
        {spotSharePct} policy cap · CVaR cap {formatPct(cvarCapPct, 1)} · Event Surge: event_intensity ≥ 0.6
      </div>
    </section>
  );
}
