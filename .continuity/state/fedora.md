# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-03T17:34:41Z
- branch: fix/coding-arena-results
- head: c5870cc docs(continuity): attackbox extend window and cap
## Changed files (staged or unstaged)
M  backend/server.py
A  backend/tests/test_session_report.py
M  frontend/src/pages/admin/AdminNexus.tsx
?? inspire/
## Recent commits
c5870cc docs(continuity): attackbox extend window and cap
38fc836 feat(attackbox): extend only in the last 20 minutes, capped at 240 total
7f9772a docs(continuity): attackbox TTL visibility and extend
6b5c9f7 feat(attackbox): TTL visible while working, warning, and Extend
2b6140c fix(coding): make the UI options match what Judge0 can actually run
65c5a0d fix(attackbox): no fake countdown when the TTL is unknown
dd483b7 docs(continuity): attackbox session persistence
2a7df4a feat(attackbox): persist the session across pages, reloads and logins
