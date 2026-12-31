# Cafe Bar design audit

## Offset

Tested on the dirty working tree at c35e012 in an isolated RTL Chromium fixture at 1440 × 900 and 900 × 740, in millimetres. The selected panel initially had no parallel contour command. Tested F, right-click, pointer drag, numeric input, Escape, Enter, editing and removal. The inside offset at 201 mm on a 400 mm panel was rejected. Expanding the same 400 × 900 panel by 30 mm on each side produced 460 × 960 in the BOM and retained the original boundary as a guide. A 23.5 mm inset on a separate panel produced a 4 mm pocket. Deleting the offset removed the CNC operation.

The second door of a two-door unit received a through cut 42 mm from the edges, with a CNC depth of 16 mm. The first pass left the 2D door solid. After the fix the front view and 3D model both showed the same opening. Undo, Redo and local reload reproduced the draft, BOM and placements for the door and panel expansion.

The blank Café Bar runs before and after the change reached the previous front assembly limitation. The four rows had no row DFM issues. Through cutting, the 6 mm pocket, rejection of 18 mm depth, separate arch addition, history and local reload matched the prior run. The fixture logged an unidentified 404 on startup. Authenticated project sync, DXF and workshop output remain unverified.

## Keyboard deletion in the board

Before the change, Delete left the highlighted shelf in both views. In the RTL Playwright fixture at 1440 × 900, selecting the shelf from the parts list in split view and directly on the 3D model now removed it while retaining the six body parts. Undo changed the result, then Redo and local reload reproduced the draft, BOM and placements exactly. Selecting two standalone panels deleted both in one operation. Deleting the second door left the first in the unit.

The blank Café Bar runs before and after the change reached the same first limitation. The front stayed separate from the three-piece mount. Through cutting, a 6 mm pocket, rejection of 18 mm, separate arch addition and history worked in the fixture. The four saved rows reopened without row DFM issues. The admin route required login. Authenticated persistence, exported machine files and workshop verification remain untested.

## Finding the drawer command

In the local RTL Chrome fixture, the inside view of a three-drawer unit had zero space buttons. The new command remained visible in the drawing board header at 1440 × 900 and in the advanced document bar at 1024 × 740. Enter opened the command. Created a three-drawer unit from an empty board, then changed it to four drawers without adding another body. In 3D, switched the installation from above the shelf to below it and confirmed that the requested count of two persisted. Undo, Redo and local reload matched the draft, BOM and placements. Also created two drawers on a flat shelf and a separate unit from the advanced toolbar.

Repeated the blank Café Bar sequence before and after these edits. The front remained separate from the mount. All four rows survived reload without DFM issues. The arch, through cut, 6 mm pocket, 18 mm rejection, separate arch addition and history followed the previous run. Authenticated sync and workshop verification remain open.

## Live board preview and solid depth

Used the blank RTL Studio fixture in headless Chrome at 1440 × 900 and 1024 × 740 with millimetres. The first Café Bar limitation remained the separate front. The four-panel mount, arch, 6 mm pocket, rejected 18 mm depth, Undo, Redo and local reload were repeated. A standalone relief still adds a separate row. Server-backed projects, DXF and workshop output remain open.

Compared the shelf dialog and board before and after the changes. The split view kept a 540 mm shelf flush with the right wall at X 384 mm and selected the same shelf in both views. An attempted width of 980 mm showed an error. Escape preserved the draft, BOM and placements. Keyboard isolation, Undo, Redo and local reload were checked. Also opened the live previews for profile creation, unit creation, layout, mounting between walls, a surface unit, hinge drilling and a two-panel connection. The 6 mm insertion warning was visible. The drawer case preview and applied assembly showed the same upper compartment.

Ray tests measured the floors of 12 mm hinge bores and 8 mm drawer side bores from the outside of each part, plus opposing blind pockets and a through cut. Camera projection checks covered aspect ratios 0.41, 1 and 2.3. Round hardware holes use at least 64 segments with a target chord error of 0.02 mm. The render mesh is for inspection. Manufacturing uses the original CNC coordinates.

## Edge placement and editable openings

In the 3D fixture a two-leaf door between shelves at 300 and 600 mm had a height of 280 mm and centre Y 458 mm. Raising the lower shelf to 350 mm shortened both leaves to 230 mm and moved their centres to Y 483 mm. The two leaf IDs persisted through Undo, Redo and local reload. The opening option controls one set of doors per bay.

Ran the blank Café Bar workflow before and after the Studio changes using the local Chrome component fixture. Entered the front, two sides and top individually. The first remaining gap was attaching the front to the three-piece mount. The mount ran through the store and the front stayed separate. Four BOM entries remained, each with zero DFM issues. Through and 6 mm arch cuts covered X 240–1560 and Y 40–860.03 mm. The 18 mm attempt was rejected. Undo, Redo and local reload preserved the edited model. Adding the arch as a separate row still does not apply relief to the front. Authenticated save, DXF, operator handoff and physical machining remain unverified.

In separate RTL board checks at 1440 × 900 and 1024 × 740, a 600 mm panel shortened to 450 mm with its right edge at X 1300 mm. Tested the six face buttons, then picked a point on the right face with a 230.566 mm vertical offset. A 768 mm shelf shortened to 600 mm in the context menu and to 580 mm in a separate 3D edit. Both edits held the right edge at X 384 mm. The second door stayed selected when adding a third leaf. Pressing Enter in the upper opening created a 766 × 334 × 548 mm two-drawer unit on the shelf. Undo, Redo and local JSON reload compared the draft, BOM and placements. Screenshots stay in the ignored local fixture directory.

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

## 3D click selection check

Local baseline c35e012 with workspace edits, Chrome via Playwright, RTL at 1440 × 900 and 1024 × 740, millimetres. A fresh session redirected to login. The isolated preview used the actual Studio slots and an empty STUDIO-PREVIEW-1 draft.

- Entered four panels in order, 1800 × 900, 600 × 900 twice and 1800 × 600, each 16 thick and quantity one. Quick entry lacked board origins, so mount preparation initially rejected the parts. Supplying origins in the fixture allowed the top and two sides to mount. The front remained separate.
- In whole-order front view, clicking the fourth panel from the first changed the row and immediately cleared the pick. After the fix, only the clicked piece had blue edges. Checked two copies of one row, switching pieces, orbit drag, Ctrl-click pairing, Escape and empty space. The still image was identical with and without selection.
- Built a closed arch via shape store actions in a new tab, then copied and pasted it using the UI. The centred 6 mm pocket retained the polygon after undo and redo. A blank depth produced a through cut, 18 mm was rejected and Add produced an independent row. The four-panel pocket draft and BOM matched after a local save and page reload. No DFM issues were reported on these rows.
- This check did not cover pointer-only sketching, attached relief, server persistence, a DXF comparison or workshop output.

## 3D hover check

Repeated the empty four-panel setup and arch checks in the same isolated Chrome fixture. Before the change, moving the pointer over the arch produced no outline. After the change, the arch and panel edges turned yellow without opening the action bar or changing the active row, face, history, draft or BOM. At 1440 × 900 and 1024 × 740, hovering a second copy left the first copy blue. Moving into empty space, leaving the canvas and orbiting cleared yellow. Ctrl-click paired two parts and Escape cleared a single pick. Saving locally while hovering and reopening after reload preserved the draft and BOM with neither outline restored. The assembly and workshop limitations above still apply.

## Pair selection, contact and assembly

Repeated the empty four-panel and arch scenario in the local RTL Chrome fixture. The first failure was the missing drawing origin on quick-entry rows. The final run used the same four quick entries and the mount command directly through the store. The top and two sides mounted without injecting positions. The front stayed separate. Top centre Y was 892 mm and the walls were at X ±908 mm. All four BOM entries survived local save and reload without DFM issues. The front arch reached Y 860.03 mm on the quick-entry path, within the existing 0.1 mm test tolerance. Through and 6 mm pocket, rejection of 18 mm, Undo and Redo were checked. Add still inserts a separate arch.

Before the change the 3D side menu offered sink and drawer actions. The selected pair showed an internal row identifier and lacked a depth reading. After the change both Ctrl-click and choosing a second part from the context menu showed the shelf touching the right side at 0 mm. Escape closed the menu first and then cleared the pair. Checked the same contact on a generated parametric coffee bar separately.

On the drawing board a 600 × 400 shelf entered a 400 × 900 side by 6 mm. A depth of 16 mm on 16 mm stock was rejected. Both BOM items remained and the manufacturing check blocked the unmachined intersection. Reversing a fresh pair placed the wall 4 mm into the shelf. Detaching preserved both rows. At 1024 × 740 two separated panels initially could not merge. Aligning the edges produced a 900 × 400 preview and one row. Keyboard Undo, Redo and a local JSON round trip preserved rows, BOM and placements for both operations. These checks used the real components with local test data. Authenticated project sync, CNC output and workshop machining were not verified.
