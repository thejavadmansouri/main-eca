// Key by the native event so a missed pick never inherits the previous selection.
export interface PartHit {
  rowId: string;
  partKey: string;
  partId?: string;
  partLabel: string;
  faceId: string | null;
}
export const contextHits = new WeakMap<MouseEvent, PartHit | null>();
