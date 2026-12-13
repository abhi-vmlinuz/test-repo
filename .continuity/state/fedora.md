# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-13T12:51:10Z
- branch: feat/teams-ui
- head: 4ad6580 fix(backend): never report a running lab from a stale session row when the engine says the pod is gone
## Changed files (staged or unstaged)
 M backend/__pycache__/server.cpython-313.pyc
M  frontend/package-lock.json
M  frontend/package.json
M  frontend/src/components/landing/Hero.tsx
M  frontend/src/components/landing/SmoothScroll.tsx
M  frontend/src/index.css
 M frontend/src/pages/LandingPage.tsx
?? .hermes/
?? frontend/AGENTS.md
?? frontend/src/components/landing/TaglineReveal.tsx
?? inspire/
## Recent commits
4ad6580 fix(backend): never report a running lab from a stale session row when the engine says the pod is gone
8b3e5ee fix(admin): full-width session history with its own scrollbar, drop local cost display
27e8abd feat(admin): accurate persisted session history API, moved to Infrastructure
beb2a57 fix(ui): neutral command rows on VPN Access (drop global code tint)
a2e4d79 feat(ui): per-command copy rows on VPN Access, real username filled in
3d38e26 feat(ui): Google Sans Code, Antigravity-style CLI guide on VPN Access
fc505ca feat(ui): redesign landing page - hero, features, tracks, steps, FAQ, CTA
1b50056 fix(leaderboard): restore the team leaderboard endpoints on this branch
