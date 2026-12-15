-- Continuous per-order piece codes, pieceBarcodes GIN index, and ProductionOrder.lastPieceNumber counter.

ALTER TABLE "ProductionOrder"
  ADD COLUMN IF NOT EXISTS "lastPieceNumber" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CuttingListItem"
  ADD COLUMN IF NOT EXISTS "pieceStartSeq" INTEGER,
  ADD COLUMN IF NOT EXISTS "pieceEndSeq" INTEGER,
  ADD COLUMN IF NOT EXISTS "pieceBarcodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "CuttingListItem_pieceBarcodes_idx"
  ON "CuttingListItem" USING GIN ("pieceBarcodes");
