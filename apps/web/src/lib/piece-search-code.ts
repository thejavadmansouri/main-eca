export function pieceSearchCode(value: string) {
  return value.trim().toLowerCase()
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/^(?:cut-)?0*(\d+)(-\d+)?$/, "$1$2");
}

export function shortPieceCode(barcode: string) {
  return pieceSearchCode(barcode).replace(/^cut-[a-f0-9]{28}([a-f0-9]{4}-\d+)$/, "$1");
}
