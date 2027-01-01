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

/**
 * Converts a grayscale heightfield canvas into a seamless tangent-space PBR normal map
 * using a 3x3 Sobel filter. Stays in linear NoColorSpace as required by Three.js PBR.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
  maxAnisotropy: number,
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(dX * dX + dY * dY + nz * nz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const normalTex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  normalTex.wrapS = wrapS;
  normalTex.wrapT = wrapT;
  normalTex.anisotropy = maxAnisotropy;
  normalTex.generateMipmaps = true;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.needsUpdate = true;
  return normalTex;
}

export interface AsphaltTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates photorealistic sunlit motorsport asphalt with realistic mineral aggregate,
 * tangent-space normal map, glossy rubberized racing grooves, roughness variation,
 * crisp white outer track limits, and dashed lane markings.
 */
export function createAsphaltTextures(maxAnisotropy: number): AsphaltTextureSet {
  const width = 1024;
  const height = 512;
  const [canvas, ctx] = makeCanvas(width, height);
  const [bumpCanvas, bumpCtx] = makeCanvas(width, height);
  const [roughCanvas, roughCtx] = makeCanvas(width, height);

  // Realistic sunlit motorway/circuit tarmac tone
  ctx.fillStyle = '#343942';
  ctx.fillRect(0, 0, width, height);

  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, width, height);

  // Base tarmac roughness (medium-matte ~0.72 so sunlight catches sheen at grazing angles)
  roughCtx.fillStyle = 'rgb(184, 184, 184)';
  roughCtx.fillRect(0, 0, width, height);

  // Subtle paved lane panel shading + glossy tire-polished racing tracks
  const drawLaneGroove = (cx: number) => {
    const grad = ctx.createLinearGradient(cx - 64, 0, cx + 64, 0);
    grad.addColorStop(0, 'rgba(18, 21, 26, 0)');
    grad.addColorStop(0.5, 'rgba(18, 21, 26, 0.34)');
    grad.addColorStop(1, 'rgba(18, 21, 26, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 64, 0, 128, height);

    // Rubber-polished grooves are smoother (lower roughness -> crisp sunlight reflection)
    const rGrad = roughCtx.createLinearGradient(cx - 58, 0, cx + 58, 0);
    rGrad.addColorStop(0, 'rgba(95, 95, 95, 0)');
    rGrad.addColorStop(0.5, 'rgba(95, 95, 95, 0.75)');
    rGrad.addColorStop(1, 'rgba(95, 95, 95, 0)');
    roughCtx.fillStyle = rGrad;
    roughCtx.fillRect(cx - 58, 0, 116, height);
  };
  drawLaneGroove(width * 0.16);
  drawLaneGroove(width * 0.37);
  drawLaneGroove(width * 0.63);
  drawLaneGroove(width * 0.84);

  // Deterministic pseudo-random mineral aggregate & micro-speckle
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 32000; i++) {
    const x = nextRand() * width;
    const y = nextRand() * height;
    const size = 1 + nextRand() * 2.1;
    const v = 38 + Math.floor(nextRand() * 46);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, size, size);

    const b = 86 + Math.floor(nextRand() * 88);
    bumpCtx.fillStyle = `rgb(${b}, ${b}, ${b})`;
    bumpCtx.fillRect(x, y, size, size);
  }

  // Realistic longitudinal tar-seal streaks & sunlit micro-variation
  for (let i = 0; i < 180; i++) {
    const x = nextRand() * width;
    const w = 1 + nextRand() * 2.5;
    ctx.fillStyle = nextRand() > 0.45 ? 'rgba(255,255,255,0.032)' : 'rgba(8,10,14,0.065)';
    ctx.fillRect(x, 0, w, height);

    roughCtx.fillStyle = nextRand() > 0.5 ? 'rgba(110,110,110,0.3)' : 'rgba(215,215,215,0.22)';
    roughCtx.fillRect(x, 0, w * 1.8, height);
  }

  // Crisp outer white boundary lines scaled cleanly for 68m 4X-width super-circuit
  const edgeMargin = 18;
  const edgeLineWidth = 10;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(edgeMargin, 0, edgeLineWidth, height);
  ctx.fillRect(width - edgeMargin - edgeLineWidth, 0, edgeLineWidth, height);

  // Painted markings have slightly glossier paint finish
  roughCtx.fillStyle = 'rgb(125, 125, 125)';
  roughCtx.fillRect(edgeMargin, 0, edgeLineWidth, height);
  roughCtx.fillRect(width - edgeMargin - edgeLineWidth, 0, edgeLineWidth, height);

  // Subtle darker outer shoulder strip tint outside white line
  ctx.fillStyle = 'rgba(20, 24, 30, 0.42)';
  ctx.fillRect(0, 0, edgeMargin, height);
  ctx.fillRect(width - edgeMargin, 0, edgeMargin, height);

  // Double yellow highway/circuit center dividers
  ctx.fillStyle = '#facc15';
  const dashCount = 2;
  const dashPeriod = height / dashCount;
  const dashLen = dashPeriod * 0.56;
  for (let i = 0; i < dashCount; i++) {
    const yStart = i * dashPeriod + dashPeriod * 0.22;
    ctx.fillRect(width * 0.5 - 8, yStart, 5, dashLen);
    ctx.fillRect(width * 0.5 + 3, yStart, 5, dashLen);
  }

  // Clean multi-lane dashed white dividers (6 wide racing lanes across 68m road)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.48)';
  const laneFractions = [1 / 6, 2 / 6, 4 / 6, 5 / 6];
  for (const frac of laneFractions) {
    const lx = width * frac - 2;
    for (let i = 0; i < 4; i++) {
      const yStart = i * (height / 4) + 24;
      ctx.fillRect(lx, yStart, 4, 56);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(
    bumpCanvas,
    1.8,
    THREE.ClampToEdgeWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, normalMap, bumpMap, roughnessMap };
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
 * Sunlit European/Alpine hillside grass texture with rich multi-octave meadow tones,
 * sunlit olive-gold patches, cool emerald shade, and subtle earth/clover micro-detail.
 */
export function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#486e35';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Large soft macro-variation sweeps to break up tiling at high speeds
  for (let i = 0; i < 64; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 64 + rand() * 110;
    const grad = ctx.createRadialGradient(x, y, 8, x, y, r);
    const tone = rand();
    if (tone < 0.4) {
      grad.addColorStop(0, 'rgba(132, 152, 68, 0.24)'); // sunlit olive-gold meadow
    } else if (tone < 0.78) {
      grad.addColorStop(0, 'rgba(34, 68, 30, 0.26)'); // deep emerald valley shade
    } else {
      grad.addColorStop(0, 'rgba(118, 100, 66, 0.16)'); // warm dry earth undertone
    }
    grad.addColorStop(1, 'rgba(72, 110, 53, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Medium meadow & clover patches
  for (let i = 0; i < 280; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 14 + rand() * 44;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const tone = rand();
    if (tone < 0.34) {
      grad.addColorStop(0, 'rgba(128, 158, 66, 0.28)'); // warm sunlit grass
    } else if (tone < 0.7) {
      grad.addColorStop(0, 'rgba(40, 76, 33, 0.28)'); // lush shadow turf
    } else if (tone < 0.9) {
      grad.addColorStop(0, 'rgba(112, 98, 64, 0.19)'); // dry earth/straw
    } else {
      grad.addColorStop(0, 'rgba(84, 128, 56, 0.24)'); // fresh clover patch
    }
    grad.addColorStop(1, 'rgba(66, 107, 54, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine organic grass blades & subtle soil speckles
  for (let i = 0; i < 20000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const g = 86 + Math.floor(rand() * 58);
    const warm = rand() > 0.72 ? 12 : 0;
    ctx.fillStyle = `rgb(${Math.floor(g * 0.67) + warm}, ${g}, ${Math.floor(g * 0.42)})`;
    ctx.fillRect(x, y, 2, 3 + (rand() > 0.6 ? 1 : 0));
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
 * Crisp sunlit motorsport sky dome with Rayleigh alpine afternoon gradient,
 * glowing sun disk & Mie scattering halo, cirrus wisps, layered cumulus clouds,
 * and misty horizon matching scene.fog (#d4e5f5).
 */
export function createSkyDomeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#0b356e'); // deep Rayleigh alpine zenith
  skyGrad.addColorStop(0.22, '#1d64b3'); // vivid cobalt upper sky
  skyGrad.addColorStop(0.42, '#6eb2ea'); // crisp afternoon mid sky
  skyGrad.addColorStop(0.51, '#d4e5f5'); // atmospheric mist matching scene.fog
  skyGrad.addColorStop(0.56, '#f7dec0'); // warm golden horizon bounce
  skyGrad.addColorStop(1.0, '#728b78'); // grounded valley bounce

  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Mie scattering halo & crisp afternoon sun disk
  const sunX = 240;
  const sunY = 216;
  const mieGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 240);
  mieGrad.addColorStop(0.0, 'rgba(255, 255, 246, 1.0)');
  mieGrad.addColorStop(0.05, 'rgba(255, 250, 224, 0.96)');
  mieGrad.addColorStop(0.14, 'rgba(255, 236, 192, 0.62)');
  mieGrad.addColorStop(0.38, 'rgba(255, 220, 168, 0.24)');
  mieGrad.addColorStop(0.72, 'rgba(254, 214, 174, 0.08)');
  mieGrad.addColorStop(1.0, 'rgba(254, 214, 174, 0)');
  ctx.fillStyle = mieGrad;
  ctx.fillRect(sunX - 245, sunY - 245, 490, 490);

  // High-altitude wispy cirrus streaks
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 24; i++) {
    const cx = rand() * 1024;
    const cy = 44 + rand() * 115;
    const rx = 85 + rand() * 165;
    const ry = 2.5 + rand() * 4.5;
    const alpha = 0.05 + rand() * 0.09;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rand() - 0.5) * 0.08);
    ctx.scale(1, ry / rx);
    const wg = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    wg.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    wg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Layered sunlit cumulus cloud banks (bright cream tops, soft cool-blue undersides)
  for (let i = 0; i < 72; i++) {
    const cx = rand() * 1024;
    const cy = 104 + rand() * 144;
    const rx = 44 + rand() * 112;
    const ry = 10 + rand() * 22;
    const alpha = 0.14 + rand() * 0.28;

    // Cool atmospheric underside
    ctx.save();
    ctx.translate(cx, cy + ry * 0.34);
    ctx.scale(1, (ry * 0.72) / rx);
    const shadowG = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    shadowG.addColorStop(0, `rgba(154, 179, 212, ${alpha * 0.78})`);
    shadowG.addColorStop(1, 'rgba(154, 179, 212, 0)');
    ctx.fillStyle = shadowG;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Warm sunlit upper puff
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const cg = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    cg.addColorStop(0, `rgba(255, 253, 246, ${alpha})`);
    cg.addColorStop(0.62, `rgba(255, 249, 240, ${alpha * 0.48})`);
    cg.addColorStop(1, 'rgba(255, 253, 246, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Horizon mist band so sky transitions seamlessly into alpine peaks and fog
  const mistGrad = ctx.createLinearGradient(0, 224, 0, 272);
  mistGrad.addColorStop(0, 'rgba(212, 229, 245, 0)');
  mistGrad.addColorStop(0.6, 'rgba(212, 229, 245, 0.38)');
  mistGrad.addColorStop(1, 'rgba(212, 229, 245, 0)');
  ctx.fillStyle = mistGrad;
  ctx.fillRect(0, 224, 1024, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Soft layered translucent cream-white cloud sprite texture for the instanced high-altitude cloud canopy.
 */
export function createCloudPuffTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const puffs: Array<[number, number, number, number]> = [
    [128, 128, 88, 0.56],
    [82, 134, 64, 0.46],
    [174, 132, 66, 0.44],
    [108, 106, 56, 0.42],
    [152, 110, 58, 0.42],
    [128, 148, 62, 0.3],
  ];

  // Subtle cool-blue base shadow layer
  for (const [x, y, r, a] of puffs) {
    const sg = ctx.createRadialGradient(x, y + 10, 4, x, y + 10, r);
    sg.addColorStop(0, `rgba(182, 202, 226, ${a * 0.45})`);
    sg.addColorStop(1, 'rgba(182, 202, 226, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(x, y + 10, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit cream-white top puffs
  for (const [x, y, r, a] of puffs) {
    const grad = ctx.createRadialGradient(x, y - 4, 4, x, y - 4, r);
    grad.addColorStop(0, `rgba(255, 254, 249, ${a})`);
    grad.addColorStop(0.55, `rgba(250, 248, 242, ${a * 0.52})`);
    grad.addColorStop(1, 'rgba(255, 254, 249, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y - 4, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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

/**
 * Glowing electric-cyan triple-chevron on-track FAST Speed Booster Pad texture.
 */
export function createSpeedBoosterPadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  // Dark metallic runway plate with neon cyan/emerald border glow
  const plateGrad = ctx.createLinearGradient(0, 0, 0, 512);
  plateGrad.addColorStop(0, 'rgba(6, 182, 212, 0.24)');
  plateGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.44)');
  plateGrad.addColorStop(1, 'rgba(6, 182, 212, 0.24)');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(14, 8, 228, 496);

  // Crisp glowing cyan side rails
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(8, 8, 12, 496);
  ctx.fillRect(236, 8, 12, 496);

  // Four stacked glowing forward chevrons pointing toward +Z (bottom-to-top in UV -> forward)
  for (let i = 0; i < 4; i++) {
    const baseY = 66 + i * 114;
    ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#f0f9ff';
    ctx.beginPath();
    ctx.moveTo(128, baseY - 40);
    ctx.lineTo(214, baseY + 26);
    ctx.lineTo(214, baseY + 64);
    ctx.lineTo(128, baseY - 2);
    ctx.lineTo(42, baseY + 64);
    ctx.lineTo(42, baseY + 26);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Glowing crimson-amber reverse-chevron on-track SLOW Speed Booster (Decel Trap) Pad texture.
 */
export function createSlowBoosterPadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  // Dark crimson magnetic-drag plate with high-visibility amber-red rails
  const plateGrad = ctx.createLinearGradient(0, 0, 0, 512);
  plateGrad.addColorStop(0, 'rgba(185, 28, 28, 0.28)');
  plateGrad.addColorStop(0.5, 'rgba(220, 38, 38, 0.50)');
  plateGrad.addColorStop(1, 'rgba(185, 28, 28, 0.28)');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(14, 8, 228, 496);

  // High-visibility warning side rails (red/amber alternating dashes)
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(8, 8, 12, 496);
  ctx.fillRect(236, 8, 12, 496);
  ctx.fillStyle = '#fbbf24';
  for (let y = 16; y < 492; y += 64) {
    ctx.fillRect(8, y, 12, 26);
    ctx.fillRect(236, y, 12, 26);
  }

  // Four stacked glowing REVERSE chevrons pointing backward (braking/deceleration cue)
  for (let i = 0; i < 4; i++) {
    const baseY = 66 + i * 114;
    ctx.fillStyle = i % 2 === 0 ? '#fca5a5' : '#fde047';
    ctx.beginPath();
    ctx.moveTo(128, baseY + 62);
    ctx.lineTo(214, baseY - 4);
    ctx.lineTo(214, baseY - 40);
    ctx.lineTo(128, baseY + 24);
    ctx.lineTo(42, baseY - 40);
    ctx.lineTo(42, baseY - 4);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Crisp European-style motorsport license plate for rear car detailing.
 */
export function createLicensePlateTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);

  // Blue euro strip on left
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 32, 64);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(10, 14, 12, 12);

  // Dark metal border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 58);

  // Crisp stamped registration lettering
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 36px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ULT·GT1', 144, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 2x2 Twill Carbon Fiber PBR texture set (albedo + tangent-space weave normal + roughness).
 */
export function createCarbonWeaveTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const [heightCanvas, heightCtx] = makeCanvas(size, size);
  const [roughCanvas, roughCtx] = makeCanvas(size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const ix = (x / cell) | 0;
      const iy = (y / cell) | 0;
      const diag = (ix + iy) % 4 < 2;

      ctx.fillStyle = diag ? '#1e242e' : '#10141b';
      ctx.fillRect(x, y, cell, cell);
      ctx.fillStyle = diag ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      heightCtx.fillStyle = diag ? '#b4b4b4' : '#5c5c5c';
      heightCtx.fillRect(x, y, cell, cell);

      roughCtx.fillStyle = diag ? 'rgb(74, 74, 74)' : 'rgb(122, 122, 122)';
      roughCtx.fillRect(x, y, cell, cell);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(
    heightCanvas,
    1.6,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );
  normalMap.repeat.set(16, 16);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(16, 16);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

/**
 * Terrain PBR micro-normal & roughness map so hillside turf and granite catch oblique sunlight.
 */
export function createTerrainPBRTextures(maxAnisotropy: number): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [heightCanvas, heightCtx] = makeCanvas(size, size);
  const [roughCanvas, roughCtx] = makeCanvas(size, size);

  heightCtx.fillStyle = '#808080';
  heightCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = 'rgb(225, 225, 225)';
  roughCtx.fillRect(0, 0, size, size);

  let seed = 8191;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.2;
    const h = 70 + Math.floor(rand() * 116);
    heightCtx.fillStyle = `rgb(${h},${h},${h})`;
    heightCtx.fillRect(x, y, r, r);

    const rv = 190 + Math.floor(rand() * 58);
    roughCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    roughCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }

  const normalMap = heightCanvasToNormalTexture(
    heightCanvas,
    1.5,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );
  normalMap.repeat.set(96, 96);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(96, 96);
  roughnessMap.anisotropy = maxAnisotropy;

  return { normalMap, roughnessMap };
}

/**
 * Seamless multi-frequency tangent-space ripple normal map for the alpine valley lake.
 */
export function createWaterNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const [heightCanvas, heightCtx] = makeCanvas(size, size);
  const img = heightCtx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const w1 = Math.sin(u * 3 + Math.cos(v * 2) * 0.8);
      const w2 = Math.cos(v * 5 - Math.sin(u * 3) * 0.7) * 0.65;
      const w3 = Math.sin((u + v) * 7) * 0.32;
      const w4 = Math.cos((u * 2 - v * 6) + 1.2) * 0.25;
      const h = THREE.MathUtils.clamp(0.5 + (w1 + w2 + w3 + w4) * 0.22, 0, 1);
      const val = Math.round(h * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  heightCtx.putImageData(img, 0, 0);

  const normalMap = heightCanvasToNormalTexture(
    heightCanvas,
    2.4,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );
  normalMap.repeat.set(14, 14);
  return normalMap;
}

/**
 * Brushed concrete & galvanized barrier normal map for trackside walls and structures.
 */
export function createConcreteNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const [heightCanvas, heightCtx] = makeCanvas(w, h);
  heightCtx.fillStyle = '#808080';
  heightCtx.fillRect(0, 0, w, h);

  let seed = 2049;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 3200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 96 + Math.floor(rand() * 64);
    heightCtx.fillStyle = `rgb(${v},${v},${v})`;
    heightCtx.fillRect(x, y, 2, 2);
  }
  heightCtx.fillStyle = '#b8b8b8';
  heightCtx.fillRect(0, 38, w, 10);
  heightCtx.fillStyle = '#505050';
  heightCtx.fillRect(0, 70, w, 8);

  return heightCanvasToNormalTexture(
    heightCanvas,
    1.7,
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
    maxAnisotropy,
  );
}

/**
 * High-contrast motorsport braking distance marker board ("200", "100", "50").
 */
export function createBrakingBoardTexture(
  distanceLabel: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 118);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 54px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(distanceLabel, 64, 58);

  ctx.fillStyle = '#dc2626';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('METERS', 64, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Soft radial puff texture for GPU-instanced smoke, dust, spark halos, and nitrous flames.
 */
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.34)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * True Floating-Point Procedural HDRI Equirectangular Environment Map (FloatType).
 * Encodes physically plausible linear sky radiance, intense >18.0 solar disk,
 * Mie aureole, sunlit cloud bands, and grounded alpine valley bounce for crisp PBR IBL.
 */
export function createAlpineHDRITexture(sunDir: THREE.Vector3): THREE.DataTexture {
  const width = 256;
  const height = 128;
  const data = new Float32Array(width * height * 4);
  const dir = new THREE.Vector3();
  const sunN = sunDir.clone().normalize();

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = (1 - v) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      dir.set(-sinPhi * Math.sin(theta), cosPhi, -sinPhi * Math.cos(theta)).normalize();

      const elev = dir.y;
      let r = 0;
      let g = 0;
      let b = 0;

      if (elev >= 0) {
        const h = Math.pow(1 - elev, 2.4);
        r = THREE.MathUtils.lerp(0.24, 1.42, h);
        g = THREE.MathUtils.lerp(0.56, 1.62, h);
        b = THREE.MathUtils.lerp(1.45, 1.98, h);

        const horizonBand = Math.exp(-elev * 7.5);
        r += horizonBand * 0.65;
        g += horizonBand * 0.42;
        b += horizonBand * 0.22;

        const cloudNoise =
          Math.sin(theta * 5 + elev * 9) * 0.5 +
          Math.cos(theta * 11 - elev * 14) * 0.35 +
          Math.sin(theta * 17) * 0.15;
        if (cloudNoise > 0.28 && elev > 0.08 && elev < 0.68) {
          const cBoost = (cloudNoise - 0.28) * 1.45;
          r += cBoost * 1.4;
          g += cBoost * 1.35;
          b += cBoost * 1.28;
        }
      } else {
        const groundFactor = Math.min(1, -elev * 3.5);
        r = THREE.MathUtils.lerp(0.45, 0.12, groundFactor);
        g = THREE.MathUtils.lerp(0.52, 0.16, groundFactor);
        b = THREE.MathUtils.lerp(0.42, 0.14, groundFactor);
      }

      const sunDot = Math.max(0, dir.dot(sunN));
      const mieGlow = Math.pow(sunDot, 16) * 2.4 + Math.pow(sunDot, 96) * 7.5;
      const sunDisc = sunDot > 0.9965 ? 18.0 * THREE.MathUtils.smoothstep(sunDot, 0.9965, 0.9992) : 0;
      r += mieGlow * 1.15 + sunDisc * 1.05;
      g += mieGlow * 0.98 + sunDisc * 0.96;
      b += mieGlow * 0.72 + sunDisc * 0.82;

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrTex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.needsUpdate = true;
  return hdrTex;
}

/**
 * Procedural ridged conifer bark texture + tangent-space normal map for GPU-instanced forest trunks.
 */
export function createBarkTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const w = 128;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const [heightCanvas, heightCtx] = makeCanvas(w, h);

  ctx.fillStyle = '#4a3222';
  ctx.fillRect(0, 0, w, h);
  heightCtx.fillStyle = '#808080';
  heightCtx.fillRect(0, 0, w, h);

  let seed = 6173;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rw = 2 + rand() * 5;
    const rh = 18 + rand() * 44;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(28, 17, 10, 0.45)' : 'rgba(105, 76, 52, 0.32)';
    ctx.fillRect(x, y, rw, rh);

    const hv = dark ? 64 : 186;
    heightCtx.fillStyle = `rgba(${hv},${hv},${hv},0.55)`;
    heightCtx.fillRect(x, y, rw, rh);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(
    heightCanvas,
    2.1,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );
  normalMap.repeat.set(2, 2);
  return { map, normalMap };
}

/**
 * Procedural craggy granite rock surface bump map for alpine boulders and cliff outcrops.
 */
export function createRockBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = 9511;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 24;
    const shade = 70 + Math.floor(rand() * 120);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.28)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 55 + Math.floor(rand() * 145);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural racing slick & tire sidewall micro-bump texture.
 */
export function createTireBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  // Circumferential tread grooves
  ctx.fillStyle = '#383838';
  ctx.fillRect(28, 0, 8, 128);
  ctx.fillRect(92, 0, 8, 128);
  ctx.fillStyle = '#525252';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(10, y, 16, 4);
    ctx.fillRect(102, y + 8, 16, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Soft dual-beam forward headlight projection cone texture for illuminating dark moonlit asphalt.
 */
export function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const drawBeam = (cx: number) => {
    const grad = ctx.createRadialGradient(cx, 232, 4, cx, 118, 138);
    grad.addColorStop(0.0, 'rgba(240, 248, 255, 0.78)');
    grad.addColorStop(0.35, 'rgba(219, 236, 255, 0.42)');
    grad.addColorStop(0.75, 'rgba(186, 218, 255, 0.14)');
    grad.addColorStop(1.0, 'rgba(186, 218, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - 12, 244);
    ctx.lineTo(cx - 82, 10);
    ctx.lineTo(cx + 82, 10);
    ctx.lineTo(cx + 12, 244);
    ctx.closePath();
    ctx.fill();
  };

  drawBeam(86);
  drawBeam(170);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tapered translucent motion-blur streak texture that races along the asphalt at high speeds.
 */
export function createRoadStreakTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(64, 256);
  ctx.clearRect(0, 0, 64, 256);

  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
  vGrad.addColorStop(0.28, 'rgba(220, 238, 255, 0.55)');
  vGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.92)');
  vGrad.addColorStop(0.85, 'rgba(200, 225, 255, 0.4)');
  vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');

  const hGrad = ctx.createLinearGradient(0, 0, 64, 0);
  hGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  hGrad.addColorStop(1.0, 'rgba(255,255,255,0)');

  ctx.fillStyle = vGrad;
  ctx.fillRect(18, 0, 28, 256);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a lightweight 128x128 seamless tileable multi-octave noise DataTexture
 * (R = macro cloud lobes, G = medium billows, B = fine wisps) for fast hardware-filtered cloud raymarching.
 */
export function createCloudNoiseTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);

  const hash2 = (ix: number, iy: number, seed: number): number => {
    const x = ((ix % size) + size) % size;
    const y = ((iy % size) + size) % size;
    let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };

  const smoothTileNoise = (u: number, v: number, freq: number, seed: number): number => {
    const fx = u * freq;
    const fy = v * freq;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);

    const wrap = (k: number) => ((k % freq) + freq) % freq;
    const n00 = hash2(wrap(x0), wrap(y0), seed);
    const n10 = hash2(wrap(x0 + 1), wrap(y0), seed);
    const n01 = hash2(wrap(x0), wrap(y0 + 1), seed);
    const n11 = hash2(wrap(x0 + 1), wrap(y0 + 1), seed);

    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro =
        smoothTileNoise(u, v, 4, 11) * 0.65 +
        smoothTileNoise(u, v, 8, 23) * 0.35;
      const detail =
        smoothTileNoise(u, v, 12, 37) * 0.6 +
        smoothTileNoise(u, v, 24, 53) * 0.4;
      const wisp = smoothTileNoise(u, v, 32, 71);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(macro * 255);
      data[idx + 1] = Math.round(detail * 255);
      data[idx + 2] = Math.round(wisp * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}


