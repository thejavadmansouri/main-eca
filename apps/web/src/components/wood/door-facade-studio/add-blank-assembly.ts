import { createBlankFurnitureAssembly } from '@warehouse-os/wood-engine';
import { createRowId } from './shorthand-parser';
import { useStudioStore } from './studio-store';

export function addBlankAssembly() {
  const state = useStudioStore.getState();
  const { thicknessMm, materialId } = state.draft.projectDefaults;
  const studioRowId = createRowId('assembly');
  state.addRow({
    kind: 'PARAMETRIC_ASSEMBLY', studioRowId, quantity: 1,
    label: 'مونتاژ سفارشی',
    spec: createBlankFurnitureAssembly(thicknessMm, materialId) as unknown as Record<string, unknown>,
  });
  state.setActiveTool('select');
  state.setStage2DViewMode('blueprint');
  state.openInspectorForStave(studioRowId, null, 'parametric_builder');
}
