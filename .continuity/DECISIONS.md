# Decisions

Append-only. Newest at the bottom. Don't edit old entries; supersede them with a new one.

## D-001: Judge0 is the only authoritative grader
- Date: 2026-11-21
- Chose: `coding-submit` calls Judge0 unconditionally and never `evaluate_in_nexus_pod`.
- Over: grading inside the participant's pod, which was the original implementation and the faster path when a pod was already running.
- Because: the participant has a shell in that pod. `ps aux` shows the exec command line with hidden inputs base64-encoded, and `gcc`/`python3`/`base64` can be shadowed on `PATH` to fabricate output. Pod exec is fine for "run samples" on visible cases only.
- Revisit if: we ever run challenges in an environment the participant cannot reach.

## D-002: A missing verdict is pending, never failed
- Date: 2026-11-21
- Chose: return HTTP 503 and record no submission when Judge0 is unreachable or slow.
- Over: scoring the submission as all-cases-failed, which is what `_fallback_evaluation` did.
- Because: a queue spike during an event would otherwise turn into a mass false negative and consume real attempts.
- Revisit if: Judge0 gains a synchronous mode we can trust to return in bounded time.

## D-003: Hidden test output is masked even when the case passes
- Date: 2026-11-21
- Chose: always mask `stdout`, `input` and `expected` for hidden cases.
- Over: revealing `stdout` on a passing case so students can see what matched.
- Because: a passing case means `stdout == expected`, so showing it hands over the answer for that case.
- Revisit if: we move to a model where hidden cases are not reused across attempts.

## D-004: One install per college, no multi-tenancy
- Date: 2026-11-21
- Chose: no `college_id`, no central control plane, no shared billing.
- Over: a hosted multi-tenant deployment.
- Because: each college runs its own Nexus and this platform on its own hardware; tenancy adds a schema and authorization burden with no user for it.
- Revisit if: more than a handful of colleges want a managed offering.

## D-005: Terminal traffic goes through the backend, never browser-to-engine
- Date: 2026-11-23
- Chose: `GET /api/nexus/sessions/{id}/terminal?token=<jwt>` proxies the PTY WebSocket to the engine, injecting `NEXUS_API_KEY` server-side and checking that the session belongs to the caller.
- Over: handing the browser an engine token, or leaving the browser pointed at the engine directly.
- Because: a browser cannot set an `Authorization` header on a WebSocket, so the key would have to go in the URL and end up in browser history and proxy logs. Separately, the engine attaches anyone who presents a valid session id, so without an ownership check a leaked id is a shell in another participant's environment. The backend also gets a place to say *why* a connection failed (close codes 4401/4403/4404/4502) instead of a bare disconnect.
- Cost: one extra hop, and long-lived connections mean nginx must forward upgrades and not buffer (see `frontend/default.conf.template`).
- Revisit if: the engine grows first-class session tokens that are scoped, short-lived and safe to hand to a browser.

## D-006: Per-process Judge0 flags are required on cgroup v2 hosts
- Date: 2026-11-23
- Chose: every submission sets `enable_per_process_and_thread_time_limit=true` and `enable_per_process_and_thread_memory_limit=true`.
- Over: pinning the event host to cgroup v1, or patching the Judge0 image.
- Because: Judge0 1.13.1 bundles isolate 1.8.1, which only manages cgroup v1. On a cgroup v2 host (Fedora 41+, any current distro) `isolate --cg` fails with `Failed to create control group /sys/fs/cgroup/memory/box-N` and every submission returns status 13 (Internal Error), which the platform would otherwise present as a wrong answer. Those two flags make Judge0's runner omit `--cg` and fall back to rlimits, enforcing the same total CPU and memory caps. Verified live: 23 checks pass against Judge0 on a cgroup2fs host.
- Trade-off: limits apply per process group rather than per process/thread, so a submission cannot be charged for a child process separately. Wall time is still capped by Judge0's `wall_time_limit`.
- Revisit if: Judge0 ships an isolate with cgroup v2 support, at which point the flags can go back to false.

## D-007: The web app never mounts artefacts into an attackbox itself
- Date: 2026-11-23
- Chose: `POST /api/attackbox/start` takes only `artifact_challenge_id` (an ID); the engine mounts `NEXUS_ARTIFACT_ROOT/<id>` at `/artifacts` in the pod. `rlabz-ctf` sends no volume list.
- Over: having the backend name a host path, or a list of `${API}/artifacts/download/{id}` URLs to pass into the pod (the old Conductor design).
- Because: the web app is untrusted data. Host paths mean whatever lands in its codebase gets the pod's kubelet socket. URLs mean a browser job to download into the box and a race against spawn — worse, because it can ask for *anything* with a correct-looking name, not just the current challenge. The engine already refuses the path-shaped case with 400.
- Revisit if: someone legitimately needs several mounts per session.

## D-008: No debugger in the coding environment, and specs come from a load test
- Date: 2026-12-03
- Chose: coding challenges get no lab environment by default (no gdb/strace). Host sizing is a recommendation that follows a full-stack load test, not a guess.
- Over: shipping a pod per student so they can debug, and sizing the event host from the component numbers alone.
- Because: Judge0 already compiles and runs every case; a second executor adds pods, spawn latency and a cheating surface for no verdict benefit. And a capacity number is a claim about the whole stack (Postgres, backend, engine, k3s, Judge0, network), so measuring Judge0 alone would be exactly the "measure before trusting" mistake the plan warns about.
- Revisit if: students ask for a shell, or the load test shows a component that needs a different shape.

## D-009: An unknown language is a 400, never a silent C
- Date: 2026-12-03
- Chose: `coding-run`/`coding-submit` validate the language and return 400; `judge_service.get_language_id` raises instead of defaulting to C.
- Over: keeping `LANGUAGE_MAP.get(norm, 50)` as a lenient fallback.
- Because: grading Python as C compiles a correct solution as garbage and reports it as wrong, which looks like the student's mistake and is impossible to debug from the UI. A configuration error must be loud.
- Revisit if: Judge0 gains a language we want to auto-detect from an image tag, where the mapping belongs in one explicit table instead.

## D-010: JVM flags live in Judge0's language commands, not the container env
- Date: 2026-12-06
- Chose: `deploy/judge0-java-memory.sql` sets Java's compile/run commands to `-Xmx128m -XX:+UseSerialGC -XX:ReservedCodeCacheSize=24m -XX:MaxMetaspaceSize=48m -Xss512k`.
- Over: `JAVA_TOOL_OPTIONS` on the judge0-workers container.
- Because: Judge0 runs every submission under isolate, which starts the program with a clean environment - the container env never reaches the JVM (verified: the variable is set in the worker, the JVM error is unchanged). Java 13 also sizes heap and code cache from the host's physical RAM (24 GB here), so inside isolate's address-space limit it dies with "Could not reserve enough space for 256000KB object heap" before javac runs, which Judge0 reports as status 6 Compilation Error in ~1 ms.
- Trade-off: the change is a row in the judge0-db volume, not the compose file, so a fresh database needs the SQL applied once (documented in the file header).
- Revisit if: Judge0 is upgraded to a version that sets JVM flags itself, or the image moves to a newer JDK with better container awareness.

## D-011: Java submissions get a 512 MB sandbox floor
- Date: 2026-12-06
- Chose: `judge_service._memory_limit_kb` raises the sandbox memory limit to 512000 KB for Java; other languages keep the requested limit.
- Over: trusting the challenge's `memoryLimitMb` (128 by default), or raising every language's limit.
- Because: the JVM needs ~512 MB of address space to initialize even with the D-010 caps (measured: fails at 256 MB, works at 512 MB). A 128 MB limit would make every Java submission a fake compile error. Judge0's MAX_MEMORY_LIMIT is 512 MB, so this is also its ceiling.
- Trade-off: Java submissions occupy more of the sandbox's memory budget than other languages.
- Revisit if: the judge moves to a JDK with a smaller footprint, or isolate switches to RSS accounting instead of address space.

## D-012: The Euphoria theme is M3E, seeded from one Doomsday color, bridged onto the legacy tokens
- Date: 2026-12-12
- Chose: use Material 3 Expressive (`@m3e/web` + `@m3e/react`) as the event design system, driven by `<m3e-theme color="#22C55E" scheme="dark" variant="fidelity">`, and bridge its `--md-sys-color-*` roles onto the existing `--bg-primary`/`--text-primary` and shadcn HSL tokens instead of rewriting every page.
- Over: a hand-written one-off theme, a full MUI/@material/web component migration, or restyling each page independently.
- Because: `frontend/AGENTS.md` requires the event theme to be additive, not a destructive rewrite; the token bridge makes 20+ legacy pages follow the palette for free, and `fidelity` kept the seed green readable on graphite (on-surface/surface 14.35:1, primary/surface 10.99:1) where `expressive` pushed primary to a near-white green.
- Trade-off: the shadcn HSL bridge is static (Tailwind cannot consume a hex in `hsl(var(--x))`), so a future seed or variant change means updating those values too; the M3E theme import also adds ~47 kB gzip until tree-shaken.
- Revisit if: M3E changes its theme API, the seed/variant changes, or the bundle cost is not paid down by the time the arena is themed.

## D-013: The Euphoria theme renders on white surfaces (light scheme)
- Date: 2026-12-12
- Chose: `scheme="light"` on `<m3e-theme>` (same `#22C55E` seed, `fidelity` variant), `data-theme="light"` and no `dark` class on `<html>`, with the bridge tokens re-derived for light surfaces.
- Over: keeping the dark Doomsday scheme, or restyling each page for light independently.
- Because: the user asked for a white theme with no dark theme for the event UI; the light scheme keeps the Doomsday green as the accent. Measured contrast: on-surface/surface 16.36:1, primary/surface 6.11:1, error 6.15:1, tertiary 6.17:1.
- Trade-off: `outline` on surface is 4.25:1 - fine for borders and large text, below 4.5:1 for small muted text; pages that hardcode dark classes (`bg-zinc-900`, `text-white`) still need per-page fixes.
- Revisit if: participants report glare on the venue displays, or a page's hardcoded dark classes make it unreadable.

## D-014: One team per user, joined by code, enforced server-side
- Date: 2026-12-12
- Chose: a `ctf_teams` table (name, unique 6-char code, maxMembers default 4) plus `users."teamId"`; participants join with the code at check-in and cannot leave; admins can create/rename/delete teams, regenerate codes, and move or remove members (audited). The team gate lives in `get_current_user`, not only in the UI.
- Over: one shared account per team (no per-user progress), or a client-side route guard only.
- Because: the event needs per-participant progress/attendance while the leaderboard is per team, and a UI-only gate can be bypassed with curl. Codes exclude 0/O/1/I because they are read aloud and typed by hand.
- Trade-off: every participant must have an account and join before playing; existing team-less accounts are gated until an admin assigns them.
- Revisit if: teams need to merge/split during the event, or participants must self-create teams.

## D-015: M3E is the UI system; compatibility shims for missing primitives
- Date: 2026-12-12
- Chose: interactive controls use M3E elements (`M3eButton`, `M3eIconButton`, `M3eSwitch`, `M3eDialog`, chips, badges, cards). Where M3E has no equivalent (plain text input, card-with-header, tone-aware badge), `frontend/src/components/M3eCompat.tsx` keeps the existing JSX API on M3E surface tokens.
- Over: rewriting every page's JSX to the M3E element APIs, or leaving the old shadcn stack in place.
- Because: it migrates the visual language without churn in ~45 files, and the shims are one file to replace later. Selected states use the primary container (secondary-container is nearly invisible in this theme), and M3E buttons get no Tailwind color/padding classes (they style the host, not the shadow container).
- Trade-off: some pages still hold custom markup (tables, terminal chrome) that M3E does not model.
- Revisit if: M3E ships an input, table or card-header element, or the compatibility file grows beyond a handful of primitives.

## D-016: Fonts and icons are self-hosted, not loaded from Google's CDN
- Date: 2026-12-12
- Chose: bundle Google Sans, Source Code Pro and Material Symbols Outlined as local fonts in `frontend/public/fonts/` with `@font-face` rules (`src/styles/fonts.css`, `src/styles/material-symbols.css`), and remove the Google Fonts `@import` from `index.css`.
- Over: keeping the Google Fonts CDN import and the fragment-based icon set.
- Because: the event runs on a venue network that may have no internet access, a CDN font would silently fall back and change every page's layout; local files also avoid sending participant traffic to a third party. The user supplied the Google Sans / Source Code Pro archives and asked to drop Inter.
- Trade-off: the Material Symbols variable TTF is ~10.8 MB and the two text fonts ~5.2 MB in the repo - the symbol font should be subset to the glyphs actually used before the event; `font-display: swap` avoids blocking first paint.
- Revisit if: the bundle size becomes a loading problem on participant phones over WiFi, or the licence terms require attribution somewhere visible.

## D-015: One Material Symbols shim replaces lucide across the app
- Date: 2026-12-13
- Chose: `frontend/src/components/MaterialIcons.tsx` exports the same component names as the lucide imports it replaces (Search, Trash2, Edit2, ...), each rendering the M3E icon font glyph via `Icon`. Every non-shadcn file imports from it instead of `lucide-react`; `lucide-react` survives only inside the unused shadcn primitives.
- Over: rewriting every JSX icon usage by hand across ~25 files, or leaving lucide beside the M3E components.
- Because: M3E's icon system is Material Symbols (`m3e-icon` falls back to the same font), so the shim removes the old icon language with one import-line change per file and no JSX churn. All 101 mapped ligatures were verified against the bundled font with `hb-shape` (each shapes to exactly one glyph).
- Trade-off: the shim is a translation table to maintain; a lucide-only prop (`strokeWidth`, `fill`) is dropped, and glyph size is inferred from `w-*`/`h-*` classes when no `size` prop is given.
- Revisit if: M3E ships a React icon API we can use directly, or a page needs an icon the font lacks.

## D-016: The --m3e-* role aliases are bridged on the <m3e-theme> host
- Date: 2026-12-13
- Chose: `frontend/src/App.css` declares `--m3e-surface`, `--m3e-on-surface`, `--m3e-primary`, `--m3e-outline-variant`, `--m3e-error-container`, ... as aliases of the matching `--md-sys-color-*` roles, on the `m3e-theme` selector.
- Over: keeping literal `#FDF8FD`/`bg-white` on each panel, or declaring the aliases on `:root`.
- Because: the M3E migration referred to `--m3e-*` role names in ~900 places, but M3E only defines `--md-sys-color-*`, and it injects those into `:host` of `<m3e-theme>`. Undefined custom properties are invalid at computed-value time, so every `bg-[var(--m3e-surface)]` and `bg-[var(--m3e-surface-container)]` rendered transparent (the glassy admin panel and invisible dropdown menus). A custom property resolves its `var()` on the element that declares it, so the aliases must live on the theme host, not `:root`.
- Trade-off: one more indirection layer; the aliases inherit into every light-DOM descendant, so a component that overrides `--md-sys-color-*` locally keeps working but the alias keeps the theme's value.
- Revisit if: M3E starts defining short role aliases itself, or the theme element is moved out of the app root.

## D-017: The --m3e-surface* aliases are neutral, not the green theme surfaces
- Date: 2026-12-13
- Chose: `--m3e-surface` (#FFFFFF) and `--m3e-surface-container-low/high/highest` (#F6F3F6 - #E1DEE1) are a neutral lavender-white scale in `App.css`; the color roles (primary, error, tertiary, ...) still come from the theme.
- Over: mapping the surface aliases straight to `--md-sys-color-surface*`.
- Because: the M3 theme tints every surface with the green seed (`#f3fcef`, container-low `#edf6ea`), which showed up as a green wash on tables, inputs and cards (e.g. Active Sessions). The participant-facing and admin surfaces are supposed to match the neutral tonal Teams-style panels.
- Trade-off: M3E web components that read `--md-sys-color-*` directly (dialogs, menus) keep the theme tint; only the app's own `--m3e-*` classes are neutralized.
- Revisit if: the event theme is reseeded with a neutral color, or M3E exposes a neutral surface variant.

## D-018: Toasts use the M3E snackbar service, not sonner
- Date: 2026-12-13
- Chose: `frontend/src/lib/toast.ts` re-implements the `toast.success/error/info/warning/message` API on top of `M3eSnackbar.open`, and `App.tsx` no longer imports sonner or the shadcn sonner Toaster.
- Over: keeping sonner for its stacking and per-variant colors.
- Because: sonner was the last shadcn primitive the app rendered; M3E's snackbar is the design-system equivalent and the call sites needed no changes.
- Trade-off: M3E snackbar has no tone/variant, so success and error look the same, and `M3eSnackbar.open` creates one element per call, so the module serializes messages through its own queue.
- Revisit if: M3E adds snackbar variants or a queueing service.

## D-019: The category colour picker stays a native swatch grid
- Date: 2026-12-13
- Chose: keep the 5x2 colour swatch grid in `AdminCategories` as native `<button>`s with `role="radiogroup"`/`role="radio"`, `aria-checked` and `aria-label`, styled with the M3E primary ring for the selected swatch.
- Over: converting it to `M3eSelectionList` + `M3eListOption` with colour leading icons.
- Because: M3E has no colour-picker or colour-input element, and the selection list would turn a compact 5x2 swatch grid into a 10-row vertical list inside a form for no visual gain. D-013 already establishes that missing primitives keep their existing JSX API on M3E tokens.
- Trade-off: these 10 buttons are the last raw `<button>`s in the app (the header account pill aside). Browser re-audit of `/admin/categories`: 10 swatch radios, radiogroup labelled, one checked, 0 legacy classes, 0 lucide SVGs.
- Revisit if: M3E ships a colour picker, or the categories form is redesigned.

## D-020: The landing page runs on Locomotive Scroll v5

- Chose: drive the landing page with `locomotive-scroll` (v5), keeping its Lenis options identical to the old hand-rolled wrapper.
- Over: keeping the custom `new Lenis(...)` wrapper in `SmoothScroll.tsx`.
- Because: Locomotive v5 is Lenis plus the `data-scroll` detection/parallax layer, so we keep the exact smooth feel and gain declarative parallax (`data-scroll-speed`) for the shape field instead of bespoke framer-motion scroll hooks.
- Trade-off: one more dependency (it bundles its own Lenis copy) and its stylesheet import in `index.css`.

## D-021: The features carousel is a hand-built looping row, not `m3e-carousel`

- Chose: a plain flex row of M3E-styled cards, three per view, auto-stepping every ~1.6s with the Lenis easing curve, wrapping seamlessly via a doubled list.
- Over: the `m3e-carousel` web component (`multi-browse` / `hero`).
- Because: the web component sizes its items internally (a skinny sliver of the next card, content clipped at the item height) and exposes no `next()` at runtime, so the auto-advance never worked and the layout could not match the sketch (three even cards).
- Trade-off: we own the loop maths; the wrap is a silent `scrollLeft` normalisation by one full set, so it never jumps.

## D-022: Euphoria is CTF-only - Judge0 is not deployed for the event

- Date: 2026-12-14
- Chose: run Euphoria without the Judge0 stack (server, workers, its PostgreSQL and Redis). The coding arena stays in the codebase but is not part of the event; `rlabz-judge0-redis` on the fedora dev host is unrelated to nexus.
- Also: Judge0 must not be deployed on any of the event nodes either - the 4-node event cluster runs the CTF stack only, so the capacity math counts challenge and AttackBox pods, never judge workers.
- Over: keeping Judge0 on the event hardware for a capability nobody uses.
- Because: the event hosts no coding competition, only CTF (user decision, 2026-12-14). The backend already degrades correctly: with no judge reachable, `judge_service.py` returns 503 instead of recording a wrong answer.
- Trade-off: the coding arena cannot be used during Euphoria, and bringing it back later means deploying the judge stack again.
- Follow-up (same day): the four `rlabz-judge0-*` containers on the fedora dev host were stopped and their `restart=always` policy set to `no`, so they stay down until someone starts them again.
- Revisit if: a future event includes coding rounds.


## D-023: The backend provisions the VPN peer before spawning a Nexus session

- Date: 2026-12-14
- Chose: `server.py` now reads `/api/v1/vpn/status` and, when the user has no VPN yet, calls `/api/v1/vpn/config` once (which creates the WireGuard peer as a side effect) and re-reads the status.
- Over: sending `vpn_ip: ""` and letting the engine decide.
- Because: the engine requires `vpn_ip` for challenge spawns in prod mode (`400 VPN_IP_REQUIRED`), and `/vpn/status` alone never provisions anything - a first-time user would get a failed spawn.
- Trade-off: one extra engine call on the first spawn per user; `/vpn/config` returns a .conf download, so its body is ignored here.
- Revisit if: the engine starts provisioning the peer itself on spawn.