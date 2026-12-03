import { toFa } from "@/lib/format";
import type { MaterialSpec } from "@/lib/design-library/types";
import type { VeneerPiece } from "./veneer-layout";
import { buildVeneerPiece, type VeneerInstallMetaLike } from "./veneer-compat";

export interface StationVeneerSource {
  id: string;
  name: string;
  width: number | string | null | undefined;
  height: number | string | null | undefined;
  pieceIndex: number;
  barcode?: string | null;
  material?: string | null;
  thickness?: number | string | null;
  grainDirection?: string | null;
  allowRotation?: boolean | null;
  snapshot?: {
    material?: Partial<MaterialSpec> | null;
    installMeta?: VeneerInstallMetaLike | null;
  } | null;
}

/** Map the tablet's physical station pieces onto the shared veneer contract. */
export function veneerPiecesFromStation(pieces: readonly StationVeneerSource[]): VeneerPiece[] {
  return pieces.map(piece => {
    const material = piece.snapshot?.material ?? undefined;
    const installMeta = piece.snapshot?.installMeta;
    return buildVeneerPiece({
      id: piece.id,
      name: `${piece.name} · ${toFa(piece.pieceIndex)}`,
      barcode: piece.barcode,
      width: piece.width, height: piece.height,
      materialLabel: piece.material,
      material,
      thickness: piece.thickness ?? material?.thicknessMm,
      grain: material?.grain ?? piece.grainDirection,
      allowRotation: piece.allowRotation,
      continuousGrain: installMeta?.continuousGrain,
      grainGroupCode: installMeta?.grainGroupCode,
    });
  });
}
