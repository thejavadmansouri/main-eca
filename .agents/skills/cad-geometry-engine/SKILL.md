---
name: cad-geometry-engine
description: Implement or verify Kardo Studio profile operations, positive and negative volumes, Boolean, Extrude, Sweep or Loft in wood-engine.
---

Trace ShapeLayerSpec through packages/wood-engine/src/geometry/shape-composer/shape-boolean-solver.ts, geometry/surface/face-features.ts and positive-volumes.ts. Compare the path in StudioDocumentTabBar.tsx with shape-studio/shape-studio-store.ts. Check the persisted operation, renderer, machining output and DXF separately.

Use millimetres and explicit local origins. Check closure, winding, holes, self-intersection and finite dimensions before extrusion. For Sweep inspect path frames and tight turns. For Loft check section correspondence and twist. For solids verify topology, bounds and signed volume. A sampled polygon requires a recorded chord error for manufacturing. Preserve the original curve where possible. Never infer a rectangular cut or raised pad from curved bounds.

For a through cut compare removed volume to intersection area times stock thickness. Test blind depth, tangent contact, disjoint bodies and mirrored placement. Reject unsupported operations visibly before committing a misleading result.
