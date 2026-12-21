import { describe, it, expect } from 'bun:test';
import { presetFor, resolveMaxAge } from './topics-state.service';

describe('resolveMaxAge', () => {
  it('maps presets to day counts and "none" to null', () => {
    expect(resolveMaxAge('none', null)).toBeNull();
    expect(resolveMaxAge('7', null)).toBe(7);
    expect(resolveMaxAge('365', null)).toBe(365);
  });

  it('validates custom values (1-3650 integers)', () => {
    expect(resolveMaxAge('custom', 45)).toBe(45);
    expect(resolveMaxAge('custom', 0)).toBeUndefined();
    expect(resolveMaxAge('custom', 5000)).toBeUndefined();
    expect(resolveMaxAge('custom', 1.5)).toBeUndefined();
    expect(resolveMaxAge('custom', null)).toBeUndefined();
  });
});

describe('presetFor', () => {
  it('round-trips stored values to the select value', () => {
    expect(presetFor(null)).toBe('none');
    expect(presetFor(90)).toBe('90');
    expect(presetFor(45)).toBe('custom');
  });
});
