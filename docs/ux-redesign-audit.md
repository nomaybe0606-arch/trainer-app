# CoachFlow: UX audit and controlled frontend redesign

Date: 2026-09-09. Baseline: 24939bf. No backend or migration changes.

## Evidence and scope

Inspected App, Dashboard, ClientsScreen, ClientProfile, WorkoutBuilder,
ProgressionView, TemplatesScreen, SettingsScreen, replacement/search, history,
measurement rendering, mobileBehavior, SwipeSortableItem, hold/click guards and
index.css. Local browser opens the login screen; authenticated visual QA needs
a disposable test session. Source inspection is not a claim of iPhone runtime QA.

## A–F. System audit and principles

- **A / Geometry:** numerous p-3/p-3.5/p-4 surfaces, 32–40px icon targets,
  unrelated radii and repeated borders. Introduce 4/8/12/16/24/32 spacing,
  16px page gutter, 44px controls, 16px surfaces and 24px sheets. Content aligns
  left; symmetry means common edges, not centered forms.
- **B / Hierarchy:** Builder puts name, client, date/time and two template
  buttons before exercises. Client puts measurements before workouts. Active
  expands every exercise when expandedExercise is null. Prioritize the task;
  reveal metadata/details deliberately.
- **C / Interaction:** drag already uses neighboring midpoints and 180ms pickup;
  the more important fault is physical-row drag surfaces for logical groups.
  Pickup without a reorder can also leak a click. Numeric fields blur on Enter
  while the global capture listener tries to focus the next empty field.
- **D / Inconsistency:** groups are separately bordered rows; settings are tiny
  segmented controls; bottom navigation is an unlabeled full-width border.
  Modal CSS matches utility class strings and can override visualViewport with
  min-height:100dvh or collapse unrelated grids at 430px.
- **E / Principles:** content first, one salient action per context, direct
  replacement, contextual destructive actions, exact history explicitly labeled,
  quiet completion, one group composition, manual navigation always available.
- **F / Foundation:** shared surface/control/focus tokens; safe-area floating
  navigation; reusable visualViewport sheet with fixed header and scrolling
  body; reduced-motion override; semantic exercise block and selection controls.

## G–H. Screen plan and information architecture

| Current | Problem | Proposed | Why |
| --- | --- | --- | --- |
| Dashboard calendar + nested bordered schedule cells | Too many equal-weight regions | Keep today/date navigation; simplify schedule surface hierarchy | Answer who/when/what without analytics |
| Client details/measurements before workouts | Admin info delays next action | Workouts/history first, details disclosed afterward | Connect previous work to next plan |
| Builder metadata stack | Exercises start below first screen | Add exercise near top; metadata in expandable parameters | Fast first-use creation; no hidden required fields |
| Builder permanent checkboxes and trash | Every row looks like a form | Explicit temporary selection; deletion in expanded detail; replacement direct | Fewer resting controls without hiding frequent action |
| Physical cards for group segments | Group looks fragmented and drag representation disagrees with model | One sortable group/standalone-chain surface, labels from logical slots | Preserve continuation cardinality and improve comprehension |
| Active all expanded | Long, noisy training log | Collapsed default; one group/exercise expanded; notes only if present | Scan plan before recording |
| History nested bordered panels | Historical context competes with form | Compact exact-history summary + expandable paged chronology and simple value chart | See previous load without conflating similar exercises |
| Settings permanent segments and promotional card | Low-frequency decisions dominate | Theme/language value rows opening shared sheet; quiet subscription row | Calm, accessible controls |
| Bottom nav icon-only fixed bar | Unlabeled destinations; no bottom safe-area padding | Labeled floating translucent navigation, same order | Discoverability and device inset safety |
| Multiple modal implementations | Inconsistent keyboard geometry | Remove conflicting blanket min-height; adopt shared sheet incrementally | Keyboard height must determine available results area |

Templates keep existing categories and creation paths. Exercise browsing keeps
existing canonical taxonomy; future ordering should use major muscle groups,
then smaller groups and complex/cardio, not speculative hard filters. Search
prefix and replacement tier rules remain unchanged.

## I–L. Workflow specifics

- **I / Motion:** retain 180ms drag pickup and midpoint threshold; drag a whole
  composition; suppress consumed sequence clicks even without reordering.
  Keep existing two-mode hold actions. Restrained surface transitions, no
  invented spring engine, respect prefers-reduced-motion.
- **J / Builder:** exercise-first add action, contextual selection, direct
  replacement, expanded parameters/history. Preserve IDs, payloads and saves.
- **K / Active:** group expansion as a unit; quiet recorded sets; weight → reps
  → next visible numeric field, no round execution or forced navigation.
  Preserve queues, error states, Finish and Back drain. Quick capture currently
  requires category in the existing create contract: safest near-term flow is
  name + category, optional equipment/details disclosed. Name-only capture needs
  explicit product/domain agreement about unclassified exercises, not fabricated
  canonical identity or a placeholder exercise.
- **L / History:** exact client+exercise only; latest and paged full history stay
  separate. Use date/value context and a small interactive chart of loaded
  performances, explicitly not all-time analysis. No-history state remains quiet.
  Similar-movement reference is a future separate concept, not implemented here.

## M. Protected behavior

No M32/M33, migrations, schema, permissions, production data, persistence-service
rewrite, history identity, Replacement Engine or AI/round executor changes.
No test weakening. Qualification-only SQL artifacts stay untouched.

## Sequence and release gates

1. Foundation: surfaces, focus, sheets, navigation, viewport safety.
2. Builder: disclosure, contextual selection, logical visual blocks.
3. Active: compact expansion, group blocks, input navigation, quiet completion.
4. Client/history: reorder priorities and contextual history visualization.
5. Dashboard/templates/settings: shared geometry and information hierarchy.
6. Gesture consistency, static/domain checks, visual QA and documented gaps.

Validate empty/new and long-history clients; scratch/latest/template creation;
one-letter search; replacement; supersets/trisets/continuations; reorder; input
Next; incomplete and finished workouts; narrow/desktop, light/dark, keyboard.
Runtime persistence and real iPhone/Safari keyboard behavior must not be reported
as passed based solely on typecheck or fixture screenshots.
