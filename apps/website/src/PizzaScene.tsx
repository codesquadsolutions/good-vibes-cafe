import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { story } from './store';

// CC0 four-cheese pizza from the Food Pizza Kit (pruned to one pizza). Used for the baked finish.
const MODEL_URL = '/models/pizza.glb';
const STEAM_COUNT = 40;
const BLOB_COUNT = 36;
const BASIL_COUNT = 9;

/* ---------- math helpers ---------- */
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- value noise ---------- */
function hash3(x: number, y: number, z: number) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const c = (a: number, b: number, d: number) => hash3(xi + a, yi + b, zi + d);
  const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * u;
  const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * u;
  const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * u;
  const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}
function fbm(x: number, y: number, z: number) {
  let a = 0.5, s = 0, f = 1;
  for (let i = 0; i < 4; i++) {
    s += a * vnoise(x * f, y * f, z * f);
    f *= 2.07;
    a *= 0.5;
  }
  return s;
}

function noisify(geo: THREE.BufferGeometry, amp: number, freq = 3, seed = 1) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * freq + seed, v.y * freq + seed * 0.7, v.z * freq + seed * 1.3);
    v.multiplyScalar(1 + (n - 0.5) * amp);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeMap(size: number, fn: (u: number, v: number) => [number, number, number], srgb: boolean) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = fn(x / size, y / size);
      const i = (y * size + x) * 4;
      img.data[i] = clamp(r) * 255;
      img.data[i + 1] = clamp(g) * 255;
      img.data[i + 2] = clamp(b) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function radialTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

/* ---------- dough: one mesh that morphs from a lumpy ball into a flat, floured disc ---------- */
function makeDoughMorph() {
  const geo = new THREE.SphereGeometry(1, 72, 56);
  const p = geo.attributes.position;
  const n = p.count;
  const ball = new Float32Array(n * 3);
  const disc = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i).normalize();

    // Ball: lumpy, slightly squashed dough ball
    const lump = 1 + (fbm(v.x * 2.2 + 4, v.y * 2.2, v.z * 2.2) - 0.5) * 0.35;
    ball[i * 3] = v.x * 0.55 * lump;
    ball[i * 3 + 1] = v.y * 0.5 * lump;
    ball[i * 3 + 2] = v.z * 0.55 * lump;

    // Disc: top and bottom hemispheres fold out flat, with a puffy rim
    const rr = Math.sqrt(v.x * v.x + v.z * v.z);
    const a = Math.atan2(v.z, v.x);
    const R = 0.95 * (1 + (fbm(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5, rr * 2) - 0.5) * 0.08);
    const rim = smooth(0.72, 1.0, rr);
    const h = 0.03 + 0.2 * rim * rim + (fbm(v.x * 6, v.y * 6, v.z * 6) - 0.5) * 0.01;
    disc[i * 3] = Math.cos(a) * rr * R;
    disc[i * 3 + 1] = (v.y >= 0 ? 1 : -1) * h;
    disc[i * 3 + 2] = Math.sin(a) * rr * R;

    // Colour: pale, floured centre, slightly browned rim
    const crust = smooth(0.72, 0.95, rr);
    const flour = smooth(0.5, 0.68, fbm(v.x * 14, v.y * 14 + 5, v.z * 14)) * 0.5;
    const tint = smooth(0.55, 0.8, fbm(v.x * 8, v.y * 8, v.z * 8)) * crust * 0.4;
    let R2 = 0.95 - crust * 0.08, G = 0.88 - crust * 0.2, B = 0.72 - crust * 0.3;
    R2 = R2 + (1 - R2) * flour;
    G = G + (0.99 - G) * flour;
    B = B + (0.96 - B) * flour;
    R2 = R2 * (1 - tint) + 0.8 * tint;
    G = G * (1 - tint) + 0.55 * tint;
    B = B * (1 - tint) + 0.3 * tint;
    col[i * 3] = R2;
    col[i * 3 + 1] = G;
    col[i * 3 + 2] = B;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // Start as the ball
  for (let i = 0; i < n * 3; i++) p.array[i] = ball[i];
  p.needsUpdate = true;
  geo.computeVertexNormals();
  return { geo, ball, disc };
}

/* ---------- basil leaf ---------- */
function basilGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 6, 6);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const w = Math.pow(Math.sin(Math.PI * clamp(z + 0.5)), 0.9);
    p.setX(i, x * w * 0.9);
    p.setY(i, 0.12 * x * x * 4);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- the baked model, centred and normalised to ~2 units wide ---------- */
function useBakedModel() {
  const gltf = useLoader(GLTFLoader, MODEL_URL);
  return useMemo(() => {
    const obj = gltf.scene.clone(true);
    obj.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    obj.position.sub(center);
    const wrapper = new THREE.Group();
    wrapper.add(obj);
    wrapper.scale.setScalar(2.0 / Math.max(size.x, size.z));
    return wrapper;
  }, [gltf]);
}

/* ---------- scene ---------- */
function PizzaSceneContent() {
  const { gl, scene } = useThree();

  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  const baked = useBakedModel();

  const assets = useMemo(() => {
    const sauceMap = makeMap(384, (u, v) => {
      const n = fbm(u * 10, v * 10, 4.1);
      const k = 0.85 + 0.25 * n;
      return [0.66 * k, 0.13 * k, 0.07 * k];
    }, true);
    const sauceBump = makeMap(256, (u, v) => {
      const n = fbm(u * 20, v * 20, 5);
      return [n, n, n];
    }, false);
    const cheeseBump = makeMap(256, (u, v) => {
      const n = fbm(u * 28, v * 28, 2);
      return [n, n, n];
    }, false);
    const rand = rng(7);
    const blobs = Array.from({ length: BLOB_COUNT }, () => {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 0.6;
      return {
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        threshold: rand() * 0.85,
        size: 0.07 + rand() * 0.05,
        rot: rand() * Math.PI,
      };
    });
    const basil = Array.from({ length: BASIL_COUNT }, () => {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 0.55;
      return {
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        threshold: rand() * 0.7,
        rot: rand() * Math.PI * 2,
      };
    });
    const steamSeeds = Array.from({ length: STEAM_COUNT }, (_, i) => ({
      s: i / STEAM_COUNT,
      x: (rand() - 0.5) * 0.9,
      z: (rand() - 0.5) * 0.6,
    }));
    return {
      sauceMap,
      sauceBump,
      cheeseBump,
      dough: makeDoughMorph(),
      basilGeo: basilGeometry(),
      sauceGeo: new THREE.CircleGeometry(0.74, 96).rotateX(-Math.PI / 2),
      cheeseGeo: new THREE.CircleGeometry(0.78, 96).rotateX(-Math.PI / 2),
      blobGeo: noisify(new THREE.SphereGeometry(1, 14, 10), 0.22, 2.5, 3),
      blobs,
      basil,
      steamSeeds,
      radial: radialTexture(),
    };
  }, []);

  const steam = useMemo(() => {
    const positions = new Float32Array(STEAM_COUNT * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { positions, geo };
  }, []);

  const rootRef = useRef<THREE.Group>(null!);
  const rawRef = useRef<THREE.Group>(null!);
  const bakedRef = useRef<THREE.Group>(null!);
  const doughRef = useRef<THREE.Mesh>(null!);
  const sauceRef = useRef<THREE.Mesh>(null!);
  const cheeseRef = useRef<THREE.Mesh>(null!);
  const blobRef = useRef<THREE.InstancedMesh>(null!);
  const basilRef = useRef<THREE.InstancedMesh>(null!);
  const ovenRef = useRef<THREE.Group>(null!);
  const heatRef = useRef<THREE.PointLight>(null!);
  const steamRef = useRef<THREE.Points>(null!);
  const shadowRef = useRef<THREE.Mesh>(null!);
  const smoothQ = useRef(0);
  const lastMorph = useRef(-1);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    smoothQ.current += (story.p - smoothQ.current) * Math.min(1, delta * 5);
    const q = smoothQ.current;
    const mobile = story.mobile;

    // Anchors: hero (right side), corner (dark break), mobile (top centre)
    const base = mobile ? { x: 0, y: 1.3, s: 0.72 } : { x: 1.7, y: 0, s: 1 };
    const corner = mobile ? { x: 0, y: -1.25, s: 0.42 } : { x: 1.7, y: -1.15, s: 0.55 };

    const morph = smooth(0.12, 0.26, q); // ball flattens into a disc
    const swap = smooth(0.62, 0.7, q); // raw build hands over to the baked pizza
    const oven = smooth(0.7, 0.78, q) * (1 - smooth(0.86, 0.9, q));
    const toCorner = smooth(0.87, 0.97, q);
    const bob = Math.sin(t * 1.4) * 0.05 * (1 - morph); // hero ball floats gently

    const x = base.x + (corner.x - base.x) * toCorner;
    const y = base.y + bob + (corner.y - base.y) * toCorner;
    const s = (base.s + (corner.s - base.s) * toCorner) * (1 - oven * 0.12);

    const root = rootRef.current;
    root.position.set(x, y, -oven * 0.9);
    root.scale.setScalar(s);
    // Ball tilts slightly in the hero, then lies face-up toward the camera once flattened
    const tilt = 0.2 + (1.05 - 0.2) * morph;
    root.rotation.set(tilt + state.pointer.y * 0.1, t * 0.35 + q * 3, state.pointer.x * 0.08);

    // Morph dough: ball -> disc (only rewrite vertices when the value changes)
    if (Math.abs(morph - lastMorph.current) > 1e-4) {
      lastMorph.current = morph;
      const { geo, ball, disc } = assets.dough;
      const arr = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length; i++) arr[i] = ball[i] + (disc[i] - ball[i]) * morph;
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    }

    // Raw build: dough, then sauce, then cheese, then basil
    const sauceL = smooth(0.28, 0.36, q) * (1 - swap);
    const cheeseL = smooth(0.36, 0.44, q) * (1 - swap);
    const basilL = smooth(0.42, 0.5, q) * (1 - swap);
    rawRef.current.scale.setScalar(Math.max(0.0001, 1 - swap));
    rawRef.current.visible = swap < 0.999;

    sauceRef.current.scale.set(Math.max(0.0001, sauceL), 1, Math.max(0.0001, sauceL));
    sauceRef.current.visible = sauceL > 0.002;
    cheeseRef.current.scale.set(Math.max(0.0001, cheeseL), 1, Math.max(0.0001, cheeseL));
    cheeseRef.current.visible = cheeseL > 0.002;

    assets.blobs.forEach((b, i) => {
      const e = clamp((cheeseL - b.threshold) / 0.15);
      const sx = b.size * e;
      dummy.position.set(b.x, 0.13, b.z);
      dummy.rotation.set(0, b.rot, 0);
      dummy.scale.set(sx, sx * 0.35, sx);
      dummy.updateMatrix();
      blobRef.current.setMatrixAt(i, dummy.matrix);
    });
    blobRef.current.instanceMatrix.needsUpdate = true;

    assets.basil.forEach((b, i) => {
      const e = clamp((basilL - b.threshold) / 0.2);
      const k = 0.14 * e;
      dummy.position.set(b.x, 0.17, b.z);
      dummy.rotation.set(0, b.rot, 0);
      dummy.scale.set(k, k, k);
      dummy.updateMatrix();
      basilRef.current.setMatrixAt(i, dummy.matrix);
    });
    basilRef.current.instanceMatrix.needsUpdate = true;

    // Baked pizza pops in as the raw build leaves for the oven
    bakedRef.current.scale.setScalar(Math.max(0.001, swap));

    // Oven backdrop and heat
    ovenRef.current.position.set(x, y - 0.2, -2.6);
    ovenRef.current.scale.setScalar(Math.max(0.001, oven));
    heatRef.current.position.set(x, y + 1.2, 1.5);
    heatRef.current.intensity = oven * 6 + swap * 1.5;

    // Contact shadow: sits under the floating ball, then tightens under the flat pizza
    const lift = (1 - morph) * 0.45;
    shadowRef.current.position.set(x + 0.12, y - 0.45 - lift, -0.35);
    shadowRef.current.scale.setScalar(s * (1.3 - (1 - morph) * 0.5));
    (shadowRef.current.material as THREE.MeshBasicMaterial).opacity =
      (0.22 + (1 - morph) * 0.04) * (1 - toCorner * 0.5);

    // Steam rises while it bakes
    const bake = swap * (1 - toCorner);
    (steamRef.current.material as THREE.PointsMaterial).opacity = bake * 0.45;
    assets.steamSeeds.forEach((sd, i) => {
      const tt = (t * 0.25 + sd.s) % 1;
      steam.positions[i * 3] = x + sd.x * (1 + tt * 0.5);
      steam.positions[i * 3 + 1] = y + 0.3 + tt * 1.8;
      steam.positions[i * 3 + 2] = sd.z;
    });
    steam.geo.attributes.position.needsUpdate = true;
  });

  return (
    <>
      <ambientLight intensity={0.15} />
      <directionalLight
        position={[2.5, 5, 4]}
        intensity={1.7}
        color="#fff1dc"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-2.5}
        shadow-camera-right={2.5}
        shadow-camera-top={2.5}
        shadow-camera-bottom={-2.5}
        shadow-camera-near={0.5}
        shadow-camera-far={15}
        shadow-bias={-0.0005}
      />
      <pointLight ref={heatRef} color="#ff9a4a" intensity={0} distance={9} />

      {/* Contact shadow */}
      <mesh ref={shadowRef} position={[0, -0.4, -0.35]}>
        <planeGeometry args={[2.6, 2.6]} />
        <meshBasicMaterial map={assets.radial} color="#4a2c12" transparent opacity={0.3} depthWrite={false} />
      </mesh>

      {/* Oven backdrop */}
      <group ref={ovenRef} scale={0.001}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[3.2, 1.8, 1.6]} />
          <meshStandardMaterial color="#8E4A33" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0, 0.81]}>
          <planeGeometry args={[2.4, 1.1]} />
          <meshBasicMaterial color="#FF7A2E" />
        </mesh>
      </group>

      <group ref={rootRef}>
        {/* Raw build: dough ball -> disc, sauce, cheese, basil */}
        <group ref={rawRef}>
          <mesh ref={doughRef} geometry={assets.dough.geo} castShadow receiveShadow>
            <meshPhysicalMaterial vertexColors roughness={0.9} sheen={0.2} sheenColor="#fff2d0" />
          </mesh>
          <mesh ref={sauceRef} geometry={assets.sauceGeo} position={[0, 0.1, 0]} receiveShadow>
            <meshPhysicalMaterial
              map={assets.sauceMap}
              bumpMap={assets.sauceBump}
              bumpScale={0.6}
              roughness={0.32}
              clearcoat={0.5}
              clearcoatRoughness={0.25}
            />
          </mesh>
          <mesh ref={cheeseRef} geometry={assets.cheeseGeo} position={[0, 0.115, 0]} receiveShadow>
            <meshPhysicalMaterial color="#FFF6D6" bumpMap={assets.cheeseBump} bumpScale={1.2} roughness={0.42} sheen={0.3} sheenColor="#fff1c0" />
          </mesh>
          <instancedMesh ref={blobRef} args={[assets.blobGeo, undefined, BLOB_COUNT]} castShadow receiveShadow>
            <meshPhysicalMaterial color="#FFFBEF" roughness={0.3} clearcoat={0.3} sheen={0.5} sheenColor="#ffffff" />
          </instancedMesh>
          <instancedMesh ref={basilRef} args={[assets.basilGeo, undefined, BASIL_COUNT]} castShadow receiveShadow>
            <meshStandardMaterial color="#2E7D32" roughness={0.5} side={THREE.DoubleSide} />
          </instancedMesh>
        </group>

        {/* Baked finish */}
        <group ref={bakedRef} scale={0.001}>
          <primitive object={baked} />
        </group>
      </group>

      {/* Steam */}
      <points ref={steamRef} geometry={steam.geo}>
        <pointsMaterial
          map={assets.radial}
          color="#ffffff"
          size={0.45}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
        />
      </points>
    </>
  );
}

export default function PizzaScene() {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [0, 0.4, 6.5], fov: 38 }}
      gl={{ alpha: true, antialias: true, toneMapping: THREE.NeutralToneMapping }}
    >
      <Suspense fallback={null}>
        <PizzaSceneContent />
      </Suspense>
    </Canvas>
  );
}
