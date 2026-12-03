CREATE SEQUENCE workshop_piece_code_seq;
SELECT setval('workshop_piece_code_seq', COALESCE(MAX(barcode::bigint), 0) + 1, false)
FROM "CuttingListItem" WHERE barcode ~ '^[0-9]{1,18}$';
