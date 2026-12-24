import type { Artifacts, PlanResult } from '../engine/types';
import { solve } from '../engine/optimizer';

export type WorkspaceTab = 'desk' | 'frontier' | 'timeline' | 'matrix' | 'waves' | 'rms' | 'compare';
export type RiskProfileId = 'conservative' | 'balanced' | 'growth' | 'custom';
export type StressShockId = 'base' | 'disruption' | 'boom' | 'price_war' | 'liquidity';

export interface PolicyConfig {
  profileId: RiskProfileId;
  prebuySharePct: number; // 50..95
  cvarCapPct: number;     // 1.0..12.0
}

export interface RiskProfileSpec {
  id: Exclude<RiskProfileId, 'custom'>;
  label: string;
  prebuySharePct: number;
  cvarCapPct: number;
  summary: string;
}

export const RISK_PROFILES: ReadonlyArray<RiskProfileSpec> = [
  {
    id: 'conservative',
    label: 'Conservative',
    prebuySharePct: 70,
    cvarCapPct: 3.0,
    summary: '70/30 split · 3.0% CVaR cap',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    prebuySharePct: 80,
    cvarCapPct: 5.8,
    summary: '80/20 split · 5.8% CVaR cap (default)',
  },
  {
    id: 'growth',
    label: 'Growth',
    prebuySharePct: 90,
    cvarCapPct: 9.0,
    summary: '90/10 split · 9.0% CVaR cap',
  },
];

export interface StressShockSpec {
  id: StressShockId;
  label: string;
  shortLabel: string;
  description: string;
  demandMult: number;
  cancelMult: number;
  spotMult: number;
  priceMult: number;
  elasticityMult: number;
  eventDelta: number;
  recoveryMult: number;
}

export const STRESS_SHOCKS: ReadonlyArray<StressShockSpec> = [
  {
    id: 'base',
    label: 'Base Case',
    shortLabel: 'Base',
    description: 'Unmodified synthetic benchmark artifact (seed 20260201).',
    demandMult: 1,
    cancelMult: 1,
    spotMult: 1,
    priceMult: 1,
    elasticityMult: 1,
    eventDelta: 0,
    recoveryMult: 1,
  },
  {
    id: 'disruption',
    label: 'Disruption',
    shortLabel: 'Disruption',
    description: '−20% demand, +35% cancellations, +8% spot rates (monsoon / ATC delay).',
    demandMult: 0.80,
    cancelMult: 1.35,
    spotMult: 1.08,
    priceMult: 1,
    elasticityMult: 1,
    eventDelta: 0,
    recoveryMult: 0.90,
  },
  {
    id: 'boom',
    label: 'Festival Boom',
    shortLabel: 'Boom',
    description: '+22% demand, +18% spot rates, +0.15 event intensity (peak wedding / holiday).',
    demandMult: 1.22,
    cancelMult: 0.90,
    spotMult: 1.18,
    priceMult: 1.04,
    elasticityMult: 0.92,
    eventDelta: 0.15,
    recoveryMult: 1.05,
  },
  {
    id: 'price_war',
    label: 'Price War',
    shortLabel: 'Price War',
    description: '−10% reference sell price, 1.2× price sensitivity across corridors.',
    demandMult: 1,
    cancelMult: 1.05,
    spotMult: 1,
    priceMult: 0.90,
    elasticityMult: 1.20,
    eventDelta: 0,
    recoveryMult: 0.95,
  },
  {
    id: 'liquidity',
    label: 'Liquidity Crunch',
    shortLabel: 'Liquidation −25%',
    description: '−25% salvage recovery across all markdown/buyback waterfall stages.',
    demandMult: 1,
    cancelMult: 1.15,
    spotMult: 1.05,
    priceMult: 1,
    elasticityMult: 1,
    eventDelta: 0,
    recoveryMult: 0.75,
  },
];

export const DEFAULT_POLICY: PolicyConfig = {
  profileId: 'balanced',
  prebuySharePct: 80,
  cvarCapPct: 5.8,
};

export function isDefaultPolicyAndShock(policy: PolicyConfig, shockId: StressShockId): boolean {
  return (
    policy.prebuySharePct === 80 &&
    Math.abs(policy.cvarCapPct - 5.8) < 1e-6 &&
    shockId === 'base'
  );
}

/**
 * Returns the exact baseArtifact reference when policy & shock match defaults,
 * preserving WeakMap caching and byte-identical golden preset output.
 */
export function applyPolicyAndShock(
  baseArtifact: Artifacts,
  policy: PolicyConfig,
  shockId: StressShockId,
): Artifacts {
  if (isDefaultPolicyAndShock(policy, shockId)) {
    return baseArtifact;
  }

  const shock = STRESS_SHOCKS.find((s) => s.id === shockId) ?? STRESS_SHOCKS[0];
  const prebuyShare = Math.min(0.95, Math.max(0.5, policy.prebuySharePct / 100));
  const cvarCapPct = Math.min(12, Math.max(1, policy.cvarCapPct));

  const corridors = baseArtifact.corridors.map((c) => {
    const newQ10 = Math.max(1, Math.round(c.forecast.q10 * shock.demandMult));
    const newQ50 = Math.max(newQ10, Math.round(c.forecast.q50 * shock.demandMult));
    const newQ90 = Math.max(newQ50, Math.round(c.forecast.q90 * shock.demandMult));
    const newEventIntensity = Math.min(1, Math.max(0, c.forecast.eventIntensity + shock.eventDelta));
    const newBucket: 'Event Surge' | 'Core' =
      newEventIntensity >= 0.6 ? 'Event Surge' : 'Core';

    return {
      ...c,
      bucket: newBucket,
      forecast: {
        ...c.forecast,
        q10: newQ10,
        q50: newQ50,
        q90: newQ90,
        eventIntensity: newEventIntensity,
      },
      economics: {
        ...c.economics,
        spotCostInr: Math.max(1, Math.round(c.economics.spotCostInr * shock.spotMult)),
        referenceSellPriceInr: Math.max(
          1,
          Math.round(c.economics.referenceSellPriceInr * shock.priceMult),
        ),
        priceElasticity: c.economics.priceElasticity * shock.elasticityMult,
        expectedCancellationPct: Math.min(
          42,
          Math.max(1.5, c.economics.expectedCancellationPct * shock.cancelMult),
        ),
      },
    };
  });

  const waterfall = baseArtifact.waterfall.map((stage) => ({
    ...stage,
    realizationPctOfCost: Math.min(
      0.95,
      Math.max(0, stage.realizationPctOfCost * shock.recoveryMult),
    ),
  }));

  return {
    ...baseArtifact,
    plan: {
      ...baseArtifact.plan,
      prebuyShare,
      cvarCapPct,
    },
    corridors,
    waterfall,
  };
}

export interface FrontierPoint {
  budgetInr: number;
  deployedCapitalInr: number;
  unallocatedPrebuyInr: number;
  expectedNetProfitInr: number;
  expectedReturnPct: number;
  expectedAvailabilityPct: number;
  cvarPct: number;
  cvarAmountInr: number;
  marginalProfitPer10L: number | null;
  totalPrebuyUnits: number;
}

export const FRONTIER_BUDGETS = [
  1_000_000,
  2_000_000,
  3_000_000,
  4_000_000,
  5_000_000,
  6_000_000,
  7_000_000,
  8_000_000,
  9_000_000,
  10_000_000,
] as const;

export function computeFrontier(artifact: Artifacts): FrontierPoint[] {
  const points: FrontierPoint[] = [];
  let prevProfit: number | null = null;
  for (const b of FRONTIER_BUDGETS) {
    const res = solve(artifact, b);
    const totalPrebuyUnits = res.corridors.reduce((s, c) => s + c.prebuyUnits, 0);
    points.push({
      budgetInr: b,
      deployedCapitalInr: res.deployedCapitalInr,
      unallocatedPrebuyInr: res.unallocatedPrebuyInr,
      expectedNetProfitInr: res.expectedNetProfitInr,
      expectedReturnPct: res.expectedReturnPct,
      expectedAvailabilityPct: res.expectedAvailabilityPct,
      cvarPct: res.cvarPct,
      cvarAmountInr: res.cvarAmountInr,
      marginalProfitPer10L: prevProfit === null ? null : res.expectedNetProfitInr - prevProfit,
      totalPrebuyUnits,
    });
    prevProfit = res.expectedNetProfitInr;
  }
  return points;
}

export interface PinnedScenario {
  id: string;
  label: string;
  budgetInr: number;
  policy: PolicyConfig;
  shockId: StressShockId;
  plan: PlanResult;
  cvarCapPct: number;
  timestampIst: string;
}

export function formatIstClock(): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date()) + ' IST';
  } catch {
    return 'IST';
  }
}

export function exportPlanJson(
  plan: PlanResult,
  artifact: Artifacts,
  policy: PolicyConfig,
  shockId: StressShockId,
): void {
  const payload = {
    exportedAt: formatIstClock(),
    product: 'OptiVoyage AI (feat/next-gen-desk)',
    provenance: artifact.provenance,
    policy,
    stressShock: shockId,
    summary: {
      budgetInr: plan.budgetInr,
      prebuySpendInr: plan.prebuySpendInr,
      unallocatedPrebuyInr: plan.unallocatedPrebuyInr,
      expectedSpotSpendInr: Math.round(plan.expectedSpotSpendInr),
      deployedCapitalInr: Math.round(plan.deployedCapitalInr),
      expectedNetProfitInr: Math.round(plan.expectedNetProfitInr),
      expectedReturnPct: Number(plan.expectedReturnPct.toFixed(2)),
      expectedAvailabilityPct: Number(plan.expectedAvailabilityPct.toFixed(2)),
      cvarPct: Number(plan.cvarPct.toFixed(2)),
      cvarCapPct: artifact.plan.cvarCapPct,
      cvarAmountInr: Math.round(plan.cvarAmountInr),
    },
    corridors: plan.corridors.map((c) => ({
      corridorId: c.corridorId,
      name: c.corridor.name,
      bucket: c.corridor.bucket,
      supplierMode: c.corridor.supplier.mode,
      prebuyUnits: c.prebuyUnits,
      spotCapacityUnits: c.spotCapacityUnits,
      recommendedPriceInr: c.recommendedPriceInr,
      priceDeltaPct: Number(c.priceDeltaPct.toFixed(2)),
      expectedNetProfitInr: Math.round(c.expectedNetProfitInr),
      expectedReturnPct: Number(c.expectedReturnPct.toFixed(2)),
      expectedAvailabilityPct: Number(c.expectedAvailabilityPct.toFixed(2)),
      orderBy: c.recommendedBuyWindow.latestOrderDate,
      leadDays: c.recommendedBuyWindow.daysBeforeTravel,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `optivoyage_scenario_${Math.round(plan.budgetInr)}_${shockId}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface UrlDeskState {
  budgetInr?: number;
  policy?: Partial<PolicyConfig>;
  shockId?: StressShockId;
  tab?: WorkspaceTab;
}

const VALID_SHOCKS = new Set<StressShockId>(['base', 'disruption', 'boom', 'price_war', 'liquidity']);
const VALID_TABS = new Set<WorkspaceTab>(['desk', 'frontier', 'timeline', 'matrix', 'waves', 'rms', 'compare']);
const VALID_PROFILES = new Set<RiskProfileId>(['conservative', 'balanced', 'growth', 'custom']);

export function readUrlState(): UrlDeskState {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const out: UrlDeskState = {};
  const b = Number(params.get('b'));
  if (Number.isFinite(b) && b >= 1_000_000 && b <= 10_000_000) {
    out.budgetInr = Math.round(b / 100_000) * 100_000;
  }
  const s = params.get('s') as StressShockId | null;
  if (s && VALID_SHOCKS.has(s)) out.shockId = s;
  const tab = params.get('tab') as WorkspaceTab | null;
  if (tab && VALID_TABS.has(tab)) out.tab = tab;
  const p = params.get('p') as RiskProfileId | null;
  const pb = Number(params.get('pb'));
  const cv = Number(params.get('cv'));
  if (p || Number.isFinite(pb) || Number.isFinite(cv)) {
    out.policy = {};
    if (p && VALID_PROFILES.has(p)) out.policy.profileId = p;
    if (Number.isFinite(pb) && pb >= 50 && pb <= 95) out.policy.prebuySharePct = pb;
    if (Number.isFinite(cv) && cv >= 1 && cv <= 12) out.policy.cvarCapPct = cv;
  }
  return out;
}

export function writeUrlState(
  budgetInr: number,
  policy: PolicyConfig,
  shockId: StressShockId,
  tab: WorkspaceTab,
): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams();
  if (budgetInr !== 5_000_000) params.set('b', String(budgetInr));
  if (policy.profileId !== 'balanced') params.set('p', policy.profileId);
  if (policy.prebuySharePct !== 80) params.set('pb', String(policy.prebuySharePct));
  if (Math.abs(policy.cvarCapPct - 5.8) >= 0.05) params.set('cv', policy.cvarCapPct.toFixed(1));
  if (shockId !== 'base') params.set('s', shockId);
  if (tab !== 'desk') params.set('tab', tab);
  const qs = params.toString();
  const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', next);
}

/** Generate and download a standalone Markdown executive brief for the active plan. */
export function exportExecutiveBrief(
  plan: PlanResult,
  artifact: Artifacts,
  policy: PolicyConfig,
  shockId: StressShockId,
): void {
  const shock = STRESS_SHOCKS.find((s) => s.id === shockId) ?? STRESS_SHOCKS[0];
  const lines = [
    `# OptiVoyage AI — Executive Procurement Brief`,
    ``,
    `- **Generated:** ${formatIstClock()}`,
    `- **Budget Cap:** ₹${Math.round(plan.budgetInr).toLocaleString('en-IN')}`,
    `- **Risk Policy:** ${policy.profileId.toUpperCase()} (${policy.prebuySharePct}% pre-buy cap / ${100 - policy.prebuySharePct}% spot reserve, ${policy.cvarCapPct.toFixed(1)}% CVaR cap)`,
    `- **Scenario:** ${shock.label} — ${shock.description}`,
    `- **Horizon:** ${artifact.plan.horizonStart} to ${artifact.plan.horizonEnd}`,
    ``,
    `## Portfolio Summary (Synthetic 2,912-row Benchmark, seed 20260201)`,
    `- **Deployed Capital:** ₹${Math.round(plan.deployedCapitalInr).toLocaleString('en-IN')} (Unallocated: ₹${Math.round(plan.unallocatedPrebuyInr).toLocaleString('en-IN')})`,
    `- **Expected Net Profit:** ₹${Math.round(plan.expectedNetProfitInr).toLocaleString('en-IN')}`,
    `- **Expected Return:** ${plan.expectedReturnPct.toFixed(1)}%`,
    `- **Bookable Availability:** ${plan.expectedAvailabilityPct.toFixed(1)}%`,
    `- **95% Tail CVaR:** ${plan.cvarPct.toFixed(1)}% (Tail Loss ₹${Math.round(plan.cvarAmountInr).toLocaleString('en-IN')})`,
    ``,
    `## Corridor Orders`,
    `| Corridor | Bucket | Pre-Buy Qty | Rec. Price | Net Profit | Order By |`,
    `| :--- | :--- | ---: | ---: | ---: | :--- |`,
    ...plan.corridors.map(
      (c) =>
        `| ${c.corridorId} ${c.corridor.name} | ${c.corridor.bucket} | ${c.prebuyUnits} | ₹${Math.round(c.recommendedPriceInr).toLocaleString('en-IN')} | ₹${Math.round(c.expectedNetProfitInr).toLocaleString('en-IN')} | ${c.recommendedBuyWindow.latestOrderDate} (${c.recommendedBuyWindow.daysBeforeTravel}d) |`,
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `optivoyage_brief_${Math.round(plan.budgetInr)}_${shockId}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
