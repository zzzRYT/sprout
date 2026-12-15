import { SPROUT_ROWS, fitIntegerScale, rowsToScene } from './pixelScene';

describe('rowsToScene', () => {
  it('builds a 16x16 RGBA buffer from the sprout rows', () => {
    const scene = rowsToScene(SPROUT_ROWS);
    expect(scene).toMatchObject({ width: 16, height: 16 });
    expect(scene.rgba).toHaveLength(16 * 16 * 4);
    expect(Array.from(scene.rgba.slice(0, 4))).toEqual([0, 0, 0, 0]);
  });

  it('rejects ragged rows and unknown palette keys', () => {
    expect(() => rowsToScene(['..', '.'])).toThrow('row 1');
    expect(() => rowsToScene(['.x'])).toThrow('unknown palette key "x"');
  });
});

describe('fitIntegerScale', () => {
  it('floors to the smaller axis and centers on whole pixels', () => {
    // Example from the planning doc: 64x64 into 150x150px -> 2x, 128px, 11px margins.
    expect(fitIntegerScale(150, 150, 64, 64)).toEqual({ scale: 2, x: 11, y: 11, width: 128, height: 128 });
    expect(fitIntegerScale(1000, 300, 16, 16)).toEqual({ scale: 18, x: 356, y: 6, width: 288, height: 288 });
  });

  it('returns null when the scene cannot fit at 1x', () => {
    expect(fitIntegerScale(15, 100, 16, 16)).toBeNull();
    expect(fitIntegerScale(0, 0, 16, 16)).toBeNull();
  });
});
