import * as THREE from 'three';
import type { RaceTrack } from './track';
import {
  createBannerTexture,
  createGrandstandTexture,
  createGrassTexture,
  createPitBuildingTexture,
  createSkyDomeTexture,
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
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];
  private readonly disposableTextures: THREE.Texture[] = [];

  constructor(track: RaceTrack, maxAnisotropy: number) {
    this.track = track;
    this.group.name = 'RacingEnvironmentGroup';

    this.buildSkyDome();
    this.buildTerrainAndLake(maxAnisotropy);
    this.buildDistantAlpinePeaks();
    this.buildCircuitBuildings(maxAnisotropy);
    this.buildFloodlightTowers();
    this.buildTracksideBillboards(maxAnisotropy);
    this.buildInstancedForestAndRocks();
  }

  /**
   * Computes smooth surrounding hill elevation across the alpine valley while guaranteeing
   * ZERO mountain/track overlap: an ultra-safe 118m flat corridor around every single meter
   * of the 68m-wide circuit ensures no terrain triangle can ever bridge or clip across the road.
   */
  public groundHeightAt(x: number, z: number): number {
    const distToTrack = this.track.getDistanceToCenterline(x, z);
    // 39m barrier + 36m terrain cell diagonal + safety buffer = 118m strictly flat apron
    const flatCorridor = 118.0;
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

    // Scenic alpine valley lake nestled inside the open interior basin around (1350, 220)
    const lakeDx = (x - 1350) / 390;
    const lakeDz = (z - 220) / 460;
    const lakeR = Math.sqrt(lakeDx * lakeDx + lakeDz * lakeDz);
    if (lakeR < 1.15 && distToTrack > 125) {
      const depth = (1 - THREE.MathUtils.smoothstep(lakeR, 0.55, 1.15)) * -12.0;
      const trackFade = THREE.MathUtils.smoothstep(distToTrack, 125, 200);
      return depth * trackFade;
    }

    // Cubic-eased embankment rise starting well outside the 118m road corridor
    const linearBlend = THREE.MathUtils.smoothstep(distToTrack, flatCorridor, 440);
    const blend = linearBlend * linearBlend;
    const outerRim = THREE.MathUtils.smoothstep(Math.hypot(x - 1050, z), 2350, 3850);

    const wave1 = Math.sin(x * 0.0016 + 0.7) * Math.cos(z * 0.0015 - 0.4);
    const wave2 = Math.sin(x * 0.0034 - z * 0.0026) * 0.45;
    const wave3 = Math.cos(x * 0.0008 + z * 0.0009) * 1.12;

    const hillBase = Math.max(0, (wave1 + wave2 + wave3 + 1.05) * 46.0);
    const mountainRim =
      outerRim * (165 + Math.abs(Math.sin(x * 0.0017) * Math.cos(z * 0.0017)) * 210);

    return (hillBase + mountainRim) * blend;
  }

  private buildSkyDome(): void {
    const skyTex = createSkyDomeTexture();
    const skyGeo = new THREE.SphereGeometry(5200, 28, 18);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.position.set(1050, -80, 0);
    this.group.add(skyMesh);

    this.disposableTextures.push(skyTex);
    this.disposableGeometries.push(skyGeo);
    this.disposableMaterials.push(skyMat);
  }

  private buildTerrainAndLake(maxAnisotropy: number): void {
    const grassTex = createGrassTexture(maxAnisotropy);
    grassTex.repeat.set(160, 160);
    this.disposableTextures.push(grassTex);

    // Wide 7400m x 7400m high-resolution displaced alpine valley (37m grid cells -> zero road clipping)
    const size = 7400;
    const segments = 200;
    const terrainGeo = new THREE.PlaneGeometry(size, size, segments, segments);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();
    const centerX = 1050;
    const centerZ = 0;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      const wy = this.groundHeightAt(wx, wz);

      // Sink flat roadbed slightly (-0.36m) below the asphalt & shoulder ribbons so terrain never pokes through
      const finalY = wy <= 0.02 ? wy - 0.36 : wy - 0.14;
      pos.setXYZ(i, wx, finalY, wz);

      if (wy < -1.2) {
        color.setRGB(0.68, 0.64, 0.52); // sandy lakebed/shore
      } else if (wy < 42) {
        const t = Math.max(0, wy) / 42;
        color.setRGB(
          THREE.MathUtils.lerp(0.88, 0.74, t),
          THREE.MathUtils.lerp(0.98, 0.85, t),
          THREE.MathUtils.lerp(0.76, 0.62, t),
        );
      } else if (wy < 120) {
        const t = (wy - 42) / 78;
        color.setRGB(
          THREE.MathUtils.lerp(0.74, 0.62, t),
          THREE.MathUtils.lerp(0.85, 0.63, t),
          THREE.MathUtils.lerp(0.62, 0.59, t),
        );
      } else if (wy < 210) {
        const t = (wy - 120) / 90;
        color.setRGB(
          THREE.MathUtils.lerp(0.62, 0.72, t),
          THREE.MathUtils.lerp(0.63, 0.74, t),
          THREE.MathUtils.lerp(0.59, 0.78, t),
        );
      } else {
        color.setRGB(0.9, 0.93, 0.97); // sunlit snow-capped alpine ridges
      }

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);
    this.disposableGeometries.push(terrainGeo);
    this.disposableMaterials.push(terrainMat);

    // Scenic alpine valley lake nestled inside the open interior basin
    const lakeGeo = new THREE.CircleGeometry(460, 36);
    lakeGeo.rotateX(-Math.PI / 2);
    lakeGeo.scale(0.85, 1, 1.0);
    const lakeMat = new THREE.MeshStandardMaterial({
      color: 0x1a75b5,
      roughness: 0.12,
      metalness: 0.45,
      envMapIntensity: 1.4,
    });
    const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
    lakeMesh.position.set(1350, -3.2, 220);
    this.group.add(lakeMesh);
    this.disposableGeometries.push(lakeGeo);
    this.disposableMaterials.push(lakeMat);
  }

  /**
   * Sculpted faceted Alpine Mountain Range ringing the outer horizon (2 InstancedMesh draw calls).
   * Strictly placed outside 340m+ clearance from every track point so mountains NEVER touch the track.
   */
  private buildDistantAlpinePeaks(): void {
    const rand = createRng(99317);
    const placements: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }> = [];

    // Ring the distant horizon around the circuit center (1050, 0)
    const ringCount = 34;
    for (let i = 0; i < ringCount; i++) {
      const angle = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.1;
      const radius = 3650 + rand() * 820;
      const mx = 1050 + Math.cos(angle) * radius;
      const mz = Math.sin(angle) * radius;

      // Guarantee huge 500m+ safety clearance from any part of the road
      if (this.track.getDistanceToCenterline(mx, mz) < 520) continue;

      const baseW = 420 + rand() * 360;
      const height = 280 + rand() * 340;
      placements.push({
        x: mx,
        y: -15,
        z: mz,
        sx: baseW,
        sy: height,
        sz: baseW * (0.85 + rand() * 0.35),
        rotY: rand() * Math.PI * 2,
      });
    }

    if (placements.length === 0) return;

    const rockPeakGeo = new THREE.ConeGeometry(1.0, 1.0, 7);
    rockPeakGeo.translate(0, 0.5, 0);
    const snowCapGeo = new THREE.ConeGeometry(0.42, 0.42, 7);
    snowCapGeo.translate(0, 0.79, 0);

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x6b7785,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xeef5fc,
      roughness: 0.78,
      metalness: 0.05,
      flatShading: true,
    });
    this.disposableGeometries.push(rockPeakGeo, snowCapGeo);
    this.disposableMaterials.push(rockMat, snowMat);

    const rockInst = new THREE.InstancedMesh(rockPeakGeo, rockMat, placements.length);
    const snowInst = new THREE.InstancedMesh(snowCapGeo, snowMat, placements.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
      snowInst.setMatrixAt(i, dummy.matrix);

      const shade = 0.78 + rand() * 0.24;
      tint.setRGB(shade * 0.85, shade * 0.92, shade);
      rockInst.setColorAt(i, tint);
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
    this.disposableTextures.push(grandstandTex, pitTex);

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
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

    const createGrandstand = (length: number): THREE.Group => {
      const stand = new THREE.Group();

      const baseGeo = new THREE.BoxGeometry(14, 8.2, length);
      const base = new THREE.Mesh(baseGeo, concreteMat);
      base.position.set(-6.0, 4.1, 0);
      base.receiveShadow = true;

      const deckGeo = new THREE.BoxGeometry(17.5, 1.4, length - 0.8);
      const deck = new THREE.Mesh(deckGeo, standMat);
      deck.position.set(0.4, 5.6, 0);
      deck.rotation.z = -0.44;
      deck.receiveShadow = true;

      const frontWallGeo = new THREE.BoxGeometry(0.8, 2.2, length);
      const frontWall = new THREE.Mesh(frontWallGeo, concreteMat);
      frontWall.position.set(8.2, 1.1, 0);

      const accentStripGeo = new THREE.BoxGeometry(0.9, 0.5, length);
      const accentStrip = new THREE.Mesh(accentStripGeo, accentRedMat);
      accentStrip.position.set(8.22, 1.95, 0);

      const canopyGeo = new THREE.BoxGeometry(18.5, 0.7, length + 1.6);
      const canopy = new THREE.Mesh(canopyGeo, roofMat);
      canopy.position.set(-0.2, 15.2, 0);
      canopy.rotation.z = 0.08;

      const fasciaGeo = new THREE.BoxGeometry(0.6, 1.2, length + 1.6);
      const fascia = new THREE.Mesh(fasciaGeo, accentRedMat);
      fascia.position.set(8.8, 15.8, 0);

      stand.add(base, deck, frontWall, accentStrip, canopy, fascia);

      const colGeo = new THREE.BoxGeometry(0.75, 15.0, 0.75);
      const colCount = Math.max(4, Math.floor(length / 24));
      for (let i = 0; i < colCount; i++) {
        const z = -length * 0.45 + (i / (colCount - 1)) * length * 0.9;
        const col = new THREE.Mesh(colGeo, darkSteelMat);
        col.position.set(-9.5, 7.5, z);
        stand.add(col);
      }

      this.disposableGeometries.push(
        baseGeo,
        deckGeo,
        frontWallGeo,
        accentStripGeo,
        canopyGeo,
        fasciaGeo,
        colGeo,
      );

      return stand;
    };

    // Main Straight West Grandstands cleanly outside the -39m barrier
    const mainStand1 = createGrandstand(140);
    mainStand1.position.set(-56, 0, 130);
    this.group.add(mainStand1);

    const mainStand2 = createGrandstand(140);
    mainStand2.position.set(-56, 0, -40);
    this.group.add(mainStand2);

    const mainStand3 = createGrandstand(120);
    mainStand3.position.set(-56, 0, -210);
    this.group.add(mainStand3);

    // Pit Building & Garage Complex on the East side of the main straight (outside +39m barrier)
    const pitGroup = new THREE.Group();
    pitGroup.position.set(58, 0, 40);

    const pitBodyGeo = new THREE.BoxGeometry(18, 14.5, 240);
    const pitBody = new THREE.Mesh(pitBodyGeo, pitMat);
    pitBody.position.set(0, 7.25, 0);
    pitBody.receiveShadow = true;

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

    towerGroup.add(towerShaft, controlDeck, towerCap, antenna);
    this.group.add(towerGroup);
    this.disposableGeometries.push(towerShaftGeo, controlDeckGeo, towerCapGeo, antennaGeo);

    // Secondary Viewing Stands at key hairpins along the 15X circuit (strictly outside road corridor)
    if (this.track.getDistanceToCenterline(2810, 1520) >= 72) {
      const lakesideStand = createGrandstand(95);
      lakesideStand.position.set(2810, 0, 1520);
      lakesideStand.rotation.y = Math.PI * 0.74;
      this.group.add(lakesideStand);
    }

    if (this.track.getDistanceToCenterline(1540, -1850) >= 72) {
      const northStand = createGrandstand(95);
      northStand.position.set(1540, 0, -1850);
      northStand.rotation.y = -Math.PI * 0.5;
      this.group.add(northStand);
    }

    this.buildHospitalityPavilions(concreteMat, accentRedMat, darkSteelMat, glassMat);
  }

  private buildHospitalityPavilions(
    wallMat: THREE.Material,
    roofMat: THREE.Material,
    trimMat: THREE.Material,
    glassMat: THREE.Material,
  ): void {
    const baseGeo = new THREE.BoxGeometry(22, 10.5, 16);
    const roofGeo = new THREE.ConeGeometry(16.5, 7.2, 4);
    const windowGeo = new THREE.BoxGeometry(22.4, 4.0, 10.4);
    const deckGeo = new THREE.BoxGeometry(26, 1.0, 20);
    this.disposableGeometries.push(baseGeo, roofGeo, windowGeo, deckGeo);

    const spots: Array<[number, number, number]> = [
      [820, -1380, 0.4],
      [1580, -1420, -0.35],
      [1650, 1180, 2.2],
      [-520, 880, 0.15],
      [750, 1300, 1.1],
      [2200, -100, -0.7],
    ];

    for (const [x, z, rotY] of spots) {
      if (this.track.getDistanceToCenterline(x, z) < 72) continue;
      const y = this.groundHeightAt(x, z);
      const pavilion = new THREE.Group();
      pavilion.position.set(x, y, z);
      pavilion.rotation.y = rotY;

      const deck = new THREE.Mesh(deckGeo, trimMat);
      deck.position.y = 0.5;

      const body = new THREE.Mesh(baseGeo, wallMat);
      body.position.y = 5.75;

      const win = new THREE.Mesh(windowGeo, glassMat);
      win.position.y = 6.4;

      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = 14.4;
      roof.rotation.y = Math.PI / 4;

      pavilion.add(deck, body, win, roof);
      this.group.add(pavilion);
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
      color: 0xfffbeb,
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
   * High-performance InstancedMesh alpine forest & granite boulders distributed cleanly
   * along the 10X circuit corridor and hillsides (zero shadow-cast cost for 120 FPS).
   */
  private buildInstancedForestAndRocks(): void {
    const rand = createRng(77721);

    interface TreePlacement {
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
    }

    const pines: TreePlacement[] = [];
    const accents: TreePlacement[] = [];
    const rocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number }> = [];

    // Place lush sunlit trackside groves strictly outside the barrier corridor (dTrack >= 64m)
    const samples = this.track.samples;
    for (let i = 0; i < samples.length && pines.length + accents.length < 760; i += 3) {
      const s = samples[i];
      for (const side of [-1, 1] as const) {
        if (rand() > 0.64) continue;
        const distFromCenter = 66 + rand() * 260;
        const tx = s.point.x + s.right.x * side * distFromCenter + (rand() - 0.5) * 36;
        const tz = s.point.z + s.right.z * side * distFromCenter + (rand() - 0.5) * 36;

        // Keep track corridor & main straight pit/grandstand plaza strictly clear
        if (tx > -128 && tx < 128 && tz > -350 && tz < 330) continue;
        const dTrack = this.track.getDistanceToCenterline(tx, tz);
        if (dTrack < 64) continue;

        const y = this.groundHeightAt(tx, tz);
        if (y < -0.5) continue;

        const scale = 1.6 + rand() * 1.15;
        const rotY = rand() * Math.PI * 2;
        const isAccent = dTrack < 160 && rand() < 0.28;
        if (isAccent) {
          accents.push({ x: tx, y, z: tz, scale, rotY });
        } else {
          pines.push({ x: tx, y, z: tz, scale, rotY });
        }
      }
    }

    // Pine Trees (Composite 3-part InstancedMesh)
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 3.4, 6);
    trunkGeo.translate(0, 1.7, 0);
    const pineLowerGeo = new THREE.ConeGeometry(2.8, 5.6, 6);
    pineLowerGeo.translate(0, 4.9, 0);
    const pineUpperGeo = new THREE.ConeGeometry(2.0, 4.6, 6);
    pineUpperGeo.translate(0, 7.9, 0);

    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x5c3d28,
      roughness: 0.92,
      metalness: 0.02,
    });
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
    });
    this.disposableGeometries.push(trunkGeo, pineLowerGeo, pineUpperGeo);
    this.disposableMaterials.push(trunkMat, pineMat);

    const pineTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length);
    const pineLowerInst = new THREE.InstancedMesh(pineLowerGeo, pineMat, pines.length);
    const pineUpperInst = new THREE.InstancedMesh(pineUpperGeo, pineMat, pines.length);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    for (let i = 0; i < pines.length; i++) {
      const p = pines[i];
      dummy.position.set(p.x, p.y - 0.2, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();

      pineTrunkInst.setMatrixAt(i, dummy.matrix);
      pineLowerInst.setMatrixAt(i, dummy.matrix);
      pineUpperInst.setMatrixAt(i, dummy.matrix);

      tint.setHSL(0.32 + (rand() - 0.5) * 0.06, 0.44 + rand() * 0.14, 0.24 + rand() * 0.1);
      pineLowerInst.setColorAt(i, tint);
      tint.offsetHSL(0, 0.02, 0.04);
      pineUpperInst.setColorAt(i, tint);
    }

    pineTrunkInst.instanceMatrix.needsUpdate = true;
    pineLowerInst.instanceMatrix.needsUpdate = true;
    pineUpperInst.instanceMatrix.needsUpdate = true;
    if (pineLowerInst.instanceColor) pineLowerInst.instanceColor.needsUpdate = true;
    if (pineUpperInst.instanceColor) pineUpperInst.instanceColor.needsUpdate = true;
    pineTrunkInst.computeBoundingSphere();
    pineLowerInst.computeBoundingSphere();
    pineUpperInst.computeBoundingSphere();

    this.group.add(pineTrunkInst, pineLowerInst, pineUpperInst);

    // Ornamental Deciduous Accent Trees
    if (accents.length > 0) {
      const decCrownMainGeo = new THREE.DodecahedronGeometry(2.5, 0);
      decCrownMainGeo.translate(0, 5.4, 0);
      const decCrownSideGeo = new THREE.DodecahedronGeometry(1.75, 0);
      decCrownSideGeo.translate(1.2, 4.4, 0.6);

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
        dummy.position.set(p.x, p.y - 0.2, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale * 0.95);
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

    // Hillside Granite Boulders placed strictly outside 92m track clearance
    for (let i = 0; i < samples.length && rocks.length < 120; i += 14) {
      const s = samples[i];
      const side = rand() > 0.5 ? 1 : -1;
      const distOff = 98 + rand() * 250;
      const rx = s.point.x + s.right.x * side * distOff;
      const rz = s.point.z + s.right.z * side * distOff;
      if (this.track.getDistanceToCenterline(rx, rz) < 92) continue;
      const ry = this.groundHeightAt(rx, rz);
      if (ry < 1.5) continue;

      rocks.push({
        x: rx,
        y: ry,
        z: rz,
        sx: 3.5 + rand() * 7.5,
        sy: 2.4 + rand() * 4.8,
        sz: 3.5 + rand() * 7.2,
        rotY: rand() * Math.PI * 2,
      });
    }

    if (rocks.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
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

        const shade = 0.46 + rand() * 0.18;
        tint.setRGB(shade, shade * 0.98, shade * 0.95);
        rockInst.setColorAt(i, tint);
      }

      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      rockInst.computeBoundingSphere();
      this.group.add(rockInst);
    }
  }

  public dispose(): void {
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    for (const t of this.disposableTextures) t.dispose();
  }
}
