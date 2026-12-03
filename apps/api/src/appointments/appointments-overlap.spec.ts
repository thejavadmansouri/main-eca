import { effectiveRange, intervalsOverlap } from './appointments-overlap';

const at = (iso: string) => new Date(iso);

describe('appointments overlap (half-open intervals)', () => {
  it('treats end == next.start as non-overlapping (no required gap)', () => {
    // 10:00-11:00 و 11:00-12:00
    expect(
      intervalsOverlap(
        at('2026-12-01T10:00:00Z'),
        at('2026-12-01T11:00:00Z'),
        at('2026-12-01T11:00:00Z'),
        at('2026-12-01T12:00:00Z'),
      ),
    ).toBe(false);
  });

  it('detects a strict overlap', () => {
    expect(
      intervalsOverlap(
        at('2026-12-01T10:00:00Z'),
        at('2026-12-01T11:00:00Z'),
        at('2026-12-01T10:30:00Z'),
        at('2026-12-01T11:30:00Z'),
      ),
    ).toBe(true);
  });

  it('is symmetric', () => {
    const a = [at('2026-12-01T10:00:00Z'), at('2026-12-01T11:00:00Z')] as const;
    const b = [at('2026-12-01T10:30:00Z'), at('2026-12-01T11:30:00Z')] as const;
    expect(intervalsOverlap(a[0], a[1], b[0], b[1])).toBe(
      intervalsOverlap(b[0], b[1], a[0], a[1]),
    );
  });

  it('expands the effective range by before/after buffers', () => {
    const r = effectiveRange(
      at('2026-12-01T10:00:00Z'),
      at('2026-12-01T11:00:00Z'),
      30,
      15,
    );
    expect(r.start.toISOString()).toBe('2026-12-01T09:30:00.000Z');
    expect(r.end.toISOString()).toBe('2026-12-01T11:15:00.000Z');
  });

  it('with a 30-minute after-buffer, a next appointment starting exactly at end conflicts', () => {
    const r = effectiveRange(
      at('2026-12-01T10:00:00Z'),
      at('2026-12-01T11:00:00Z'),
      0,
      30,
    );
    expect(
      intervalsOverlap(
        r.start,
        r.end,
        at('2026-12-01T11:00:00Z'),
        at('2026-12-01T12:00:00Z'),
      ),
    ).toBe(true);
  });
});
