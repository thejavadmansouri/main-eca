export const KARDO_DS_STORAGE_KEY = "kardo:design-preview-mode";

// Restore the saved design before first paint without rendering a preview toolbar.
export const kardoDesignPreviewBootScript = `(function(){try{var m=localStorage.getItem(${JSON.stringify(KARDO_DS_STORAGE_KEY)});document.documentElement.dataset.kardoDs=m==='current'?'current':'proposed';}catch(e){document.documentElement.dataset.kardoDs='proposed';}})();`;
