import * as React from "react";
// Local forms and the numeric command line can be ahead of the saved model.
export const PendingForms = React.createContext<
  (id: string, pending: boolean) => void
>(() => {});
export function usePendingForm(pending: boolean) {
  const id = React.useId(),
    mark = React.useContext(PendingForms);
  React.useLayoutEffect(() => {
    if (!pending) return;
    mark(id, true);
    return () => mark(id, false);
  }, [id, pending, mark]);
}
