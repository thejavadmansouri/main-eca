# Studio workspace • baseline and delivery log

Branch studio-integration at c35e012b68e6ea249371fbbd3e306117810ea79c. Root AGENTS.md applies. Existing uncommitted work includes the toolbar, panel palette, inspector, search, blank assembly helper, tests and changelog. Retain these edits. See M0-M1-VALIDATION.md, M2-VALIDATION.md and 11-IMPLEMENTATION-ROADMAP.md.

- [x] A. Inventory and baseline
- [x] B. Registry, layout and recovery
- [x] C. Real panel integration
- [x] D. Workspace navigation
- [x] E. Floating, presets, keyboard
- [x] F. Layout stress and lifecycle
- [x] G. Verification and evidence recorded, outstanding release gates below

Before editing, the five Studio suites on this working tree passed 62/62 (cad-redesign-workbench, studio-grid-and-shell, shape-studio, m4-e2e-and-benchmark, cad-presets-and-bugs). E09 100 parts ran at 227.4 ms initial, 46.1 ms scene, 109.5 ms edit. Studio shell and preview page ESLint reported 19 errors and one warning. Web tsc and Next webpack production compilation both exhausted the 1024 MiB Node heap (134) with live preview on the 8 GB Windows development machine. No baseline build success claimed.

Next 16, React 19, Zustand 5, Zod 4. DoorFacadeStudio owns pointer sizing and legacy pixel keys. Studio store contains display flags alongside selection, compiled plan, draft and undo. Shape documents have separate history. Viewer3D owns WebGL and OrbitControls with ResizeObserver. Existing keys include 1/2/3, Escape and editing shortcuts. Panels include tools/preset picker, grid with BOM and staves, inspector with contextual geometry, options, joints and parametric tabs, outliner/layers, DFM/revisions. Keep project commands, document tabs, defaults, status and modal flows separate. Nesting is a page mode. Tauri has no shared live Studio document bridge for detached windows.

Technology decision: react-resizable-panels 3 is installed but splitters alone cannot represent tabs and floats. [Dockview](https://github.com/dockview/dockview), [FlexLayout](https://github.com/caplin/FlexLayout) and [Golden Layout](https://github.com/golden-layout/golden-layout) offer general docking. No dependency was added. A bounded split tree projecting into stable React siblings can retain existing resize controls, CSS direction, tests and renderer ownership. We own keyboard support, layout validation, hit testing and future maintenance. No external library licensing, bundle size or live performance comparison is claimed.

## Implementation

The Studio shell now manages eight real panel types. Design, assembly, manufacturing, minimal and full canvas are arrangements of the same project alongside the default layout. Existing document tabs and view commands still choose document and viewport. No database, native bridge, package, engine or domain command changes. No files removed.

Under apps/web/src/components/wood/door-facade-studio/

- DoorFacadeStudio.tsx supplies the original React slots and keeps project, fullscreen, toolbar, document and status controls. Existing pixel resize and drawer commands remain usable. New panel types require a registry entry, home in the preset tree and actual content in the typed panels map.
- workspace/layout.ts defines the registry, recursive split and tab operations, dimensions and Zod validation. Floating and closed tabs retain their tree address. Projection computes screen rectangles and temporarily moves excess groups to the recovery rail. Small screens can change the displayed size without overwriting the preferred size.
- workspace/Deck.tsx renders keyed siblings. Drag and splitter previews are local. Pointer release commits a layout edit. The canvas stays in the same React slot. Hiding, focus and tab changes use CSS. The legacy inspector closes its subtree when the Studio flag closes. Active engineering selection remains in Studio. Transient editor inputs inside the inspector can reset.
- workspace/useWorkspace.ts holds layout, shortcuts and transient UI state. Only three display fields sync with Zustand (inspector, drawer and layout mode). Focus is a transient override. Opening a panel or changing workspace exits focus. Reload restores the underlying layout. Browser fullscreen is independent.
- workspace/Manager.tsx handles profiles, file exchange and visibility. workspace/workspace.css loads via apps/web/src/app/globals.css. Studio preview draft factories moved to preview-drafts.ts beside page.tsx to avoid invalid Next route exports. The cad-presets-and-bugs, phase0-bugs and m4-e2e-and-benchmark tests import that module directly.
- Local storage uses kardo.studio.workspace.<user ID or local>, a 180 ms debounce, pagehide and unmount flush, and a .bak key. v1 imports a single layout. v2 retains profiles and saved checkpoints. The reader strips unrelated fields, prunes obsolete IDs, adds missing tabs, checks depth and ratios and restores defaults for invalid profiles. Files transfer one named layout. There is no project payload or cross-device sync. Concurrent tabs are last-writer-wins.

## User guide

1. Use the upper-left selector for a workspace. The adjacent Window button opens panel search, visibility, compact mode, file transfer and reset. Use Save As for a new named layout. Save updates its reset checkpoint. Custom profiles can be renamed, duplicated and deleted.
2. Drag a panel tab onto an edge or center. Shift moves a group, Alt floats a panel. Drag a divider or use its arrow keys. A floating window resizes from the lower-right corner. Use the ellipsis to select a docking target and direction without dragging.
3. Close, minimize or auto-hide parks a panel in the lower rail. Hover to preview. Click to restore. Choose pin from the preview menu. A panel moved to the rail due to limited space can open maximized. Use Restore to leave maximization.
4. Use the upper-left fullscreen button to enter or exit fullscreen. F8 or the bottom-right edge toggles Canvas Focus. F9 and F10 are alternatives. Alt + Shift with W opens the manager, H toggles the selected panel, M maximizes it, R restores, D resets, S cycles profiles, F toggles fullscreen and brackets traverse tabs. Shortcuts yield to editable fields. Escape closes overlays or exits focus.
5. If a layout looks wrong, use Restore, then reset the current profile from settings. Select Default and reset it for the factory arrangement. Export custom layouts before clearing browser storage.

## Compact menu update

Right-click a part in the drawing, 3D view, outliner or table. The [part menu](workspace-evidence/part-menu.png) links to the applicable [inspector sections](workspace-evidence/part-settings.png). Row dimensions open in the parts grid. Screenshots use an isolated Chromium session with WebGL at 1366 x 768.

The current [menu strip](workspace-evidence/menus-default.png) replaces the earlier always-visible layout controls. Documents and viewport tabs remain on the second row. [View](workspace-evidence/menus-active.png) groups sizing, focus, 2D zoom and the canvas grid. [Settings](workspace-evidence/menus-settings.png) groups project, workshop, units, snapping, the optional manufacturing toolbar and menu customization. Move entries with the arrows and uncheck to park them in [More](workspace-evidence/menus-more.png). Settings stays available. Reset menus restores the original order without resetting panels. Menu preferences travel with workspace profiles. Existing layouts without these preferences start with manufacturing defaults unpinned.

File contains project save and customer commands when supplied by the host. Edit uses the active shape history or Studio history. Insert, Tools and Manufacturing expose existing domain commands. Window manages panels. The workspace/Menus.tsx controller and shared zoom context do not store project data.

The follow-up Vitest run passed 91 tests in eight files. TypeScript checked 14 relevant files with no diagnostics. Chrome component checks included 800, 1280, 1366 and 1920 px widths, a 115% 2D zoom and opening Inspector through Window. The original build results below predate this menu update. The Stage2D row-switch effect still reports a pre-existing ESLint error and unused suppression warning.

## Acceptance matrix

| Epic scope | Status | Evidence and qualifications |
| --- | --- | --- |
| 1–2 existing project and baseline | IMPLEMENTED AND VERIFIED | Working tree inventory and measurements above. No branch reset, deployment or database mutation. |
| 3 layout isolation | IMPLEMENTED AND VERIFIED | workspace.test.tsx checks reference identity of draft, plan, selection and history. Browser test covers a live 3D canvas. |
| 4 registry and migration | PARTIALLY IMPLEMENTED | Tools, Inspector, Project Structure, Layers, Materials, Parts Grid, BOM and DFM. Parametric, hardware, geometry, revisions and other contextual subviews remain inside their owners. Shape editing is a document, nesting is still a page view. Existing internal links to layers, DFM or BOM can display the same content as standalone panels. |
| 5 header and control lifecycle | IMPLEMENTED AND VERIFIED | workspace.test.tsx exercises collapse, expand, maximize, restore, close, minimize, pin, unpin, undock and center. Narrow headers use options. |
| 6 splits, merge, reorder, resize, docking indicators | IMPLEMENTED BUT NOT FULLY VERIFIED | layout.test.ts covers five directions, tab order, group merge, self-drop rejection and nested splits. Browser drag to left, keyboard resize in workspace.test.tsx. Complex multi-pointer combinations untested. |
| 7 rail and auto hide | IMPLEMENTED BUT NOT FULLY VERIFIED | Auto preview and pin, hide, restore and float recovery tested. Inspector local input state exception above. |
| 8–9 top bar, navigation, fullscreen, workspace bounds | IMPLEMENTED BUT NOT FULLY VERIFIED | Original project commands, view modes and document navigation retained. Browser permission denial, OS scaling and logged-in page interactions require manual validation. |
| 10 focus | IMPLEMENTED BUT NOT FULLY VERIFIED | Focus buttons, keyboard, reload, toggles, resize and exact layout checked. Camera vectors and zoom were not numerically sampled. |
| 11 manager | IMPLEMENTED BUT NOT FULLY VERIFIED | Grouped panel list and visibility actions. Search and all permutations of show all and hide all need further checks. |
| 12 custom presets | IMPLEMENTED BUT NOT FULLY VERIFIED | Lifecycle and import tests. Browser download and filesystem round trip unverified. Built-in changes are stored as local overrides until reset. |
| 13–14 persistence and recovery | IMPLEMENTED BUT NOT FULLY VERIFIED | v1, v2, backup, missing and obsolete IDs, invalid ratios, float bounds and closed panels tested. Reset available from manager. Real quota exhaustion and simultaneous writers untested. |
| 15 internal floats | IMPLEMENTED BUT NOT FULLY VERIFIED | Pointer drag, resize keys and restore covered. Multi-float stacking and focus order lack full coverage. |
| 15 native external windows | NOT APPLICABLE | No shared document bridge in the current wrapper. All floating panels stay inside Studio. |
| 16–17 responsive and visual | PARTIALLY IMPLEMENTED | Six Chrome viewport sizes in Persian. Physical left and right targets are independent of text direction. Full LTR localization, high DPI and OS scaling unverified. |
| 18 shortcuts and accessibility | IMPLEMENTED BUT NOT FULLY VERIFIED | Input guards, Escape, focus, maximize and restore tested. No screen-reader or non-US keyboard validation. |
| 19 performance and isolation | PARTIALLY IMPLEMENTED | Pointer previews and stable keyed content, measured below. No sustained GPU or long-session leak certification. |
| 20–21 choice and integration | IMPLEMENTED AND VERIFIED | Bounded internal split tree, no new dependency. Decision and migration notes above. |
| 22–24 regressions and release gates | PARTIALLY IMPLEMENTED | Browser component test plus Vitest, no authenticated order save, external AI service, production approval or database E2E. |
| 25–26 documentation and delivery | IMPLEMENTED BUT NOT FULLY VERIFIED | This file, tests, screenshots and working tree. Release assessment below. |

## Browser evidence

The integrated DoorFacadeStudio component ran with its own Zustand store, StudioStage2D, StudioViewer3D, StudioInspector and generated Next global CSS. A temporary Vite test bundle used preview-test on loopback. Headless Chrome used the DevTools protocol, device scale 1 and SwiftShader for WebGL. The authenticated admin page and live customer sessions were not used. The harness does not include the outer admin navigation.

See [default](workspace-evidence/default.png), [manager and settings](workspace-evidence/manager.png), [assembly and project tree](workspace-evidence/assembly.png), [inspector](workspace-evidence/design.png), [layer tabs](workspace-evidence/layers.png), [manufacturing](workspace-evidence/manufacturing.png), [panel options](workspace-evidence/options.png), [drag](workspace-evidence/drag.png), [docked left](workspace-evidence/left.png), [floating](workspace-evidence/floating.png), [rail](workspace-evidence/hidden.png), [auto-hide](workspace-evidence/auto.png), [focus](workspace-evidence/focus.png), [restored](workspace-evidence/restored.png), [model](workspace-evidence/model.png), [focused model](workspace-evidence/focused-model.png), [restored model](workspace-evidence/restored-model.png).

Viewport captures include [1280 × 720](workspace-evidence/size1280.png), [1366 × 768](workspace-evidence/default.png), [1440 × 900](workspace-evidence/size1440.png), [1920 × 1080](workspace-evidence/size1920.png), [2560 × 1440](workspace-evidence/size2560.png) and [3840 × 2160](workspace-evidence/size3840.png). Wider images are scaled to 1440 px for storage. Chrome reported document width equal to viewport width. Tool strips and grid retain internal scrolling.

## Measurements and investigation

Windows, 8 GB physical RAM, local Next development stack left running, one Vitest worker. E09 with 100 parts, milliseconds per single sample.

| Run | Compile | Scene | Edit |
| --- | ---: | ---: | ---: |
| Before | 227.4 | 46.1 | 109.5 |
| Early integration | 300.5 | 66.5 | 133.1 |
| During concurrent build and verification | 501.1 | 134.2 | 186.7 |
| Standalone rerun | 229.6 | 47.3 | 107.3 |

The isolated rerun reused 99 parts and recomputed one. The layout stress test ran 2,000 iterations in 89 ms, including a restore every twentieth iteration. These are single-run observations. There was no previous dock drag or Canvas Focus benchmark.

Chrome sent 30 pointer moves while dragging tools from right to left. Median command round trip was 16.86 ms with GPU disabled and 17.09 ms under SwiftShader. These include protocol latency and do not establish display FPS. At 1366 × 768 on the design profile, 60 focus toggles paced by requestAnimationFrame took 1,982 ms with GPU disabled. Explicit SwiftShader took 28,716 ms even after build completion. Software graphics is a significant risk. With forced GC before and after, JS heap moved from 18,840,996 to 19,116,988 bytes and from 18,837,608 to 19,111,856 respectively. Two samples cannot establish leak freedom.

For the WebGL run a six-stave column was created through Studio and viewed in split mode. The first WebGL2 canvas remained the same DOM node and its context was live after entering and exiting focus. Draft, compiled plan, undo stack, redo stack and selected row references stayed identical. Chrome reported no uncaught exceptions in the completed run. Earlier the standalone test used a free project ID and requested authenticated order revisions. The DFM slot now omits free IDs from revision queries. The browser fixture uses the supported preview ID. No production data was used.

## Verification log

- A direct stylesheet import initially prevented seven Vite suites from loading through PostCSS. Moving it to the global stylesheet fixed that. The next eight suites passed 81 tests. A duplicate hidden Canvas tab and a pre-opened inspector missing on initial render were caught and fixed.
- The broader run passed 138 of 139 while a new overflow test loaded against an earlier module in the running worker. A fresh run of workspace, phase3-outliner and m4-e2e-and-benchmark passed 54 of 54. jsdom logged unsupported canvas getContext and styled-jsx warnings. Chrome provided separate rendering checks.
- Web TypeScript passed independently with a 3584 MiB heap. Next's existing configuration skips embedded type checking. Next 16 webpack production build completed with a 3072 MiB heap, isolated NEXT_DIST_DIR and 88 generated routes. Generated tsconfig additions and the temporary next-env.d.ts type path were reverted. A second production build after the final rail overflow adjustment also passed with all 88 static pages generated.
- Final clean Vitest run passed 139/139 in 15 files, 136.17 s. The one-worker filters were studio-redesign-ui, studio-stage-2d, studio-viewer-3d, golden-acceptance, door-facade-studio/workspace, phase0-bugs, cad-redesign-workbench, studio-grid-and-shell, shape-studio, m4-e2e-and-benchmark, cad-presets-and-bugs, phase3-outliner, studio-inspector and complex-composer-and-presets. Final E09 was 291.4 / 52.1 / 103.8 ms with 99 reused. The stress loop took 112 ms.
- The existing built packages passed 292/292 wood-engine and 12/12 studio-agent-core Node tests using one process at a time. No package rebuild, database tests or production writes.
- ESLint found no violations in workspace, DoorFacadeStudio or preview-drafts. The preview route retains 16 existing React refs and effect errors, down from 19 errors and one warning across the two original files. No lint rules suppressed. Git diff whitespace check passed.

## Release assessment

Ready for supervised Studio trials. Keep release sign-off open pending authenticated project persistence and role checks, production-order workflows, GPU and display scaling tests, keyboard and screen-reader coverage, multi-hour memory testing and the preview page lint backlog. Avoid interpreting a component test as sign-off for a live manufacturing workflow. No external window support or desktop CAD parity claim.
