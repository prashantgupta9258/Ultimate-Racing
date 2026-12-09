import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural texture generation');
  }
  return [canvas, ctx];
}

export interface AsphaltTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Generates realistic dark motorsport asphalt with aggregate grain, rubberized
 * racing groove, crisp white outer track limits, and dashed yellow center line.
 */
export function createAsphaltTextures(maxAnisotropy: number): AsphaltTextureSet {
  const width = 1024;
  const height = 512;
  const [canvas, ctx] = makeCanvas(width, height);
  const [bumpCanvas, bumpCtx] = makeCanvas(width, height);

  // Base dark asphalt tone
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, width, height);

  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, width, height);

  // Subtle racing-line rubber darkening across lanes
  const drawLaneGroove = (cx: number) => {
    const grad = ctx.createLinearGradient(cx - 56, 0, cx + 56, 0);
    grad.addColorStop(0, 'rgba(12, 14, 18, 0)');
    grad.addColorStop(0.5, 'rgba(12, 14, 18, 0.28)');
    grad.addColorStop(1, 'rgba(12, 14, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 56, 0, 112, height);
  };
  drawLaneGroove(width * 0.17);
  drawLaneGroove(width * 0.38);
  drawLaneGroove(width * 0.62);
  drawLaneGroove(width * 0.83);

  // Deterministic pseudo-random asphalt aggregate grain
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 26000; i++) {
    const x = nextRand() * width;
    const y = nextRand() * height;
    const size = 1 + nextRand() * 2.2;
    const v = 30 + Math.floor(nextRand() * 34);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, size, size);

    const b = 95 + Math.floor(nextRand() * 75);
    bumpCtx.fillStyle = `rgb(${b}, ${b}, ${b})`;
    bumpCtx.fillRect(x, y, size, size);
  }

  // Subtle longitudinal asphalt seam streaks
  for (let i = 0; i < 140; i++) {
    const x = nextRand() * width;
    ctx.fillStyle = nextRand() > 0.5 ? 'rgba(255,255,255,0.024)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(x, 0, 1 + nextRand() * 2, height);
  }

  // Crisp outer white boundary lines scaled cleanly for 68m 4X-width super-circuit
  const edgeMargin = 18;
  const edgeLineWidth = 10;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(edgeMargin, 0, edgeLineWidth, height);
  ctx.fillRect(width - edgeMargin - edgeLineWidth, 0, edgeLineWidth, height);

  // Subtle outer shoulder strip tint outside white line
  ctx.fillStyle = 'rgba(16, 19, 24, 0.45)';
  ctx.fillRect(0, 0, edgeMargin, height);
  ctx.fillRect(width - edgeMargin, 0, edgeMargin, height);

  // Dashed yellow center racing dividers (double yellow dashes for high readability)
  ctx.fillStyle = '#facc15';
  const dashCount = 2;
  const dashPeriod = height / dashCount;
  const dashLen = dashPeriod * 0.54;
  for (let i = 0; i < dashCount; i++) {
    const yStart = i * dashPeriod + dashPeriod * 0.23;
    ctx.fillRect(width * 0.5 - 8, yStart, 5, dashLen);
    ctx.fillRect(width * 0.5 + 3, yStart, 5, dashLen);
  }

  // Clean multi-lane dashed white dividers (6 wide racing lanes across 68m road)
  ctx.fillStyle = 'rgba(241, 245, 249, 0.36)';
  const laneFractions = [1 / 6, 2 / 6, 4 / 6, 5 / 6];
  for (const frac of laneFractions) {
    const lx = width * frac - 2;
    for (let i = 0; i < 4; i++) {
      const yStart = i * (height / 4) + 26;
      ctx.fillRect(lx, yStart, 4, 52);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Red and white painted motorsport rumble strip curb texture.
 */
export function createCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  // White half
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 128);
  // Racing red half
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 128, 128, 128);

  // Concrete wear / tire scuffs
  ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 128, 2);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.fillRect(0, 0, 10, 256);
  ctx.fillRect(118, 0, 10, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Checkered start/finish line mat scaled for 4X road width.
 */
export function createStartFinishTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 128);
  const cols = 48;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  // Crisp yellow border bands front and back
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 1024, 8);
  ctx.fillRect(0, 120, 1024, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Lush alpine grass ground texture with organic color variation.
 */
export function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#426b36';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Broad meadow mottling
  for (let i = 0; i < 220; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 48;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const warm = rand() > 0.5;
    grad.addColorStop(0, warm ? 'rgba(92, 134, 58, 0.24)' : 'rgba(42, 74, 34, 0.24)');
    grad.addColorStop(1, 'rgba(66, 107, 54, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grass blades noise
  for (let i = 0; i < 14000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const g = 88 + Math.floor(rand() * 46);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.62)}, ${g}, ${Math.floor(g * 0.48)})`;
    ctx.fillRect(x, y, 2, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Painted concrete & metal racing safety barrier texture.
 */
export function createBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  // Concrete light gray wall
  ctx.fillStyle = '#d1d5db';
  ctx.fillRect(0, 0, 512, 128);

  // Horizontal galvanized guardrail band
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 34, 512, 44);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 38, 512, 10);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 70, 512, 8);

  // High-visibility red/white racing stripe across top edge
  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = (x / 64) % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(x, 0, 64, 24);
  }

  // Dark base strip
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 106, 512, 22);

  // Subtle vertical panel joints
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  for (let x = 0; x < 512; x += 128) {
    ctx.fillRect(x, 0, 3, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Overhead Start / Finish gantry banner texture.
 */
export function createBannerTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);

  // Obsidian carbon background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 256);

  // Diagonal racing stripes on left and right
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(130, 0);
  ctx.lineTo(80, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(944, 0);
  ctx.lineTo(1024, 0);
  ctx.lineTo(1024, 256);
  ctx.lineTo(894, 256);
  ctx.closePath();
  ctx.fill();

  // Checkered accents along top and bottom edge
  for (let x = 0; x < 1024; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? '#f8fafc' : '#1e293b';
    ctx.fillRect(x, 0, 32, 16);
    ctx.fillRect(x, 240, 32, 16);
  }

  // Main title text
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 88px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 114);

  // Subtitle
  ctx.fillStyle = '#facc15';
  ctx.font = '600 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 512, 188);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Corner chevron directional warning sign texture.
 */
export function createChevronTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#facc15';
  for (let offset = 24; offset < 220; offset += 80) {
    ctx.beginPath();
    ctx.moveTo(offset, 16);
    ctx.lineTo(offset + 40, 16);
    ctx.lineTo(offset + 74, 64);
    ctx.lineTo(offset + 40, 112);
    ctx.lineTo(offset, 112);
    ctx.lineTo(offset + 34, 64);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp border
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Grandstand tiered seating texture with colorful subtle spectator seats.
 */
export function createGrandstandTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 256);

  const seatColors = ['#e2e8f0', '#ef4444', '#f59e0b', '#38bdf8', '#94a3b8'];
  let seed = 889;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Horizontal bleacher steps
  for (let row = 0; row < 12; row++) {
    const y = row * 21;
    ctx.fillStyle = row % 2 === 0 ? '#1e293b' : '#273549';
    ctx.fillRect(0, y, 512, 21);

    // Concrete step lip
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, y + 17, 512, 4);

    // Individual seats
    for (let col = 0; col < 32; col++) {
      const x = col * 16 + 3;
      if (col % 10 === 0) continue; // aisle staircase
      ctx.fillStyle = seatColors[Math.floor(rand() * seatColors.length)];
      ctx.fillRect(x, y + 4, 10, 10);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Pit building facade with garage bays and upper VIP glass suites.
 */
export function createPitBuildingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 512, 256);

  // Dark lower pit garage bays
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 140, 512, 116);

  for (let i = 0; i < 4; i++) {
    const x = i * 128 + 14;
    // Garage opening
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, 162, 100, 94);
    // Garage bay header stripe
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#0284c7';
    ctx.fillRect(x, 146, 100, 12);
    // Interior worklight glow
    ctx.fillStyle = 'rgba(248, 250, 252, 0.25)';
    ctx.fillRect(x + 14, 174, 72, 10);
  }

  // Mid concrete fascia band
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 112, 512, 28);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 124, 512, 8);

  // Upper glass hospitality suites
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 26, 512, 86);

  // Glass reflection diagonals & mullions
  ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 64 + 8, 26);
    ctx.lineTo(i * 64 + 34, 26);
    ctx.lineTo(i * 64 + 14, 112);
    ctx.lineTo(i * 64 - 8, 112);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#0f172a';
  for (let i = 0; i <= 8; i++) {
    ctx.fillRect(i * 64 - 2, 26, 4, 86);
  }

  // Roofline cap
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Soft radial ground contact shadow for vehicles and props.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 24, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Atmospheric late-afternoon sky dome gradient with soft sunlit horizon and painted clouds.
 */
export function createSkyDomeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#1d4f91'); // deep alpine zenith
  skyGrad.addColorStop(0.28, '#3b82c4'); // clear mid sky
  skyGrad.addColorStop(0.46, '#87bfe8'); // bright lower sky
  skyGrad.addColorStop(0.53, '#dceaf7'); // crisp misty horizon
  skyGrad.addColorStop(0.58, '#f6d8b8'); // warm golden horizon haze
  skyGrad.addColorStop(1.0, '#8ca894'); // below-horizon bounce

  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Warm sun glow near horizon
  const sunX = 240;
  const sunY = 235;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 175);
  sunGrad.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
  sunGrad.addColorStop(0.18, 'rgba(255, 236, 186, 0.55)');
  sunGrad.addColorStop(0.55, 'rgba(254, 215, 170, 0.16)');
  sunGrad.addColorStop(1, 'rgba(254, 215, 170, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(sunX - 180, sunY - 180, 360, 360);

  // Soft wispy cloud bands
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 42; i++) {
    const cx = rand() * 1024;
    const cy = 115 + rand() * 135;
    const rx = 45 + rand() * 95;
    const ry = 8 + rand() * 16;
    const alpha = 0.08 + rand() * 0.16;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const cg = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    cg.addColorStop(0, `rgba(255, 253, 248, ${alpha})`);
    cg.addColorStop(1, 'rgba(255, 253, 248, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Glossy dark iridescent oil slick / slippery hazard patch texture.
 */
export function createOilSlickTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const baseGrad = ctx.createRadialGradient(128, 128, 16, 128, 128, 118);
  baseGrad.addColorStop(0, 'rgba(6, 10, 18, 0.92)');
  baseGrad.addColorStop(0.55, 'rgba(18, 28, 42, 0.78)');
  baseGrad.addColorStop(0.82, 'rgba(34, 24, 52, 0.45)');
  baseGrad.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.ellipse(128, 128, 118, 110, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Iridescent petroleum sheen rings
  const sheenGrad = ctx.createLinearGradient(45, 50, 210, 200);
  sheenGrad.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
  sheenGrad.addColorStop(0.35, 'rgba(168, 85, 247, 0.36)');
  sheenGrad.addColorStop(0.68, 'rgba(250, 204, 21, 0.28)');
  sheenGrad.addColorStop(1, 'rgba(16, 185, 129, 0.24)');
  ctx.fillStyle = sheenGrad;
  ctx.beginPath();
  ctx.ellipse(124, 122, 84, 70, -0.35, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * High-visibility diagonal red/white/yellow hazard stripe texture for on-track chicane barriers.
 */
export function createHazardBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 128);

  // Diagonal crisp white & amber warning stripes
  ctx.fillStyle = '#f8fafc';
  for (let x = -128; x < 384; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 30, 0);
    ctx.lineTo(x + 76, 128);
    ctx.lineTo(x + 46, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Top & bottom dark rubber tire bands
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 110, 256, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Coarse ochre gravel-trap hazard texture with yellow-black warning border for 50X speed-sapping zones.
 */
export function createGravelTrapTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#92744a';
  ctx.fillRect(0, 0, 256, 256);

  // Deterministic coarse gravel pebbles
  let seed = 44219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 1.2 + rand() * 2.8;
    const shade = rand();
    ctx.fillStyle =
      shade < 0.35 ? '#6b5333' : shade < 0.72 ? '#b08e5d' : '#d4b483';
    ctx.fillRect(x, y, r, r);
  }

  // High-contrast caution stripes along outer borders
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 242, 256, 14);
  ctx.fillStyle = '#111827';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 16, 14);
    ctx.fillRect(x + 16, 242, 16, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
