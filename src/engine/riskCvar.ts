import type { Artifacts, RiskContext, ScenarioSummary } from "./types";

/**
 * Seeded Monte Carlo scenario layer.
 *
 * The scenario matrix is built once per artifact load and reused by every
 * budget solve. Arrays use corridor-major layout:
 *   index = corridorIndex * pathCount + pathIndex
 * so each corridor's 5,000 paths are contiguous during price evaluation.
 *
 * Determinism: mulberry32 PRNG + Box-Muller normals, both driven only by
 * artifact.plan.mcSeed. No Math.random, Date.now, or locale-dependent calls.
 */

const Z_90 = 1.2815515655446004;
const NEGATIVE_DEMAND_CANCEL_CORR = 0.35;
const MIN_CANCEL_RATE = 0.015;
const MAX_CANCEL_RATE = 0.45;

/**
 * Stress dispersion floor applied to every corridor's demand sigma.
 *
 * The planning week is a single week per corridor, so understated quantile
 * spreads translate directly into underpriced tail risk. We therefore hold
 * lognormal demand dispersion at a minimum of 0.42 (within the calibrated
 * 0.34-0.42 stress band) so the 95% CVaR carries real-but-capped downside
 * across the Rs 30L / Rs 50L / Rs 80L budget presets.
 */
const STRESS_DEMAND_SIGMA_FLOOR = 0.42;

class NormalGenerator {
  private state: number;
  private hasSpare = false;
  private spare = 0;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  private uniform(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  next(): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return this.spare;
    }
    const u1 = Math.max(this.uniform(), 1e-12);
    const u2 = this.uniform();
    const radius = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    this.spare = radius * Math.sin(angle);
    this.hasSpare = true;
    return radius * Math.cos(angle);
  }
}

function cholesky(matrix: number[][]): number[][] {
  const size = matrix.length;
  if (size === 0 || matrix.some((row) => row.length !== size)) {
    throw new Error("Risk correlation matrix must be non-empty and square");
  }
  const lower: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col <= row; col += 1) {
      let sum = matrix[row][col];
      for (let k = 0; k < col; k += 1) {
        sum -= lower[row][k] * lower[col][k];
      }
      if (row === col) {
        lower[row][col] = Math.sqrt(Math.max(sum, 1e-12));
      } else {
        lower[row][col] = sum / lower[col][col];
      }
    }
  }
  return lower;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Demand dispersion for each corridor.
 *
 * The model's q10/q90 spread is converted to lognormal sigma. When q90 is
 * censored at capacity, the upper spread is understated; we therefore apply
 * a floor of max(STRESS_DEMAND_SIGMA_FLOOR, 1.5x holdout MAPE), combining the
 * calibrated stress band with a conservative residual-dispersion estimate
 * derived from the exported model validation metrics.
 */
function deriveDemandSigma(artifact: Artifacts, corridorIndex: number): number {
  const corridor = artifact.corridors[corridorIndex];
  const { q10, q50, q90 } = corridor.forecast;
  const mapeFloor = Math.max(
    STRESS_DEMAND_SIGMA_FLOOR,
    (artifact.model.holdout.mapePct / 100) * 1.5,
  );
  let quantileSigma = 0.15;

  if (q10 > 0 && q50 > 0 && q90 > q10) {
    quantileSigma = (Math.log(q90) - Math.log(q10)) / (2 * Z_90);
    if (q90 >= corridor.capacityUnits) {
      const lowerHalfSigma = Math.log(q50 / q10) / Z_90;
      quantileSigma = Math.max(quantileSigma, lowerHalfSigma);
    }
  }
  return clamp(Math.max(quantileSigma, mapeFloor), 0.04, 0.45);
}

/**
 * Precompute the seeded 5,000-path base demand and cancellation matrices.
 * Call once per artifact object; solve() caches the returned context.
 */
export function buildRiskContext(artifact: Artifacts): RiskContext {
  const paths = artifact.plan.mcPaths;
  const corridorCount = artifact.corridors.length;
  if (!Number.isInteger(paths) || paths <= 0) {
    throw new Error("plan.mcPaths must be a positive integer");
  }
  if (corridorCount === 0) {
    throw new Error("Artifact must contain at least one corridor");
  }
  if (artifact.risk.correlationMatrix.length !== corridorCount) {
    throw new Error("Risk correlation matrix size must match corridor count");
  }

  const lower = cholesky(artifact.risk.correlationMatrix);
  const rng = new NormalGenerator(artifact.plan.mcSeed);

  const baseGrossDemand = new Float64Array(paths * corridorCount);
  const cancellationRates = new Float64Array(paths * corridorCount);
  const baseNetDemand = new Float64Array(paths * corridorCount);
  const demandSigmas = new Float64Array(corridorCount);

  for (let c = 0; c < corridorCount; c += 1) {
    demandSigmas[c] = deriveDemandSigma(artifact, c);
  }

  const independent = new Float64Array(corridorCount);
  const correlated = new Float64Array(corridorCount);
  const cancelIndependent = new Float64Array(corridorCount);
  const cancelCorrelated = new Float64Array(corridorCount);

  const cancelWeight = Math.sqrt(1 - NEGATIVE_DEMAND_CANCEL_CORR ** 2);

  for (let p = 0; p < paths; p += 1) {
    for (let c = 0; c < corridorCount; c += 1) {
      independent[c] = rng.next();
    }
    for (let c = 0; c < corridorCount; c += 1) {
      let value = 0;
      for (let k = 0; k <= c; k += 1) {
        value += lower[c][k] * independent[k];
      }
      correlated[c] = value;
    }
    for (let c = 0; c < corridorCount; c += 1) {
      const corridor = artifact.corridors[c];
      const medianDemand = Math.max(corridor.forecast.q50, 0);
      // Median-preserving lognormal demand at the reference selling price.
      baseGrossDemand[c * paths + p] = medianDemand * Math.exp(demandSigmas[c] * correlated[c]);
    }

    for (let c = 0; c < corridorCount; c += 1) {
      cancelIndependent[c] = rng.next();
    }
    for (let c = 0; c < corridorCount; c += 1) {
      let value = 0;
      for (let k = 0; k <= c; k += 1) {
        value += lower[c][k] * cancelIndependent[k];
      }
      cancelCorrelated[c] = value;
    }
    for (let c = 0; c < corridorCount; c += 1) {
      const economics = artifact.corridors[c].economics;
      const meanCancel = clamp(economics.expectedCancellationPct / 100, MIN_CANCEL_RATE, MAX_CANCEL_RATE);
      // Weak demand shocks coincide with higher cancellation pressure.
      const cancelShock =
        -NEGATIVE_DEMAND_CANCEL_CORR * correlated[c] + cancelWeight * cancelCorrelated[c];
      const rate = meanCancel * (1 + economics.cancelRateSigma * cancelShock);
      const clampedRate = clamp(rate, MIN_CANCEL_RATE, MAX_CANCEL_RATE);
      const index = c * paths + p;
      cancellationRates[index] = clampedRate;
      baseNetDemand[index] = baseGrossDemand[index] * (1 - clampedRate);
    }
  }

  return {
    paths,
    corridorCount,
    baseGrossDemand,
    cancellationRates,
    baseNetDemand,
    demandSigmas,
  };
}

/** Linear-interpolated percentile on an ascending-sorted array. */
function percentileSorted(sorted: Float64Array, quantile: number): number {
  const lastIndex = sorted.length - 1;
  if (lastIndex <= 0) {
    return sorted[0] ?? 0;
  }
  const position = clamp(quantile, 0, 1) * lastIndex;
  const lowerIndex = Math.floor(position);
  const upperIndex = Math.min(lastIndex, lowerIndex + 1);
  const weight = position - lowerIndex;
  return sorted[lowerIndex] * (1 - weight) + sorted[upperIndex] * weight;
}

export interface RiskMetrics {
  cvarPct: number;
  varPct: number;
  cvarAmountInr: number;
  scenarioSummary: ScenarioSummary;
}

/**
 * CVaR convention:
 *   tailCount = floor(N * alpha)                 (250 of 5,000 paths at alpha = 5%)
 *   cvarAmount = mean(max(0, -portfolioProfit))  over the tailCount lowest-profit paths
 *   cvarPct = cvarAmount / maxBudgetInr * 100
 * It is a positive percentage representing expected tail loss, floored at zero
 * because positive-profit tail scenarios have no loss.
 *
 * VaR is the positive loss at the alpha percentile of portfolio profit:
 *   varPct = max(0, -percentile(portfolioProfit, alpha)) / maxBudgetInr * 100.
 */
export function computeRiskMetrics(
  scenarioPnl: Float64Array,
  maxBudgetInr: number,
  alpha: number,
): RiskMetrics {
  const sorted = Float64Array.from(scenarioPnl);
  sorted.sort();
  const pathCount = sorted.length;
  const tailCount = Math.max(1, Math.floor(pathCount * alpha));

  let tailLossSum = 0;
  for (let i = 0; i < tailCount; i += 1) {
    tailLossSum += Math.max(0, -sorted[i]);
  }
  const cvarAmountInr = tailCount > 0 ? tailLossSum / tailCount : 0;
  const budget = maxBudgetInr > 0 ? maxBudgetInr : 0;

  const percentile05 = percentileSorted(sorted, alpha);
  const varAmount = Math.max(0, -percentile05);

  const scenarioSummary: ScenarioSummary = {
    minimumInr: sorted[0] ?? 0,
    percentile05Inr: percentile05,
    medianInr: percentileSorted(sorted, 0.5),
    percentile95Inr: percentileSorted(sorted, 0.95),
    maximumInr: sorted[pathCount - 1] ?? 0,
  };

  return {
    cvarPct: budget > 0 ? (cvarAmountInr / budget) * 100 : 0,
    varPct: budget > 0 ? (varAmount / budget) * 100 : 0,
    cvarAmountInr,
    scenarioSummary,
  };
}
