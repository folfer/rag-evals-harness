# RAG eval report

- **date:** 2026-12-17T11:55:29.380Z
- **RAG API:** http://localhost:3000
- **answer model (reported by API):** deepseek-flash
- **judge model:** deepseek-flash
- **cases:** 39 (33 answerable, 6 unanswerable)

## Summary

| Metric | Value |
|---|---|
| Retrieval hit@1 / hit@3 / hit@6 (n=33) | 69.7% / 81.8% / 90.9% |
| Retrieval MRR | 0.775 |
| Answer correctness score (correct=1, partial=0.5) | 89.4% |
| Correct / partial / incorrect / falsely refused | 29 / 1 / 0 / 3 |
| Faithfulness (claims supported by cited passages) | 100.0% |
| Answer cites an expected section | 100.0% |
| Refusal accuracy on unanswerable (n=6) | 100.0% |
| False-refusal rate on answerable | 9.1% |
| Judge vs reference labels: accuracy / Cohen's kappa (n=14) | 100.0% / 1.00 |
| RAG latency p50 / p95 | 1082 ms / 2177 ms |
| Cost: RAG answers / judge | $0.0152 / $0.0071 |
| Request errors | 0 of 39 |

## Failures

### q01: false refusal

- **Q:** What is the TLS supported-group codepoint registered for X25519MLKEM768?
- **Reference:** 4588, i.e. 0x11EC.
- **Answer:** I don't know
- **Expected:** 10024 §7.1 · **Retrieved:** 10024 §2, 10024 §4.2, 10024 §4.1, 10024 §4.3, 10024 §7.4, 9954 §1.1

### q08: false refusal

- **Q:** Which of the three hybrid ML-KEM groups is marked as Recommended in the IANA TLS Supported Groups registry?
- **Reference:** Only X25519MLKEM768 is Recommended (Y); SecP256r1MLKEM768 and SecP384r1MLKEM1024 are marked N. All three are DTLS-OK.
- **Answer:** I don't know
- **Expected:** 10024 §7.1, 10024 §7.2, 10024 §7.3 · **Retrieved:** 10024 §2, 9954 §5, 10024 §5, 9958 §9.3, 10024 §7, 9794 §5

### q15: partially correct

- **Q:** Why should public keys, ciphertexts and shared secrets in hybrid key exchange be fixed length?
- **Reference:** Variable-length secrets are dangerous: hashing secrets of different lengths can create timing side channels (e.g., Lucky Thirteen, Raccoon) and risks appear if the hash is not collision resistant; otherwise a length pref…
- **Answer:** Because the concatenation approach omits any encoding or length fields, so the representation and length of each element MUST be fixed once the algorithm is fixed [2]. This lets the hybrid shared secret be formed by dire…
- **Expected:** 9954 §6, 9954 §3.2 · **Retrieved:** 9954 §6, 9954 §3.2, 9954 §1.4, 9954 §4, 9954 §3.3, 9958 §15.4
- **Judge:** partial, faithful=true: The candidate correctly explains that fixed lengths allow direct concatenation without length fields and support the dual-PRF security analysis, but it omits the reference's main rationale: variable-length secrets create…

### q19: false refusal

- **Q:** Does RFC 9954 cover authentication with post-quantum algorithms?
- **Reference:** No. Authentication with next-generation algorithms is out of scope, because session authentication cannot be broken retroactively the way confidentiality can.
- **Answer:** I don't know
- **Expected:** 9954 §1.3 · **Retrieved:** 9794 §1, 9954 §Appendix A, 9794 §1, 9794 §4, 9794 §6, 9958 §Abstract

## All cases

| id | rank | refused | correctness | faithful | latency |
|---|---|---|---|---|---|
| q01 | - | yes | - | - | 1108 ms |
| q02 | 1 | no | correct | true | 1098 ms |
| q03 | 2 | no | correct | true | 1092 ms |
| q04 | 1 | no | correct | true | 917 ms |
| q05 | 1 | no | correct | true | 935 ms |
| q06 | 1 | no | correct | true | 1168 ms |
| q07 | 1 | no | correct | true | 2177 ms |
| q08 | - | yes | - | - | 32041 ms |
| q09 | 1 | no | correct | true | 1236 ms |
| q10 | 1 | no | correct | true | 1384 ms |
| q11 | 1 | no | correct | true | 864 ms |
| q12 | 1 | no | correct | true | 1308 ms |
| q13 | 1 | no | correct | true | 1064 ms |
| q14 | 1 | no | correct | true | 1244 ms |
| q15 | 1 | no | partial | true | 1321 ms |
| q16 | 3 | no | correct | true | 1082 ms |
| q17 | 4 | no | correct | true | 939 ms |
| q18 | 1 | no | correct | true | 1507 ms |
| q19 | - | yes | - | - | 1064 ms |
| q20 | 1 | no | correct | true | 1393 ms |
| q21 | 2 | no | correct | true | 1173 ms |
| q22 | 1 | no | correct | true | 902 ms |
| q23 | 1 | no | correct | true | 1275 ms |
| q24 | 4 | no | correct | true | 1088 ms |
| q25 | 1 | no | correct | true | 870 ms |
| q26 | 4 | no | correct | true | 1455 ms |
| q27 | 1 | no | correct | true | 1698 ms |
| q28 | 2 | no | correct | true | 1059 ms |
| q29 | 1 | no | correct | true | 1071 ms |
| q30 | 1 | no | correct | true | 1576 ms |
| q31 | 1 | no | correct | true | 914 ms |
| q32 | 1 | no | correct | true | 902 ms |
| q33 | 1 | no | correct | true | 926 ms |
| u01 | - | yes | - | - | 760 ms |
| u02 | - | yes | - | - | 824 ms |
| u03 | - | yes | - | - | 764 ms |
| u04 | - | yes | - | - | 784 ms |
| u05 | - | yes | - | - | 786 ms |
| u06 | - | yes | - | - | 1069 ms |
