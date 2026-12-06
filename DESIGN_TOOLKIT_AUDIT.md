# Design Engineering Toolkit — Audit & Recommendations

Research-only deliverable per the "Professional Design Engineering Toolkit Setup" request.
**No redesign work and no business logic changes happened in this pass.** Nothing below was
installed as a package dependency; two reference skills were read directly (see §2) and their
guidance is applied by hand, the same way `emilkowalski/skills` was already used in this project.

---

## 1. Existing project audit (fresh, post-reset)

| Area | Finding |
|---|---|
| **Framework** | React 19.3, Vite 8, TypeScript (`tsc -b` for real type-checking — `npx tsc --noEmit` is unreliable here, documented project-wide) |
| **Styling** | Tailwind v4, CSS-first `@theme` tokens in `src/index.css` (`--font-sans`, `--ease-out`/`--ease-in-out`/`--ease-drawer`, `--duration-sm/md/lg`) |
| **Component layer** | Hand-rolled `src/components/ui.tsx`: `Field`, `Input`, `Select`, `Button`, `Card`, `Badge`, `Amount`, `Disclosure`, `InfoHint`, built on `class-variance-authority` + `tailwind-merge` — architecturally this **is already a shadcn-style system** (owned source, Tailwind tokens, cva variants), just without shadcn's CLI/registry layer |
| **Headless primitives** | `@radix-ui/react-dialog`, `@radix-ui/react-toast` already in use for `ConfirmDialog`, `PasswordPromptDialog`, `Toaster`, `RefundSheet` |
| **Motion** | Zero animation libraries. CSS transitions/keyframes + Radix `data-state`/`data-swipe` attributes + `@starting-style` for list entrances. Global `prefers-reduced-motion` handling in `index.css`. Built directly from `emilkowalski/skills` (`animate`, `animation-performance`, `apple-design`) read in a prior session |
| **Charts** | `src/components/SimpleBarChart.tsx` — 54-line dependency-free SVG/CSS bar chart, used once on the Dashboard |
| **Fonts** | `@fontsource-variable/inter` self-hosted (2.0 MB on disk, but only the `latin`/`latin-ext` WOFF2 subsets — ~133 KB combined — are ever fetched by a French-language client; the rest never download) |
| **Capacitor** | `appId: com.commandesure.app`, Android-only target, `android/variables.gradle` pins `compileSdk`/`targetSdk` 36. No iOS, no web/PWA build |
| **Testing** | Vitest (531 unit tests), Playwright (22 e2e tests across 6 specs, Pixel 7 device profile, `android-chrome` project) |
| **Current bundle** | `dist/` = **1.9 MB**, main JS chunk ≈ 164 KB gzip. Current signed release APK ≈ **4.1 MB** |

**Conclusion:** there is no gap to fill with a component library — the project already has a working, lightweight, accessible component system. The open questions are narrower: motion engine (already answered: CSS/Radix, no library needed), chart solution, and which *design-judgment* skills are worth consulting during the next implementation pass.

---

## 2. Skills — investigated, and what's actually usable here

### Installed in a prior session (content read directly, not via CLI)
**`emilkowalski/skills`** — already fetched and applied: `animate`, `animation-performance`,
`improve-animations`, `find-animation-opportunities`, `review-animations`, `apple-design`,
`prototype`. These directly produced the current motion system (named easing curves, Radix
dialog/toast/sheet animations, `@starting-style` list entrances). **Still the single most relevant
skill set for this project** — Operate-mode, performance-first, restraint-biased.

### Newly investigated this pass

| Skill | What it actually is | Verdict for Commande Sûre |
|---|---|---|
| **Taste Skill** (`Leonxlnx/taste-skill`) | A **marketing/landing-page** builder skill (own words: "builds professional company websites… figma.com and x.ai is the bar"). Ships `hero.mjs`, `photos.mjs` (stock photography search), `moments.mjs`, trade-specific palettes, a Stop-hook "finish gate" that runs a headless-browser checker after every edit. | **Not applicable.** Commande Sûre has no public marketing site — it's a logged-in Android business tool. Its own "Mode" framework (see Impeccable below) would classify every Commande Sûre screen as *Operate*, which is explicitly outside this skill's target (it's built for *Persuade* surfaces). Installing it would add a Stop-hook that tries to run a website-photography/hero-entrance checker against screens that have neither. Skip. |
| **Impeccable** (`pbakaus/impeccable`) | A general interface design/critique/polish skill with an explicit **Operate mode** ("the visitor completes a task… dashboards, admin, settings, tools. Scanability, consistency, native expectations… outrank expression") — this is precisely Commande Sûre's mode. Commands: `critique` (heuristic UX review), `audit` (a11y/perf/responsive), `polish` (pre-ship pass), `shape` (UX planning), `extract` (pull tokens/components), `document` (generate `DESIGN.md`). | **Conceptually the best-matched skill investigated**, but its installer (`npx impeccable install`) downloads and runs a **closed-source, pre-compiled binary** ("ships next to it or is downloaded once on first run") and wires itself into agent Stop-hooks. I did not run this installer: executing an unaudited third-party binary and modifying agent-hook behavior inside this sandbox is exactly the kind of action that needs explicit confirmation first, and this harness (Arena) loads its own skill set via the system prompt rather than scanning `.claude/skills/`, so there's no guarantee the installed skill would even be picked up. **Recommendation:** keep using its documented *vocabulary* (Operate vs. Persuade vs. Read vs. Experience; "refinement preserves, redesign replaces") by hand, the same way Emil Kowalski's skill content was applied — without running the installer. |
| **UI Skills** (`uiskills.design`) | Not a single skill — a **directory** (powered by `skills.sh`, the same registry Impeccable and Emil's skills are listed on) of 677 installable Claude-Code-style skills. Confirmed relevant, low-risk (plain `SKILL.md` text, no binaries) entries: `web-design-guidelines` (Vercel — accessibility/interaction/usability review), `better-typography` (Jakub Krehel — font sizes, line-height, numeric alignment; directly overlaps work already done with the `Amount` component), `webapp-testing` (Anthropic — Playwright-driven interaction/screenshot review), `react-best-practices` (Vercel — rendering/bundle-size/data-fetching). | These are plain markdown skill files, same safe pattern as Emil Kowalski's — **worth fetching and applying directly in the next implementation pass**, especially `web-design-guidelines` and `better-typography`. No binary, no hook, no install risk. |

**Summary for §3 of the brief:** of the four named "priority" skill sources, **two are genuinely usable now** (Emil Kowalski's, already applied; UI Skills' plain-markdown entries), **one doesn't fit this product's mode** (Taste Skill — marketing-site tool), and **one is well-matched conceptually but was not installed as a running tool** because its installer executes an unaudited binary and modifies agent hooks (Impeccable) — its vocabulary is adopted manually instead.

---

## 3. Component libraries — comparison

| Resource | What it is | Verdict |
|---|---|---|
| **shadcn/ui** | Not a dependency — a CLI that *copies* Radix-based component source into your repo on your own Tailwind tokens. | **Already the pattern in use.** `src/components/ui.tsx` is a hand-built equivalent (Radix primitives + cva + Tailwind tokens, owned source, no runtime package). No action needed; if a genuinely new primitive is needed later (e.g. a combobox), pulling just that one shadcn component's source (not the CLI/registry machinery) is the right move — consistent with "prefer copying and adapting individual components." |
| **Fluid Functionalism** | A small, **restrained** component site (DataTable, DatePicker, Combobox, Sidebar, ColorPicker, Select, Tabs) themed around "satisfying hover," not spectacle. | The one resource in this category actually worth a second look **if** a future screen needs a component not yet built (e.g. a real date-range picker for Stats, a combobox for product/customer search). Evaluate per-component, copy only what's needed, re-skin to the existing token set — do not adopt wholesale. |
| **Magic UI, Aceternity UI, React Bits, Uiverse, Rare UI** | Marketing/portfolio component galleries: animated shader backgrounds, liquid-metal buttons, 3D card stacks, glowing inputs, parallax heroes. | **Not a fit.** Every one of these is built for *Persuade*-mode marketing pages, not an Android line-of-business tool, and their centerpiece effects (WebGL shaders, heavy blur, continuous looping animation) directly contradict the project's own stated constraints (no glow, no heavy background effects, GPU budget for low-end Android, `prefers-reduced-motion`). Skip. |
| **21st.dev** | A searchable marketplace aggregating components from the libraries above. Front page today: "Liquid Metal Hero," "WebGL Shader," "Animated Glowing Search Bar." | Same verdict as above — it's a discovery index for the same decorative/marketing component style, not a source of Operate-mode business-app UI. Skip as a component source for this project. |

---

## 4. Animation engine — Motion vs. GSAP vs. current (CSS + Radix)

| | Bundle (min+gzip) | License | Fit for Commande Sûre |
|---|---|---|---|
| **Current (CSS transitions/keyframes + Radix `data-state`/`@starting-style`)** | **0 KB** (already shipped) | n/a | Already covers every real need identified: dialogs, toasts, bottom sheets, list entrances, press/hover feedback, reduced-motion. |
| **Motion** (`motion.dev`, formerly Framer Motion) | ~5–18 KB for `animate()`/hybrid engine depending on features used | MIT | Earns its keep only for **spring-driven, interruptible, gesture-tracked** motion (drag-to-dismiss with velocity handoff, layout animations). Commande Sûre has no such interaction today. |
| **GSAP** | GSAP core ≈ 23–30 KB gzip minimum, more per plugin | As of **30 April 2025, Webflow (owner) made the entire library — including every previously-paid Club plugin (SplitText, MorphSVG, DrawSVG, ScrollSmoother, Inertia) — free for commercial use**, under a proprietary (not open-source) license. The only prohibited use is building a *competing visual-animation-builder product*, which doesn't apply here. License is a non-issue. | GSAP's strengths are **timelines, ScrollTrigger-driven storytelling, complex SVG morphing, draggable-with-inertia** — a scroll-narrative marketing-site toolkit. Commande Sûre has no scroll storytelling and no SVG morphing need. |

**Recommendation: no new animation dependency.** Every documented need (dialogs, sheets, toasts, list updates, press feedback, reduced-motion) is already solved at zero marginal bundle cost. If a future screen genuinely needs a draggable, velocity-aware bottom sheet (e.g. swipe-to-dismiss the order detail sheet with momentum), **Motion** is the correct reach — not GSAP, which has no particular advantage for that interaction and a larger footprint — but this should wait until that specific interaction is actually being built, per "do not add dependencies just to make the application look modern."

---

## 5. Chart library comparison (concrete numbers, not popularity)

| | Gzip size | Engine | License | Notes |
|---|---|---|---|---|
| **Current custom SVG/CSS** (`SimpleBarChart.tsx`) | **~1–2 KB** (hand-written SVG, no library) | SVG | n/a | Already proven in production (Dashboard's daily sales/received chart) |
| **Recharts** | **97–172 KB gzip** (lower end only once React/ReactDOM, already a dependency, are externalized from the measurement) | SVG, React-native component model | MIT | React integration is excellent, but cost is still 60–100× the current chart code for features (brush, synchronized zoom, 10k-point scatter) this app will never use |
| **Apache ECharts** | **157–359 KB gzip** depending on which modules are bundled | Canvas (fast at scale, worse at tiny chart sizes) | Apache 2.0 (fully permissive) | Most powerful (maps, 3D, huge datasets) — all irrelevant here; by far the heaviest option |

For scale: Recharts' *lighter* figure (~97 KB gzip) is more than half this app's entire current main-bundle gzip size (164 KB); ECharts' lighter figure (157 KB) nearly matches it. Adding either would be the single largest dependency in the project, for data volumes (a few dozen points per chart, at most 8 distinct report types) that a hand-written SVG component already serves.

**Recommendation: no new chart library.** Extend `SimpleBarChart.tsx`'s pattern:
- **Line/trend charts** (sales over time): a small SVG `<path>` built from the existing `points` data — same cost class as the current bar chart.
- **Donut/proportion charts** (order status distribution, payment vs. refund split): a ~40-line SVG component using `stroke-dasharray` arcs, or a CSS `conic-gradient` ring for the simplest cases — both are well under 1 KB and fully themeable with the existing design tokens.
- **Comparison/bar charts** (product profitability, zones, sources): already covered by `SimpleBarChart`; extend for horizontal bars where labels are long (product names).

This keeps every chart at effectively zero bundle cost, fully matches the dark design system without fighting a library's own theming API, and avoids the exact trap Apple's HIG chart guidance and Emil Kowalski's `animation-performance` skill both warn about: a capable-but-heavy renderer animating off the compositor on a low-end device.

---

## 6. Dependency & asset budget (10–15 MB allowance)

**Not spent.** The allowance is explicitly "not a target," and nothing investigated here earns its cost against the project's own established direction (restraint, Operate-mode, low-end Android). Current `dist` is 1.9 MB; current signed APK is ~4.1 MB. No change.

If a genuine need arises in the next implementation pass (e.g. a second font weight axis, a specific Fluid Functionalism component re-skinned for a real gap), it should be measured individually against this budget at that time — not pre-spent now on speculative "nice to have" libraries.

---

## 7. Technical risks identified

1. **Impeccable's installer is a closed-source binary + Stop-hook.** Not run. If a future session wants to try it, it should be done with explicit user awareness that it downloads and executes unaudited third-party code and modifies agent hook behavior.
2. **Taste Skill's Stop-hook runs unconditionally on every agent turn once installed** (its `gate.mjs` check), even for a project with no `.taste-skill` directory — low risk (it no-ops cleanly per its own hook script) but one more reason it doesn't belong in a project it can't actually help.
3. **No chart library risk** — avoided entirely by staying with custom SVG.
4. **No animation library risk** — avoided entirely by staying with CSS + Radix.
5. **Main JS chunk already exceeds Vite's 500 KB warning threshold** (jsPDF + html2canvas + the app bundle, used only for PDF export). Unrelated to this investigation, but worth flagging as the actual bundle-size lever for a future pass (code-splitting the PDF export path) rather than chasing new UI/chart/animation dependencies.

---

## 8. Final recommendation summary (per the brief's 9-point deliverable)

1. **Recommended design skills:** Emil Kowalski's (already applied), UI Skills' plain-markdown entries (`web-design-guidelines`, `better-typography`, `webapp-testing`) for the next pass.
2. **Successfully installed skills:** Emil Kowalski's `skills` repo content (prior session). No new packages or binaries installed this session — see §2 for why.
3. **Recommended component resources:** none to adopt wholesale; current hand-built `ui.tsx` (shadcn-equivalent pattern) stays the foundation. Fluid Functionalism is a candidate for cherry-picking a single future component (date picker / combobox), case by case.
4. **Recommended animation engine:** none new. CSS + Radix `data-state` stays the approach; Motion is the pre-approved fallback *only if* a genuine drag/gesture need appears later.
5. **Recommended chart solution:** custom SVG/CSS, extending `SimpleBarChart.tsx` — not Recharts, not ECharts.
6. **License/compatibility findings:** GSAP is fully free for commercial use since April 2025 (proprietary license, Webflow-owned) but not needed; ECharts is Apache-2.0; Recharts is MIT — license was never the blocker for either, bundle cost was.
7. **Dependency changes:** none.
8. **Expected bundle-size impact:** none (0 KB) — current `dist` 1.9 MB / APK ~4.1 MB unchanged.
9. **Potential technical risks:** see §7.

**This document is the prepared foundation. No redesign, no dependency change, no business-logic change happened in this pass.**
