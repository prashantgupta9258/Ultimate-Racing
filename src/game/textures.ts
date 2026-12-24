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
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates photorealistic sunlit motorsport asphalt with realistic mineral aggregate,
 * glossy rubberized racing grooves, subtle damp/tar sheen roughness variation,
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

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bumpMap, roughnessMap };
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
