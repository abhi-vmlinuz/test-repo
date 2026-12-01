# Auto state (machine-written; do not edit)
- host: fedora
- time: 2026-12-01T05:31:50Z
- branch: feat/terminal-dark-theme-and-vpn-ux
- head: 3247630 feat(vpn): add WireGuard QR code, handshake status badge, and /api/vpn/test-connection proxy
## Changed files (staged or unstaged)
M  .continuity/PROGRESS.md
M  backend/server.py
A  deploy/.env.example
A  deploy/e2e-verify.sh
A  deploy/schema.sql
M  docker-compose.yml
?? inspire/
## Recent commits
3247630 feat(vpn): add WireGuard QR code, handshake status badge, and /api/vpn/test-connection proxy
569e2c2 docs(continuity): handoff progress and session log
fcaef01 style(terminal): switch AttackBox terminal to dark theme and remove startup emojis
b461bc1 Merge pull request #6 from abhi-vmlinuz/fix/attackbox-terminal-proxy
d600de9 fix(attackbox): ungate terminal card from firecracker_terminal beta and fix artifact download UUID cast
d3b74af feat(attackbox): remove Conductor fallback and wire per-challenge artifact mounts
1cf5396 docs(continuity): sync PROGRESS.md with HEAD and PR #5/#6 state
7011306 feat(attackbox): web app starts and stops the browser attackbox
