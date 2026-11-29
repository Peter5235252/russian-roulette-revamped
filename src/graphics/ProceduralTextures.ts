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
  const grad = smokeCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.35, 'rgba(235, 240, 245, 0.55)');
  grad.addColorStop(0.7, 'rgba(200, 205, 212, 0.16)');
  grad.addColorStop(1, 'rgba(180, 185, 192, 0.0)');
  smokeCtx.fillStyle = grad;
  smokeCtx.fillRect(0, 0, 128, 128);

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

  const asphaltMap = finalizeTexture(asphaltColCanvas, true, 12, 5);
  const asphaltRoughnessMap = finalizeTexture(asphaltRoughCanvas, false, 12, 5);
  const asphaltNormalMap = generateNormalMapFromHeight(asphaltHeightCanvas, 2.2, 12, 5);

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
  const coolRimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 2.3, 3.6) });
  const coolRim = new THREE.Mesh(boxGeo, coolRimMat);
  coolRim.position.set(0, 4.5, -9.8);
  coolRim.scale.set(7.5, 1.4, 0.2);
  envScene.add(coolRim);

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
