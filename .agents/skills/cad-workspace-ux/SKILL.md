---
name: cad-workspace-ux
description: Design or audit Kardo Studio document tabs, panels, RTL menus, shortcuts and drawing workspace interactions.
---

Start in apps/web/src/components/wood/door-facade-studio. Read workspace/Deck.tsx and workspace/Manager.tsx before editing DoorFacadeStudio.tsx. Trace one command from pointer, keyboard and context menu to its store action. Keep one action owner.

Distinguish the project and shape documents in StudioDocumentTabBar from a panel tab, a 2D/3D view toggle and page-level nesting. Switching workspace must preserve the active row, camera, draft, selection and both history stacks. Keep the viewer mounted while rearranging panels.

For an empty project, check which tabs, examples and clipboard entries actually belong to it. Put document actions near tabs, tool options near the active tool and dimensions in the selection inspector. Show the target and units before modifying geometry. Test long Persian labels, LTR numeric input, Escape, focus return, resize and layout reset at a narrow and a wide viewport. Check workspace/workspace.test.tsx alongside browser evidence.
