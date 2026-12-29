---
name: cad-quality-assurance
description: Run Kardo Studio CAD regression checks and the from-scratch Cafe Bar acceptance scenario, including cross-tab geometry, history and persistence.
---

Use a disposable local project in /admin/wood-industry/studio-preview with Playwright. Record viewport, revision, units, browser errors and screenshots. If login is unavailable, mount the real DoorFacadeStudio slots with createEmptyFreeEntryDraft and STUDIO-PREVIEW-1 in an isolated fixture. Report which checks require the integrated app. Never use a production order.

1. Start empty without a sample. Build a counter body with front, sides and top. A repeatable front example is 1800 by 900 by 16 mm. Verify quantity and active face.
2. Draw a closed arch in another tab, set dimensions and depth, copy and return. A library profile can isolate paste defects. Record freehand creation separately.
3. Centre a 1320 by 820 mm arch on the front. Expect bounds 240 to 1560 and 40 to 860 mm. Inspect the stored contour, area and section. Check through and 6 mm blind cuts on separate copies. A blind cut leaves 10 mm. Test an added relief separately. Detect a substituted rectangle, extra row or unchanged model.
4. Test cancellation, undo and redo in each editor, then resize the host and inspect the attachment. Check a second project for leaked state. Save and reopen in a fresh session, comparing dimensions, IDs, operations, mates and BOM.
5. Compare 2D, 3D, DFM and DXF. Record pass, failure or blocked with the first divergence, reproduction and evidence for each step. Rerun after changes. Keep release open for missing checks.
