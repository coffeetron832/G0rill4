// =============================================================================
// GORILLA IMAGE COMPRESSOR · compress-core.js
// Núcleo de compresión: niveles, formatos, nombres de archivo, codificación
// (worker → UPNG → Compressor.js) y sondeo de niveles. No usa textos ni el DOM
// (salvo un canvas temporal); kong-engine.js lo usa como servicio.
// Orden de carga: uhoh-ah-ah.js → compress-core.js → kong-engine.js → trust.js
// Dependencias externas (index.html): compressorjs, pako, UPNG.
// PNG se codifica en image-worker.js (fuera del hilo principal).
// =============================================================================

// =============================================================================
// 1. CONSTANTES Y NIVELES / CONSTANTS & LEVELS
// =============================================================================

const MAX_FILE_SIZE_MB = 100;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_IMAGE_PIXELS = 50000000; // ~50 megapíxeles

const LEVEL_KEYS = ['light', 'balanced', 'strong'];
const DEFAULT_LEVEL = 'balanced';
const LEVEL_STORAGE_KEY = 'gorilla-level';

// Parámetros de cada nivel. Los formatos sin pérdida (PNG) usan cnum para cuantizar.
const LEVEL_PARAMS = {
  light:    { imgQuality: 0.85, imgMaxSide: 2560, cnum: 0 },
  balanced: { imgQuality: 0.7,  imgMaxSide: 1920, cnum: 256 },
  strong:   { imgQuality: 0.5,  imgMaxSide: 1280, cnum: 128 }
};

// Formatos aceptados. Todos se comprimen en su mismo formato.
const FORMAT_TABLE = {
  jpg:  { mime: 'image/jpeg', out: 'image/jpeg', lossless: false },
  jpeg: { mime: 'image/jpeg', out: 'image/jpeg', lossless: false },
  png:  { mime: 'image/png',  out: 'image/png',  lossless: true },
  webp: { mime: 'image/webp', out: 'image/webp', lossless: false }
};

const MIME_BY_TYPE = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp'
};

function getLevel() {
  try {
    const saved = localStorage.getItem(LEVEL_STORAGE_KEY);
    return LEVEL_KEYS.includes(saved) ? saved : DEFAULT_LEVEL;
  } catch (e) {
    return DEFAULT_LEVEL;
  }
}

function setLevel(level) {
  if (!LEVEL_KEYS.includes(level)) return;
  try { localStorage.setItem(LEVEL_STORAGE_KEY, level); } catch (e) { /* bloqueado */ }
}

// =============================================================================
// 2. FORMATOS Y NOMBRES / FORMATS & FILE NAMES
// =============================================================================

function fileExt(name = '') {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return '';
  return name.slice(dot + 1).toLowerCase();
}

// Devuelve la clave de FORMAT_TABLE para el archivo, o '' si no es soportado
function resolveFileFormat(file) {
  if (!file) return '';
  const ext = fileExt(file.name);
  if (FORMAT_TABLE[ext]) return ext;
  const byMime = MIME_BY_TYPE[(file.type || '').toLowerCase()];
  if (byMime && FORMAT_TABLE[byMime]) return byMime;
  return '';
}

function isSupportedFile(file) {
  return Boolean(resolveFileFormat(file));
}

function isPngFile(file) {
  return resolveFileFormat(file) === 'png';
}

function formatInfo(file) {
  return FORMAT_TABLE[resolveFileFormat(file)] || null;
}

function extForOutput(blob) {
  const type = (blob && blob.type ? blob.type : '').toLowerCase();
  return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type] || '';
}

function outputFileName(originalName, blob) {
  const newExt = extForOutput(blob);
  if (!newExt) return originalName;
  if (fileExt(originalName) === newExt) return originalName;
  const dot = originalName.lastIndexOf('.');
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  return `${base}.${newExt}`;
}

function downloadName(name) {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'file';
}

// =============================================================================
// 3. COMPRESIÓN DE IMÁGENES / IMAGE COMPRESSION
// =============================================================================

// Decodifica la imagen. Si el navegador no puede leerla, lanza DECODE.
async function decodeImage(file) {
  try {
    return await createImageBitmap(file);
  } catch (err) {
    const e = new Error('decode-failed');
    e.code = 'DECODE';
    throw e;
  }
}

function scaleTo(width, height, maxSide) {
  if (!maxSide || Math.max(width, height) <= maxSide) return { w: width, h: height };
  const s = maxSide / Math.max(width, height);
  return { w: Math.max(1, Math.round(width * s)), h: Math.max(1, Math.round(height * s)) };
}

// Dibuja la imagen en un canvas al tamaño de salida
function drawToCanvas(bitmap, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas;
}

// ----- Worker de imágenes (solo PNG) -----
let imageWorker = null;
let imageWorkerFailed = false;
let imageWorkerSeq = 0;
const imageWorkerPending = new Map();

function getImageWorker() {
  if (imageWorkerFailed) return null;
  if (imageWorker) return imageWorker;
  if (typeof Worker === 'undefined') {
    imageWorkerFailed = true;
    return null;
  }
  try {
    imageWorker = new Worker('image-worker.js');
    imageWorker.onmessage = (event) => {
      const { id, blob, error } = event.data;
      const pending = imageWorkerPending.get(id);
      if (!pending) return;
      imageWorkerPending.delete(id);
      if (error) pending.reject(new Error(error));
      else pending.resolve(blob);
    };
    imageWorker.onerror = () => {
      imageWorkerFailed = true;
      imageWorker.terminate();
      imageWorker = null;
      for (const pending of imageWorkerPending.values()) {
        pending.reject(new Error('image worker failed'));
      }
      imageWorkerPending.clear();
    };
    return imageWorker;
  } catch (err) {
    imageWorkerFailed = true;
    return null;
  }
}

function runPngInWorker(file, level) {
  const worker = getImageWorker();
  if (!worker) return null;
  const id = ++imageWorkerSeq;
  const params = LEVEL_PARAMS[level] || LEVEL_PARAMS[DEFAULT_LEVEL];
  return new Promise((resolve, reject) => {
    imageWorkerPending.set(id, { resolve, reject });
    worker.postMessage({ id, file, level, params });
  });
}

// PNG en hilo principal con UPNG (respaldo)
async function compressPngOnMainThread(file, level) {
  if (!window.UPNG || !window.pako || typeof window.UPNG.encode !== 'function') return null;

  const p = LEVEL_PARAMS[level] || LEVEL_PARAMS[DEFAULT_LEVEL];
  const bitmap = await decodeImage(file);
  try {
    const { w, h } = scaleTo(bitmap.width, bitmap.height, p.imgMaxSide);
    const canvas = drawToCanvas(bitmap, w, h);
    const imageData = canvas.getContext('2d').getImageData(0, 0, w, h);
    const encoded = window.UPNG.encode([imageData.data.buffer], w, h, p.cnum);
    return new Blob([encoded], { type: 'image/png' });
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

// Codificación PNG: worker → hilo principal → Compressor sin cuantizar
async function compressPng(file, level) {
  try {
    const fromWorker = runPngInWorker(file, level);
    if (fromWorker) {
      const blob = await fromWorker;
      if (blob && blob.size > 0 && blob.size < file.size) {
        blob.usedQuantization = level !== 'light';
        return blob;
      }
    }
  } catch (err) {
    console.warn('Image worker fallback:', err);
  }

  try {
    const blob = await compressPngOnMainThread(file, level);
    if (blob && blob.size > 0 && blob.size < file.size) {
      blob.usedQuantization = level !== 'light';
      return blob;
    }
  } catch (err) {
    console.warn('UPNG fallback:', err);
  }

  const fallback = await runCompressorJs(file, 'image/png', level);
  fallback.usedQuantization = false;
  return fallback;
}

// Compressor.js para JPG y WEBP
function runCompressorJs(file, mimeType, level) {
  const p = LEVEL_PARAMS[level] || LEVEL_PARAMS[DEFAULT_LEVEL];
  return new Promise((resolve, reject) => {
    new Compressor(file, {
      quality: p.imgQuality,
      maxWidth: p.imgMaxSide,
      maxHeight: p.imgMaxSide,
      convertSize: Infinity,
      retainExif: false,
      strict: false,
      mimeType,
      success: resolve,
      error: reject
    });
  });
}

// Punto de entrada de imágenes: decide el método según el formato
async function compressImage(file, level) {
  const info = formatInfo(file);
  if (!info) {
    const err = new Error('unsupported');
    err.code = 'UNSUPPORTED';
    throw err;
  }

  // Comprueba tamaño antes de seguir para no agotar memoria
  const bitmap = await decodeImage(file);
  const tooBig = bitmap.width * bitmap.height > MAX_IMAGE_PIXELS;
  if (typeof bitmap.close === 'function') bitmap.close();
  if (tooBig) {
    const err = new Error('too-many-pixels');
    err.code = 'TOO_LARGE_IMAGE';
    throw err;
  }

  if (info.out === 'image/png') {
    return compressPng(file, level);
  }
  return runCompressorJs(file, info.out, level);
}

async function compressFile(file, level = getLevel()) {
  return compressImage(file, level);
}

// Prueba cada nivel y solo habilita los que reducen de verdad
async function probeCompressionLevels(file, isCancelled = () => false) {
  const enabledLevels = [];
  const resultsByLevel = {};
  const isPng = isPngFile(file);

  for (const level of LEVEL_KEYS) {
    if (isCancelled()) return null;
    try {
      const blob = await compressFile(file, level);
      if (isCancelled()) return null;
      if (!blob || blob.size === 0) continue;

      const pctSaved = file.size > 0 ? Math.round((1 - blob.size / file.size) * 100) : 0;
      const honest = !isPng || blob.usedQuantization === true || level === 'light';

      if (blob.size < file.size && pctSaved >= 1 && honest) {
        enabledLevels.push(level);
        resultsByLevel[level] = { blob, pctSaved };
      }
    } catch (err) {
      if (err && err.code === 'TOO_LARGE_IMAGE') throw err;
    }
  }

  const recommendedLevel = ['balanced', 'light', 'strong'].find((l) => enabledLevels.includes(l)) || null;
  return { enabledLevels, recommendedLevel, resultsByLevel };
}