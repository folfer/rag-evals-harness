import { generateText, Output, type LanguageModel } from 'ai';
import { z } from 'zod';
import { costUsd, providerOptions } from './llm.ts';

export const Verdict = z.object({
  correctness: z
    .enum(['correct', 'partial', 'incorrect'])
    .describe('Agreement of the candidate answer with the reference answer, per the rubric.'),
  faithful: z
    .boolean()
    .nullable()
    .describe('True if every factual claim is supported by the cited passages; null if no passages were given.'),
  reasoning: z.string().describe('One or two short sentences justifying the grades.'),
});
export type Verdict = z.infer<typeof Verdict>;

export const RUBRIC = `You grade answers produced by a retrieval-augmented tutor about post-quantum cryptography RFCs.
You receive a QUESTION, a REFERENCE answer written by the dataset author, a CANDIDATE answer and the PASSAGES the candidate cited.

correctness:
- "correct": the candidate states the key facts of the reference and contradicts none of them. Extra accurate detail is fine.
- "partial": at least one key fact is right, but another key fact is missing or imprecise; nothing contradicts the reference.
- "incorrect": the candidate contradicts the reference on a key fact, or misses the main point.
Numbers, byte sizes, codepoints and orderings are key facts: a wrong number makes the answer incorrect.

faithful:
- true if every factual claim in the candidate is supported by the passages, false otherwise.
- null if no passages are provided.

Judge only what is written. Do not reward length or confident tone.`;

export function buildJudgePrompt(question: string, reference: string, answer: string, passages: string[]): string {
  const ctx = passages.length ? passages.map((p, i) => `[${i + 1}] ${p}`).join('\n\n') : '(none provided)';
  return `QUESTION:\n${question}\n\nREFERENCE:\n${reference}\n\nCANDIDATE:\n${answer}\n\nPASSAGES:\n${ctx}`;
}

export async function judge(
  model: LanguageModel,
  modelId: string,
  input: { question: string; reference: string; answer: string; passages: string[] },
) {
  const res = await generateText({
    model,
    instructions: RUBRIC,
    prompt: buildJudgePrompt(input.question, input.reference, input.answer, input.passages),
    output: Output.object({ schema: Verdict, name: 'verdict' }),
    temperature: 0,
    providerOptions,
    abortSignal: AbortSignal.timeout(60_000),
  });
  return { verdict: res.output, costUsd: costUsd(modelId, res.usage) ?? 0 };
}
