---
name: parametric-modeling
description: Edit Kardo parametric assemblies, dimensional constraints, expressions and dependency rebuilds.
---

Read packages/wood-engine/src/geometry/parametric/{schema,solver,coordinates}.ts and the web InspectorParametricAssemblyTab.tsx. Follow solveParametricAssembly to the draft and compiled parts. Identify stable IDs, datums, driven measurements and manual overrides before changing defaults.

Exercise a host width change with both fixed offsets and centred dependents. Evaluate parents before dependents. Report cycles, missing references or inconsistent dimensions with affected IDs. Preserve the last valid draft on rejected edits. Compare two identical rebuilds for drift, duplicate parts and lost joints. Verify undo, redo and reload preserve nested quantities, overrides and orphan diagnostics. Keep unresolved dependencies out of manufacturing.
