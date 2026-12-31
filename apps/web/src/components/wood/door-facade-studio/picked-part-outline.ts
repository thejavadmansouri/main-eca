import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

export interface PickedPiece {
  rowId: string;
  partKey: string;
  instance: string;
}

// Several physical copies can share the same BOM key. Trim and accessories
// use their instance-specific scene names instead of placement IDs.
export function pieceInstance(object: THREE.Object3D): string {
  return object.userData.pieceInstanceId ?? object.name;
}

export function findPickedPiece(root: THREE.Object3D, pick: PickedPiece): THREE.Object3D | undefined {
  if (root.userData.studioRowId === pick.rowId && root.userData.partKey === pick.partKey &&
      pieceInstance(root) === pick.instance) return root;
  for (const child of root.children) {
    const match = findPickedPiece(child, pick);
    if (match) return match;
  }
}

/** Draw in screen pixels without tinting the wood or changing raycast targets. */
export function outlinePickedPiece(piece: THREE.Object3D, kind: 'selected' | 'hover' = 'selected') {
  const edges: THREE.LineSegments[] = [];
  const meshes: THREE.Mesh[] = [];
  piece.traverse(obj => {
    if (obj instanceof THREE.LineSegments && obj.userData.isEdgeOutline) edges.push(obj);
    if (obj instanceof THREE.Mesh && !obj.userData.engineeringOnly) meshes.push(obj);
  });

  const material = new LineMaterial({
    color: kind === 'hover' ? 0xffd45e : 0x2997ff,
    linewidth: kind === 'hover' ? 2 : 3,
    transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    toneMapped: false,
  });
  const lines = (edges.length ? edges : meshes).map(source => {
    const geometry = new LineSegmentsGeometry();
    if (source instanceof THREE.LineSegments) {
      geometry.fromLineSegments(source);
    } else {
      // Curved composite parts and accessories have no prebuilt edge lines.
      const boundary = new THREE.EdgesGeometry(source.geometry, 24);
      geometry.fromEdgesGeometry(boundary);
      boundary.dispose();
    }
    const line = new LineSegments2(geometry, material);
    line.userData.isSelectionOutline = true;
    line.raycast = () => {};
    line.renderOrder = 2;
    source.add(line);
    return line;
  });
  return () => {
    for (const line of lines) {
      line.removeFromParent();
      line.geometry.dispose();
    }
    material.dispose();
  };
}

/** Coalesce pointer events and only redraw when the physical piece changes. */
export function createPieceHover(
  hitTest: (event: PointerEvent) => THREE.Object3D | null,
  redraw: () => void,
) {
  let frame: number | null = null;
  let pending: PointerEvent | null = null;
  let current: THREE.Object3D | null = null;
  let remove: (() => void) | undefined;

  function show(next: THREE.Object3D | null) {
    if (next === current) return;
    remove?.();
    current = next;
    remove = next ? outlinePickedPiece(next, 'hover') : undefined;
    redraw();
  }

  function clear() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    pending = null;
    show(null);
  }

  function move(event: PointerEvent) {
    if (event.buttons || event.pointerType === 'touch') return clear();
    pending = event;
    if (frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      if (pending) show(hitTest(pending));
      pending = null;
    });
  }

  return { move, clear };
}
