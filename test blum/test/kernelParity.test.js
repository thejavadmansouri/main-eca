/**
 * Dual-sided Pure-JS Oracle <-> Production (WASM-backed) <-> Rust/WASM Kernel Parity Tests (Phase 2)
 * 1. Parses shared crates/kardo-cad-core/tests/parity_vectors.tsv and asserts:
 *    pure-JS oracle (test/fixtures/kernelReference.js) === production (roomGeometry/cadDraftingEngine)
 *    === WASM ABI (cadKernel.js) === EXPECTED within 1e-9.
 * 2. Runs a 200-case deterministic LCG parity suite comparing the independent pure-JS oracle
 *    against WASM-backed production modules and raw WASM wrappers across walls, columns,
 *    openings, OSNAP selection, line offsets, and polyline offsets.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  wallRectsMm,
  columnRectMm,
  openingRectMm,
  cornerTriangle,
  extrudeRectM,
  bestSnap,
  offsetPolyline,
  rectOverlaps,
  arcThrough,
  intersectSegments,
  curveSegments,
  subtractRect,
  findNestingSpace,
  splitNestingSpace,
} from '../src/utils/cadKernel.js';
import {
  computeWallRects,
  columnRect,
  openingRect,
  solveCornerTriangle,
  extrudeRectMeters,
  findRectOverlaps,
} from '../src/utils/roomGeometry.js';
import {
  findBestSnapPoint,
  offsetCadEntity,
} from '../src/utils/cadDraftingEngine.js';
import {
  refComputeWallRects,
  refColumnRect,
  refOpeningRect,
  refFindBestSnap,
  refOffsetLine,
  refOffsetPolyline,
} from './fixtures/kernelReference.js';

const TOL = 1e-9;
const SHAPES = ['straight', 'l_shape', 'u_shape'];
const SIDES = ['back', 'left', 'right'];
const SNAP_KINDS = ['end', 'inter', 'center', 'mid'];
const GUILLOTINE_RULES = ['shorterAxis', 'longerAxis', 'minArea'];

function approx(a, b, label) {
  assert.ok(
    Math.abs(a - b) <= TOL,
    `${label}: expected ${b}, got ${a} (diff=${Math.abs(a - b)})`,
  );
}

function approxRect(got, exp, label) {
  if (exp === null) {
    assert.equal(got, null, `${label}: expected null`);
    return;
  }
  assert.ok(got, `${label}: expected rect`);
  approx(got.x, exp.x, `${label}.x`);
  approx(got.y, exp.y, `${label}.y`);
  approx(got.width, exp.width, `${label}.width`);
  approx(got.height, exp.height, `${label}.height`);
}

function parseNums(str) {
  return str.split(',').map((tok) => Number(tok.trim()));
}

function parseOptRect(tokens) {
  if (tokens[0] === 'none') return null;
  return {
    x: Number(tokens[0]),
    y: Number(tokens[1]),
    width: Number(tokens[2]),
    height: Number(tokens[3]),
  };
}

test('pure-JS oracle fixture has zero imports and zero WebAssembly usage', () => {
  const src = readFileSync(new URL('./fixtures/kernelReference.js', import.meta.url), 'utf8');
  const withoutComments = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  assert.equal(/\bimport\b|\brequire\s*\(|\bWebAssembly\b/.test(withoutComments), false);
});

test('shared parity_vectors.tsv matches pure-JS oracle, production modules, and WASM ABI within 1e-9', () => {
  const raw = readFileSync(
    new URL('../../crates/kardo-cad-core/tests/parity_vectors.tsv', import.meta.url),
    'utf8',
  );
  let ran = 0;

  for (const [idx, line] of raw.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const cols = trimmed.split('\t');
    assert.equal(cols.length, 4, `line ${idx + 1}: expected 4 tab columns`);
    const [op, name, inp, exp] = cols;
    const ctx = `${op}/${name} (line ${idx + 1})`;

    if (op === 'WALLS') {
      const [shapeId, backSpan, leftSpan, rightSpan, thickness] = parseNums(inp);
      const toks = exp.split(',');
      const expBack = parseOptRect(toks.slice(0, 4));
      const expLeft = parseOptRect(toks.slice(4, 8));
      const expRight = parseOptRect(toks.slice(8, 12));
      const layoutArg = {
        effectiveShape: SHAPES[shapeId],
        backSpanMm: backSpan,
        leftSpanMm: leftSpan,
        rightSpanMm: rightSpan,
      };

      const refRes = refComputeWallRects(layoutArg, thickness);
      approxRect(refRes.back.rect, expBack, `${ctx} oracle.back`);
      approxRect(refRes.left ? refRes.left.rect : null, expLeft, `${ctx} oracle.left`);
      approxRect(refRes.right ? refRes.right.rect : null, expRight, `${ctx} oracle.right`);

      const prodRes = computeWallRects(layoutArg, thickness);
      approxRect(prodRes.back.rect, expBack, `${ctx} prod.back`);
      approxRect(prodRes.left ? prodRes.left.rect : null, expLeft, `${ctx} prod.left`);
      approxRect(prodRes.right ? prodRes.right.rect : null, expRight, `${ctx} prod.right`);

      const wasmRes = wallRectsMm(shapeId, backSpan, leftSpan, rightSpan, thickness);
      approxRect(wasmRes.back, expBack, `${ctx} wasm.back`);
      approxRect(wasmRes.left, expLeft, `${ctx} wasm.left`);
      approxRect(wasmRes.right, expRight, `${ctx} wasm.right`);
    } else if (op === 'COLUMN') {
      const [sideId, backSpan, leftSpan, rightSpan, ceiling, off, w, d, h] = parseNums(inp);
      const e = parseNums(exp);
      const expRect = { x: e[4], y: e[5], width: e[6], height: e[7] };
      const colArg = { wallSide: SIDES[sideId], offsetMm: off, widthMm: w, depthMm: d, heightMm: h };
      const layoutArg = {
        backSpanMm: backSpan,
        leftSpanMm: leftSpan,
        rightSpanMm: rightSpan,
        room: { ceilingHeightMm: ceiling },
      };

      for (const [tag, res] of [
        ['oracle', refColumnRect(colArg, layoutArg)],
        ['prod', columnRect(colArg, layoutArg)],
        ['wasm', columnRectMm(sideId, backSpan, leftSpan, rightSpan, ceiling, off, w, d, h)],
      ]) {
        approx(res.offsetMm, e[0], `${ctx} ${tag}.offsetMm`);
        approx(res.widthMm, e[1], `${ctx} ${tag}.widthMm`);
        approx(res.depthMm, e[2], `${ctx} ${tag}.depthMm`);
        approx(res.heightMm, e[3], `${ctx} ${tag}.heightMm`);
        approxRect(res.rect, expRect, `${ctx} ${tag}.rect`);
      }
    } else if (op === 'OPENING') {
      const [sideId, isDoor, backSpan, leftSpan, rightSpan, ceiling, off, w, sill, h] = parseNums(inp);
      const e = parseNums(exp);
      const expRect = { x: e[4], y: e[5], width: e[6], height: e[7] };
      const opArg = {
        wallSide: SIDES[sideId],
        kind: isDoor ? 'door' : 'window',
        offsetMm: off,
        widthMm: w,
        sillMm: sill,
        heightMm: h,
      };
      const layoutArg = {
        backSpanMm: backSpan,
        leftSpanMm: leftSpan,
        rightSpanMm: rightSpan,
        room: { ceilingHeightMm: ceiling },
      };

      for (const [tag, res] of [
        ['oracle', refOpeningRect(opArg, layoutArg)],
        ['prod', openingRect(opArg, layoutArg)],
        ['wasm', openingRectMm(sideId, isDoor !== 0, backSpan, leftSpan, rightSpan, ceiling, off, w, sill, h)],
      ]) {
        approx(res.offsetMm, e[0], `${ctx} ${tag}.offsetMm`);
        approx(res.widthMm, e[1], `${ctx} ${tag}.widthMm`);
        approx(res.bottomMm, e[2], `${ctx} ${tag}.bottomMm`);
        approx(res.heightMm, e[3], `${ctx} ${tag}.heightMm`);
        approxRect(res.rect, expRect, `${ctx} ${tag}.rect`);
      }
    } else if (op === 'TRIANGLE') {
      const [a, b, diag] = parseNums(inp);
      const got = cornerTriangle(a, b, diag);
      if (exp === 'none') {
        assert.equal(got, null, `${ctx}: expected null`);
      } else {
        const e = parseNums(exp);
        assert.ok(got, `${ctx}: expected triangle`);
        approx(got.angleRad, e[0], `${ctx} angleRad`);
        approx(got.angleDeg, e[1], `${ctx} angleDeg`);
        approx(got.skewDeg, e[2], `${ctx} skewDeg`);
        approx(got.bx, e[3], `${ctx} bx`);
        approx(got.by, e[4], `${ctx} by`);
      }
    } else if (op === 'EXTRUDE') {
      const [x, y, w, h, bottomMm, heightMm] = parseNums(inp);
      const got = extrudeRectM({ x, y, width: w, height: h }, bottomMm, heightMm);
      const e = parseNums(exp);
      approx(got.cx, e[0], `${ctx} cx`);
      approx(got.cy, e[1], `${ctx} cy`);
      approx(got.cz, e[2], `${ctx} cz`);
      approx(got.sx, e[3], `${ctx} sx`);
      approx(got.sy, e[4], `${ctx} sy`);
      approx(got.sz, e[5], `${ctx} sz`);
    } else if (op === 'SNAP') {
      const parts = inp.split(';');
      const [rawX, rawY, tol] = parseNums(parts[0]);
      const targets = parts.slice(1).map((p) => {
        const [x, y, kind] = parseNums(p);
        return { x, y, kind, type: SNAP_KINDS[kind] ?? 'unknown', label: null };
      });
      const oracleRes = refFindBestSnap({ x: rawX, y: rawY }, targets, tol);
      const wasmRes = bestSnap({ x: rawX, y: rawY }, targets, tol);
      if (exp === 'none') {
        assert.equal(oracleRes, null, `${ctx} oracle: expected null`);
        assert.equal(wasmRes, null, `${ctx} wasm: expected null`);
      } else {
        const [eIdx, ex, ey, eKind] = parseNums(exp);
        assert.ok(oracleRes, `${ctx} oracle: expected hit`);
        assert.equal(oracleRes.index, eIdx, `${ctx} oracle.index`);
        approx(oracleRes.x, ex, `${ctx} oracle.x`);
        approx(oracleRes.y, ey, `${ctx} oracle.y`);
        assert.equal(oracleRes.type, SNAP_KINDS[eKind], `${ctx} oracle.type`);

        assert.ok(wasmRes, `${ctx} wasm: expected hit`);
        assert.equal(wasmRes.index, eIdx, `${ctx} wasm.index`);
        approx(wasmRes.x, ex, `${ctx} wasm.x`);
        approx(wasmRes.y, ey, `${ctx} wasm.y`);
        assert.equal(wasmRes.kind, eKind, `${ctx} wasm.kind`);
      }
      if (targets.every((t) => t.kind >= 0 && t.kind <= 3)) {
        const prodRes = findBestSnapPoint({ x: rawX, y: rawY }, targets, {
          osnapEnabled: true,
          gridSnapEnabled: false,
          toleranceMm: tol,
        });
        if (exp === 'none') {
          assert.equal(prodRes.snapType, 'free', `${ctx} prod: expected free`);
        } else {
          const [, ex, ey, eKind] = parseNums(exp);
          approx(prodRes.x, ex, `${ctx} prod.x`);
          approx(prodRes.y, ey, `${ctx} prod.y`);
          assert.equal(prodRes.snapType, SNAP_KINDS[eKind], `${ctx} prod.snapType`);
        }
      }
    } else if (op === 'OFFSET_POLY') {
      const parts = inp.split(';');
      const [closedFlag, dist, refX, refY] = parseNums(parts[0]);
      const closed = closedFlag !== 0;
      const pts = parts.slice(1).map((p) => {
        const [x, y] = parseNums(p);
        return { x, y };
      });

      const oraclePts = refOffsetPolyline(pts, closed, dist, { x: refX, y: refY });
      const wasmPts = offsetPolyline(pts, closed, dist, { x: refX, y: refY });
      const prodEnt = offsetCadEntity({ type: 'polyline', closed, points: pts }, dist, { x: refX, y: refY });
      if (exp === 'none') {
        assert.equal(oraclePts, null, `${ctx} oracle: expected null`);
        assert.equal(wasmPts, null, `${ctx} wasm: expected null`);
        assert.equal(prodEnt, null, `${ctx} prod: expected null`);
      } else {
        const expPts = exp.split(';').map((p) => {
          const [x, y] = parseNums(p);
          return { x, y };
        });
        for (const [tag, gotPts] of [
          ['oracle', oraclePts],
          ['wasm', wasmPts],
          ['prod', prodEnt?.points],
        ]) {
          assert.ok(gotPts && gotPts.length === expPts.length, `${ctx} ${tag} len`);
          for (let i = 0; i < expPts.length; i++) {
            approx(gotPts[i].x, expPts[i].x, `${ctx} ${tag}[${i}].x`);
            approx(gotPts[i].y, expPts[i].y, `${ctx} ${tag}[${i}].y`);
          }
        }
      }
    } else if (op === 'ARC') {
      const [ax, ay, mx, my, bx, by] = parseNums(inp);
      const got = arcThrough({ x: ax, y: ay }, { x: mx, y: my }, { x: bx, y: by });
      if (exp === 'none') {
        assert.equal(got, null, `${ctx}: expected null`);
      } else {
        const e = parseNums(exp);
        assert.ok(got, `${ctx}: expected arc`);
        approx(got.cx, e[0], `${ctx} cx`);
        approx(got.cy, e[1], `${ctx} cy`);
        approx(got.r, e[2], `${ctx} r`);
        approx(got.start, e[3], `${ctx} start`);
        approx(got.sweep, e[4], `${ctx} sweep`);
      }
    } else if (op === 'INTERSECT') {
      const [ax, ay, bx, by, cx, cy, dx, dy] = parseNums(inp);
      const got = intersectSegments({ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy }, { x: dx, y: dy });
      if (exp === 'none') {
        assert.equal(got, null, `${ctx}: expected null`);
      } else {
        const [ex, ey] = parseNums(exp);
        assert.ok(got, `${ctx}: expected point`);
        approx(got.x, ex, `${ctx}.x`);
        approx(got.y, ey, `${ctx}.y`);
      }
    } else if (op === 'CURVE_SEGS') {
      const [r, sweep, tol] = parseNums(inp);
      assert.equal(curveSegments(r, sweep, tol), Number(exp), ctx);
    } else if (op === 'SUBTRACT_RECT') {
      const [aStr, bStr] = inp.split(';');
      const [ax, ay, aw, ah] = parseNums(aStr);
      const [bx, by, bw, bh] = parseNums(bStr);
      const got = subtractRect({ x: ax, y: ay, width: aw, height: ah }, { x: bx, y: by, width: bw, height: bh });
      if (exp === 'none') {
        assert.equal(got.length, 0, `${ctx}: expected empty`);
      } else {
        const expRects = exp.split(';').map((s) => {
          const [x, y, width, height] = parseNums(s);
          return { x, y, width, height };
        });
        assert.equal(got.length, expRects.length, `${ctx} len`);
        expRects.forEach((er, i) => approxRect(got[i], er, `${ctx}[${i}]`));
      }
    } else if (op === 'BEST_FIT') {
      const parts = inp.split(';');
      const [pw, ph, allowRot] = parseNums(parts[0]);
      const spaces = parts.slice(1).map((s) => {
        const [width, height] = parseNums(s);
        return { width, height };
      });
      const got = findNestingSpace(spaces, { width: pw, height: ph, allowRotation: allowRot !== 0 });
      if (exp === 'none') {
        assert.equal(got, null, `${ctx}: expected null`);
      } else {
        const [eIdx, eRot] = parseNums(exp);
        assert.ok(got, `${ctx}: expected fit`);
        assert.equal(got.rectIndex, eIdx, `${ctx} rectIndex`);
        assert.equal(got.rotated, eRot !== 0, `${ctx} rotated`);
      }
    } else if (op === 'SPLIT_GUILL') {
      const [x, y, width, height, pw, ph, kerf, ruleId] = parseNums(inp);
      const got = splitNestingSpace({ x, y, width, height }, pw, ph, kerf, GUILLOTINE_RULES[ruleId]);
      if (exp === 'none') {
        assert.equal(got.length, 0, `${ctx}: expected empty`);
      } else {
        const expRects = exp.split(';').map((s) => {
          const [rx, ry, rw, rh] = parseNums(s);
          return { x: rx, y: ry, width: rw, height: rh };
        });
        assert.equal(got.length, expRects.length, `${ctx} len`);
        expRects.forEach((er, i) => approxRect(got[i], er, `${ctx}[${i}]`));
      }
    } else if (op === 'OVERLAPS') {
      const parts = inp.split(';');
      const uCount = Number(parts[0]);
      const allRects = parts.slice(1).map((s) => {
        const [x, y, width, height] = parseNums(s);
        return { x, y, width, height };
      });
      const got = rectOverlaps(allRects.slice(0, uCount), allRects.slice(uCount));
      if (exp === 'none') {
        assert.equal(got.length, 0, `${ctx}: expected empty`);
      } else {
        const expPairs = exp.split(';').map((s) => parseNums(s));
        assert.deepEqual(got, expPairs, ctx);
      }
    } else {
      assert.fail(`Unknown op ${op} in ${ctx}`);
    }
    ran += 1;
  }
  assert.ok(ran >= 42, `expected >= 42 parity vectors, ran ${ran}`);
});

test('200-case deterministic LCG parity: pure-JS oracle vs WASM-backed production & ABI', () => {
  let seed = 0x5eed1234;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const range = (min, max) => min + rand() * (max - min);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  for (let i = 0; i < 200; i++) {
    const shapeId = i % 3;
    const shape = SHAPES[shapeId];
    const spanSample = () => {
      const r = rand();
      if (r < 0.08) return -Math.round(range(1, 200));
      if (r < 0.14) return 0;
      if (r < 0.25) return Math.round(range(50, 599));
      return Math.round(range(600, 8000));
    };
    const backSpan = spanSample();
    const leftSpan = spanSample();
    const rightSpan = spanSample();
    const thickness = rand() < 0.15 ? 0 : Math.round(range(20, 180));
    const wallLayoutArg = {
      effectiveShape: shape,
      backSpanMm: backSpan,
      leftSpanMm: leftSpan,
      rightSpanMm: rightSpan,
    };

    // 1. Wall rects parity: oracle === prod (roomGeometry) === raw WASM
    const wOracle = refComputeWallRects(wallLayoutArg, thickness);
    const wProd = computeWallRects(wallLayoutArg, thickness);
    const wWasm = wallRectsMm(shapeId, backSpan, leftSpan, rightSpan, thickness);
    approxRect(wProd.back.rect, wOracle.back.rect, `lcg[${i}] prod.walls.back`);
    approxRect(wProd.left ? wProd.left.rect : null, wOracle.left ? wOracle.left.rect : null, `lcg[${i}] prod.walls.left`);
    approxRect(wProd.right ? wProd.right.rect : null, wOracle.right ? wOracle.right.rect : null, `lcg[${i}] prod.walls.right`);
    approxRect(wWasm.back, wOracle.back.rect, `lcg[${i}] wasm.walls.back`);
    approxRect(wWasm.left, wOracle.left ? wOracle.left.rect : null, `lcg[${i}] wasm.walls.left`);
    approxRect(wWasm.right, wOracle.right ? wOracle.right.rect : null, `lcg[${i}] wasm.walls.right`);

    // 2. Column rect parity: oracle === prod === raw WASM
    const sideId = Math.floor(rand() * 3);
    const side = SIDES[sideId];
    const ceiling = rand() < 0.1 ? 0 : Math.round(range(150, 4000));
    const colOff = Math.round(range(-500, 9000));
    const colW = Math.round(range(0, 2500));
    const colD = Math.round(range(0, 3500));
    const colH = rand() < 0.15 ? 0 : Math.round(range(20, 4500));
    const colArg = { wallSide: side, offsetMm: colOff, widthMm: colW, depthMm: colD, heightMm: colH };
    const roomLayoutArg = {
      backSpanMm: backSpan,
      leftSpanMm: leftSpan,
      rightSpanMm: rightSpan,
      room: { ceilingHeightMm: ceiling },
    };

    const cOracle = refColumnRect(colArg, roomLayoutArg);
    const cProd = columnRect(colArg, roomLayoutArg);
    const cWasm = columnRectMm(sideId, backSpan, leftSpan, rightSpan, ceiling, colOff, colW, colD, colH);
    for (const [tag, res] of [['prod', cProd], ['wasm', cWasm]]) {
      approx(res.offsetMm, cOracle.offsetMm, `lcg[${i}] ${tag}.col.offsetMm`);
      approx(res.widthMm, cOracle.widthMm, `lcg[${i}] ${tag}.col.widthMm`);
      approx(res.depthMm, cOracle.depthMm, `lcg[${i}] ${tag}.col.depthMm`);
      approx(res.heightMm, cOracle.heightMm, `lcg[${i}] ${tag}.col.heightMm`);
      approxRect(res.rect, cOracle.rect, `lcg[${i}] ${tag}.col.rect`);
    }

    // 3. Opening rect parity: oracle === prod === raw WASM
    const isDoor = rand() < 0.5;
    const opOff = Math.round(range(-500, 9000));
    const opW = rand() < 0.1 ? 0 : Math.round(range(10, 3000));
    const opSill = Math.round(range(-50, 1800));
    const opH = rand() < 0.1 ? 0 : Math.round(range(50, 3500));
    const opArg = {
      wallSide: side,
      kind: isDoor ? 'door' : 'window',
      offsetMm: opOff,
      widthMm: opW,
      sillMm: opSill,
      heightMm: opH,
    };

    const oOracle = refOpeningRect(opArg, roomLayoutArg);
    const oProd = openingRect(opArg, roomLayoutArg);
    const oWasm = openingRectMm(sideId, isDoor, backSpan, leftSpan, rightSpan, ceiling, opOff, opW, opSill, opH);
    for (const [tag, res] of [['prod', oProd], ['wasm', oWasm]]) {
      approx(res.offsetMm, oOracle.offsetMm, `lcg[${i}] ${tag}.op.offsetMm`);
      approx(res.widthMm, oOracle.widthMm, `lcg[${i}] ${tag}.op.widthMm`);
      approx(res.bottomMm, oOracle.bottomMm, `lcg[${i}] ${tag}.op.bottomMm`);
      approx(res.heightMm, oOracle.heightMm, `lcg[${i}] ${tag}.op.heightMm`);
      approxRect(res.rect, oOracle.rect, `lcg[${i}] ${tag}.op.rect`);
    }

    // 4. OSNAP, line offset & polyline offset parity (50 cases)
    if (i < 50) {
      const raw = { x: range(-500, 500), y: range(-500, 500) };
      const tol = range(2, 40);
      const targets = Array.from({ length: 12 }, () => {
        const type = pick(SNAP_KINDS);
        return { x: raw.x + range(-50, 50), y: raw.y + range(-50, 50), type, label: null };
      });
      const sOracle = refFindBestSnap(raw, targets, tol);
      const sProd = findBestSnapPoint(raw, targets, { osnapEnabled: true, gridSnapEnabled: false, toleranceMm: tol });
      const sWasm = bestSnap(raw, targets, tol);
      if (!sOracle) {
        assert.equal(sProd.snapType, 'free', `lcg[${i}] prod.snap expected free`);
        assert.equal(sWasm, null, `lcg[${i}] wasm.snap expected null`);
      } else {
        assert.ok(sWasm, `lcg[${i}] wasm.snap expected hit`);
        approx(sProd.x, sOracle.x, `lcg[${i}] prod.snap.x`);
        approx(sProd.y, sOracle.y, `lcg[${i}] prod.snap.y`);
        assert.equal(sProd.snapType, sOracle.type, `lcg[${i}] prod.snap.type`);
        approx(sWasm.x, sOracle.x, `lcg[${i}] wasm.snap.x`);
        approx(sWasm.y, sOracle.y, `lcg[${i}] wasm.snap.y`);
        assert.equal(sWasm.type, sOracle.type, `lcg[${i}] wasm.snap.type`);
      }

      // Line/wall offset parity: oracle vs production
      const lineEnt = {
        type: i % 2 === 0 ? 'line' : 'wall',
        x1: Math.round(range(-1000, 1000)),
        y1: Math.round(range(-1000, 1000)),
        x2: Math.round(range(-1000, 1000)),
        y2: Math.round(range(-1000, 1000)),
      };
      const lineDist = Math.round(range(10, 200));
      const lineRef = { x: range(-1500, 1500), y: range(-1500, 1500) };
      const lOracle = refOffsetLine(lineEnt, lineDist, lineRef);
      const lProd = offsetCadEntity(lineEnt, lineDist, lineRef);
      if (!lOracle) {
        assert.equal(lProd, null, `lcg[${i}] line offset expected null`);
      } else {
        assert.ok(lProd, `lcg[${i}] line offset expected hit`);
        approx(lProd.x1, lOracle.x1, `lcg[${i}] line.x1`);
        approx(lProd.y1, lOracle.y1, `lcg[${i}] line.y1`);
        approx(lProd.x2, lOracle.x2, `lcg[${i}] line.x2`);
        approx(lProd.y2, lOracle.y2, `lcg[${i}] line.y2`);
      }

      // Polyline offset parity: oracle === prod === raw WASM
      const closed = i % 2 === 0;
      const nPts = closed ? 4 : 3 + (i % 3);
      const pts = Array.from({ length: nPts }, (_, k) => {
        const ang = (k / nPts) * Math.PI * 2;
        const rad = range(200, 1200);
        return { x: Math.round(Math.cos(ang) * rad), y: Math.round(Math.sin(ang) * rad) };
      });
      const dist = Math.round(range(10, 150));
      const refPt = { x: range(-1500, 1500), y: range(-1500, 1500) };
      const pOracle = refOffsetPolyline(pts, closed, dist, refPt);
      const pProd = offsetCadEntity({ type: 'polyline', closed, points: pts }, dist, refPt);
      const pWasm = offsetPolyline(pts, closed, dist, refPt);
      assert.ok(pOracle && pProd && pWasm && pProd.points.length === pOracle.length && pWasm.length === pOracle.length, `lcg[${i}] poly len`);
      for (let k = 0; k < pOracle.length; k++) {
        approx(pProd.points[k].x, pOracle[k].x, `lcg[${i}] prod.poly[${k}].x`);
        approx(pProd.points[k].y, pOracle[k].y, `lcg[${i}] prod.poly[${k}].y`);
        approx(pWasm[k].x, pOracle[k].x, `lcg[${i}] wasm.poly[${k}].x`);
        approx(pWasm[k].y, pOracle[k].y, `lcg[${i}] wasm.poly[${k}].y`);
      }
    }
  }
});

test('roomGeometry.js re-exports & null/undefined/empty edge guards match WASM kernel', () => {
  assert.equal(solveCornerTriangle, cornerTriangle);
  assert.equal(extrudeRectMeters, extrudeRectM);
  assert.equal(findRectOverlaps, rectOverlaps);

  const col = columnRect({ id: 'c_def', widthMm: '', depthMm: null, heightMm: undefined, label: 'ستون' }, {});
  assert.equal(col.id, 'c_def');
  assert.equal(col.label, 'ستون');
  assert.equal(col.wallSide, 'back');
  assert.equal(col.offsetMm, 0);
  assert.equal(col.widthMm, 350);
  assert.equal(col.depthMm, 350);
  assert.equal(col.heightMm, 2800);

  const win = openingRect({ id: 'w_def', widthMm: '', sillMm: undefined, heightMm: null }, {});
  assert.equal(win.id, 'w_def');
  assert.equal(win.kind, 'window');
  assert.equal(win.wallSide, 'back');
  assert.equal(win.widthMm, 1000);
  assert.equal(win.bottomMm, 1100);
  assert.equal(win.heightMm, 1100);

  const door = openingRect({ id: 'd_def', kind: 'door', sillMm: 900, heightMm: '' }, {});
  assert.equal(door.bottomMm, 0);
  assert.equal(door.heightMm, 2100);

  const tri = solveCornerTriangle(3000, 4000, 5000);
  approx(tri.angleDeg, 90, 're-exported solveCornerTriangle');
  const box = extrudeRectMeters({ x: 0, y: -320, width: 1000, height: 40 }, 0, 2800);
  approx(box.cx, 0.5, 're-exported extrudeRectMeters.cx');
  assert.deepEqual(
    findRectOverlaps([{ x: 0, y: 0, width: 600, height: 560 }], [{ x: 500, y: 100, width: 350, height: 350 }]),
    [[0, 0]],
  );
});
