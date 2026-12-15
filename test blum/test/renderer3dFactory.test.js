/**
 * Unit tests for 3D Renderer Factory (WebGPU + WebGL2 fallback) and roomUtilityScenePos (Phase 4 Step 4A)
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectWebGpuSupport,
  createStudioGlFactory,
  roomUtilityScenePos,
} from '../src/utils/renderer3dFactory.js';
import { WALL_BACK_INNER_Y_MM } from '../src/utils/roomGeometry.js';

test('detectWebGpuSupport checks navigator.gpu.requestAdapter safely', () => {
  assert.equal(detectWebGpuSupport(null), false);
  assert.equal(detectWebGpuSupport({}), false);
  assert.equal(detectWebGpuSupport({ gpu: {} }), false);
  assert.equal(detectWebGpuSupport({ gpu: { requestAdapter: async () => ({}) } }), true);
});

test('createStudioGlFactory uses WebGPURenderer and awaits init() BEFORE resolving', async () => {
  const events = [];
  const fakeCanvas = { tagName: 'CANVAS' };
  let capturedOpts = null;

  class MockWebGPURenderer {
    constructor(opts) {
      capturedOpts = opts;
      this.kind = 'mock-webgpu';
      this.initialized = false;
      events.push('construct');
    }
    async init() {
      events.push('init-start');
      await new Promise((r) => setTimeout(r, 10));
      this.initialized = true;
      events.push('init-done');
    }
  }

  let webglCalls = 0;
  const factory = createStudioGlFactory({
    navigatorObj: { gpu: { requestAdapter: async () => ({ name: 'mock-adapter' }) } },
    loadWebGpu: async () => ({ WebGPURenderer: MockWebGPURenderer }),
    createWebGl: () => {
      webglCalls += 1;
      return { kind: 'mock-webgl' };
    },
    onBackendSelected: (backend) => events.push(`selected:${backend}`),
  });

  const renderer = await factory({ canvas: fakeCanvas });
  assert.equal(renderer.kind, 'mock-webgpu');
  assert.equal(renderer.initialized, true);
  assert.equal(webglCalls, 0);
  assert.equal(capturedOpts.canvas, fakeCanvas);
  assert.equal(capturedOpts.antialias, true);
  assert.equal(capturedOpts.alpha, true);
  assert.equal(capturedOpts.powerPreference, 'low-power');
  assert.deepEqual(events, ['construct', 'init-start', 'init-done', 'selected:webgpu']);

  // Respects explicit alpha: false when passed in defaultProps
  await factory({ canvas: fakeCanvas, alpha: false });
  assert.equal(capturedOpts.alpha, false);
});

test('createStudioGlFactory falls back to WebGL2 when navigator.gpu is absent', async () => {
  const backends = [];
  let webglArgs = null;
  const fakeCanvas = { id: 'c1' };

  const factory = createStudioGlFactory({
    preserveDrawingBuffer: true,
    navigatorObj: {},
    createWebGl: (props, opts) => {
      webglArgs = { props, opts };
      return { kind: 'mock-webgl2' };
    },
    onBackendSelected: (b) => backends.push(b),
  });

  const renderer = await factory({ canvas: fakeCanvas });
  assert.equal(renderer.kind, 'mock-webgl2');
  assert.deepEqual(backends, ['webgl2']);
  assert.equal(webglArgs.props.canvas, fakeCanvas);
  assert.equal(webglArgs.opts.preserveDrawingBuffer, true);
});

test('createStudioGlFactory falls back to WebGL2 when requestAdapter() returns null', async () => {
  const backends = [];
  let loadCalls = 0;

  const factory = createStudioGlFactory({
    navigatorObj: { gpu: { requestAdapter: async () => null } },
    loadWebGpu: async () => {
      loadCalls += 1;
      return {};
    },
    createWebGl: () => ({ kind: 'mock-webgl2-null-adapter' }),
    onBackendSelected: (b) => backends.push(b),
  });

  const renderer = await factory({ canvas: {} });
  assert.equal(renderer.kind, 'mock-webgl2-null-adapter');
  assert.equal(loadCalls, 0);
  assert.deepEqual(backends, ['webgl2']);
});

test('createStudioGlFactory falls back cleanly to WebGL2 when WebGPU init() or import rejects', async () => {
  const backends1 = [];
  let disposed = false;

  class FailingWebGPURenderer {
    async init() {
      throw new Error('GPUDevice lost');
    }
    dispose() {
      disposed = true;
    }
  }

  const factory1 = createStudioGlFactory({
    navigatorObj: { gpu: { requestAdapter: async () => ({}) } },
    loadWebGpu: async () => ({ WebGPURenderer: FailingWebGPURenderer }),
    createWebGl: () => ({ kind: 'mock-webgl2-after-init-fail' }),
    onBackendSelected: (b) => backends1.push(b),
  });

  const r1 = await factory1({ canvas: {} });
  assert.equal(r1.kind, 'mock-webgl2-after-init-fail');
  assert.equal(disposed, true);
  assert.deepEqual(backends1, ['webgl2']);

  // Also test synchronous throw inside loadWebGpu / import rejection
  const backends2 = [];
  let webglCount = 0;
  const factory2 = createStudioGlFactory({
    navigatorObj: { gpu: { requestAdapter: async () => ({}) } },
    loadWebGpu: () => {
      throw new Error('module unavailable');
    },
    createWebGl: () => {
      webglCount += 1;
      return { kind: 'mock-webgl2-after-import-throw' };
    },
    onBackendSelected: (b) => backends2.push(b),
  });

  const r2 = await factory2({ canvas: {} });
  assert.equal(r2.kind, 'mock-webgl2-after-import-throw');
  assert.equal(webglCount, 1);
  assert.deepEqual(backends2, ['webgl2']);
});

test('roomUtilityScenePos computes exact clamped 2D->3D scene positions for back, left, right, and floor', () => {
  const layout = {
    backSpanMm: 4000,
    leftSpanMm: 2600,
    rightSpanMm: 2200,
    room: { ceilingHeightMm: 2800 },
  };

  // Back wall: offset=1000 on 4000mm -> planX = -2000 + 1000 = -1000, planY = -320 + 25 = -295
  const backUt = roomUtilityScenePos(
    { kind: 'water_pipe', wallSide: 'back', offsetMm: 1000, sizeMm: 50, depthMm: 50, heightMm: 700, elevationMm: 0 },
    layout,
  );
  assert.equal(backUt.side, 'back');
  assert.equal(backUt.planX, -1000);
  assert.equal(backUt.planY, WALL_BACK_INNER_Y_MM + 25);
  assert.ok(Math.abs(backUt.x - -1.0) < 1e-9);
  assert.ok(Math.abs(backUt.z - -0.295) < 1e-9);
  assert.ok(Math.abs(backUt.y - 0.35) < 1e-9);
  assert.equal(backUt.rotY, 0);

  // Left wall: offset=3500 clamped to 2600 -> planX = -2000 + 25 = -1975, planY = -320 + 2600 = 2280
  const leftUt = roomUtilityScenePos(
    { kind: 'outlet', wallSide: 'left', offsetMm: 3500, elevationMm: 1100 },
    layout,
  );
  assert.equal(leftUt.offsetMm, 2600);
  assert.equal(leftUt.planX, -1975);
  assert.equal(leftUt.planY, 2280);
  assert.ok(Math.abs(leftUt.x - -1.975) < 1e-9);
  assert.ok(Math.abs(leftUt.z - 2.28) < 1e-9);
  assert.ok(Math.abs(leftUt.y - (1100 + 90 / 2) * 0.001) < 1e-9);
  assert.ok(Math.abs(leftUt.rotY - Math.PI / 2) < 1e-9);

  // Right wall: negative offset clamped to 0 -> planX = 2000 - 25 = 1975, planY = -320
  const rightUt = roomUtilityScenePos(
    { kind: 'gas_pipe', wallSide: 'right', offsetMm: -100 },
    layout,
  );
  assert.equal(rightUt.offsetMm, 0);
  assert.equal(rightUt.planX, 1975);
  assert.equal(rightUt.planY, WALL_BACK_INNER_Y_MM);
  assert.ok(Math.abs(rightUt.x - 1.975) < 1e-9);
  assert.ok(Math.abs(rightUt.z - -0.32) < 1e-9);
  assert.ok(Math.abs(rightUt.rotY - -Math.PI / 2) < 1e-9);

  // Floor: uses planX/planY (default planY = 1250 when missing, preserves 0 when explicit)
  const floorDefault = roomUtilityScenePos({ kind: 'drain', wallSide: 'floor', planX: 400 }, layout);
  assert.equal(floorDefault.planX, 400);
  assert.equal(floorDefault.planY, 1250);
  assert.ok(Math.abs(floorDefault.x - 0.4) < 1e-9);
  assert.ok(Math.abs(floorDefault.z - 1.25) < 1e-9);
  assert.equal(floorDefault.rotY, 0);

  const floorZeroY = roomUtilityScenePos({ kind: 'drain', wallSide: 'floor', planX: -200, planY: 0 }, layout);
  assert.equal(floorZeroY.planY, 0);
  assert.equal(floorZeroY.z, 0);

  // Null safety & missing side wall skip (matches 2D roomUtilityPlanPos)
  assert.equal(roomUtilityScenePos(null, layout), null);
  const straightLayout = {
    ...layout,
    wallGeometry: { back: { rect: {} }, left: null, right: null },
  };
  assert.equal(
    roomUtilityScenePos({ kind: 'water_pipe', wallSide: 'left', offsetMm: 500 }, straightLayout),
    null,
  );
  assert.equal(
    roomUtilityScenePos({ kind: 'gas_pipe', wallSide: 'right', offsetMm: 500 }, straightLayout),
    null,
  );
  assert.ok(
    roomUtilityScenePos({ kind: 'drain', wallSide: 'floor', planX: 0, planY: 1200 }, straightLayout),
  );
});
