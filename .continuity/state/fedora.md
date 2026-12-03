# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-03T05:51:54Z
- branch: fix/coding-arena-results
- head: 65c5a0d fix(attackbox): no fake countdown when the TTL is unknown
## Changed files (staged or unstaged)
M  .continuity/DECISIONS.md
M  backend/judge_service.py
M  backend/server.py
M  frontend/src/components/CodingArenaView.tsx
M  frontend/src/pages/admin/AdminChallenges.tsx
?? inspire/
## Recent commits
65c5a0d fix(attackbox): no fake countdown when the TTL is unknown
dd483b7 docs(continuity): attackbox session persistence
2a7df4a feat(attackbox): persist the session across pages, reloads and logins
248ed3b refactor(coding-arena): remove the pod terminal, without duplicating the column
7fa43e1 docs(continuity): terminal removed from the coding arena
97a077b refactor(coding-arena): remove the pod terminal from the coding console
f8b681d docs(continuity): mark PR #12 merged and record the sizing decision
5bb76ab docs(continuity): no debugger in coding env, specs after load test
