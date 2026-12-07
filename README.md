# Rubik's Cube Solver — make.fun entry

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A pure-TypeScript Kociemba two-phase solver for the make.fun bounty
[rubiks-cube-solver-01-run-20261206](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
($150, 50 paid places). One `main.ts`, no dependencies, no network, no wall
clock, no randomness — deterministic: two runs write byte-identical outputs.

## How it works

- Cubie model (corner/edge permutation + orientation) with the kit's facelet
  order (U, R, F, D, L, B).
- Coordinates: twist (3^7), flip (2^11), slice (C(12,4)), corner/UD-edge
  permutation (8!), slice permutation (4!), parity.
- Pruning tables built by BFS at startup: slice×twist, slice×flip,
  corner×slice×parity, UD-edge×slice×parity.
- Node-counted IDA* search (never the wall clock): phase 1 to a solved
  twist/flip/slice, phase 2 inside the H subgroup (U/D quarter turns, half
  turns of R/L/F/B). Two passes per cube: a fast safety net (any solution
  ≤ 22 moves), then shorter total caps (21, 20, 19) to improve it.
- Every solution is replay-verified against the input cube before it is
  written; a cube is never left unanswered (a deeper phase-1 search is the
  fallback for hard cubes).

## Measured results (kit practice set, 10 cubes)

| | Score |
|---|---|
| This entry (`grade-local`, process driver) | **644,244** |
| House baseline (two-phase 1.0.0) | 585,405 |
| Margin | **+58,839** |

Solutions: 19–21 moves (average 20.2). A fresh set drawn from the kit
generator with a different seed scored 697,968 (17–21 moves, average 19.5),
so the result is not practice-set luck. Two `grade-local` executions:
9.1 s and 9.4 s of the 60 s wall budget, byte-identical outputs.

## Run it

```sh
node main.ts
```

Reads the cubes from `$MAKEFUN_INPUT_DIR` (default `/input`, one
`<id>/cube.txt` per cube) and writes `$MAKEFUN_OUTPUT_DIR/<id>/solution.txt`
(one line of space-separated moves, e.g. `R U' F2 ...`). Node 22.
No install step, no dependencies.

## Files

- `main.ts` — the whole solver (single file, erasable TypeScript).
- `LICENSE` — MIT.
- `.makefun/owner.json` — the team's payout wallet (as in the team's other
  entries).

## License

MIT — see `LICENSE`.
