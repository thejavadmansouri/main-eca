import {
  CROCKFORD_BASE32_ALPHABET,
  decodeCrockfordSeq,
  encodeCrockfordSeq,
  nextOrderCode,
  orderAccessoryBarcode,
  orderCodePrefix,
  orderTypeChar,
  parseOrderCodeSequence,
  partLabelCode,
  cuttingRowBarcode,
  isNewOrderCode,
  resolveOrderPieceSeq,
  resolvePieceBarcode,
} from './order-code';

describe('order-code', () => {
  it('maps product types to single-letter type codes', () => {
    expect(orderTypeChar('CABINET')).toBe('C');
    expect(orderTypeChar('cabinet')).toBe('C');
    expect(orderTypeChar('DOOR')).toBe('D');
    expect(orderTypeChar('CLOSET')).toBe('W');
    expect(orderTypeChar('DESK')).toBe('T');
    expect(orderTypeChar('CUSTOM')).toBe('X');
    expect(orderTypeChar('OTHER')).toBe('X');
    expect(orderTypeChar(null)).toBe('X');
    expect(orderTypeChar(undefined)).toBe('X');
  });

  it('produces Jalali year%10 and month letters 123456789ABC', () => {
    const monthDates = [
      { iso: '2026-03-21T12:00:00+03:30', expected: '51' }, // Farvardin 1405
      { iso: '2026-04-21T12:00:00+03:30', expected: '52' }, // Ordibehesht
      { iso: '2026-05-22T12:00:00+03:30', expected: '53' }, // Khordad
      { iso: '2026-06-22T12:00:00+03:30', expected: '54' }, // Tir
      { iso: '2026-07-23T12:00:00+03:30', expected: '55' }, // Mordad
      { iso: '2026-08-23T12:00:00+03:30', expected: '56' }, // Shahrivar
      { iso: '2026-09-23T12:00:00+03:30', expected: '57' }, // Mehr
      { iso: '2026-10-23T12:00:00+03:30', expected: '58' }, // Aban
      { iso: '2026-11-22T12:00:00+03:30', expected: '59' }, // Azar
      { iso: '2026-12-22T12:00:00+03:30', expected: '5A' }, // Dey
      { iso: '2027-01-21T12:00:00+03:30', expected: '5B' }, // Bahman
      { iso: '2027-02-20T12:00:00+03:30', expected: '5C' }, // Esfand
    ];
    for (const { iso, expected } of monthDates) {
      expect(orderCodePrefix(new Date(iso))).toBe(expected);
    }
  });

  it('encodes and decodes Crockford base32 without ambiguous letters I, L, O, U', () => {
    expect(CROCKFORD_BASE32_ALPHABET).toBe('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
    expect(CROCKFORD_BASE32_ALPHABET).toHaveLength(32);
    for (const forbidden of ['I', 'L', 'O', 'U']) {
      expect(CROCKFORD_BASE32_ALPHABET).not.toContain(forbidden);
    }

    expect(encodeCrockfordSeq(1)).toBe('001');
    expect(encodeCrockfordSeq(10)).toBe('00A');
    expect(encodeCrockfordSeq(31)).toBe('00Z');
    expect(encodeCrockfordSeq(32)).toBe('010');
    expect(encodeCrockfordSeq(51)).toBe('01K');
    expect(decodeCrockfordSeq('01K')).toBe(51);
    expect(decodeCrockfordSeq('01I')).toBeNull();
    expect(decodeCrockfordSeq('01O')).toBeNull();
  });

  it('generates 6-char codes with shared per-(Y,M) sequence across types and ignores legacy codes', () => {
    const azar1405 = new Date('2026-12-08T12:00:00+03:30');
    expect(nextOrderCode([], 'CABINET', azar1405)).toBe('59C001');

    const existing = [
      'WOOD-1405-0001',
      'MO-1404-0099',
      '58C00Z', // different month
      '59C001', // seq 1
      '59D009', // seq 9 (DOOR)
      '59W01J', // seq 50 (CLOSET: 1*32 + 18 = 50)
    ];
    const generated = nextOrderCode(existing, 'CABINET', azar1405);
    expect(generated).toBe('59C01K'); // seq 51
    expect(generated).toHaveLength(6);
    expect(parseOrderCodeSequence(generated, '59')).toBe(51);
  });

  it('continues the sequence cleanly 10 years later when Y repeats', () => {
    // 1415 Azar -> year % 10 is '5' again, month is '9' -> prefix '59'
    const azar1415 = new Date('2036-12-08T12:00:00+03:30');
    expect(orderCodePrefix(azar1415)).toBe('59');
    const code1415 = nextOrderCode(['59C001', '59C01K', '59T01M'], 'DESK', azar1415);
    // 01M = 1*32 + 20 = 52 -> next = 53 = 01N
    expect(code1415).toBe('59T01N');
  });

  it('formats partLabelCode with 3-digit padding and widens automatically at >= 1000', () => {
    expect(partLabelCode('59C01K', 7)).toBe('59C01K-007');
    expect(partLabelCode('59C01K', 500)).toBe('59C01K-500');
    expect(partLabelCode('59C01K', 1234)).toBe('59C01K-1234');
  });

  it('validates new order codes and formats row/accessory/piece helpers', () => {
    expect(isNewOrderCode('59C01K')).toBe(true);
    expect(isNewOrderCode('5AC001')).toBe(true);
    expect(isNewOrderCode('WOOD-1405-0001')).toBe(false);
    expect(isNewOrderCode('50C001')).toBe(false);

    expect(cuttingRowBarcode('59C01K', 1)).toBe('59C01K-R01');
    expect(cuttingRowBarcode('59C01K', 12)).toBe('59C01K-R12');
    expect(cuttingRowBarcode('59C01K', 105)).toBe('59C01K-R105');

    expect(orderAccessoryBarcode('59C01K', 'OFFCUT', 1)).toBe('59C01K-F01');
    expect(orderAccessoryBarcode('59C01K', 'GLASS', 2)).toBe('59C01K-G02');
    expect(orderAccessoryBarcode('59C01K', 'PROFILE', 100)).toBe('59C01K-P100');

    expect(
      resolvePieceBarcode(
        {
          barcode: '59C01K-R02',
          pieceStatuses: [{ index: 2, pieceBarcode: '59C01K-012' }],
        },
        2,
      ),
    ).toBe('59C01K-012');
    expect(
      resolvePieceBarcode(
        {
          barcode: '59C01K-R02',
          pieceBarcodes: ['59C01K-011', '59C01K-012'],
        },
        2,
      ),
    ).toBe('59C01K-012');
    expect(resolvePieceBarcode({ barcode: '600' }, 7)).toBe('600-7');
    expect(
      resolveOrderPieceSeq(
        {
          barcode: '59C01K-R02',
          pieceStartSeq: 11,
          pieceStatuses: [{ index: 2, pieceBarcode: '59C01K-012' }],
        },
        2,
        '59C01K',
      ),
    ).toBe(12);
  });
});
