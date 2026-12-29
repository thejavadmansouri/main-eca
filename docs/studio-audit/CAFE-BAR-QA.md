# Cafe Bar design audit

Baseline c35e012 with existing local workspace edits. This is an interaction and geometry check for Studio. It does not certify machining.

## Observed workflow

The admin preview redirected a fresh browser to login. The component check used local Chrome at 1440 × 900, the real DoorFacadeStudio, StudioStage2D, StudioInspector and StudioViewer3D slots, and createEmptyFreeEntryDraft with the preview ID. No order conversion or production data was involved.

1. Start empty and use quick entry with `1800*900*1`. Confirm one 16 mm flat panel. Open a new shape tab, load the three-centre arch from the library onto the canvas, copy it, return to the assembly and paste at centre.
2. The original paste stored a 1320 × 820 RECT_CUTOUT with a 12 mm corner radius. The label still described an arch. The panel branch in StudioDocumentTabBar discarded the profile. The engine already converted profile layers to face features.
3. After connecting that converter, Chrome recorded a 147-vertex CUSTOM_POLYGON on the same panel for both a 6 mm pocket and a through cut. An 18 mm pocket could not be submitted. Ctrl+Z removed the pocket and Ctrl+Shift+Z restored it. F8 exposed the full drawing after the viewport fix.
4. The shape-studio Vitest cases check the bounds against x = 240…1560 and y = 40…860 mm within 0.1 mm for this example, rejection at panel thickness, history and local storage reload. This tolerance checks the bounding box only. Chord error along the profile and toolpath accuracy remain unverified.

## Architecture and next decisions

| Area | Evidence and decision |
| --- | --- |
| Workspace | The project, five starter shape tabs and workspace panel tabs share limited space. Keep document switching separate from panel arrangement. Move examples behind explicit open actions once their current callers and saved work are covered. See [Photoshop workspace](https://helpx.adobe.com/photoshop/desktop/get-started/learn-the-basics/workspace-overview.html). |
| Geometry | The shape store owns editable layers. The main draft owns panel surface operations. A sampled cut does not retain a parametric link to the source. Keep a source profile and explicit host relation before implementing linked edits. Distinguish applied material, a separate curved part and a true solid union. See [Revit cut geometry](https://help.autodesk.com/cloudhelp/2026/ENU/RevitLT-Customize/files/GUID-7C940A08-1F62-465F-89BF-3800E3446FC3.htm). |
| Depth | Give the designer a direction, extent and target preview. Verify section and remaining material against the draft. Compare [Fusion extrude extents](https://help.autodesk.com/cloudhelp/ENU/Fusion-Model/files/SLD-REF-EXTRUDE.htm) and [SketchUp Push/Pull](https://help.sketchup.com/en/sketchup/pushing-and-pulling-shapes-3d). |
| Placement | Current panel paste uses centre, lower edge or inscribed fit. Reuse existing composite snap and parametric coordinate utilities when adding face selection, local anchors and persistent offsets. Expose transient overrides separately from saved constraints, as illustrated by [AutoCAD snap suppression](https://help.autodesk.com/view/ACD/2025/ENU/?guid=GUID-CF6E6F93-7D33-4D54-9167-2CC7473DA660). |

## Open acceptance checks

Follow the [CAD acceptance scenario](../../.agents/skills/cad-quality-assurance/SKILL.md). The panel and library arch isolate the first defect. A complete counter from blank sketches, true positive relief, persistent face attachment, resizing the parent, 3D section verification, server reload, BOM and DXF comparison remain open. Keep the current design in trial status.
