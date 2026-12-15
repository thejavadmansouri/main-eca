import * as THREE from 'three';

const WOOD_PALETTES = {
  oak: {
    base: '#c9a368',
    grain: '#8b622b',
    fine: '#ab8244',
    dark: '#6e4b1a',
  },
  walnut: {
    base: '#583822',
    grain: '#331e11',
    fine: '#452b19',
    dark: '#24140a',
  },
  beech: {
    base: '#dfba90',
    grain: '#b8895b',
    fine: '#cfa276',
    dark: '#9c6f44',
  },
};

const TEXTURE_SIZE = 256;

// کش تک‌نمونه برای Canvas و THREE.CanvasTexture جهت جلوگیری از نشت حافظه GPU/VRAM
const canvasCache = new Map();
const textureCache = new Map();

// مولد شبه‌تصادفی قطعی (Deterministic PRNG) برای رندر یکنواخت و سریع رگه‌های چوب
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createWoodCanvas(type) {
  const key = WOOD_PALETTES[type] ? type : 'oak';
  if (canvasCache.has(key)) return canvasCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  const p = WOOD_PALETTES[key];

  // پس‌زمینه با گرادیان ملایم
  const grad = ctx.createLinearGradient(0, 0, TEXTURE_SIZE, 0);
  grad.addColorStop(0, p.base);
  grad.addColorStop(0.5, p.fine);
  grad.addColorStop(1, p.base);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  // لایه رگه‌های اصلی چوب (مقیاس‌شده برای بافت ۲۵۶×۲۵۶ سبک و شارپ)
  const numRings = 64;
  for (let i = 0; i < numRings; i++) {
    const x = (i / numRings) * TEXTURE_SIZE;
    const isMajor = i % 4 === 0;
    ctx.strokeStyle = isMajor ? p.dark : (i % 2 === 0 ? p.grain : p.fine);
    ctx.globalAlpha = isMajor ? 0.34 : 0.18;
    ctx.lineWidth = isMajor ? 1.4 : 0.8;

    ctx.beginPath();
    ctx.moveTo(x, 0);

    const freq = 0.03 + (i % 7) * 0.006;
    const amp = 1.4 + (i % 5) * 1.1;
    const phase = i * 0.45;

    for (let y = 0; y <= TEXTURE_SIZE; y += 8) {
      const wave =
        Math.sin(y * freq + phase) * amp +
        Math.cos(y * freq * 0.5 + phase) * (amp * 0.5);
      ctx.lineTo(x + wave, y);
    }
    ctx.stroke();
  }

  // دانه‌ها و پوره‌های ریز چوب (Pores)
  const rand = mulberry32(key === 'walnut' ? 2027 : key === 'beech' ? 3037 : 1013);
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = p.dark;
  for (let j = 0; j < 260; j++) {
    const rx = rand() * TEXTURE_SIZE;
    const ry = rand() * TEXTURE_SIZE;
    const rw = 0.8 + rand() * 0.9;
    const rh = 2.5 + rand() * 5.5;
    ctx.fillRect(rx, ry, rw, rh);
  }

  canvasCache.set(key, canvas);
  return canvas;
}

/**
 * بازگرداندن تکسچر مشترک کش‌شده بر اساس نوع چوب و جهت رگه (بدون ساخت/کلون مجدد به ازای هر مش)
 * مصرف کل VRAM برای تمام چوب‌ها و جهات < 2MB خواهد بود.
 */
export function getWoodTextures(materialType, grainDirection = 'vertical') {
  if (!materialType || materialType === 'solid' || typeof document === 'undefined') {
    return { boxMap: null, extrudeMap: null };
  }

  const normalizedType = WOOD_PALETTES[materialType] ? materialType : 'oak';
  const normalizedGrain = grainDirection === 'horizontal' ? 'horizontal' : 'vertical';
  const cacheKey = `${normalizedType}_${normalizedGrain}`;

  if (textureCache.has(cacheKey)) {
    const cached = textureCache.get(cacheKey);
    return { boxMap: cached, extrudeMap: cached };
  }

  const canvas = createWoodCanvas(normalizedType);
  const isHorizontal = normalizedGrain === 'horizontal';

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.center.set(0.5, 0.5);
  texture.rotation = isHorizontal ? Math.PI / 2 : 0;
  texture.repeat.set(1.5, 1.5);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;

  textureCache.set(cacheKey, texture);
  return { boxMap: texture, extrudeMap: texture };
}

/**
 * آزادسازی کامل تکسچرهای چوب از حافظه GPU/VRAM
 */
export function disposeWoodTextures() {
  textureCache.forEach((tex) => {
    try {
      tex?.dispose?.();
    } catch {
      // ignore dispose errors
    }
  });
  textureCache.clear();
  canvasCache.clear();
}
