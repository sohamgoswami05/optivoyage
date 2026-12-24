import { BookmarkPlus, Command } from 'lucide-react';
import { formatInrCompact } from '../engine/format';
import {
  RISK_PROFILES,
  STRESS_SHOCKS,
  type PolicyConfig,
  type StressShockId,
  type WorkspaceTab,
} from './scenarios';
import {
  ExpandingSearch,
  FluidTabBar,
  MagneticButton,
  OriginExportMenu,
} from '../craft/primitives';

interface ScenarioBarProps {
  activeTab: WorkspaceTab;
  policy: PolicyConfig;
  shockId: StressShockId;
  pinnedCount: number;
  deltaProfitInr: number | null;
  searchOptions: Array<{ id: string; label: string }>;
  onTabChange: (tab: WorkspaceTab) => void;
  onPolicyChange: (next: PolicyConfig) => void;
  onShockChange: (shock: StressShockId) => void;
  onPinScenario: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportBrief: () => void;
  onPickCorridor: (corridorId: string) => void;
  onOpenPalette: () => void;
}

export function ScenarioBar({
  activeTab,
  policy,
  shockId,
  pinnedCount,
  deltaProfitInr,
  searchOptions,
  onTabChange,
  onPolicyChange,
  onShockChange,
  onPinScenario,
  onExportCsv,
  onExportJson,
  onExportBrief,
  onPickCorridor,
  onOpenPalette,
}: ScenarioBarProps) {
  const tabs = [
    { id: 'desk' as const, label: 'Desk' },
    { id: 'frontier' as const, label: 'Frontier' },
    { id: 'timeline' as const, label: 'Timeline' },
    { id: 'matrix' as const, label: 'Risk Matrix' },
    { id: 'waves' as const, label: 'Waves' },
    { id: 'rms' as const, label: 'RMS Ops' },
    { id: 'compare' as const, label: 'Compare', badge: pinnedCount },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[var(--border-hair)] bg-[var(--bg-canvas)] px-4 py-1.5 transition-colors">
      {/* Left: Fluid Tab Bar + Expanding Search */}
      <div className="flex flex-wrap items-center gap-2">
        <FluidTabBar tabs={tabs} activeId={activeTab} onChange={onTabChange} />
        <ExpandingSearch options={searchOptions} onPick={onPickCorridor} />
      </div>

      {/* Center: Risk Profile + Policy Sliders + Stress Shock */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <div
          className="flex shrink-0 items-center gap-0.5 rounded border border-[var(--border-hair)] bg-[var(--bg-surface)] p-0.5"
          role="group"
          aria-label="Risk appetite profile"
        >
          {RISK_PROFILES.map((profile) => {
            const active = policy.profileId === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                title={profile.summary}
                onClick={() =>
                  onPolicyChange({
                    profileId: profile.id,
                    prebuySharePct: profile.prebuySharePct,
                    cvarCapPct: profile.cvarCapPct,
                  })
                }
                className={
                  active
                    ? 'whitespace-nowrap rounded-[3px] bg-[#0F172A] px-2 py-0.5 text-[10.5px] font-medium text-white focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
                    : 'whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[10.5px] font-medium text-[#64748B] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
                }
              >
                {profile.label}
              </button>
            );
          })}
        </div>

        {/* Fine-tune Policy Sliders */}
        <div className="flex items-center gap-2 text-[10.5px] text-[#475569]">
          <label className="flex items-center gap-1 whitespace-nowrap">
            <span>Pre-Buy</span>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={policy.prebuySharePct}
              onChange={(e) =>
                onPolicyChange({
                  ...policy,
                  profileId: 'custom',
                  prebuySharePct: Number(e.target.value),
                })
              }
              className="budget-slider w-12"
              aria-label="Pre-buy cap percentage"
            />
            <span className="tabular-nums w-8 font-semibold text-[#0F172A]">
              {policy.prebuySharePct}%
            </span>
          </label>

          <label className="flex items-center gap-1 whitespace-nowrap">
            <span>CVaR</span>
            <input
              type="range"
              min={1}
              max={12}
              step={0.2}
              value={policy.cvarCapPct}
              onChange={(e) =>
                onPolicyChange({
                  ...policy,
                  profileId: 'custom',
                  cvarCapPct: Number(e.target.value),
                })
              }
              className="budget-slider w-12"
              aria-label="CVaR cap percentage"
            />
            <span className="tabular-nums w-9 font-semibold text-[#B91C1C]">
              {policy.cvarCapPct.toFixed(1)}%
            </span>
          </label>
        </div>

        {/* Stress Shock Dropdown */}
        <label className="flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-[#475569]">
          <span>Shock</span>
          <select
            value={shockId}
            onChange={(e) => onShockChange(e.target.value as StressShockId)}
            aria-label="Stress shock scenario"
            className={
              shockId === 'base'
                ? 'rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
                : 'rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#92400E] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
            }
          >
            {STRESS_SHOCKS.map((shock) => (
              <option key={shock.id} value={shock.id} title={shock.description}>
                {shock.label}
              </option>
            ))}
          </select>
        </label>

        {deltaProfitInr !== null && (
          <span
            className={
              deltaProfitInr >= 0
                ? 'tabular-nums craft-bleed-highlight whitespace-nowrap rounded border border-[#A7F3D0] bg-[#ECFDF5] py-0.5 text-[10px] font-semibold text-[#047857]'
                : 'tabular-nums craft-bleed-highlight whitespace-nowrap rounded border border-[#FECACA] bg-[#FEF2F2] py-0.5 text-[10px] font-semibold text-[#B91C1C]'
            }
            title="Net profit delta vs default Balanced Base Case at the same budget"
          >
            Δ {deltaProfitInr >= 0 ? '+' : ''}
            {formatInrCompact(deltaProfitInr)}
          </span>
        )}
      </div>

      {/* Right: Magnetic Pin, Origin-Aware Export Menu, Ctrl+K */}
      <div className="flex shrink-0 items-center gap-1.5">
        <MagneticButton
          onClick={onPinScenario}
          disabled={pinnedCount >= 3}
          title={
            pinnedCount >= 3
              ? 'Maximum 3 scenarios pinned — hold Clear all in Compare'
              : 'Pin current plan to Compare tab'
          }
          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <BookmarkPlus className="h-3 w-3 text-[#1D4ED8]" strokeWidth={1.75} />
          <span>Pin ({pinnedCount}/3)</span>
        </MagneticButton>

        <OriginExportMenu
          options={[
            { id: 'csv', label: 'Procurement Plan', hint: '.csv', onSelect: onExportCsv },
            { id: 'json', label: 'Scenario Snapshot', hint: '.json', onSelect: onExportJson },
            { id: 'brief', label: 'Executive Brief', hint: '.md', onSelect: onExportBrief },
          ]}
        />

        <button
          type="button"
          onClick={onOpenPalette}
          title="Open quick command palette (Ctrl+K)"
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
        >
          <Command className="h-2.5 w-2.5" strokeWidth={2} />
          <span>K</span>
        </button>
      </div>
    </div>
  );
}
