import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Check, Download, RotateCcw } from 'lucide-react';
import { formatInr, formatUnits } from '../engine/format';
import {
  BUDGET_MAX_INR,
  BUDGET_MIN_INR,
  BUDGET_PRESETS,
  BUDGET_STEP_INR,
} from './analytics';

interface ControlBarProps {
  budgetInr: number;
  defaultBudgetInr: number;
  mcPaths: number;
  solveLatencyMs: number;
  onBudgetChange: (nextBudget: number) => void;
  onReset: () => void;
  onExportCsv: () => void;
  onOpenMethod: () => void;
}

type ExportState = 'idle' | 'exported';

export function ControlBar({
  budgetInr,
  defaultBudgetInr,
  mcPaths,
  solveLatencyMs,
  onBudgetChange,
  onReset,
  onExportCsv,
  onOpenMethod,
}: ControlBarProps) {
  const isDefault = budgetInr === defaultBudgetInr;
  const activePresetIdx = BUDGET_PRESETS.findIndex((p) => p.value === budgetInr);

  // Measure active preset button geometry so the cobalt pill glides smoothly via translateX.
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [pillRect, setPillRect] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const updatePill = () => {
      if (activePresetIdx < 0) {
        setPillRect(null);
        return;
      }
      const btn = btnRefs.current[activePresetIdx];
      if (btn) {
        setPillRect({ left: btn.offsetLeft, width: btn.offsetWidth });
      }
    };
    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [activePresetIdx]);

  // Brief restrained Export CSV feedback preventing double-clicks.
  const [exportState, setExportState] = useState<ExportState>('idle');
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  const handleExport = () => {
    if (exportState !== 'idle') return;
    onExportCsv();
    setExportState('exported');
    const t = window.setTimeout(() => {
      setExportState('idle');
    }, 1400);
    timersRef.current.push(t);
  };

  return (
    <header className="w-full border-b border-[#E2E8F0] bg-white px-4 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 min-[1180px]:flex-nowrap">
        {/* Left: Brand & subtle inline mode label */}
        <div className="flex min-w-0 shrink-0 flex-col">
          <div className="flex items-baseline gap-1.5">
            <h1 className="whitespace-nowrap text-[14.5px] font-semibold tracking-tight text-[#0F172A]">
              OptiVoyage AI
            </h1>
            <span className="whitespace-nowrap text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
              · {isDefault ? 'Default Preset' : 'Custom Scenario'}
            </span>
          </div>
          <p className="truncate text-[10.5px] font-normal text-[#64748B]">
            TBO.com Inventory Pre-Buy &amp; Risk Workstation
          </p>
        </div>

        {/* Center: Budget slider + exact INR readout + gliding preset group */}
        <div className="order-3 flex w-full flex-wrap items-center gap-x-2.5 gap-y-2 border-t border-[#F1F5F9] pt-2 min-[1180px]:order-2 min-[1180px]:w-auto min-[1180px]:flex-1 min-[1180px]:flex-nowrap min-[1180px]:justify-center min-[1180px]:border-t-0 min-[1180px]:pt-0">
          <div className="flex shrink-0 items-center gap-2">
            <label
              htmlFor="budget-slider"
              className="hidden whitespace-nowrap text-[10.5px] font-medium text-[#475569] 2xl:inline"
            >
              Max Budget
            </label>
            <input
              id="budget-slider"
              type="range"
              min={BUDGET_MIN_INR}
              max={BUDGET_MAX_INR}
              step={BUDGET_STEP_INR}
              value={budgetInr}
              onChange={(e) => onBudgetChange(Number(e.target.value))}
              className="budget-slider w-24 sm:w-28 xl:w-36"
              aria-label="Maximum input budget in INR"
            />
            <span className="tabular-nums min-w-[92px] shrink-0 whitespace-nowrap rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-center text-[12px] font-semibold text-[#0F172A]">
              {formatInr(budgetInr)}
            </span>
          </div>

          <div
            className="relative flex shrink-0 items-center rounded border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
            role="group"
            aria-label="Budget presets"
          >
            {pillRect !== null && (
              <span
                aria-hidden="true"
                className="preset-glide pointer-events-none absolute top-0.5 bottom-0.5 rounded-[3px] bg-[#1D4ED8] transition-[transform,width] duration-[180ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  transform: `translateX(${pillRect.left}px)`,
                  width: `${pillRect.width}px`,
                }}
              />
            )}
            {BUDGET_PRESETS.map((preset, idx) => {
              const active = idx === activePresetIdx;
              return (
                <button
                  key={preset.value}
                  ref={(el) => {
                    btnRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => onBudgetChange(preset.value)}
                  className={
                    active
                      ? 'preset-glide-label relative z-10 whitespace-nowrap rounded-[3px] px-2 py-1 text-[11px] font-medium text-white transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2'
                      : 'preset-glide-label relative z-10 whitespace-nowrap rounded-[3px] px-2 py-1 text-[11px] font-medium text-[#475569] transition-colors duration-150 hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2'
                  }
                  aria-pressed={active}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Actions + subtle hairline solve latency */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 min-[1180px]:order-3">
          <button
            type="button"
            onClick={onReset}
            disabled={isDefault}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#475569] transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
            title="Reset to default ₹50,00,000 preset"
          >
            <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            <span className="hidden 2xl:inline">Reset to Default</span>
            <span className="2xl:hidden">Reset</span>
          </button>

          <button
            type="button"
            onClick={onOpenMethod}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2"
          >
            <BookOpen className="h-3 w-3 shrink-0 text-[#475569]" strokeWidth={1.75} />
            <span>Method</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={exportState !== 'idle'}
            aria-live="polite"
            className={
              exportState === 'exported'
                ? 'inline-flex min-w-[90px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 text-[11px] font-medium text-[#047857] transition-colors focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2'
                : 'inline-flex min-w-[90px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-80'
            }
          >
            {exportState === 'exported' ? (
              <>
                <Check className="h-3 w-3 shrink-0" strokeWidth={2} />
                <span>Exported</span>
              </>
            ) : (
              <>
                <Download className="h-3 w-3 shrink-0 text-[#475569]" strokeWidth={1.75} />
                <span>Export CSV</span>
              </>
            )}
          </button>

          <span
            className="tabular-nums hidden whitespace-nowrap border-l border-[#E2E8F0] pl-2 text-[10.5px] font-normal text-[#64748B] sm:inline"
            title="Measured around solve() inside useMemo using performance.now()"
          >
            {solveLatencyMs.toFixed(1)} ms · {formatUnits(mcPaths)} paths
          </span>
        </div>
      </div>
    </header>
  );
}
