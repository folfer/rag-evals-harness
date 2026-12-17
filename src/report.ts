import type { CaseResult, Summary } from './metrics.ts';

const pct = (x: number) => (Number.isNaN(x) ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const usd = (x: number) => `$${x.toFixed(4)}`;
const oneLine = (s: string, max = 220) => {
  const t = s.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
};
const src = (s: { rfc: number; section: string }) => `${s.rfc} §${s.section}`;

// Everything that went wrong, most severe first.
export function failures(results: CaseResult[]) {
  const out: { id: string; issue: string; r: CaseResult }[] = [];
  for (const r of results) {
    if (r.error) out.push({ id: r.id, issue: 'request error', r });
    else if (!r.answerable && !r.refused) out.push({ id: r.id, issue: 'answered an unanswerable question', r });
    else if (r.verdict?.correctness === 'incorrect') out.push({ id: r.id, issue: 'incorrect answer', r });
    else if (r.answerable && r.refused) out.push({ id: r.id, issue: 'false refusal', r });
    else if (r.verdict?.faithful === false) out.push({ id: r.id, issue: 'unfaithful to cited passages', r });
    else if (r.verdict?.correctness === 'partial') out.push({ id: r.id, issue: 'partially correct', r });
    else if (r.answerable && r.rank === null) out.push({ id: r.id, issue: 'expected section not retrieved', r });
  }
  return out;
}

export function renderMarkdown(s: Summary, results: CaseResult[], meta: Record<string, string>): string {
  const lines = [
    `# RAG eval report`,
    '',
    Object.entries(meta)
      .map(([k, v]) => `- **${k}:** ${v}`)
      .join('\n'),
    '',
    `## Summary`,
    '',
    `| Metric | Value |`,
    `|---|---|`,
    `| Retrieval hit@1 / hit@3 / hit@6 (n=${s.retrieval.n}) | ${pct(s.retrieval.hitAt1)} / ${pct(s.retrieval.hitAt3)} / ${pct(s.retrieval.hitAt6)} |`,
    `| Retrieval MRR | ${s.retrieval.mrr.toFixed(3)} |`,
    `| Answer correctness score (correct=1, partial=0.5) | ${pct(s.generation.correctnessScore)} |`,
    `| Correct / partial / incorrect / falsely refused | ${s.generation.correct} / ${s.generation.partial} / ${s.generation.incorrect} / ${s.generation.falseRefusals} |`,
    `| Faithfulness (claims supported by cited passages) | ${pct(s.generation.faithfulness)} |`,
    `| Answer cites an expected section | ${pct(s.generation.citedExpectedSection)} |`,
    `| Refusal accuracy on unanswerable (n=${s.refusal.n}) | ${pct(s.refusal.refusalAccuracy)} |`,
    `| False-refusal rate on answerable | ${pct(s.refusal.falseRefusalRate)} |`,
    `| Judge vs reference labels: accuracy / Cohen's kappa (n=${s.judgeAgreement.n}) | ${pct(s.judgeAgreement.accuracy)} / ${s.judgeAgreement.kappa.toFixed(2)} |`,
    `| RAG latency p50 / p95 | ${s.latency.p50Ms} ms / ${s.latency.p95Ms} ms |`,
    `| Cost: RAG answers / judge | ${usd(s.cost.ragUsd)} / ${usd(s.cost.judgeUsd)} |`,
    `| Request errors | ${s.errors} of ${s.cases} |`,
    '',
    `## Failures`,
    '',
  ];
  const fails = failures(results);
  if (!fails.length) lines.push('None.', '');
  for (const { id, issue, r } of fails) {
    lines.push(`### ${id}: ${issue}`, '', `- **Q:** ${r.question}`);
    if (r.reference) lines.push(`- **Reference:** ${oneLine(r.reference)}`);
    lines.push(`- **Answer:** ${oneLine(r.error ?? r.answer)}`);
    lines.push(
      `- **Expected:** ${r.expected.map(src).join(', ') || '(refusal)'} · **Retrieved:** ${r.retrieved.map(src).join(', ')}`,
    );
    if (r.verdict)
      lines.push(`- **Judge:** ${r.verdict.correctness}, faithful=${r.verdict.faithful}: ${oneLine(r.verdict.reasoning)}`);
    lines.push('');
  }
  lines.push(`## All cases`, '', `| id | rank | refused | correctness | faithful | latency |`, `|---|---|---|---|---|---|`);
  for (const r of results)
    lines.push(
      `| ${r.id} | ${r.rank ?? '-'} | ${r.refused ? 'yes' : 'no'} | ${r.verdict?.correctness ?? '-'} | ${r.verdict?.faithful ?? '-'} | ${r.latencyMs} ms |`,
    );
  return lines.join('\n') + '\n';
}
