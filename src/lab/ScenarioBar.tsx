import { BookmarkPlus, Command, FileJson, FileText } from 'lucide-react';
import { formatInrCompact } from '../engine/format';
import {
  RISK_PROFILES,
  STRESS_SHOCKS,
  type PolicyConfig,
  type StressShockId,
  type WorkspaceTab,
} from './scenarios';

interface ScenarioBarProps {
  activeTab: WorkspaceTab;
  policy: PolicyConfig;
  shockId: StressShockId;
  pinnedCount: number;
  deltaProfitInr: number | null;
  onTabChange: (tab: WorkspaceTab) => void;
  onPolicyChange: (next: PolicyConfig) => void;
  onShockChange: (shock: StressShockId) => void;
  onPinScenario: () => void;
  onExportJson: () => void;
  onExportBrief: () => void;
  onOpenPalette: () => void;
}

const TABS: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
  { id: 'desk', label: 'Desk' },
  { id: 'frontier', label: 'Frontier' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'matrix', label: 'Risk Matrix' },
  { id: 'waves', label: 'Waves' },
  { id: 'compare', label: 'Compare' },
];

export function ScenarioBar({
  activeTab,
  policy,
  shockId,
  pinnedCount,
  deltaProfitInr,
  onTabChange,
  onPolicyChange,
  onShockChange,
  onPinScenario,
  onExportJson,
  onExportBrief,
  onOpenPalette,
}: ScenarioBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-1.5">
      {/* Left: Workspace View Tabs */}
      <nav
        aria-label="Workspace views"
        className="flex shrink-0 items-center gap-0.5 rounded border border-[#E2E8F0] bg-white p-0.5"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={
                active
                  ? 'whitespace-nowrap rounded-[3px] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
                  : 'whitespace-nowrap rounded-[3px] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
              }
            >
              {tab.label}
              {tab.id === 'compare' && pinnedCount > 0 && (
                <span className="tabular-nums ml-1 rounded bg-[#1D4ED8] px-1 text-[9.5px] font-semibold text-white">
                  {pinnedCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Center: Risk Profile + Policy Sliders + Stress Shock */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div
          className="flex shrink-0 items-center gap-0.5 rounded border border-[#E2E8F0] bg-white p-0.5"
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
                    ? 'whitespace-nowrap rounded-[3px] bg-[#0F172A] px-2 py-0.5 text-[10.5px] font-medium text-white'
                    : 'whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[10.5px] font-medium text-[#64748B] hover:text-[#0F172A]'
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
              className="budget-slider w-14"
              aria-label="Pre-buy cap percentage"
            />
            <span className="tabular-nums w-8 font-semibold text-[#0F172A]">
              {policy.prebuySharePct}%
            </span>
          </label>

          <label className="flex items-center gap-1 whitespace-nowrap">
            <span>CVaR Cap</span>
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
              className="budget-slider w-14"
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
                ? 'tabular-nums whitespace-nowrap rounded border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#047857]'
                : 'tabular-nums whitespace-nowrap rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]'
            }
            title="Net profit delta vs default Balanced Base Case at the same budget"
          >
            Δ Profit {deltaProfitInr >= 0 ? '+' : ''}
            {formatInrCompact(deltaProfitInr)}
          </span>
        )}
      </div>

      {/* Right: Pin, JSON Export, Ctrl+K Palette */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onPinScenario}
          disabled={pinnedCount >= 3}
          title={pinnedCount >= 3 ? 'Maximum 3 scenarios pinned — remove one in Compare' : 'Pin current plan to Compare tab'}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <BookmarkPlus className="h-3 w-3 text-[#1D4ED8]" strokeWidth={1.75} />
          <span>Pin ({pinnedCount}/3)</span>
        </button>

        <button
          type="button"
          onClick={onExportJson}
          title="Export current scenario snapshot as JSON"
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
        >
          <FileJson className="h-3 w-3 text-[#475569]" strokeWidth={1.75} />
          <span>JSON</span>
        </button>

        <button
          type="button"
          onClick={onExportBrief}
          title="Download formatted Markdown executive brief"
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
        >
          <FileText className="h-3 w-3 text-[#475569]" strokeWidth={1.75} />
          <span>Brief</span>
        </button>

        <button
          type="button"
          onClick={onOpenPalette}
          title="Open quick command palette (Ctrl+K)"
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A]"
        >
          <Command className="h-2.5 w-2.5" strokeWidth={2} />
          <span>K</span>
        </button>
      </div>
    </div>
  );
}
