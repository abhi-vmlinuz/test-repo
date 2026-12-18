# Issues

_Append-only register of bugs and gaps spotted while working. Never delete an entry: when something is fixed, mark it fixed. Open entries (`- [ ]`) are what still needs patching._

## Open

- [x] **I-002 (fixed 2026-12-18 in nexus-framework cae0ac6)**: Orphan pods were not reaped after a failed spawn. Root cause was in the engine: SpawnPod waited 90s for the pod IP on a 30s context, so the timeout cleanup Delete ran on an expired context and silently failed. Fixed there; redeploy pending.
- [x] **I-003 (fixed 2026-12-18)**: The UI Copy button next to the target IP did nothing. navigator.clipboard is undefined on plain http (the event deployment is http on a LAN IP), so the click threw. Added src/lib/clipboard.ts with an execCommand fallback and used it in ChallengeDetail.
- [ ] **I-004 (2026-12-17)**: Challenge artifacts are delivered under their uuid-prefixed storage name (`0a988880-..._plans.png`) instead of the original filename (`plans.png`).
- [x] **I-005 (fixed 2026-12-18, verify in browser on return)**: The AttackBox web terminal did not accept paste. Ctrl+Shift+V / Shift+Insert are now handled (async clipboard where available; on plain http only Ctrl+V / right-click Paste work), and the terminal copy shortcuts use the clipboard helper instead of the secure-context-only API.
- [ ] **I-006 (2026-12-17)**: After stopping one of two duplicate instances, the UI silently fell back to the other duplicate session instead of showing none.

## Fixed

- [x] **I-001 (fixed 2026-12-18)**: Double click on Start Instance spawned TWO sessions (check-then-insert race, no idempotency). Fixed with a `nexus_usage` claim row (`status='starting'`, unique partial index on user_id+challenge_id) taken before the engine spawn; stale claims expire after 4 minutes. SQL verified against a scratch Postgres; live retest pending until the nodes are reachable.
