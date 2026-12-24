import { useMemo, useState } from 'react';
import rawArtifacts from './data/ml_artifacts.json';
import { solve } from './engine/optimizer';
import { formatPct, formatUnits } from './engine/format';
import type { Artifacts } from './engine/types';
import { ControlBar } from './ui/ControlBar';
import { CorridorTable, type CorridorFilter } from './ui/CorridorTable';
import { InspectorPanel } from './ui/InspectorPanel';
import { KpiStrip } from './ui/KpiStrip';
import { MethodModal } from './ui/MethodModal';
import { exportPlanCsv, formatHorizonRange } from './ui/analytics';

const artifact = rawArtifacts as Artifacts;
const DEFAULT_CORRIDOR_ID = 'C01';

export default function App() {
  const defaultBudgetInr = artifact.plan.defaultBudgetInr;
  const [budgetInr, setBudgetInr] = useState<number>(defaultBudgetInr);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>(DEFAULT_CORRIDOR_ID);
  const [filter, setFilter] = useState<CorridorFilter>('all');
  const [methodOpen, setMethodOpen] = useState<boolean>(false);

  // Solve strictly inside useMemo and time only the engine call via performance.now().
  const { plan, solveLatencyMs } = useMemo(() => {
    const start = performance.now();
    const solved = solve(artifact, budgetInr);
    const elapsed = performance.now() - start;
    return { plan: solved, solveLatencyMs: elapsed };
  }, [budgetInr]);

  const selectedIndex = Math.max(
    0,
    plan.corridors.findIndex((c) => c.corridorId === selectedCorridorId),
  );
  const selectedAllocation = plan.corridors[selectedIndex];

  const isSelectedFilteredOut =
    (filter === 'hotel' && selectedAllocation.corridor.inventoryType !== 'hotel') ||
    (filter === 'flight_block' &&
      selectedAllocation.corridor.inventoryType !== 'flight_block') ||
    (filter === 'event_surge' &&
      selectedAllocation.corridor.bucket !== 'Event Surge');

  const prebuySharePct = Math.round(artifact.plan.prebuyShare * 100);

  return (
    <div className="flex min-h-svh w-full flex-col overflow-x-clip bg-[#F8FAFC] text-[#0F172A]">
      <ControlBar
        budgetInr={budgetInr}
        defaultBudgetInr={defaultBudgetInr}
        mcPaths={artifact.plan.mcPaths}
        solveLatencyMs={solveLatencyMs}
        onBudgetChange={setBudgetInr}
        onReset={() => setBudgetInr(defaultBudgetInr)}
        onExportCsv={() => exportPlanCsv(plan, artifact)}
        onOpenMethod={() => setMethodOpen(true)}
      />

      <main className="flex flex-1 flex-col gap-2 px-4 py-2">
        <KpiStrip plan={plan} artifact={artifact} />

        <div className="grid flex-1 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,59fr)_minmax(0,41fr)]">
          <CorridorTable
            allocations={plan.corridors}
            selectedCorridorId={selectedAllocation.corridorId}
            filter={filter}
            cvarCapPct={artifact.plan.cvarCapPct}
            prebuySharePct={prebuySharePct}
            onFilterChange={setFilter}
            onSelectCorridor={setSelectedCorridorId}
          />

          <InspectorPanel
            artifact={artifact}
            plan={plan}
            allocation={selectedAllocation}
            corridorIndex={selectedIndex}
            isFilteredOut={isSelectedFilteredOut}
          />
        </div>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white px-4 py-1 text-center text-[10.5px] font-normal text-[#475569]">
        <span className="tabular-nums">
          Synthetic B2B dataset ({formatUnits(artifact.provenance.rows)} weekly rows ·
          52-week holdout MAPE {formatPct(artifact.model.holdout.mapePct, 2)} · R²{' '}
          {artifact.model.holdout.r2.toFixed(3)} · 80% coverage{' '}
          {formatPct(artifact.model.holdout.intervalCoverage80Pct, 1)}) · Deterministic{' '}
          {formatUnits(artifact.plan.mcPaths)}-path Monte Carlo (seed{' '}
          {artifact.plan.mcSeed}) · Horizon{' '}
          {formatHorizonRange(artifact.plan.horizonStart, artifact.plan.horizonEnd)}
        </span>
      </footer>

      <MethodModal
        artifact={artifact}
        isOpen={methodOpen}
        onClose={() => setMethodOpen(false)}
      />
    </div>
  );
}
