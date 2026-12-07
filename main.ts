// Rubik's Cube solver — make.fun entry rubiks-cube-solver-01-run-20261206.
// Pure TypeScript, no dependencies. Kociemba two-phase from scratch:
// cubie model, coordinate tables built at start-up, node-counted search
// (never the wall clock), deterministic: two runs write identical bytes.
// Reads /input/<id>/cube.txt (or $MAKEFUN_INPUT_DIR), writes
// /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR), one run for 10 cubes.
// Run locally: MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- moves
// The six face turns as cubie permutations and orientation changes
// (Kociemba's standard tables, also published in the kit's cube model).
// Corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
const CP_BASE: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO_BASE: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP_BASE: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO_BASE: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];
const MOVE_NAME = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];
const FACE_OF = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5];
// Phase-2 moves only: U U2 U' D D2 D' R2 F2 L2 B2 (the subgroup H).
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
// A quarter turn of U/D flips corner parity; half turns and R2/F2/L2/B2 do not.
const PARITY_FLIP = [1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0];

// Facelet positions (0-based) of each corner / edge, Kociemba order.
// Corner slots: [U/D slot, ...]; edge slots: [first, second] in canonical colour order.
const CORNER_FACELET: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// ---------------------------------------------------------------- cubie
interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[]; }
function solvedCubie(): Cubie {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCubie(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

// The 18 moves, composed from the six base turns (move m = face*3 + power,
// power 0 quarter, 1 half, 2 counter-quarter: apply the base turn power+1 times).
const MOVE_CP: number[][] = [];
const MOVE_CO: number[][] = [];
const MOVE_EP: number[][] = [];
const MOVE_EO: number[][] = [];
for (let face = 0; face < 6; face++) {
  let cp = [0, 1, 2, 3, 4, 5, 6, 7];
  let co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let power = 0; power < 3; power++) {
    const ncp = new Array<number>(8);
    const nco = new Array<number>(8);
    const nep = new Array<number>(12);
    const neo = new Array<number>(12);
    for (let i = 0; i < 8; i++) { ncp[i] = cp[CP_BASE[face][i]]; nco[i] = (co[CP_BASE[face][i]] + CO_BASE[face][i]) % 3; }
    for (let i = 0; i < 12; i++) { nep[i] = ep[EP_BASE[face][i]]; neo[i] = (eo[EP_BASE[face][i]] + EO_BASE[face][i]) % 2; }
    cp = ncp; co = nco; ep = nep; eo = neo;
    MOVE_CP.push(cp.slice()); MOVE_CO.push(co.slice()); MOVE_EP.push(ep.slice()); MOVE_EO.push(eo.slice());
  }
}
function applyMove(c: Cubie, m: number): void {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  const mcp = MOVE_CP[m]; const mco = MOVE_CO[m]; const mep = MOVE_EP[m]; const meo = MOVE_EO[m];
  for (let i = 0; i < 8; i++) { cp[i] = c.cp[mcp[i]]; co[i] = (c.co[mcp[i]] + mco[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = c.ep[mep[i]]; eo[i] = (c.eo[mep[i]] + meo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}
function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Facelet string (54 letters, U R F D L B) -> cubie, or null when it names no cube.
// Corner orientation = index of the facelet holding the U/D colour;
// edge orientation = whether the two facelet colours appear in canonical order.
function fromFacelets(s: string): Cubie | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== 'URFDLB'[i]) return null;
  const c = solvedCubie();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

// ---------------------------------------------------------------- coordinates
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
// Factorial rank of a permutation of 0..n-1 (0 = identity).
function permRank(p: number[]): number {
  let r = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    r += smaller * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(rank: number, n: number): number[] {
  const pool = [];
  for (let i = 0; i < n; i++) pool.push(i);
  const p = new Array<number>(n);
  let r = rank;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = Math.floor(r / f);
    r -= idx * f;
    p[i] = pool.splice(idx, 1)[0];
  }
  return p;
}
// Rank of the set of 4 slice-edge positions (colexicographic; solved = 494).
function sliceRank(ep: number[]): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  return binom(pos[0], 1) + binom(pos[1], 2) + binom(pos[2], 3) + binom(pos[3], 4);
}
function sliceUnrank(rank: number): number[] {
  // Positions of the 4 slice edges, largest-first greedy on C(c, k).
  const pos = new Array<number>(4);
  let r = rank;
  for (let k = 4; k >= 1; k--) {
    let c = k - 1;
    while (binom(c + 1, k) <= r) c++;
    pos[k - 1] = c;
    r -= binom(c, k);
  }
  return pos;
}
function twistOf(c: Cubie): number {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + c.co[i];
  return t;
}
function flipOf(c: Cubie): number {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + c.eo[i];
  return f;
}
function cornPermOf(c: Cubie): number { return permRank(c.cp); }
function udPermOf(c: Cubie): number { return permRank(c.ep.slice(0, 8)); }
function slicePermOf(c: Cubie): number {
  return permRank([c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8]);
}
function parityOfPerm(p: number[]): number {
  let inv = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) inv++;
  return inv % 2;
}
// Parity of every corner permutation, for the phase-2 tables.
const PARITY_OF_CORN = new Uint8Array(40320);
for (let r = 0; r < 40320; r++) PARITY_OF_CORN[r] = parityOfPerm(permUnrank(r, 8));

// Representative cubies for building coordinate move tables.
function cubieFromTwist(t: number): Cubie {
  const c = solvedCubie();
  let s = 0;
  for (let i = 0; i < 7; i++) { c.co[i] = t % 3; s += c.co[i]; t = Math.floor(t / 3); }
  c.co[7] = (3 - (s % 3)) % 3;
  return c;
}
function cubieFromFlip(f: number): Cubie {
  const c = solvedCubie();
  let s = 0;
  for (let i = 0; i < 11; i++) { c.eo[i] = f % 2; s += c.eo[i]; f = Math.floor(f / 2); }
  c.eo[11] = s % 2;
  return c;
}
function cubieFromSlice(s: number): Cubie {
  const c = solvedCubie();
  const pos = sliceUnrank(s);
  const isSlice = new Array<boolean>(12).fill(false);
  for (const p of pos) isSlice[p] = true;
  let u = 0;
  let sl = 8;
  for (let i = 0; i < 12; i++) c.ep[i] = isSlice[i] ? sl++ : u++;
  return c;
}
function cubieFromCornPerm(r: number): Cubie {
  const c = solvedCubie();
  c.cp = permUnrank(r, 8);
  return c;
}
function cubieFromUdPerm(r: number): Cubie {
  const c = solvedCubie();
  c.ep = permUnrank(r, 8).concat([8, 9, 10, 11]);
  return c;
}
function cubieFromSlicePerm(r: number): Cubie {
  const c = solvedCubie();
  const p = permUnrank(r, 4);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i];
  return c;
}

// Coordinate move tables, built by applying each move to a representative cubie.
const TWIST_MOVE = new Int32Array(2187 * 18);
const FLIP_MOVE = new Int32Array(2048 * 18);
const SLICE_MOVE = new Int32Array(495 * 18);
const CORN_MOVE = new Int32Array(40320 * 18);
const UD_MOVE = new Int32Array(40320 * 18);
const SPERM_MOVE = new Int32Array(24 * 18);
for (let t = 0; t < 2187; t++) for (let m = 0; m < 18; m++) { const c = cubieFromTwist(t); applyMove(c, m); TWIST_MOVE[t * 18 + m] = twistOf(c); }
for (let f = 0; f < 2048; f++) for (let m = 0; m < 18; m++) { const c = cubieFromFlip(f); applyMove(c, m); FLIP_MOVE[f * 18 + m] = flipOf(c); }
for (let s = 0; s < 495; s++) for (let m = 0; m < 18; m++) { const c = cubieFromSlice(s); applyMove(c, m); SLICE_MOVE[s * 18 + m] = sliceRank(c.ep); }
for (let r = 0; r < 40320; r++) for (let m = 0; m < 18; m++) { const c = cubieFromCornPerm(r); applyMove(c, m); CORN_MOVE[r * 18 + m] = cornPermOf(c); }
// UD / slice-perm moves are only defined for phase-2 moves (they preserve the split).
for (let r = 0; r < 40320; r++) for (const m of P2_MOVES) { const c = cubieFromUdPerm(r); applyMove(c, m); UD_MOVE[r * 18 + m] = udPermOf(c); }
for (let r = 0; r < 24; r++) for (const m of P2_MOVES) { const c = cubieFromSlicePerm(r); applyMove(c, m); SPERM_MOVE[r * 18 + m] = slicePermOf(c); }

// ---------------------------------------------------------------- pruning tables (BFS from solved)
const UNVISITED = 255;
// BFS over state pairs (a, b); indexFn maps a pair to a table index, nextFn
// maps (a, b, move) to the next pair. Tables hold the distance to solved.
function bfsPrune(size: number, indexFn: (a: number, b: number) => number, nextFn: (a: number, b: number, m: number) => [number, number], moves: number[], startA: number, startB: number): Uint8Array {
  const table = new Uint8Array(size).fill(UNVISITED);
  const qa = new Int32Array(size);
  const qb = new Int32Array(size);
  table[indexFn(startA, startB)] = 0;
  qa[0] = startA; qb[0] = startB;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const a = qa[head];
    const b = qb[head];
    head++;
    const d = table[indexFn(a, b)];
    for (const m of moves) {
      const [na, nb] = nextFn(a, b, m);
      const idx = indexFn(na, nb);
      if (table[idx] === UNVISITED) {
        table[idx] = d + 1;
        qa[tail] = na; qb[tail] = nb;
        tail++;
      }
    }
  }
  return table;
}
const ALL_MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
// sliceTwist[slice][twist], sliceFlip[slice][flip]; solved slice rank is 494.
const SLICE_TWIST = bfsPrune(495 * 2187, (s, t) => s * 2187 + t,
  (s, t, m) => [SLICE_MOVE[s * 18 + m], TWIST_MOVE[t * 18 + m]], ALL_MOVES, 494, 0);
const SLICE_FLIP = bfsPrune(495 * 2048, (s, f) => s * 2048 + f,
  (s, f, m) => [SLICE_MOVE[s * 18 + m], FLIP_MOVE[f * 18 + m]], ALL_MOVES, 494, 0);
// Phase-2 tables: a = slicePerm, b = perm*2 + corner parity.
// cornSliceParity[slicePerm][cornPerm][parity], udSliceParity[slicePerm][udPerm][parity].
const CORN_SLICE_PARITY = bfsPrune(24 * 40320 * 2, (sp, b) => sp * 80640 + b,
  (sp, b, m) => [SPERM_MOVE[sp * 18 + m], CORN_MOVE[Math.floor(b / 2) * 18 + m] * 2 + ((b % 2) ^ PARITY_FLIP[m])], P2_MOVES, 0, 0);
const UD_SLICE_PARITY = bfsPrune(24 * 40320 * 2, (sp, b) => sp * 80640 + b,
  (sp, b, m) => [SPERM_MOVE[sp * 18 + m], UD_MOVE[Math.floor(b / 2) * 18 + m] * 2 + ((b % 2) ^ PARITY_FLIP[m])], P2_MOVES, 0, 0);

// ---------------------------------------------------------------- search
// Allowed moves after a move on face `last` (-1 = none): never the same face
// twice, and opposite faces only in one order (U before D, R before L, F before B).
const ALLOWED: number[][] = [];
const ALLOWED_P2: number[][] = [];
for (let last = -1; last < 6; last++) {
  const ok: number[] = [];
  const ok2: number[] = [];
  for (let m = 0; m < 18; m++) {
    const f = FACE_OF[m];
    if (f === last) continue;
    if ((last === 3 && f === 0) || (last === 4 && f === 1) || (last === 5 && f === 2)) continue;
    ok.push(m);
    if (P2_MOVES.includes(m)) ok2.push(m);
  }
  ALLOWED.push(ok);
  ALLOWED_P2.push(ok2);
}

// Node-counted search state (shared, never the wall clock).
let nodesUsed = 0;
let nodeLimit = 0;
let searchAborted = false;
let foundMoves: number[] | null = null;
const PATH = new Array<number>(64);
// Slice rank of the solved cube (slice edges at positions 8, 9, 10, 11).
const SOLVED_SLICE = 494;

function phase2DFS(corn: number, ud: number, sp: number, par: number, depth: number, cap: number, lastFace: number): boolean {
  if (searchAborted) return false;
  if (++nodesUsed > nodeLimit) { searchAborted = true; return false; }
  const h = Math.max(CORN_SLICE_PARITY[sp * 80640 + corn * 2 + par], UD_SLICE_PARITY[sp * 80640 + ud * 2 + par]);
  if (depth + h > cap) return false;
  if (corn === 0 && ud === 0 && sp === 0) { foundMoves = PATH.slice(0, depth); return true; }
  const moves = ALLOWED_P2[lastFace + 1];
  for (let k = 0; k < moves.length; k++) {
    const m = moves[k];
    PATH[depth] = m;
    if (phase2DFS(CORN_MOVE[corn * 18 + m], UD_MOVE[ud * 18 + m], SPERM_MOVE[sp * 18 + m], par ^ PARITY_FLIP[m], depth + 1, cap, FACE_OF[m])) return true;
    if (searchAborted) return false;
  }
  return false;
}

// Phase-2 search by iterative deepening on the phase-2 depth: try the
// shortest completion first, so a phase-1 solution is completed cheaply
// instead of diving into a deep subtree.
function searchPhase2(corn: number, ud: number, sp: number, par: number, depth: number, maxTotal: number, lastFace: number): boolean {
  const h2 = Math.max(CORN_SLICE_PARITY[sp * 80640 + corn * 2 + par], UD_SLICE_PARITY[sp * 80640 + ud * 2 + par]);
  for (let d2 = h2; d2 <= maxTotal - depth; d2++) {
    if (searchAborted) return false;
    foundMoves = null;
    if (phase2DFS(corn, ud, sp, par, depth, depth + d2, lastFace)) return true;
    if (searchAborted) return false;
  }
  return false;
}

function phase1(start: Cubie, twist: number, flip: number, slice: number, depth: number, cap: number, d1cap: number, lastFace: number): boolean {
  if (searchAborted) return false;
  if (++nodesUsed > nodeLimit) { searchAborted = true; return false; }
  // Prune against the PHASE-1 depth limit (d1cap), not the total cap: this
  // is the IDA* bound that makes the phase-1 search efficient. (Pruning
  // against the total cap here is far too loose and explodes the tree.)
  const h = Math.max(SLICE_TWIST[slice * 2187 + twist], SLICE_FLIP[slice * 2048 + flip]);
  if (depth + h > d1cap) return false;
  if (twist === 0 && flip === 0 && slice === SOLVED_SLICE) {
    // Phase 1 solved: replay the path to get the phase-2 state, then solve it.
    const c = cloneCubie(start);
    for (let i = 0; i < depth; i++) applyMove(c, PATH[i]);
    const corn = cornPermOf(c);
    if (searchPhase2(corn, udPermOf(c), slicePermOf(c), PARITY_OF_CORN[corn], depth, cap, lastFace)) return true;
    return false;
  }
  if (depth >= d1cap) return false;
  const moves = ALLOWED[lastFace + 1];
  for (let k = 0; k < moves.length; k++) {
    const m = moves[k];
    PATH[depth] = m;
    if (phase1(start, TWIST_MOVE[twist * 18 + m], FLIP_MOVE[flip * 18 + m], SLICE_MOVE[slice * 18 + m], depth + 1, cap, d1cap, FACE_OF[m])) return true;
    if (searchAborted) return false;
  }
  return false;
}

// First solution of total length <= cap, or null. Phase-1 depth is
// iterated upward (d1 = lower bound .. d1cap); each phase-1 solution is
// completed by iterative deepening on the phase-2 depth, so the search
// finds a solution instead of wandering deep subtrees.
function searchAny(start: Cubie, cap: number, d1cap: number, budget: number): { moves: number[] | null; used: number; aborted: boolean } {
  const twist = twistOf(start);
  const flip = flipOf(start);
  const slice = sliceRank(start.ep);
  const h1 = Math.max(SLICE_TWIST[slice * 2187 + twist], SLICE_FLIP[slice * 2048 + flip]);
  nodesUsed = 0;
  nodeLimit = budget;
  searchAborted = false;
  foundMoves = null;
  for (let d1 = h1; d1 <= d1cap; d1++) {
    if (searchAborted) break;
    foundMoves = null;
    phase1(start, twist, flip, slice, 0, cap, d1, -1);
    if (foundMoves !== null) return { moves: foundMoves, used: nodesUsed, aborted: false };
    if (searchAborted) break;
  }
  return { moves: null, used: nodesUsed, aborted: searchAborted };
}

// Shortest solution of length <= maxD by iterative deepening on the total
// depth: try D = lower bound, lower bound + 1, ...; the first D with a
// solution gives the shortest two-phase solution. Returns null when the
// budget runs out mid-proof (aborted) or no solution exists <= maxD.
function searchUpTo(start: Cubie, maxD: number, budget: number): { moves: number[] | null; used: number; aborted: boolean } {
  const twist = twistOf(start);
  const flip = flipOf(start);
  const slice = sliceRank(start.ep);
  const lb = Math.max(SLICE_TWIST[slice * 2187 + twist], SLICE_FLIP[slice * 2048 + flip]);
  nodesUsed = 0;
  nodeLimit = budget;
  searchAborted = false;
  foundMoves = null;
  for (let D = lb; D <= maxD; D++) {
    if (searchAborted) break;
    foundMoves = null;
    phase1(start, twist, flip, slice, 0, D, D, -1);
    if (foundMoves !== null) return { moves: foundMoves, used: nodesUsed, aborted: false };
    if (searchAborted) break;
  }
  return { moves: null, used: nodesUsed, aborted: searchAborted };
}

// Improve on `best` (null = none yet) within a node budget: safety net first
// (any solution <= 22, fast; deeper phase-1 caps for hard cubes), then try
// shorter total caps, longest first.
function improveCube(start: Cubie, budget: number, best: number[] | null): number[] | null {
  let used = 0;
  if (best === null) {
    const r = searchAny(start, 22, 12, Math.min(budget, 500000));
    used += r.used;
    if (r.moves !== null) best = r.moves;
    if (best === null && budget - used > 0) {
      const r2 = searchAny(start, 24, 13, Math.min(budget - used, 1000000));
      used += r2.used;
      if (r2.moves !== null) best = r2.moves;
    }
    if (best === null && budget - used > 0) {
      // Hard cube (phase-1 distance 13-14): deeper phase-1 search.
      const r3 = searchAny(start, 26, 14, budget - used);
      used += r3.used;
      if (r3.moves !== null) best = r3.moves;
    }
  }
  if (best === null) return null;
  if (best.length <= 19) return best;
  for (const cap of [21, 20, 19]) {
    if (best.length <= cap) continue;
    const remaining = budget - used;
    if (remaining <= 0) break;
    const r = searchAny(start, cap, 13, remaining);
    used += r.used;
    if (r.moves !== null && r.moves.length < best.length) {
      best = r.moves;
      if (best.length <= 19) break;
    }
    // Aborted (budget out) or exhausted (no solution <= cap with d1 <= 13):
    // a smaller cap cannot succeed either.
    if (r.aborted || r.moves === null) break;
  }
  return best;
}

// Replay a move list on a cube; true when it ends solved.
function solves(start: Cubie, moves: number[]): boolean {
  const c = cloneCubie(start);
  for (const m of moves) applyMove(c, m);
  return isSolved(c);
}

// ---------------------------------------------------------------- main
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const PASS1_NODES = 5000000;
const PASS2_NODES = 15000000;
const TARGET_LEN = 19;

function writeSolution(id: string, moves: number[] | null): void {
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves === null ? '\n' : moves.map((m) => MOVE_NAME[m]).join(' ') + '\n');
}

const ids = readdirSync(INPUT_DIR).sort();
const cubes: (Cubie | null)[] = [];
const bests: (number[] | null)[] = [];
// Pass 1: a verified answer for every cube, written at once.
for (let i = 0; i < ids.length; i++) {
  const id = ids[i];
  const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(facelets);
  cubes.push(cube);
  if (cube === null) { bests.push(null); writeSolution(id, null); continue; }
  let best = improveCube(cube, PASS1_NODES, null);
  if (best !== null && !solves(cube, best)) best = null;
  if (best === null) {
    // Safety net: a longer first-found search; a cube must never be left unanswered.
    const r = searchAny(cube, 28, 15, 5000000);
    if (r.moves !== null && solves(cube, r.moves)) best = r.moves;
  }
  bests.push(best);
  writeSolution(id, best);
}
// Pass 2: spend the remaining node budget on cubes still above the target length.
for (let i = 0; i < ids.length; i++) {
  const cube = cubes[i];
  const best = bests[i];
  if (cube === null || best === null || best.length <= TARGET_LEN) continue;
  const improved = improveCube(cube, PASS2_NODES, best);
  if (improved !== null && improved.length < best.length && solves(cube, improved)) {
    bests[i] = improved;
    writeSolution(ids[i], improved);
  }
}
