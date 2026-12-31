import { it, expect } from "vitest";
import { Group, Mesh, BoxGeometry, Vector3 } from "three";
import {
  compoundDoor,
  compoundMesh,
  compoundPoint,
  compileStudioDraftToOrderPlan,
  studioDraftSchema,
  linkedDoors,
  PRESS_REVIEW,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { createEmptyFreeEntryDraft } from "../../../app/admin/wood-industry/studio-preview/preview-drafts";
import { roomUnit, defaults } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { faceFiles } from "./room-exchange";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { motionRig, updateMovingPart, armOffset } from "./room-motion";
import { collisionMonitor } from "./room-contact";
const draft = createEmptyFreeEntryDraft("STUDIO-PREVIEW-1");
const base = roomUnit(defaults("base"), draft);
const doors = assemblyOf(base).parts.filter((p) => p.semanticRole === "DOOR");
const door = doors[0]!,
  mate = doors[1]!;
const compile = (row: StudioRow) =>
  compileStudioDraftToOrderPlan(
    { ...draft, rows: [row] },
    { orderId: "STUDIO-PREVIEW-1" },
  );
const bend = { direction: "CONVEX", rise: 42, k: 0.5, trim: 0, crossRise: -60 };
const change = (roomMotion: unknown, doorBend?: unknown) =>
  updateMovingPart(draft, base, door.partId, { roomMotion, doorBend });
for (const direction of ["CONVEX", "CONCAVE"])
  for (const crossRise of [60, -60])
    it("watertight " + direction + " " + crossRise, () => {
      const m = compoundDoor(381, 740, 16, { ...bend, direction, crossRise });
      const { vertices, faces } = compoundMesh(m);
      const v = (i: number) => new Vector3().fromArray(vertices, i * 3);
      const edges = new Map<string, number>();
      let volume = 0;
      for (let i = 0; i < faces.length; i += 3) {
        const [a, b, c] = faces.slice(i, i + 3) as [number, number, number];
        volume += v(a).dot(v(b).cross(v(c))) / 6;
        for (const [j, k] of [
          [a, b],
          [b, c],
          [c, a],
        ] as const) {
          const key = Math.min(j, k) + "/" + Math.max(j, k);
          edges.set(key, (edges.get(key) ?? 0) + (j < k ? 1 : -1));
        }
      }
      expect([...edges.values()].every((n) => n === 0)).toBe(true);
      expect(volume).toBeGreaterThan(381 * 740 * 14);
      const n = vertices.length / 6;
      let peak = 0;
      for (let i = 0; i < n; i++)
        peak = Math.max(peak, Math.abs(v(i).distanceTo(v(i + n)) - 16));
      expect(peak).toBeLessThan(1e-8);
      expect(Math.max(...vertices.filter((_, k) => k % 3 === 0))).toBeCloseTo(
        381 / 2,
      );
      expect(Math.max(...vertices.filter((_, k) => k % 3 === 1))).toBeCloseTo(
        740 / 2,
      );
      expect(
        compoundPoint(m, 0, 0, 0).z - compoundPoint(m, 0, 1, 0).z,
      ).toBeCloseTo(crossRise);
    });
it("requires matching press stock and invalidates it on resize", () => {
  const motion = { mode: "LEFT", amount: 90 };
  const pending = change(motion, bend);
  const plan = compile(pending);
  expect(plan.dfm.issues.some((i) => i.message === PRESS_REVIEW)).toBe(true);
  const part = plan.rows[0]!.bomItems.find((p) => p.partKey === door.partKey)!;
  expect(part.sheetNestable).toBe(false);
  const { key } = compoundDoor(381, 740, 16, bend, part.materialId);
  const approved = change(motion, {
    ...bend,
    stock: { width: 430, height: 800, key },
  });
  const data = studioDraftSchema.parse(
    JSON.parse(JSON.stringify({ ...draft, rows: [approved] })),
  );
  const reopened = data.rows[0]!;
  const parts = studioPlanToWizardNestingParts(
    compile(reopened),
  ).nestableRawParts;
  expect(parts.find((p) => p.partKey === door.partKey)?.cutDims).toEqual({
    widthMm: 430,
    heightMm: 800,
  });
  const files = faceFiles(parts, data);
  expect(
    files.some(
      (f) => f.name.endsWith(".stl") && f.content.startsWith("solid kardo_mm"),
    ),
  ).toBe(true);
  expect(files.find((f) => f.name === "compound.csv")?.content).toContain(
    ",430,800",
  );
  const larger = roomUnit({ ...defaults("base"), width: 920 }, draft, reopened);
  expect(
    compile(larger).dfm.issues.some((i) => i.message === PRESS_REVIEW),
  ).toBe(true);
  expect(() => change(motion, { ...bend, crossRise: 500 })).toThrow();
});
function sceneFor(row: StudioRow) {
  const scene = new Group(),
    group = new Group();
  scene.add(group);
  group.rotation.y = 0.57;
  const nodes = doors.map((p) => {
    const node = new Group();
    node.userData = {
      partKey: p.partKey,
      pieceInstanceId: p.partId,
      partKind: "COMPONENT",
      contactLabel: p.label,
    };
    const t = p.localTransformMm;
    node.position.set(t.xMm, t.yMm, t.zMm);
    const mesh = new Mesh(new BoxGeometry(381, 740, 16));
    mesh.userData.isPrimaryMesh = true;
    node.add(mesh);
    group.add(node);
    return node;
  });
  const rigs = motionRig(group, row);
  return { scene, group, nodes, rigs };
}
it("keeps both leaves joined, detects missing partners and restores their poses", () => {
  const row = change({ mode: "FOLD_LEFT", partnerId: mate.partId, amount: 90 });
  const { nodes, rigs } = sceneFor(row);
  expect(rigs).toHaveLength(1);
  const [a, b] = nodes as [Group, Group];
  const left = a.position.clone(),
    right = b.position.clone(),
    half = (right.x - left.x) / 2;
  for (const v of [0, 0.25, 0.5, 0.75, 1, 0]) {
    rigs[0]!.move(v);
    const from = new Vector3(half, 0, -8)
      .applyQuaternion(a.quaternion)
      .add(a.position);
    const to = new Vector3(-half, 0, -8)
      .applyQuaternion(b.quaternion)
      .add(b.position);
    expect(from.distanceTo(to)).toBeLessThan(1e-6);
  }
  expect(left.distanceTo(a.position)).toBeLessThan(1e-6);
  expect(right.distanceTo(b.position)).toBeLessThan(1e-6);
  expect(() =>
    linkedDoors(assemblyOf(row).parts.filter((p) => p.partId !== mate.partId)),
  ).toThrow();
  expect(() =>
    change({ mode: "FOLD_RIGHT", amount: 90, partnerId: mate.partId }),
  ).toThrow();
});
it("keeps parallel arms rigid and the door vertical", () => {
  const { nodes, rigs, group } = sceneFor(
    change({ mode: "PARALLEL", arm: 220, amount: 105 }),
  );
  const origin = nodes[0]!.position.clone();
  for (const v of [0, 0.2, 0.7, 1, 0]) {
    rigs[0]!.move(v);
    expect(
      nodes[0]!.position.distanceTo(origin.clone().add(armOffset(220, 105, v))),
    ).toBeLessThan(1e-7);
    expect(nodes[0]!.quaternion.w).toBe(1);
    expect(group.children.filter((n) => n.userData.arm)).toHaveLength(4);
    expect(
      Math.hypot(
        armOffset(220, 105, v).z + 110,
        armOffset(220, 105, v).y - 110 * Math.sqrt(3),
      ),
    ).toBeCloseTo(220);
  }
});
it("finds a transient collision in a rotated room even on a single jump to 100%", () => {
  const { scene, group, rigs } = sceneFor(
    change({ mode: "SLIDE_RIGHT", amount: 900 }),
  );
  const check = collisionMonitor(scene, new Map([["unit", rigs]]), 3000);
  expect(check(0, "unit", door.partId).first).toBeUndefined();
  const atEnd = check(1, "unit", door.partId);
  expect(atEnd.first?.at).toBeCloseTo(
    (mate.localTransformMm.xMm - door.localTransformMm.xMm - 381 + 0.2) / 900,
    4,
  );
  expect(atEnd.now).toBeUndefined();
  expect(check(0.4, "unit", door.partId).now).toBeDefined();
  expect(check(0, "unit", door.partId).first).toBeUndefined();
  group.clear();
});
