import { roomProblem } from "./room-model";
import * as THREE from "three";
import {
  compoundDoor,
  compoundMesh,
  linkedDoors,
  folding,
  PRESS_REVIEW,
  bendSection,
  compileStudioDraftToOrderPlan,
  developDoor,
  mechanismSchema,
  type DoorBend,
  type DoorMechanism,
  type ParametricPart,
  type StudioDraft,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { assemblyOf } from "./board-furniture";
import { isPartOrLayerLocked } from "./studio-store";
export const motions = {
  LEFT: "لولای چپ",
  RIGHT: "لولای راست",
  UP: "بازشو به بالا",
  DOWN: "بازشو به پایین",
  SLIDE_LEFT: "ریلی به چپ",
  SLIDE_RIGHT: "ریلی به راست",
  LIFT: "بالابر عمودی",
  DRAWER: "کشویی",
  PARALLEL: "بالابر چهارمفصلی",
  FOLD_LEFT: "تاشو از چپ",
  FOLD_RIGHT: "تاشو از راست",
  FIXED: "ثابت",
};
export function angular(mode: DoorMechanism["mode"]) {
  return (
    folding(mode) ||
    mode === "PARALLEL" ||
    ["LEFT", "RIGHT", "UP", "DOWN"].includes(mode)
  );
}
export function bendGeometry(
  width: number,
  height: number,
  t: number,
  raw: unknown,
) {
  if ((raw as DoorBend)?.crossRise !== undefined) {
    const model = compoundDoor(width, height, t, raw);
    const { vertices, faces } = compoundMesh(model),
      geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    geo.userData.patchGrid = { w: model.x.segments, h: model.y.segments };
    return geo;
  }
  const b = developDoor(width, t, raw);
  const shape = new THREE.Shape(
    bendSection(b).map((p) => new THREE.Vector2(p.x, p.z - t / 2)),
  );
  const solid = new THREE.ExtrudeGeometry(shape, {
    bevelEnabled: false,
    depth: height,
    steps: 1,
  });
  const loop = bendSection(b),
    slices: THREE.Box3[] = [];
  for (let i = 0; i < loop.length / 2 - 1; i++) {
    const bounds = new THREE.Box3();
    for (const k of [i, i + 1, loop.length - 1 - i, loop.length - 2 - i]) {
      const v = loop[k]!;
      bounds.expandByPoint(new THREE.Vector3(v.x, -height / 2, v.z - t / 2));
      bounds.expandByPoint(new THREE.Vector3(v.x, height / 2, v.z - t / 2));
    }
    slices.push(bounds);
  }
  solid.userData.bendSlices = slices;
  return solid.translate(0, 0, -height / 2).rotateX(Math.PI / 2);
}
export function mechanismFor(part: ParametricPart): DoorMechanism {
  const saved = mechanismSchema.safeParse(part.metadata?.roomMotion);
  if (saved.success) return saved.data;
  if (part.semanticRole === "DRAWER_FRONT")
    return { mode: "DRAWER", amount: 300 };
  const hand = (part.metadata?.boardDrilling as { side?: string } | undefined)
    ?.side;
  const n = Number(part.partKey.split("-").at(-1));
  return {
    mode:
      hand === "top"
        ? "UP"
        : hand === "left"
          ? "LEFT"
          : hand === "right"
            ? "RIGHT"
            : n % 2
              ? "LEFT"
              : "RIGHT",
    amount: 90,
  };
}
export function updateMovingPart(
  draft: StudioDraft,
  row: StudioRow,
  id: string,
  changes: Record<string, unknown>,
) {
  const parts = assemblyOf(row).parts;
  const target = parts.find((p) => p.partId === id);
  if (
    !target ||
    !["DOOR", "DRAWER_FRONT"].includes(target.semanticRole) ||
    row.locked ||
    target.locked ||
    isPartOrLayerLocked(draft, row.studioRowId) ||
    isPartOrLayerLocked(draft, row.studioRowId, id)
  )
    throw Error("قطعه قفل است یا در دسترس نیست.");
  const metadata = { ...target.metadata, ...changes };
  for (const key of Object.keys(metadata))
    if (metadata[key] === undefined) delete metadata[key];
  const motion = mechanismSchema.parse(metadata.roomMotion);
  if (angular(motion.mode) && motion.amount > 180)
    throw Error("حداکثر زاویهٔ بازشو ۱۸۰ درجه است.");
  if (
    motion.mode !== "FIXED" &&
    (target.semanticRole === "DRAWER_FRONT") !== (motion.mode === "DRAWER")
  )
    throw Error("مکانیزم با نوع قطعه همخوان نیست.");
  if (motion.mode === "DRAWER") {
    const depth = parts.find(
      (p) => p.partKey === target.partKey.replace(/-front$/, "-side-left"),
    )?.dimsMm.heightMm;
    if (!depth || motion.amount > depth)
      throw Error("کورس از عمق کشو بیشتر است.");
  }
  if(metadata.autoDrilling && metadata.boardDrilling) {
    if (["UP","LEFT","RIGHT"].includes(motion.mode))
      metadata.boardDrilling={...(metadata.boardDrilling as object),side:motion.mode==="UP"?"top":motion.mode.toLowerCase()};
    else {delete metadata.boardDrilling;delete metadata.autoDrilling;}
  }
  const drilling = metadata.boardDrilling as { side?: string } | undefined;
  if (
    drilling &&
    motion.mode !== "FIXED" &&
    motion.mode !==
      (drilling.side === "top"
        ? "UP"
        : drilling.side === "left"
          ? "LEFT"
          : "RIGHT")
  )
    throw Error("جهت حرکت با سوراخ‌کاری لولا متفاوت است.");
  const product = metadata.roomProduct as { angle?: number } | undefined;
  if (product?.angle && motion.amount > product.angle)
    throw Error("زاویه از محدودهٔ لولای انتخابی بیشتر است.");
  const next = {
    ...row,
    spec: {
      ...row.spec,
      parts: parts.map((p) => (p === target ? { ...p, metadata } : p)),
    },
  };
  const paired = linkedDoors(assemblyOf(next).parts);
  for (const [leader, mate] of paired) {
    if (mate.partId === id && motion.mode !== "FIXED")
      throw Error("مکانیزم را از لنگهٔ اول ویرایش کن.");
    if (
      leader === id &&
      (mate.locked || isPartOrLayerLocked(draft, row.studioRowId, mate.partId))
    )
      throw Error("لنگهٔ دوم قفل است.");
  }
  const conflict =
    draft.roomPlan &&
    roomProblem(
      draft.roomPlan,
      draft.rows.map((r) => (r.studioRowId === row.studioRowId ? next : r)),
    );
  if (conflict) throw Error(conflict);
  const plan = compileStudioDraftToOrderPlan(
    { ...draft, rows: [next] },
    { orderId: draft.orderId ?? "room" },
  );
  const error = plan.dfm.issues.find(
    (i) => i.severity === "BLOCKED" && i.message !== PRESS_REVIEW,
  );
  if (error) throw Error(error.message);
  return next;
}
export function armOffset(length: number, degrees: number, fraction: number) {
  const a = ((fraction * degrees - 60) * Math.PI) / 180;
  return new THREE.Vector3(
    0,
    length * (Math.sin(a) + Math.sqrt(3) / 2),
    length * (Math.cos(a) - 0.5),
  );
}
export function motionRig(group: THREE.Group, row: StudioRow) {
  const nodes: THREE.Group[] = [];
  group.traverse((o) => {
    if (
      o instanceof THREE.Group &&
      o.userData.pieceInstanceId &&
      o.userData.partKey
    )
      nodes.push(o);
  });
  const parts = assemblyOf(row).parts;
  let pairs: Map<string, ParametricPart>;
  try {
    pairs = linkedDoors(parts);
  } catch {
    return [];
  }
  const followers = new Set([...pairs.values()].map((p) => p.partId));
  const rigs = parts
    .filter((p) => ["DOOR", "DRAWER_FRONT"].includes(p.semanticRole))
    .flatMap((p) => {
      if (followers.has(p.partId)) return [];
      const host = nodes.find((n) => n.userData.partKey === p.partKey);
      if (!host) return [];
      const drawer = p.semanticRole === "DRAWER_FRONT";
      const prefix = p.partKey.replace(/-front$/, "-");
      const members = nodes.filter(
        (n) =>
          n === host ||
          (drawer
            ? n.userData.partKey.startsWith(prefix) &&
              !n.userData.partKey.endsWith("-slides")
            : n.userData.partKey.startsWith("glass-" + p.partId + "-")),
      );
      const m = mechanismFor(p);
      const { mode, amount } = m;
      const second = pairs.get(p.partId);
      const mate =
        second && nodes.find((n) => n.userData.partKey === second.partKey);
      const mateParts =
        mate && second
          ? nodes.filter(
              (n) =>
                n === mate ||
                n.userData.partKey.startsWith("glass-" + second.partId + "-"),
            )
          : [];
      const mateRest = mateParts.map((n) => ({
        n,
        pos: n.position.clone(),
        rot: n.quaternion.clone(),
      }));
      const fold = folding(mode);
      const { widthMm: w, heightMm: h, thicknessMm: t } = p.dimsMm;
      const q = host.quaternion.clone();
      const offset =
        host.userData.originConvention === "BOTTOM_LEFT_BACK"
          ? new THREE.Vector3(w / 2, h / 2, t / 2)
          : new THREE.Vector3();
      const bend = p.metadata?.doorBend as DoorBend | undefined;
      const b = bend && bend.crossRise === undefined && developDoor(w, t, bend);
      const end = b
        ? ((b.direction === "CONVEX" ? -1 : 1) * b.rise * t) /
            (2 * b.outerRadiusMm) +
          (b.direction === "CONCAVE" ? b.rise * (1 - t / b.outerRadiusMm) : 0)
        : 0;
      const halfSpan = (w / 2) * (b ? 1 - t / (2 * b.outerRadiusMm) : 1);
      const pivot = new THREE.Vector3(
        mode === "LEFT" || mode === "FOLD_LEFT"
          ? -halfSpan
          : mode === "RIGHT" || mode === "FOLD_RIGHT"
            ? halfSpan
            : 0,
        mode === "UP" ? h / 2 : mode === "DOWN" ? -h / 2 : 0,
        fold ? t / 2 : end,
      )
        .add(offset)
        .applyQuaternion(q)
        .add(host.position);
      const axis = new THREE.Vector3(
        ...((mode === "UP" || mode === "DOWN" ? [1, 0, 0] : [0, 1, 0]) as [
          number,
          number,
          number,
        ]),
      ).applyQuaternion(q);
      const sign =
        mode === "LEFT" || mode === "UP" || mode === "FOLD_LEFT" ? -1 : 1;
      const joint = new THREE.Vector3(0, 0, -t / 2)
        .applyQuaternion(q)
        .add(host.position.clone().lerp(mate?.position ?? host.position, 0.5));
      const rods: {
        bar: THREE.Mesh;
        end: THREE.Vector3;
        start: THREE.Vector3;
      }[] = [];
      if (mode === "PARALLEL" && m.arm) {
        for (const side of [-1, 1])
          for (const height of [-1, 1]) {
            const end = new THREE.Vector3(
              side * (w / 2 - 18),
              height * h * 0.15 - (m.arm * Math.sqrt(3)) / 4,
              -t / 2,
            )
              .add(offset)
              .applyQuaternion(q)
              .add(host.position);
            const start = new THREE.Vector3(
              0,
              (m.arm * Math.sqrt(3)) / 2,
              -m.arm / 2,
            )
              .applyQuaternion(q)
              .add(end);
            const bar = new THREE.Mesh(
              new THREE.CylinderGeometry(4, 4, m.arm, 10),
              new THREE.MeshStandardMaterial({ color: 0x487597 }),
            );
            bar.userData.arm = true;
            group.add(bar);
            rods.push({ bar, start, end });
          }
      }
      const translation = new THREE.Vector3(
        mode === "SLIDE_LEFT" ? -1 : mode === "SLIDE_RIGHT" ? 1 : 0,
        mode === "LIFT" ? 1 : 0,
        mode === "DRAWER" ? 1 : 0,
      ).applyQuaternion(q);
      const rest = members.map((n) => ({
        n,
        pos: n.position.clone(),
        rot: n.quaternion.clone(),
      }));
      const speed =
        mode === "PARALLEL"
          ? (m.arm! * amount * Math.PI) / 180
          : angular(mode)
            ? (Math.hypot(w, h, t) * (fold ? 3 : 1) * amount * Math.PI) / 180
            : amount;
      return [
        {
          id: p.partId,
          partner: second?.partId,
          speed,
          groups: [members, mateParts, ...rods.map((r) => [r.bar])],
          key: p.partKey,
          mode,
          amount,
          move: (v: number) => {
            const delta = new THREE.Quaternion().setFromAxisAngle(
              axis,
              angular(mode) && mode !== "PARALLEL"
                ? (sign * amount * v * Math.PI) / 180
                : 0,
            );
            const displacement =
              mode === "PARALLEL"
                ? armOffset(m.arm!, amount, v).applyQuaternion(q)
                : translation.clone().multiplyScalar(amount * v);
            for (const { bar, start, end } of rods) {
              const tip = end.clone().add(displacement);
              bar.position.copy(start).lerp(tip, 0.5);
              bar.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                tip.sub(start).normalize(),
              );
            }
            if (mate) {
              const at = joint
                .clone()
                .sub(pivot)
                .applyQuaternion(delta)
                .add(pivot);
              const back = delta.clone().invert();
              for (const { n, pos, rot } of mateRest) {
                n.position.copy(pos).sub(joint).applyQuaternion(back).add(at);
                n.quaternion.copy(rot).premultiply(back);
              }
            }
            for (const { n, pos, rot } of rest) {
              n.position
                .copy(pos)
                .sub(pivot)
                .applyQuaternion(delta)
                .add(pivot)
                .add(displacement);
              n.quaternion.copy(rot).premultiply(delta);
            }
          },
        },
      ];
    });
  return rigs;
}
