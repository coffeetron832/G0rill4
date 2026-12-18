// =============================================================================
// GORILLA IMAGE COMPRESSOR · kong-engine.js
// Arranque de la app: tema, cambio de idioma de la página y conexión entre
// las piezas. El resto está en:
//   uhoh-ah-ah.js   textos
//   compress-core.js compresión
//   banana.js       plátano
//   i18n.js         textos y mensajes
//   tabs.js         pestañas y resultados
//   trust.js        modal "¿Cómo funciona?" e informe
// Orden de carga: uhoh-ah-ah.js → compress-core.js → banana.js → i18n.js → tabs.js → kong-engine.js → trust.js
// =============================================================================

const SUPPORTED_FORMATS = ['JPG', 'PNG', 'WEBP'];
const FORMAT_ICONS = { JPG: 'image', PNG: 'image', WEBP: 'image' };

// Elementos de la página fuera de las pestañas (se leen en init)
let formatsLabel, formatsList, formatsMax, skipLink, langLabel, newTabNote;

// =============================================================================
// 1. TEMA / THEME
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
// 2. TEXTOS DE LA PÁGINA / PAGE TEXTS
// =============================================================================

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
  renderTabsChrome();

  renderPageMeta();
  refreshIcons();
}

// =============================================================================
// 3. IDIOMA / LANGUAGE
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

  // Atributos aria-label traducibles (p. ej. botones anterior y siguiente del modal)
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    if (translations[lang][key]) el.setAttribute('aria-label', translations[lang][key]);
  });

  // Botón "¿Cómo funciona?" (aria-label y tooltip)
  const howBtn = document.getElementById('howButton');
  if (howBtn && translations[lang].howButton) {
    howBtn.setAttribute('aria-label', translations[lang].howButton);
    howBtn.dataset.tooltip = translations[lang].howButton;
  }

  if (bananaSystem) bananaSystem.updateLanguage(lang);
  updateAllTabs();
  renderShared();

  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn && themeBtn.refreshTheme) themeBtn.refreshTheme();
}

// =============================================================================
// 4. INICIALIZACIÓN / INITIALIZATION
// =============================================================================

function init() {
  formatsLabel = document.getElementById('formatsLabel');
  formatsList = document.getElementById('formatsList');
  formatsMax = document.getElementById('formatsMax');
  skipLink = document.getElementById('skipLink');
  langLabel = document.getElementById('langLabel');
  newTabNote = document.getElementById('newTabNote');

  initTabs();
  bananaSystem = new BananaPhysics('physicsCanvas', currentLang);

  initTheme();

  const langSelect = document.getElementById('langSelect');
  if (langSelect) {
    langSelect.value = currentLang;
    langSelect.addEventListener('change', (e) => setLanguage(e.target.value));
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') dismissActiveResult();
  });

  setLanguage(currentLang);
  createTab();
}

document.addEventListener('DOMContentLoaded', init);