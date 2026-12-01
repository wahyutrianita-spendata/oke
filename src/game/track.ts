import * as THREE from 'three';

export const TRACK_HALF_WIDTH = 11.0;
export const BARRIER_HALF_WIDTH = 11.4;
export const CHECKPOINT_COUNT = 12;

export interface TrackSample {
  t: number;
  x: number;
  z: number;
  tx: number; // unit forward tangent X
  tz: number; // unit forward tangent Z
  rx: number; // unit right normal X
  rz: number; // unit right normal Z
  heading: number; // Math.atan2(tx, tz)
  dist: number;
}

export interface TurboPad {
  id: number;
  t: number;
  x: number;
  z: number;
  heading: number;
  radius: number;
  mesh: THREE.Mesh;
}

export interface NearestTrackResult {
  sampleIndex: number;
  t: number;
  lateral: number; // signed distance to right (+ = right, - = left)
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  px: number;
  pz: number;
  heading: number;
}

export interface TrackData {
  group: THREE.Group;
  samples: TrackSample[];
  totalLength: number;
  turboPads: TurboPad[];
  minimapPoints: { x: number; y: number }[];
  nearestTrackPoint: (x: number, z: number, hintIndex?: number) => NearestTrackResult;
  getSpawnTransform: (slot: number) => { x: number; z: number; heading: number };
  getCheckpointPos: (checkpointIndex: number) => { x: number; z: number; heading: number };
  update: (elapsed: number) => void;
  dispose: () => void;
}

const SAMPLE_COUNT = 600;

function createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark wet asphalt base
  ctx.fillStyle = '#11131f';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 14 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 12})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer edge neon cyan-white shoulder lines
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  // Inner subtle curb stripes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(30, 0, 3, 512);
  ctx.fillRect(479, 0, 3, 512);

  // Center dashed lane divider
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(252, y + 8, 8, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCheckeredTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const size = 16;
  for (let y = 0; y < 64; y += size) {
    for (let x = 0; x < 256; x += size) {
      const even = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = even ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTurboPadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d1e';
  ctx.fillRect(0, 0, 256, 256);

  // Glowing cyan/magenta chevrons pointing forward (+V)
  const chevrons = [
    { y: 185, color: '#06b6d4' },
    { y: 120, color: '#22d3ee' },
    { y: 55, color: '#e879f9' },
  ];

  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const ch of chevrons) {
    ctx.strokeStyle = ch.color;
    ctx.beginPath();
    ctx.moveTo(46, ch.y + 42);
    ctx.lineTo(128, ch.y);
    ctx.lineTo(210, ch.y + 42);
    ctx.stroke();
  }

  // Side neon borders
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(10, 0, 8, 256);
  ctx.fillRect(238, 0, 8, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBuildingWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b0e1e';
  ctx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 24;
  const padX = 8;
  const padY = 6;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitChance = 0.25 + Math.random() * 0.45;
    for (let c = 0; c < cols; c++) {
      if (Math.random() < floorLitChance) {
        const roll = Math.random();
        if (roll < 0.55) ctx.fillStyle = '#38bdf8';
        else if (roll < 0.8) ctx.fillStyle = '#a855f7';
        else if (roll < 0.93) ctx.fillStyle = '#f472b6';
        else ctx.fillStyle = '#fde047';
      } else {
        ctx.fillStyle = '#131831';
      }
      ctx.fillRect(
        c * cellW + padX * 0.5,
        r * cellH + padY * 0.5,
        cellW - padX,
        cellH - padY,
      );
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCityFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#060513';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildNeonCityTrack(renderer: THREE.WebGLRenderer): TrackData {
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Closed circuit control points (smooth, wide, zero self-intersection)
  const controlPoints = [
    new THREE.Vector3(0, 0, 145),     // Start/finish straight
    new THREE.Vector3(120, 0, 145),   // End of main straight
    new THREE.Vector3(215, 0, 105),   // Sweeping turn 1 entry
    new THREE.Vector3(240, 0, 10),    // Turn 1 apex
    new THREE.Vector3(190, 0, -78),   // Turn 2 exit
    new THREE.Vector3(98, 0, -58),    // S-chicane left
    new THREE.Vector3(38, 0, -138),   // S-chicane right
    new THREE.Vector3(-75, 0, -178),  // Hairpin entry
    new THREE.Vector3(-190, 0, -145), // Wide drift hairpin apex
    new THREE.Vector3(-220, 0, -35),  // Hairpin exit
    new THREE.Vector3(-200, 0, 82),   // Fast back straight
    new THREE.Vector3(-125, 0, 140),  // Final sweeping corner
  ];

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
  const totalLength = curve.getLength();

  // Sample spline evenly
  const samples: TrackSample[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).setY(0).normalize();
    // Up is (0,1,0), right = tangent x up => (-tz, 0, tx)? Let's check:
    // If tan = (1, 0, 0) (moving +X), right should be +Z => (0, 0, 1) => (-tz, 0, tx) = (0, 0, 1). Correct!
    const rx = -tan.z;
    const rz = tan.x;
    samples.push({
      t,
      x: pt.x,
      z: pt.z,
      tx: tan.x,
      tz: tan.z,
      rx,
      rz,
      heading: Math.atan2(tan.x, tan.z),
      dist: t * totalLength,
    });
  }

  // Minimap normalized coordinates [0..1]
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ) || 1;
  const minimapPoints: { x: number; y: number }[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 6) {
    const s = samples[i];
    minimapPoints.push({
      x: (s.x - minX) / span,
      y: (s.z - minZ) / span,
    });
  }

  // 1. Night Sky Dome (purple-indigo-blue gradient + stars)
  const skyGeo = new THREE.SphereGeometry(900, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 horizon = vec3(0.14, 0.06, 0.28);
        vec3 mid = vec3(0.05, 0.04, 0.18);
        vec3 zenith = vec3(0.02, 0.015, 0.07);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.28, 0.85, h));
        // Horizon neon magenta-cyan glow band
        float glow = exp(-abs(dir.y) * 14.0);
        col += vec3(0.22, 0.04, 0.32) * glow;
        // Subtle stars above horizon
        if (dir.y > 0.08) {
          float s = hash(floor(dir * 260.0));
          if (s > 0.9965) {
            col += vec3(0.85, 0.92, 1.0) * smoothstep(0.08, 0.35, dir.y);
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // 2. City Ground Plane
  const cityFloorTex = createCityFloorTexture(maxAnisotropy);
  const floorGeo = new THREE.PlaneGeometry(1800, 1800);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: cityFloorTex,
    roughness: 0.85,
    metalness: 0.15,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.06;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  disposables.push(cityFloorTex, floorGeo, floorMat);

  // 3. Road Ribbon Geometry (y = 0.02 so zero z-fighting with ground)
  const roadVerts: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const uDist = (i / SAMPLE_COUNT) * (totalLength / 18);

    // Left edge
    roadVerts.push(s.x - s.rx * TRACK_HALF_WIDTH, 0.02, s.z - s.rz * TRACK_HALF_WIDTH);
    roadNormals.push(0, 1, 0);
    roadUvs.push(0, uDist);

    // Right edge
    roadVerts.push(s.x + s.rx * TRACK_HALF_WIDTH, 0.02, s.z + s.rz * TRACK_HALF_WIDTH);
    roadNormals.push(0, 1, 0);
    roadUvs.push(1, uDist);

    if (i < SAMPLE_COUNT) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      roadIndices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);

  const asphaltTex = createAsphaltTexture(maxAnisotropy);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.42,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, asphaltTex, roadMat);

  // 4. Glowing Left & Right Side Barrier Walls + Neon Strips
  const buildBarrierSide = (sideSign: number, neonColorHex: number) => {
    const wallVerts: number[] = [];
    const wallNormals: number[] = [];
    const wallIndices: number[] = [];

    const stripVerts: number[] = [];
    const stripIndices: number[] = [];

    const wallHeight = 0.85;
    const stripY1 = 0.56;
    const stripY2 = 0.72;
    const offset = BARRIER_HALF_WIDTH * sideSign;
    const innerOffset = (BARRIER_HALF_WIDTH - 0.06) * sideSign;

    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const s = samples[i % SAMPLE_COUNT];
      const bx = s.x + s.rx * offset;
      const bz = s.z + s.rz * offset;
      const nx = -s.rx * sideSign;
      const nz = -s.rz * sideSign;

      wallVerts.push(bx, 0, bz);
      wallVerts.push(bx, wallHeight, bz);
      wallNormals.push(nx, 0, nz, nx, 0, nz);

      const sx = s.x + s.rx * innerOffset;
      const sz = s.z + s.rz * innerOffset;
      stripVerts.push(sx, stripY1, sz);
      stripVerts.push(sx, stripY2, sz);

      if (i < SAMPLE_COUNT) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        if (sideSign > 0) {
          wallIndices.push(a, c, b, b, c, d);
          stripIndices.push(a, c, b, b, c, d);
        } else {
          wallIndices.push(a, b, c, b, d, c);
          stripIndices.push(a, b, c, b, d, c);
        }
      }
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
    wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNormals, 3));
    wallGeo.setIndex(wallIndices);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x16192c,
      roughness: 0.5,
      metalness: 0.7,
      side: THREE.DoubleSide,
    });
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    group.add(wallMesh);
    disposables.push(wallGeo, wallMat);

    const stripGeo = new THREE.BufferGeometry();
    stripGeo.setAttribute('position', new THREE.Float32BufferAttribute(stripVerts, 3));
    stripGeo.setIndex(stripIndices);
    const stripMat = new THREE.MeshStandardMaterial({
      color: neonColorHex,
      emissive: neonColorHex,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      side: THREE.DoubleSide,
    });
    const stripMesh = new THREE.Mesh(stripGeo, stripMat);
    group.add(stripMesh);
    disposables.push(stripGeo, stripMat);
  };

  buildBarrierSide(1, 0x06b6d4);  // Right barrier: Neon Cyan
  buildBarrierSide(-1, 0xd946ef); // Left barrier: Electric Magenta

  // 5. Start/Finish Checkered Line & Grand Neon Gantry
  const startSample = samples[0];
  const checkerTex = createCheckeredTexture(maxAnisotropy);
  const checkerGeo = new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 1.92, 4.2);
  checkerGeo.rotateX(-Math.PI / 2);
  const checkerMat = new THREE.MeshStandardMaterial({
    map: checkerTex,
    roughness: 0.35,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const checkerMesh = new THREE.Mesh(checkerGeo, checkerMat);
  checkerMesh.position.set(startSample.x, 0.04, startSample.z);
  checkerMesh.rotation.y = startSample.heading;
  group.add(checkerMesh);
  disposables.push(checkerTex, checkerGeo, checkerMat);

  // Start Gantry Arch
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSample.x, 0, startSample.z);
  gantryGroup.rotation.y = startSample.heading;

  const pillarGeo = new THREE.BoxGeometry(1.1, 8.2, 1.1);
  const gantryDarkMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.35,
    metalness: 0.85,
  });
  const leftPillar = new THREE.Mesh(pillarGeo, gantryDarkMat);
  leftPillar.position.set(-BARRIER_HALF_WIDTH - 0.5, 4.1, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, gantryDarkMat);
  rightPillar.position.set(BARRIER_HALF_WIDTH + 0.5, 4.1, 0);
  const beamGeo = new THREE.BoxGeometry(BARRIER_HALF_WIDTH * 2 + 2.4, 1.4, 1.6);
  const topBeam = new THREE.Mesh(beamGeo, gantryDarkMat);
  topBeam.position.set(0, 8.2, 0);

  const gantryNeonGeo = new THREE.BoxGeometry(BARRIER_HALF_WIDTH * 2 + 1.0, 0.35, 1.72);
  const gantryNeonMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 3.0,
  });
  const gantryNeon = new THREE.Mesh(gantryNeonGeo, gantryNeonMat);
  gantryNeon.position.set(0, 7.6, 0);

  gantryGroup.add(leftPillar, rightPillar, topBeam, gantryNeon);
  group.add(gantryGroup);
  disposables.push(pillarGeo, gantryDarkMat, beamGeo, gantryNeonGeo, gantryNeonMat);

  // 6. Neon Light Arches along the Circuit (Instanced / Grouped)
  const archCount = 10;
  const archPillarGeo = new THREE.BoxGeometry(0.45, 7.0, 0.45);
  const archTopGeo = new THREE.BoxGeometry(BARRIER_HALF_WIDTH * 2 + 1.2, 0.32, 0.45);
  const archMatCyan = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.0,
  });
  const archMatPurple = new THREE.MeshStandardMaterial({
    color: 0xc026d3,
    emissive: 0xc026d3,
    emissiveIntensity: 2.0,
  });
  disposables.push(archPillarGeo, archTopGeo, archMatCyan, archMatPurple);

  for (let i = 1; i < archCount; i++) {
    const idx = Math.floor((i / archCount) * SAMPLE_COUNT);
    const s = samples[idx];
    const arch = new THREE.Group();
    arch.position.set(s.x, 0, s.z);
    arch.rotation.y = s.heading;
    const mat = i % 2 === 0 ? archMatCyan : archMatPurple;

    const pL = new THREE.Mesh(archPillarGeo, mat);
    pL.position.set(-BARRIER_HALF_WIDTH - 0.3, 3.5, 0);
    const pR = new THREE.Mesh(archPillarGeo, mat);
    pR.position.set(BARRIER_HALF_WIDTH + 0.3, 3.5, 0);
    const top = new THREE.Mesh(archTopGeo, mat);
    top.position.set(0, 7.0, 0);

    arch.add(pL, pR, top);
    group.add(arch);
  }

  // 7. Turbo Pads on Track
  const turboPadTex = createTurboPadTexture(maxAnisotropy);
  const turboPadGeo = new THREE.PlaneGeometry(4.8, 7.5);
  turboPadGeo.rotateX(-Math.PI / 2);
  const turboPadMat = new THREE.MeshStandardMaterial({
    map: turboPadTex,
    emissiveMap: turboPadTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 2.2,
    roughness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(turboPadTex, turboPadGeo, turboPadMat);

  const turboConfigs = [
    { t: 0.08, lateral: 0 },
    { t: 0.28, lateral: -3.2 },
    { t: 0.49, lateral: 3.0 },
    { t: 0.73, lateral: 0 },
    { t: 0.89, lateral: -2.6 },
  ];

  const turboPads: TurboPad[] = turboConfigs.map((cfg, id) => {
    const idx = Math.floor(cfg.t * SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = samples[idx];
    const px = s.x + s.rx * cfg.lateral;
    const pz = s.z + s.rz * cfg.lateral;
    const mesh = new THREE.Mesh(turboPadGeo, turboPadMat);
    mesh.position.set(px, 0.05, pz);
    mesh.rotation.y = s.heading;
    group.add(mesh);
    return {
      id,
      t: cfg.t,
      x: px,
      z: pz,
      heading: s.heading,
      radius: 4.2,
      mesh,
    };
  });

  // 8. Futuristic Glowing Skyscrapers via InstancedMesh (outside track perimeter)
  const buildingWinTex = createBuildingWindowTexture(maxAnisotropy);
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  // Shift unit box bottom to y = 0 so scale.y grows upward from ground
  buildingGeo.translate(0, 0.5, 0);
  const buildingMat = new THREE.MeshStandardMaterial({
    map: buildingWinTex,
    emissiveMap: buildingWinTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.65,
  });

  const roofGeo = new THREE.BoxGeometry(1.04, 0.9, 1.04);
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  const buildingTransforms: Array<{
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    tint: number;
    neonTint: number;
  }> = [];

  const tintPalette = [0x93c5fd, 0xc4b5fd, 0xf0abfc, 0x67e8f9];
  const neonPalette = [0x06b6d4, 0xd946ef, 0x8b5cf6, 0x38bdf8];

  // Deterministic pseudo-random city grid
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let gx = -420; gx <= 420; gx += 44) {
    for (let gz = -420; gz <= 420; gz += 44) {
      const bx = gx + (rand() - 0.5) * 18;
      const bz = gz + (rand() - 0.5) * 18;
      const w = 15 + rand() * 18;
      const d = 15 + rand() * 18;
      const minClearance = Math.max(w, d) * 0.75 + BARRIER_HALF_WIDTH + 14;

      // Check clearance from all track samples (step by 3 for speed)
      let tooClose = false;
      for (let i = 0; i < SAMPLE_COUNT; i += 3) {
        const s = samples[i];
        const dx = bx - s.x;
        const dz = bz - s.z;
        if (dx * dx + dz * dz < minClearance * minClearance) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const distFromOrigin = Math.hypot(bx, bz);
      const heightBoost = distFromOrigin > 260 ? 1.3 : 1.0;
      const h = (26 + rand() * 95) * heightBoost;

      buildingTransforms.push({
        x: bx,
        z: bz,
        w,
        d,
        h,
        tint: tintPalette[Math.floor(rand() * tintPalette.length)],
        neonTint: neonPalette[Math.floor(rand() * neonPalette.length)],
      });
    }
  }

  const buildingInstanced = new THREE.InstancedMesh(
    buildingGeo,
    buildingMat,
    buildingTransforms.length,
  );
  const roofInstanced = new THREE.InstancedMesh(
    roofGeo,
    roofMat,
    buildingTransforms.length,
  );

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  buildingTransforms.forEach((b, idx) => {
    dummy.position.set(b.x, -0.06, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    buildingInstanced.setMatrixAt(idx, dummy.matrix);
    buildingInstanced.setColorAt(idx, tmpColor.setHex(b.tint));

    dummy.position.set(b.x, b.h - 0.06, b.z);
    dummy.scale.set(b.w, 1, b.d);
    dummy.updateMatrix();
    roofInstanced.setMatrixAt(idx, dummy.matrix);
    roofInstanced.setColorAt(idx, tmpColor.setHex(b.neonTint));
  });

  buildingInstanced.instanceMatrix.needsUpdate = true;
  if (buildingInstanced.instanceColor) buildingInstanced.instanceColor.needsUpdate = true;
  buildingInstanced.computeBoundingSphere();

  roofInstanced.instanceMatrix.needsUpdate = true;
  if (roofInstanced.instanceColor) roofInstanced.instanceColor.needsUpdate = true;
  roofInstanced.computeBoundingSphere();

  group.add(buildingInstanced, roofInstanced);
  disposables.push(buildingWinTex, buildingGeo, buildingMat, roofGeo, roofMat);

  // Nearest-track lookup
  function nearestTrackPoint(x: number, z: number, hintIndex?: number): NearestTrackResult {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (typeof hintIndex === 'number') {
      // Search local window first
      const windowRadius = 40;
      for (let offset = -windowRadius; offset <= windowRadius; offset++) {
        const idx = (hintIndex + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        const s = samples[idx];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
      // Fallback to global scan if car teleported or is far
      if (bestDistSq > 900) {
        bestDistSq = Infinity;
        for (let i = 0; i < SAMPLE_COUNT; i++) {
          const s = samples[i];
          const dx = x - s.x;
          const dz = z - s.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const s = samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    const s = samples[bestIdx];
    const dx = x - s.x;
    const dz = z - s.z;
    const lateral = dx * s.rx + dz * s.rz;

    return {
      sampleIndex: bestIdx,
      t: s.t,
      lateral,
      tx: s.tx,
      tz: s.tz,
      rx: s.rx,
      rz: s.rz,
      px: s.x,
      pz: s.z,
      heading: s.heading,
    };
  }

  function getSpawnTransform(slot: number): { x: number; z: number; heading: number } {
    // Place grid slots just behind start line (t near 0.985 / 0.975)
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const idx = (SAMPLE_COUNT - 10 - row * 12 + SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = samples[idx];
    const lateralOffset = col * 3.4;
    return {
      x: s.x + s.rx * lateralOffset,
      z: s.z + s.rz * lateralOffset,
      heading: s.heading,
    };
  }

  function getCheckpointPos(checkpointIndex: number): { x: number; z: number; heading: number } {
    const wrapped = ((checkpointIndex % CHECKPOINT_COUNT) + CHECKPOINT_COUNT) % CHECKPOINT_COUNT;
    const idx = Math.floor((wrapped / CHECKPOINT_COUNT) * SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = samples[idx];
    return { x: s.x, z: s.z, heading: s.heading };
  }

  function update(elapsed: number): void {
    // Subtle pulse on turbo pads
    turboPadMat.emissiveIntensity = 1.8 + Math.sin(elapsed * 6.0) * 0.55;
  }

  function dispose(): void {
    for (const d of disposables) {
      d.dispose();
    }
  }

  return {
    group,
    samples,
    totalLength,
    turboPads,
    minimapPoints,
    nearestTrackPoint,
    getSpawnTransform,
    getCheckpointPos,
    update,
    dispose,
  };
}
