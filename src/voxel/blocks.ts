import * as THREE from 'three';

export enum BlockType {
  Air = 0,
  Grass = 1,
  Dirt = 2,
  Stone = 3,
  Wood = 4,
  Leaves = 5,
  Brick = 6,
  Gold = 7,
}

export interface BlockDef {
  id: BlockType;
  name: string;
  swatch: string;
  topTile: number;
  sideTile: number;
  bottomTile: number;
}

// Tile indices inside the 8x2 procedural 16x16-per-tile texture atlas
// Row 0: 0=GrassTop, 1=GrassSide, 2=Dirt, 3=Stone, 4=WoodSide, 5=WoodTop, 6=Leaves, 7=Brick
// Row 1: 8=Gold
export const BLOCK_DEFS: Record<Exclude<BlockType, BlockType.Air>, BlockDef> = {
  [BlockType.Grass]: {
    id: BlockType.Grass,
    name: 'Grass',
    swatch: '#56a83e',
    topTile: 0,
    sideTile: 1,
    bottomTile: 2,
  },
  [BlockType.Dirt]: {
    id: BlockType.Dirt,
    name: 'Dirt',
    swatch: '#866043',
    topTile: 2,
    sideTile: 2,
    bottomTile: 2,
  },
  [BlockType.Stone]: {
    id: BlockType.Stone,
    name: 'Stone',
    swatch: '#84888c',
    topTile: 3,
    sideTile: 3,
    bottomTile: 3,
  },
  [BlockType.Wood]: {
    id: BlockType.Wood,
    name: 'Oak Wood',
    swatch: '#765430',
    topTile: 5,
    sideTile: 4,
    bottomTile: 5,
  },
  [BlockType.Leaves]: {
    id: BlockType.Leaves,
    name: 'Leaves',
    swatch: '#34802e',
    topTile: 6,
    sideTile: 6,
    bottomTile: 6,
  },
  [BlockType.Brick]: {
    id: BlockType.Brick,
    name: 'Brick',
    swatch: '#b05240',
    topTile: 7,
    sideTile: 7,
    bottomTile: 7,
  },
  [BlockType.Gold]: {
    id: BlockType.Gold,
    name: 'Gold',
    swatch: '#ebc634',
    topTile: 8,
    sideTile: 8,
    bottomTile: 8,
  },
};

export const HOTBAR_BLOCKS: Exclude<BlockType, BlockType.Air>[] = [
  BlockType.Grass,
  BlockType.Dirt,
  BlockType.Stone,
  BlockType.Wood,
  BlockType.Leaves,
  BlockType.Brick,
  BlockType.Gold,
];

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 2;
const TILE_SIZE = 16;

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function drawTilePixel(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  px: number,
  py: number,
  color: string
) {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  ctx.fillStyle = color;
  ctx.fillRect(col * TILE_SIZE + px, row * TILE_SIZE + py, 1, 1);
}

function varyHex(r: number, g: number, b: number, delta: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r + delta)}, ${clamp(g + delta)}, ${clamp(b + delta)})`;
}

export function createBlockAtlasTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE_SIZE;
  canvas.height = ATLAS_ROWS * TILE_SIZE;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n = hash2D(x, y, 11);

      // 0: Grass Top
      drawTilePixel(ctx, 0, x, y, varyHex(86, 168, 62, (n - 0.5) * 34));

      // 2: Dirt
      const pebble = n > 0.86 ? -24 : (n - 0.5) * 28;
      drawTilePixel(ctx, 2, x, y, varyHex(134, 96, 67, pebble));

      // 1: Grass Side
      const overhang = 3 + Math.floor(hash2D(x, 0, 29) * 3);
      if (y < overhang) {
        drawTilePixel(ctx, 1, x, y, varyHex(86, 168, 62, (n - 0.5) * 28));
      } else if (y === overhang) {
        drawTilePixel(ctx, 1, x, y, varyHex(66, 134, 48, (n - 0.5) * 16));
      } else {
        drawTilePixel(ctx, 1, x, y, varyHex(134, 96, 67, pebble));
      }

      // 3: Stone
      const crack = (y % 5 === 0 && hash2D(x, y, 47) > 0.45) || (x % 6 === 0 && hash2D(x, y, 53) > 0.65);
      drawTilePixel(ctx, 3, x, y, varyHex(132, 136, 140, crack ? -26 : (n - 0.5) * 26));

      // 4: Wood Side (vertical bark streaks)
      const bark = hash2D(x, Math.floor(y / 3), 71);
      drawTilePixel(ctx, 4, x, y, varyHex(114, 80, 46, (bark - 0.5) * 32));

      // 5: Wood Top (concentric rings)
      const dx = x - 7.5;
      const dy = y - 7.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const isBarkBorder = x === 0 || x === 15 || y === 0 || y === 15;
      if (isBarkBorder) {
        drawTilePixel(ctx, 5, x, y, varyHex(96, 66, 36, (n - 0.5) * 18));
      } else {
        const ring = Math.sin(dist * 1.9) * 12;
        drawTilePixel(ctx, 5, x, y, varyHex(184, 146, 94, ring + (n - 0.5) * 12));
      }

      // 6: Leaves
      const leafShade = n > 0.72 ? -32 : n < 0.25 ? 24 : (n - 0.5) * 22;
      drawTilePixel(ctx, 6, x, y, varyHex(54, 132, 48, leafShade));

      // 7: Brick
      const rowBrick = Math.floor(y / 4);
      const offset = (rowBrick % 2) * 4;
      const mortar = y % 4 === 0 || (x + offset) % 8 === 0;
      if (mortar) {
        drawTilePixel(ctx, 7, x, y, varyHex(196, 190, 182, (n - 0.5) * 12));
      } else {
        drawTilePixel(ctx, 7, x, y, varyHex(174, 82, 64, (n - 0.5) * 26));
      }

      // 8: Gold Block
      const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
      const glint = (x === 3 && y === 3) || (x === 4 && y === 3) || (x === 3 && y === 4);
      if (glint) {
        drawTilePixel(ctx, 8, x, y, '#fff7b2');
      } else if (border) {
        drawTilePixel(ctx, 8, x, y, varyHex(196, 152, 24, (n - 0.5) * 14));
      } else {
        drawTilePixel(ctx, 8, x, y, varyHex(242, 206, 56, (n - 0.5) * 22));
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.anisotropy = Math.min(4, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

export function getTileUVRect(tileIndex: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const pad = 0.0015;
  const u0 = col / ATLAS_COLS + pad;
  const u1 = (col + 1) / ATLAS_COLS - pad;
  // Canvas Y=0 is top, Three.js UV V=1 is top
  const v1 = 1 - row / ATLAS_ROWS - pad;
  const v0 = 1 - (row + 1) / ATLAS_ROWS + pad;
  return { u0, v0, u1, v1 };
}
