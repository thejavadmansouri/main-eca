---
name: woodworking-engineering
description: Review Kardo MDF, wood and cabinet construction, joinery, rails, drawers, doors and fabrication constraints.
---

Resolve inherited project, row and workshop values in packages/wood-engine/src/workshop-standards/cabinet-calc.ts, geometry/parametric/material-standards.ts and validation/dfm.ts. Record the standard version and units. Separate finished size, blank size, trim, edge banding, grain and actual sheet thickness.

For a door or drawer verify swing or travel clearance, adjacent hardware, rails and back panel. For routed parts check tool access, inside radius and remaining material between front and back operations. For curved skins account for development, substrate and joints. Treat missing workshop limits as unknown.

Compare solved quantities with BOM, cut list and DXF on the same revision. Check that machining removes material while applied pads consume material. Report unverified workshop assumptions before release.
