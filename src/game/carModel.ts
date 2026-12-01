import * as THREE from 'three';
import { CAR_COLORS, CarColorId } from '../shared/types';

export interface CarVisuals {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheels: THREE.Group[];
  setColor: (colorId: CarColorId) => void;
  updateVisuals: (params: {
    wheelSpin: number;
    steerAngle: number;
    braking: boolean;
    nitroActive: boolean;
    drifting: boolean;
    roll: number;
    pitch: number;
    driftYaw: number;
  }) => void;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSportCarModel(initialColor: CarColorId): CarVisuals {
  const disposables: Array<{ dispose: () => void }> = [];
  const preset = CAR_COLORS.find((c) => c.id === initialColor) ?? CAR_COLORS[0];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Materials
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: preset.numeric,
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const accentNeonMat = new THREE.MeshStandardMaterial({
    color: preset.accentNumeric,
    emissive: preset.numeric,
    emissiveIntensity: 1.9,
    roughness: 0.25,
    metalness: 0.3,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161925,
    roughness: 0.78,
    metalness: 0.22,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d1a,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    metalness: 0.92,
    roughness: 0.16,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.88,
    metalness: 0.08,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 2.8,
    roughness: 0.1,
  });

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xff1e42,
    emissive: 0xff1e42,
    emissiveIntensity: 0.9,
    roughness: 0.15,
  });

  const exhaustCoreMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });

  disposables.push(
    paintMat,
    accentNeonMat,
    carbonMat,
    canopyMat,
    chromeMat,
    tireMat,
    headlightMat,
    brakeMat,
    exhaustCoreMat,
  );

  // 1. Main Aerodynamic Wedge Chassis (ExtrudeGeometry side profile -> centered X)
  // Profile in XY where X = local Z (front +2.25 to rear -2.25), Y = height
  const chassisShape = new THREE.Shape();
  chassisShape.moveTo(-2.18, 0.24); // Rear bottom
  chassisShape.lineTo(2.15, 0.22);  // Front bottom
  chassisShape.lineTo(2.32, 0.36);  // Sharp nose tip
  chassisShape.lineTo(1.88, 0.58);  // Front hood crest
  chassisShape.lineTo(0.85, 0.72);  // Windshield base
  chassisShape.lineTo(0.18, 1.08);  // Roof front
  chassisShape.lineTo(-0.92, 1.06); // Roof rear
  chassisShape.lineTo(-1.82, 0.78); // Rear deck
  chassisShape.lineTo(-2.24, 0.72); // Rear tail top
  chassisShape.lineTo(-2.18, 0.24); // Close

  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 1.86,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  // Rotate so X-axis profile becomes Z-axis forward, and extrude depth becomes X-axis width
  chassisGeo.translate(0, 0, -0.93);
  chassisGeo.rotateY(-Math.PI / 2);
  const chassisMesh = new THREE.Mesh(chassisGeo, paintMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  bodyGroup.add(chassisMesh);
  disposables.push(chassisGeo);

  // 2. Sculpted Cockpit Glass Canopy
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-1.25, 0.78);
  canopyShape.lineTo(0.86, 0.74);
  canopyShape.lineTo(0.22, 1.12);
  canopyShape.lineTo(-0.85, 1.1);
  canopyShape.lineTo(-1.25, 0.78);

  const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 1.44,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  canopyGeo.translate(0, 0, -0.72);
  canopyGeo.rotateY(-Math.PI / 2);
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  bodyGroup.add(canopyMesh);
  disposables.push(canopyGeo);

  // 3. Carbon Fiber Front Splitter & Side Skirts
  const splitterGeo = new THREE.BoxGeometry(2.14, 0.09, 0.45);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.2, 2.2);
  bodyGroup.add(splitter);

  const skirtGeo = new THREE.BoxGeometry(2.16, 0.1, 2.75);
  const skirts = new THREE.Mesh(skirtGeo, carbonMat);
  skirts.position.set(0, 0.22, 0.0);
  bodyGroup.add(skirts);

  // Side neon accent trim strips
  const sideNeonGeo = new THREE.BoxGeometry(2.2, 0.045, 2.25);
  const sideNeon = new THREE.Mesh(sideNeonGeo, accentNeonMat);
  sideNeon.position.set(0, 0.26, 0.02);
  bodyGroup.add(sideNeon);
  disposables.push(splitterGeo, skirtGeo, sideNeonGeo);

  // 4. Rear Carbon Diffuser & Dual Exhaust Pipes
  const diffuserGeo = new THREE.BoxGeometry(1.78, 0.22, 0.26);
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(0, 0.28, -2.18);
  bodyGroup.add(diffuser);

  const exhaustPipeGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.24, 14);
  exhaustPipeGeo.rotateX(Math.PI / 2);
  const exhaustCoreGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.18, 12);
  exhaustCoreGeo.rotateX(Math.PI / 2);

  [-0.48, 0.48].forEach((ex) => {
    const pipe = new THREE.Mesh(exhaustPipeGeo, chromeMat);
    pipe.position.set(ex, 0.32, -2.26);
    const core = new THREE.Mesh(exhaustCoreGeo, exhaustCoreMat);
    core.position.set(ex, 0.32, -2.31);
    bodyGroup.add(pipe, core);
  });
  disposables.push(diffuserGeo, exhaustPipeGeo, exhaustCoreGeo);

  // 5. Rear GT Spoiler Wing
  const strutGeo = new THREE.BoxGeometry(0.08, 0.34, 0.26);
  const strutL = new THREE.Mesh(strutGeo, carbonMat);
  strutL.position.set(-0.58, 0.94, -1.96);
  strutL.rotation.x = -0.18;
  const strutR = new THREE.Mesh(strutGeo, carbonMat);
  strutR.position.set(0.58, 0.94, -1.96);
  strutR.rotation.x = -0.18;

  const wingGeo = new THREE.BoxGeometry(2.08, 0.07, 0.38);
  const wing = new THREE.Mesh(wingGeo, carbonMat);
  wing.position.set(0, 1.14, -2.04);
  wing.rotation.x = 0.08;

  const endplateGeo = new THREE.BoxGeometry(0.06, 0.22, 0.44);
  const endL = new THREE.Mesh(endplateGeo, paintMat);
  endL.position.set(-1.05, 1.12, -2.04);
  const endR = new THREE.Mesh(endplateGeo, paintMat);
  endR.position.set(1.05, 1.12, -2.04);

  bodyGroup.add(strutL, strutR, wing, endL, endR);
  disposables.push(strutGeo, wingGeo, endplateGeo);

  // 6. Dual LED Headlights & Taillight Bar
  const hlGeo = new THREE.BoxGeometry(0.42, 0.08, 0.12);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-0.68, 0.48, 2.26);
  hlL.rotation.y = -0.22;
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(0.68, 0.48, 2.26);
  hlR.rotation.y = 0.22;

  const tailBarGeo = new THREE.BoxGeometry(1.78, 0.1, 0.08);
  const tailBar = new THREE.Mesh(tailBarGeo, brakeMat);
  tailBar.position.set(0, 0.64, -2.25);

  bodyGroup.add(hlL, hlR, tailBar);
  disposables.push(hlGeo, tailBarGeo);

  // 7. 4 Procedural Wheels (Tire + Metallic Rim + Neon Ring)
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.32, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const rimRingGeo = new THREE.TorusGeometry(0.22, 0.022, 8, 20);
  rimRingGeo.rotateY(Math.PI / 2);
  disposables.push(tireGeo, rimGeo, rimRingGeo);

  const buildWheel = (isLeft: boolean): THREE.Group => {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    const ring = new THREE.Mesh(rimRingGeo, accentNeonMat);
    ring.position.x = isLeft ? 0.15 : -0.15;
    wGroup.add(tire, rim, ring);
    return wGroup;
  };

  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(0.96, 0.36, 1.38);
  const flWheel = buildWheel(true);
  frontLeftSteer.add(flWheel);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(-0.96, 0.36, 1.38);
  const frWheel = buildWheel(false);
  frontRightSteer.add(frWheel);

  const rlWheel = buildWheel(true);
  rlWheel.position.set(0.98, 0.36, -1.36);

  const rrWheel = buildWheel(false);
  rrWheel.position.set(-0.98, 0.36, -1.36);

  root.add(frontLeftSteer, frontRightSteer, rlWheel, rrWheel);
  const wheels = [flWheel, frWheel, rlWheel, rrWheel];

  // 8. Grounded Contact Shadow
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(3.2, 5.4);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);
  disposables.push(shadowTex, shadowGeo, shadowMat);

  function setColor(colorId: CarColorId): void {
    const next = CAR_COLORS.find((c) => c.id === colorId) ?? CAR_COLORS[0];
    paintMat.color.setHex(next.numeric);
    accentNeonMat.color.setHex(next.accentNumeric);
    accentNeonMat.emissive.setHex(next.numeric);
  }

  function updateVisuals(params: {
    wheelSpin: number;
    steerAngle: number;
    braking: boolean;
    nitroActive: boolean;
    drifting: boolean;
    roll: number;
    pitch: number;
    driftYaw: number;
  }): void {
    // Steer front wheel pivots
    frontLeftSteer.rotation.y = params.steerAngle;
    frontRightSteer.rotation.y = params.steerAngle;

    // Spin all 4 wheels
    for (const w of wheels) {
      w.rotation.x = params.wheelSpin;
    }

    // Chassis suspension roll, pitch, and drift yaw
    bodyGroup.rotation.z = params.roll;
    bodyGroup.rotation.x = params.pitch;
    bodyGroup.rotation.y = params.driftYaw;

    // Brake light flare
    brakeMat.emissiveIntensity = params.braking ? 4.8 : 0.95;

    // Exhaust blue nitro core flare
    exhaustCoreMat.emissiveIntensity = params.nitroActive ? 5.5 : 0.35;
    exhaustCoreMat.color.setHex(params.nitroActive ? 0x7dd3fc : 0x0284c7);
  }

  function dispose(): void {
    for (const d of disposables) {
      d.dispose();
    }
  }

  return {
    root,
    bodyGroup,
    frontLeftSteer,
    frontRightSteer,
    wheels,
    setColor,
    updateVisuals,
    dispose,
  };
}
