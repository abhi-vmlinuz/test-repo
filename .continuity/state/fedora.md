# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-13T12:56:00Z
- branch: feat/teams-ui
- head: fcf4e13 feat(ui): drive the landing page with Locomotive Scroll
## Changed files (staged or unstaged)
M  .continuity/PROGRESS.md
 M backend/__pycache__/server.cpython-313.pyc
A  frontend/src/components/landing/ScrollProgress.tsx
A  frontend/src/components/landing/TaglineReveal.tsx
M  frontend/src/pages/LandingPage.tsx
?? .hermes/
?? frontend/AGENTS.md
?? inspire/
## Recent commits
fcf4e13 feat(ui): drive the landing page with Locomotive Scroll
4ad6580 fix(backend): never report a running lab from a stale session row when the engine says the pod is gone
8b3e5ee fix(admin): full-width session history with its own scrollbar, drop local cost display
27e8abd feat(admin): accurate persisted session history API, moved to Infrastructure
beb2a57 fix(ui): neutral command rows on VPN Access (drop global code tint)
a2e4d79 feat(ui): per-command copy rows on VPN Access, real username filled in
3d38e26 feat(ui): Google Sans Code, Antigravity-style CLI guide on VPN Access
fc505ca feat(ui): redesign landing page - hero, features, tracks, steps, FAQ, CTA
