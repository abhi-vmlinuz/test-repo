# Progress

_Rewrite this file each session. Don't let it grow forever._

## Last known state

## Handoff 2026-12-04 (read this first)

- Branch: `fix/coding-arena-results`, PR #13 (open, unmerged). Everything is
  committed and pushed (`a10ff12`).
- Done this session:
  - Admin infra page at `/admin/infra`
    (`frontend/src/pages/admin/AdminInfra.tsx`, route in `App.tsx`, menu entry
    in `AdminLayout.tsx`): runtime config editor (PUTs only changed fields),
    ResourceQuota hard-limit editing (blank value removes a key), LimitRange
    defaults (empty fields omitted), reconcile trigger, read-only
    pods/nodes/network-policies tables. Namespace comes from the engine.
  - Frontend container rebuilt and restarted, so `http://localhost:3000`
    serves it.
  - `nexus-vm` engine updated from v0.1.2 to current `nexus-framework` `main`
    (built from a `/tmp/opencode/nexus-main` worktree; old binary backed up at
    `/usr/local/bin/nexus-engine.bak-20261203193317`). `GET
    /api/v1/admin/cluster/quotas` returns 200 with real data
    (`nexus-challenges` namespace, `nexus-challenges-quota` pods 250/0 used,
    `nexus-default-limits` 500m/512Mi). Via the web backend,
    `http://localhost:3000/api/admin/nexus/cluster/quotas` → 403 without
    admin login, i.e. the route is reachable.
- Not yet done: the page has not been clicked through in a browser as an
  admin against the live engine. That is the next check.

## Next up

1. Log in as admin, open `/admin/infra`, and exercise config save, quota save,
   limitrange save and reconcile against `nexus-vm`.
2. Rebuild `backend` & `frontend` from this branch and run
   `deploy/e2e-verify.sh` + admin API smoke tests.
3. Event-theme UI/UX rewrite for Euphoria (`frontend/`), including the
   `10.8.0.0/22` topology display in `VPNAccess.tsx`.

## Open questions / blockers

- Real event host specs and Judge0 placement (same host vs. separate) are
  still open in `~/nexus-private/plan/nexus-euphoria-event-plan.md`.
- `nexus-vm` now runs engine `main`; if a specific build is needed again,
  rebuild and redeploy there (sudo is passwordless on the VM).
- Fedora host `postgresql.service` binds `:5432` on boot
  (`sudo ports kill 5432` before `docker compose up -d`).
- Local stack commands: `docker compose up -d`; backend must be rebuilt after
  `server.py` changes (`docker compose build backend && docker compose up -d backend`);
  frontend after UI changes (`docker compose build frontend && docker compose up -d frontend`).

## Noticed, not touched

- `inspire/` is untracked in the repo root (user's files).
- Project-wide `tsc` has ~327 pre-existing errors (e.g. `Alert` typing in
  ChallengeDetail); the new admin files are clean.
- Known UI-only issues left for the redesign: detail modal treats
  `solved_challenges` as a list while the API returns a count; lower-case role
  comparisons in AdminUsers.

## Don't redo

- Don't use `components/ui/switch.tsx` in typed code: it is an untyped
  `forwardRef`, so `<Switch checked onCheckedChange>` fails `tsc`. AdminInfra
  uses a plain `<button role="switch">` instead.
- Don't send empty strings to `PUT /cluster/limitrange/{name}`: the engine
  parses every received field as a quantity and returns 400. Omit empty fields.
- Don't assume the nexus-vm engine has the capacity endpoints: it only does
  since this session's deploy. Check `GET /api/v1/admin/cluster/quotas` first.

## Private share (not in git)

This repo has no runtime secrets. Deployment env, database dumps and the event
plan live in `~/nexus-private/` (chmod 700), referenced from there rather than
committed. On another machine, mount or symlink that directory before running
anything that needs credentials.
