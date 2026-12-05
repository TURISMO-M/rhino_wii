import * as THREE from 'three';
import { BLOCK_DEFS, BlockType, getTileUVRect } from './blocks';

export const WORLD_X = 32;
export const WORLD_Y = 20;
export const WORLD_Z = 32;

export interface VoxelWorld {
  blocks: Uint8Array;
}

export interface RaycastHit {
  hitX: number;
  hitY: number;
  hitZ: number;
  placeX: number;
  placeY: number;
  placeZ: number;
}

export function inBounds(x: number, y: number, z: number): boolean {
  return x >= 0 && x < WORLD_X && y >= 0 && y < WORLD_Y && z >= 0 && z < WORLD_Z;
}

function indexAt(x: number, y: number, z: number): number {
  return x + WORLD_X * (z + WORLD_Z * y);
}

export function getBlock(world: VoxelWorld, x: number, y: number, z: number): BlockType {
  if (!inBounds(x, y, z)) return BlockType.Air;
  return world.blocks[indexAt(x, y, z)] as BlockType;
}

export function setBlock(world: VoxelWorld, x: number, y: number, z: number, type: BlockType): void {
  if (!inBounds(x, y, z)) return;
  world.blocks[indexAt(x, y, z)] = type;
}

function placeTree(world: VoxelWorld, tx: number, baseY: number, tz: number) {
  for (let h = 0; h < 4; h++) {
    setBlock(world, tx, baseY + h, tz, BlockType.Wood);
  }
  for (let ly = baseY + 3; ly <= baseY + 5; ly++) {
    const radius = ly === baseY + 5 ? 1 : 2;
    for (let lx = tx - radius; lx <= tx + radius; lx++) {
      for (let lz = tz - radius; lz <= tz + radius; lz++) {
        if (lx === tx && lz === tz && ly <= baseY + 3) continue;
        if (Math.abs(lx - tx) === 2 && Math.abs(lz - tz) === 2 && ly === baseY + 4) continue;
        if (getBlock(world, lx, ly, lz) === BlockType.Air) {
          setBlock(world, lx, ly, lz, BlockType.Leaves);
        }
      }
    }
  }
}

export function generateVoxelWorld(): {
  world: VoxelWorld;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
} {
  const world: VoxelWorld = {
    blocks: new Uint8Array(WORLD_X * WORLD_Y * WORLD_Z),
  };

  for (let x = 0; x < WORLD_X; x++) {
    for (let z = 0; z < WORLD_Z; z++) {
      const wave =
        Math.sin(x * 0.24) * 1.8 +
        Math.cos(z * 0.24) * 1.8 +
        Math.sin((x + z) * 0.14) * 1.2;
      const height = Math.max(2, Math.min(10, 5 + Math.round(wave)));

      for (let y = 0; y <= height; y++) {
        if (y <= height - 3) {
          setBlock(world, x, y, z, BlockType.Stone);
        } else if (y < height) {
          setBlock(world, x, y, z, BlockType.Dirt);
        } else {
          setBlock(world, x, y, z, BlockType.Grass);
        }
      }
    }
  }

  // Starter brick & oak cottage near spawn
  const floorY = 5;
  for (let x = 19; x <= 23; x++) {
    for (let z = 18; z <= 22; z++) {
      for (let y = 0; y <= floorY; y++) {
        setBlock(world, x, y, z, y === floorY ? BlockType.Wood : BlockType.Stone);
      }
      for (let y = floorY + 1; y <= floorY + 3; y++) {
        const isWall = x === 19 || x === 23 || z === 18 || z === 22;
        const isDoor = x === 19 && z === 20 && y <= floorY + 2;
        const isWindow = y === floorY + 2 && ((z === 18 && x === 21) || (z === 22 && x === 21));
        if (isWall && !isDoor && !isWindow) {
          setBlock(world, x, y, z, y === floorY + 3 ? BlockType.Wood : BlockType.Brick);
        } else {
          setBlock(world, x, y, z, BlockType.Air);
        }
      }
      setBlock(world, x, floorY + 4, z, BlockType.Wood);
    }
  }
  setBlock(world, 21, floorY + 1, 20, BlockType.Gold);

  // Oak trees around the landscape
  const trees: [number, number][] = [
    [6, 7],
    [9, 24],
    [25, 7],
    [12, 26],
    [27, 25],
    [5, 17],
  ];

  for (const [tx, tz] of trees) {
    let topY = 1;
    for (let y = WORLD_Y - 1; y >= 0; y--) {
      if (getBlock(world, tx, y, tz) !== BlockType.Air) {
        topY = y + 1;
        break;
      }
    }
    placeTree(world, tx, topY, tz);
  }

  const spawnX = 15.5;
  const spawnZ = 15.5;
  let spawnY = 2;
  for (let y = WORLD_Y - 1; y >= 0; y--) {
    if (getBlock(world, Math.floor(spawnX), y, Math.floor(spawnZ)) !== BlockType.Air) {
      spawnY = y + 1.05;
      break;
    }
  }

  return { world, spawnX, spawnY, spawnZ };
}

interface FaceSpec {
  dir: [number, number, number];
  corners: [number, number, number][];
  shade: number;
  kind: 'top' | 'bottom' | 'side';
}

const FACES: FaceSpec[] = [
  {
    // +Y top
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    shade: 1.0,
    kind: 'top',
  },
  {
    // -Y bottom
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    shade: 0.56,
    kind: 'bottom',
  },
  {
    // +Z front
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    shade: 0.86,
    kind: 'side',
  },
  {
    // -Z back
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    shade: 0.82,
    kind: 'side',
  },
  {
    // +X right
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    shade: 0.74,
    kind: 'side',
  },
  {
    // -X left
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    shade: 0.72,
    kind: 'side',
  },
];

export function buildWorldGeometry(world: VoxelWorld): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  let vertCount = 0;

  for (let x = 0; x < WORLD_X; x++) {
    for (let y = 0; y < WORLD_Y; y++) {
      for (let z = 0; z < WORLD_Z; z++) {
        const block = getBlock(world, x, y, z);
        if (block === BlockType.Air) continue;

        const def = BLOCK_DEFS[block];

        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];

          if (getBlock(world, nx, ny, nz) !== BlockType.Air) continue;

          const tile =
            face.kind === 'top'
              ? def.topTile
              : face.kind === 'bottom'
                ? def.bottomTile
                : def.sideTile;
          const { u0, v0, u1, v1 } = getTileUVRect(tile);

          // Subtle ambient occlusion when a side face borders a block on the step above
          const aoFactor =
            face.kind === 'side' && getBlock(world, nx, ny + 1, nz) !== BlockType.Air ? 0.86 : 1.0;
          const c = face.shade * aoFactor;

          for (const corner of face.corners) {
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.dir[0], face.dir[1], face.dir[2]);
            colors.push(c, c, c);
          }

          uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);

          indices.push(
            vertCount,
            vertCount + 1,
            vertCount + 2,
            vertCount,
            vertCount + 2,
            vertCount + 3
          );
          vertCount += 4;
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function playerCollides(world: VoxelWorld, px: number, py: number, pz: number): boolean {
  const r = 0.28;
  const h = 1.68;

  const minX = Math.floor(px - r);
  const maxX = Math.floor(px + r);
  const minY = Math.floor(py);
  const maxY = Math.floor(py + h);
  const minZ = Math.floor(pz - r);
  const maxZ = Math.floor(pz + r);

  if (minX < 0 || maxX >= WORLD_X || minZ < 0 || maxZ >= WORLD_Z || minY < 0) {
    return true;
  }

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (getBlock(world, x, y, z) !== BlockType.Air) {
          return true;
        }
      }
    }
  }
  return false;
}

export function raycastVoxel(
  world: VoxelWorld,
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxDist = 6.0
): RaycastHit | null {
  let lastX = Math.floor(originX);
  let lastY = Math.floor(originY);
  let lastZ = Math.floor(originZ);

  for (let t = 0.15; t <= maxDist; t += 0.04) {
    const bx = Math.floor(originX + dirX * t);
    const by = Math.floor(originY + dirY * t);
    const bz = Math.floor(originZ + dirZ * t);

    if (!inBounds(bx, by, bz)) {
      if (t > 1.5) break;
      continue;
    }

    if (getBlock(world, bx, by, bz) !== BlockType.Air) {
      return {
        hitX: bx,
        hitY: by,
        hitZ: bz,
        placeX: lastX,
        placeY: lastY,
        placeZ: lastZ,
      };
    }

    lastX = bx;
    lastY = by;
    lastZ = bz;
  }

  return null;
}
