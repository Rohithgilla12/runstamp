import { describe, expect, it } from 'vitest';
import { LAYOUT_META } from '../registry.data';

describe('LAYOUT_META', () => {
  it('contains 37 layouts', () => {
    expect(LAYOUT_META).toHaveLength(37);
  });

  it('includes the print-ephemera layouts, each seeded with distance', () => {
    for (const id of ['receipt', 'contact-sheet', 'library-card', 'telegram', 'blueprint', 'field-notes'] as const) {
      const l = LAYOUT_META.find((m) => m.id === id);
      expect(l).toBeTruthy();
      expect(l?.seed?.some((s) => s.key === 'distance')).toBe(true);
    }
  });

  it('has unique ids', () => {
    const ids = LAYOUT_META.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every layout has a non-empty name', () => {
    for (const l of LAYOUT_META) expect(l.name.length).toBeGreaterThan(0);
  });

  it('every seeded sticker has x and y in 0..1', () => {
    for (const l of LAYOUT_META) {
      for (const s of l.seed ?? []) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x).toBeLessThanOrEqual(1);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeLessThanOrEqual(1);
      }
    }
  });
});
