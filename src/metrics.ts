import type { Source } from './client.ts';
import type { Verdict } from './judge.ts';

export type CaseResult = {
  id: string;
  question: string;
  answerable: boolean;
  expected: Source[];
  reference: string | null;
  answer: string;
  refused: boolean;
  citations: Source[];
  retrieved: Source[];
  rank: number | null; // 1-based rank of the first expected section in `retrieved`
  citedExpected: boolean;
  verdict: Verdict | null;
  latencyMs: number;
  ragCostUsd: number;
  judgeCostUsd: number;
  error?: string;
};

export type CalibrationResult = { id: string; referenceLabel: 'correct' | 'incorrect'; verdict: Verdict };

const same = (a: Source, b: Source) => a.rfc === b.rfc && a.section === b.section;

export function firstRelevantRank(ranked: Source[], expected: Source[]): number | null {
  const i = ranked.findIndex((r) => expected.some((e) => same(r, e)));
  return i === -1 ? null : i + 1;
}

export const hitAtK = (rank: number | null, k: number) => (rank !== null && rank <= k ? 1 : 0);
export const reciprocalRank = (rank: number | null) => (rank === null ? 0 : 1 / rank);
export const isRefusal = (answer: string) => /^\s*i don['’]?t know/i.test(answer);

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

// Nearest-rank percentile.
export function percentile(xs: number[], p: number): number {
  if (!xs.length) return NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

// Cohen's kappa for two binary raters: agreement corrected for chance.
export function cohenKappa(a: boolean[], b: boolean[]): number {
  const n = a.length;
  const observed = a.filter((x, i) => x === b[i]).length / n;
  const pa = a.filter(Boolean).length / n;
  const pb = b.filter(Boolean).length / n;
  const expected = pa * pb + (1 - pa) * (1 - pb);
  return expected === 1 ? 1 : (observed - expected) / (1 - expected);
}

const SCORE = { correct: 1, partial: 0.5, incorrect: 0 } as const;

export function summarize(results: CaseResult[], calibration: CalibrationResult[]) {
  const ok = results.filter((r) => !r.error);
  const answerable = ok.filter((r) => r.answerable);
  const unanswerable = ok.filter((r) => !r.answerable);
  const answered = answerable.filter((r) => !r.refused);
  const judged = answered.filter((r) => r.verdict);
  const faithJudged = judged.filter((r) => r.verdict!.faithful !== null);
  const count = (label: keyof typeof SCORE) => judged.filter((r) => r.verdict!.correctness === label).length;
  const judgeSays = calibration.map((c) => c.verdict.correctness === 'correct');
  const humanSays = calibration.map((c) => c.referenceLabel === 'correct');

  return {
    cases: results.length,
    errors: results.length - ok.length,
    retrieval: {
      n: answerable.length,
      hitAt1: mean(answerable.map((r) => hitAtK(r.rank, 1))),
      hitAt3: mean(answerable.map((r) => hitAtK(r.rank, 3))),
      hitAt6: mean(answerable.map((r) => hitAtK(r.rank, 6))),
      mrr: mean(answerable.map((r) => reciprocalRank(r.rank))),
    },
    generation: {
      n: answerable.length,
      // A false refusal scores 0: the user got no answer.
      correctnessScore: mean(answerable.map((r) => (r.verdict ? SCORE[r.verdict.correctness] : 0))),
      correct: count('correct'),
      partial: count('partial'),
      incorrect: count('incorrect'),
      falseRefusals: answerable.length - answered.length,
      faithfulness: mean(faithJudged.map((r) => (r.verdict!.faithful ? 1 : 0))),
      citedExpectedSection: mean(answered.map((r) => (r.citedExpected ? 1 : 0))),
    },
    refusal: {
      n: unanswerable.length,
      correctRefusals: unanswerable.filter((r) => r.refused).length,
      refusalAccuracy: mean(unanswerable.map((r) => (r.refused ? 1 : 0))),
      falseRefusalRate: mean(answerable.map((r) => (r.refused ? 1 : 0))),
    },
    judgeAgreement: {
      n: calibration.length,
      accuracy: mean(calibration.map((_, i) => (judgeSays[i] === humanSays[i] ? 1 : 0))),
      kappa: calibration.length ? cohenKappa(judgeSays, humanSays) : NaN,
    },
    latency: {
      p50Ms: percentile(ok.map((r) => r.latencyMs), 50),
      p95Ms: percentile(ok.map((r) => r.latencyMs), 95),
    },
    cost: {
      ragUsd: ok.reduce((s, r) => s + r.ragCostUsd, 0),
      judgeUsd: ok.reduce((s, r) => s + r.judgeCostUsd, 0),
    },
  };
}

export type Summary = ReturnType<typeof summarize>;
