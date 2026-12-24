import {
  formatInr,
  formatInrCompact,
  formatPct,
  formatSignedPct,
  formatUnits,
} from '../engine/format';
import type { Artifacts, PlanResult } from '../engine/types';
import { formatHorizonRange } from './analytics';

interface KpiStripProps {
  plan: PlanResult;
  artifact: Artifacts;
}

const UNALLOCATED_THRESHOLD_INR = 10_000;

export function KpiStrip({ plan, artifact }: KpiStripProps) {
  const prebuySharePct = Math.round(artifact.plan.prebuyShare * 100);
  const spotSharePct = 100 - prebuySharePct;
  const cvarCapPct = artifact.plan.cvarCapPct;
  const isNearOrAtCap = plan.cvarPct >= cvarCapPct - 0.5;
  const showUnallocated = plan.unallocatedPrebuyInr > UNALLOCATED_THRESHOLD_INR;

  return (
    <section
      aria-label="Portfolio KPI summary"
      className="grid grid-cols-2 divide-y divide-[#E2E8F0] overflow-hidden rounded-md border border-[#E2E8F0] bg-white md:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0"
    >
      {/* 1. Budget & Policy Cap (Input) */}
      <article className="min-w-0 bg-[#F8FAFC]/70 px-3 py-2">
        <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
          Budget &amp; Policy Cap
        </p>
        <p className="tabular-nums mt-0.5 truncate text-[17px] font-semibold leading-tight text-[#0F172A] xl:text-[19px]">
          {formatInr(plan.budgetInr)}
        </p>
        <p className="tabular-nums mt-1 whitespace-nowrap text-[10.5px] font-normal text-[#64748B]">
          {prebuySharePct}% Pre-Buy · {spotSharePct}% Spot Reserve
        </p>
      </article>

      {/* 2. Deployed Capital (Input) */}
      <article className="min-w-0 border-l border-[#E2E8F0] bg-[#F8FAFC]/70 px-3 py-2 lg:border-l-0">
        <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
          Deployed Capital
        </p>
        <p className="tabular-nums mt-0.5 truncate text-[17px] font-semibold leading-tight text-[#0F172A] xl:text-[19px]">
          {formatInr(plan.deployedCapitalInr)}
        </p>
        <p className="tabular-nums mt-1 truncate text-[10.5px] font-normal text-[#64748B]">
          Pre-buy {formatInrCompact(plan.prebuySpendInr)} · Spot{' '}
          {formatInrCompact(plan.expectedSpotSpendInr)}
        </p>
        {showUnallocated && (
          <p
            className="tabular-nums mt-0.5 truncate text-[10px] font-medium text-[#92400E]"
            title={`Unallocated pre-buy budget: ${formatInr(plan.unallocatedPrebuyInr)}`}
          >
            Unallocated {formatInr(plan.unallocatedPrebuyInr)}
          </p>
        )}
      </article>

      {/* 3. Expected Net Profit (Primary Outcome) */}
      <article className="min-w-0 border-t-2 border-t-[#1D4ED8] bg-white px-3 py-2 lg:border-t-2">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
          Expected Net Profit
        </p>
        <p
          className={
            plan.expectedNetProfitInr >= 0
              ? 'tabular-nums mt-0.5 truncate text-[18px] font-semibold leading-tight text-[#0F172A] xl:text-[20px]'
              : 'tabular-nums mt-0.5 truncate text-[18px] font-semibold leading-tight text-[#B91C1C] xl:text-[20px]'
          }
        >
          {formatInr(plan.expectedNetProfitInr)}
        </p>
        <p className="tabular-nums mt-1 truncate text-[10.5px] font-normal text-[#64748B]">
          {artifact.plan.horizonDays}d horizon:{' '}
          {formatHorizonRange(artifact.plan.horizonStart, artifact.plan.horizonEnd)}
        </p>
      </article>

      {/* 4. Expected Return (Primary Outcome) */}
      <article className="min-w-0 border-l border-[#E2E8F0] border-t-2 border-t-[#1D4ED8] bg-white px-3 py-2 lg:border-l-0">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
          Expected Return
        </p>
        <p
          className={
            plan.expectedReturnPct >= 0
              ? 'tabular-nums mt-0.5 truncate text-[18px] font-semibold leading-tight text-[#047857] xl:text-[20px]'
              : 'tabular-nums mt-0.5 truncate text-[18px] font-semibold leading-tight text-[#B91C1C] xl:text-[20px]'
          }
        >
          {formatSignedPct(plan.expectedReturnPct, 1)}
        </p>
        <p className="mt-1 truncate text-[10.5px] font-normal text-[#64748B]">
          Net Profit ÷ Deployed Capital
        </p>
      </article>

      {/* 5. Bookable Availability */}
      <article className="min-w-0 bg-white px-3 py-2">
        <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
          Bookable Availability
        </p>
        <p className="tabular-nums mt-0.5 truncate text-[17px] font-semibold leading-tight text-[#0F172A] xl:text-[19px]">
          {formatPct(plan.expectedAvailabilityPct, 1)}
        </p>
        <p className="tabular-nums mt-1 truncate text-[10.5px] font-normal text-[#64748B]">
          {formatUnits(artifact.plan.mcPaths)}-path MC fulfillment
        </p>
      </article>

      {/* 6. 95% Tail CVaR (Risk) */}
      <article className="min-w-0 border-l border-[#E2E8F0] bg-white px-3 py-2 lg:border-l-0">
        <div className="flex items-center justify-between gap-1.5">
          <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
            95% Tail CVaR
          </p>
          <span
            className={
              isNearOrAtCap
                ? 'inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] font-medium text-[#B91C1C]'
                : 'inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] font-medium text-[#047857]'
            }
          >
            <span
              aria-hidden="true"
              className={
                isNearOrAtCap
                  ? 'h-1.5 w-1.5 rounded-full bg-[#B91C1C]'
                  : 'h-1.5 w-1.5 rounded-full bg-[#047857]'
              }
            />
            {isNearOrAtCap ? 'Cap Active · Binding' : 'Within Cap'}
          </span>
        </div>
        <p
          className={
            isNearOrAtCap
              ? 'tabular-nums mt-0.5 truncate text-[17px] font-semibold leading-tight text-[#B91C1C] xl:text-[19px]'
              : 'tabular-nums mt-0.5 truncate text-[17px] font-semibold leading-tight text-[#0F172A] xl:text-[19px]'
          }
        >
          {formatPct(plan.cvarPct, 1)}
        </p>
        <p className="tabular-nums mt-1 truncate text-[10.5px] font-normal text-[#64748B]">
          Cap {formatPct(cvarCapPct, 1)} · Tail Loss {formatInr(plan.cvarAmountInr)}
        </p>
      </article>
    </section>
  );
}
