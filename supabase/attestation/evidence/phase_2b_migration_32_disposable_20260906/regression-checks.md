# Migration 32 local regression checks

All commands below completed with exit code 0 after disposable qualification.

| Check | Result |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS |
| `npm.cmd run check:migration32` | PASS; scope/integration valid and M29-M31 hashes frozen |
| `npm.cmd run check:phase2a5` | PASS |
| `npm.cmd run check:domain` | PASS |
| `npm.cmd run check:db` | PASS; 32 unique canonical migrations and exact bundle |
| `npm.cmd run build` | PASS |
| `git diff --check` for finalized qualification files | PASS |

Domain details observed:

- exercise search: 25 scenarios PASS;
- exercise similarity: PASS;
- exercise library: 94 candidates against 200 existing exercises, no
  unreviewed duplicates;
- exercise history: 9 scenarios PASS;
- workout stale-state regression: PASS.

The build emitted the existing non-blocking warning that one JavaScript chunk
is larger than 500 kB after minification.
