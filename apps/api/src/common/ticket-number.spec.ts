import {
  jalaliMonthOf,
  jalaliYearOf,
  nextTicketNumber,
  parseTicketSequence,
  ticketPrefix,
} from './ticket-number';

function parseSeq(number: string): number | null {
  return parseTicketSequence(number, ticketPrefix(1405));
}

describe('ticket-number', () => {
  it('سال شمسی را در بازهٔ معقول برمی‌گرداند', () => {
    const year = jalaliYearOf(new Date('2026-12-02T10:00:00+03:30'));
    expect(year).toBe(1405);
  });

  it('ماه شمسی را به‌صورت عددی از ۱ تا ۱۲ برمی‌گرداند', () => {
    expect(jalaliMonthOf(new Date('2026-03-21T12:00:00+03:30'))).toBe(1);
    expect(jalaliMonthOf(new Date('2026-12-02T10:00:00+03:30'))).toBe(9);
    expect(jalaliMonthOf(new Date('2027-03-10T12:00:00+03:30'))).toBe(12);
  });

  it('عدد ترتیبی را از قالب استاندارد می‌خواند', () => {
    expect(parseSeq('TCK-1405-0007')).toBe(7);
    expect(parseSeq('TCK-1404-0012')).toBeNull(); // سال دیگر
    expect(parseSeq('TCK-1405-abc')).toBeNull();
  });

  it('شمارهٔ بعدی را از بزرگ‌ترین شمارهٔ موجود می‌سازد', () => {
    expect(nextTicketNumber([], 1405)).toBe('TCK-1405-0001');
    expect(
      nextTicketNumber(
        ['TCK-1405-0001', 'TCK-1405-0009', 'TCK-1404-0050'],
        1405,
      ),
    ).toBe('TCK-1405-0010');
  });

  it('شمارهٔ چهاررقمی را پس از ۹۹۹۹ بزرگ‌تر می‌کند بدون بریدن', () => {
    expect(nextTicketNumber(['TCK-1405-9999'], 1405)).toBe('TCK-1405-10000');
  });
});
