# RAG Evals Harness

> A small, honest evaluation harness for a RAG API: retrieval hit@k and MRR, LLM-judged correctness and faithfulness, refusal checks, and a judge that is itself checked against reference labels.

[![CI](https://github.com/folfer/rag-evals-harness/actions/workflows/ci.yml/badge.svg)](https://github.com/folfer/rag-evals-harness/actions/workflows/ci.yml) ![License: MIT](https://img.shields.io/badge/license-MIT-blue) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)

## What this demonstrates

- **A golden set with ground truth for retrieval *and* answers**: 39 questions over four post-quantum IETF RFCs. Each answerable question lists the section(s) that hold the answer and a short reference answer. Six questions are deliberately unanswerable from the corpus.
- **Separate retrieval and generation metrics**: hit@1/3/6 and MRR come from the ranked passages the API returns. Correctness and faithfulness come from an LLM judge with a written rubric and schema-validated output (zod).
- **Refusal measured both ways**: the system must say "I don't know" on unanswerable questions, and it is penalized for saying it on answerable ones.
- **A judge you can check**: before you trust the judge, it grades 14 fixed answers with known labels and the report shows accuracy and Cohen's kappa. You can swap in your own human labels (see below).
- **CI that costs nothing**: unit tests run offline on every PR. The paid, live eval is a separate manual workflow.

## Architecture

```mermaid
flowchart LR
  G[data/golden.json<br/>39 questions<br/>expected sections + reference answers] --> R[run.ts]
  R -->|POST /ask| API[RAG API under test<br/>e.g. pqc-rag-tutor]
  API -->|answer, citations, retrieved| R
  R --> M1[hit@k, MRR<br/>refusal checks]
  R -->|question + reference + answer + cited passages| J[LLM judge<br/>rubric + zod schema]
  C[data/judge-calibration.json<br/>14 answers + reference labels] --> J
  J --> M2[correctness, faithfulness<br/>judge agreement, kappa]
  M1 --> OUT[reports/*.md + *.json]
  M2 --> OUT
```

## Quick start

Requirements: Node 24 and pnpm. You also need a RAG API that is running and exposes `POST /ask` with `{question}` and returns `{answer, citations: [{rfc, section, content?}], retrieved?}`. The reference target is [pqc-rag-tutor](https://github.com/folfer/pqc-rag-tutor).

```bash
pnpm install
cp .env.example .env         # DEEPSEEK_API_KEY for the judge; RAG_API_URL if not localhost:3000
pnpm eval                    # writes reports/latest.md and reports/latest.json
EVAL_LIMIT=5 pnpm eval       # smoke run on the first 5 questions
```

Offline tests and typecheck:

```bash
pnpm test && pnpm typecheck
```

### CI

- `.github/workflows/ci.yml` runs on every push and pull request: install, typecheck and unit tests. It uses no secrets and no network calls to LLMs.
- `.github/workflows/eval.yml` is manual (`workflow_dispatch`). It is not triggered automatically and has not been run from this repository. To use it:
  1. Add a repository secret `DEEPSEEK_API_KEY` (Settings → Secrets and variables → Actions).
  2. Deploy the RAG API somewhere the GitHub runner can reach.
  3. Run *Actions → Eval (manual) → Run workflow* with `rag_api_url` and an optional `limit`.

  The report is appended to the job summary and uploaded as the `eval-report` artifact.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `RAG_API_URL` | `http://localhost:3000` | Base URL of the API under test |
| `EVAL_LIMIT` | all | Only run the first N golden questions |
| `LLM_PROVIDER` | `deepseek` | Judge provider: `deepseek`, `openai`, `anthropic` or `ollama` |
| `LLM_MODEL` | `deepseek-flash` (deepseek only) | Judge model; required for the other providers |
| `DEEPSEEK_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | | Key for the judge provider |
| `OLLAMA_URL` | `http://localhost:11434` | Used when `LLM_PROVIDER=ollama` |

## How it works

**Golden set** (`data/golden.json`): `{id, question, expected: [{rfc, section}], reference}`. There are:
- 33 answerable questions spread over RFC 9958, 10024, 9954 and 9794;
- 6 unanswerable ones with `expected: []` and `reference: null`. Their key terms were checked to be absent from the corpus: a NIST RSA deprecation year, a Chrome version, WireGuard, an ICP-Brasil deadline, a pure ML-KEM codepoint and an Nginx config.

**Metrics** (`src/metrics.ts`):

| Metric | Definition |
|---|---|
| hit@k | The first passage matching an expected `rfc + section` is at rank ≤ k in `retrieved` (falls back to `citations`) |
| MRR | Mean of 1/rank of the first relevant passage (0 if none) |
| Correctness score | Judge verdict: correct = 1, partial = 0.5, incorrect or falsely refused = 0, averaged over answerable questions |
| Faithfulness | Share of judged answers whose every claim is supported by the passages they cite |
| Refusal accuracy | Unanswerable questions answered with "I don't know" |
| False-refusal rate | Answerable questions answered with "I don't know" |
| Judge agreement | Accuracy and Cohen's kappa of judge "correct" vs the reference label on the calibration set |
| Latency | p50/p95 (nearest rank) of the HTTP round trip |

**Judge** (`src/judge.ts`):
- Inputs are the question, the reference answer, the candidate answer and the text of the passages the candidate cited.
- The rubric treats numbers, byte sizes, codepoints and orderings as key facts, so one wrong number makes an answer incorrect.
- The output is `{correctness, faithful, reasoning}`, validated by a zod schema through the AI SDK's `Output.object`.
- Temperature is 0.

### Reference labels, and how to use your own

`data/judge-calibration.json` holds 14 candidate answers to golden questions:
- 7 are correct paraphrases;
- 7 have one planted error each: a wrong codepoint, a swapped component order, 64 vs 80 bytes, the "Grover breaks AES" myth, a wrong reason for not using Classic McEliece, swapped SLH-DSA sizes, swapped Mosca variables.

Each answer has a `referenceLabel` (`correct` / `incorrect`). **These are reference labels written by the dataset author together with the golden set. They are not independent human annotations.** The agreement number therefore shows that the judge catches the kind of errors the author planted. It does not show that the judge agrees with your experts.

To calibrate against real human judgment:

1. Collect real answers from your system, for example `answer` fields from `reports/latest.json`.
2. Have one or more people label each answer as `correct` or `incorrect` against the reference, without seeing the judge's verdict.
3. Add the answers to `data/judge-calibration.json` as `{id, goldenId, answer, referenceLabel}`, or replace the existing entries.
4. Run `pnpm eval`. The "Judge vs reference labels" row now measures agreement with your labelers. Kappa corrects for chance agreement; below about 0.6 the judge's verdicts should not drive decisions on their own.

## Results

Two runs on 2026-12-17 against [pqc-rag-tutor](https://github.com/folfer/pqc-rag-tutor) on an Apple M3 Pro laptop:
- Postgres 17 + pgvector in Docker;
- bge-m3 embeddings via Ollama;
- answer model and judge both `deepseek-flash`.

Between the two runs exactly one thing changed in the RAG system: it started indexing each chunk with its section breadcrumb (`RFC 10024 > 7 IANA Considerations > 7.1 X25519MLKEM768`). Full reports: [`reports/2026-12-17-baseline.md`](reports/2026-12-17-baseline.md) and [`reports/2026-12-17-breadcrumbs.md`](reports/2026-12-17-breadcrumbs.md).

| Metric | Baseline | + breadcrumbs |
|---|---|---|
| Retrieval hit@1 / hit@3 / hit@6 (n=33) | 63.6% / 81.8% / 87.9% | **69.7% / 81.8% / 90.9%** |
| Retrieval MRR | 0.726 | **0.775** |
| Correct / partial / incorrect / falsely refused | 28 / 1 / 0 / 4 | **29 / 1 / 0 / 3** |
| Answer correctness score | 86.4% | **89.4%** |
| Faithfulness | 100% | 100% |
| Answer cites an expected section | 100% | 100% |
| Refusal accuracy on unanswerable (n=6) | 100% | 100% |
| False-refusal rate on answerable | 12.1% | 9.1% |
| Judge vs reference labels: accuracy / kappa (n=14) | 100% / 1.00 | 100% / 1.00 |
| RAG latency p50 / p95 | 873 / 1,539 ms | 1,082 / 2,177 ms |
| Cost: RAG answers / judge | $0.0108 / $0.0069 | $0.0152 / $0.0071 |
| Request errors | 0 / 39 | 0 / 39 |

A full run (39 questions plus 14 calibration judgments) took about 75 seconds and cost about $0.02 at DeepSeek's peak-hour list price.

Read the latency and cost rows with care. DeepSeek caches repeated prompt prefixes. The baseline most likely re-sent prompts that an earlier, aborted attempt had already sent, so many of its input tokens were billed at the cache-hit price. For the same correct answer to q02, the baseline paid $0.000092 and the second run $0.000326. Re-indexing changed the passages, so the second run got fewer cache hits. The quality rows are the comparison that matters.

## Where this breaks

**Worst cases in the RAG system** (from `reports/2026-12-17-breadcrumbs.md`):

| Case | What happened | Why |
|---|---|---|
| q08 "Which of the three hybrid groups is marked Recommended?" | False refusal | The answer is spread over three 150-character IANA entries (§7.1–7.3). Retrieval returned their parent §7, which lists the groups without the Recommended flag. The model correctly refused to guess. |
| q01 "What is the TLS supported-group codepoint registered for X25519MLKEM768?" | False refusal | The words "supported-group" and "registered" pull §2 and §7.4 (experimental Kyber codepoints) above §7.1. The shorter phrasing "What is the codepoint of X25519MLKEM768?" is answered correctly. |
| q19 "Does RFC 9954 cover authentication with post-quantum algorithms?" | False refusal | The answer is one sentence in a "Scope" section saying authentication is out of scope. Embeddings rank RFC 9794's definitions of authentication terms higher. |
| q15 "Why should hybrid key-exchange values be fixed length?" | Partial | The model explained the concatenation argument (§6) but missed the timing side channels in §3.2, though both passages were retrieved. |

The pattern: when the system is wrong, it refuses rather than hallucinates (0 incorrect answers, 100% faithful). The remaining errors are retrieval misses on small chunks and unusual wording.

**Limits of the harness itself:**

- **Same model judging itself.** In these runs the judge and the answer model are both `deepseek-flash`, and models tend to rate their own outputs generously. Point `LLM_PROVIDER` / `LLM_MODEL` at a different model family for the judge.
- **The calibration set is easy.** Each planted error is a single unambiguous fact. 14/14 agreement shows the judge catches wrong numbers. It says little about borderline "partial" cases, which is where judges and humans disagree most. Add real, messy answers with human labels (see above).
- **Strict section matching.** hit@k requires the exact `rfc + section`. An answer found in a parent section, or quoted again in another RFC, counts as a miss. For q26 the baseline retrieved RFC 9958 §5 and the expected section was §5.1.2. Treat retrieval numbers as a lower bound.
- **Faithfulness only sees cited passages.** A claim backed by a passage that was retrieved but not cited is marked unfaithful. That is strict on purpose, because the user only sees the citations.
- **Small n.** With 33 answerable questions, one question moves correctness by 3 points and hit@1 by 3 points. The improvement above (+6 points hit@1) is two questions. It is real but not statistically strong.
- **Refusal detection is a regex** (`^I don't know`). It matches the contract of the API under test. Another API needs its own refusal signal, ideally a structured field.
- **Runs are sequential** to be gentle on the API and on rate limits. Larger sets need a small concurrency pool.

## Project structure

```
data/
  golden.json             39 questions: expected sections + reference answers (6 unanswerable)
  judge-calibration.json  14 answers with reference labels for judge agreement
src/
  run.ts       loop over the golden set, judge, calibration, write reports
  client.ts    POST /ask with timeout + zod validation of the response
  judge.ts     rubric, prompt, structured verdict, cost
  metrics.ts   hit@k, MRR, percentiles, Cohen's kappa, summary
  report.ts    markdown report with failure analysis
  llm.ts       provider switch and price table
test/          metrics, judge (mock model) and report tests (offline)
reports/       committed runs from 2026-12-17 (latest.* is gitignored)
.github/workflows/
  ci.yml       offline tests on push / PR
  eval.yml     manual live eval (needs secrets)
```

## 🇧🇷 Resumo em português

Um harness de avaliação para APIs de RAG. Ele mede a busca (hit@k e MRR a partir das seções retornadas), a qualidade da resposta (corretude e fidelidade às fontes, julgadas por um LLM com rubrica e saída estruturada) e as recusas: dizer "não sei" quando não há resposta no corpus e não recusar quando há. O próprio juiz é calibrado contra rótulos de referência. Esses rótulos foram escritos pelo autor do dataset e não são rótulos humanos independentes. O README explica como trocá-los por rótulos de pessoas reais.

Contra o [pqc-rag-tutor](https://github.com/folfer/pqc-rag-tutor), com 39 perguntas, o resultado foi MRR 0,775, 89,4% de corretude, nenhuma resposta errada, 100% de fidelidade e 6/6 recusas corretas. O harness também mediu uma melhoria real (indexar o caminho de seções subiu o hit@1 de 63,6% para 69,7%) e mostra onde o sistema ainda falha. O CI roda só testes offline. A avaliação real fica num workflow manual que precisa de secrets.

## License

[MIT](LICENSE) © 2026 Victor Calazans
