# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-06T08:19:57Z
- branch: fix/judge0-java-memory
- head: 921ffac fix(admin): show real state of image library entries
## Changed files (staged or unstaged)
M  .continuity/DECISIONS.md
M  backend/judge_service.py
M  backend/tests/test_judge_service.py
A  deploy/judge0-java-memory.sql
M  frontend/src/components/CodingArenaView.tsx
?? inspire/
## Recent commits
921ffac fix(admin): show real state of image library entries
259cb36 feat(admin): manual refresh on the dynamic infra cards
d4446b0 fix(admin): live infra page state and TTL from engine config
ced61a9 docs(continuity): session handoff for the admin infra page
a10ff12 fix(admin): omit unset limit range fields on save
620eeff feat(admin): infrastructure page for engine config, capacity and cluster
d335c14 docs(continuity): session handoff
4fc7a09 docs(continuity): handoff for the admin infra page
