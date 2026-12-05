import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BlockType,
  BLOCK_DEFS,
  HOTBAR_BLOCKS,
  createBlockAtlasTexture,
} from './voxel/blocks';
import {
  WORLD_X,
  WORLD_Z,
  VoxelWorld,
  buildWorldGeometry,
  generateVoxelWorld,
  getBlock,
  inBounds,
  playerCollides,
  raycastVoxel,
  setBlock,
} from './voxel/world';
import {
  createCloudLayer,
  createHeldBlockRig,
  createVoxelSun,
  playBlockSound,
} from './voxel/environment';

interface PlayerState {
  x: number;
  y: number;
  z: number;
  velY: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
}

interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  lookLeft: boolean;
  lookRight: boolean;
  lookUp: boolean;
  lookDown: boolean;
  jump: boolean;
}

const PAUSE_OPTIONS = ['Resume', 'Reset World'] as const;

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const worldRef = useRef<VoxelWorld | null>(null);
  const worldMeshRef = useRef<THREE.Mesh | null>(null);
  const rebuildWorldMeshRef = useRef<() => void>(() => {});
  const updateHeldBlockRef = useRef<(b: Exclude<BlockType, BlockType.Air>) => void>(() => {});
  const swingTimerRef = useRef(0);

  const playerRef = useRef<PlayerState>({
    x: 15.5,
    y: 7.0,
    z: 15.5,
    velY: 0,
    yaw: 0.6,
    pitch: -0.18,
    grounded: false,
  });

  const inputRef = useRef<InputState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    lookLeft: false,
    lookRight: false,
    lookUp: false,
    lookDown: false,
    jump: false,
  });

  const [selectedBlock, setSelectedBlock] = useState<Exclude<BlockType, BlockType.Air>>(BlockType.Grass);
  const selectedBlockRef = useRef(selectedBlock);
  useEffect(() => {
    selectedBlockRef.current = selectedBlock;
    updateHeldBlockRef.current(selectedBlock);
  }, [selectedBlock]);

  const [isPaused, setIsPaused] = useState(false);
  const [pauseSelection, setPauseSelection] = useState(0);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [hud, setHud] = useState({ x: 15, y: 7, z: 15, target: '' });

  const isPausedRef = useRef(isPaused);
  const pauseSelectionRef = useRef(pauseSelection);

  useEffect(() => {
    isPausedRef.current = isPaused;
    if (isPaused && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [isPaused]);

  useEffect(() => {
    pauseSelectionRef.current = pauseSelection;
  }, [pauseSelection]);

  const resetWorld = useCallback(() => {
    const generated = generateVoxelWorld();
    worldRef.current = generated.world;
    playerRef.current = {
      x: generated.spawnX,
      y: generated.spawnY,
      z: generated.spawnZ,
      velY: 0,
      yaw: 0.6,
      pitch: -0.18,
      grounded: false,
    };
    rebuildWorldMeshRef.current();
    setIsPaused(false);
    setPauseSelection(0);
  }, []);

  const confirmPauseOption = useCallback(
    (index: number) => {
      if (index === 0) {
        setIsPaused(false);
      } else {
        resetWorld();
      }
    },
    [resetWorld]
  );

  const performBlockAction = useCallback((action: 'break' | 'place') => {
    const world = worldRef.current;
    if (!world || isPausedRef.current) return;

    const p = playerRef.current;
    const cp = Math.cos(p.pitch);
    const dirX = Math.sin(p.yaw) * cp;
    const dirY = Math.sin(p.pitch);
    const dirZ = -Math.cos(p.yaw) * cp;

    const hit = raycastVoxel(world, p.x, p.y + 1.52, p.z, dirX, dirY, dirZ, 6.0);
    if (!hit) return;

    swingTimerRef.current = 0.22;

    if (action === 'break') {
      if (hit.hitY <= 0) return; // Protect bedrock layer
      setBlock(world, hit.hitX, hit.hitY, hit.hitZ, BlockType.Air);
      rebuildWorldMeshRef.current();
      playBlockSound('break');
    } else {
      if (!inBounds(hit.placeX, hit.placeY, hit.placeZ)) return;
      if (getBlock(world, hit.placeX, hit.placeY, hit.placeZ) !== BlockType.Air) return;
      setBlock(world, hit.placeX, hit.placeY, hit.placeZ, selectedBlockRef.current);
      if (playerCollides(world, p.x, p.y, p.z)) {
        setBlock(world, hit.placeX, hit.placeY, hit.placeZ, BlockType.Air);
        return;
      }
      rebuildWorldMeshRef.current();
      playBlockSound('place');
    }
  }, []);

  // Keyboard & hotbar input bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat && (e.key === 'Escape' || e.key === 'p' || e.key === 'P' || e.key === '+')) {
        return;
      }

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P' || e.key === '+' || e.key === '=') {
        e.preventDefault();
        setIsPaused((prev) => {
          const next = !prev;
          if (next) setPauseSelection(0);
          return next;
        });
        return;
      }

      if (e.key === 'h' || e.key === 'H') {
        setControlsCollapsed((prev) => !prev);
        return;
      }

      if (isPausedRef.current) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'w' || e.key === 'W' || e.key === 's' || e.key === 'S') {
          e.preventDefault();
          setPauseSelection((prev) => (prev === 0 ? 1 : 0));
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          confirmPauseOption(pauseSelectionRef.current);
          return;
        }
        return;
      }

      if (e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) - 1;
        if (HOTBAR_BLOCKS[idx] !== undefined) {
          setSelectedBlock(HOTBAR_BLOCKS[idx]);
        }
        return;
      }

      switch (e.key) {
        case 'w':
        case 'W':
          inputRef.current.forward = true;
          break;
        case 's':
        case 'S':
          inputRef.current.backward = true;
          break;
        case 'a':
        case 'A':
          inputRef.current.left = true;
          break;
        case 'd':
        case 'D':
          inputRef.current.right = true;
          break;
        case 'ArrowLeft':
          e.preventDefault();
          inputRef.current.lookLeft = true;
          break;
        case 'ArrowRight':
          e.preventDefault();
          inputRef.current.lookRight = true;
          break;
        case 'ArrowUp':
          e.preventDefault();
          inputRef.current.lookUp = true;
          break;
        case 'ArrowDown':
          e.preventDefault();
          inputRef.current.lookDown = true;
          break;
        case ' ':
          e.preventDefault();
          inputRef.current.jump = true;
          break;
        case 'q':
        case 'Q':
          performBlockAction('break');
          break;
        case 'e':
        case 'E':
          performBlockAction('place');
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'w':
        case 'W':
          inputRef.current.forward = false;
          break;
        case 's':
        case 'S':
          inputRef.current.backward = false;
          break;
        case 'a':
        case 'A':
          inputRef.current.left = false;
          break;
        case 'd':
        case 'D':
          inputRef.current.right = false;
          break;
        case 'ArrowLeft':
          inputRef.current.lookLeft = false;
          break;
        case 'ArrowRight':
          inputRef.current.lookRight = false;
          break;
        case 'ArrowUp':
          inputRef.current.lookUp = false;
          break;
        case 'ArrowDown':
          inputRef.current.lookDown = false;
          break;
        case ' ':
          inputRef.current.jump = false;
          break;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (isPausedRef.current) return;
      const curIdx = HOTBAR_BLOCKS.indexOf(selectedBlockRef.current);
      const step = e.deltaY > 0 ? 1 : -1;
      const nextIdx = (curIdx + step + HOTBAR_BLOCKS.length) % HOTBAR_BLOCKS.length;
      setSelectedBlock(HOTBAR_BLOCKS[nextIdx]);
    };

    const onBlur = () => {
      inputRef.current = {
        forward: false,
        backward: false,
        left: false,
        right: false,
        lookLeft: false,
        lookRight: false,
        lookUp: false,
        lookDown: false,
        jump: false,
      };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', onBlur);
    };
  }, [confirmPauseOption, performBlockAction]);

  // Main Three.js Scene & Voxel Game Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x87ceeb);
    scene.background = skyColor;
    scene.fog = new THREE.Fog(0x87ceeb, 26, 72);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      68,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      140
    );
    scene.add(camera);

    // Warm/cool outdoor daylight rig
    const hemiLight = new THREE.HemisphereLight(0xcbeaff, 0x5c4738, 0.72);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff5d6, 1.35);
    sunLight.position.set(36, 48, 20);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 110;
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 28;
    sunLight.shadow.camera.bottom = -28;
    sunLight.shadow.bias = -0.0008;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    // Distant bedrock horizon skirt so outdoor terrain never floats in an abrupt box void
    const horizonGeo = new THREE.PlaneGeometry(240, 240);
    const horizonMat = new THREE.MeshStandardMaterial({
      color: 0x4b8f3b,
      roughness: 0.95,
      metalness: 0.0,
    });
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.rotation.x = -Math.PI / 2;
    horizon.position.set(WORLD_X / 2, 0.02, WORLD_Z / 2);
    horizon.receiveShadow = true;
    scene.add(horizon);

    const atlasTexture = createBlockAtlasTexture(renderer.capabilities.getMaxAnisotropy());
    const worldMaterial = new THREE.MeshStandardMaterial({
      map: atlasTexture,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
    });

    const generated = generateVoxelWorld();
    worldRef.current = generated.world;
    playerRef.current = {
      x: generated.spawnX,
      y: generated.spawnY,
      z: generated.spawnZ,
      velY: 0,
      yaw: 0.6,
      pitch: -0.18,
      grounded: false,
    };

    const worldMesh = new THREE.Mesh(buildWorldGeometry(generated.world), worldMaterial);
    worldMesh.castShadow = true;
    worldMesh.receiveShadow = true;
    scene.add(worldMesh);
    worldMeshRef.current = worldMesh;

    rebuildWorldMeshRef.current = () => {
      if (!worldRef.current || !worldMeshRef.current) return;
      const oldGeo = worldMeshRef.current.geometry;
      worldMeshRef.current.geometry = buildWorldGeometry(worldRef.current);
      oldGeo.dispose();
    };

    // Target wireframe highlight box
    const highlightGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008));
    const highlightMat = new THREE.LineBasicMaterial({ color: 0x0f172a });
    const highlightBox = new THREE.LineSegments(highlightGeo, highlightMat);
    highlightBox.visible = false;
    scene.add(highlightBox);

    // Sky clouds & sun
    const clouds = createCloudLayer();
    scene.add(clouds);
    const sun = createVoxelSun();
    scene.add(sun);

    // First-person held block & arm attached to camera
    const heldRig = createHeldBlockRig(atlasTexture);
    camera.add(heldRig.group);
    updateHeldBlockRef.current = heldRig.updateBlock;
    heldRig.updateBlock(selectedBlockRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Mouse look (Pointer Lock + click-drag fallback) & left/right click block edit
    const canvas = renderer.domElement;
    let isDragging = false;
    let movedDuringDrag = false;
    let lastMouseX = 0;
    let lastMouseY = 0;

    const onPointerLockChange = () => {
      setIsPointerLocked(document.pointerLockElement === canvas);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (isPausedRef.current) return;
      if (document.pointerLockElement === canvas) {
        if (e.button === 0) performBlockAction(e.shiftKey ? 'place' : 'break');
        else if (e.button === 2) performBlockAction('place');
        return;
      }
      isDragging = true;
      movedDuringDrag = false;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (isPausedRef.current) return;
      const p = playerRef.current;
      if (document.pointerLockElement === canvas) {
        p.yaw += e.movementX * 0.0024;
        p.pitch = THREE.MathUtils.clamp(p.pitch - e.movementY * 0.0024, -1.42, 1.42);
      } else if (isDragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) movedDuringDrag = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        p.yaw += dx * 0.0045;
        p.pitch = THREE.MathUtils.clamp(p.pitch - dy * 0.0045, -1.42, 1.42);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (isPausedRef.current) {
        isDragging = false;
        return;
      }
      if (document.pointerLockElement !== canvas && isDragging && !movedDuringDrag) {
        if (e.button === 0) {
          performBlockAction(e.shiftKey ? 'place' : 'break');
          canvas.requestPointerLock?.();
        } else if (e.button === 2) {
          performBlockAction('place');
        }
      }
      isDragging = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('contextmenu', onContextMenu);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    const _lookTarget = new THREE.Vector3();
    let frameId = 0;
    let hudTick = 0;
    let walkBob = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const stepPhysics = (dt: number) => {
      const world = worldRef.current;
      if (!world || isPausedRef.current) return;

      const p = playerRef.current;
      const input = inputRef.current;

      const rotSpeed = 2.1 * dt;
      if (input.lookLeft) p.yaw -= rotSpeed;
      if (input.lookRight) p.yaw += rotSpeed;
      if (input.lookUp) p.pitch = Math.min(1.42, p.pitch + rotSpeed * 0.8);
      if (input.lookDown) p.pitch = Math.max(-1.42, p.pitch - rotSpeed * 0.8);

      const moveForward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
      const moveStrafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);

      const fwdX = Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw);
      const rightZ = Math.sin(p.yaw);

      let mx = fwdX * moveForward + rightX * moveStrafe;
      let mz = fwdZ * moveForward + rightZ * moveStrafe;
      const len = Math.hypot(mx, mz);
      if (len > 0.001) {
        const speed = 5.4 * dt;
        mx = (mx / len) * speed;
        mz = (mz / len) * speed;
        walkBob += dt * 10;

        if (!playerCollides(world, p.x + mx, p.y, p.z)) {
          p.x += mx;
        }
        if (!playerCollides(world, p.x, p.y, p.z + mz)) {
          p.z += mz;
        }
      }

      if (input.jump && p.grounded) {
        p.velY = 8.4;
        p.grounded = false;
      }

      p.velY = Math.max(-22, p.velY - 24 * dt);
      const dy = p.velY * dt;

      if (!playerCollides(world, p.x, p.y + dy, p.z)) {
        p.y += dy;
        p.grounded = false;
      } else {
        if (dy < 0) p.grounded = true;
        p.velY = 0;
      }

      if (swingTimerRef.current > 0) {
        swingTimerRef.current = Math.max(0, swingTimerRef.current - dt);
      }
    };

    const tick = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      stepPhysics(dt);

      // Gentle cloud drift
      clouds.children.forEach((c, idx) => {
        c.position.x += dt * (0.45 + idx * 0.06);
        if (c.position.x > 46) c.position.x = -14;
      });

      const p = playerRef.current;
      const cp = Math.cos(p.pitch);
      const dirX = Math.sin(p.yaw) * cp;
      const dirY = Math.sin(p.pitch);
      const dirZ = -Math.cos(p.yaw) * cp;

      camera.position.set(p.x, p.y + 1.52, p.z);
      _lookTarget.set(p.x + dirX, p.y + 1.52 + dirY, p.z + dirZ);
      camera.lookAt(_lookTarget);

      // Animate held block swing & walk bob
      const swingProgress = swingTimerRef.current / 0.22;
      const swingOffset = Math.sin(swingProgress * Math.PI) * 0.22;
      heldRig.group.position.set(
        Math.cos(walkBob) * 0.012,
        Math.abs(Math.sin(walkBob)) * -0.015 - swingOffset * 0.25,
        -swingOffset * 0.35
      );
      heldRig.group.rotation.x = -swingOffset * 1.4;

      // Update target outline box
      let targetLabel = '';
      if (worldRef.current) {
        const hit = raycastVoxel(worldRef.current, p.x, p.y + 1.52, p.z, dirX, dirY, dirZ, 6.0);
        if (hit) {
          highlightBox.visible = true;
          highlightBox.position.set(hit.hitX + 0.5, hit.hitY + 0.5, hit.hitZ + 0.5);
          const b = getBlock(worldRef.current, hit.hitX, hit.hitY, hit.hitZ);
          if (b !== BlockType.Air) {
            targetLabel = BLOCK_DEFS[b].name;
          }
        } else {
          highlightBox.visible = false;
        }
      }

      renderer.render(scene, camera);

      hudTick++;
      if (hudTick % 6 === 0) {
        setHud({
          x: Math.floor(p.x),
          y: Math.floor(p.y),
          z: Math.floor(p.z),
          target: targetLabel,
        });
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);
      horizonGeo.dispose();
      horizonMat.dispose();
      worldMeshRef.current?.geometry.dispose();
      worldMaterial.dispose();
      atlasTexture.dispose();
      highlightGeo.dispose();
      highlightMat.dispose();
      heldRig.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [performBlockAction]);

  const holdInput = (field: keyof InputState, active: boolean) => {
    inputRef.current[field] = active;
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Top-left compact HUD */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          padding: '8px 12px',
          borderRadius: 8,
          background: 'rgba(15, 23, 42, 0.78)',
          color: '#f8fafc',
          fontSize: 13,
          lineHeight: 1.45,
          pointerEvents: 'none',
          fontVariantNumeric: 'tabular-nums',
          border: '1px solid rgba(255,255,255,0.14)',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 14 }}>rhino_wii</div>
        <div style={{ color: '#cbd5e1', fontSize: 12 }}>
          XYZ: {hud.x}, {hud.y}, {hud.z}
          {hud.target ? ` · Target: ${hud.target}` : ''}
        </div>
      </div>

      {/* Top-right Pause Button */}
      <button
        type="button"
        onClick={() =>
          setIsPaused((prev) => {
            const next = !prev;
            if (next) setPauseSelection(0);
            return next;
          })
        }
        style={{
          position: 'absolute',
          top: 16,
          right: 16,
          padding: '8px 14px',
          borderRadius: 8,
          border: '1px solid rgba(255,255,255,0.2)',
          background: 'rgba(15, 23, 42, 0.8)',
          color: '#f8fafc',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        {isPaused ? 'Resume (Esc)' : 'Pause (+ / Esc)'}
      </button>

      {/* Center Crosshair */}
      {!isPaused && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            width: 18,
            height: 18,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 8,
              top: 0,
              width: 2,
              height: 18,
              background: 'rgba(255, 255, 255, 0.9)',
              boxShadow: '0 0 2px rgba(0,0,0,0.8)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 8,
              width: 18,
              height: 2,
              background: 'rgba(255, 255, 255, 0.9)',
              boxShadow: '0 0 2px rgba(0,0,0,0.8)',
            }}
          />
        </div>
      )}

      {/* Collapsible Bottom Hotbar & Touch/Controls Dock */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          maxWidth: 'min(940px, 94vw)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        <button
          type="button"
          onClick={() => setControlsCollapsed((prev) => !prev)}
          style={{
            pointerEvents: 'auto',
            padding: '4px 12px',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.18)',
            background: 'rgba(15, 23, 42, 0.8)',
            color: '#e2e8f0',
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {controlsCollapsed ? '▴ Show Controls (H)' : '▾ Hide Controls (H)'}
        </button>

        {/* 7-Slot Block Hotbar */}
        <div
          style={{
            pointerEvents: 'auto',
            display: 'flex',
            gap: 6,
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(15, 23, 42, 0.84)',
            border: '1px solid rgba(255,255,255,0.18)',
          }}
        >
          {HOTBAR_BLOCKS.map((blockId, index) => {
            const def = BLOCK_DEFS[blockId];
            const active = selectedBlock === blockId;
            return (
              <button
                key={blockId}
                type="button"
                onClick={() => setSelectedBlock(blockId)}
                title={`${index + 1}: ${def.name}`}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 6,
                  border: active ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                  background: active ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                  cursor: 'pointer',
                  padding: 0,
                  position: 'relative',
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 3,
                    background: def.swatch,
                    border: '1px solid rgba(0,0,0,0.45)',
                    display: 'block',
                  }}
                />
                <span style={{ fontSize: 10, color: '#e2e8f0', fontWeight: 600 }}>
                  {index + 1}
                </span>
              </button>
            );
          })}
        </div>

        {!controlsCollapsed && (
          <div
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 12,
              padding: '8px 14px',
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.82)',
              border: '1px solid rgba(255,255,255,0.15)',
              color: '#e2e8f0',
              fontSize: 12,
            }}
          >
            <div>
              <strong>Move:</strong> WASD · <strong>Look:</strong> {isPointerLocked ? 'Mouse (Esc frees)' : 'Drag / Arrows'} ·{' '}
              <strong>Jump:</strong> Space · <strong>Break / Place:</strong> Left / Right Click (or Q / E) ·{' '}
              <strong>Blocks:</strong> 1–7
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onPointerDown={() => holdInput('forward', true)}
                onPointerUp={() => holdInput('forward', false)}
                onPointerLeave={() => holdInput('forward', false)}
                style={touchBtnStyle}
              >
                W
              </button>
              <button
                type="button"
                onPointerDown={() => holdInput('jump', true)}
                onPointerUp={() => holdInput('jump', false)}
                onPointerLeave={() => holdInput('jump', false)}
                style={touchBtnStyle}
              >
                Jump
              </button>
              <button
                type="button"
                onClick={() => performBlockAction('break')}
                style={touchBtnStyle}
              >
                Break (B)
              </button>
              <button
                type="button"
                onClick={() => performBlockAction('place')}
                style={touchBtnStyle}
              >
                Place (A)
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pause Menu Overlay */}
      {isPaused && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.62)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 280,
              padding: 24,
              borderRadius: 12,
              background: '#0f172a',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#f8fafc',
              boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
              textAlign: 'center',
            }}
          >
            <h2 style={{ margin: '0 0 16px', fontSize: 20, fontWeight: 700 }}>Paused</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {PAUSE_OPTIONS.map((label, idx) => {
                const selected = pauseSelection === idx;
                return (
                  <button
                    key={label}
                    type="button"
                    onMouseEnter={() => setPauseSelection(idx)}
                    onClick={() => confirmPauseOption(idx)}
                    style={{
                      padding: '10px 16px',
                      borderRadius: 8,
                      border: selected ? '2px solid #38bdf8' : '1px solid rgba(255,255,255,0.15)',
                      background: selected ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.05)',
                      color: '#f8fafc',
                      fontSize: 15,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {selected ? `> ${label}` : label}
                  </button>
                );
              })}
            </div>
            <p style={{ margin: '14px 0 0', fontSize: 12, color: '#94a3b8' }}>
              &uarr;/&darr; to select &middot; Enter/Space to confirm
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const touchBtnStyle: React.CSSProperties = {
  padding: '5px 10px',
  borderRadius: 6,
  border: '1px solid rgba(255,255,255,0.22)',
  background: 'rgba(30, 41, 59, 0.9)',
  color: '#f8fafc',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  touchAction: 'none',
};
