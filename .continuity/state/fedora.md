# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-18T18:41:48Z
- branch: feat/teams-ui
- head: c99248b perf(backend): run uvicorn with 4 workers and cap the per-worker DB pool
## Changed files (staged or unstaged)
A  .continuity/ISSUES.md
M  .continuity/PROGRESS.md
M  backend/server.py
?? .hermes/
?? inspire/
## Recent commits
c99248b perf(backend): run uvicorn with 4 workers and cap the per-worker DB pool
aa53159 feat(ui): compact InlineNote replaces the large M3E callout
9b0c78e feat(admin): M3E search bar on the Users page
437a6cf feat(admin): retire the Nexus Engine page, merge orphan cleanup into Infrastructure
77a630f docs(continuity): session log - CTF-only event, VPN provisioning fix
ecbe566 fix(backend): provision the VPN peer before spawning a Nexus session
fc9a395 docs(continuity): D-022 - judge0 is not deployed on the event nodes either
c52d917 docs(continuity): D-022 follow-up - judge0 containers stopped on dev host
