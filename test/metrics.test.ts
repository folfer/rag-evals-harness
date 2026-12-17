import { describe, expect, it } from 'vitest';
import {
  cohenKappa,
  firstRelevantRank,
  hitAtK,
  isRefusal,
  percentile,
  reciprocalRank,
  summarize,
  type CaseResult,
} from '../src/metrics.ts';

const s = (rfc: number, section: string) => ({ rfc, section });

describe('retrieval metrics', () => {
  const ranked = [s(9958, '3.1'), s(10024, '4.3'), s(10024, '5')];

  it('finds the 1-based rank of the first expected section (any of several acceptable)', () => {
    expect(firstRelevantRank(ranked, [s(10024, '5'), s(10024, '4.3')])).toBe(2);
    expect(firstRelevantRank(ranked, [s(9954, '1.4')])).toBeNull();
    expect(firstRelevantRank(ranked, [s(10024, '4')])).toBeNull(); // exact section match, no prefix
  });

  it('computes hit@k and reciprocal rank', () => {
    expect([hitAtK(2, 1), hitAtK(2, 3), hitAtK(null, 6)]).toEqual([0, 1, 0]);
    expect([reciprocalRank(1), reciprocalRank(4), reciprocalRank(null)]).toEqual([1, 0.25, 0]);
  });
});

describe('helpers', () => {
  it('detects refusals', () => {
    expect(isRefusal("I don't know")).toBe(true);
    expect(isRefusal('i dont know.')).toBe(true);
    expect(isRefusal('The answer is 4588 [1]. I don’t know more.')).toBe(false);
  });

  it('computes nearest-rank percentiles', () => {
    const xs = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
    expect(percentile(xs, 50)).toBe(500);
    expect(percentile(xs, 95)).toBe(1000);
    expect(percentile([], 95)).toBeNaN();
  });

  it("computes Cohen's kappa", () => {
    const a = [true, true, false, false];
    expect(cohenKappa(a, a)).toBe(1);
    expect(cohenKappa(a, [false, false, true, true])).toBe(-1);
    // 3/4 observed agreement, 1/2 expected by chance -> 0.5
    expect(cohenKappa(a, [true, false, false, false])).toBeCloseTo(0.5, 10);
  });
});

describe('summarize', () => {
  const base: Omit<CaseResult, 'id' | 'answerable' | 'refused' | 'rank' | 'verdict'> = {
    question: 'q',
    expected: [s(1, '1')],
    reference: 'r',
    answer: 'a [1]',
    citations: [],
    retrieved: [],
    citedExpected: true,
    latencyMs: 1000,
    ragCostUsd: 0.001,
    judgeCostUsd: 0.0005,
  };
  const v = (correctness: 'correct' | 'partial' | 'incorrect', faithful: boolean | null = true) => ({
    correctness,
    faithful,
    reasoning: '',
  });
  const results: CaseResult[] = [
    { ...base, id: 'a', answerable: true, refused: false, rank: 1, verdict: v('correct') },
    { ...base, id: 'b', answerable: true, refused: false, rank: 2, verdict: v('partial', false) },
    { ...base, id: 'c', answerable: true, refused: true, rank: null, verdict: null }, // false refusal
    { ...base, id: 'd', answerable: false, expected: [], refused: true, rank: null, verdict: null },
    { ...base, id: 'e', answerable: false, expected: [], refused: false, rank: null, verdict: null },
  ];

  it('aggregates retrieval, generation, refusal and cost', () => {
    const sum = summarize(results, []);
    expect(sum.retrieval).toMatchObject({ n: 3, hitAt1: 1 / 3, hitAt3: 2 / 3, mrr: 0.5 });
    expect(sum.generation).toMatchObject({ correct: 1, partial: 1, falseRefusals: 1, faithfulness: 0.5 });
    expect(sum.generation.correctnessScore).toBeCloseTo(0.5, 10); // (1 + 0.5 + 0) / 3
    expect(sum.refusal).toMatchObject({ n: 2, correctRefusals: 1, refusalAccuracy: 0.5 });
    expect(sum.refusal.falseRefusalRate).toBeCloseTo(1 / 3, 10);
    expect(sum.cost.ragUsd).toBeCloseTo(0.005, 10);
  });

  it('measures judge agreement against reference labels', () => {
    const sum = summarize(results, [
      { id: 'c1', referenceLabel: 'correct', verdict: v('correct') },
      { id: 'c2', referenceLabel: 'incorrect', verdict: v('incorrect') },
      { id: 'c3', referenceLabel: 'incorrect', verdict: v('partial') }, // partial counts as "not correct"
      { id: 'c4', referenceLabel: 'correct', verdict: v('incorrect') },
    ]);
    expect(sum.judgeAgreement.accuracy).toBe(0.75);
    expect(sum.judgeAgreement.kappa).toBeCloseTo(0.5, 10);
  });
});
