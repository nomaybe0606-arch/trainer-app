# Corrected migration 30 pgTAP SQL Editor result

Date: 2026-09-04  
Target: `DELETE-ME-CoachFlow-Rehearsal`  
Target ref: `wawvjwniavdmnzyozlbj`  
Execution method: manual Supabase SQL Editor  

This file records the exact values from the saved evidence-safe SQL Editor
result supplied by the operator. No Dashboard URL or unprovided connection
metadata is asserted here.

```text
planned_assertions = 56
passed_assertions = 56
failed_assertions = 0
not_ok_assertions = 0
diagnostics_count = 0
passed = true
diagnostics = []
```

Result: **56/56 PASS**.

Corrected pgTAP suite:
`supabase/tests/database/rls_workout_cross_references.test.sql`

Corrected pgTAP suite SHA-256:
`8287653c91f7e16a0aef2df2af748c6fac7eb7cdc416edcc20148db85fdeda5b`

Migration 30 candidate SHA-256 (unchanged between runtime runs):
`5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91`

Qualification history:

- initial runtime run: 50/56 because six test assertions used the wrong
  `throws_ok` overload;
- correction scope: test harness only, using
  `throws_ok(sql, '42501', NULL, description)`;
- migration 30 candidate was not changed between runs;
- corrected evidence-safe runtime run: 56/56 PASS with zero `not ok` and no
  diagnostics.

This evidence supports qualification and a production read-only preflight only.
It is not authorization to apply migration 30 in production.
