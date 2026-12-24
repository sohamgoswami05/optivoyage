import { Sparkles, Trash2 } from 'lucide-react';
import {
  formatInr,
  formatPct,
  formatSignedPct,
  formatUnits,
} from '../engine/format';
import {
  STRESS_SHOCKS,
  type PinnedScenario,
} from './scenarios';

interface CompareViewProps {
  pinned: PinnedScenario[];
  onRemovePin: (id: string) => void;
  onClearPins: () => void;
  onLoadStarterCompare: () => void;
}

export function CompareView({
  pinned,
  onRemovePin,
  onClearPins,
  onLoadStarterCompare,
}: CompareViewProps) {
  if (pinned.length === 0) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center rounded-md border border-[#E2E8F0] bg-white px-6 py-16 text-center">
        <h2 className="text-[15px] font-semibold text-[#0F172A]">
          No Pinned Scenarios Yet
        </h2>
        <p className="mt-1 max-w-md text-[12px] text-[#64748B]">
          Click <strong>Pin</strong> in the top bar while exploring budgets, risk profiles, or stress shocks to compare up to 3 plans side-by-side.
        </p>
        <button
          type="button"
          onClick={onLoadStarterCompare}
          className="mt-4 inline-flex items-center gap-1.5 rounded border border-[#1D4ED8] bg-[#1D4ED8] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#1E40AF]"
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
          Load Starter Comparison (Balanced vs Conservative vs Festival Boom)
        </button>
      </section>
    );
  }

  const bestProfit = Math.max(...pinned.map((s) => s.plan.expectedNetProfitInr));
  const bestReturn = Math.max(...pinned.map((s) => s.plan.expectedReturnPct));
  const bestAvail = Math.max(...pinned.map((s) => s.plan.expectedAvailabilityPct));
  const lowestCvar = Math.min(...pinned.map((s) => s.plan.cvarPct));

  const shockLabel = (id: string) => STRESS_SHOCKS.find((x) => x.id === id)?.label ?? id;

  const corridorIds = pinned[0].plan.corridors.map((c) => c.corridorId);

  return (
    <div className="flex flex-1 flex-col gap-2">
      {/* Portfolio Summary Comparison */}
      <section className="overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-2">
          <h2 className="text-[12.5px] font-semibold text-[#0F172A]">
            Pinned Scenario Comparison ({pinned.length}/3)
          </h2>
          <button
            type="button"
            onClick={onClearPins}
            className="text-[11px] font-medium text-[#64748B] hover:text-[#B91C1C]"
          >
            Clear all
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="w-48 py-2 pl-3 pr-2">Metric</th>
                {pinned.map((sc) => (
                  <th key={sc.id} className="min-w-[200px] px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <span className="font-semibold text-[#0F172A] normal-case">{sc.label}</span>
                      <button
                        type="button"
                        onClick={() => onRemovePin(sc.id)}
                        title="Remove pinned scenario"
                        className="rounded p-0.5 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                      </button>
                    </div>
                    <div className="tabular-nums mt-0.5 text-[10px] font-normal normal-case text-[#64748B]">
                      {sc.policy.prebuySharePct}/{100 - sc.policy.prebuySharePct} · Cap{' '}
                      {sc.cvarCapPct.toFixed(1)}% · {shockLabel(sc.shockId)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              <tr>
                <td className="py-1.5 pl-3 pr-2 text-[#475569]">Max Budget</td>
                {pinned.map((sc) => (
                  <td key={sc.id} className="tabular-nums px-3 py-1.5 text-right font-medium text-[#0F172A]">
                    {formatInr(sc.budgetInr)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-1.5 pl-3 pr-2 text-[#475569]">Deployed Capital</td>
                {pinned.map((sc) => (
                  <td key={sc.id} className="tabular-nums px-3 py-1.5 text-right">
                    {formatInr(sc.plan.deployedCapitalInr)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-1.5 pl-3 pr-2 text-[#475569]">Unallocated Pre-Buy</td>
                {pinned.map((sc) => (
                  <td
                    key={sc.id}
                    className={
                      sc.plan.unallocatedPrebuyInr > 10_000
                        ? 'tabular-nums px-3 py-1.5 text-right font-medium text-[#92400E]'
                        : 'tabular-nums px-3 py-1.5 text-right text-[#64748B]'
                    }
                  >
                    {formatInr(sc.plan.unallocatedPrebuyInr)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-1.5 pl-3 pr-2 font-medium text-[#0F172A]">Expected Net Profit</td>
                {pinned.map((sc) => {
                  const isBest = Math.abs(sc.plan.expectedNetProfitInr - bestProfit) < 1;
                  return (
                    <td
                      key={sc.id}
                      className={
                        isBest
                          ? 'tabular-nums bg-[#ECFDF5] px-3 py-1.5 text-right font-semibold text-[#047857]'
                          : 'tabular-nums px-3 py-1.5 text-right font-semibold text-[#0F172A]'
                      }
                    >
                      {formatInr(sc.plan.expectedNetProfitInr)}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-1.5 pl-3 pr-2 font-medium text-[#0F172A]">Expected Return</td>
                {pinned.map((sc) => {
                  const isBest = Math.abs(sc.plan.expectedReturnPct - bestReturn) < 0.05;
                  return (
                    <td
                      key={sc.id}
                      className={
                        isBest
                          ? 'tabular-nums bg-[#ECFDF5] px-3 py-1.5 text-right font-semibold text-[#047857]'
                          : 'tabular-nums px-3 py-1.5 text-right font-medium text-[#0F172A]'
                      }
                    >
                      {formatSignedPct(sc.plan.expectedReturnPct, 1)}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-1.5 pl-3 pr-2 text-[#475569]">Bookable Availability</td>
                {pinned.map((sc) => {
                  const isBest = Math.abs(sc.plan.expectedAvailabilityPct - bestAvail) < 0.05;
                  return (
                    <td
                      key={sc.id}
                      className={
                        isBest
                          ? 'tabular-nums bg-[#EFF6FF] px-3 py-1.5 text-right font-semibold text-[#1D4ED8]'
                          : 'tabular-nums px-3 py-1.5 text-right'
                      }
                    >
                      {formatPct(sc.plan.expectedAvailabilityPct, 1)}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-1.5 pl-3 pr-2 text-[#475569]">95% Tail CVaR</td>
                {pinned.map((sc) => {
                  const isBest = Math.abs(sc.plan.cvarPct - lowestCvar) < 0.05;
                  return (
                    <td
                      key={sc.id}
                      className={
                        isBest
                          ? 'tabular-nums bg-[#ECFDF5] px-3 py-1.5 text-right font-semibold text-[#047857]'
                          : 'tabular-nums px-3 py-1.5 text-right'
                      }
                    >
                      {formatPct(sc.plan.cvarPct, 1)} ({formatInr(sc.plan.cvarAmountInr)})
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-Corridor Pre-Buy Delta Table */}
      <section className="overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
        <div className="border-b border-[#E2E8F0] px-3 py-1.5">
          <h3 className="text-[12px] font-semibold text-[#0F172A]">
            Per-Corridor Pre-Buy Units &amp; Quote Diff (vs. First Pinned Plan)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="py-1.5 pl-3 pr-2">Corridor</th>
                {pinned.map((sc) => (
                  <th key={sc.id} className="px-3 py-1.5 text-right">
                    {sc.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {corridorIds.map((cid) => {
                const baseRow = pinned[0].plan.corridors.find((c) => c.corridorId === cid);
                if (!baseRow) return null;
                return (
                  <tr key={cid}>
                    <td className="py-1.5 pl-3 pr-2">
                      <span className="font-medium text-[#0F172A]">{baseRow.corridor.name}</span>
                      <span className="tabular-nums ml-1.5 text-[10px] text-[#64748B]">{cid}</span>
                    </td>
                    {pinned.map((sc, idx) => {
                      const row = sc.plan.corridors.find((c) => c.corridorId === cid);
                      if (!row) return <td key={sc.id} />;
                      const dq = idx === 0 ? 0 : row.prebuyUnits - baseRow.prebuyUnits;
                      return (
                        <td key={sc.id} className="tabular-nums px-3 py-1.5 text-right">
                          <span className="font-semibold text-[#0F172A]">
                            {formatUnits(row.prebuyUnits)}u
                          </span>
                          {idx > 0 && dq !== 0 && (
                            <span
                              className={
                                dq > 0
                                  ? 'ml-1 text-[10px] font-medium text-[#047857]'
                                  : 'ml-1 text-[10px] font-medium text-[#B91C1C]'
                              }
                            >
                              ({dq > 0 ? '+' : ''}
                              {dq})
                            </span>
                          )}
                          <span className="ml-2 text-[10px] text-[#64748B]">
                            {formatInr(row.recommendedPriceInr)}
                          </span>
                        </td>
                      );
                    })}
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
