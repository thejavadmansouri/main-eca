---
name: cad-performance
description: Measure and improve Kardo Studio drawing responsiveness, geometry recomputation, WebGL frame time and memory.
---

Use the same scene, camera, browser, viewport, pixel ratio and GPU mode before and after. Start with the E09 case in m4-e2e-and-benchmark and docs/studio-audit/09-PERFORMANCE-BENCHMARK.md. Separate compile, scene creation, selection edit and actual frame times.

Capture cold and repeated warm runs. Record sample count, median and slow frames during orbit, drag and panel resize. Check canvas identity and WebGL context after focus and tab switches. Repeat open/close cycles to distinguish caching from retained resources. Check texture, geometry and listener ownership before disposal.

Inspect StudioViewer3D.tsx, workspace/Deck.tsx and store selectors. Verify unchanged part reuse and invalidation after geometry and material edits. Compare geometry, selection and undo results against the baseline. Label software rendering and component timings explicitly.
