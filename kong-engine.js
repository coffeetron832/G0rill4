// =============================================================================
// GORILLA IMAGE COMPRESSOR · kong-engine.js
// Lógica de la app: i18n (usa translations de uhoh-ah-ah.js), tema, compresión
// de imágenes (JPG, PNG, WEBP), plátano y pestañas.
// Orden de carga: uhoh-ah-ah.js → kong-engine.js → trust.js
// Dependencias externas (index.html): compressorjs, pako, UPNG, lucide.
// PNG se codifica en image-worker.js (fuera del hilo principal).
// =============================================================================

// =============================================================================
// 1. IDIOMA ACTUAL / CURRENT LANGUAGE
// =============================================================================

// currentLang se declara en uhoh-ah-ah.js (cargado antes)

const i18n = (key) => (translations[currentLang] || translations.en)[key] || translations.en[key] || '';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plainText = (text) => text.replace(/^[^\p{L}\p{N}¿¡]+/u, '').trim();

// =============================================================================
// 2. TEMA / THEME
// =============================================================================

function initTheme() {
  const btn = document.getElementById('themeToggle');
  const root = document.documentElement;
  const labels = {
    en: ['Switch to dark mode', 'Switch to light mode'],
    es: ['Cambiar a modo oscuro', 'Cambiar a modo claro'],
    pt: ['Mudar para modo escuro', 'Mudar para modo claro'],
    fr: ['Passer en mode sombre', 'Passer en mode clair'],
    de: ['Zum dunklen Modus wechseln', 'Zum hellen Modus wechseln'],
    it: ['Passa alla modalità scura', 'Passa alla modalità chiara'],
    vi: ['Chuyển sang chế độ tối', 'Chuyển sang chế độ sáng']
  };
  if (!btn) return;

  const isDark = () => root.dataset.theme === 'dark';
  const refresh = () => {
    const [toDark, toLight] = labels[currentLang] || labels.en;
    const text = isDark() ? toLight : toDark;
    btn.setAttribute('aria-label', text);
    btn.dataset.tooltip = text;
  };

  btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('gorilla-theme', next); } catch (e) { /* bloqueado */ }
    refresh();
  });

  btn.refreshTheme = refresh;
  refresh();
}

// =============================================================================
// 3. AUDIO DEL PLÁTANO / EAT SOUND
// =============================================================================

let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playEatSound() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.15);
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch (e) {
    console.warn('Audio Context error:', e);
  }
}

// =============================================================================
// 4. CONSTANTES Y NIVELES / CONSTANTS & LEVELS
// =============================================================================

const MAX_FILE_SIZE_MB = 100;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_IMAGE_PIXELS = 50000000; // ~50 megapíxeles

const BANANA_DELAY_MS = 250;
const FEED_FINISH_DELAY_MS = 450;
const SMASH_MIN_MS = 1950;
const RING_CIRCUMFERENCE = 326.73; // 2 × π × 52

const LEVEL_KEYS = ['light', 'balanced', 'strong'];
const DEFAULT_LEVEL = 'balanced';
const LEVEL_STORAGE_KEY = 'gorilla-level';

// Parámetros de cada nivel. Los formatos sin pérdida (PNG) usan cnum para cuantizar.
const LEVEL_PARAMS = {
  light:    { imgQuality: 0.85, imgMaxSide: 2560, cnum: 0 },
  balanced: { imgQuality: 0.7,  imgMaxSide: 1920, cnum: 256 },
  strong:   { imgQuality: 0.5,  imgMaxSide: 1280, cnum: 128 }
};

const LEVEL_TEXT_KEYS = {
  light: { label: 'levelLight', desc: 'levelLightDesc' },
  balanced: { label: 'levelBalanced', desc: 'levelBalancedDesc' },
  strong: { label: 'levelStrong', desc: 'levelStrongDesc' }
};

const SHARE_URLS = {
  whatsapp: (text, url) => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
  x: (text, url) => `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
  facebook: (text, url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  linkedin: (text, url) => `https://www.linkedin.com/sharing/share-offer/?url=${encodeURIComponent(url)}`
};

const BANANA_I18N = {
  en: 'Drag me to the gorilla!',
  es: '¡Arrástrame hacia el gorila!',
  pt: 'Arraste-me para o gorila!',
  fr: 'Faites-moi glisser vers le gorille!',
  de: 'Zieh mich zum Gorilla!',
  it: 'Trascinami verso il gorilla!',
  vi: 'Kéo tôi đến chỗ chú khỉ đột!'
};

// Formatos aceptados. Todos se comprimen en su mismo formato.
const FORMAT_TABLE = {
  jpg:  { mime: 'image/jpeg', out: 'image/jpeg', lossless: false },
  jpeg: { mime: 'image/jpeg', out: 'image/jpeg', lossless: false },
  png:  { mime: 'image/png',  out: 'image/png',  lossless: true },
  webp: { mime: 'image/webp', out: 'image/webp', lossless: false }
};

const SUPPORTED_FORMATS = ['JPG', 'PNG', 'WEBP'];
const FORMAT_ICONS = { JPG: 'image', PNG: 'image', WEBP: 'image' };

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
// 5. FORMATOS Y NOMBRES / FORMATS & FILE NAMES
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

function fileNote(file) {
  const info = formatInfo(file);
  if (!info) return '';
  return info.lossless ? i18n('noteLossless') : i18n('noteLossy');
}

function friendlyError(err) {
  if (err && err.code === 'UNSUPPORTED') return i18n('unsupportedError');
  if (err && err.code === 'TOO_LARGE_IMAGE') return i18n('imageTooLarge');
  if (err && err.code === 'EMPTY_RESULT') return i18n('emptyResult');
  if (err && err.code === 'DECODE') return i18n('decodeError');
  return i18n('genericError');
}

// =============================================================================
// 6. COMPRESIÓN DE IMÁGENES / IMAGE COMPRESSION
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

// =============================================================================
// 7. PLÁTANO / BANANA PHYSICS
// =============================================================================

class BananaPhysics {
  constructor(canvasId, lang = 'en') {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.id = canvasId;
      document.body.appendChild(this.canvas);
    }

    Object.assign(this.canvas.style, {
      position: 'fixed', top: '0', left: '0', pointerEvents: 'none', zIndex: '9998'
    });

    this.ctx = this.canvas.getContext('2d');
    this.resizeCanvas();

    this.currentLang = lang;
    this.x = 0;
    this.y = -50;
    this.vx = 0;
    this.vy = 0;
    this.radius = 24;
    this.gravity = 0.6;
    this.bounce = -0.55;
    this.friction = 0.98;

    this.isDragging = false;
    this.isEaten = true;
    this.animId = null;
    this.gorillaEl = null;
    this.onEaten = null;
    this.lastTime = 0;
    this.dragOffsetX = 0;
    this.dragOffsetY = 0;

    this.createTooltip();
    window.addEventListener('resize', () => this.resizeCanvas());
    this.bindGlobalEvents();
  }

  createTooltip() {
    this.tooltip = document.createElement('div');
    this.tooltip.id = 'bananaTooltip';
    Object.assign(this.tooltip.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '9999',
      background: 'rgba(0, 0, 0, 0.75)',
      color: '#fff',
      padding: '4px 8px',
      borderRadius: '6px',
      fontSize: '12px',
      fontWeight: 'bold',
      whiteSpace: 'nowrap',
      opacity: '0',
      transition: 'opacity 0.2s ease'
    });
    this.updateLanguage(this.currentLang);
    document.body.appendChild(this.tooltip);
  }

  updateLanguage(lang) {
    this.currentLang = lang;
    if (this.tooltip) this.tooltip.textContent = BANANA_I18N[lang] || BANANA_I18N.en;
  }

  resizeCanvas() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  spawn(gorillaElement, onEaten = null) {
    this.gorillaEl = gorillaElement;
    this.onEaten = onEaten;
    this.x = Math.random() * (this.canvas.width - 120) + 60;
    this.y = -40;
    this.vx = (Math.random() - 0.5) * 4;
    this.vy = 2;
    this.isEaten = false;
    this.isDragging = false;
    this.lastTime = performance.now();
    if (this.tooltip) this.tooltip.style.opacity = '0';
    if (!this.animId) this.loop(performance.now());
  }

  cancel() {
    this.isEaten = true;
    this.onEaten = null;
    this.gorillaEl = null;
    if (this.tooltip) this.tooltip.style.opacity = '0';
  }

  bindGlobalEvents() {
    const getPos = (e) => {
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: clientX, y: clientY };
    };

    const startDrag = (e) => {
      if (this.isEaten) return;
      const pos = getPos(e);
      const dist = Math.hypot(pos.x - this.x, pos.y - this.y);
      if (dist < this.radius + 15) {
        this.isDragging = true;
        this.dragOffsetX = pos.x - this.x;
        this.dragOffsetY = pos.y - this.y;
        if (this.tooltip) this.tooltip.style.opacity = '0';
        if (e.cancelable) e.preventDefault();
        if (window.getSelection) window.getSelection().removeAllRanges();
      }
    };

    const moveDrag = (e) => {
      if (this.isDragging) {
        const pos = getPos(e);
        this.vx = (pos.x - this.dragOffsetX - this.x) * 0.3;
        this.vy = (pos.y - this.dragOffsetY - this.y) * 0.3;
        this.x = pos.x - this.dragOffsetX;
        this.y = pos.y - this.dragOffsetY;
        if (e.cancelable) e.preventDefault();
      }
    };

    const stopDrag = () => { this.isDragging = false; };

    window.addEventListener('mousedown', startDrag);
    window.addEventListener('mousemove', moveDrag);
    window.addEventListener('mouseup', stopDrag);
    window.addEventListener('touchstart', startDrag, { passive: false });
    window.addEventListener('touchmove', moveDrag, { passive: false });
    window.addEventListener('touchend', stopDrag);
  }

  checkGorillaCollision() {
    if (!this.gorillaEl || this.isEaten) return;
    const rect = this.gorillaEl.getBoundingClientRect();
    if (
      this.x > rect.left - 10 && this.x < rect.right + 10 &&
      this.y > rect.top - 10 && this.y < rect.bottom + 10
    ) {
      this.isEaten = true;
      this.triggerGorillaEatEffect();
    }
  }

  triggerGorillaEatEffect() {
    playEatSound();
    if (this.tooltip) this.tooltip.style.opacity = '0';

    if (this.gorillaEl) {
      this.gorillaEl.style.transform = 'scale(1.4)';
      this.gorillaEl.style.transition = 'transform 0.2s ease';
    }

    setTimeout(() => {
      if (this.gorillaEl) this.gorillaEl.style.transform = 'scale(1)';
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }, 400);

    const done = this.onEaten;
    this.onEaten = null;
    if (done) done();
  }

  update(dt) {
    if (this.isEaten) return;
    const factor = Math.min(dt / 16.66, 2.0);

    if (!this.isDragging) {
      this.vy += this.gravity * factor;
      this.vx *= Math.pow(this.friction, factor);
      this.vy *= Math.pow(this.friction, factor);
      this.x += this.vx * factor;
      this.y += this.vy * factor;

      const floor = this.canvas.height - this.radius - 10;
      if (this.y >= floor) {
        this.y = floor;
        this.vy *= this.bounce;
        if (this.tooltip && !this.isDragging) this.tooltip.style.opacity = '1';
      }

      if (this.x < this.radius || this.x > this.canvas.width - this.radius) {
        this.vx *= -1;
      }
    }

    if (this.tooltip) {
      this.tooltip.style.left = `${this.x}px`;
      this.tooltip.style.top = `${this.y - 45}px`;
      this.tooltip.style.transform = 'translateX(-50%)';
    }

    this.checkGorillaCollision();
  }

  draw() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.isEaten) {
      this.ctx.font = '30px sans-serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('🍌', this.x, this.y);
    }
  }

  loop(timestamp) {
    const dt = timestamp - this.lastTime;
    this.lastTime = timestamp;
    this.update(dt || 16.66);
    this.draw();
    if (!this.isEaten) {
      this.animId = requestAnimationFrame((t) => this.loop(t));
    } else {
      this.animId = null;
    }
  }
}

// =============================================================================
// 8. PESTAÑAS E INTERFAZ / TABS & UI
// =============================================================================

let bananaSystem = null;
let tabs = [];
let activeTabId = null;
let tabSeq = 0;

// Elementos compartidos (se leen al cargar el DOM en init)
let tabList, addTabBtn, tabContentsContainer, tabTemplate;
let formatsLabel, formatsList, formatsMax, skipLink, langLabel, newTabNote;

function refreshIcons() {
  if (window.lucide) lucide.createIcons();
}

function formatBytes(bytes) {
  if (bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

class TabInstance {
  constructor(id) {
    this.id = id;
    this.alive = true;
    this.selectedFile = null;
    this.state = 'idle';
    this.busy = false;
    this.analyzing = false;
    this.jobId = 0;
    this.probeId = 0;
    this.feedToken = 0;
    this.isActive = false;
    this.previewUrl = null;
    this.downloadUrl = null;
    this.lastResult = null;
    this.enabledLevels = [...LEVEL_KEYS];
    this.cachedResults = {};

    this.endSmash = () => {
      this.crushStage.classList.remove('smash-active');
      this.crushStage.removeEventListener('animationiteration', this.endSmash);
    };

    this.renderHeader();
    this.renderBody();
    this.bindEvents();
    this.reset();
  }

  get defaultTitle() {
    const pos = tabs.indexOf(this);
    const number = (pos >= 0 ? pos : tabs.length) + 1;
    return `${i18n('defaultTabTitle') || 'Image'} ${number}`;
  }

  renderHeader() {
    this.header = document.createElement('div');
    this.header.className = 'tab-btn';
    this.header.innerHTML = `
      <button type="button" class="tab-title" role="tab" aria-selected="false" tabindex="-1"></button>
      <button type="button" class="tab-close"><i data-lucide="x" aria-hidden="true"></i></button>
    `;
    this.tabBtn = this.header.querySelector('.tab-title');
    this.closeBtn = this.header.querySelector('.tab-close');
    this.tabBtn.id = `${this.id}-tab`;
    tabList.appendChild(this.header);
  }

  renderBody() {
    this.body = tabTemplate.content.firstElementChild.cloneNode(true);
    this.body.id = `${this.id}-panel`;
    this.body.setAttribute('aria-labelledby', this.tabBtn.id);
    tabContentsContainer.appendChild(this.body);

    this.zone = this.body.querySelector('.drop-zone');
    this.fileInput = this.body.querySelector('.file-input');
    this.stateIdle = this.body.querySelector('.state-idle');
    this.stateProcessing = this.body.querySelector('.state-processing');
    this.chooseBtn = this.body.querySelector('.choose-btn');
    this.compressBtn = this.body.querySelector('.compress-btn');
    this.dropTitle = this.body.querySelector('.drop-title');
    this.dropSubtitle = this.body.querySelector('.drop-subtitle');
    this.levelGroup = this.body.querySelector('.level-group');
    this.levelBtns = [...this.body.querySelectorAll('.level-btn')];
    this.errorText = this.body.querySelector('.error-text');
    this.idleGorilla = this.body.querySelector('.idle-gorilla');
    this.crushStage = this.body.querySelector('.crush-stage');
    this.previewContainer = this.body.querySelector('.file-preview-container');
    this.statusText = this.body.querySelector('.processing-text');

    this.ringFill = this.body.querySelector('.ring-fill');
    this.ringValue = this.body.querySelector('.ring-value');
    this.resultModal = this.body.querySelector('.result-modal');
    this.resultCard = this.body.querySelector('.result-card');
    this.resultClose = this.body.querySelector('.result-close');
    this.successText = this.body.querySelector('.success-text');
    this.savingsText = this.body.querySelector('.savings-text');
    this.downloadBtn = this.body.querySelector('.download-btn');
    this.resetBtn = this.body.querySelector('.reset-btn');

    this.shareLabel = this.body.querySelector('.share-label');
    this.shareNative = this.body.querySelector('.share-native');
    this.shareLinks = this.body.querySelector('.share-links');
    this.shareFeedback = this.body.querySelector('.share-feedback');
    this.shareCopy = this.body.querySelector('.share-copy');
    this.shareAnchors = [...this.body.querySelectorAll('.share-links a.share-btn')];

    this.ringFill.style.strokeDasharray = RING_CIRCUMFERENCE;
    this.ringFill.style.strokeDashoffset = RING_CIRCUMFERENCE;

    this.successText.id = `${this.id}-result-title`;
    this.savingsText.id = `${this.id}-result-desc`;
    this.resultCard.setAttribute('aria-labelledby', this.successText.id);
    this.resultCard.setAttribute('aria-describedby', this.savingsText.id);

    document.body.appendChild(this.resultModal);
  }

  bindEvents() {
    this.tabBtn.addEventListener('click', () => activateTab(this.id, true));
    this.tabBtn.addEventListener('keydown', (e) => onTabKeydown(e, this.id));
    this.closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(this.id);
    });

    this.levelBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.enabledLevels.includes(btn.dataset.level)) return;
        selectLevel(btn.dataset.level);
      });
    });
    this.levelGroup.addEventListener('keydown', (e) => this.onLevelKeydown(e));

    this.chooseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.fileInput.click();
    });

    this.zone.addEventListener('click', (e) => {
      if (this.state === 'idle' && !e.target.closest('button')) this.fileInput.click();
    });

    this.fileInput.addEventListener('change', () => {
      this.handleFile(this.fileInput.files[0]);
      this.fileInput.value = '';
    });

    this.zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (this.state === 'idle') this.zone.classList.add('is-dragover');
    });
    this.zone.addEventListener('dragleave', () => this.zone.classList.remove('is-dragover'));
    this.zone.addEventListener('drop', (e) => {
      e.preventDefault();
      this.zone.classList.remove('is-dragover');
      if (this.state === 'idle') this.handleFile(e.dataTransfer.files[0]);
    });

    this.zone.addEventListener('keydown', (e) => {
      if (this.state !== 'feeding') return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.finishFeeding();
      }
    });

    this.compressBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.processCompression();
    });

    this.resultClose.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dismissResult();
    });

    this.resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.reset();
      const tab = createTab();
      tab.enterFeeding();
    });

    this.resultModal.addEventListener('click', (e) => {
      if (e.target === this.resultModal) this.dismissResult();
    });
    this.resultModal.addEventListener('keydown', (e) => this.trapFocus(e));

    this.shareNative.addEventListener('click', (e) => {
      e.stopPropagation();
      this.shareWithSystem();
    });
    this.shareCopy.addEventListener('click', (e) => {
      e.stopPropagation();
      this.copyLink();
    });
  }

  onLevelKeydown(e) {
    const moves = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const enabledKeys = LEVEL_KEYS.filter((k) => this.enabledLevels.includes(k));
    if (!enabledKeys.length) return;
    const currentIdx = enabledKeys.indexOf(getLevel());
    const baseIdx = currentIdx >= 0 ? currentIdx : 0;
    const next = enabledKeys[(baseIdx + moves[e.key] + enabledKeys.length) % enabledKeys.length];
    selectLevel(next);
    this.levelBtns.find((btn) => btn.dataset.level === next)?.focus();
  }

  setState(name) {
    this.state = name;
    this.zone.dataset.state = name;
    this.zone.setAttribute('aria-busy', String(name === 'processing'));
    const showIdle = name === 'idle' || name === 'feeding';
    this.stateIdle.hidden = !showIdle;
    this.stateProcessing.hidden = showIdle;
    this.syncModal();
  }

  syncModal() {
    const show = this.isActive && this.state === 'done';
    const wasShown = !this.resultModal.hidden;
    this.resultModal.hidden = !show;
    syncOverlay();
    if (show && !wasShown) this.downloadBtn.focus();
  }

  setRing(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    this.ringFill.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - clamped / 100);
    this.ringValue.textContent = `${clamped}%`;
  }

  shareText() {
    return i18n('shareText');
  }

  shareUrl() {
    return window.location.href.split('#')[0];
  }

  renderShare() {
    const text = this.shareText();
    const url = this.shareUrl();

    this.shareLabel.textContent = i18n('shareLabel');
    this.shareNative.textContent = i18n('shareNative');
    this.shareCopy.setAttribute('aria-label', i18n('copyLink'));
    this.shareCopy.dataset.tooltip = i18n('copyLink');

    this.shareAnchors.forEach((a) => {
      const network = a.dataset.share;
      const build = SHARE_URLS[network];
      if (build) a.href = build(text, url);
      a.setAttribute('aria-label', `${i18n('shareOn')} ${a.textContent.trim() || network}`.trim());
      a.dataset.tooltip = a.getAttribute('aria-label');
    });

    const canNative = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    this.shareNative.hidden = !canNative;
    this.shareLinks.hidden = canNative;
  }

  async shareWithSystem() {
    try {
      await navigator.share({ title: i18n('ogTitle'), text: this.shareText(), url: this.shareUrl() });
    } catch (err) {
      // El usuario cerró el menú: no es un error
    }
  }

  async copyLink() {
    const url = this.shareUrl();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const field = document.createElement('textarea');
        field.value = url;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        document.execCommand('copy');
        field.remove();
      }
      this.shareFeedback.textContent = i18n('linkCopied');
    } catch (err) {
      this.shareFeedback.textContent = i18n('linkCopyError');
    }
    clearTimeout(this.shareFeedbackTimer);
    this.shareFeedbackTimer = setTimeout(() => { this.shareFeedback.textContent = ''; }, 2500);
  }

  refreshHeader() {
    const full = this.selectedFile ? this.selectedFile.name : this.defaultTitle;
    const short = this.selectedFile && full.length > 12 ? `${full.slice(0, 10)}...` : full;
    this.tabBtn.textContent = short;
    this.tabBtn.setAttribute('aria-label', full);
  }

  renderLevel() {
    const current = getLevel();
    const hasFile = Boolean(this.selectedFile);

    this.levelGroup.hidden = !hasFile || this.analyzing;
    this.levelGroup.setAttribute('aria-label', i18n('levelLabel'));

    this.levelBtns.forEach((btn) => {
      const level = btn.dataset.level;
      const keys = LEVEL_TEXT_KEYS[level];
      const enabled = this.enabledLevels.includes(level);
      const on = level === current;

      btn.setAttribute('aria-disabled', String(!enabled));
      btn.classList.toggle('is-unavailable', !enabled);
      btn.textContent = i18n(keys.label);
      btn.dataset.tooltip = enabled ? i18n(keys.desc) : i18n('levelUnavailable');
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    });

    this.compressBtn.disabled =
      !hasFile || this.busy || this.analyzing || this.enabledLevels.length === 0;
  }

  renderLabels() {
    if (this.selectedFile) {
      const note = fileNote(this.selectedFile);
      this.dropTitle.textContent = this.selectedFile.name;
      this.dropSubtitle.textContent = [formatBytes(this.selectedFile.size), note].filter(Boolean).join(' · ');
    } else {
      this.dropTitle.innerHTML = i18n('dropText');
      this.dropSubtitle.textContent = '';
    }

    this.chooseBtn.textContent = i18n('chooseFile');
    this.compressBtn.textContent = i18n('compressBtn');
    this.downloadBtn.textContent = i18n('downloadPrefix') || 'Download';
    this.resetBtn.textContent = i18n('again');
    this.resultClose.setAttribute('aria-label', i18n('closeResult'));
    this.resultClose.dataset.tooltip = i18n('closeResult');
    this.closeBtn.setAttribute('aria-label', i18n('closeTab'));
    this.renderLevel();

    if (this.state === 'done' && this.lastResult) {
      const r = this.lastResult;
      this.successText.textContent = i18n('successText');
      this.savingsText.textContent = [
        i18n('savedPercent').replace('{p}', r.pct),
        i18n('finalSize').replace('{size}', formatBytes(r.size))
      ].join(' · ');
    }

    this.renderShare();
    refreshIcons();
  }

  updateLanguage() {
    this.renderLabels();
    this.refreshHeader();
    renderShared();
  }

  setStatus(text) {
    this.statusText.textContent = plainText(text);
  }

  enterFeeding() {
    this.setState('feeding');
    this.zone.focus({ preventScroll: true });
    this.feed();
  }

  feed() {
    if (this.state !== 'feeding') return;
    if (bananaSystem.gorillaEl === this.idleGorilla && !bananaSystem.isEaten) return;

    const token = ++this.feedToken;
    setTimeout(() => {
      if (!this.alive || this.state !== 'feeding' || token !== this.feedToken) return;
      bananaSystem.spawn(this.idleGorilla, () => {
        setTimeout(() => this.finishFeeding(token), FEED_FINISH_DELAY_MS);
      });
    }, BANANA_DELAY_MS);
  }

  finishFeeding(token = this.feedToken) {
    if (!this.alive || this.state !== 'feeding' || token !== this.feedToken) return;
    if (bananaSystem.gorillaEl === this.idleGorilla) bananaSystem.cancel();
    this.setState('idle');
    this.chooseBtn.focus();
  }

  showError(message) {
    this.errorText.classList.remove('is-info');
    this.errorText.textContent = plainText(message);
  }

  showHint(text) {
    this.errorText.classList.add('is-info');
    this.errorText.textContent = plainText(text);
  }

  clearError() {
    this.errorText.classList.remove('is-info');
    this.errorText.textContent = '';
  }

  async handleFile(file) {
    if (!file || this.busy || this.analyzing || this.state !== 'idle') return;
    this.clearError();

    if (!isSupportedFile(file)) {
      this.showError(i18n('unsupportedError'));
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      this.showError(i18n('limitError'));
      return;
    }

    const probe = ++this.probeId;
    this.selectedFile = file;
    this.enabledLevels = [...LEVEL_KEYS];
    this.cachedResults = {};

    this.analyzing = true;
    this.renderLabels();
    this.showHint(i18n('checkingLevels'));

    const isStale = () => !this.alive || probe !== this.probeId || this.selectedFile !== file;
    let evaluation = null;
    try {
      evaluation = await probeCompressionLevels(file, isStale);
    } catch (err) {
      if (probe === this.probeId) {
        this.analyzing = false;
        this.selectedFile = null;
        this.renderLabels();
        this.showError(friendlyError(err));
      }
      return;
    } finally {
      if (probe === this.probeId) this.analyzing = false;
    }

    if (!evaluation || isStale()) {
      this.renderLevel();
      return;
    }

    this.clearError();
    this.enabledLevels = evaluation.enabledLevels;
    this.cachedResults = evaluation.resultsByLevel;

    if (!evaluation.enabledLevels.includes(getLevel()) && evaluation.recommendedLevel) {
      selectLevel(evaluation.recommendedLevel);
    } else if (!evaluation.enabledLevels.length) {
      this.showError(i18n('noCompressionPossible'));
    }

    this.renderLevel();
  }

  renderPreview(file) {
    this.revokePreviewUrl();
    this.previewContainer.innerHTML = '';
    const img = document.createElement('img');
    this.previewUrl = URL.createObjectURL(file);
    img.src = this.previewUrl;
    img.alt = '';
    this.previewContainer.appendChild(img);
  }

  startSmash() {
    this.crushStage.removeEventListener('animationiteration', this.endSmash);
    this.crushStage.classList.add('smash-active');
  }

  stopSmash(immediate = false) {
    if (immediate) {
      this.crushStage.removeEventListener('animationiteration', this.endSmash);
      this.crushStage.classList.remove('smash-active');
      return;
    }
    if (this.crushStage.classList.contains('smash-active')) {
      this.crushStage.addEventListener('animationiteration', this.endSmash);
    }
  }

  async processCompression() {
    if (!this.selectedFile || this.busy || this.analyzing) return;

    const level = getLevel();
    if (!this.enabledLevels.includes(level)) {
      this.showError(i18n('noCompressionPossible'));
      return;
    }

    const job = ++this.jobId;
    const file = this.selectedFile;
    const cached = this.cachedResults[level];

    this.clearError();
    this.busy = true;
    this.compressBtn.disabled = true;
    this.setState('processing');
    this.zone.focus({ preventScroll: true });
    this.setStatus(i18n('statusProcessing') || '');
    this.startSmash();

    setTimeout(() => {
      if (job === this.jobId) this.renderPreview(file);
    }, 0);

    try {
      const compressionTask = cached ? Promise.resolve(cached.blob) : compressFile(file, level);
      const [result] = await Promise.all([compressionTask, wait(SMASH_MIN_MS)]);
      if (job !== this.jobId) return;

      if (!result || result.size === 0) {
        const err = new Error('empty-result');
        err.code = 'EMPTY_RESULT';
        throw err;
      }

      const pctSaved = cached
        ? cached.pctSaved
        : (file.size > 0 ? Math.round((1 - result.size / file.size) * 100) : 0);

      if (result.size >= file.size || pctSaved < 1) {
        this.enabledLevels = this.enabledLevels.filter((l) => l !== level);
        this.stopSmash(true);
        this.setState('idle');
        this.showError(i18n('noCompressionPossible'));
        this.renderLevel();
        return;
      }

      this.showDone(file, result, level, pctSaved);
    } catch (err) {
      if (job !== this.jobId) return;
      console.error(err);
      this.stopSmash(true);
      this.setState('idle');
      this.showError(friendlyError(err));
    } finally {
      if (job === this.jobId) {
        this.stopSmash(this.state !== 'done');
        this.busy = false;
        this.renderLevel();
        if (this.state === 'idle' && this.selectedFile && !this.compressBtn.disabled) {
          this.compressBtn.focus();
        }
      }
    }
  }

  showDone(file, outBlob, level, pctSaved) {
    if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
    this.downloadUrl = URL.createObjectURL(outBlob);

    const name = downloadName(outputFileName(file.name, outBlob));
    this.downloadBtn.href = this.downloadUrl;
    this.downloadBtn.download = name;
    this.downloadBtn.setAttribute('aria-label', `${i18n('downloadPrefix')} ${name}`);

    this.lastResult = { pct: pctSaved, file, level, size: outBlob.size };
    this.shareFeedback.textContent = '';
    this.statusText.textContent = '';
    this.setState('done');
    this.renderLabels();

    // Informe tras la compresión (trust.js). Se llama después de renderizar el modal.
    if (window.GorillaTrust && typeof GorillaTrust.onResult === 'function') {
      GorillaTrust.onResult({
        inputFormat: (fileExt(file.name) || '').toUpperCase(),
        outputFormat: (extForOutput(outBlob) || '').toUpperCase(),
        inputSize: file.size,
        outputSize: outBlob.size,
        width: null,
        height: null
      });
    }

    this.setRing(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.state === 'done') this.setRing(pctSaved);
      });
    });
  }

  dismissResult() {
    const wasActive = this.isActive;
    this.reset();
    if (wasActive) this.enterFeeding();
    else this.chooseBtn.focus();
  }

  trapFocus(e) {
    if (e.key !== 'Tab') return;
    const items = [...this.resultCard.querySelectorAll('a[href], button:not([disabled]):not([hidden])')]
      .filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  revokePreviewUrl() {
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
  }

  revokeUrls() {
    this.revokePreviewUrl();
    if (this.downloadUrl) {
      URL.revokeObjectURL(this.downloadUrl);
      this.downloadUrl = null;
    }
  }

  reset() {
    this.jobId++;
    this.probeId++;
    this.stopSmash(true);
    this.revokeUrls();
    if (bananaSystem.gorillaEl === this.idleGorilla) bananaSystem.cancel();
    this.selectedFile = null;
    this.lastResult = null;
    this.enabledLevels = [...LEVEL_KEYS];
    this.cachedResults = {};
    this.busy = false;
    this.analyzing = false;
    this.fileInput.value = '';
    this.previewContainer.innerHTML = '';
    this.statusText.textContent = '';
    this.shareFeedback.textContent = '';
    this.clearError();
    this.compressBtn.disabled = true;
    this.setRing(0);
    this.setState('idle');
    this.refreshHeader();
    this.renderLabels();
  }

  destroy() {
    this.alive = false;
    this.jobId++;
    this.probeId++;
    this.stopSmash(true);
    this.revokeUrls();
    if (bananaSystem.gorillaEl === this.idleGorilla) bananaSystem.cancel();
    clearTimeout(this.shareFeedbackTimer);
    this.header.remove();
    this.body.remove();
    this.resultModal.remove();
    syncOverlay();
  }
}

function selectLevel(level) {
  setLevel(level);
  tabs.forEach((tab) => tab.renderLevel());
}

function syncOverlay() {
  const open = tabs.some((t) => t.resultModal && !t.resultModal.hidden);
  ['.container', '.sticky-footer', '.lang-selector-container'].forEach((selector) => {
    const el = document.querySelector(selector);
    if (el) el.inert = open;
  });
}

function renderPageMeta() {
  document.title = `${i18n('ogTitle')} - ${i18n('tagline')}`;
  document.querySelector('meta[name="description"]')?.setAttribute('content', i18n('metaDescription'));
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', i18n('ogTitle'));
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', i18n('ogDescription'));
}

function renderShared() {
  formatsLabel.textContent = i18n('formatsLabel');
  formatsList.innerHTML = SUPPORTED_FORMATS
    .map((f) => `<li><i data-lucide="${FORMAT_ICONS[f]}" aria-hidden="true"></i><span>${f}</span></li>`)
    .join('');
  formatsMax.textContent = i18n('maxSize').replace('{mb}', MAX_FILE_SIZE_MB);

  skipLink.textContent = i18n('skipLink');
  langLabel.textContent = i18n('langLabel');
  newTabNote.textContent = i18n('opensNewTab');
  tabList.setAttribute('aria-label', i18n('tabsLabel'));
  addTabBtn.dataset.tooltip = i18n('newTabTitle');
  addTabBtn.setAttribute('aria-label', i18n('newTabTitle'));

  renderPageMeta();
  refreshIcons();
}

function createTab() {
  const tab = new TabInstance(`tab-${++tabSeq}`);
  tabs.push(tab);
  activateTab(tab.id);
  refreshIcons();
  return tab;
}

function activateTab(id, focusTab = false) {
  activeTabId = id;
  tabs.forEach((tab) => {
    const active = tab.id === id;
    tab.isActive = active;
    tab.header.classList.toggle('active', active);
    tab.tabBtn.setAttribute('aria-selected', String(active));
    tab.tabBtn.tabIndex = active ? 0 : -1;
    tab.body.hidden = !active;
    tab.syncModal();
  });

  const current = tabs.find((t) => t.id === id);
  if (current && current.state === 'feeding') current.feed();
  if (focusTab && current && current.resultModal.hidden) current.tabBtn.focus();
}

function onTabKeydown(e, id) {
  const index = tabs.findIndex((t) => t.id === id);
  let next = null;
  if (e.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
  else if (e.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
  else if (e.key === 'Home') next = tabs[0];
  else if (e.key === 'End') next = tabs[tabs.length - 1];
  if (!next) return;
  e.preventDefault();
  activateTab(next.id, true);
}

function closeTab(id) {
  const index = tabs.findIndex((t) => t.id === id);
  if (index === -1) return;

  if (tabs.length === 1) {
    tabs[0].reset();
    tabs[0].chooseBtn.focus();
    return;
  }

  const wasActive = activeTabId === id;
  const [tab] = tabs.splice(index, 1);
  tab.destroy();
  if (wasActive) activateTab((tabs[index] || tabs[index - 1]).id, true);
  tabs.forEach((t) => t.refreshHeader());
}

// =============================================================================
// 9. IDIOMA / LANGUAGE
// =============================================================================

function setLanguage(lang) {
  if (!translations[lang]) return;
  currentLang = lang;
  try { localStorage.setItem('gorilla-lang', lang); } catch (e) { /* bloqueado */ }
  document.documentElement.lang = lang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (translations[lang][key]) el.innerHTML = translations[lang][key];
  });

  document.querySelectorAll('[data-i18n-tooltip]').forEach((el) => {
    const key = el.getAttribute('data-i18n-tooltip');
    if (translations[lang][key]) el.dataset.tooltip = translations[lang][key];
  });

  // Botón "¿Cómo funciona?" (aria-label y tooltip)
  const howBtn = document.getElementById('howButton');
  if (howBtn && translations[lang].howButton) {
    howBtn.setAttribute('aria-label', translations[lang].howButton);
    howBtn.dataset.tooltip = translations[lang].howButton;
  }

  if (bananaSystem) bananaSystem.updateLanguage(lang);
  tabs.forEach((tab) => tab.updateLanguage());
  renderShared();

  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn && themeBtn.refreshTheme) themeBtn.refreshTheme();
}

// =============================================================================
// 10. INICIALIZACIÓN / INITIALIZATION
// =============================================================================

function init() {
  tabList = document.getElementById('tabList');
  addTabBtn = document.getElementById('addTabBtn');
  tabContentsContainer = document.getElementById('tabContentsContainer');
  tabTemplate = document.getElementById('tabTemplate');
  formatsLabel = document.getElementById('formatsLabel');
  formatsList = document.getElementById('formatsList');
  formatsMax = document.getElementById('formatsMax');
  skipLink = document.getElementById('skipLink');
  langLabel = document.getElementById('langLabel');
  newTabNote = document.getElementById('newTabNote');

  bananaSystem = new BananaPhysics('physicsCanvas', currentLang);

  initTheme();

  const langSelect = document.getElementById('langSelect');
  if (langSelect) {
    langSelect.value = currentLang;
    langSelect.addEventListener('change', (e) => setLanguage(e.target.value));
  }

  addTabBtn.addEventListener('click', () => createTab().chooseBtn.focus());

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const active = tabs.find((t) => t.id === activeTabId);
    if (active && active.state === 'done' && !active.resultModal.hidden) active.dismissResult();
  });

  setLanguage(currentLang);
  createTab();
}

document.addEventListener('DOMContentLoaded', init);