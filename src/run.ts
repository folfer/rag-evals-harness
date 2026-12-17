import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { askApi, Source } from './client.ts';
import { judge } from './judge.ts';
import { getModel, modelId } from './llm.ts';
import { firstRelevantRank, isRefusal, summarize, type CalibrationResult, type CaseResult } from './metrics.ts';
import { renderMarkdown } from './report.ts';

const Golden = z.array(
  z.object({ id: z.string(), question: z.string(), expected: z.array(Source), reference: z.string().nullable() }),
);
const Calibration = z.array(
  z.object({ id: z.string(), goldenId: z.string(), answer: z.string(), referenceLabel: z.enum(['correct', 'incorrect']) }),
);

// DeepSeek has no native JSON-schema mode, so the AI SDK injects the schema into the prompt and warns on every
// judge call. Known and expected; the zod schema still validates every verdict.
globalThis.AI_SDK_LOG_WARNINGS = false;

const baseUrl = process.env.RAG_API_URL ?? 'http://localhost:3000';
const limit = Number(process.env.EVAL_LIMIT || Infinity); // empty string (e.g. from CI inputs) = all
const golden = Golden.parse(JSON.parse(await readFile('data/golden.json', 'utf8'))).slice(0, limit);
const calibrationSet = Calibration.parse(JSON.parse(await readFile('data/judge-calibration.json', 'utf8')));
const model = getModel();
const judgeModelId = modelId();

// ponytail: sequential on purpose (gentle on the API under test and on rate limits). Add a small pool if the set grows.
const results: CaseResult[] = [];
let answerModel = 'unknown';
for (const g of golden) {
  const answerable = g.expected.length > 0;
  const base = { id: g.id, question: g.question, answerable, expected: g.expected, reference: g.reference };
  try {
    const res = await askApi(baseUrl, g.question);
    answerModel = res.model ?? answerModel;
    const retrieved = res.retrieved ?? res.citations;
    const refused = isRefusal(res.answer);
    const answered = answerable && !refused;
    const j = answered
      ? await judge(model, judgeModelId, {
          question: g.question,
          reference: g.reference ?? '',
          answer: res.answer,
          passages: res.citations.map((c) => `RFC ${c.rfc} §${c.section}: ${c.content ?? '(text not returned)'}`),
        })
      : null;
    results.push({
      ...base,
      answer: res.answer,
      refused,
      citations: res.citations.map(({ rfc, section }) => ({ rfc, section })),
      retrieved: retrieved.map(({ rfc, section }) => ({ rfc, section })),
      rank: firstRelevantRank(retrieved, g.expected),
      citedExpected: firstRelevantRank(res.citations, g.expected) !== null,
      verdict: j?.verdict ?? null,
      latencyMs: res.roundTripMs,
      ragCostUsd: res.costUsd ?? 0,
      judgeCostUsd: j?.costUsd ?? 0,
    });
  } catch (err) {
    results.push({
      ...base,
      answer: '',
      refused: false,
      citations: [],
      retrieved: [],
      rank: null,
      citedExpected: false,
      verdict: null,
      latencyMs: 0,
      ragCostUsd: 0,
      judgeCostUsd: 0,
      error: String(err),
    });
  }
  const r = results.at(-1)!;
  console.log(`${r.id} rank=${r.rank ?? '-'} refused=${r.refused} ${r.verdict?.correctness ?? ''} ${r.error ?? ''}`);
}

// Judge calibration: grade fixed answers that carry reference labels, then measure agreement.
const calibration: CalibrationResult[] = [];
for (const c of calibrationSet) {
  const g = golden.find((x) => x.id === c.goldenId);
  if (!g?.reference) continue;
  const { verdict } = await judge(model, judgeModelId, {
    question: g.question,
    reference: g.reference,
    answer: c.answer,
    passages: [],
  });
  calibration.push({ id: c.id, referenceLabel: c.referenceLabel, verdict });
}

const summary = summarize(results, calibration);
const stamp = new Date().toISOString();
const meta = {
  date: stamp,
  'RAG API': baseUrl,
  'answer model (reported by API)': answerModel,
  'judge model': judgeModelId,
  cases: `${golden.length} (${golden.filter((g) => g.expected.length).length} answerable, ${golden.filter((g) => !g.expected.length).length} unanswerable)`,
};
await mkdir('reports', { recursive: true });
await writeFile('reports/latest.json', JSON.stringify({ meta, summary, results, calibration }, null, 2));
await writeFile('reports/latest.md', renderMarkdown(summary, results, meta));
console.log(`\n${JSON.stringify(summary, null, 2)}\n\nWrote reports/latest.md and reports/latest.json`);
