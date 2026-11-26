import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface CarState {
  x: number;
  z: number;
  angle: number; // degrees, matching carAngle in source/main.cpp
  speed: number;
}

interface InputState {
  accelerate: boolean; // WPAD_BUTTON_2
  brake: boolean;      // WPAD_BUTTON_1
  left: boolean;       // WPAD_BUTTON_LEFT
  right: boolean;      // WPAD_BUTTON_RIGHT
}

const PAUSE_OPTIONS = ['Resume', 'Reset Car'] as const;

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const carRef = useRef<CarState>({
    x: 0,
    z: 0,
    angle: 0,
    speed: 0,
  });

  const inputRef = useRef<InputState>({
    accelerate: false,
    brake: false,
    left: false,
    right: false,
  });

  const [isPaused, setIsPaused] = useState(false);
  const [pauseSelection, setPauseSelection] = useState(0);
  const [hud, setHud] = useState<CarState>({ x: 0, z: 0, angle: 0, speed: 0 });

  const isPausedRef = useRef(isPaused);
  const pauseSelectionRef = useRef(pauseSelection);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    pauseSelectionRef.current = pauseSelection;
  }, [pauseSelection]);

  const resetCar = useCallback(() => {
    carRef.current = { x: 0, z: 0, angle: 0, speed: 0 };
    setIsPaused(false);
    setPauseSelection(0);
    setHud({ x: 0, z: 0, angle: 0, speed: 0 });
  }, []);

  const confirmPauseOption = useCallback(
    (index: number) => {
      if (index === 0) {
        setIsPaused(false);
      } else {
        resetCar();
      }
    },
    [resetCar]
  );

  // Keyboard & Wii Remote equivalent input bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat && (e.key === 'Escape' || e.key === 'p' || e.key === 'P' || e.key === '+')) {
        return;
      }

      // Toggle pause: '+' (WPAD_BUTTON_PLUS), P, or Escape
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P' || e.key === '+' || e.key === '=') {
        e.preventDefault();
        setIsPaused((prev) => {
          const next = !prev;
          if (next) setPauseSelection(0);
          return next;
        });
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
      }

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
        case '2':
          inputRef.current.accelerate = true;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
        case '1':
          inputRef.current.brake = true;
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          inputRef.current.left = true;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          inputRef.current.right = true;
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
        case '2':
          inputRef.current.accelerate = false;
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
        case '1':
          inputRef.current.brake = false;
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          inputRef.current.left = false;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          inputRef.current.right = false;
          break;
      }
    };

    const onBlur = () => {
      inputRef.current = {
        accelerate: false,
        brake: false,
        left: false,
        right: false,
      };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [confirmPauseOption]);

  // Three.js scene replicating source/main.cpp GX pipeline
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    // GXColor background = { 135, 206, 235, 255 } (Sky Blue)
    scene.background = new THREE.Color('rgb(135, 206, 235)');

    // guPerspective(perspective, 60.0f, w / h, 0.1f, 300.0f)
    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      300
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    // Subtle lighting + ambient so 3D faces are distinguishable while preserving exact colors
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.78);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.45);
    dirLight.position.set(30, 60, 40);
    scene.add(dirLight);

    // drawTrackPlane(): -200..200 at y = -0.1, rgb(40, 140, 40)
    const planeGeo = new THREE.PlaneGeometry(400, 400);
    const planeMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color('rgb(40, 140, 40)'),
      side: THREE.DoubleSide,
    });
    const ground = new THREE.Mesh(planeGeo, planeMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.1;
    scene.add(ground);

    // Subtle grid lines over the 400x400 track plane so movement speed is perceptible
    const gridHelper = new THREE.GridHelper(400, 40, 0x1e6b1e, 0x247824);
    gridHelper.position.y = -0.09;
    scene.add(gridHelper);

    // drawCube(carX, 1.0f, carZ, 1.2f, 0.6f, 2.0f, 220, 30, 30)
    // Half-extents (1.2, 0.6, 2.0) => full size (2.4, 1.2, 4.0)
    const carGeo = new THREE.BoxGeometry(2.4, 1.2, 4.0);
    const carMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color('rgb(220, 30, 30)'),
    });
    const carMesh = new THREE.Mesh(carGeo, carMat);
    carMesh.position.set(0, 1.0, 0);

    const carEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(carGeo),
      new THREE.LineBasicMaterial({ color: 0x7a0c0c })
    );
    carMesh.add(carEdges);
    scene.add(carMesh);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Fixed 60Hz timestep matching Wii VIDEO_WaitVSync loop
    const STEP_MS = 1000 / 60;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTick = 0;
    let animId = 0;

    const updatePhysicsStep = () => {
      if (isPausedRef.current) return;

      const car = carRef.current;
      const input = inputRef.current;

      if (input.accelerate) {
        car.speed += 0.02;
        if (car.speed > 1.2) car.speed = 1.2;
      } else if (input.brake) {
        car.speed -= 0.015;
        if (car.speed < -0.4) car.speed = -0.4;
      } else {
        car.speed *= 0.95;
        if (Math.abs(car.speed) < 0.0005) car.speed = 0;
      }

      if (input.left) {
        car.angle += 2.5;
      }
      if (input.right) {
        car.angle -= 2.5;
      }

      const rad = car.angle * (Math.PI / 180);
      car.x += Math.sin(rad) * car.speed;
      car.z += Math.cos(rad) * car.speed;

      // Clamp to ground plane bounds (-200..200)
      car.x = Math.max(-198, Math.min(198, car.x));
      car.z = Math.max(-198, Math.min(198, car.z));
    };

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);

      const delta = Math.min(now - lastTime, 100);
      lastTime = now;
      accumulator += delta;

      while (accumulator >= STEP_MS) {
        updatePhysicsStep();
        accumulator -= STEP_MS;
      }

      const car = carRef.current;
      const rad = car.angle * (Math.PI / 180);

      carMesh.position.set(car.x, 1.0, car.z);
      carMesh.rotation.y = rad;

      // Chase camera matching guLookAt in source/main.cpp
      camera.position.set(
        car.x - Math.sin(rad) * 12.0,
        5.0,
        car.z - Math.cos(rad) * 12.0
      );
      camera.lookAt(car.x, 1.0, car.z);

      renderer.render(scene, camera);

      hudTick++;
      if (hudTick % 4 === 0) {
        setHud({ ...car });
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      planeGeo.dispose();
      planeMat.dispose();
      carGeo.dispose();
      carMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const holdButton = (field: keyof InputState, pressed: boolean) => {
    inputRef.current[field] = pressed;
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Top-left telemetry / title HUD */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          padding: '10px 14px',
          borderRadius: 8,
          background: 'rgba(15, 23, 42, 0.72)',
          color: '#f8fafc',
          fontSize: 13,
          lineHeight: 1.5,
          backdropFilter: 'blur(6px)',
          pointerEvents: 'none',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>rhino_wii</div>
        <div>Speed: {(hud.speed * 100).toFixed(0)}</div>
        <div>
          Pos: ({hud.x.toFixed(1)}, {hud.z.toFixed(1)}) &middot; Heading: {(((hud.angle % 360) + 360) % 360).toFixed(0)}&deg;
        </div>
      </div>

      {/* Top-right Pause button (+ / Esc) */}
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
          border: '1px solid rgba(255,255,255,0.25)',
          background: 'rgba(15, 23, 42, 0.75)',
          color: '#f8fafc',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
          backdropFilter: 'blur(6px)',
        }}
      >
        {isPaused ? 'Resume (Esc)' : 'Pause (+ / Esc)'}
      </button>

      {/* Bottom controls legend & touch/mouse Wii Remote buttons */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          right: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          pointerEvents: 'none',
          gap: 12,
        }}
      >
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.72)',
            color: '#e2e8f0',
            fontSize: 12,
            lineHeight: 1.5,
            backdropFilter: 'blur(6px)',
          }}
        >
          <div>
            <strong>Drive:</strong> W / &uarr; / 2 &nbsp;&middot;&nbsp; <strong>Brake/Rev:</strong> S / &darr; / 1
          </div>
          <div>
            <strong>Steer:</strong> A / D or &larr; / &rarr; &nbsp;&middot;&nbsp; <strong>Pause:</strong> + / P / Esc
          </div>
        </div>

        {/* Touch / Mouse Wii Remote controls */}
        <div
          style={{
            display: 'flex',
            gap: 12,
            pointerEvents: 'auto',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onPointerDown={() => holdButton('left', true)}
              onPointerUp={() => holdButton('left', false)}
              onPointerLeave={() => holdButton('left', false)}
              onPointerCancel={() => holdButton('left', false)}
              style={controlButtonStyle}
              aria-label="Steer Left"
            >
              &larr;
            </button>
            <button
              type="button"
              onPointerDown={() => holdButton('right', true)}
              onPointerUp={() => holdButton('right', false)}
              onPointerLeave={() => holdButton('right', false)}
              onPointerCancel={() => holdButton('right', false)}
              style={controlButtonStyle}
              aria-label="Steer Right"
            >
              &rarr;
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onPointerDown={() => holdButton('brake', true)}
              onPointerUp={() => holdButton('brake', false)}
              onPointerLeave={() => holdButton('brake', false)}
              onPointerCancel={() => holdButton('brake', false)}
              style={controlButtonStyle}
              aria-label="Brake or Reverse (Wii Button 1)"
            >
              1
            </button>
            <button
              type="button"
              onPointerDown={() => holdButton('accelerate', true)}
              onPointerUp={() => holdButton('accelerate', false)}
              onPointerLeave={() => holdButton('accelerate', false)}
              onPointerCancel={() => holdButton('accelerate', false)}
              style={controlButtonStyle}
              aria-label="Accelerate (Wii Button 2)"
            >
              2
            </button>
          </div>
        </div>
      </div>

      {/* Pause Menu Overlay matching isPaused & pauseSelection in source/main.cpp */}
      {isPaused && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backdropFilter: 'blur(4px)',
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

const controlButtonStyle: React.CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.25)',
  background: 'rgba(15, 23, 42, 0.78)',
  color: '#f8fafc',
  fontSize: 16,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backdropFilter: 'blur(6px)',
  touchAction: 'none',
};
