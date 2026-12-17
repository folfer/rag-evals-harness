import { z } from 'zod';

export const Source = z.object({ rfc: z.number(), section: z.string(), title: z.string().optional() });
export type Source = z.infer<typeof Source>;

// The contract this harness expects from POST /ask. Validated, because it's an external service.
export const AskResponse = z.object({
  answer: z.string(),
  citations: z.array(Source.extend({ content: z.string().optional() })),
  retrieved: z.array(Source).optional(), // ranked retrieval list; falls back to citations when absent
  refused: z.string().nullable().optional(),
  model: z.string().optional(),
  latencyMs: z.number().optional(),
  costUsd: z.number().nullable().optional(),
});
export type AskResponse = z.infer<typeof AskResponse>;

export async function askApi(baseUrl: string, question: string): Promise<AskResponse & { roundTripMs: number }> {
  const started = performance.now();
  const res = await fetch(`${baseUrl}/ask`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`POST /ask -> HTTP ${res.status}: ${await res.text()}`);
  const body = AskResponse.parse(await res.json());
  return { ...body, roundTripMs: Math.round(performance.now() - started) };
}
