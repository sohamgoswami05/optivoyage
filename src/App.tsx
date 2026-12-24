import { useEffect, useMemo, useState } from 'react';
import rawArtifacts from './data/ml_artifacts.json';
import { solve } from './engine/optimizer';
import { formatPct, formatUnits } from './engine/format';
import type { Artifacts } from './engine/types';
import { ControlBar } from './ui/ControlBar';
import { CorridorTable, type CorridorFilter } from './ui/CorridorTable';
import { InspectorPanel } from './ui/InspectorPanel';
import { KpiStrip } from './ui/KpiStrip';
import { MethodModal } from './ui/MethodModal';
import { BUDGET_PRESETS, exportPlanCsv, formatHorizonRange } from './ui/analytics';
import {
  DEFAULT_POLICY,
  RISK_PROFILES,
  STRESS_SHOCKS,
  applyPolicyAndShock,
  computeFrontier,
  exportExecutiveBrief,
  exportPlanJson,
  formatIstClock,
  isDefaultPolicyAndShock,
  readUrlState,
  writeUrlState,
  type PinnedScenario,
  type PolicyConfig,
  type StressShockId,
  type WorkspaceTab,
} from './lab/scenarios';
import { ScenarioBar } from './lab/ScenarioBar';
import { FrontierView } from './lab/FrontierView';
import { TimelineView } from './lab/TimelineView';
import { CorrelationHeatmapView } from './lab/CorrelationHeatmapView';
import { WavesView } from './lab/WavesView';
import { RmsOpsView } from './lab/RmsOpsView';
import { CompareView } from './lab/CompareView';
import { CommandPalette, type CommandItem } from './lab/CommandPalette';
import { SkeletonReveal } from './craft/primitives';

const baseArtifact = rawArtifacts as Artifacts;
const DEFAULT_CORRIDOR_ID = 'C01';

export default function App() {
  const initialUrl = useMemo(() => readUrlState(), []);
  const defaultBudgetInr = baseArtifact.plan.defaultBudgetInr;

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ov_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('ov_favs');
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set(['C01']);
    } catch {
      return new Set(['C01']);
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    try {
      window.localStorage.setItem('ov_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  const toggleFavorite = (corridorId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(corridorId)) next.delete(corridorId);
      else next.add(corridorId);
      try {
        window.localStorage.setItem('ov_favs', JSON.stringify([...next]));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const [budgetInr, setBudgetInr] = useState<number>(initialUrl.budgetInr ?? defaultBudgetInr);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>(DEFAULT_CORRIDOR_ID);
  const [filter, setFilter] = useState<CorridorFilter>('all');
  const [methodOpen, setMethodOpen] = useState<boolean>(false);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialUrl.tab ?? 'desk');
  const [policy, setPolicy] = useState<PolicyConfig>({
    ...DEFAULT_POLICY,
    ...initialUrl.policy,
  });
  const [shockId, setShockId] = useState<StressShockId>(initialUrl.shockId ?? 'base');
  const [pinned, setPinned] = useState<PinnedScenario[]>([]);

  useEffect(() => {
    writeUrlState(budgetInr, policy, shockId, activeTab);
  }, [budgetInr, policy, shockId, activeTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeArtifact = useMemo(
    () => applyPolicyAndShock(baseArtifact, policy, shockId),
    [policy, shockId],
  );

  const { plan, solveLatencyMs } = useMemo(() => {
    const start = performance.now();
    const solved = solve(activeArtifact, budgetInr);
    const elapsed = performance.now() - start;
    return { plan: solved, solveLatencyMs: elapsed };
  }, [activeArtifact, budgetInr]);

  const isCustomScenario = !isDefaultPolicyAndShock(policy, shockId);

  const baselineAtBudget = useMemo(() => {
    if (!isCustomScenario) return null;
    return solve(baseArtifact, budgetInr);
  }, [isCustomScenario, budgetInr]);

  const deltaProfitInr =
    baselineAtBudget === null
      ? null
      : plan.expectedNetProfitInr - baselineAtBudget.expectedNetProfitInr;

  const frontierPoints = useMemo(() => {
    if (activeTab !== 'frontier') return [];
    return computeFrontier(activeArtifact);
  }, [activeTab, activeArtifact]);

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

  const prebuySharePct = Math.round(activeArtifact.plan.prebuyShare * 100);

  const handleResetAll = () => {
    setBudgetInr(defaultBudgetInr);
    setPolicy(DEFAULT_POLICY);
    setShockId('base');
    setFilter('all');
  };

  const handlePinScenario = () => {
    if (pinned.length >= 3) return;
    const shockLabel = STRESS_SHOCKS.find((s) => s.id === shockId)?.shortLabel ?? shockId;
    const budgetTag = `₹${budgetInr / 100_000}L`;
    const profTag =
      policy.profileId === 'custom'
        ? `Custom ${policy.prebuySharePct}/${100 - policy.prebuySharePct}`
        : RISK_PROFILES.find((p) => p.id === policy.profileId)?.label ?? policy.profileId;
    setPinned((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        label: `${budgetTag} · ${profTag}${shockId === 'base' ? '' : ` · ${shockLabel}`}`,
        budgetInr,
        policy: { ...policy },
        shockId,
        plan,
        cvarCapPct: activeArtifact.plan.cvarCapPct,
        timestampIst: formatIstClock(),
      },
    ]);
  };

  const handleLoadStarterCompare = () => {
    const consPolicy: PolicyConfig = { profileId: 'conservative', prebuySharePct: 70, cvarCapPct: 3.0 };
    const boomArt = applyPolicyAndShock(baseArtifact, DEFAULT_POLICY, 'boom');
    const consArt = applyPolicyAndShock(baseArtifact, consPolicy, 'base');
    const now = formatIstClock();
    setPinned([
      {
        id: 'starter-balanced',
        label: '₹50L · Balanced',
        budgetInr: 5_000_000,
        policy: DEFAULT_POLICY,
        shockId: 'base',
        plan: solve(baseArtifact, 5_000_000),
        cvarCapPct: baseArtifact.plan.cvarCapPct,
        timestampIst: now,
      },
      {
        id: 'starter-conservative',
        label: '₹50L · Conservative',
        budgetInr: 5_000_000,
        policy: consPolicy,
        shockId: 'base',
        plan: solve(consArt, 5_000_000),
        cvarCapPct: consArt.plan.cvarCapPct,
        timestampIst: now,
      },
      {
        id: 'starter-boom',
        label: '₹80L · Festival Boom',
        budgetInr: 8_000_000,
        policy: DEFAULT_POLICY,
        shockId: 'boom',
        plan: solve(boomArt, 8_000_000),
        cvarCapPct: boomArt.plan.cvarCapPct,
        timestampIst: now,
      },
    ]);
  };

  const searchOptions = useMemo(
    () =>
      plan.corridors.map((c) => ({
        id: c.corridorId,
        label: `${c.corridorId} · ${c.corridor.name}`,
      })),
    [plan.corridors],
  );

  const commandItems: CommandItem[] = useMemo(() => {
    const list: CommandItem[] = [
      { id: 'theme', group: 'Theme', label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode', onSelect: () => setIsDark((d) => !d) },
      { id: 'tab-desk', group: 'View', label: 'Desk Workstation', onSelect: () => setActiveTab('desk') },
      { id: 'tab-frontier', group: 'View', label: 'Efficient Frontier (₹10L–₹1Cr)', onSelect: () => setActiveTab('frontier') },
      { id: 'tab-timeline', group: 'View', label: 'Pre-Buy Execution Timeline', onSelect: () => setActiveTab('timeline') },
      { id: 'tab-matrix', group: 'View', label: 'Risk Matrix & Supplier Scorecard', onSelect: () => setActiveTab('matrix') },
      { id: 'tab-waves', group: 'View', label: 'Rolling T−90/T−35/T−10 Waves', onSelect: () => setActiveTab('waves') },
      { id: 'tab-rms', group: 'View', label: 'RMS Ops (Displacement, Pickup, Parity)', onSelect: () => setActiveTab('rms') },
      { id: 'tab-compare', group: 'View', label: 'Scenario Comparison Matrix', onSelect: () => setActiveTab('compare') },
    ];
    for (const p of BUDGET_PRESETS) {
      list.push({
        id: `budget-${p.value}`,
        group: 'Budget',
        label: `Set budget to ${p.label}`,
        hint: `₹${(p.value / 100_000).toFixed(0)}L`,
        onSelect: () => setBudgetInr(p.value),
      });
    }
    for (const prof of RISK_PROFILES) {
      list.push({
        id: `profile-${prof.id}`,
        group: 'Profile',
        label: `${prof.label} Risk Policy`,
        hint: prof.summary,
        onSelect: () =>
          setPolicy({
            profileId: prof.id,
            prebuySharePct: prof.prebuySharePct,
            cvarCapPct: prof.cvarCapPct,
          }),
      });
    }
    for (const sh of STRESS_SHOCKS) {
      list.push({
        id: `shock-${sh.id}`,
        group: 'Shock',
        label: sh.label,
        hint: sh.description,
        onSelect: () => setShockId(sh.id),
      });
    }
    for (const c of plan.corridors) {
      list.push({
        id: `corridor-${c.corridorId}`,
        group: 'Corridor',
        label: `${c.corridorId} · ${c.corridor.name}`,
        hint: c.corridor.bucket,
        onSelect: () => {
          setSelectedCorridorId(c.corridorId);
          setActiveTab('desk');
        },
      });
    }
    list.push(
      { id: 'act-method', group: 'Action', label: 'Open Methodology & Guardrails', onSelect: () => setMethodOpen(true) },
      { id: 'act-csv', group: 'Action', label: 'Export Procurement Plan CSV', onSelect: () => exportPlanCsv(plan, activeArtifact) },
      { id: 'act-json', group: 'Action', label: 'Export Scenario Snapshot JSON', onSelect: () => exportPlanJson(plan, activeArtifact, policy, shockId) },
      { id: 'act-brief', group: 'Action', label: 'Download Executive Brief (.md)', onSelect: () => exportExecutiveBrief(plan, activeArtifact, policy, shockId) },
      { id: 'act-reset', group: 'Action', label: 'Reset All to Default Preset', onSelect: handleResetAll },
    );
    return list;
  }, [isDark, plan, activeArtifact, policy, shockId]);

  return (
    <div className="flex min-h-svh w-full flex-col overflow-x-clip bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition-colors">
      <ControlBar
        budgetInr={budgetInr}
        defaultBudgetInr={defaultBudgetInr}
        mcPaths={activeArtifact.plan.mcPaths}
        solveLatencyMs={solveLatencyMs}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onBudgetChange={setBudgetInr}
        onReset={handleResetAll}
        onExportCsv={() => exportPlanCsv(plan, activeArtifact)}
        onOpenMethod={() => setMethodOpen(true)}
      />

      <ScenarioBar
        activeTab={activeTab}
        policy={policy}
        shockId={shockId}
        pinnedCount={pinned.length}
        deltaProfitInr={deltaProfitInr}
        searchOptions={searchOptions}
        onTabChange={setActiveTab}
        onPolicyChange={setPolicy}
        onShockChange={setShockId}
        onPinScenario={handlePinScenario}
        onExportCsv={() => exportPlanCsv(plan, activeArtifact)}
        onExportJson={() => exportPlanJson(plan, activeArtifact, policy, shockId)}
        onExportBrief={() => exportExecutiveBrief(plan, activeArtifact, policy, shockId)}
        onPickCorridor={(cid) => {
          setSelectedCorridorId(cid);
          setActiveTab('desk');
        }}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      <main className="flex flex-1 flex-col gap-2 px-4 py-2">
        <KpiStrip plan={plan} artifact={activeArtifact} />

        {activeTab === 'desk' && (
          <div className="grid flex-1 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,59fr)_minmax(0,41fr)]">
            <CorridorTable
              allocations={plan.corridors}
              selectedCorridorId={selectedAllocation.corridorId}
              filter={filter}
              cvarCapPct={activeArtifact.plan.cvarCapPct}
              prebuySharePct={prebuySharePct}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              onFilterChange={setFilter}
              onSelectCorridor={setSelectedCorridorId}
            />

            <InspectorPanel
              artifact={activeArtifact}
              plan={plan}
              allocation={selectedAllocation}
              corridorIndex={selectedIndex}
              isFilteredOut={isSelectedFilteredOut}
            />
          </div>
        )}

        {activeTab !== 'desk' && (
          <SkeletonReveal revealKey={`${activeTab}-${shockId}-${policy.profileId}`}>
            {activeTab === 'frontier' && (
              <FrontierView
                points={frontierPoints}
                currentBudgetInr={budgetInr}
                cvarCapPct={activeArtifact.plan.cvarCapPct}
                onSelectBudget={(nextB) => setBudgetInr(nextB)}
              />
            )}

            {activeTab === 'timeline' && (
              <TimelineView
                allocations={plan.corridors}
                horizonStart={activeArtifact.plan.horizonStart}
                horizonEnd={activeArtifact.plan.horizonEnd}
                onInspectCorridor={(cid) => {
                  setSelectedCorridorId(cid);
                  setActiveTab('desk');
                }}
              />
            )}

            {activeTab === 'matrix' && (
              <CorrelationHeatmapView
                artifact={activeArtifact}
                allocations={plan.corridors}
                onInspectCorridor={(cid) => {
                  setSelectedCorridorId(cid);
                  setActiveTab('desk');
                }}
              />
            )}

            {activeTab === 'waves' && <WavesView plan={plan} />}

            {activeTab === 'rms' && (
              <RmsOpsView
                allocations={plan.corridors}
                selectedCorridorId={selectedAllocation.corridorId}
                onSelectCorridor={setSelectedCorridorId}
              />
            )}

            {activeTab === 'compare' && (
              <CompareView
                pinned={pinned}
                onRemovePin={(id) => setPinned((prev) => prev.filter((p) => p.id !== id))}
                onClearPins={() => setPinned([])}
                onLoadStarterCompare={handleLoadStarterCompare}
              />
            )}
          </SkeletonReveal>
        )}
      </main>

      <footer className="border-t border-[var(--border-hair)] bg-[var(--bg-surface)] px-4 py-1 text-center text-[10.5px] font-normal text-[#475569] transition-colors">
        <span className="tabular-nums">
          Synthetic B2B dataset ({formatUnits(activeArtifact.provenance.rows)} weekly rows ·
          52-week holdout MAPE {formatPct(activeArtifact.model.holdout.mapePct, 2)} · R²{' '}
          {activeArtifact.model.holdout.r2.toFixed(3)} · 80% coverage{' '}
          {formatPct(activeArtifact.model.holdout.intervalCoverage80Pct, 1)}) · Deterministic{' '}
          {formatUnits(activeArtifact.plan.mcPaths)}-path Monte Carlo (seed{' '}
          {activeArtifact.plan.mcSeed}) · Horizon{' '}
          {formatHorizonRange(activeArtifact.plan.horizonStart, activeArtifact.plan.horizonEnd)}
          {' · '}Branch: feat/craft-edition (Ctrl+K)
        </span>
      </footer>

      <MethodModal
        artifact={activeArtifact}
        isOpen={methodOpen}
        onClose={() => setMethodOpen(false)}
      />

      <CommandPalette
        isOpen={paletteOpen}
        items={commandItems}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
