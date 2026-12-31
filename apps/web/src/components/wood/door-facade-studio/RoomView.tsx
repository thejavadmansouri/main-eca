"use client";
import { collisionMonitor, type Contact } from "./room-contact";
import { motionRig } from "./room-motion";
import * as React from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildRowGroup3D, disposeThreeHierarchy } from "./three-scene-builder";
import { useStudioStore } from "./studio-store";
import { walls, fixtures, type Room } from "./room-model";

export function RoomView({
  room,
  select,
  selectWall,
  inside,
  selected,
  part,
  progress,
  seek,
}: {
  seek: (percent: number) => void;
  selected: string;
  part: string;
  progress: number;
  room: Room;
  select: (id: string) => void;
  selectWall: (i: number, transfer: boolean) => void;
  inside: boolean;
}) {
  const frameUnit = React.useRef<(id: string) => void>(() => {});
  const animate = React.useRef<(n: number, id: string, part: string) => void>(
    () => {},
  );
  const [contact, report] = React.useState<{
    first?: Contact;
    now?: Contact;
    enabled: boolean;
  }>({ enabled: false });
  const ref = React.useRef<HTMLDivElement>(null);
  const draft = useStudioStore((s) => s.draft),
    compiled = useStudioStore((s) => s.compiledPlan);
  const pick = React.useRef(select);
  pick.current = select;
  const pickWall = React.useRef(selectWall);
  pickWall.current = selectWall;
  const cameraPose = React.useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    zoom: number;
  } | null>(null);
  const [error, setError] = React.useState(false);
  React.useEffect(() => {
    const host = ref.current!;
    let gl: THREE.WebGLRenderer;
    try {
      gl = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError(true);
      return;
    }
    gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.append(gl.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe8ecef);
    const bounds = new THREE.Box3().setFromPoints(
      room.points.map((p) => new THREE.Vector3(p.x, 0, p.y)),
    );
    const target = bounds.getCenter(new THREE.Vector3());
    target.y = room.height * 0.34;
    const span = Math.max(
      bounds.getSize(new THREE.Vector3()).length(),
      room.height,
    );
    const camera = new THREE.OrthographicCamera(
      -span,
      span,
      span,
      -span,
      1,
      span * 12,
    );
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.copy(cameraPose.current?.target ?? target);
    camera.position.copy(
      cameraPose.current?.pos ??
        target
          .clone()
          .add(new THREE.Vector3(0.7, 1.1, 1.5).multiplyScalar(span)),
    );
    camera.zoom = cameraPose.current?.zoom ?? 1;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minZoom = 0.18;
    controls.maxZoom = 24;
    controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd3dfed, 1.8));
    const sun = new THREE.DirectionalLight(0xfff8e8, 2);
    sun.position.set(2, 6, 4);
    scene.add(sun);
    const floor = new THREE.Shape(
      room.points.map((p) => new THREE.Vector2(p.x, -p.y)),
    );
    const floorMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(floor),
      new THREE.MeshStandardMaterial({
        color: 0xcfd6d9,
        side: THREE.DoubleSide,
      }),
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -2;
    scene.add(floorMesh);
    const items = fixtures(room, draft.rows),
      targets: THREE.Object3D[] = [];
    const rigs = new Map<string, ReturnType<typeof motionRig>>();
    const sides = walls(room).map((edge, i) => {
      const frame = new THREE.Group();
      frame.position.set(edge.p.x, 0, edge.p.y);
      frame.rotation.y = -edge.angle;
      scene.add(frame);
      const surface = new THREE.Group();
      frame.add(surface);
      function block(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        color: number,
        parent = surface,
      ) {
        if (w <= 0 || h <= 0) return;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ color }),
        );
        mesh.userData.wall = i;
        mesh.userData.obstacle =
          parent === frame
            ? "ستون"
            : color === 0x91c5dd
              ? "پنجره"
              : edge.name || "دیوار " + (i + 1);
        mesh.position.set(x + w / 2, y + h / 2, z + d / 2);
        parent.add(mesh);
        mesh.add(
          new THREE.LineSegments(
            new THREE.EdgesGeometry(mesh.geometry),
            new THREE.LineBasicMaterial({ color: 0x87939e }),
          ),
        );
        return mesh;
      }
      let start = 0;
      for (const f of items
        .filter((x) => x.wall === i && x.kind !== "unit")
        .sort((a, b) => a.start - b.start)) {
        if (f.kind === "column") {
          block(f.start, 0, 0, f.width, f.height, f.depth, 0xc1bdaf, frame);
          continue;
        }
        block(
          start,
          0,
          -edge.thickness,
          f.start - start,
          edge.height,
          edge.thickness,
          0xf6f5ef,
        );
        block(
          f.start,
          0,
          -edge.thickness,
          f.width,
          f.bottom,
          edge.thickness,
          0xf6f5ef,
        );
        block(
          f.start,
          f.bottom + f.height,
          -edge.thickness,
          f.width,
          edge.height - f.bottom - f.height,
          edge.thickness,
          0xf6f5ef,
        );
        if (f.kind === "window")
          block(f.start, f.bottom, -20, f.width, f.height, 8, 0x91c5dd);
        start = f.start + f.width;
      }
      block(
        start,
        0,
        -edge.thickness,
        edge.len - start,
        edge.height,
        edge.thickness,
        0xf6f5ef,
      );
      for (const u of room.utilities ?? []) {
        if (u.wall !== i) continue;
        if (u.end) {
          const a = new THREE.Vector3(u.x, u.y, u.z),
            b = new THREE.Vector3(u.end.x, u.end.y, u.end.z);
          const dir = b.clone().sub(a);
          const mesh = new THREE.Mesh(
            new THREE.CapsuleGeometry(u.w / 2, dir.length(), 10, 32),
            new THREE.MeshStandardMaterial({
              color: u.kind === "gas" ? 0xdc832e : 0x207aa7,
            }),
          );
          mesh.position.copy(a).lerp(b, 0.5);
          mesh.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            dir.normalize(),
          );
          mesh.userData.obstacle = "تأسیسات";
          frame.add(mesh);
          continue;
        }
        const geo = u.round
          ? new THREE.CylinderGeometry(u.w / 2, u.w / 2, u.d, 48).rotateX(
              Math.PI / 2,
            )
          : new THREE.BoxGeometry(u.w, u.h, u.d);
        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({
            color: u.kind === "gas" ? 0xdc832e : 0x207aa7,
          }),
        );
        mesh.position.set(u.x + u.w / 2, u.y + u.h / 2, u.z + u.d / 2);
        mesh.userData.obstacle = "تأسیسات";
        frame.add(mesh);
      }
      for (const f of items.filter((x) => x.wall === i && x.row)) {
        if (f.kind === "unit" && f.fit)
          for (const ring of f.fit.loops) {
            const outline = new THREE.BufferGeometry().setFromPoints(
              ring.map(
                ([x, y]) =>
                  new THREE.Vector3(x, y, (f.setback ?? 0) + f.depth + 1),
              ),
            );
            frame.add(
              new THREE.LineLoop(
                outline,
                new THREE.LineBasicMaterial({ color: 0x167593 }),
              ),
            );
          }
        const row = compiled.rows.find((r) => r.studioRowId === f.id);
        if (!row || f.row?.hiddenInScene) continue;
        const group = buildRowGroup3D(row, draft);
        const b = new THREE.Box3().setFromObject(group);
        if (b.isEmpty()) continue;
        group.position.set(
          f.start - b.min.x,
          f.bottom - b.min.y,
          (f.kind === "unit" ? (f.setback ?? 0) : 0) - b.min.z,
        );
        const labels = new Map(
          row.bomItems.map((p) => [p.partKey, p.partName]),
        );
        group.traverse((obj) => {
          obj.userData.roomId = f.id;
          if (obj.userData.partKey)
            obj.userData.contactLabel =
              f.label +
              " " +
              (items.indexOf(f) + 1) +
              " · " +
              (labels.get(obj.userData.partKey) ?? obj.userData.partKey);
          if (obj.userData.subAssemblyBounds) obj.visible = false;
          if (obj instanceof THREE.Mesh) {
            if (obj.visible && obj.userData.isPrimaryMesh)
              obj.userData.physical = true;
            const name = String(
              obj.userData.partKey ?? obj.userData.partId ?? obj.name,
            );
            if (inside && /door|front|countertop/i.test(name))
              obj.visible = false;
          }
        });
        if (f.row?.kind === "PARAMETRIC_ASSEMBLY")
          rigs.set(f.id, motionRig(group, f.row));
        frame.add(group);
        targets.push(group);
      }
      return { surface, edge };
    });
    function render() {
      for (const { edge, surface } of sides)
        surface.visible =
          (camera.position.z - controls.target.z) * Math.cos(edge.angle) -
            (camera.position.x - controls.target.x) * Math.sin(edge.angle) >
          0;
      gl.render(scene, camera);
    }
    function resize() {
      const w = Math.max(1, host.clientWidth),
        h = Math.max(1, host.clientHeight),
        half = span * 0.56;
      camera.right = half * Math.max(1, w / h);
      camera.left = -camera.right;
      camera.top = half * Math.max(1, h / w);
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      gl.setSize(w, h);
      render();
    }
    let startX = 0,
      startY = 0;
    gl.domElement.onpointerdown = (e) => {
      startX = e.clientX;
      startY = e.clientY;
    };
    gl.domElement.onclick = (e) => {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 4) return;
      const rc = new THREE.Raycaster(),
        r = gl.domElement.getBoundingClientRect();
      rc.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - r.left) * 2) / r.width - 1,
          1 - ((e.clientY - r.top) * 2) / r.height,
        ),
        camera,
      );
      const hit = rc
        .intersectObjects(targets, true)
        .find((h) => h.object.visible);
      if (hit) pick.current(hit.object.userData.roomId);
      else {
        const wallHit = rc
          .intersectObjects(
            sides.filter((s) => s.surface.visible).map((s) => s.surface),
            true,
          )
          .find((h) => h.object.userData.wall !== undefined);
        if (wallHit) pickWall.current(wallHit.object.userData.wall, e.shiftKey);
      }
    };
    const monitor = collisionMonitor(scene, rigs, room.height);
    frameUnit.current = (id) => {
      const model = targets.find((t) => t.userData.roomId === id);
      const box = model && new THREE.Box3().setFromObject(model);
      const center = box ? box.getCenter(new THREE.Vector3()) : target;
      const direction = camera.position.clone().sub(controls.target);
      camera.position.copy(center).add(direction);
      controls.target.copy(center);
      camera.zoom = box
        ? Math.min(
            16,
            (span * 0.85) /
              Math.max(1, box.getSize(new THREE.Vector3()).length()),
          )
        : 1;
      camera.updateProjectionMatrix();
      controls.update();
      render();
    };
    const highlights = [0xe44231, 0xe18110].map((color) => {
      const overlay = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide,
        }),
      );
      overlay.visible = false;
      overlay.matrixAutoUpdate = false;
      overlay.renderOrder = 100;
      scene.add(overlay);
      return overlay;
    });
    animate.current = (n, id, part) => {
      const result = monitor(n / 100, id, part);
      highlights.forEach((overlay, i) => {
        const obj = result.now?.objects[i];
        overlay.visible = !!obj;
        if (obj) {
          overlay.geometry = obj.geometry;
          overlay.matrix.copy(obj.matrixWorld);
          overlay.matrixWorldNeedsUpdate = true;
        }
      });
      report(result);
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    controls.addEventListener("change", render);
    resize();
    return () => {
      cameraPose.current = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        zoom: camera.zoom,
      };
      frameUnit.current = () => {};
      animate.current = () => {};
      observer.disconnect();
      controls.dispose();
      disposeThreeHierarchy(scene);
      gl.dispose();
      gl.domElement.remove();
    };
  }, [room, compiled, draft, inside]);
  React.useEffect(
    () => animate.current(progress, selected, part),
    [room, compiled, draft, inside, progress, selected, part],
  );
  const hit = contact.first;
  return (
    <>
      <div className="room-3d" ref={ref}>
        {error &&
          "نمای سه‌بعدی در این مرورگر در دسترس نیست. از پلان یا نما استفاده کن."}
      </div>
      {!error && selected && (
        <div className="room-framing">
          <button type="button" onClick={() => frameUnit.current(selected)}>
            تمرکز روی یونیت
          </button>
          <button type="button" onClick={() => frameUnit.current("")}>
            کل اتاق
          </button>
        </div>
      )}
      {!error && contact.enabled && (
        <div
          className="room-contact"
          data-testid="room-contact"
          data-hit={!!hit}
        >
          <span>{progress.toFixed(1)}٪</span>
          {hit ? (
            <>
              <strong>{contact.now ? "تداخل" : "تداخل در مسیر"}</strong>
              <span>
                {hit.first} با {hit.second}
              </span>
              <button type="button" onClick={() => seek(hit.at * 100)}>
                اولین تماس · {(hit.at * 100).toFixed(2)}٪ ·{" "}
                <bdi>{hit.measure}</bdi>
              </button>
            </>
          ) : (
            <span>{progress ? "تا اینجا تداخلی پیدا نشد" : "کنترل بازشو"}</span>
          )}
          <button type="button" onClick={() => seek(100)}>
            بررسی کل مسیر
          </button>
          <small>تقریبی · کنترل حجمی نمونه‌ای</small>
        </div>
      )}
    </>
  );
}
