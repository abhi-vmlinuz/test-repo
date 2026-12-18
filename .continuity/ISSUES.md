# Issues

_Append-only register of bugs and gaps spotted while working. Never delete an entry: when something is fixed, mark it fixed. Open entries (`- [ ]`) are what still needs patching._

## Open

- [ ] **I-002 (2026-12-17)**: Orphan pods are not reaped after a failed spawn. A `sessions/env` spawn that failed with "did not receive IP within 90s" left `chal-sess-4a27abeb` running for 20+ minutes; the cleanup controller did not remove it. Seen on the 4-node cluster.
- [ ] **I-003 (2026-12-17)**: The UI Copy button next to the target IP does nothing (frontend, ChallengeDetail).
- [ ] **I-004 (2026-12-17)**: Challenge artifacts are delivered under their uuid-prefixed storage name (`0a988880-..._plans.png`) instead of the original filename (`plans.png`).
- [ ] **I-005 (2026-12-17)**: The AttackBox web terminal does not accept paste.
- [ ] **I-006 (2026-12-17)**: After stopping one of two duplicate instances, the UI silently fell back to the other duplicate session instead of showing none.

## Fixed

- [x] **I-001 (fixed 2026-12-18)**: Double click on Start Instance spawned TWO sessions (check-then-insert race, no idempotency). Fixed with a `nexus_usage` claim row (`status='starting'`, unique partial index on user_id+challenge_id) taken before the engine spawn; stale claims expire after 4 minutes. SQL verified against a scratch Postgres; live retest pending until the nodes are reachable.
