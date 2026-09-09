# Redesign QA — 2026-09-09

Status: automated checks complete; authenticated manual QA is blocked, not passed.

## This QA pass

- Restarted local Vite on http://127.0.0.1:5174 (it initially refused connections).
- Accessible Chrome tab displays Login, not an authenticated workout session.
  The browser inventory exposes no other authenticated local tab.
- Existing isolated component preview rendered a superset with two logical slots
  and three physical rows. This is component evidence, not persistence evidence.
- Browser DOM/accessibility reads succeed, but action and screenshot commands
  fail with Playwright/CDP deadlines. Tried the documented accessibility fallback;
  it also failed before dispatch. No UI bug inferred from automation timeouts.
- Removed the temporary ux-review.html and src/uxReview.tsx from the previous
  implementation pass. No additional redesign or speculative UI fixes.

## Final checks

- Typecheck: PASS.
- Lint: PASS, no warnings after preview cleanup.
- Production build: PASS; existing large-chunk warning remains (~725 kB raw JS).
- Domain checks: PASS (search 57; similarity families; catalog; history 23;
  workout stale-state regressions).
- Exercise-group static checks: PASS; not a rerun of hosted pgTAP.
- Exercise presentation: 11 assertions PASS.
- git diff --check: PASS.
- check:migration32: FAIL on legacy /template_id, updated_at/ source regex.
  The unchanged HEAD Builder already lacks this inline query and uses
  workoutDetailQueryOptions. Test was not weakened or changed.
- Frozen M32 SHA256:
  5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084.
- No migration/backend/domain-service edits in this QA pass. No production DB writes.

## Manual release gate still open

Need an authorized session accessible to the browser tools and a responsive browser
connection. Then verify Builder, Active Workout, Client Profile, logical groups,
history sheets and replacement; short tap/hold-and-slide/hold-then-tap; whole-block
reorder; weight→reps→next input; narrow/desktop and light/dark; sheets with keyboard;
BottomNav occlusion and safe-area. Real iOS keyboard behavior is not proven by a
desktop viewport resize. No claims of save/reload, Finish or continuation runtime
PASS are made by this report.
