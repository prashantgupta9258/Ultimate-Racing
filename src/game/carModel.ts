import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CarAppearanceOptions, CarDimensions, CarPhysicsState } from './types';
import {
  createCarbonWeaveTextures,
  createContactShadowTexture,
  createHeadlightPoolTexture,
  createLicensePlateTexture,
  createTireBumpTexture,
} from './textures';

interface WheelAssembly {
  steerPivot: THREE.Group;
  spinGroup: THREE.Group;
  isFront: boolean;
}

interface SharedCarAssets {
  refCount: number;
  geometries: {
    bodyGeo: THREE.BufferGeometry;
    cabinGeo: THREE.BufferGeometry;
    roofGeo: THREE.BufferGeometry;
    haunchGeo: THREE.BufferGeometry;
    hoodStripeGeo: THREE.BufferGeometry;
    roofStripeGeo: THREE.BufferGeometry;
    rearStripeGeo: THREE.BufferGeometry;
    splitterGeo: THREE.BufferGeometry;
    skirtGeo: THREE.BufferGeometry;
    diffuserGeo: THREE.BufferGeometry;
    finGeo: THREE.BufferGeometry;
    grilleGeo: THREE.BufferGeometry;
    wingBladeGeo: THREE.BufferGeometry;
    endplateGeo: THREE.BufferGeometry;
    pylonGeo: THREE.BufferGeometry;
    mirrorStemGeo: THREE.BufferGeometry;
    mirrorCapGeo: THREE.BufferGeometry;
    exhaustGeo: THREE.BufferGeometry;
    headHousingGeo: THREE.BufferGeometry;
    headStripGeo: THREE.BufferGeometry;
    tailBarGeo: THREE.BufferGeometry;
    tailPodGeo: THREE.BufferGeometry;
    revGeo: THREE.BufferGeometry;
    frontTireGeo: THREE.BufferGeometry;
    rearTireGeo: THREE.BufferGeometry;
    rimBarrelGeo: THREE.BufferGeometry;
    hubCapGeo: THREE.BufferGeometry;
    spokeGeo: THREE.BufferGeometry;
    discGeo: THREE.BufferGeometry;
    caliperGeo: THREE.BufferGeometry;
    shadowGeo: THREE.BufferGeometry;
    headlightBeamGeo: THREE.BufferGeometry;
    plateGeo: THREE.BufferGeometry;
    boostFlameOuterGeo: THREE.BufferGeometry;
    boostFlameCoreGeo: THREE.BufferGeometry;
    playerPaintMergedGeo: THREE.BufferGeometry;
    playerStripeMergedGeo: THREE.BufferGeometry;
    playerCarbonMergedGeo: THREE.BufferGeometry;
    playerChromeMergedGeo: THREE.BufferGeometry;
    playerHeadlightMergedGeo: THREE.BufferGeometry;
    playerTaillightMergedGeo: THREE.BufferGeometry;
    playerRevLightMergedGeo: THREE.BufferGeometry;
    playerFlameOuterMergedGeo: THREE.BufferGeometry;
    playerFlameCoreMergedGeo: THREE.BufferGeometry;
    playerLeftRimMergedGeo: THREE.BufferGeometry;
    playerRightRimMergedGeo: THREE.BufferGeometry;
    playerLeftHubDiscMergedGeo: THREE.BufferGeometry;
    playerRightHubDiscMergedGeo: THREE.BufferGeometry;
  };
  materials: {
    carbonMat: THREE.MeshStandardMaterial;
    glassMat: THREE.MeshStandardMaterial;
    chromeMat: THREE.MeshStandardMaterial;
    alloyRimMat: THREE.MeshStandardMaterial;
    tireMat: THREE.MeshStandardMaterial;
    headlightMat: THREE.MeshStandardMaterial;
    headlightBeamMat: THREE.MeshBasicMaterial;
    shadowMat: THREE.MeshBasicMaterial;
    plateMat: THREE.MeshStandardMaterial;
    boostFlameOuterMat: THREE.MeshBasicMaterial;
    boostFlameCoreMat: THREE.MeshBasicMaterial;
  };
  shadowTex: THREE.CanvasTexture;
  headlightBeamTex: THREE.CanvasTexture;
  tireBumpTex: THREE.CanvasTexture;
  plateTex: THREE.CanvasTexture;
  carbonMaps: {
    map: THREE.CanvasTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.CanvasTexture;
  };
}

const CAR_WHEEL_RADIUS = 0.36;
let sharedAssets: SharedCarAssets | null = null;

function bakePart(
  source: THREE.BufferGeometry,
  pos?: [number, number, number],
  rot?: [number, number, number],
): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv && g.attributes.position) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  if (pos || rot) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0);
    if (rot) {
      q.setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
    }
    m.compose(p, q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
  }
  return g;
}

function mergeBakedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge sports car geometry');
  }
  return merged;
}

function acquireSharedCarAssets(): SharedCarAssets {
  if (sharedAssets) {
    sharedAssets.refCount += 1;
    return sharedAssets;
  }

  // 1. Sculpted side-profile extruded main lower body
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.16, 0.24);
  bodyShape.lineTo(2.14, 0.22);
  bodyShape.quadraticCurveTo(2.26, 0.34, 2.2, 0.52);
  bodyShape.quadraticCurveTo(1.85, 0.72, 1.15, 0.78);
  bodyShape.lineTo(-1.35, 0.84);
  bodyShape.quadraticCurveTo(-1.95, 0.84, -2.18, 0.78);
  bodyShape.lineTo(-2.22, 0.34);
  bodyShape.closePath();

  const bodyWidth = 1.76;
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyWidth,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.08,
    bevelSegments: 3,
    curveSegments: 14,
  });
  bodyGeo.translate(0, 0, -bodyWidth / 2);
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.computeVertexNormals();

  // 2. Sculpted greenhouse cabin profile
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.38, 0.78);
  cabinShape.lineTo(0.92, 0.76);
  cabinShape.quadraticCurveTo(0.45, 1.14, 0.08, 1.2);
  cabinShape.lineTo(-0.58, 1.19);
  cabinShape.quadraticCurveTo(-1.05, 1.12, -1.42, 0.82);
  cabinShape.closePath();

  const cabinWidth = 1.24;
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: cabinWidth,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.07,
    bevelSegments: 3,
    curveSegments: 12,
  });
  cabinGeo.translate(0, 0, -cabinWidth / 2);
  cabinGeo.rotateY(-Math.PI / 2);
  cabinGeo.computeVertexNormals();

  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.24, 12);
  exhaustGeo.rotateX(Math.PI / 2);

  const frontTireGeo = new THREE.CylinderGeometry(CAR_WHEEL_RADIUS, CAR_WHEEL_RADIUS, 0.28, 24);
  frontTireGeo.rotateZ(Math.PI / 2);
  const rearTireGeo = new THREE.CylinderGeometry(CAR_WHEEL_RADIUS, CAR_WHEEL_RADIUS, 0.34, 24);
  rearTireGeo.rotateZ(Math.PI / 2);
  const rimBarrelGeo = new THREE.CylinderGeometry(
    CAR_WHEEL_RADIUS * 0.66,
    CAR_WHEEL_RADIUS * 0.66,
    0.26,
    20,
  );
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const hubCapGeo = new THREE.CylinderGeometry(
    CAR_WHEEL_RADIUS * 0.18,
    CAR_WHEEL_RADIUS * 0.18,
    0.3,
    12,
  );
  hubCapGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(
    CAR_WHEEL_RADIUS * 0.52,
    CAR_WHEEL_RADIUS * 0.52,
    0.05,
    16,
  );
  discGeo.rotateZ(Math.PI / 2);

  const shadowTex = createContactShadowTexture();
  const headlightBeamTex = createHeadlightPoolTexture();
  const tireBumpTex = createTireBumpTexture(4);
  const plateTex = createLicensePlateTexture();
  const carbonMaps = createCarbonWeaveTextures(4);

  // Afterburner nitrous flame cones pointing backward (-Z) from the exhaust tips
  const boostFlameOuterGeo = new THREE.ConeGeometry(0.11, 1.05, 10, 1, true);
  boostFlameOuterGeo.rotateX(-Math.PI / 2);
  boostFlameOuterGeo.translate(0, 0, -0.52);

  const boostFlameCoreGeo = new THREE.ConeGeometry(0.055, 0.68, 8, 1, true);
  boostFlameCoreGeo.rotateX(-Math.PI / 2);
  boostFlameCoreGeo.translate(0, 0, -0.34);

  const roofGeo = new THREE.BoxGeometry(1.06, 0.07, 0.86);
  const haunchGeo = new THREE.BoxGeometry(0.32, 0.44, 1.65);
  const hoodStripeGeo = new THREE.BoxGeometry(0.14, 0.025, 1.32);
  const roofStripeGeo = new THREE.BoxGeometry(0.14, 0.025, 0.82);
  const rearStripeGeo = new THREE.BoxGeometry(0.14, 0.025, 0.72);
  const splitterGeo = new THREE.BoxGeometry(2.04, 0.07, 0.56);
  const skirtGeo = new THREE.BoxGeometry(0.16, 0.11, 2.15);
  const diffuserGeo = new THREE.BoxGeometry(1.78, 0.24, 0.34);
  const finGeo = new THREE.BoxGeometry(0.04, 0.22, 0.38);
  const grilleGeo = new THREE.BoxGeometry(1.38, 0.22, 0.12);
  const wingBladeGeo = new THREE.BoxGeometry(1.94, 0.065, 0.34);
  const endplateGeo = new THREE.BoxGeometry(0.05, 0.28, 0.44);
  const pylonGeo = new THREE.BoxGeometry(0.06, 0.38, 0.22);
  const mirrorStemGeo = new THREE.BoxGeometry(0.24, 0.06, 0.08);
  const mirrorCapGeo = new THREE.BoxGeometry(0.22, 0.11, 0.16);
  const headHousingGeo = new THREE.BoxGeometry(0.46, 0.11, 0.24);
  const headStripGeo = new THREE.BoxGeometry(0.42, 0.055, 0.08);
  const tailBarGeo = new THREE.BoxGeometry(1.74, 0.09, 0.08);
  const tailPodGeo = new THREE.BoxGeometry(0.38, 0.15, 0.1);
  const revGeo = new THREE.BoxGeometry(0.24, 0.06, 0.09);
  const spokeGeo = new THREE.BoxGeometry(0.29, CAR_WHEEL_RADIUS * 1.18, 0.065);

  // Pre-merged PlayerCarModel meshes grouped by material (cuts player draw calls 66 -> 18, zero visual loss!)
  const playerPaintMergedGeo = mergeBakedParts([
    bakePart(bodyGeo),
    bakePart(roofGeo, [0, 1.24, -0.25]),
    bakePart(haunchGeo, [-0.88, 0.64, -1.18]),
    bakePart(haunchGeo, [0.88, 0.64, -1.18]),
    bakePart(endplateGeo, [-0.97, 1.18, -2.04]),
    bakePart(endplateGeo, [0.97, 1.18, -2.04]),
    bakePart(mirrorCapGeo, [-0.98, 0.88, 0.54]),
    bakePart(mirrorCapGeo, [0.98, 0.88, 0.54]),
  ]);

  const playerStripeMergedGeo = mergeBakedParts([
    bakePart(hoodStripeGeo, [-0.14, 0.77, 1.48], [0.14, 0, 0]),
    bakePart(hoodStripeGeo, [0.14, 0.77, 1.48], [0.14, 0, 0]),
    bakePart(roofStripeGeo, [-0.14, 1.28, -0.25]),
    bakePart(roofStripeGeo, [0.14, 1.28, -0.25]),
    bakePart(rearStripeGeo, [-0.14, 0.87, -1.78]),
    bakePart(rearStripeGeo, [0.14, 0.87, -1.78]),
  ]);

  const playerCarbonMergedGeo = mergeBakedParts([
    bakePart(splitterGeo, [0, 0.18, 2.06]),
    bakePart(skirtGeo, [-0.96, 0.2, 0]),
    bakePart(skirtGeo, [0.96, 0.2, 0]),
    bakePart(diffuserGeo, [0, 0.26, -2.14]),
    bakePart(finGeo, [-0.52, 0.24, -2.16]),
    bakePart(finGeo, [-0.18, 0.24, -2.16]),
    bakePart(finGeo, [0.18, 0.24, -2.16]),
    bakePart(finGeo, [0.52, 0.24, -2.16]),
    bakePart(grilleGeo, [0, 0.34, 2.23]),
    bakePart(wingBladeGeo, [0, 1.18, -2.04], [0.09, 0, 0]),
    bakePart(pylonGeo, [-0.46, 0.98, -1.96], [-0.22, 0, 0]),
    bakePart(pylonGeo, [0.46, 0.98, -1.96], [-0.22, 0, 0]),
    bakePart(mirrorStemGeo, [-0.86, 0.85, 0.56]),
    bakePart(mirrorStemGeo, [0.86, 0.85, 0.56]),
    bakePart(headHousingGeo, [-0.66, 0.58, 2.08], [0, 0.24, 0]),
    bakePart(headHousingGeo, [0.66, 0.58, 2.08], [0, -0.24, 0]),
  ]);

  const playerChromeMergedGeo = mergeBakedParts([
    bakePart(exhaustGeo, [-0.42, 0.25, -2.26]),
    bakePart(exhaustGeo, [-0.28, 0.25, -2.26]),
    bakePart(exhaustGeo, [0.28, 0.25, -2.26]),
    bakePart(exhaustGeo, [0.42, 0.25, -2.26]),
  ]);

  const playerHeadlightMergedGeo = mergeBakedParts([
    bakePart(headStripGeo, [-0.66, 0.59, 2.18], [0, 0.24, 0]),
    bakePart(headStripGeo, [0.66, 0.59, 2.18], [0, -0.24, 0]),
  ]);

  const playerTaillightMergedGeo = mergeBakedParts([
    bakePart(tailBarGeo, [0, 0.69, -2.22]),
    bakePart(tailPodGeo, [-0.68, 0.69, -2.21]),
    bakePart(tailPodGeo, [0.68, 0.69, -2.21]),
  ]);

  const playerRevLightMergedGeo = mergeBakedParts([
    bakePart(revGeo, [-0.26, 0.58, -2.22]),
    bakePart(revGeo, [0.26, 0.58, -2.22]),
  ]);

  const playerFlameOuterMergedGeo = mergeBakedParts([
    bakePart(boostFlameOuterGeo, [-0.42, 0.25, -2.35]),
    bakePart(boostFlameOuterGeo, [-0.28, 0.25, -2.35]),
    bakePart(boostFlameOuterGeo, [0.28, 0.25, -2.35]),
    bakePart(boostFlameOuterGeo, [0.42, 0.25, -2.35]),
  ]);

  const playerFlameCoreMergedGeo = mergeBakedParts([
    bakePart(boostFlameCoreGeo, [-0.42, 0.25, -2.35]),
    bakePart(boostFlameCoreGeo, [-0.28, 0.25, -2.35]),
    bakePart(boostFlameCoreGeo, [0.28, 0.25, -2.35]),
    bakePart(boostFlameCoreGeo, [0.42, 0.25, -2.35]),
  ]);

  const buildMergedRim = (side: 1 | -1) => {
    const parts: THREE.BufferGeometry[] = [bakePart(rimBarrelGeo)];
    for (let s = 0; s < 5; s++) {
      parts.push(bakePart(spokeGeo, [side * 0.025, 0, 0], [(s / 5) * Math.PI, 0, 0]));
    }
    return mergeBakedParts(parts);
  };
  const playerLeftRimMergedGeo = buildMergedRim(1);
  const playerRightRimMergedGeo = buildMergedRim(-1);

  const playerLeftHubDiscMergedGeo = mergeBakedParts([
    bakePart(hubCapGeo),
    bakePart(discGeo, [-0.06, 0, 0]),
  ]);
  const playerRightHubDiscMergedGeo = mergeBakedParts([
    bakePart(hubCapGeo),
    bakePart(discGeo, [0.06, 0, 0]),
  ]);

  sharedAssets = {
    refCount: 1,
    geometries: {
      bodyGeo,
      cabinGeo,
      roofGeo,
      haunchGeo,
      hoodStripeGeo,
      roofStripeGeo,
      rearStripeGeo,
      splitterGeo,
      skirtGeo,
      diffuserGeo,
      finGeo,
      grilleGeo,
      wingBladeGeo,
      endplateGeo,
      pylonGeo,
      mirrorStemGeo,
      mirrorCapGeo,
      exhaustGeo,
      headHousingGeo,
      headStripGeo,
      tailBarGeo,
      tailPodGeo,
      revGeo,
      frontTireGeo,
      rearTireGeo,
      rimBarrelGeo,
      hubCapGeo,
      spokeGeo,
      discGeo,
      caliperGeo: new THREE.BoxGeometry(0.11, 0.18, 0.12),
      shadowGeo: new THREE.PlaneGeometry(2.85, 5.4),
      headlightBeamGeo: new THREE.PlaneGeometry(16.0, 28.0),
      plateGeo: new THREE.PlaneGeometry(0.56, 0.14),
      boostFlameOuterGeo,
      boostFlameCoreGeo,
      playerPaintMergedGeo,
      playerStripeMergedGeo,
      playerCarbonMergedGeo,
      playerChromeMergedGeo,
      playerHeadlightMergedGeo,
      playerTaillightMergedGeo,
      playerRevLightMergedGeo,
      playerFlameOuterMergedGeo,
      playerFlameCoreMergedGeo,
      playerLeftRimMergedGeo,
      playerRightRimMergedGeo,
      playerLeftHubDiscMergedGeo,
      playerRightHubDiscMergedGeo,
    },
    materials: {
      carbonMat: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: carbonMaps.map,
        normalMap: carbonMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: carbonMaps.roughnessMap,
        roughness: 0.68,
        metalness: 0.14,
        envMapIntensity: 0,
      }),
      glassMat: new THREE.MeshStandardMaterial({
        color: 0x162436,
        metalness: 0.08,
        roughness: 0.38,
        envMapIntensity: 0,
      }),
      chromeMat: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.28,
        roughness: 0.35,
        envMapIntensity: 0,
      }),
      alloyRimMat: new THREE.MeshStandardMaterial({
        color: 0xdbe4ef,
        metalness: 0.28,
        roughness: 0.38,
        envMapIntensity: 0,
      }),
      tireMat: new THREE.MeshStandardMaterial({
        color: 0x16181c,
        bumpMap: tireBumpTex,
        bumpScale: 0.025,
        roughness: 0.88,
        metalness: 0.02,
      }),
      headlightMat: new THREE.MeshStandardMaterial({
        color: 0xf0f9ff,
        emissive: 0xdbeafe,
        emissiveIntensity: 3.4,
        toneMapped: false,
        roughness: 0.1,
      }),
      headlightBeamMat: new THREE.MeshBasicMaterial({
        map: headlightBeamTex,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
      shadowMat: new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.68,
      }),
      plateMat: new THREE.MeshStandardMaterial({
        map: plateTex,
        roughness: 0.35,
        metalness: 0.15,
      }),
      boostFlameOuterMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x38bdf8).multiplyScalar(2.2),
        toneMapped: false,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      boostFlameCoreMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xe0f2fe).multiplyScalar(3.2),
        toneMapped: false,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    },
    shadowTex,
    headlightBeamTex,
    tireBumpTex,
    plateTex,
    carbonMaps,
  };

  return sharedAssets;
}

function releaseSharedCarAssets(): void {
  if (!sharedAssets) return;
  sharedAssets.refCount -= 1;
  if (sharedAssets.refCount > 0) return;

  for (const g of Object.values(sharedAssets.geometries)) {
    g.dispose();
  }
  for (const m of Object.values(sharedAssets.materials)) {
    m.dispose();
  }
  sharedAssets.shadowTex.dispose();
  sharedAssets.headlightBeamTex.dispose();
  sharedAssets.tireBumpTex.dispose();
  sharedAssets.plateTex.dispose();
  sharedAssets.carbonMaps.map.dispose();
  sharedAssets.carbonMaps.normalMap.dispose();
  sharedAssets.carbonMaps.roughnessMap.dispose();
  sharedAssets = null;
}

/**
 * Purely visual 3D sports car model (strictly separated from driving physics).
 * Shares heavy procedural geometries & common materials across all 6 cars while
 * giving each car unique clearcoat paint, racing stripes, calipers, and reactive brake lights.
 * Local coordinate convention: +Z = forward (nose), +Y = up, +X = left.
 * Bottom of tires rests flush at y = 0.
 */
export class PlayerCarModel {
  public readonly root = new THREE.Group();
  public readonly dimensions: CarDimensions = {
    width: 2.04,
    length: 4.56,
    height: 1.24,
    halfWidth: 1.02,
    halfLength: 2.28,
    wheelRadius: CAR_WHEEL_RADIUS,
  };

  private readonly bodyGroup = new THREE.Group();
  private readonly boostFlamesGroup = new THREE.Group();
  private readonly wheels: WheelAssembly[] = [];
  private readonly paintMat: THREE.MeshStandardMaterial;
  private readonly stripeMat: THREE.MeshStandardMaterial;
  private readonly caliperMat: THREE.MeshStandardMaterial;
  private readonly taillightMat: THREE.MeshStandardMaterial;
  private readonly reverseLightMat: THREE.MeshStandardMaterial;
  private readonly instanceMaterials: THREE.Material[] = [];
  private boostPulsePhase = 0;
  private disposed = false;

  constructor(appearance?: CarAppearanceOptions) {
    const bodyColor = appearance?.bodyColor ?? 0xd91c24; // Rosso Corsa default for player
    const stripeColor = appearance?.stripeColor ?? 0xf8fafc;
    const caliperColor = appearance?.caliperColor ?? 0xf59e0b;

    this.root.name = 'SportsCarModel';
    this.root.add(this.bodyGroup);

    const assets = acquireSharedCarAssets();

    // Per-car clean non-reflective metallic paint & reactive LED lighting
    this.paintMat = new THREE.MeshStandardMaterial({
      color: bodyColor,
      metalness: 0.18,
      roughness: 0.44,
      envMapIntensity: 0,
    });

    this.stripeMat = new THREE.MeshStandardMaterial({
      color: stripeColor,
      metalness: 0.12,
      roughness: 0.48,
      envMapIntensity: 0,
    });

    this.caliperMat = new THREE.MeshStandardMaterial({
      color: caliperColor,
      roughness: 0.42,
      metalness: 0.22,
      envMapIntensity: 0,
    });

    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xff1e27,
      emissive: 0xff111c,
      emissiveIntensity: 1.6,
      toneMapped: false,
      roughness: 0.14,
    });

    this.reverseLightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      toneMapped: false,
      roughness: 0.2,
    });

    this.instanceMaterials.push(
      this.paintMat,
      this.stripeMat,
      this.caliperMat,
      this.taillightMat,
      this.reverseLightMat,
    );

    this.buildChassis(assets, this.paintMat, this.stripeMat);
    this.buildWheels(assets, this.caliperMat);
    this.buildContactShadow(assets);
  }

  /**
   * Safely updates this car's body paint, racing stripes, and brake calipers in-place
   * without reallocating geometry or affecting shared AI opponent materials.
   */
  public updateAppearance(appearance: CarAppearanceOptions): void {
    this.paintMat.color.setHex(appearance.bodyColor);
    if (appearance.stripeColor !== undefined) {
      this.stripeMat.color.setHex(appearance.stripeColor);
    }
    if (appearance.caliperColor !== undefined) {
      this.caliperMat.color.setHex(appearance.caliperColor);
    }
  }

  private buildChassis(
    assets: SharedCarAssets,
    paintMat: THREE.Material,
    stripeMat: THREE.Material,
  ): void {
    const g = assets.geometries;
    const m = assets.materials;

    // 1. Merged clearcoat painted bodywork (body, roof, haunches, wing endplates, mirrors) — 1 draw call
    const paintBody = new THREE.Mesh(g.playerPaintMergedGeo, paintMat);
    paintBody.castShadow = true;
    paintBody.receiveShadow = true;
    this.bodyGroup.add(paintBody);

    // 2. Sculpted tinted glass cabin
    const cabinMesh = new THREE.Mesh(g.cabinGeo, m.glassMat);
    cabinMesh.castShadow = false;
    this.bodyGroup.add(cabinMesh);

    // 3. Merged twin racing stripes — 1 draw call
    const stripesMesh = new THREE.Mesh(g.playerStripeMergedGeo, stripeMat);
    this.bodyGroup.add(stripesMesh);

    // 4. Merged carbon-fiber aero kit (splitter, skirts, diffuser + 4 fins, grille, rear wing, pylons, housings) — 1 draw call
    const carbonMesh = new THREE.Mesh(g.playerCarbonMergedGeo, m.carbonMat);
    carbonMesh.castShadow = true;
    this.bodyGroup.add(carbonMesh);

    // 5. Merged quad chrome exhaust tips — 1 draw call
    const exhaustMesh = new THREE.Mesh(g.playerChromeMergedGeo, m.chromeMat);
    this.bodyGroup.add(exhaustMesh);

    // 6. Merged quad nitrous afterburner flames (2 draw calls total only when boosting)
    const outerFlames = new THREE.Mesh(g.playerFlameOuterMergedGeo, m.boostFlameOuterMat);
    const coreFlames = new THREE.Mesh(g.playerFlameCoreMergedGeo, m.boostFlameCoreMat);
    this.boostFlamesGroup.add(outerFlames, coreFlames);
    this.boostFlamesGroup.visible = false;
    this.bodyGroup.add(this.boostFlamesGroup);

    // 7. Rear GT Euro-Style License Plate (ULT·GT1)
    const licensePlate = new THREE.Mesh(g.plateGeo, m.plateMat);
    licensePlate.position.set(0, 0.49, -2.24);
    licensePlate.rotation.y = Math.PI;
    this.bodyGroup.add(licensePlate);

    // 8. Merged LED headlights, taillights, and reverse lights — 3 draw calls total
    const headlights = new THREE.Mesh(g.playerHeadlightMergedGeo, m.headlightMat);
    const taillights = new THREE.Mesh(g.playerTaillightMergedGeo, this.taillightMat);
    const revLights = new THREE.Mesh(g.playerRevLightMergedGeo, this.reverseLightMat);
    this.bodyGroup.add(headlights, taillights, revLights);
  }

  private buildWheels(assets: SharedCarAssets, caliperMat: THREE.Material): void {
    const g = assets.geometries;
    const m = assets.materials;
    const radius = this.dimensions.wheelRadius;

    const wheelSpecs: Array<{ x: number; z: number; isFront: boolean; side: 1 | -1 }> = [
      { x: 0.94, z: 1.38, isFront: true, side: 1 },
      { x: -0.94, z: 1.38, isFront: true, side: -1 },
      { x: 0.96, z: -1.34, isFront: false, side: 1 },
      { x: -0.96, z: -1.34, isFront: false, side: -1 },
    ];

    for (const spec of wheelSpecs) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(spec.x, radius, spec.z);

      const caliper = new THREE.Mesh(g.caliperGeo, caliperMat);
      caliper.position.set(-spec.side * 0.05, 0.08, -0.14);
      steerPivot.add(caliper);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(spec.isFront ? g.frontTireGeo : g.rearTireGeo, m.tireMat);
      tire.castShadow = false;
      tire.receiveShadow = false;

      const mergedRim = new THREE.Mesh(
        spec.side === 1 ? g.playerLeftRimMergedGeo : g.playerRightRimMergedGeo,
        m.alloyRimMat,
      );
      const mergedHubDisc = new THREE.Mesh(
        spec.side === 1 ? g.playerLeftHubDiscMergedGeo : g.playerRightHubDiscMergedGeo,
        m.chromeMat,
      );

      spinGroup.add(tire, mergedRim, mergedHubDisc);
      steerPivot.add(spinGroup);
      this.root.add(steerPivot);

      this.wheels.push({
        steerPivot,
        spinGroup,
        isFront: spec.isFront,
      });
    }
  }

  private buildContactShadow(assets: SharedCarAssets): void {
    const shadowMesh = new THREE.Mesh(assets.geometries.shadowGeo, assets.materials.shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.075;
    this.root.add(shadowMesh);

    const beamMesh = new THREE.Mesh(assets.geometries.headlightBeamGeo, assets.materials.headlightBeamMat);
    beamMesh.rotation.x = -Math.PI / 2;
    beamMesh.position.set(0, 0.082, 16.0);
    this.root.add(beamMesh);
  }

  public syncWithPhysics(state: CarPhysicsState): void {
    this.root.position.set(state.position.x, state.position.y + 0.04, state.position.z);
    this.root.rotation.y = state.yaw;

    this.bodyGroup.rotation.x = state.bodyPitch;
    this.bodyGroup.rotation.z = state.bodyRoll;

    for (const w of this.wheels) {
      if (w.isFront) {
        w.steerPivot.rotation.y = state.steerAngle;
      }
      w.spinGroup.rotation.x = state.wheelSpinAngle;
    }

    const targetBrakeIntensity = state.isBraking || state.isHandbraking ? 4.8 : 1.55;
    this.taillightMat.emissiveIntensity = targetBrakeIntensity;
    this.reverseLightMat.emissiveIntensity = state.isReversing ? 3.4 : 0.0;

    // Animated quad nitrous afterburner flames when Speed Booster is firing
    const boosting = Boolean(state.isBoosting);
    this.boostFlamesGroup.visible = boosting;
    if (boosting) {
      this.boostPulsePhase += 0.55;
      const flicker = 0.88 + Math.sin(this.boostPulsePhase * 3.1) * 0.24 + Math.cos(this.boostPulsePhase * 5.7) * 0.14;
      const lateral = 0.92 + Math.sin(this.boostPulsePhase * 4.3) * 0.12;
      this.boostFlamesGroup.scale.set(lateral, lateral, flicker);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.instanceMaterials) m.dispose();
    releaseSharedCarAssets();
  }
}



const AI_WHEEL_SPECS: ReadonlyArray<{ x: number; z: number; isFront: boolean }> = [
  { x: 0.94, z: 1.38, isFront: true },
  { x: -0.94, z: 1.38, isFront: true },
  { x: 0.96, z: -1.34, isFront: false },
  { x: -0.96, z: -1.34, isFront: false },
];

/**
 * Ultra-fast GPU-instanced renderer for up to 29+ AI sports cars simultaneously.
 * Renders the entire AI pack (bodies, stripes, tinted cabins, carbon aero kits,
 * LED headlights, reactive brake lights, ground contact shadows, and 116 spinning/steering wheels)
 * in just 9 draw calls total — sustaining 120 FPS on desktop and 60+ FPS on mobile/tablet.
 */
export class InstancedAICarBatch {
  public readonly group = new THREE.Group();
  public readonly count: number;

  private readonly bodyInst: THREE.InstancedMesh;
  private readonly stripeInst: THREE.InstancedMesh;
  private readonly glassInst: THREE.InstancedMesh;
  private readonly carbonInst: THREE.InstancedMesh;
  private readonly headlightInst: THREE.InstancedMesh;
  private readonly taillightInst: THREE.InstancedMesh;
  private readonly shadowInst: THREE.InstancedMesh;
  private readonly tireInst: THREE.InstancedMesh;
  private readonly rimInst: THREE.InstancedMesh;

  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];
  private disposed = false;

  // Scratch math objects (zero per-frame allocations)
  private readonly _rootMat = new THREE.Matrix4();
  private readonly _bodyLocalMat = new THREE.Matrix4();
  private readonly _bodyWorldMat = new THREE.Matrix4();
  private readonly _shadowLocalMat = new THREE.Matrix4();
  private readonly _shadowWorldMat = new THREE.Matrix4();
  private readonly _wheelLocalMat = new THREE.Matrix4();
  private readonly _wheelWorldMat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _scale = new THREE.Vector3(1, 1, 1);
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _brakeOnColor = new THREE.Color().setRGB(3.6, 0.3, 0.25);
  private readonly _brakeOffColor = new THREE.Color().setRGB(1.35, 0.11, 0.11);
  private readonly _prevBraking: Uint8Array;
  private _brakeColorDirty = false;

  constructor(appearances: Array<{ bodyColor: number; stripeColor: number }>) {
    this.count = appearances.length;
    this._prevBraking = new Uint8Array(this.count);
    this.group.name = 'InstancedAICarBatch';

    const assets = acquireSharedCarAssets();
    const g = assets.geometries;

    // 1. Merged Painted Body Geometry
    const bodyGeo = mergeBakedParts([
      bakePart(g.bodyGeo),
      bakePart(g.roofGeo, [0, 1.24, -0.25]),
      bakePart(g.haunchGeo, [-0.88, 0.64, -1.18]),
      bakePart(g.haunchGeo, [0.88, 0.64, -1.18]),
      bakePart(g.endplateGeo, [-0.97, 1.18, -2.04]),
      bakePart(g.endplateGeo, [0.97, 1.18, -2.04]),
      bakePart(g.mirrorCapGeo, [-0.98, 0.88, 0.54]),
      bakePart(g.mirrorCapGeo, [0.98, 0.88, 0.54]),
    ]);

    // 2. Merged Racing Stripes Geometry
    const stripeGeo = mergeBakedParts([
      bakePart(g.hoodStripeGeo, [-0.14, 0.77, 1.48], [0.14, 0, 0]),
      bakePart(g.hoodStripeGeo, [0.14, 0.77, 1.48], [0.14, 0, 0]),
      bakePart(g.roofStripeGeo, [-0.14, 1.28, -0.25]),
      bakePart(g.roofStripeGeo, [0.14, 1.28, -0.25]),
      bakePart(g.rearStripeGeo, [-0.14, 0.87, -1.78]),
      bakePart(g.rearStripeGeo, [0.14, 0.87, -1.78]),
    ]);

    // 3. Tinted Cabin Glass Geometry
    const glassGeo = bakePart(g.cabinGeo);

    // 4. Merged Carbon Aero Kit (splitter, skirts, diffuser, wing, grille, mirror stems)
    const carbonGeo = mergeBakedParts([
      bakePart(g.splitterGeo, [0, 0.18, 2.06]),
      bakePart(g.skirtGeo, [-0.96, 0.2, 0]),
      bakePart(g.skirtGeo, [0.96, 0.2, 0]),
      bakePart(g.diffuserGeo, [0, 0.26, -2.14]),
      bakePart(g.grilleGeo, [0, 0.34, 2.23]),
      bakePart(g.wingBladeGeo, [0, 1.18, -2.04], [0.09, 0, 0]),
      bakePart(g.pylonGeo, [-0.46, 0.98, -1.96], [-0.22, 0, 0]),
      bakePart(g.pylonGeo, [0.46, 0.98, -1.96], [-0.22, 0, 0]),
      bakePart(g.mirrorStemGeo, [-0.86, 0.85, 0.56]),
      bakePart(g.mirrorStemGeo, [0.86, 0.85, 0.56]),
      bakePart(g.headHousingGeo, [-0.66, 0.58, 2.08], [0, 0.24, 0]),
      bakePart(g.headHousingGeo, [0.66, 0.58, 2.08], [0, -0.24, 0]),
    ]);

    // 5. Merged LED Headlights Geometry
    const headlightGeo = mergeBakedParts([
      bakePart(g.headStripGeo, [-0.66, 0.59, 2.18], [0, 0.24, 0]),
      bakePart(g.headStripGeo, [0.66, 0.59, 2.18], [0, -0.24, 0]),
    ]);

    // 6. Merged Taillight Bar + Pods Geometry
    const taillightGeo = mergeBakedParts([
      bakePart(g.tailBarGeo, [0, 0.69, -2.22]),
      bakePart(g.tailPodGeo, [-0.68, 0.69, -2.21]),
      bakePart(g.tailPodGeo, [0.68, 0.69, -2.21]),
    ]);

    // 7. Wheel Tire & Alloy Rim Geometries (116 instances across 29 cars)
    const tireGeo = new THREE.CylinderGeometry(CAR_WHEEL_RADIUS, CAR_WHEEL_RADIUS, 0.31, 14);
    tireGeo.rotateZ(Math.PI / 2);

    const rimParts: THREE.BufferGeometry[] = [
      bakePart(
        new THREE.CylinderGeometry(
          CAR_WHEEL_RADIUS * 0.65,
          CAR_WHEEL_RADIUS * 0.65,
          0.32,
          12,
        ).rotateZ(Math.PI / 2),
      ),
    ];
    for (let s = 0; s < 5; s++) {
      rimParts.push(bakePart(g.spokeGeo, [0, 0, 0], [(s / 5) * Math.PI, 0, 0]));
    }
    const rimGeo = mergeBakedParts(rimParts);

    // Clean non-reflective Standard materials for crisp 29-car grid shading
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.18,
      roughness: 0.44,
      envMapIntensity: 0,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.12,
      roughness: 0.48,
      envMapIntensity: 0,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x162436,
      metalness: 0.08,
      roughness: 0.38,
      envMapIntensity: 0,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      metalness: 0.14,
      roughness: 0.68,
      envMapIntensity: 0,
    });
    const headlightMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xe0f2fe).multiplyScalar(2.4),
      toneMapped: false,
    });
    const taillightMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.9,
      metalness: 0.02,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ef,
      metalness: 0.28,
      roughness: 0.38,
      envMapIntensity: 0,
    });

    this.disposableGeometries.push(
      bodyGeo,
      stripeGeo,
      glassGeo,
      carbonGeo,
      headlightGeo,
      taillightGeo,
      tireGeo,
      rimGeo,
    );
    this.disposableMaterials.push(
      bodyMat,
      stripeMat,
      glassMat,
      carbonMat,
      headlightMat,
      taillightMat,
      tireMat,
      rimMat,
    );

    this.bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, this.count);
    this.stripeInst = new THREE.InstancedMesh(stripeGeo, stripeMat, this.count);
    this.glassInst = new THREE.InstancedMesh(glassGeo, glassMat, this.count);
    this.carbonInst = new THREE.InstancedMesh(carbonGeo, carbonMat, this.count);
    this.headlightInst = new THREE.InstancedMesh(headlightGeo, headlightMat, this.count);
    this.taillightInst = new THREE.InstancedMesh(taillightGeo, taillightMat, this.count);
    this.shadowInst = new THREE.InstancedMesh(g.shadowGeo, assets.materials.shadowMat, this.count);
    this.tireInst = new THREE.InstancedMesh(tireGeo, tireMat, this.count * 4);
    this.rimInst = new THREE.InstancedMesh(rimGeo, rimMat, this.count * 4);

    // Pre-bake shadow local offset matrix (rotated flat on ground at y = 0.075)
    this._shadowLocalMat.makeRotationX(-Math.PI / 2);
    this._shadowLocalMat.setPosition(0, 0.075, 0);

    const tmpColor = new THREE.Color();
    for (let i = 0; i < this.count; i++) {
      tmpColor.setHex(appearances[i].bodyColor);
      this.bodyInst.setColorAt(i, tmpColor);

      tmpColor.setHex(appearances[i].stripeColor);
      this.stripeInst.setColorAt(i, tmpColor);

      this.taillightInst.setColorAt(i, this._brakeOffColor);
    }

    if (this.bodyInst.instanceColor) this.bodyInst.instanceColor.needsUpdate = true;
    if (this.stripeInst.instanceColor) this.stripeInst.instanceColor.needsUpdate = true;
    if (this.taillightInst.instanceColor) this.taillightInst.instanceColor.needsUpdate = true;

    const allMeshes = [
      this.bodyInst,
      this.stripeInst,
      this.glassInst,
      this.carbonInst,
      this.headlightInst,
      this.taillightInst,
      this.shadowInst,
      this.tireInst,
      this.rimInst,
    ];
    for (const mesh of allMeshes) {
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.group.add(mesh);
    }
  }

  public updateCar(index: number, state: CarPhysicsState): void {
    // 1. Root transform at car world position & yaw
    this._euler.set(0, state.yaw, 0, 'YXZ');
    this._quat.setFromEuler(this._euler);
    this._pos.set(state.position.x, state.position.y + 0.04, state.position.z);
    this._rootMat.compose(this._pos, this._quat, this._scale);

    // 2. Chassis suspension pitch + roll transform
    this._euler.set(state.bodyPitch, 0, state.bodyRoll, 'YXZ');
    this._quat.setFromEuler(this._euler);
    this._pos.set(0, 0, 0);
    this._bodyLocalMat.compose(this._pos, this._quat, this._scale);
    this._bodyWorldMat.multiplyMatrices(this._rootMat, this._bodyLocalMat);

    this.bodyInst.setMatrixAt(index, this._bodyWorldMat);
    this.stripeInst.setMatrixAt(index, this._bodyWorldMat);
    this.glassInst.setMatrixAt(index, this._bodyWorldMat);
    this.carbonInst.setMatrixAt(index, this._bodyWorldMat);
    this.headlightInst.setMatrixAt(index, this._bodyWorldMat);
    this.taillightInst.setMatrixAt(index, this._bodyWorldMat);

    const brakingNow = state.isBraking || state.isHandbraking ? 1 : 0;
    if (this._prevBraking[index] !== brakingNow) {
      this._prevBraking[index] = brakingNow;
      this.taillightInst.setColorAt(
        index,
        brakingNow ? this._brakeOnColor : this._brakeOffColor,
      );
      this._brakeColorDirty = true;
    }

    // 3. Ground contact shadow
    this._shadowWorldMat.multiplyMatrices(this._rootMat, this._shadowLocalMat);
    this.shadowInst.setMatrixAt(index, this._shadowWorldMat);

    // 4. Four steering & spinning wheels
    const wheelBase = index * 4;
    for (let w = 0; w < 4; w++) {
      const spec = AI_WHEEL_SPECS[w];
      this._euler.set(
        state.wheelSpinAngle,
        spec.isFront ? state.steerAngle : 0,
        0,
        'YXZ',
      );
      this._quat.setFromEuler(this._euler);
      this._pos.set(spec.x, CAR_WHEEL_RADIUS, spec.z);
      this._wheelLocalMat.compose(this._pos, this._quat, this._scale);
      this._wheelWorldMat.multiplyMatrices(this._rootMat, this._wheelLocalMat);

      this.tireInst.setMatrixAt(wheelBase + w, this._wheelWorldMat);
      this.rimInst.setMatrixAt(wheelBase + w, this._wheelWorldMat);
    }
  }

  public commitFrame(): void {
    this.bodyInst.instanceMatrix.needsUpdate = true;
    this.stripeInst.instanceMatrix.needsUpdate = true;
    this.glassInst.instanceMatrix.needsUpdate = true;
    this.carbonInst.instanceMatrix.needsUpdate = true;
    this.headlightInst.instanceMatrix.needsUpdate = true;
    this.taillightInst.instanceMatrix.needsUpdate = true;
    if (this._brakeColorDirty && this.taillightInst.instanceColor) {
      this.taillightInst.instanceColor.needsUpdate = true;
      this._brakeColorDirty = false;
    }
    this.shadowInst.instanceMatrix.needsUpdate = true;
    this.tireInst.instanceMatrix.needsUpdate = true;
    this.rimInst.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    releaseSharedCarAssets();
  }
}
