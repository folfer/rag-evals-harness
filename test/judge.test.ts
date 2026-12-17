import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { buildJudgePrompt, judge } from '../src/judge.ts';

const mock = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 500, noCache: 500, cacheRead: 0, cacheWrite: undefined },
        outputTokens: { total: 50, text: 50, reasoning: undefined },
      },
      warnings: [],
    },
  });

describe('buildJudgePrompt', () => {
  it('includes every input and numbers the passages', () => {
    const p = buildJudgePrompt('Q?', 'Ref.', 'Cand [1].', ['RFC 10024 §7.1: Value: 4588']);
    expect(p).toContain('QUESTION:\nQ?');
    expect(p).toContain('REFERENCE:\nRef.');
    expect(p).toContain('CANDIDATE:\nCand [1].');
    expect(p).toContain('[1] RFC 10024 §7.1: Value: 4588');
  });

  it('says so when there are no passages', () => {
    expect(buildJudgePrompt('Q', 'R', 'A', [])).toContain('PASSAGES:\n(none provided)');
  });
});

describe('judge', () => {
  it('parses the structured verdict and prices the call', async () => {
    const model = mock('{"correctness":"partial","faithful":true,"reasoning":"Misses the byte size."}');
    const r = await judge(model, 'deepseek-flash', { question: 'Q', reference: 'R', answer: 'A', passages: ['p'] });
    expect(r.verdict).toEqual({ correctness: 'partial', faithful: true, reasoning: 'Misses the byte size.' });
    expect(r.costUsd).toBeCloseTo((500 * 0.3 + 50 * 1.2) / 1e6, 12);
    expect(model.doGenerateCalls[0].responseFormat).toMatchObject({ type: 'json' });
  });

  it('rejects output that does not match the rubric schema', async () => {
    const model = mock('{"correctness":"mostly right","faithful":true,"reasoning":"x"}');
    await expect(judge(model, 'x', { question: 'Q', reference: 'R', answer: 'A', passages: [] })).rejects.toThrow();
  });
});
