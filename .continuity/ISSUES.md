# Issues

_Append-only register of bugs and gaps spotted while working. Never delete an entry: when something is fixed, mark it fixed. Open entries (`- [ ]`) are what still needs patching._

## Open

- [x] **I-002 (fixed 2026-12-18 in nexus-framework cae0ac6)**: Orphan pods were not reaped after a failed spawn. Root cause was in the engine: SpawnPod waited 90s for the pod IP on a 30s context, so the timeout cleanup Delete ran on an expired context and silently failed. Fixed there; redeploy pending.
- [x] **I-003 (fixed 2026-12-18)**: The UI Copy button next to the target IP did nothing. navigator.clipboard is undefined on plain http (the event deployment is http on a LAN IP), so the click threw. Added src/lib/clipboard.ts with an execCommand fallback and used it in ChallengeDetail.
- [x] **I-004 (fixed 2026-12-18, deploy pending)**: Challenge artifacts are delivered under their uuid-prefixed storage name. Uploads now keep the sanitized original filename (re-upload of the same name replaces), and a startup migration renames legacy `<uuid>_name` files and updates their rows.
- [x] **I-005 (fixed 2026-12-18, verify in browser on return)**: The AttackBox web terminal did not accept paste. Ctrl+Shift+V / Shift+Insert are now handled (async clipboard where available; on plain http only Ctrl+V / right-click Paste work), and the terminal copy shortcuts use the clipboard helper instead of the secure-context-only API.
- [x] **I-006 (closed 2026-12-18, mitigated by I-001)**: After stopping one of two duplicate instances the UI silently fell back to the other duplicate. The poll and the start handler re-adopt any running session the backend reports, and the duplicates existed because of the I-001 race. With starts serialised and duplicates deduped at claim time, a second running session can no longer exist; no UI change was made since it could not be verified in a browser from here.

## Fixed

- [x] **I-001 (fixed 2026-12-18)**: Double click on Start Instance spawned TWO sessions (check-then-insert race, no idempotency). Fixed with a `nexus_usage` claim row (`status='starting'`, unique partial index on user_id+challenge_id) taken before the engine spawn; stale claims expire after 4 minutes. SQL verified against a scratch Postgres; live retest pending until the nodes are reachable.
