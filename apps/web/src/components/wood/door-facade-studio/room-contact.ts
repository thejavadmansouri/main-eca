import { Box3, Vector3, Mesh, type Object3D, type BufferGeometry } from "three";
import { OBB } from "three/examples/jsm/math/OBB.js";
import type { motionRig } from "./room-motion";
type Rigs = Map<string, ReturnType<typeof motionRig>>;
export type Contact = {
  at: number;
  first: string;
  second: string;
  objects: Mesh[];
  measure: string;
};
type Cell = { box: Box3; world: Box3; obb: OBB };
export function updateBounds(c: Cell, node: Object3D) {
  const m = node.matrixWorld;
  c.world.copy(c.box).applyMatrix4(m);
  c.obb.fromBox3(c.box);
  c.obb.center.applyMatrix4(m);
  c.obb.rotation.setFromMatrix4(m);
  // Suppress touching surfaces and sub-0.2 mm model noise.
  c.obb.halfSize.subScalar(0.1).max(zero);
}
const zero = new Vector3();
export function bounds(box: Box3): Cell {
  return { box, world: new Box3(), obb: new OBB() };
}
function cells(g: BufferGeometry) {
  const grid = g.userData.patchGrid;
  const cells: Cell[] = [];
  if (grid) {
    const p = g.getAttribute("position"),
      { w, h } = grid,
      n = (w + 1) * (h + 1);
    const v = new Vector3();
    const dx = Math.ceil(w / 16),
      dy = Math.ceil(h / 16);
    for (let j = 0; j < h; j += dy)
      for (let i = 0; i < w; i += dx) {
        const box = new Box3();
        for (let b = j; b <= Math.min(j + dy, h); b++)
          for (let a = i; a <= Math.min(i + dx, w); a++)
            for (const k of [0, n])
              box.expandByPoint(v.fromBufferAttribute(p, b * (w + 1) + a + k));
        cells.push(bounds(box));
      }
  } else if (g.userData.bendSlices) {
    for (const b of g.userData.bendSlices) cells.push(bounds(b));
  }
  return cells;
}
export function overlaps(a: Cell, b: Cell) {
  return a.world.intersectsBox(b.world) && a.obb.intersectsOBB(b.obb);
}
export function collisionMonitor(root: Object3D, rigs: Rigs, ceiling: number) {
  const moves = [...rigs].flatMap(([row, list]) =>
    list.map((r) => ({ ...r, row })),
  );
  const owners = new Map<Object3D, { group: Object3D[]; index: number }>();
  moves.forEach((r, index) =>
    r.groups.forEach((group) =>
      group.forEach((node) => owners.set(node, { group, index })),
    ),
  );
  const bodies: {
    mesh: Mesh;
    label: string;
    owner?: ReturnType<typeof owners.get>;
    box: Cell;
    parts: Cell[];
  }[] = [];
  root.traverse((o) => {
    if (
      !(o instanceof Mesh) ||
      !(
        o.userData.obstacle ||
        o.userData.arm ||
        (o.userData.isPrimaryMesh &&
          o.parent?.userData.partKind === "COMPONENT")
      )
    )
      return;
    if (!o.visible && !o.userData.physical) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox;
    if (!box || box.isEmpty()) return;
    const owner = owners.get(o) ?? owners.get(o.parent!);
    bodies.push({
      mesh: o,
      label:
        o.userData.obstacle ??
        (o.userData.arm
          ? "بازوی بالابر"
          : (o.parent?.userData.contactLabel ?? o.parent?.userData.partKey)),
      owner,
      box: bounds(box),
      parts: cells(o.geometry),
    });
  });
  moves.forEach((r) => r.move(0));
  root.updateMatrixWorld(true);
  const refresh = (b: (typeof bodies)[number]) => {
    updateBounds(b.box, b.mesh);
    for (const c of b.parts) updateBounds(c, b.mesh);
  };
  bodies.forEach(refresh);
  let lastKey = "",
    active = new Set<number>(),
    moving: typeof bodies = [],
    first: Contact | undefined,
    checked = 0,
    steps = 100;
  function pose(at: number) {
    for (const index of active) moves[index]!.move(at);
    for (const b of moving) {
      b.mesh.updateWorldMatrix(true, false);
      refresh(b);
    }
  }
  function test(at: number): Contact | undefined {
    pose(at);
    for (const a of moving) {
      const driver = moves[a.owner!.index]!;
      const angular = [
        "LEFT",
        "RIGHT",
        "UP",
        "DOWN",
        "FOLD_LEFT",
        "FOLD_RIGHT",
        "PARALLEL",
      ].includes(driver.mode);
      const measure = (at * driver.amount).toFixed(2) + (angular ? "°" : " mm");
      if (a.box.world.min.y < -0.2 || a.box.world.max.y > ceiling + 0.2)
        return {
          at,
          measure,
          objects: [a.mesh],
          first: a.label,
          second: a.box.world.min.y < -0.2 ? "کف" : "سقف",
        };
      for (const b of bodies) {
        if (a.owner!.group === b.owner?.group || !overlaps(a.box, b.box))
          continue;
        if (
          a.owner!.index === b.owner?.index &&
          (a.mesh.userData.arm || b.mesh.userData.arm)
        )
          continue;
        const aa = a.parts.length ? a.parts : [a.box],
          bb = b.parts.length ? b.parts : [b.box];
        if (
          aa.some((x) => overlaps(x, b.box) && bb.some((y) => overlaps(x, y)))
        )
          return {
            at,
            measure,
            objects: [a.mesh, b.mesh],
            first: a.label,
            second: b.label,
          };
      }
    }
  }
  return (fraction: number, row: string, part: string) => {
    const key = JSON.stringify([row, part]);
    if (lastKey !== key) {
      pose(0);
      lastKey = key;
      first = undefined;
      checked = 0;
      active = new Set();
      steps = 100;
      moves.forEach((r, i) => {
        if (
          r.mode !== "FIXED" &&
          (!row || row === r.row) &&
          (!part || part === r.id || part === r.partner)
        ) {
          active.add(i);
          steps = Math.max(steps, Math.min(1800, Math.ceil(r.speed / 4)));
        }
      });
      moving = bodies.filter((b) => b.owner && active.has(b.owner.index));
    }
    while (!first && checked <= Math.floor(fraction * steps)) {
      const high = checked++ / steps;
      first = test(high);
      if (first && high > 0) {
        let lo = high - 1 / steps,
          hi = high;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2,
            hit = test(mid);
          if (hit) {
            hi = mid;
            first = hit;
          } else lo = mid;
        }
      }
    }
    const now = test(fraction);
    return {
      now,
      first: first && first.at <= fraction ? first : now,
      enabled: moving.length > 0,
    };
  };
}
