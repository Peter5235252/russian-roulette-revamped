import * as THREE from 'three';

export interface ProceduralTextureSet {
  tableMap: THREE.CanvasTexture;
  tableRoughnessMap: THREE.CanvasTexture;
  tableBumpMap: THREE.CanvasTexture;
  tableNormalMap: THREE.DataTexture;
  floorMap: THREE.CanvasTexture;
  floorRoughnessMap: THREE.CanvasTexture;
  floorBumpMap: THREE.CanvasTexture;
  floorNormalMap: THREE.DataTexture;
  wallMap: THREE.CanvasTexture;
  wallRoughnessMap: THREE.CanvasTexture;
  wallNormalMap: THREE.DataTexture;
  brickMap: THREE.CanvasTexture;
  brickRoughnessMap: THREE.CanvasTexture;
  brickNormalMap: THREE.DataTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  asphaltNormalMap: THREE.DataTexture;
  gunMetalBumpMap: THREE.CanvasTexture;
  gunMetalRoughnessMap: THREE.CanvasTexture;
  gunMetalNormalMap: THREE.DataTexture;
  woodGripMap: THREE.CanvasTexture;
  woodGripBumpMap: THREE.CanvasTexture;
  woodGripNormalMap: THREE.DataTexture;
  cloakBumpMap: THREE.CanvasTexture;
  cloakNormalMap: THREE.DataTexture;
  smokeSpriteMap: THREE.CanvasTexture;
  bloodSplatMap: THREE.CanvasTexture;
  bloodSplatRoughnessMap: THREE.CanvasTexture;
  bloodSplatNormalMap: THREE.DataTexture;
  bloodStreakMap: THREE.CanvasTexture;
  bloodStreakNormalMap: THREE.DataTexture;
  clubFloorMap: THREE.CanvasTexture;
  clubFloorRoughnessMap: THREE.CanvasTexture;
  clubFloorNormalMap: THREE.DataTexture;
  facadeWindowMap: THREE.CanvasTexture;
  facadeWindowEmissiveMap: THREE.CanvasTexture;
  corrugatedMap: THREE.CanvasTexture;
  corrugatedNormalMap: THREE.DataTexture;
  flyerCollageMap: THREE.CanvasTexture;
  dispose: () => void;
}

// Deterministic fast PRNG for crisp reproducible procedural grain
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Convert a grayscale height canvas into a crisp tileable tangent-space normal map via Sobel filter
function generateNormalMapFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1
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

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.max(0, Math.min(255, Math.round((-dx * invLen * 0.5 + 0.5) * 255)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round((-dy * invLen * 0.5 + 0.5) * 255)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round((dz * invLen * 0.5 + 0.5) * 255)));
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(): ProceduralTextureSet {
  const rand = mulberry32(133742);

  // 1. Worn Dark Oak & Charred Gritty Tabletop (512x512)
  const [tableColCanvas, tableColCtx] = makeCanvas(512, 512);
  const [tableRoughCanvas, tableRoughCtx] = makeCanvas(512, 512);
  const [tableBumpCanvas, tableBumpCtx] = makeCanvas(512, 512);

  tableColCtx.fillStyle = '#1e1512';
  tableColCtx.fillRect(0, 0, 512, 512);
  tableRoughCtx.fillStyle = '#d4d4d4';
  tableRoughCtx.fillRect(0, 0, 512, 512);
  tableBumpCtx.fillStyle = '#808080';
  tableBumpCtx.fillRect(0, 0, 512, 512);

  const plankCount = 6;
  const plankH = 512 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const shadeDelta = Math.floor((rand() - 0.5) * 12);
    tableColCtx.fillStyle = `rgb(${32 + shadeDelta}, ${22 + Math.floor(shadeDelta * 0.7)}, ${19 + Math.floor(shadeDelta * 0.6)})`;
    tableColCtx.fillRect(0, y0, 512, plankH);

    for (let i = 0; i < 85; i++) {
      const gy = y0 + rand() * plankH;
      const alpha = 0.09 + rand() * 0.18;
      const dark = rand() > 0.35;
      tableColCtx.strokeStyle = dark ? `rgba(8,5,4,${alpha})` : `rgba(68,48,38,${alpha * 0.75})`;
      tableColCtx.lineWidth = 1 + rand() * 2.2;
      tableColCtx.beginPath();
      tableColCtx.moveTo(0, gy);
      const wave = (rand() - 0.5) * 9;
      tableColCtx.bezierCurveTo(170, gy + wave, 340, gy - wave, 512, gy);
      tableColCtx.stroke();

      tableBumpCtx.strokeStyle = dark ? `rgba(76,76,76,${alpha * 1.15})` : `rgba(176,176,176,${alpha * 0.9})`;
      tableBumpCtx.lineWidth = 1 + rand() * 1.6;
      tableBumpCtx.beginPath();
      tableBumpCtx.moveTo(0, gy);
      tableBumpCtx.bezierCurveTo(170, gy + wave, 340, gy - wave, 512, gy);
      tableBumpCtx.stroke();

      tableRoughCtx.strokeStyle = dark ? `rgba(240,240,240,${alpha})` : `rgba(165,165,165,${alpha})`;
      tableRoughCtx.lineWidth = 1.5;
      tableRoughCtx.beginPath();
      tableRoughCtx.moveTo(0, gy);
      tableRoughCtx.lineTo(512, gy);
      tableRoughCtx.stroke();
    }

    // Plank seam crevice
    tableColCtx.fillStyle = 'rgba(4, 2, 2, 0.85)';
    tableColCtx.fillRect(0, y0, 512, 3);
    tableBumpCtx.fillStyle = 'rgb(20, 20, 20)';
    tableBumpCtx.fillRect(0, y0, 512, 3.5);
    tableRoughCtx.fillStyle = 'rgb(252, 252, 252)';
    tableRoughCtx.fillRect(0, y0, 512, 3.5);
  }

  // Worn center sheen + sticky spilled whiskey/blood rings + cigarette scorches
  const centerWear = tableRoughCtx.createRadialGradient(256, 256, 20, 256, 256, 230);
  centerWear.addColorStop(0, 'rgba(115, 115, 115, 0.44)');
  centerWear.addColorStop(1, 'rgba(230, 230, 230, 0.0)');
  tableRoughCtx.fillStyle = centerWear;
  tableRoughCtx.fillRect(0, 0, 512, 512);

  for (let r = 0; r < 6; r++) {
    const rx = 60 + rand() * 392;
    const ry = 60 + rand() * 392;
    const rad = 16 + rand() * 24;
    tableColCtx.strokeStyle = r % 2 === 0 ? 'rgba(42, 12, 10, 0.34)' : 'rgba(14, 10, 8, 0.38)';
    tableColCtx.lineWidth = 2.5 + rand() * 2;
    tableColCtx.beginPath();
    tableColCtx.arc(rx, ry, rad, 0, Math.PI * 2);
    tableColCtx.stroke();

    tableRoughCtx.strokeStyle = 'rgba(72, 72, 72, 0.42)';
    tableRoughCtx.lineWidth = 3.5;
    tableRoughCtx.beginPath();
    tableRoughCtx.arc(rx, ry, rad, 0, Math.PI * 2);
    tableRoughCtx.stroke();
  }

  // Cigarette burns & knife gouges
  for (let b = 0; b < 9; b++) {
    const bx = 40 + rand() * 432;
    const by = 40 + rand() * 432;
    const grad = tableColCtx.createRadialGradient(bx, by, 1, bx, by, 7 + rand() * 5);
    grad.addColorStop(0, 'rgba(5, 4, 3, 0.85)');
    grad.addColorStop(0.6, 'rgba(24, 14, 9, 0.45)');
    grad.addColorStop(1, 'rgba(24, 14, 9, 0)');
    tableColCtx.fillStyle = grad;
    tableColCtx.beginPath();
    tableColCtx.arc(bx, by, 11, 0, Math.PI * 2);
    tableColCtx.fill();
  }

  for (let s = 0; s < 68; s++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const ang = rand() * Math.PI * 2;
    const len = 14 + rand() * 56;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;

    tableColCtx.strokeStyle = s % 4 === 0 ? 'rgba(92, 68, 52, 0.28)' : 'rgba(12, 8, 7, 0.32)';
    tableColCtx.lineWidth = 1 + (s % 3 === 0 ? 0.8 : 0);
    tableColCtx.beginPath();
    tableColCtx.moveTo(sx, sy);
    tableColCtx.lineTo(ex, ey);
    tableColCtx.stroke();

    tableBumpCtx.strokeStyle = 'rgba(38, 38, 38, 0.65)';
    tableBumpCtx.lineWidth = 1.2;
    tableBumpCtx.beginPath();
    tableBumpCtx.moveTo(sx, sy);
    tableBumpCtx.lineTo(ex, ey);
    tableBumpCtx.stroke();
  }

  // 2. Gritty Cracked & Damp Industrial Concrete Floor (512x512)
  const [floorColCanvas, floorColCtx] = makeCanvas(512, 512);
  const [floorRoughCanvas, floorRoughCtx] = makeCanvas(512, 512);
  const [floorBumpCanvas, floorBumpCtx] = makeCanvas(512, 512);

  floorColCtx.fillStyle = '#141214';
  floorColCtx.fillRect(0, 0, 512, 512);
  floorRoughCtx.fillStyle = '#dadada';
  floorRoughCtx.fillRect(0, 0, 512, 512);
  floorBumpCtx.fillStyle = '#808080';
  floorBumpCtx.fillRect(0, 0, 512, 512);

  // Coarse mineral aggregate & grime speckles
  for (let i = 0; i < 1650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 1 + rand() * 7.5;
    const bright = rand() > 0.48;
    floorColCtx.fillStyle = bright ? 'rgba(38,34,36,0.24)' : 'rgba(5,4,5,0.38)';
    floorColCtx.fillRect(x, y, r, r);

    floorBumpCtx.fillStyle = bright ? 'rgba(172,172,172,0.28)' : 'rgba(72,72,72,0.34)';
    floorBumpCtx.fillRect(x, y, r, r);

    floorRoughCtx.fillStyle = bright ? 'rgba(242,242,242,0.24)' : 'rgba(135,135,135,0.24)';
    floorRoughCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }

  // Damp glossy oil/water blotches on concrete (low roughness patches catch red/amber lights realistically!)
  for (let p = 0; p < 12; p++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 24 + rand() * 54;
    const colGrad = floorColCtx.createRadialGradient(px, py, 4, px, py, pr);
    colGrad.addColorStop(0, 'rgba(6, 5, 7, 0.55)');
    colGrad.addColorStop(1, 'rgba(6, 5, 7, 0)');
    floorColCtx.fillStyle = colGrad;
    floorColCtx.beginPath();
    floorColCtx.arc(px, py, pr, 0, Math.PI * 2);
    floorColCtx.fill();

    const roughGrad = floorRoughCtx.createRadialGradient(px, py, 2, px, py, pr * 0.85);
    roughGrad.addColorStop(0, 'rgba(42, 42, 42, 0.78)');
    roughGrad.addColorStop(1, 'rgba(218, 218, 218, 0)');
    floorRoughCtx.fillStyle = roughGrad;
    floorRoughCtx.beginPath();
    floorRoughCtx.arc(px, py, pr * 0.85, 0, Math.PI * 2);
    floorRoughCtx.fill();
  }

  // Concrete slab expansion joints + hairline stress cracks
  floorColCtx.strokeStyle = 'rgba(3, 2, 2, 0.82)';
  floorColCtx.lineWidth = 2.5;
  floorBumpCtx.strokeStyle = 'rgba(24, 24, 24, 0.9)';
  floorBumpCtx.lineWidth = 2.5;
  for (let g = 0; g < 512; g += 128) {
    floorColCtx.beginPath();
    floorColCtx.moveTo(g, 0);
    floorColCtx.lineTo(g, 512);
    floorColCtx.moveTo(0, g);
    floorColCtx.lineTo(512, g);
    floorColCtx.stroke();

    floorBumpCtx.beginPath();
    floorBumpCtx.moveTo(g, 0);
    floorBumpCtx.lineTo(g, 512);
    floorBumpCtx.moveTo(0, g);
    floorBumpCtx.lineTo(512, g);
    floorBumpCtx.stroke();
  }

  for (let c = 0; c < 14; c++) {
    let cx = rand() * 512;
    let cy = rand() * 512;
    floorColCtx.strokeStyle = 'rgba(4, 3, 4, 0.72)';
    floorColCtx.lineWidth = 1.2;
    floorBumpCtx.strokeStyle = 'rgba(22, 22, 22, 0.85)';
    floorBumpCtx.lineWidth = 1.5;
    floorColCtx.beginPath();
    floorBumpCtx.beginPath();
    floorColCtx.moveTo(cx, cy);
    floorBumpCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 6; seg++) {
      cx += (rand() - 0.5) * 44;
      cy += (rand() - 0.5) * 44;
      floorColCtx.lineTo(cx, cy);
      floorBumpCtx.lineTo(cx, cy);
    }
    floorColCtx.stroke();
    floorBumpCtx.stroke();
  }

  // 3. Water-Stained Poured Concrete Warehouse Walls (512x512)
  const [wallColCanvas, wallColCtx] = makeCanvas(512, 512);
  const [wallRoughCanvas, wallRoughCtx] = makeCanvas(512, 512);
  const [wallHeightCanvas, wallHeightCtx] = makeCanvas(512, 512);

  wallColCtx.fillStyle = '#201f23';
  wallColCtx.fillRect(0, 0, 512, 512);
  wallRoughCtx.fillStyle = '#e4e4e4';
  wallRoughCtx.fillRect(0, 0, 512, 512);
  wallHeightCtx.fillStyle = '#808080';
  wallHeightCtx.fillRect(0, 0, 512, 512);

  // Horizontal poured concrete formwork board lines & tie-rod dimples
  for (let y = 0; y < 512; y += 64) {
    const tone = 28 + Math.floor((rand() - 0.5) * 8);
    wallColCtx.fillStyle = `rgb(${tone}, ${tone - 1}, ${tone + 2})`;
    wallColCtx.fillRect(0, y, 512, 64);
    wallColCtx.fillStyle = 'rgba(8, 8, 10, 0.65)';
    wallColCtx.fillRect(0, y, 512, 2);
    wallHeightCtx.fillStyle = 'rgb(42, 42, 42)';
    wallHeightCtx.fillRect(0, y, 512, 3);

    // Tie-rod bolt holes
    for (let tx = 64; tx < 512; tx += 128) {
      wallColCtx.fillStyle = 'rgba(7, 7, 9, 0.85)';
      wallColCtx.beginPath();
      wallColCtx.arc(tx, y + 32, 4.5, 0, Math.PI * 2);
      wallColCtx.fill();
      wallHeightCtx.fillStyle = 'rgb(20, 20, 20)';
      wallHeightCtx.beginPath();
      wallHeightCtx.arc(tx, y + 32, 5, 0, Math.PI * 2);
      wallHeightCtx.fill();
    }
  }

  // Gritty concrete pitting & mottled damp plaster
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const sz = 1 + rand() * 6;
    const light = rand() > 0.52;
    wallColCtx.fillStyle = light ? 'rgba(54,52,58,0.18)' : 'rgba(9,8,10,0.28)';
    wallColCtx.fillRect(x, y, sz, sz);
    wallHeightCtx.fillStyle = light ? 'rgba(165,165,165,0.25)' : 'rgba(78,78,78,0.32)';
    wallHeightCtx.fillRect(x, y, sz, sz);
  }

  // Vertical damp water/rust leak streaks running down from the top
  for (let st = 0; st < 26; st++) {
    const sx = rand() * 512;
    const len = 90 + rand() * 320;
    const w = 3 + rand() * 11;
    const grad = wallColCtx.createLinearGradient(sx, 0, sx, len);
    grad.addColorStop(0, st % 3 === 0 ? 'rgba(42, 24, 16, 0.45)' : 'rgba(7, 7, 9, 0.52)');
    grad.addColorStop(1, 'rgba(7, 7, 9, 0)');
    wallColCtx.fillStyle = grad;
    wallColCtx.fillRect(sx, 0, w, len);

    const rGrad = wallRoughCtx.createLinearGradient(sx, 0, sx, len);
    rGrad.addColorStop(0, 'rgba(90, 90, 90, 0.55)');
    rGrad.addColorStop(1, 'rgba(225, 225, 225, 0)');
    wallRoughCtx.fillStyle = rGrad;
    wallRoughCtx.fillRect(sx, 0, w, len);
  }

  // 4. Soot-Stained Gritty Warehouse Brick (512x512)
  const [brickColCanvas, brickColCtx] = makeCanvas(512, 512);
  const [brickRoughCanvas, brickRoughCtx] = makeCanvas(512, 512);
  const [brickHeightCanvas, brickHeightCtx] = makeCanvas(512, 512);

  // Recessed dark mortar base
  brickColCtx.fillStyle = '#121012';
  brickColCtx.fillRect(0, 0, 512, 512);
  brickRoughCtx.fillStyle = '#f0f0f0';
  brickRoughCtx.fillRect(0, 0, 512, 512);
  brickHeightCtx.fillStyle = '#282828';
  brickHeightCtx.fillRect(0, 0, 512, 512);

  const brickRows = 16;
  const brickCols = 8;
  const bH = 512 / brickRows;
  const bW = 512 / brickCols;
  for (let r = 0; r < brickRows; r++) {
    const offset = (r % 2) * (bW * 0.5);
    for (let c = -1; c <= brickCols; c++) {
      const x = c * bW + offset;
      const y = r * bH;
      const v = rand();
      const red = Math.floor(38 + v * 22);
      const grn = Math.floor(24 + v * 12);
      const blu = Math.floor(24 + v * 12);
      brickColCtx.fillStyle = `rgb(${red}, ${grn}, ${blu})`;
      brickColCtx.fillRect(x + 2, y + 2, bW - 4, bH - 4);

      const hv = Math.floor(150 + v * 58);
      brickHeightCtx.fillStyle = `rgb(${hv}, ${hv}, ${hv})`;
      brickHeightCtx.fillRect(x + 2.5, y + 2.5, bW - 5, bH - 5);

      const rv = Math.floor(175 + rand() * 55);
      brickRoughCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      brickRoughCtx.fillRect(x + 2, y + 2, bW - 4, bH - 4);
    }
  }
  // Grime & soot noise across brick face
  for (let i = 0; i < 1100; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 1 + rand() * 5;
    brickColCtx.fillStyle = rand() > 0.45 ? 'rgba(6,5,6,0.34)' : 'rgba(72,48,42,0.16)';
    brickColCtx.fillRect(x, y, s, s);
    brickHeightCtx.fillStyle = rand() > 0.5 ? 'rgba(220,220,220,0.18)' : 'rgba(60,60,60,0.24)';
    brickHeightCtx.fillRect(x, y, s, s);
  }

  // 5. Wet Rain-Slicked Alley Asphalt (512x512)
  const [asphaltColCanvas, asphaltColCtx] = makeCanvas(512, 512);
  const [asphaltRoughCanvas, asphaltRoughCtx] = makeCanvas(512, 512);
  const [asphaltHeightCanvas, asphaltHeightCtx] = makeCanvas(512, 512);

  asphaltColCtx.fillStyle = '#111216';
  asphaltColCtx.fillRect(0, 0, 512, 512);
  asphaltRoughCtx.fillStyle = '#c8c8c8';
  asphaltRoughCtx.fillRect(0, 0, 512, 512);
  asphaltHeightCtx.fillStyle = '#808080';
  asphaltHeightCtx.fillRect(0, 0, 512, 512);

  // Fine asphalt stone grit
  for (let i = 0; i < 3600; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const sz = 1 + rand() * 2.4;
    const light = rand() > 0.55;
    asphaltColCtx.fillStyle = light ? 'rgba(46,48,56,0.35)' : 'rgba(4,4,6,0.45)';
    asphaltColCtx.fillRect(x, y, sz, sz);
    asphaltHeightCtx.fillStyle = light ? 'rgba(185,185,185,0.35)' : 'rgba(62,62,62,0.4)';
    asphaltHeightCtx.fillRect(x, y, sz, sz);
  }

  // Glossy dark rainwater puddles (very low roughness = crisp streetlight & headlight specular reflections!)
  for (let p = 0; p < 10; p++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const rx = 38 + rand() * 82;
    const ry = 22 + rand() * 55;
    asphaltColCtx.save();
    asphaltColCtx.translate(px, py);
    asphaltColCtx.scale(1, ry / rx);
    const cg = asphaltColCtx.createRadialGradient(0, 0, 6, 0, 0, rx);
    cg.addColorStop(0, 'rgba(3, 4, 7, 0.72)');
    cg.addColorStop(1, 'rgba(3, 4, 7, 0)');
    asphaltColCtx.fillStyle = cg;
    asphaltColCtx.beginPath();
    asphaltColCtx.arc(0, 0, rx, 0, Math.PI * 2);
    asphaltColCtx.fill();
    asphaltColCtx.restore();

    asphaltRoughCtx.save();
    asphaltRoughCtx.translate(px, py);
    asphaltRoughCtx.scale(1, ry / rx);
    const rg = asphaltRoughCtx.createRadialGradient(0, 0, 4, 0, 0, rx * 0.9);
    rg.addColorStop(0, 'rgba(18, 18, 18, 0.92)');
    rg.addColorStop(0.65, 'rgba(42, 42, 42, 0.65)');
    rg.addColorStop(1, 'rgba(200, 200, 200, 0)');
    asphaltRoughCtx.fillStyle = rg;
    asphaltRoughCtx.beginPath();
    asphaltRoughCtx.arc(0, 0, rx * 0.9, 0, Math.PI * 2);
    asphaltRoughCtx.fill();
    asphaltRoughCtx.restore();

    // Flatten height inside puddles so puddle surface reads mirror-smooth
    asphaltHeightCtx.save();
    asphaltHeightCtx.translate(px, py);
    asphaltHeightCtx.scale(1, ry / rx);
    const hg = asphaltHeightCtx.createRadialGradient(0, 0, 4, 0, 0, rx * 0.82);
    hg.addColorStop(0, 'rgba(128, 128, 128, 0.9)');
    hg.addColorStop(1, 'rgba(128, 128, 128, 0)');
    asphaltHeightCtx.fillStyle = hg;
    asphaltHeightCtx.beginPath();
    asphaltHeightCtx.arc(0, 0, rx * 0.82, 0, Math.PI * 2);
    asphaltHeightCtx.fill();
    asphaltHeightCtx.restore();
  }

  // 6. Brushed Gunmetal & Micro-Patina (256x256)
  const [gunBumpCanvas, gunBumpCtx] = makeCanvas(256, 256);
  const [gunRoughCanvas, gunRoughCtx] = makeCanvas(256, 256);
  gunBumpCtx.fillStyle = '#808080';
  gunBumpCtx.fillRect(0, 0, 256, 256);
  gunRoughCtx.fillStyle = '#6c6c6c';
  gunRoughCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i++) {
    const y = rand() * 256;
    const len = 30 + rand() * 226;
    const x = rand() * 256;
    const v = 95 + Math.floor(rand() * 68);
    gunBumpCtx.strokeStyle = `rgba(${v},${v},${v},0.42)`;
    gunBumpCtx.lineWidth = 1;
    gunBumpCtx.beginPath();
    gunBumpCtx.moveTo(x, y);
    gunBumpCtx.lineTo(x + len, y);
    gunBumpCtx.stroke();

    const rv = 70 + Math.floor(rand() * 95);
    gunRoughCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.35)`;
    gunRoughCtx.beginPath();
    gunRoughCtx.moveTo(x, y);
    gunRoughCtx.lineTo(x + len, y);
    gunRoughCtx.stroke();
  }

  for (let i = 0; i < 140; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const sz = 1 + rand() * 2.5;
    gunBumpCtx.fillStyle = 'rgba(42,42,42,0.42)';
    gunBumpCtx.fillRect(x, y, sz, sz);
  }

  // 7. Carved Walnut Grip / Stock Texture (256x256)
  const [woodColCanvas, woodColCtx] = makeCanvas(256, 256);
  const [woodBumpCanvas, woodBumpCtx] = makeCanvas(256, 256);
  woodColCtx.fillStyle = '#3b1b10';
  woodColCtx.fillRect(0, 0, 256, 256);
  woodBumpCtx.fillStyle = '#808080';
  woodBumpCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 110; i++) {
    const x = rand() * 256;
    woodColCtx.strokeStyle = rand() > 0.4 ? 'rgba(18,7,3,0.36)' : 'rgba(92,48,28,0.28)';
    woodColCtx.lineWidth = 1 + rand() * 2;
    woodColCtx.beginPath();
    woodColCtx.moveTo(x, 0);
    woodColCtx.bezierCurveTo(x + (rand() - 0.5) * 16, 85, x + (rand() - 0.5) * 16, 170, x, 256);
    woodColCtx.stroke();

    woodBumpCtx.strokeStyle = 'rgba(85,85,85,0.45)';
    woodBumpCtx.lineWidth = 1.2;
    woodBumpCtx.beginPath();
    woodBumpCtx.moveTo(x, 0);
    woodBumpCtx.lineTo(x, 256);
    woodBumpCtx.stroke();
  }

  // 8. Coarse Dark Cloak / Leather Grain Weave (256x256)
  const [cloakBumpCanvas, cloakBumpCtx] = makeCanvas(256, 256);
  cloakBumpCtx.fillStyle = '#7c7c7c';
  cloakBumpCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    cloakBumpCtx.fillStyle = y % 8 === 0 ? 'rgba(172,172,172,0.28)' : 'rgba(62,62,62,0.28)';
    cloakBumpCtx.fillRect(0, y, 256, 2);
  }
  for (let x = 0; x < 256; x += 4) {
    cloakBumpCtx.fillStyle = x % 8 === 0 ? 'rgba(162,162,162,0.24)' : 'rgba(58,58,58,0.24)';
    cloakBumpCtx.fillRect(x, 0, 2, 256);
  }

  // 9. Soft Radial Smoke / Dust Mote Sprite (128x128)
  const [smokeCanvas, smokeCtx] = makeCanvas(128, 128);
  const grad = smokeCtx.createRadialGradient(64, 64, 2, 64, 64, 54);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.68)');
  grad.addColorStop(0.5, 'rgba(245, 248, 250, 0.32)');
  grad.addColorStop(0.75, 'rgba(235, 240, 245, 0.09)');
  grad.addColorStop(0.92, 'rgba(225, 230, 236, 0.015)');
  grad.addColorStop(1, 'rgba(220, 225, 232, 0.0)');
  smokeCtx.fillStyle = grad;
  smokeCtx.fillRect(0, 0, 128, 128);

  // 10. Organic High-Velocity Arterial Blood Spatter Decal (256x256, non-repeating)
  const [splatColCanvas, splatColCtx] = makeCanvas(256, 256);
  const [splatHeightCanvas, splatHeightCtx] = makeCanvas(256, 256);
  const [splatRoughCanvas, splatRoughCtx] = makeCanvas(256, 256);
  splatColCtx.clearRect(0, 0, 256, 256);
  splatHeightCtx.fillStyle = '#000000';
  splatHeightCtx.fillRect(0, 0, 256, 256);
  splatRoughCtx.fillStyle = '#383838';
  splatRoughCtx.fillRect(0, 0, 256, 256);

  // Irregular multi-lobe coagulated core (no round circle!)
  for (let l = 0; l < 11; l++) {
    const ang = (l / 11) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const dist = 6 + rand() * 24;
    const lx = 128 + Math.cos(ang) * dist;
    const ly = 128 + Math.sin(ang) * dist;
    const rx = 20 + rand() * 24;
    const ry = 14 + rand() * 22;

    splatColCtx.save();
    splatColCtx.translate(lx, ly);
    splatColCtx.rotate(ang);
    splatColCtx.scale(1, ry / rx);
    const cg = splatColCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
    cg.addColorStop(0, 'rgba(255, 255, 255, 0.99)');
    cg.addColorStop(0.62, 'rgba(232, 212, 212, 0.96)');
    cg.addColorStop(0.88, 'rgba(175, 130, 130, 0.88)');
    cg.addColorStop(1, 'rgba(140, 90, 90, 0.0)');
    splatColCtx.fillStyle = cg;
    splatColCtx.beginPath();
    splatColCtx.arc(0, 0, rx, 0, Math.PI * 2);
    splatColCtx.fill();
    splatColCtx.restore();

    splatHeightCtx.save();
    splatHeightCtx.translate(lx, ly);
    splatHeightCtx.rotate(ang);
    splatHeightCtx.scale(1, ry / rx);
    const hg = splatHeightCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
    hg.addColorStop(0, 'rgba(225, 225, 225, 0.95)');
    hg.addColorStop(0.75, 'rgba(165, 165, 165, 0.78)');
    hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    splatHeightCtx.fillStyle = hg;
    splatHeightCtx.beginPath();
    splatHeightCtx.arc(0, 0, rx, 0, Math.PI * 2);
    splatHeightCtx.fill();
    splatHeightCtx.restore();
  }

  // 34 high-velocity radial arterial spines & teardrop tails breaking silhouette organically
  for (let sp = 0; sp < 34; sp++) {
    const a = rand() * Math.PI * 2;
    const len = 36 + rand() * 76;
    const startR = 14 + rand() * 14;
    const baseW = 2.4 + rand() * 7.5;
    const tipX = 128 + Math.cos(a) * (startR + len);
    const tipY = 128 + Math.sin(a) * (startR + len);
    const perpX = -Math.sin(a);
    const perpY = Math.cos(a);

    splatColCtx.fillStyle = sp % 3 === 0 ? 'rgba(235, 220, 220, 0.92)' : 'rgba(250, 240, 240, 0.96)';
    splatColCtx.beginPath();
    splatColCtx.moveTo(128 + Math.cos(a) * startR + perpX * baseW, 128 + Math.sin(a) * startR + perpY * baseW);
    splatColCtx.lineTo(tipX, tipY);
    splatColCtx.lineTo(128 + Math.cos(a) * startR - perpX * baseW, 128 + Math.sin(a) * startR - perpY * baseW);
    splatColCtx.closePath();
    splatColCtx.fill();

    // Terminal teardrop bead at spine end
    const beadR = 1.6 + rand() * 4.2;
    splatColCtx.beginPath();
    splatColCtx.arc(tipX, tipY, beadR, 0, Math.PI * 2);
    splatColCtx.fill();

    splatHeightCtx.fillStyle = 'rgba(175, 175, 175, 0.85)';
    splatHeightCtx.beginPath();
    splatHeightCtx.moveTo(128 + Math.cos(a) * startR + perpX * baseW * 0.8, 128 + Math.sin(a) * startR + perpY * baseW * 0.8);
    splatHeightCtx.lineTo(tipX, tipY);
    splatHeightCtx.lineTo(128 + Math.cos(a) * startR - perpX * baseW * 0.8, 128 + Math.sin(a) * startR - perpY * baseW * 0.8);
    splatHeightCtx.closePath();
    splatHeightCtx.fill();
  }

  // Fine detached satellite arterial aerosol droplets
  for (let d = 0; d < 64; d++) {
    const a = rand() * Math.PI * 2;
    const r = 42 + rand() * 76;
    const dx = 128 + Math.cos(a) * r;
    const dy = 128 + Math.sin(a) * r;
    const dr = 1.0 + rand() * 3.8;
    splatColCtx.save();
    splatColCtx.translate(dx, dy);
    splatColCtx.rotate(a);
    splatColCtx.scale(1.6, 0.78);
    splatColCtx.fillStyle = 'rgba(240, 225, 225, 0.90)';
    splatColCtx.beginPath();
    splatColCtx.arc(0, 0, dr, 0, Math.PI * 2);
    splatColCtx.fill();
    splatColCtx.restore();

    splatHeightCtx.fillStyle = 'rgba(160, 160, 160, 0.8)';
    splatHeightCtx.beginPath();
    splatHeightCtx.arc(dx, dy, dr, 0, Math.PI * 2);
    splatHeightCtx.fill();
  }
  // Glossy wet dome center vs slightly tackier dried outer rim
  const wetCoreGrad = splatRoughCtx.createRadialGradient(128, 128, 10, 128, 128, 110);
  wetCoreGrad.addColorStop(0, 'rgb(12, 12, 12)');
  wetCoreGrad.addColorStop(0.55, 'rgb(28, 28, 28)');
  wetCoreGrad.addColorStop(1, 'rgb(96, 96, 96)');
  splatRoughCtx.fillStyle = wetCoreGrad;
  splatRoughCtx.fillRect(0, 0, 256, 256);

  // 11. Directional Blood Castoff / Wall-Drip Streak Map (256x256, elongated along Y / V axis)
  const [streakColCanvas, streakColCtx] = makeCanvas(256, 256);
  const [streakHeightCanvas, streakHeightCtx] = makeCanvas(256, 256);
  streakColCtx.clearRect(0, 0, 256, 256);
  streakHeightCtx.fillStyle = '#000000';
  streakHeightCtx.fillRect(0, 0, 256, 256);

  // Main angled impact head + heavy tapering streak tails
  for (let s = 0; s < 14; s++) {
    const sx = 128 + (rand() - 0.5) * 72;
    const sy = 36 + rand() * 38;
    const tailLen = 95 + rand() * 115;
    const headW = 6 + rand() * 14;
    const drift = (rand() - 0.5) * 28;
    const gradS = streakColCtx.createLinearGradient(sx, sy, sx + drift, sy + tailLen);
    gradS.addColorStop(0, 'rgba(255, 250, 250, 0.98)');
    gradS.addColorStop(0.55, 'rgba(230, 200, 200, 0.90)');
    gradS.addColorStop(1, 'rgba(180, 130, 130, 0.0)');
    streakColCtx.fillStyle = gradS;
    streakColCtx.beginPath();
    streakColCtx.moveTo(sx - headW, sy);
    streakColCtx.quadraticCurveTo(sx + drift * 0.5 - headW * 0.35, sy + tailLen * 0.5, sx + drift, sy + tailLen);
    streakColCtx.quadraticCurveTo(sx + drift * 0.5 + headW * 0.35, sy + tailLen * 0.5, sx + headW, sy);
    streakColCtx.closePath();
    streakColCtx.fill();

    // Rounded impact origin head
    streakColCtx.fillStyle = 'rgba(255, 250, 250, 0.98)';
    streakColCtx.beginPath();
    streakColCtx.arc(sx, sy, headW * 0.95, 0, Math.PI * 2);
    streakColCtx.fill();

    streakHeightCtx.fillStyle = 'rgba(200, 200, 200, 0.9)';
    streakHeightCtx.beginPath();
    streakHeightCtx.arc(sx, sy, headW * 0.9, 0, Math.PI * 2);
    streakHeightCtx.fill();
  }
  for (let d = 0; d < 40; d++) {
    const dx = 36 + rand() * 184;
    const dy = 20 + rand() * 216;
    const dr = 1.2 + rand() * 3.8;
    streakColCtx.save();
    streakColCtx.translate(dx, dy);
    streakColCtx.scale(0.65, 2.1);
    streakColCtx.fillStyle = 'rgba(240, 225, 225, 0.88)';
    streakColCtx.beginPath();
    streakColCtx.arc(0, 0, dr, 0, Math.PI * 2);
    streakColCtx.fill();
    streakColCtx.restore();
  }

  // 12. Sticky Scuffed Underground Club Concrete Floor (512x512)
  const [clubFlCanvas, clubFlCtx] = makeCanvas(512, 512);
  const [clubFlRoughCanvas, clubFlRoughCtx] = makeCanvas(512, 512);
  const [clubFlBumpCanvas, clubFlBumpCtx] = makeCanvas(512, 512);
  clubFlCtx.fillStyle = '#121116';
  clubFlCtx.fillRect(0, 0, 512, 512);
  clubFlRoughCtx.fillStyle = '#c4c4c4';
  clubFlRoughCtx.fillRect(0, 0, 512, 512);
  clubFlBumpCtx.fillStyle = '#808080';
  clubFlBumpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1800; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 1 + rand() * 5;
    clubFlCtx.fillStyle = rand() > 0.5 ? 'rgba(38, 32, 42, 0.25)' : 'rgba(6, 5, 8, 0.36)';
    clubFlCtx.fillRect(x, y, s, s);
    clubFlBumpCtx.fillStyle = rand() > 0.5 ? 'rgba(155, 155, 155, 0.28)' : 'rgba(68, 68, 68, 0.32)';
    clubFlBumpCtx.fillRect(x, y, s, s);
  }
  // Scuff boot marks & sticky spilled liquor/club glaze catching neon lights
  for (let p = 0; p < 18; p++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 18 + rand() * 48;
    const cg = clubFlCtx.createRadialGradient(px, py, 2, px, py, pr);
    cg.addColorStop(0, p % 3 === 0 ? 'rgba(14, 10, 18, 0.6)' : 'rgba(5, 5, 8, 0.55)');
    cg.addColorStop(1, 'rgba(5, 5, 8, 0)');
    clubFlCtx.fillStyle = cg;
    clubFlCtx.beginPath();
    clubFlCtx.arc(px, py, pr, 0, Math.PI * 2);
    clubFlCtx.fill();

    const rg = clubFlRoughCtx.createRadialGradient(px, py, 2, px, py, pr);
    rg.addColorStop(0, 'rgba(26, 26, 26, 0.88)');
    rg.addColorStop(1, 'rgba(196, 196, 196, 0)');
    clubFlRoughCtx.fillStyle = rg;
    clubFlRoughCtx.beginPath();
    clubFlRoughCtx.arc(px, py, pr, 0, Math.PI * 2);
    clubFlRoughCtx.fill();
  }
  // Gaffer tape X / hazard strips & concrete expansion lines
  clubFlCtx.strokeStyle = 'rgba(4, 3, 5, 0.85)';
  clubFlCtx.lineWidth = 2.5;
  for (let g = 0; g < 512; g += 128) {
    clubFlCtx.beginPath();
    clubFlCtx.moveTo(g, 0);
    clubFlCtx.lineTo(g, 512);
    clubFlCtx.moveTo(0, g);
    clubFlCtx.lineTo(512, g);
    clubFlCtx.stroke();
  }
  for (let sc = 0; sc < 24; sc++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const ang = rand() * Math.PI * 2;
    clubFlCtx.strokeStyle = 'rgba(28, 26, 30, 0.45)';
    clubFlCtx.lineWidth = 3 + rand() * 4;
    clubFlCtx.beginPath();
    clubFlCtx.moveTo(sx, sy);
    clubFlCtx.lineTo(sx + Math.cos(ang) * (12 + rand() * 26), sy + Math.sin(ang) * (12 + rand() * 26));
    clubFlCtx.stroke();
  }

  // 13. Multi-Story Night Urban Tenement / Warehouse Window Facade + Emissive Windows (512x512)
  const [facCanvas, facCtx] = makeCanvas(512, 512);
  const [facEmisCanvas, facEmisCtx] = makeCanvas(512, 512);
  facCtx.fillStyle = '#181418';
  facCtx.fillRect(0, 0, 512, 512);
  facEmisCtx.fillStyle = '#000000';
  facEmisCtx.fillRect(0, 0, 512, 512);

  // Subtle weathered brick courses & concrete cornice bands
  for (let y = 0; y < 512; y += 16) {
    facCtx.fillStyle = y % 128 < 12 ? '#232229' : (y % 32 === 0 ? 'rgba(10, 9, 12, 0.4)' : 'rgba(34, 24, 24, 0.35)');
    facCtx.fillRect(0, y, 512, y % 128 < 12 ? 12 : 2);
  }
  // 4 stories x 4 window bays
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 26 + col * 124;
      const wy = 24 + row * 124;
      const ww = 68;
      const wh = 82;
      // Concrete lintel & sill
      facCtx.fillStyle = '#2a2830';
      facCtx.fillRect(wx - 5, wy - 7, ww + 10, 8);
      facCtx.fillRect(wx - 6, wy + wh, ww + 12, 7);
      // Recessed frame
      facCtx.fillStyle = '#09090c';
      facCtx.fillRect(wx, wy, ww, wh);

      const litRoll = rand();
      if (litRoll < 0.28) {
        // Warm sodium apartment glow or cool flickering TV room
        const isWarm = rand() < 0.68;
        const winCol = isWarm ? '#d98a3c' : '#4a7ea8';
        const winDark = isWarm ? '#5c3312' : '#1b3045';
        const wg = facCtx.createLinearGradient(wx, wy, wx, wy + wh);
        wg.addColorStop(0, winDark);
        wg.addColorStop(0.55, winCol);
        wg.addColorStop(1, winDark);
        facCtx.fillStyle = wg;
        facCtx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);

        facEmisCtx.fillStyle = isWarm ? 'rgba(215, 132, 52, 0.72)' : 'rgba(72, 122, 170, 0.58)';
        facEmisCtx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
        // Blind / curtain silhouette across upper third
        if (rand() < 0.6) {
          facEmisCtx.fillStyle = '#000000';
          facEmisCtx.fillRect(wx + 4, wy + 4, ww - 8, 22 + rand() * 20);
        }
      } else {
        // Dark reflective night glass
        facCtx.fillStyle = '#0f131b';
        facCtx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
      }
      // Window muntin crossbars
      facCtx.fillStyle = '#121216';
      facCtx.fillRect(wx + ww * 0.5 - 2, wy + 4, 4, wh - 8);
      facCtx.fillRect(wx + 4, wy + wh * 0.48 - 2, ww - 8, 4);
      facEmisCtx.fillStyle = '#000000';
      facEmisCtx.fillRect(wx + ww * 0.5 - 2, wy + 4, 4, wh - 8);
      facEmisCtx.fillRect(wx + 4, wy + wh * 0.48 - 2, ww - 8, 4);
    }
  }

  // 14. Rusted Corrugated Industrial Shutter / Roll-Up Door (256x256)
  const [corrCanvas, corrCtx] = makeCanvas(256, 256);
  const [corrHeightCanvas, corrHeightCtx] = makeCanvas(256, 256);
  corrCtx.fillStyle = '#23262d';
  corrCtx.fillRect(0, 0, 256, 256);
  corrHeightCtx.fillStyle = '#808080';
  corrHeightCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    const gCol = corrCtx.createLinearGradient(0, y, 0, y + 16);
    gCol.addColorStop(0, '#16181e');
    gCol.addColorStop(0.5, '#343942');
    gCol.addColorStop(1, '#14161b');
    corrCtx.fillStyle = gCol;
    corrCtx.fillRect(0, y, 256, 16);

    const gH = corrHeightCtx.createLinearGradient(0, y, 0, y + 16);
    gH.addColorStop(0, '#2a2a2a');
    gH.addColorStop(0.5, '#e8e8e8');
    gH.addColorStop(1, '#222222');
    corrHeightCtx.fillStyle = gH;
    corrHeightCtx.fillRect(0, y, 256, 16);
  }
  for (let r = 0; r < 140; r++) {
    const rx = rand() * 256;
    const ry = rand() * 256;
    corrCtx.fillStyle = rand() > 0.5 ? 'rgba(68, 34, 16, 0.28)' : 'rgba(10, 10, 12, 0.35)';
    corrCtx.fillRect(rx, ry, 4 + rand() * 14, 2 + rand() * 6);
  }

  // 15. Underground Wheatpaste Flyers / Stencils / Graffiti Wall Collage (512x256)
  const [flyerCanvas, flyerCtx] = makeCanvas(512, 256);
  flyerCtx.fillStyle = '#181519';
  flyerCtx.fillRect(0, 0, 512, 256);
  // Dark spray paint tag drips
  flyerCtx.strokeStyle = 'rgba(185, 28, 28, 0.55)';
  flyerCtx.lineWidth = 6;
  flyerCtx.beginPath();
  flyerCtx.moveTo(28, 195);
  flyerCtx.bezierCurveTo(110, 85, 190, 210, 290, 110);
  flyerCtx.stroke();
  flyerCtx.strokeStyle = 'rgba(34, 211, 238, 0.38)';
  flyerCtx.lineWidth = 4;
  flyerCtx.beginPath();
  flyerCtx.moveTo(310, 215);
  flyerCtx.lineTo(478, 160);
  flyerCtx.stroke();
  const posterColors = ['#a89f8d', '#991b1b', '#ca8a04', '#334155', '#b8b0a0'];
  for (let f = 0; f < 14; f++) {
    const px = 22 + rand() * 410;
    const py = 18 + rand() * 165;
    const pw = 42 + rand() * 54;
    const ph = 54 + rand() * 66;
    flyerCtx.save();
    flyerCtx.translate(px + pw * 0.5, py + ph * 0.5);
    flyerCtx.rotate((rand() - 0.5) * 0.28);
    flyerCtx.fillStyle = posterColors[f % posterColors.length];
    flyerCtx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
    // Bold stencil bars / torn edges
    flyerCtx.fillStyle = '#111114';
    flyerCtx.fillRect(-pw * 0.38, -ph * 0.32, pw * 0.76, ph * 0.16);
    flyerCtx.fillRect(-pw * 0.34, -ph * 0.05, pw * 0.58, ph * 0.08);
    flyerCtx.fillRect(-pw * 0.36, ph * 0.14, pw * 0.68, ph * 0.12);
    flyerCtx.restore();
  }

  const tableMap = finalizeTexture(tableColCanvas, true, 1.5, 1);
  const tableRoughnessMap = finalizeTexture(tableRoughCanvas, false, 1.5, 1);
  const tableBumpMap = finalizeTexture(tableBumpCanvas, false, 1.5, 1);
  const tableNormalMap = generateNormalMapFromHeight(tableBumpCanvas, 2.2, 1.5, 1);

  const floorMap = finalizeTexture(floorColCanvas, true, 6, 6);
  const floorRoughnessMap = finalizeTexture(floorRoughCanvas, false, 6, 6);
  const floorBumpMap = finalizeTexture(floorBumpCanvas, false, 6, 6);
  const floorNormalMap = generateNormalMapFromHeight(floorBumpCanvas, 2.4, 6, 6);

  const wallMap = finalizeTexture(wallColCanvas, true, 3, 1.6);
  const wallRoughnessMap = finalizeTexture(wallRoughCanvas, false, 3, 1.6);
  const wallNormalMap = generateNormalMapFromHeight(wallHeightCanvas, 2.5, 3, 1.6);

  const brickMap = finalizeTexture(brickColCanvas, true, 3.5, 1.8);
  const brickRoughnessMap = finalizeTexture(brickRoughCanvas, false, 3.5, 1.8);
  const brickNormalMap = generateNormalMapFromHeight(brickHeightCanvas, 2.8, 3.5, 1.8);

  const asphaltMap = finalizeTexture(asphaltColCanvas, true, 14, 6);
  const asphaltRoughnessMap = finalizeTexture(asphaltRoughCanvas, false, 14, 6);
  const asphaltNormalMap = generateNormalMapFromHeight(asphaltHeightCanvas, 2.2, 14, 6);

  const gunMetalBumpMap = finalizeTexture(gunBumpCanvas, false, 2, 2);
  const gunMetalRoughnessMap = finalizeTexture(gunRoughCanvas, false, 2, 2);
  const gunMetalNormalMap = generateNormalMapFromHeight(gunBumpCanvas, 1.8, 2, 2);

  const woodGripMap = finalizeTexture(woodColCanvas, true, 1, 1);
  const woodGripBumpMap = finalizeTexture(woodBumpCanvas, false, 1, 1);
  const woodGripNormalMap = generateNormalMapFromHeight(woodBumpCanvas, 2.0, 1, 1);

  const cloakBumpMap = finalizeTexture(cloakBumpCanvas, false, 4, 4);
  const cloakNormalMap = generateNormalMapFromHeight(cloakBumpCanvas, 2.1, 4, 4);

  const smokeSpriteMap = new THREE.CanvasTexture(smokeCanvas);
  smokeSpriteMap.colorSpace = THREE.SRGBColorSpace;
  smokeSpriteMap.needsUpdate = true;

  const bloodSplatMap = new THREE.CanvasTexture(splatColCanvas);
  bloodSplatMap.colorSpace = THREE.SRGBColorSpace;
  bloodSplatMap.wrapS = THREE.ClampToEdgeWrapping;
  bloodSplatMap.wrapT = THREE.ClampToEdgeWrapping;
  bloodSplatMap.needsUpdate = true;

  const bloodSplatRoughnessMap = new THREE.CanvasTexture(splatRoughCanvas);
  bloodSplatRoughnessMap.colorSpace = THREE.NoColorSpace;
  bloodSplatRoughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  bloodSplatRoughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  bloodSplatRoughnessMap.needsUpdate = true;

  const bloodSplatNormalMap = generateNormalMapFromHeight(splatHeightCanvas, 2.8, 1, 1);
  bloodSplatNormalMap.wrapS = THREE.ClampToEdgeWrapping;
  bloodSplatNormalMap.wrapT = THREE.ClampToEdgeWrapping;

  const bloodStreakMap = new THREE.CanvasTexture(streakColCanvas);
  bloodStreakMap.colorSpace = THREE.SRGBColorSpace;
  bloodStreakMap.wrapS = THREE.ClampToEdgeWrapping;
  bloodStreakMap.wrapT = THREE.ClampToEdgeWrapping;
  bloodStreakMap.needsUpdate = true;

  const bloodStreakNormalMap = generateNormalMapFromHeight(streakHeightCanvas, 2.6, 1, 1);
  bloodStreakNormalMap.wrapS = THREE.ClampToEdgeWrapping;
  bloodStreakNormalMap.wrapT = THREE.ClampToEdgeWrapping;

  const clubFloorMap = finalizeTexture(clubFlCanvas, true, 5, 5);
  const clubFloorRoughnessMap = finalizeTexture(clubFlRoughCanvas, false, 5, 5);
  const clubFloorNormalMap = generateNormalMapFromHeight(clubFlBumpCanvas, 2.4, 5, 5);

  const facadeWindowMap = finalizeTexture(facCanvas, true, 2, 2);
  const facadeWindowEmissiveMap = finalizeTexture(facEmisCanvas, true, 2, 2);

  const corrugatedMap = finalizeTexture(corrCanvas, true, 2, 2);
  const corrugatedNormalMap = generateNormalMapFromHeight(corrHeightCanvas, 2.8, 2, 2);

  const flyerCollageMap = finalizeTexture(flyerCanvas, true, 1, 1);

  const allTextures: THREE.Texture[] = [
    tableMap,
    tableRoughnessMap,
    tableBumpMap,
    tableNormalMap,
    floorMap,
    floorRoughnessMap,
    floorBumpMap,
    floorNormalMap,
    wallMap,
    wallRoughnessMap,
    wallNormalMap,
    brickMap,
    brickRoughnessMap,
    brickNormalMap,
    asphaltMap,
    asphaltRoughnessMap,
    asphaltNormalMap,
    gunMetalBumpMap,
    gunMetalRoughnessMap,
    gunMetalNormalMap,
    woodGripMap,
    woodGripBumpMap,
    woodGripNormalMap,
    cloakBumpMap,
    cloakNormalMap,
    smokeSpriteMap,
    bloodSplatMap,
    bloodSplatRoughnessMap,
    bloodSplatNormalMap,
    bloodStreakMap,
    bloodStreakNormalMap,
    clubFloorMap,
    clubFloorRoughnessMap,
    clubFloorNormalMap,
    facadeWindowMap,
    facadeWindowEmissiveMap,
    corrugatedMap,
    corrugatedNormalMap,
    flyerCollageMap,
  ];

  return {
    tableMap,
    tableRoughnessMap,
    tableBumpMap,
    tableNormalMap,
    floorMap,
    floorRoughnessMap,
    floorBumpMap,
    floorNormalMap,
    wallMap,
    wallRoughnessMap,
    wallNormalMap,
    brickMap,
    brickRoughnessMap,
    brickNormalMap,
    asphaltMap,
    asphaltRoughnessMap,
    asphaltNormalMap,
    gunMetalBumpMap,
    gunMetalRoughnessMap,
    gunMetalNormalMap,
    woodGripMap,
    woodGripBumpMap,
    woodGripNormalMap,
    cloakBumpMap,
    cloakNormalMap,
    smokeSpriteMap,
    bloodSplatMap,
    bloodSplatRoughnessMap,
    bloodSplatNormalMap,
    bloodStreakMap,
    bloodStreakNormalMap,
    clubFloorMap,
    clubFloorRoughnessMap,
    clubFloorNormalMap,
    facadeWindowMap,
    facadeWindowEmissiveMap,
    corrugatedMap,
    corrugatedNormalMap,
    flyerCollageMap,
    dispose: () => {
      allTextures.forEach((t) => {
        try {
          t.dispose();
        } catch (e) {}
      });
    },
  };
}

/**
 * Builds a dark atmospheric interrogation room scene for PMREMGenerator IBL reflections.
 * Gives steel, brass, chrome, wet blood, and glass authentic highlights without washing out the abyss.
 */
export function createArenaEnvironmentScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x040304);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  // Dark room enclosure
  const roomMat = new THREE.MeshStandardMaterial({
    color: 0x090708,
    roughness: 0.92,
    side: THREE.BackSide,
  });
  const room = new THREE.Mesh(boxGeo, roomMat);
  room.scale.set(22, 14, 22);
  room.position.set(0, 3.5, 0);
  envScene.add(room);

  // Warm hanging overhead tungsten bounce panel (primary specular reflection source)
  const warmLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7.5, 6.0, 4.2) });
  const warmLamp = new THREE.Mesh(boxGeo, warmLampMat);
  warmLamp.position.set(0, 7.2, -0.3);
  warmLamp.scale.set(2.8, 0.15, 2.2);
  envScene.add(warmLamp);

  // Cool industrial vent / skylight strip behind dealer (rim specular reflection on gun & blade edges)
  const coolRimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.5, 3.9) });
  const coolRim = new THREE.Mesh(boxGeo, coolRimMat);
  coolRim.position.set(0, 4.5, -9.8);
  coolRim.scale.set(7.5, 1.4, 0.2);
  envScene.add(coolRim);

  // Subtle sodium-amber & cold indigo exterior horizon streaks for wet street puddles & car clearcoat
  const sodiumBounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.45, 0.45) });
  const sodiumBounce = new THREE.Mesh(boxGeo, sodiumBounceMat);
  sodiumBounce.position.set(8.8, 3.6, 4.2);
  sodiumBounce.scale.set(0.25, 1.6, 4.6);
  envScene.add(sodiumBounce);

  const nightZenithMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.38, 0.52, 0.92) });
  const nightZenith = new THREE.Mesh(boxGeo, nightZenithMat);
  nightZenith.position.set(0, 9.8, 2.5);
  nightZenith.scale.set(14.0, 0.2, 8.0);
  envScene.add(nightZenith);

  // Subtle crimson diagnostic TV bounce strip to left-rear
  const crimsonBounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.28, 0.20) });
  const crimsonBounce = new THREE.Mesh(boxGeo, crimsonBounceMat);
  crimsonBounce.position.set(-7.5, 2.2, -4.5);
  crimsonBounce.scale.set(0.25, 2.2, 3.2);
  envScene.add(crimsonBounce);

  // Warm dim shop counter glow to left
  const amberBounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.15, 0.42) });
  const amberBounce = new THREE.Mesh(boxGeo, amberBounceMat);
  amberBounce.position.set(-9.5, 2.4, 1.2);
  amberBounce.scale.set(0.3, 1.8, 2.8);
  envScene.add(amberBounce);

  // Dim concrete floor bounce
  const floorBounceMat = new THREE.MeshStandardMaterial({ color: 0x161211, roughness: 0.9 });
  const floorBounce = new THREE.Mesh(boxGeo, floorBounceMat);
  floorBounce.position.set(0, -3.2, 0);
  floorBounce.scale.set(16, 0.3, 16);
  envScene.add(floorBounce);

  return envScene;
}
