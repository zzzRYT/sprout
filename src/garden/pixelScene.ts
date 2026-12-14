// Example scene only: not driven by any ledger, photo, or real garden state.
const PALETTE: Record<string, [number, number, number, number]> = {
  '.': [0, 0, 0, 0],
  o: [0x2b, 0x2a, 0x33, 0xff],
  l: [0xa6, 0xe0, 0x6a, 0xff],
  L: [0x6f, 0xbf, 0x4a, 0xff],
  s: [0x4c, 0x8f, 0x3a, 0xff],
  P: [0xc8, 0x69, 0x3f, 0xff],
  p: [0x8f, 0x45, 0x27, 0xff],
  g: [0x7a, 0x5a, 0x3a, 0xff],
  G: [0x5a, 0x40, 0x28, 0xff],
};

export const SPROUT_ROWS = [
  '................',
  '..ooo.....ooo...',
  '.olLLo...oLLlo..',
  '.oLLLLo.oLLLLo..',
  '...ooLLsLLoo....',
  '.....oosoo......',
  '.......s........',
  '.......s........',
  '...oooooooooo...',
  '...oPPPPPPPpo...',
  '....oPPPPPpo....',
  '....oPPPPPpo....',
  '.....oPPPpo.....',
  '.....oooooo.....',
  'gggggggggggggggg',
  'GGGGGGGGGGGGGGGG',
];

export type PixelScene = { width: number; height: number; rgba: Uint8Array };

export function rowsToScene(rows: string[]): PixelScene {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const rgba = new Uint8Array(width * height * 4);
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`row ${y} has width ${row.length}, expected ${width}`);
    [...row].forEach((key, x) => {
      const color = PALETTE[key];
      if (!color) throw new Error(`unknown palette key "${key}" at ${x},${y}`);
      rgba.set(color, (y * width + x) * 4);
    });
  });
  return { width, height, rgba };
}

export type PixelFit = { scale: number; x: number; y: number; width: number; height: number };

// All values are physical pixels. Scale is the floor of the smaller axis ratio so every scene pixel maps to an integer block.
export function fitIntegerScale(
  availWidthPx: number,
  availHeightPx: number,
  sceneWidth: number,
  sceneHeight: number,
): PixelFit | null {
  const scale = Math.floor(Math.min(availWidthPx / sceneWidth, availHeightPx / sceneHeight));
  if (!(scale >= 1)) return null;
  const width = sceneWidth * scale;
  const height = sceneHeight * scale;
  return {
    scale,
    x: Math.floor((availWidthPx - width) / 2),
    y: Math.floor((availHeightPx - height) / 2),
    width,
    height,
  };
}
