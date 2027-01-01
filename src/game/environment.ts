import * as THREE from 'three';
import type { RaceTrack } from './track';
import type { GamePhase } from './types';
import {
  createBannerTexture,
  createBarkTextures,
  createCloudNoiseTexture,
  createConcreteNormalTexture,
  createGrandstandTexture,
  createGrassTexture,
  createPitBuildingTexture,
  createRockBumpTexture,
  createWaterNormalTexture,
} from './textures';

/**
 * Deterministic PRNG so scenery layout is always balanced and repeatable.
 */
function createRng(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export class RacingEnvironment {
  public readonly group = new THREE.Group();

  private readonly track: RaceTrack;
  private readonly isSoftwareGl: boolean;
  private readonly isMobileDevice: boolean;
  private readonly isLowEndDevice: boolean;
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];
  private readonly disposableTextures: THREE.Texture[] = [];
  private readonly animatedUniforms: Array<{ value: number }> = [];
  private waterNormalTex: THREE.DataTexture | null = null;

  constructor(
    track: RaceTrack,
    maxAnisotropy: number,
    isSoftwareGl = false,
    isMobileDevice = false,
    isLowEndDevice = false,
  ) {
    this.track = track;
    this.isSoftwareGl = isSoftwareGl;
    this.isMobileDevice = isMobileDevice;
    this.isLowEndDevice = isLowEndDevice;
    this.group.name = 'RacingEnvironmentGroup';

    this.buildSkyDome();
    this.buildTerrainAndLake(maxAnisotropy);
    this.buildDistantAlpinePeaks();
    this.buildCircuitBuildings(maxAnisotropy);
    this.buildFloodlightTowers();
    this.buildTracksideBillboards(maxAnisotropy);
    this.buildInstancedForestAndRocks(maxAnisotropy);
    this.buildMeadowFloraAndFlags();
    this.buildVolumetricMist();

    // Freeze all static scenery matrices once so Three.js skips traversal overhead at 150+ FPS
    this.group.updateMatrixWorld(true);
    this.group.traverse((obj) => {
      obj.matrixAutoUpdate = false;
    });
  }

  /**
   * Computes smooth surrounding hill elevation across the alpine valley while guaranteeing
   * ZERO mountain/track overlap: an ultra-safe 118m flat corridor around every single meter
   * of the 68m-wide circuit ensures no terrain triangle can ever bridge or clip across the road.
   */
  public groundHeightAt(x: number, z: number): number {
    const distToTrack = this.track.getDistanceToCenterline(x, z);
    // 39m barrier + 87m terrain cell diagonal + safety buffer = 128m strictly flat apron
    const flatCorridor = 128.0;
    if (distToTrack <= flatCorridor) return 0;

    // Keep the pit/grandstand plaza near the main straight completely flat
    if (x > -180 && x < 180 && z > -650 && z < 440) {
      const plazaBlend = THREE.MathUtils.smoothstep(
        Math.max(Math.abs(x) - 125, 0),
        0,
        55,
      );
      if (plazaBlend < 0.01) return 0;
    }

    // Scenic alpine valley lake nestled inside the open interior basin around (430, 210)
    const lakeDx = (x - 430) / 195;
    const lakeDz = (z - 210) / 215;
    const lakeR = Math.sqrt(lakeDx * lakeDx + lakeDz * lakeDz);
    if (lakeR < 1.15 && distToTrack > 128) {
      const depth = (1 - THREE.MathUtils.smoothstep(lakeR, 0.55, 1.15)) * -10.5;
      const trackFade = THREE.MathUtils.smoothstep(distToTrack, 128, 195);
      return depth * trackFade;
    }

    // Cubic-eased embankment rise starting well outside the 128m road corridor
    const linearBlend = THREE.MathUtils.smoothstep(distToTrack, flatCorridor, 380);
    const blend = linearBlend * linearBlend;
    const outerRim = THREE.MathUtils.smoothstep(Math.hypot(x - 360, z - 215), 1180, 1950);

    const wave1 = Math.sin(x * 0.002 + 0.7) * Math.cos(z * 0.0019 - 0.4);
    const wave2 = Math.sin(x * 0.004 - z * 0.003) * 0.45;
    const wave3 = Math.cos(x * 0.001 + z * 0.0011) * 1.12;

    const hillBase = Math.max(0, (wave1 + wave2 + wave3 + 1.05) * 42.0);
    const mountainRim =
      outerRim * (155 + Math.abs(Math.sin(x * 0.002) * Math.cos(z * 0.002)) * 185);

    return (hillBase + mountainRim) * blend;
  }

  /**
   * Real procedural night-twilight sky dome with twinkling starfield, crisp moon + lunar corona,
   * and volumetric raymarched clouds catching silver-blue moonlight (single draw call, depth-tested).
   */
  private buildSkyDome(): void {
    const uTime = { value: 0 };
    this.animatedUniforms.push(uTime);

    const cloudNoiseTex = createCloudNoiseTexture();
    this.disposableTextures.push(cloudNoiseTex);

    const cloudSteps =
      this.isSoftwareGl || this.isLowEndDevice ? 3 : this.isMobileDevice ? 4 : 5;
    const skyGeo = new THREE.SphereGeometry(3400, 24, 14);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime,
        uMoonDir: { value: new THREE.Vector3(-0.46, 0.34, -0.82).normalize() },
        uCloudNoise: { value: cloudNoiseTex },
      },
      defines: {
        CLOUD_STEPS: cloudSteps,
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uMoonDir;
        uniform sampler2D uCloudNoise;
        varying vec3 vWorldDir;

        float sampleCloudTex(vec3 p, vec2 windUv) {
          vec2 uv1 = p.xz * 0.21 + windUv + vec2(p.y * 0.13, -p.y * 0.09);
          vec2 uv2 = p.xz * 0.49 - windUv * 1.35 + vec2(-p.y * 0.17, p.y * 0.11);
          float macro = texture2D(uCloudNoise, uv1).r;
          float billow = texture2D(uCloudNoise, uv2).g;
          float density = macro * 0.68 + billow * 0.32;
          return smoothstep(0.49, 0.77, density);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = max(dir.y, 0.0);

          // Rich twilight-to-moonlit alpine sky gradient (horizon matched to scene.fog #1a2c48)
          vec3 zenithCol = vec3(0.025, 0.055, 0.145);
          vec3 midCol = vec3(0.068, 0.135, 0.275);
          vec3 horizonCol = vec3(0.115, 0.195, 0.335);
          vec3 groundCol = vec3(0.055, 0.085, 0.135);

          vec3 sky = mix(horizonCol, midCol, smoothstep(0.0, 0.28, elev));
          sky = mix(sky, zenithCol, smoothstep(0.24, 0.85, elev));
          if (dir.y < 0.0) {
            sky = mix(horizonCol, groundCol, smoothstep(0.0, -0.18, dir.y));
          }

          // Fast crisp upper-sky starfield (single 2D hash, zero 3D loops)
          if (dir.y > 0.06) {
            vec2 starUv = (dir.xz / (dir.y + 0.38)) * 96.0;
            vec2 starCell = floor(starUv);
            float starHash = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
            if (starHash > 0.986) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + starHash * 95.0);
              float starVis = smoothstep(0.06, 0.35, dir.y) * (starHash - 0.986) * 70.0;
              sky += vec3(0.78, 0.86, 1.0) * starVis * twinkle;
            }
          }

          // Glowing silver Full Moon disc & atmospheric lunar corona
          float moonDot = max(dot(dir, uMoonDir), 0.0);
          float moonDotSq = moonDot * moonDot;
          float moonPow4 = moonDotSq * moonDotSq;
          float moonPow12 = moonPow4 * moonPow4 * moonPow4;
          float corona = moonPow12 * 0.22 + pow(moonDot, 64.0) * 0.52;
          float moonDisc = smoothstep(0.9982, 0.9989, moonDot);
          sky += vec3(0.42, 0.60, 0.92) * corona;
          sky += vec3(1.18, 1.24, 1.32) * moonDisc;

          // Hardware-filtered volumetric raymarched clouds catching silver-blue moonlight
          if (dir.y > 0.02) {
            float rayMin = 1.15 / max(dir.y, 0.06);
            float rayMax = 2.02 / max(dir.y, 0.06);
            float stepLen = (rayMax - rayMin) / float(CLOUD_STEPS);
            vec2 windUv = vec2(uTime * 0.008, uTime * 0.0036);
            float phase = 0.38 + 0.92 * (moonPow4 * moonDot * moonDot);

            vec3 cloudAccum = vec3(0.0);
            float transmittance = 1.0;

            for (int i = 0; i < CLOUD_STEPS; i++) {
              float t = rayMin + (float(i) + 0.5) * stepLen;
              vec3 pos = dir * t;
              float dens = sampleCloudTex(pos, windUv);
              if (dens > 0.03) {
                // Single directional offset lookup toward the moon for self-shadowing & bright silver rims
                float sunDens = texture2D(
                  uCloudNoise,
                  (pos.xz + uMoonDir.xz * 0.22) * 0.21 + windUv + vec2(pos.y * 0.13, -pos.y * 0.09)
                ).r;
                float lightEnergy = exp(-smoothstep(0.45, 0.8, sunDens) * 1.9);
                vec3 shadowBase = vec3(0.08, 0.13, 0.24);
                vec3 moonLit = vec3(0.78, 0.88, 1.05) * (0.45 + lightEnergy * phase);
                vec3 sampleCol = mix(shadowBase, moonLit, clamp(lightEnergy * 0.88 + 0.15, 0.0, 1.0));

                float alpha = 1.0 - exp(-dens * 0.52);
                cloudAccum += transmittance * sampleCol * alpha;
                transmittance *= (1.0 - alpha);
                if (transmittance < 0.05) break;
              }
            }

            float horizonFade = smoothstep(0.02, 0.14, dir.y);
            sky = mix(sky, cloudAccum + sky * transmittance, horizonFade);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      depthTest: true,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.position.set(360, -80, 215);
    this.group.add(skyMesh);

    this.disposableGeometries.push(skyGeo);
    this.disposableMaterials.push(skyMat);
  }

  private buildTerrainAndLake(maxAnisotropy: number): void {
    const grassTex = createGrassTexture(maxAnisotropy);
    grassTex.repeat.set(96, 96);
    const waterNormalTex = createWaterNormalTexture(maxAnisotropy);
    this.waterNormalTex = waterNormalTex;
    this.disposableTextures.push(grassTex, waterNormalTex);

    // Wide 3800m x 3800m displaced alpine valley (64x64 grid -> 2.25x fewer triangles, 128m flat corridor -> zero road clipping)
    const size = 3800;
    const segments = 64;
    const terrainGeo = new THREE.PlaneGeometry(size, size, segments, segments);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const heights = new Float32Array(pos.count);
    const centerX = 360;
    const centerZ = 215;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      const wy = this.groundHeightAt(wx, wz);
      heights[i] = wy;

      // Sink flat roadbed slightly (-0.36m) below the asphalt & shoulder ribbons so terrain never pokes through
      const finalY = wy <= 0.02 ? wy - 0.36 : wy - 0.14;
      pos.setXYZ(i, wx, finalY, wz);
    }

    // Compute normals BEFORE vertex coloring so steep faces receive realistic granite/slate rock shading
    terrainGeo.computeVertexNormals();
    const norm = terrainGeo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();
    const rockColor = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wy = heights[i];
      const slope = 1.0 - Math.max(0, norm.getY(i));

      if (wy < -1.2) {
        color.setRGB(0.68, 0.64, 0.52); // sandy lakebed/shore
      } else if (wy < 40) {
        const t = Math.max(0, wy) / 40;
        color.setRGB(
          THREE.MathUtils.lerp(0.86, 0.72, t),
          THREE.MathUtils.lerp(0.98, 0.84, t),
          THREE.MathUtils.lerp(0.74, 0.58, t),
        ); // lush emerald-olive valley
      } else if (wy < 115) {
        const t = (wy - 40) / 75;
        color.setRGB(
          THREE.MathUtils.lerp(0.72, 0.66, t),
          THREE.MathUtils.lerp(0.84, 0.64, t),
          THREE.MathUtils.lerp(0.58, 0.5, t),
        ); // golden-brown alpine turf
      } else if (wy < 165) {
        const t = (wy - 115) / 50;
        color.setRGB(
          THREE.MathUtils.lerp(0.66, 0.56, t),
          THREE.MathUtils.lerp(0.64, 0.58, t),
          THREE.MathUtils.lerp(0.5, 0.62, t),
        ); // high-altitude scree & slate
      } else {
        const snowT = THREE.MathUtils.smoothstep(wy, 165, 225);
        color.setRGB(
          THREE.MathUtils.lerp(0.56, 0.9, snowT),
          THREE.MathUtils.lerp(0.58, 0.94, snowT),
          THREE.MathUtils.lerp(0.62, 0.99, snowT),
        ); // crisp snow caps with subtle cool blue shadow tint
      }

      // Blend steep cliffs into weathered granite/slate rock even at lower elevations
      if (slope > 0.14 && wy > 1.0) {
        const rockBlend = THREE.MathUtils.smoothstep(slope, 0.14, 0.34);
        rockColor.setRGB(0.46, 0.48, 0.52);
        color.lerp(rockColor, rockBlend * (wy > 175 ? 0.55 : 0.88));
      }

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.03,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    // Player car shadow only falls on road/curbs/shoulders — skipping shadow sampling on terrain saves frame time
    terrainMesh.receiveShadow = false;
    this.group.add(terrainMesh);
    this.disposableGeometries.push(terrainGeo);
    this.disposableMaterials.push(terrainMat);

    // Scenic deep alpine sapphire-teal valley lake with animated ripple normal PBR (non-reflective)
    const lakeGeo = new THREE.CircleGeometry(210, 32);
    lakeGeo.rotateX(-Math.PI / 2);
    lakeGeo.scale(0.9, 1, 1.0);
    const lakeMat = new THREE.MeshStandardMaterial({
      color: 0x0a395c,
      normalMap: this.isLowEndDevice ? null : waterNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.48,
      metalness: 0.08,
      envMapIntensity: 0,
    });
    const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
    lakeMesh.position.set(430, -3.2, 210);
    this.group.add(lakeMesh);
    this.disposableGeometries.push(lakeGeo);
    this.disposableMaterials.push(lakeMat);

    // Shoreline granite stones around outer lake perimeter (strictly distToTrack > 128m)
    const shoreRng = createRng(33019);
    const shoreRocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }> = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 + (shoreRng() - 0.5) * 0.12;
      const rx = 430 + Math.cos(a) * (174 + shoreRng() * 24);
      const rz = 210 + Math.sin(a) * (190 + shoreRng() * 26);
      if (this.track.getDistanceToCenterline(rx, rz) <= 128) continue;
      const ry = this.groundHeightAt(rx, rz);
      if (ry < -4.5 || ry > 1.5) continue;
      shoreRocks.push({
        x: rx,
        y: ry,
        z: rz,
        sx: 2.8 + shoreRng() * 5.2,
        sy: 1.4 + shoreRng() * 2.6,
        sz: 2.8 + shoreRng() * 4.8,
        rotY: shoreRng() * Math.PI * 2,
      });
    }
    if (shoreRocks.length > 0) {
      const shoreGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const shoreMat = new THREE.MeshStandardMaterial({
        color: 0x868c92,
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true,
      });
      const shoreInst = new THREE.InstancedMesh(shoreGeo, shoreMat, shoreRocks.length);
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      for (let i = 0; i < shoreRocks.length; i++) {
        const r = shoreRocks[i];
        dummy.position.set(r.x, r.y + r.sy * 0.18, r.z);
        dummy.rotation.set(shoreRng() * 0.35, r.rotY, shoreRng() * 0.35);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        shoreInst.setMatrixAt(i, dummy.matrix);
        const shade = 0.72 + shoreRng() * 0.28;
        tint.setRGB(shade, shade * 0.99, shade * 0.96);
        shoreInst.setColorAt(i, tint);
      }
      shoreInst.instanceMatrix.needsUpdate = true;
      if (shoreInst.instanceColor) shoreInst.instanceColor.needsUpdate = true;
      shoreInst.computeBoundingSphere();
      this.group.add(shoreInst);
      this.disposableGeometries.push(shoreGeo);
      this.disposableMaterials.push(shoreMat);
    }
  }

  /**
   * Two-layer Alpine Mountain Range ringing the outer horizon (inner rugged rocky ridges +
   * outer towering snow-capped peaks), strictly outside 380m+ clearance from every track point.
   */
  private buildDistantAlpinePeaks(): void {
    const rand = createRng(99317);
    interface PeakPlacement {
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
      isOuter: boolean;
    }
    const innerPlacements: PeakPlacement[] = [];
    const outerPlacements: PeakPlacement[] = [];

    // Inner rugged rocky foothills ring (1280-1600m)
    const innerCount = 24;
    for (let i = 0; i < innerCount; i++) {
      const angle = (i / innerCount) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const radius = 1280 + rand() * 320;
      const mx = 360 + Math.cos(angle) * radius;
      const mz = 215 + Math.sin(angle) * radius;
      if (this.track.getDistanceToCenterline(mx, mz) < 380) continue;

      const baseW = 240 + rand() * 210;
      const height = 145 + rand() * 145;
      innerPlacements.push({
        x: mx,
        y: -18,
        z: mz,
        sx: baseW,
        sy: height,
        sz: baseW * (0.78 + rand() * 0.42),
        rotY: rand() * Math.PI * 2,
        isOuter: false,
      });
    }

    // Outer towering snow-capped alpine peaks ring (1720-2150m)
    const outerCount = 30;
    for (let i = 0; i < outerCount; i++) {
      const angle = (i / outerCount) * Math.PI * 2 + (rand() - 0.5) * 0.11;
      const radius = 1720 + rand() * 430;
      const mx = 360 + Math.cos(angle) * radius;
      const mz = 215 + Math.sin(angle) * radius;
      if (this.track.getDistanceToCenterline(mx, mz) < 380) continue;

      const baseW = 320 + rand() * 260;
      const height = 270 + rand() * 260;
      outerPlacements.push({
        x: mx,
        y: -22,
        z: mz,
        sx: baseW,
        sy: height,
        sz: baseW * (0.82 + rand() * 0.4),
        rotY: rand() * Math.PI * 2,
        isOuter: true,
      });
    }

    const totalPeaks = innerPlacements.length + outerPlacements.length;
    if (totalPeaks === 0) return;

    const rockPeakGeo = new THREE.ConeGeometry(1.0, 1.0, 7);
    rockPeakGeo.translate(0, 0.5, 0);
    const snowCapGeo = new THREE.ConeGeometry(0.42, 0.42, 7);
    snowCapGeo.translate(0, 0.79, 0);

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x627386,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xeef5fc,
      roughness: 0.76,
      metalness: 0.05,
      flatShading: true,
    });
    this.disposableGeometries.push(rockPeakGeo, snowCapGeo);
    this.disposableMaterials.push(rockMat, snowMat);

    const rockInst = new THREE.InstancedMesh(rockPeakGeo, rockMat, totalPeaks);
    const snowInst = new THREE.InstancedMesh(snowCapGeo, snowMat, outerPlacements.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    let rockIdx = 0;
    for (const p of innerPlacements) {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(rockIdx, dummy.matrix);

      // Warmer weathered slate-olive-grey for closer ridges
      const shade = 0.76 + rand() * 0.22;
      tint.setRGB(shade * 0.88, shade * 0.93, shade * 0.94);
      rockInst.setColorAt(rockIdx, tint);
      rockIdx++;
    }

    for (let i = 0; i < outerPlacements.length; i++) {
      const p = outerPlacements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(rockIdx, dummy.matrix);
      snowInst.setMatrixAt(i, dummy.matrix);

      // Cooler atmospheric blue-slate tint blending distant peaks into scene.fog
      const shade = 0.8 + rand() * 0.22;
      tint.setRGB(shade * 0.78, shade * 0.88, shade * 1.02);
      rockInst.setColorAt(rockIdx, tint);
      rockIdx++;
    }

    rockInst.instanceMatrix.needsUpdate = true;
    snowInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    rockInst.computeBoundingSphere();
    snowInst.computeBoundingSphere();
    this.group.add(rockInst, snowInst);
  }

  /**
   * Builds Pit Complex, Race Control Tower, Spectator Grandstands, and Pavilions
   * positioned cleanly outside the 39m safety barrier corridor.
   */
  private buildCircuitBuildings(maxAnisotropy: number): void {
    const grandstandTex = createGrandstandTexture(maxAnisotropy);
    const pitTex = createPitBuildingTexture(maxAnisotropy);
    const concreteNormal = createConcreteNormalTexture(maxAnisotropy);
    concreteNormal.repeat.set(3, 2);
    this.disposableTextures.push(grandstandTex, pitTex, concreteNormal);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      normalMap: this.isLowEndDevice ? null : concreteNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.82,
      metalness: 0.05,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.36,
      metalness: 0.78,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.48,
      metalness: 0.25,
    });
    const accentRedMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.38,
      metalness: 0.3,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f2942,
      roughness: 0.1,
      metalness: 0.85,
    });
    const standMat = new THREE.MeshStandardMaterial({
      map: grandstandTex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const pitMat = new THREE.MeshStandardMaterial({
      map: pitTex,
      roughness: 0.55,
      metalness: 0.25,
    });

    this.disposableMaterials.push(
      concreteMat,
      darkSteelMat,
      roofMat,
      accentRedMat,
      glassMat,
      standMat,
      pitMat,
    );

    // All 5 Spectator Grandstands batched into 7 InstancedMesh draw calls total (down from 35!)
    interface StandSpec {
      x: number;
      z: number;
      rotY: number;
      length: number;
    }
    const standSpecs: StandSpec[] = [
      { x: -56, z: 130, rotY: 0, length: 140 },
      { x: -56, z: -40, rotY: 0, length: 140 },
      { x: -56, z: -210, rotY: 0, length: 120 },
    ];
    if (this.track.getDistanceToCenterline(720, 520) >= 72) {
      standSpecs.push({ x: 720, z: 520, rotY: Math.PI * 0.74, length: 95 });
    }
    if (this.track.getDistanceToCenterline(680, -480) >= 72) {
      standSpecs.push({ x: 680, z: -480, rotY: -Math.PI * 0.5, length: 95 });
    }

    const baseGeo = new THREE.BoxGeometry(14, 8.2, 1);
    baseGeo.translate(-6.0, 4.1, 0);
    const deckGeo = new THREE.BoxGeometry(17.5, 1.4, 1);
    deckGeo.rotateZ(-0.44);
    deckGeo.translate(0.4, 5.6, 0);
    const frontWallGeo = new THREE.BoxGeometry(0.8, 2.2, 1);
    frontWallGeo.translate(8.2, 1.1, 0);
    const accentStripGeo = new THREE.BoxGeometry(0.9, 0.5, 1);
    accentStripGeo.translate(8.22, 1.95, 0);
    const canopyGeo = new THREE.BoxGeometry(18.5, 0.7, 1);
    canopyGeo.rotateZ(0.08);
    canopyGeo.translate(-0.2, 15.2, 0);
    const fasciaGeo = new THREE.BoxGeometry(0.6, 1.2, 1);
    fasciaGeo.translate(8.8, 15.8, 0);
    const colGeo = new THREE.BoxGeometry(0.75, 15.0, 0.75);
    this.disposableGeometries.push(
      baseGeo,
      deckGeo,
      frontWallGeo,
      accentStripGeo,
      canopyGeo,
      fasciaGeo,
      colGeo,
    );

    const sc = standSpecs.length;
    const baseInst = new THREE.InstancedMesh(baseGeo, concreteMat, sc);
    const deckInst = new THREE.InstancedMesh(deckGeo, standMat, sc);
    const wallInst = new THREE.InstancedMesh(frontWallGeo, concreteMat, sc);
    const stripInst = new THREE.InstancedMesh(accentStripGeo, accentRedMat, sc);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, roofMat, sc);
    const fasciaInst = new THREE.InstancedMesh(fasciaGeo, accentRedMat, sc);

    let totalCols = 0;
    for (const s of standSpecs) totalCols += Math.max(4, Math.floor(s.length / 24));
    const colInst = new THREE.InstancedMesh(colGeo, darkSteelMat, totalCols);

    const dummy = new THREE.Object3D();
    let colIdx = 0;
    for (let i = 0; i < sc; i++) {
      const s = standSpecs[i];
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, 1, s.length);
      dummy.updateMatrix();
      baseInst.setMatrixAt(i, dummy.matrix);
      wallInst.setMatrixAt(i, dummy.matrix);
      stripInst.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(1, 1, s.length - 0.8);
      dummy.updateMatrix();
      deckInst.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(1, 1, s.length + 1.6);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i, dummy.matrix);
      fasciaInst.setMatrixAt(i, dummy.matrix);

      const colsForStand = Math.max(4, Math.floor(s.length / 24));
      const cosR = Math.cos(s.rotY);
      const sinR = Math.sin(s.rotY);
      for (let c = 0; c < colsForStand; c++) {
        const localZ = -s.length * 0.45 + (c / (colsForStand - 1)) * s.length * 0.9;
        const localX = -9.5;
        dummy.position.set(
          s.x + localX * cosR + localZ * sinR,
          7.5,
          s.z - localX * sinR + localZ * cosR,
        );
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        colInst.setMatrixAt(colIdx++, dummy.matrix);
      }
    }

    for (const inst of [baseInst, deckInst, wallInst, stripInst, canopyInst, fasciaInst, colInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
    }

    // Pit Building & Garage Complex on the East side of the main straight (outside +39m barrier)
    const pitGroup = new THREE.Group();
    pitGroup.position.set(58, 0, 40);

    const pitBodyGeo = new THREE.BoxGeometry(18, 14.5, 240);
    const pitBody = new THREE.Mesh(pitBodyGeo, pitMat);
    pitBody.position.set(0, 7.25, 0);

    const pitOverhangGeo = new THREE.BoxGeometry(6.0, 0.8, 244);
    const pitOverhang = new THREE.Mesh(pitOverhangGeo, darkSteelMat);
    pitOverhang.position.set(-10.8, 14.2, 0);

    const pitRoofTrimGeo = new THREE.BoxGeometry(18.8, 0.9, 241);
    const pitRoofTrim = new THREE.Mesh(pitRoofTrimGeo, accentRedMat);
    pitRoofTrim.position.set(0, 14.9, 0);

    pitGroup.add(pitBody, pitOverhang, pitRoofTrim);
    this.group.add(pitGroup);
    this.disposableGeometries.push(pitBodyGeo, pitOverhangGeo, pitRoofTrimGeo);

    // Race Control Tower at the start/finish line east side
    const towerGroup = new THREE.Group();
    towerGroup.position.set(58, 0, 210);

    const towerShaftGeo = new THREE.BoxGeometry(9.6, 22, 9.6);
    const towerShaft = new THREE.Mesh(towerShaftGeo, concreteMat);
    towerShaft.position.y = 11;

    const controlDeckGeo = new THREE.BoxGeometry(15.2, 5.4, 12.6);
    const controlDeck = new THREE.Mesh(controlDeckGeo, glassMat);
    controlDeck.position.set(-1.6, 24.7, 0);

    const towerCapGeo = new THREE.BoxGeometry(16.2, 1.2, 13.6);
    const towerCap = new THREE.Mesh(towerCapGeo, accentRedMat);
    towerCap.position.set(-1.6, 28.0, 0);

    const antennaGeo = new THREE.CylinderGeometry(0.16, 0.34, 9.0, 8);
    const antenna = new THREE.Mesh(antennaGeo, darkSteelMat);
    antenna.position.set(-1.6, 33.0, 0);

    const beaconTipGeo = new THREE.SphereGeometry(0.45, 10, 8);
    const beaconTipMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff3838).multiplyScalar(3.4),
      toneMapped: false,
    });
    const beaconTip = new THREE.Mesh(beaconTipGeo, beaconTipMat);
    beaconTip.position.set(-1.6, 37.6, 0);
    this.disposableMaterials.push(beaconTipMat);

    towerGroup.add(towerShaft, controlDeck, towerCap, antenna, beaconTip);
    this.group.add(towerGroup);
    this.disposableGeometries.push(
      towerShaftGeo,
      controlDeckGeo,
      towerCapGeo,
      antennaGeo,
      beaconTipGeo,
    );

    this.buildHospitalityPavilions(concreteMat, accentRedMat, darkSteelMat, glassMat);
  }

  private buildHospitalityPavilions(
    wallMat: THREE.Material,
    roofMat: THREE.Material,
    trimMat: THREE.Material,
    glassMat: THREE.Material,
  ): void {
    const baseGeo = new THREE.BoxGeometry(22, 10.5, 16);
    baseGeo.translate(0, 5.75, 0);
    const roofGeo = new THREE.ConeGeometry(16.5, 7.2, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 14.4, 0);
    const windowGeo = new THREE.BoxGeometry(22.4, 4.0, 10.4);
    windowGeo.translate(0, 6.4, 0);
    const deckGeo = new THREE.BoxGeometry(26, 1.0, 20);
    deckGeo.translate(0, 0.5, 0);
    this.disposableGeometries.push(baseGeo, roofGeo, windowGeo, deckGeo);

    const spots: Array<[number, number, number]> = [
      [420, -1020, 0.4],
      [1350, -520, -0.35],
      [1420, 740, 2.2],
      [-520, 880, 0.15],
      [520, 920, 1.1],
      [1520, -80, -0.7],
    ];

    const validSpots: Array<[number, number, number, number]> = [];
    for (const [x, z, rotY] of spots) {
      if (this.track.getDistanceToCenterline(x, z) < 72) continue;
      validSpots.push([x, this.groundHeightAt(x, z), z, rotY]);
    }
    if (validSpots.length === 0) return;

    // 4 InstancedMesh draw calls for all hospitality pavilions combined (saves 20 draw calls)
    const deckInst = new THREE.InstancedMesh(deckGeo, trimMat, validSpots.length);
    const bodyInst = new THREE.InstancedMesh(baseGeo, wallMat, validSpots.length);
    const winInst = new THREE.InstancedMesh(windowGeo, glassMat, validSpots.length);
    const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, validSpots.length);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < validSpots.length; i++) {
      const [x, y, z, rotY] = validSpots[i];
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      deckInst.setMatrixAt(i, dummy.matrix);
      bodyInst.setMatrixAt(i, dummy.matrix);
      winInst.setMatrixAt(i, dummy.matrix);
      roofInst.setMatrixAt(i, dummy.matrix);
    }

    for (const inst of [deckInst, bodyInst, winInst, roofInst]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
    }
  }

  /**
   * Instanced stadium floodlight masts placed around the 10X circuit (3 draw calls total).
   */
  private buildFloodlightTowers(): void {
    const poleGeo = new THREE.CylinderGeometry(0.32, 0.58, 24, 8);
    poleGeo.translate(0, 12, 0);
    const headGeo = new THREE.BoxGeometry(6.2, 2.4, 0.9);
    headGeo.rotateX(0.38);
    headGeo.translate(0, 24.2, 0.5);
    const lampFaceGeo = new THREE.PlaneGeometry(5.6, 1.85);
    lampFaceGeo.rotateX(0.38);
    lampFaceGeo.translate(0, 24.1, 1.0);

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.42,
      metalness: 0.78,
    });
    const lampMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfffbeb).multiplyScalar(2.65),
      toneMapped: false,
    });
    this.disposableGeometries.push(poleGeo, headGeo, lampFaceGeo);
    this.disposableMaterials.push(poleMat, lampMat);

    const count = 24;
    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const headInst = new THREE.InstancedMesh(headGeo, poleMat, count);
    const lampInst = new THREE.InstancedMesh(lampFaceGeo, lampMat, count);
    const dummy = new THREE.Object3D();

    const samples = this.track.samples;
    for (let i = 0; i < count; i++) {
      const sampleIdx = Math.floor((i / count) * samples.length);
      const s = samples[sampleIdx];
      const side = i % 2 === 0 ? -1 : 1;
      const offset = side * (this.track.barrierOffset + 6.5);
      const tx = s.point.x + s.right.x * offset;
      const tz = s.point.z + s.right.z * offset;
      const ty = this.groundHeightAt(tx, tz);

      dummy.position.set(tx, ty, tz);
      dummy.lookAt(s.point.x, ty, s.point.z);
      dummy.updateMatrix();

      poleInst.setMatrixAt(i, dummy.matrix);
      headInst.setMatrixAt(i, dummy.matrix);
      lampInst.setMatrixAt(i, dummy.matrix);
    }

    poleInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    lampInst.instanceMatrix.needsUpdate = true;
    poleInst.computeBoundingSphere();
    headInst.computeBoundingSphere();
    lampInst.computeBoundingSphere();
    this.group.add(poleInst, headInst, lampInst);
  }

  /**
   * Instanced trackside motorsport sponsor billboards along the 10X circuit (4 draw calls total).
   */
  private buildTracksideBillboards(maxAnisotropy: number): void {
    const banners = [
      createBannerTexture('APEX MOTORSPORT', 'PRECISION PERFORMANCE', '#0284c7', maxAnisotropy),
      createBannerTexture('VELOCITY GT', 'CHAMPIONSHIP SERIES', '#dc2626', maxAnisotropy),
      createBannerTexture('TURBO DYNAMICS', 'PURE ARCADE SPEED', '#d97706', maxAnisotropy),
    ];
    this.disposableTextures.push(...banners);

    const boardGeo = new THREE.BoxGeometry(18.0, 4.6, 0.5);
    boardGeo.translate(0, 5.2, 0);
    const legGeo = new THREE.BoxGeometry(0.45, 5.6, 0.45);
    legGeo.translate(0, 2.8, 0);

    const legMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.7,
    });
    const boardMats = banners.map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.42,
          metalness: 0.12,
        }),
    );

    this.disposableGeometries.push(boardGeo, legGeo);
    this.disposableMaterials.push(legMat, ...boardMats);

    const totalBoards = 24;
    const perMat = totalBoards / 3;
    const boardInsts = boardMats.map((m) => new THREE.InstancedMesh(boardGeo, m, perMat));
    const legInst = new THREE.InstancedMesh(legGeo, legMat, totalBoards * 2);
    const dummy = new THREE.Object3D();
    const samples = this.track.samples;
    const matCounters = [0, 0, 0];
    let legIdx = 0;

    for (let i = 0; i < totalBoards; i++) {
      const sampleIdx = Math.floor(((i + 0.5) / totalBoards) * samples.length);
      const s = samples[sampleIdx];
      const side = i % 2 === 0 ? 1 : -1;
      const offset = side * (this.track.barrierOffset + 5.0);
      const bx = s.point.x + s.right.x * offset;
      const bz = s.point.z + s.right.z * offset;
      const by = this.groundHeightAt(bx, bz);
      const yaw = Math.atan2(s.tangent.x, s.tangent.z) + (side === 1 ? -Math.PI / 2 : Math.PI / 2);

      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();

      const mIdx = i % 3;
      boardInsts[mIdx].setMatrixAt(matCounters[mIdx]++, dummy.matrix);

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      for (const lx of [-6.2, 6.2]) {
        dummy.position.set(bx + cosY * lx, by, bz - sinY * lx);
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        legInst.setMatrixAt(legIdx++, dummy.matrix);
      }
    }

    for (const inst of boardInsts) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
    }
    legInst.instanceMatrix.needsUpdate = true;
    legInst.computeBoundingSphere();
    this.group.add(legInst);
  }

  /**
   * GPU-instanced lush alpine forest (4-part sculpted conifers with ridged bark normal maps,
   * multi-crown deciduous accents, understory shrubs, and surface-bumped craggy boulders).
   */
  private buildInstancedForestAndRocks(maxAnisotropy: number): void {
    const rand = createRng(77721);
    const barkTex = createBarkTextures(maxAnisotropy);
    const rockBumpTex = createRockBumpTexture(maxAnisotropy);
    this.disposableTextures.push(barkTex.map, barkTex.normalMap, rockBumpTex);

    interface TreePlacement {
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
    }

    const pines: TreePlacement[] = [];
    const accents: TreePlacement[] = [];
    const bushes: TreePlacement[] = [];
    const rocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }> = [];

    const totalTreeCap = this.isLowEndDevice ? 440 : this.isMobileDevice ? 620 : 820;
    const bushCap = this.isLowEndDevice ? 80 : this.isMobileDevice ? 120 : 200;

    // Grow dense GPU-instanced forest strictly outside the barrier corridor (dTrack >= 62m)
    const samples = this.track.samples;
    for (let pass = 0; pass < 2 && pines.length + accents.length < totalTreeCap; pass++) {
      for (let i = 0; i < samples.length && pines.length + accents.length < totalTreeCap; i++) {
        const s = samples[i];
        for (const side of [-1, 1] as const) {
          if (rand() > (pass === 0 ? 0.62 : 0.48)) continue;
          const distFromCenter = 64 + rand() * 340;
          const tx = s.point.x + s.right.x * side * distFromCenter + (rand() - 0.5) * 44;
          const tz = s.point.z + s.right.z * side * distFromCenter + (rand() - 0.5) * 44;

          // Keep track corridor & main straight pit/grandstand plaza strictly clear
          if (tx > -128 && tx < 128 && tz > -350 && tz < 330) continue;
          const dTrack = this.track.getDistanceToCenterline(tx, tz);
          if (dTrack < 62) continue;

          const y = this.groundHeightAt(tx, tz);
          if (y < -0.5) continue;

          const scale = 1.42 + rand() * 1.48;
          const rotY = rand() * Math.PI * 2;
          const isAccent = dTrack < 185 && rand() < 0.22;
          if (isAccent) {
            accents.push({ x: tx, y, z: tz, scale, rotY });
          } else {
            pines.push({ x: tx, y, z: tz, scale, rotY });
          }

          if (bushes.length < bushCap && dTrack < 165 && rand() < 0.35) {
            bushes.push({
              x: tx + (rand() - 0.5) * 6,
              y: this.groundHeightAt(tx, tz),
              z: tz + (rand() - 0.5) * 6,
              scale: 0.75 + rand() * 0.9,
              rotY: rand() * Math.PI * 2,
            });
          }
        }
      }
    }

    // Pine Trees (2 draw calls total: ridged bark trunk + single baked 3-tier conifer crown with vertex color depth)
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.5, 3.8, 6);
    trunkGeo.translate(0, 1.9, 0);

    const buildMergedPineCrown = (): THREE.BufferGeometry => {
      const tiers = [
        { r: 3.05, h: 4.9, y: 4.4, rot: 0, shade: 0.82 },
        { r: 2.35, h: 4.5, y: 7.0, rot: 0.45, shade: 0.96 },
        { r: 1.55, h: 4.0, y: 9.6, rot: 0.9, shade: 1.12 },
      ].map((t) => {
        const g = new THREE.ConeGeometry(t.r, t.h, 6);
        if (t.rot) g.rotateY(t.rot);
        g.translate(0, t.y, 0);
        const nonIdx = g.toNonIndexed();
        g.dispose();
        return { geo: nonIdx, shade: t.shade };
      });

      let totalVerts = 0;
      for (const t of tiers) totalVerts += t.geo.attributes.position.count;
      const positions = new Float32Array(totalVerts * 3);
      const normals = new Float32Array(totalVerts * 3);
      const colors = new Float32Array(totalVerts * 3);

      let offset = 0;
      for (const t of tiers) {
        const pArr = t.geo.attributes.position.array as Float32Array;
        const nArr = t.geo.attributes.normal.array as Float32Array;
        const count = t.geo.attributes.position.count;
        positions.set(pArr, offset * 3);
        normals.set(nArr, offset * 3);
        for (let v = 0; v < count; v++) {
          const ci = (offset + v) * 3;
          colors[ci] = t.shade;
          colors[ci + 1] = t.shade;
          colors[ci + 2] = t.shade;
        }
        offset += count;
        t.geo.dispose();
      }

      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return merged;
    };
    const pineCrownGeo = buildMergedPineCrown();

    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkTex.map,
      normalMap: this.isLowEndDevice ? null : barkTex.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.92,
      metalness: 0.02,
    });
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
    });
    this.disposableGeometries.push(trunkGeo, pineCrownGeo);
    this.disposableMaterials.push(trunkMat, pineMat);

    const pineTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length);
    const pineCrownInst = new THREE.InstancedMesh(pineCrownGeo, pineMat, pines.length);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    for (let i = 0; i < pines.length; i++) {
      const p = pines[i];
      const tallFactor = 0.85 + rand() * 0.5;
      const widthFactor = 0.8 + rand() * 0.38;
      dummy.position.set(p.x, p.y - 0.25, p.z);
      dummy.rotation.set((rand() - 0.5) * 0.05, p.rotY, (rand() - 0.5) * 0.05);
      dummy.scale.set(p.scale * widthFactor, p.scale * tallFactor, p.scale * widthFactor);
      dummy.updateMatrix();

      pineTrunkInst.setMatrixAt(i, dummy.matrix);
      pineCrownInst.setMatrixAt(i, dummy.matrix);

      // Natural spruce, alpine fir, and deep cypress conifer hue variation
      const species = rand();
      if (species < 0.4) {
        tint.setHSL(0.31 + (rand() - 0.5) * 0.04, 0.44 + rand() * 0.14, 0.24 + rand() * 0.09);
      } else if (species < 0.78) {
        tint.setHSL(0.36 + (rand() - 0.5) * 0.04, 0.36 + rand() * 0.14, 0.27 + rand() * 0.1);
      } else {
        tint.setHSL(0.26 + (rand() - 0.5) * 0.04, 0.46 + rand() * 0.12, 0.29 + rand() * 0.1);
      }
      pineCrownInst.setColorAt(i, tint);
    }

    pineTrunkInst.instanceMatrix.needsUpdate = true;
    pineCrownInst.instanceMatrix.needsUpdate = true;
    if (pineCrownInst.instanceColor) pineCrownInst.instanceColor.needsUpdate = true;
    pineTrunkInst.computeBoundingSphere();
    pineCrownInst.computeBoundingSphere();

    this.group.add(pineTrunkInst, pineCrownInst);

    // Ornamental Deciduous Accent Trees (3-part sculpted crowns)
    if (accents.length > 0) {
      const decCrownMainGeo = new THREE.DodecahedronGeometry(2.55, 0);
      decCrownMainGeo.translate(0, 5.5, 0);
      const decCrownSideGeo = new THREE.DodecahedronGeometry(1.8, 0);
      decCrownSideGeo.translate(1.25, 4.5, 0.65);

      const decMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.02,
      });
      this.disposableGeometries.push(decCrownMainGeo, decCrownSideGeo);
      this.disposableMaterials.push(decMat);

      const accTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, accents.length);
      const accMainInst = new THREE.InstancedMesh(decCrownMainGeo, decMat, accents.length);
      const accSideInst = new THREE.InstancedMesh(decCrownSideGeo, decMat, accents.length);

      const palette = [
        new THREE.Color(0xc8464c),
        new THREE.Color(0xd96b43),
        new THREE.Color(0xe9a4b8),
        new THREE.Color(0x558c41),
      ];

      for (let i = 0; i < accents.length; i++) {
        const p = accents[i];
        dummy.position.set(p.x, p.y - 0.25, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale * 0.96);
        dummy.updateMatrix();

        accTrunkInst.setMatrixAt(i, dummy.matrix);
        accMainInst.setMatrixAt(i, dummy.matrix);
        accSideInst.setMatrixAt(i, dummy.matrix);

        const baseColor = palette[i % palette.length];
        tint.copy(baseColor).offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.06);
        accMainInst.setColorAt(i, tint);
        tint.offsetHSL(0, 0, 0.04);
        accSideInst.setColorAt(i, tint);
      }

      accTrunkInst.instanceMatrix.needsUpdate = true;
      accMainInst.instanceMatrix.needsUpdate = true;
      accSideInst.instanceMatrix.needsUpdate = true;
      if (accMainInst.instanceColor) accMainInst.instanceColor.needsUpdate = true;
      if (accSideInst.instanceColor) accSideInst.instanceColor.needsUpdate = true;
      accTrunkInst.computeBoundingSphere();
      accMainInst.computeBoundingSphere();
      accSideInst.computeBoundingSphere();

      this.group.add(accTrunkInst, accMainInst, accSideInst);
    }

    // Forest Understory Shrubs
    if (bushes.length > 0) {
      const bushGeo = new THREE.DodecahedronGeometry(1.35, 0);
      bushGeo.scale(1.25, 0.72, 1.15);
      bushGeo.translate(0, 0.55, 0);
      const bushMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0.02,
      });
      this.disposableGeometries.push(bushGeo);
      this.disposableMaterials.push(bushMat);

      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
      for (let i = 0; i < bushes.length; i++) {
        const b = bushes[i];
        dummy.position.set(b.x, b.y - 0.1, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.setScalar(b.scale);
        dummy.updateMatrix();
        bushInst.setMatrixAt(i, dummy.matrix);
        tint.setHSL(0.28 + rand() * 0.08, 0.44, 0.24 + rand() * 0.12);
        bushInst.setColorAt(i, tint);
      }
      bushInst.instanceMatrix.needsUpdate = true;
      if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
      bushInst.computeBoundingSphere();
      this.group.add(bushInst);
    }

    // Hillside Granite Boulders with displaced craggy geometry & rock bump texture (strictly outside 92m clearance)
    const rockCap = this.isLowEndDevice ? 64 : this.isMobileDevice ? 100 : 130;
    for (let i = 0; i < samples.length && rocks.length < rockCap; i += 10) {
      const s = samples[i];
      const side = rand() > 0.5 ? 1 : -1;
      const distOff = 96 + rand() * 260;
      const rx = s.point.x + s.right.x * side * distOff;
      const rz = s.point.z + s.right.z * side * distOff;
      if (this.track.getDistanceToCenterline(rx, rz) < 92) continue;
      const ry = this.groundHeightAt(rx, rz);
      if (ry < 1.2) continue;

      rocks.push({
        x: rx,
        y: ry,
        z: rz,
        sx: 3.5 + rand() * 7.8,
        sy: 2.4 + rand() * 5.0,
        sz: 3.5 + rand() * 7.4,
        rotY: rand() * Math.PI * 2,
      });
    }

    if (rocks.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const rPos = rockGeo.attributes.position;
      for (let vi = 0; vi < rPos.count; vi++) {
        const vx = rPos.getX(vi);
        const vy = rPos.getY(vi);
        const vz = rPos.getZ(vi);
        const crag = 0.82 + 0.34 * Math.abs(Math.sin(vx * 3.1 + vy * 2.7 + vz * 4.3));
        rPos.setXYZ(vi, vx * crag, vy * crag, vz * crag);
      }
      rockGeo.computeVertexNormals();

      const rockMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        bumpMap: this.isLowEndDevice ? null : rockBumpTex,
        bumpScale: 0.35,
        roughness: 0.9,
        metalness: 0.05,
        flatShading: true,
      });
      this.disposableGeometries.push(rockGeo);
      this.disposableMaterials.push(rockMat);

      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i];
        dummy.position.set(r.x, r.y + r.sy * 0.25, r.z);
        dummy.rotation.set(rand() * 0.4, r.rotY, rand() * 0.4);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);

        const shade = 0.48 + rand() * 0.22;
        tint.setRGB(shade * 0.95, shade * 0.97, shade * 1.03);
        rockInst.setColorAt(i, tint);
      }

      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      rockInst.computeBoundingSphere();
      this.group.add(rockInst);
    }
  }

  /**
   * Procedural Instancing: Wind-swaying alpine meadow grass/wildflower tufts and rippling grandstand pennants.
   */
  private buildMeadowFloraAndFlags(): void {
    const rand = createRng(44119);
    const uWindTime = { value: 0 };
    this.animatedUniforms.push(uWindTime);

    // 1. Crossed meadow grass & wildflower tufts outside the 44m apron
    const blade1 = new THREE.PlaneGeometry(1.5, 1.35, 1, 2);
    blade1.translate(0, 0.675, 0);
    const blade2 = blade1.clone();
    blade2.rotateY(Math.PI * 0.5);

    // Merge blade1 + blade2 manually into one lightweight 16-vertex crossed tuft geometry
    const p1 = blade1.attributes.position.array as Float32Array;
    const p2 = blade2.attributes.position.array as Float32Array;
    const u1 = blade1.attributes.uv.array as Float32Array;
    const u2 = blade2.attributes.uv.array as Float32Array;
    const posArr = new Float32Array(p1.length + p2.length);
    posArr.set(p1, 0);
    posArr.set(p2, p1.length);
    const uvArr = new Float32Array(u1.length + u2.length);
    uvArr.set(u1, 0);
    uvArr.set(u2, u1.length);
    const idx1 = blade1.index!.array;
    const vOff = p1.length / 3;
    const indices: number[] = [];
    for (let i = 0; i < idx1.length; i++) indices.push(idx1[i]);
    for (let i = 0; i < idx1.length; i++) indices.push(idx1[i] + vOff);
    blade1.dispose();
    blade2.dispose();

    const tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    tuftGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    tuftGeo.setIndex(indices);
    tuftGeo.computeVertexNormals();

    const tuftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    tuftMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uWindTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWindTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float swayFactor = clamp(position.y / 1.35, 0.0, 1.0);
           float instHash = float(gl_InstanceID) * 0.618;
           transformed.x += sin(uWindTime * 2.1 + instHash) * 0.22 * swayFactor * swayFactor;
           transformed.z += cos(uWindTime * 1.65 + instHash * 1.3) * 0.16 * swayFactor * swayFactor;`,
        );
    };

    const tufts: Array<{ x: number; y: number; z: number; s: number; rotY: number }> = [];
    const tuftCap = this.isLowEndDevice ? 80 : this.isMobileDevice ? 150 : 320;
    const samples = this.track.samples;
    for (let i = 0; i < samples.length && tufts.length < tuftCap; i += 2) {
      const s = samples[i];
      for (const side of [-1, 1] as const) {
        if (rand() > 0.62) continue;
        const distOff = 45 + rand() * 34;
        const tx = s.point.x + s.right.x * side * distOff + (rand() - 0.5) * 8;
        const tz = s.point.z + s.right.z * side * distOff + (rand() - 0.5) * 8;
        if (tx > -115 && tx < 115 && tz > -300 && tz < 320) continue;
        if (this.track.getDistanceToCenterline(tx, tz) < 44) continue;
        const ty = this.groundHeightAt(tx, tz);
        if (ty < -0.4 || ty > 24) continue;
        tufts.push({ x: tx, y: ty, z: tz, s: 0.7 + rand() * 0.85, rotY: rand() * Math.PI });
      }
    }

    if (tufts.length > 0) {
      const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      for (let i = 0; i < tufts.length; i++) {
        const t = tufts[i];
        dummy.position.set(t.x, t.y - 0.08, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.setScalar(t.s);
        dummy.updateMatrix();
        tuftInst.setMatrixAt(i, dummy.matrix);
        if (rand() < 0.22) {
          tint.setHSL(0.11 + rand() * 0.05, 0.78, 0.58); // golden alpine wildflowers
        } else {
          tint.setHSL(0.27 + rand() * 0.08, 0.45, 0.28 + rand() * 0.14);
        }
        tuftInst.setColorAt(i, tint);
      }
      tuftInst.instanceMatrix.needsUpdate = true;
      if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
      tuftInst.computeBoundingSphere();
      this.group.add(tuftInst);
    }
    this.disposableGeometries.push(tuftGeo);
    this.disposableMaterials.push(tuftMat);

    // 2. Instanced Grandstand & Pit Roof Pennants fluttering in mountain wind
    const mastGeo = new THREE.CylinderGeometry(0.06, 0.08, 4.4, 6);
    mastGeo.translate(0, 2.2, 0);
    const flagGeo = new THREE.PlaneGeometry(2.6, 1.35, 6, 1);
    flagGeo.translate(1.3, 3.65, 0);

    const mastMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.75,
      roughness: 0.35,
    });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    flagMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uWindTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWindTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float edge = clamp(position.x / 2.6, 0.0, 1.0);
           float fHash = float(gl_InstanceID) * 1.13;
           transformed.z += sin(uWindTime * 5.2 - position.x * 2.4 + fHash) * 0.34 * edge;
           transformed.y += cos(uWindTime * 4.1 - position.x * 1.9 + fHash) * 0.08 * edge;`,
        );
    };
    this.disposableGeometries.push(mastGeo, flagGeo);
    this.disposableMaterials.push(mastMat, flagMat);

    const flagSpots: Array<[number, number, number]> = [];
    // Grandstand canopy flags on West side
    for (let z = -255; z <= 190; z += 30) {
      flagSpots.push([-52, 16.0, z]);
    }
    // Pit roof flags on East side
    for (let z = -70; z <= 150; z += 22) {
      flagSpots.push([56, 15.2, z]);
    }

    const mastInst = new THREE.InstancedMesh(mastGeo, mastMat, flagSpots.length);
    const flagInst = new THREE.InstancedMesh(flagGeo, flagMat, flagSpots.length);
    const dummy = new THREE.Object3D();
    const flagColors = [
      new THREE.Color(0xef4444),
      new THREE.Color(0x0ea5e9),
      new THREE.Color(0xfacc15),
      new THREE.Color(0xf8fafc),
    ];

    for (let i = 0; i < flagSpots.length; i++) {
      const [fx, fy, fz] = flagSpots[i];
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, -0.35, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mastInst.setMatrixAt(i, dummy.matrix);
      flagInst.setMatrixAt(i, dummy.matrix);
      flagInst.setColorAt(i, flagColors[i % flagColors.length]);
    }

    mastInst.instanceMatrix.needsUpdate = true;
    flagInst.instanceMatrix.needsUpdate = true;
    if (flagInst.instanceColor) flagInst.instanceColor.needsUpdate = true;
    mastInst.computeBoundingSphere();
    flagInst.computeBoundingSphere();
    this.group.add(mastInst, flagInst);
  }

  /**
   * Volumetric Fog / Mist:
   * - Drifting low-lying alpine lake mist layer
   */
  private buildVolumetricMist(): void {
    if (this.isLowEndDevice) return;
    const uTime = { value: 0 };
    this.animatedUniforms.push(uTime);

    const mistGeo = new THREE.PlaneGeometry(300, 300);
    mistGeo.rotateX(-Math.PI / 2);
    const mistMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime,
        uColor: { value: new THREE.Color(0x6e90bd) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 d = vUv - 0.5;
          float radial = smoothstep(0.5, 0.12, length(d));
          float n1 = sin(vUv.x * 8.0 + uTime * 0.18) * cos(vUv.y * 7.0 - uTime * 0.14);
          float wisps = smoothstep(-0.3, 0.72, n1);
          float alpha = radial * wisps * 0.22;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.disposableGeometries.push(mistGeo);
    this.disposableMaterials.push(mistMat);

    const mistLocations: Array<[number, number, number]> = [
      [430, 1.8, 210],
      [660, 6.2, -140],
    ];
    for (const [mx, my, mz] of mistLocations) {
      const mist = new THREE.Mesh(mistGeo, mistMat);
      mist.position.set(mx, my, mz);
      this.group.add(mist);
    }
  }

  public update(dt: number, elapsedSec: number, _phase: GamePhase, _carPos: THREE.Vector3): void {
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * 0.018) % 1;
      this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y + dt * 0.012) % 1;
    }

    for (let i = 0; i < this.animatedUniforms.length; i++) {
      this.animatedUniforms[i].value = elapsedSec;
    }
  }

  public dispose(): void {
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    for (const t of this.disposableTextures) t.dispose();
  }
}
