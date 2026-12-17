import { describe, expect, it } from 'vitest';
import { summarize, type CaseResult } from '../src/metrics.ts';
import { failures, renderMarkdown } from '../src/report.ts';

const r = (over: Partial<CaseResult>): CaseResult => ({
  id: 'x',
  question: 'Q?',
  answerable: true,
  expected: [{ rfc: 10024, section: '7.1' }],
  reference: 'Ref',
  answer: 'A [1]',
  refused: false,
  citations: [],
  retrieved: [{ rfc: 10024, section: '7.1' }],
  rank: 1,
  citedExpected: true,
  verdict: { correctness: 'correct', faithful: true, reasoning: 'ok' },
  latencyMs: 1200,
  ragCostUsd: 0.0007,
  judgeCostUsd: 0.0003,
  ...over,
});

describe('failures', () => {
  it('flags the right issue per case and skips clean ones', () => {
    const list = failures([
      r({ id: 'ok' }),
      r({ id: 'wrong', verdict: { correctness: 'incorrect', faithful: true, reasoning: '' } }),
      r({ id: 'leak', answerable: false, expected: [], reference: null }),
      r({ id: 'shy', refused: true, verdict: null }),
      r({ id: 'miss', rank: null }),
    ]);
    expect(list.map((f) => [f.id, f.issue])).toEqual([
      ['wrong', 'incorrect answer'],
      ['leak', 'answered an unanswerable question'],
      ['shy', 'false refusal'],
      ['miss', 'expected section not retrieved'],
    ]);
  });
});

describe('renderMarkdown', () => {
  it('renders summary rows, failures and the per-case table', () => {
    const results = [r({ id: 'q01' }), r({ id: 'q02', refused: true, verdict: null, rank: 3 })];
    const md = renderMarkdown(summarize(results, []), results, { date: '2026-12-17' });
    expect(md).toContain('- **date:** 2026-12-17');
    expect(md).toContain('| Retrieval hit@1 / hit@3 / hit@6 (n=2) | 50.0% / 100.0% / 100.0% |');
    expect(md).toContain('### q02: false refusal');
    expect(md).toContain('| q01 | 1 | no | correct | true | 1200 ms |');
  });
});
