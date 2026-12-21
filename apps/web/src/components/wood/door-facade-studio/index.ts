export {
  DoorFacadeStudio,
  type DoorFacadeStudioProps,
} from './DoorFacadeStudio';
export {
  StudioStage2D,
  type StudioStage2DProps,
  type Stage2DViewMode,
} from './StudioStage2D';
export {
  StudioInspector,
  type StudioInspectorProps,
  type StudioInspectorTabId,
} from './StudioInspector';
export { StudioViewer3DLazy } from './StudioViewer3DLazy';
export {
  StudioDocumentTabBar,
  type StudioDocumentTabBarProps,
} from './StudioDocumentTabBar';
export {
  ShapeStudioWorkspace,
  type ShapeStudioWorkspaceProps,
} from './shape-studio/ShapeStudioWorkspace';
export {
  useShapeStudioStore,
  resetShapeStudioStore,
  type ShapeStudioStoreState,
  type ShapeStudioTab,
} from './shape-studio/shape-studio-store';
export {
  StudioErrorBoundary,
  type StudioErrorBoundaryProps,
} from './StudioErrorBoundary';
export {
  useStudioStore,
  createStudioStore,
  createDefaultStudioDraft,
  type StudioStoreState,
  type StudioDisplayUnit,
  type StudioLayoutMode,
  type SelectiveCopyScope,
} from './studio-store';
export {
  buildCompileStudioDraftPayload,
  createDefaultStudioDraftForWizard,
  studioPlanToWizardNestingParts,
  studioPlanToWizardCustomUnits,
  shouldDefaultToDoorFacadeStudio,
  isStudioDraftActive,
  type CompileStudioDraftRequest,
  type CompileStudioDraftResponse,
  type OrderRevisionsResponse,
  type OrderRevisionSummary,
  type BuildCompileStudioDraftPayloadParams,
  type CreateDefaultStudioDraftContext,
} from './studio-wizard-adapter';
