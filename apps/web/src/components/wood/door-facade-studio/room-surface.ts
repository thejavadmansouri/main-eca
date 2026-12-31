import { compoundMesh, type CompoundDoor } from "@warehouse-os/wood-engine";
import { Vector3 } from "three";
// ASCII STL in installed local millimetres. Facets are the same indexed surface as the viewer.
export function surfaceStl(model: CompoundDoor) {
  const { vertices, faces } = compoundMesh(model);
  const out = ["solid kardo_mm"];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    normal = new Vector3(),
    edge = new Vector3();
  const xyz = (p: Vector3) =>
    [p.x, p.y, p.z].map((n) => n.toFixed(7)).join(" ");
  for (let k = 0; k < faces.length; k += 3) {
    a.fromArray(vertices, faces[k]! * 3);
    b.fromArray(vertices, faces[k + 1]! * 3);
    c.fromArray(vertices, faces[k + 2]! * 3);
    normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
    out.push(
      "facet normal " + xyz(normal),
      "outer loop",
      "vertex " + xyz(a),
      "vertex " + xyz(b),
      "vertex " + xyz(c),
      "endloop",
      "endfacet",
    );
  }
  out.push("endsolid kardo_mm", "");
  return out.join("\n");
}
