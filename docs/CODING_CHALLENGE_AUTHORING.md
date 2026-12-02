# Authoring a coding challenge

A coding challenge is a normal `ctf_public_challenges` row with
`is_coding_challenge = true`. Everything else (arena UI, submissions, scoring)
keys off that flag. Admin UI: **Admin → Challenges → New/Edit → "Coding
Challenge"**.

## Fields that matter

| Field | What it does |
|---|---|
| `language` | Default language in the editor. Also picks the starter-code preset. |
| `starter_code` | Template loaded into the Monaco editor (and written into the pod). |
| `test_cases` | The judge's cases. See below. |
| `time_limit_ms` | Per-case CPU limit (Judge0 `cpu_time_limit`). |
| `memory_limit_mb` | Per-case memory limit (Judge0 `memory_limit`). |
| `points` | Awarded to the leaderboard when the challenge is solved. Keep it equal to the sum of the test-case points unless you have a reason not to. |
| `docker_image` | Ephemeral environment image. Auto-filled from the language preset. |

`flag` is ignored for coding challenges: the platform awards the flag itself
when every case passes.

## Test cases

Each entry is:

```json
{ "id": 1, "input": "1 2\n", "expected": "3\n", "points": 50, "is_hidden": true }
```

- **Visible (`is_hidden: false`)** – shown to the student as an example: input
  and expected output are both displayed. Use one or two to explain the format.
- **Hidden (`is_hidden: true`)** – the student sees only *passed/failed*. Input,
  expected output and their own stdout are masked by the backend, even when the
  case passes (a passing stdout *is* the answer).
- **`points`** – summed into `max_score`. Partial credit works: a student who
  passes half the cases gets half the score.
- `id` should be unique. The UI joins results to cases by id.

The admin form refuses to save a coding challenge with no cases, or with no
hidden case. That is deliberate: with only visible cases, `print("3")`
scores full marks.

## How a student's code is judged

Two paths, one judge:

1. **Run Code** – sends the code to Judge0 against *visible* cases only (or
   custom stdin). Interactive and cached for 60 s, one run in flight per user.
   It never touches the student's pod: a coding challenge does not need a lab
   environment, and running samples in two different executors produced two
   different behaviours for the same button.
2. **Submit** – sends the code to Judge0 against *all* cases. This is the
   authoritative verdict and the only one that writes a submission or awards
   the flag.

A lab environment (AttackBox/terminal) is optional for coding challenges: turn
on `has_docker` only for hybrid challenges that need a shell, artefacts or
debugging tools. Judge0 compiles and runs every case in isolation; the platform
only reads its verdicts.

Consequences for authoring:

- Write the expected output exactly, including trailing newlines.
- Test your cases with a reference solution before the event.
- If Judge0 is unreachable, the API returns 503 and nothing is recorded. That
  is not a wrong answer, so students can retry.

## Student view

- Description tab plus up to two visible examples.
- Per-case pass/fail after submitting, hidden cases labelled `(hidden)` with no
  output.
- Submission history with score and "Restore code".

## Verification

- `deploy/e2e-verify.sh` checks the stack is up.
- `backend/tests/live_judge0_check.py` checks the grading path against a real
  Judge0 (23 assertions: correct, wrong, compile error, judge down).
