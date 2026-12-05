import * as THREE from 'three';
import { BlockType, BLOCK_DEFS, getTileUVRect } from './blocks';

export function createCloudLayer(): THREE.Group {
  const group = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.92,
  });

  const cloudPositions: [number, number, number, number][] = [
    [6, 25, 8, 1.0],
    [22, 27, 14, 1.25],
    [12, 26, 26, 0.9],
    [-4, 28, 18, 1.1],
    [30, 26, 24, 1.05],
    [18, 29, -4, 0.95],
  ];

  const mainGeo = new THREE.BoxGeometry(5.5, 1.1, 3.4);
  const puffGeo = new THREE.BoxGeometry(3.0, 0.85, 2.2);
  const tailGeo = new THREE.BoxGeometry(2.4, 0.7, 1.8);

  for (const [x, y, z, scale] of cloudPositions) {
    const cloud = new THREE.Group();
    const base = new THREE.Mesh(mainGeo, cloudMat);
    const topPuff = new THREE.Mesh(puffGeo, cloudMat);
    topPuff.position.set(0.6, 0.75, 0.1);
    const sidePuff = new THREE.Mesh(tailGeo, cloudMat);
    sidePuff.position.set(-1.8, -0.1, -0.7);
    cloud.add(base, topPuff, sidePuff);
    cloud.position.set(x, y, z);
    cloud.scale.setScalar(scale);
    group.add(cloud);
  }

  return group;
}

export function createVoxelSun(): THREE.Group {
  const sun = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 4.2, 4.2),
    new THREE.MeshBasicMaterial({ color: 0xfff3a8 })
  );
  const halo = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 5.4, 5.4),
    new THREE.MeshBasicMaterial({
      color: 0xffde6a,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    })
  );
  sun.add(core, halo);
  sun.position.set(52, 46, -26);
  return sun;
}

export function createHeldBlockRig(atlasTexture: THREE.Texture): {
  group: THREE.Group;
  updateBlock: (block: Exclude<BlockType, BlockType.Air>) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();

  // Sleeve + Forearm + Wrist + Held Voxel Block (composite 4-part procedural rig)
  const sleeveGeo = new THREE.BoxGeometry(0.16, 0.16, 0.32);
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x2b7a9b,
    roughness: 0.85,
    metalness: 0.05,
  });
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.set(0.38, -0.34, -0.44);
  sleeve.rotation.set(-0.35, -0.25, 0.12);

  const armGeo = new THREE.BoxGeometry(0.13, 0.13, 0.22);
  const armMat = new THREE.MeshStandardMaterial({
    color: 0xd9a077,
    roughness: 0.65,
    metalness: 0.02,
  });
  const arm = new THREE.Mesh(armGeo, armMat);
  arm.position.set(0.32, -0.27, -0.58);
  arm.rotation.set(-0.35, -0.25, 0.12);

  const blockGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  const blockMat = new THREE.MeshStandardMaterial({
    map: atlasTexture,
    roughness: 0.85,
    metalness: 0.05,
  });
  const heldCube = new THREE.Mesh(blockGeo, blockMat);
  heldCube.position.set(0.28, -0.18, -0.62);
  heldCube.rotation.set(0.2, 0.55, -0.1);

  const outlineGeo = new THREE.EdgesGeometry(blockGeo);
  const outlineMat = new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.45 });
  const outline = new THREE.LineSegments(outlineGeo, outlineMat);
  heldCube.add(outline);

  group.add(sleeve, arm, heldCube);

  const updateBlock = (block: Exclude<BlockType, BlockType.Air>) => {
    const def = BLOCK_DEFS[block];
    const uvAttr = blockGeo.attributes.uv as THREE.BufferAttribute;
    // BoxGeometry has 6 faces * 4 vertices = 24 UVs (+X, -X, +Y, -Y, +Z, -Z)
    const faceTiles = [
      def.sideTile,
      def.sideTile,
      def.topTile,
      def.bottomTile,
      def.sideTile,
      def.sideTile,
    ];
    for (let f = 0; f < 6; f++) {
      const { u0, v0, u1, v1 } = getTileUVRect(faceTiles[f]);
      const base = f * 4;
      uvAttr.setXY(base + 0, u0, v1);
      uvAttr.setXY(base + 1, u1, v1);
      uvAttr.setXY(base + 2, u0, v0);
      uvAttr.setXY(base + 3, u1, v0);
    }
    uvAttr.needsUpdate = true;
  };

  updateBlock(BlockType.Grass);

  const dispose = () => {
    sleeveGeo.dispose();
    sleeveMat.dispose();
    armGeo.dispose();
    armMat.dispose();
    blockGeo.dispose();
    blockMat.dispose();
    outlineGeo.dispose();
    outlineMat.dispose();
  };

  return { group, updateBlock, dispose };
}

export function playBlockSound(kind: 'break' | 'place') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'break' ? 'triangle' : 'square';
    const now = ctx.currentTime;
    if (kind === 'break') {
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.06);
    }
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Ignore audio context restriction errors
  }
}
