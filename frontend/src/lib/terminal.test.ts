import { describe, expect, it } from 'vitest';
import { moveInHistory } from './terminal.ts';

describe('moveInHistory', () => {
  it('goes up to older commands and stops at the first one', () => {
    expect(moveInHistory('ArrowUp', null, 3)).toBe(2);
    expect(moveInHistory('ArrowUp', 2, 3)).toBe(1);
    expect(moveInHistory('ArrowUp', 0, 3)).toBe(0);
  });

  it('goes down to newer commands, and past the last one to an empty line', () => {
    expect(moveInHistory('ArrowDown', 0, 3)).toBe(1);
    expect(moveInHistory('ArrowDown', 2, 3)).toBeNull();
    expect(moveInHistory('ArrowDown', null, 3)).toBeNull();
  });
});
