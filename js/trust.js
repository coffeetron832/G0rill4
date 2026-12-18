// =============================================================================
// CONFIANZA / TRUST · trust.js
// - Modal "¿Cómo funciona?": abrir, cerrar (botón, Escape, clic fuera),
//   gestión de foco y paginación en 3 páginas (anterior, siguiente, puntos y flechas).
// - Se abre desde el enlace del footer (#footerHowButton) y, si existe, desde #howButton.
// - Bloqueo del scroll y de los clics durante la introducción.
// - Informe tras cada compresión (llamado desde kong-engine.js vía GorillaTrust.onResult).
// Depende de uhoh-ah-ah.js (textos). Se carga después de kong-engine.js.
// =============================================================================

const GorillaTrust = (() => {
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let modal = null;
  let card = null;
  let openButton = null; // opcional
  let lastFocus = null;

  // Paginación del modal
  let pages = [];
  let dots = [];
  let prevBtn = null;
  let nextBtn = null;
  let counter = null;
  let currentPage = 1;

  function isOpen() {
    return Boolean(modal) && !modal.hidden;
  }

  // Muestra una página (1..N) y actualiza puntos, contador y botones
  function showPage(n) {
    if (!pages.length || !prevBtn || !nextBtn) return;
    const target = Math.min(Math.max(n, 1), pages.length);
    currentPage = target;

    pages.forEach((page) => {
      page.hidden = Number(page.dataset.page) !== target;
    });

    dots.forEach((dot) => {
      const active = Number(dot.dataset.goto) === target;
      dot.classList.toggle('is-active', active);
      if (active) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
    });

    prevBtn.disabled = target === 1;
    nextBtn.disabled = target === pages.length;
    if (counter) counter.textContent = `${target} / ${pages.length}`;

    // Si el botón que tenía el foco acaba de deshabilitarse, el foco pasa al otro
    if (document.activeElement && document.activeElement.disabled) {
      (target === 1 ? nextBtn : prevBtn).focus();
    }

    card.scrollTop = 0;
  }

  function open() {
    if (!modal || isOpen()) return;
    lastFocus = document.activeElement;
    showPage(1); // Siempre se abre en la primera página
    modal.hidden = false;
    card.classList.toggle('is-visible', !reduceMotion());
    if (openButton) openButton.setAttribute('aria-expanded', 'true');
    // Pequeño retraso para que el foco no caiga durante la animación de entrada
    setTimeout(() => card.focus({ preventScroll: true }), 0);
  }

  function close() {
    if (!modal || !isOpen()) return;
    modal.hidden = true;
    card.classList.remove('is-visible');
    if (openButton) openButton.setAttribute('aria-expanded', 'false');
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  // Elementos enfocables visibles dentro de la tarjeta (ignora páginas ocultas)
  function focusables() {
    return [...card.querySelectorAll('a[href], button:not([disabled])')]
      .filter((el) => !el.closest('[hidden]'));
  }

  // Mantiene el foco dentro del modal mientras está abierto
  function trapFocus(e) {
    if (e.key !== 'Tab') return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    // Mayús+Tab desde el primer elemento o desde la propia tarjeta va al último
    if (e.shiftKey && (active === first || active === card)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function initPager() {
    pages = [...card.querySelectorAll('.how-page')];
    dots = [...card.querySelectorAll('.how-dot')];
    prevBtn = document.getElementById('howPrev');
    nextBtn = document.getElementById('howNext');
    counter = document.getElementById('howCounter');
    if (!pages.length || !prevBtn || !nextBtn) return;

    prevBtn.addEventListener('click', () => showPage(currentPage - 1));
    nextBtn.addEventListener('click', () => showPage(currentPage + 1));
    dots.forEach((dot) => {
      dot.addEventListener('click', () => showPage(Number(dot.dataset.goto)));
    });

    showPage(1);
  }

  function initModal() {
    modal = document.getElementById('howModal');
    card = modal ? modal.querySelector('.how-card') : null;
    openButton = document.getElementById('howButton'); // puede no existir
    const closeButton = document.getElementById('howClose');
    if (!modal || !card) return;

    if (openButton) {
      openButton.addEventListener('click', open);
      openButton.setAttribute('aria-expanded', 'false');
    }
    if (closeButton) closeButton.addEventListener('click', close);

    // Clic en el fondo (fuera de la tarjeta) cierra
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });

    card.addEventListener('keydown', trapFocus);

    // Escape cierra; las flechas izquierda y derecha cambian de página
    document.addEventListener('keydown', (e) => {
      if (!isOpen()) return;
      if (e.key === 'Escape') {
        close();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        showPage(currentPage + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        showPage(currentPage - 1);
      }
    });

    initPager();
  }

  // Enlace "Cómo funciona" del footer: abre el mismo modal
  function bindFooterLink() {
    const footerBtn = document.getElementById('footerHowButton');
    if (footerBtn) footerBtn.addEventListener('click', open);
  }

  // Bloquea el scroll mientras dura la intro (5 s) y lo libera después
  function lockScrollDuringIntro() {
    const intro = document.getElementById('intro');
    if (!intro) return;

    document.body.style.overflow = 'hidden';

    const release = () => {
      document.body.style.overflow = '';
      intro.remove();
    };

    // La animación de la intro dura 5 s; se quita el overlay al terminar
    intro.addEventListener('animationend', (e) => {
      if (e.animationName === 'introOverlay') release();
    });

    // Respaldo por si la animación no se dispara
    setTimeout(release, 5200);
  }

  // Informe tras una compresión: se inserta en el modal de resultado visible
  function onResult(info) {
    // El modal de resultado puede estar en <body> (se mueve al crear la pestaña),
    // así que se busca el visible en todo el documento
    const resultCard = document.querySelector('.result-modal:not([hidden]) .result-card');
    if (!resultCard) return;

    let box = resultCard.querySelector('.report');
    if (!box) {
      box = document.createElement('div');
      box.className = 'report';
      const share = resultCard.querySelector('.share-block');
      resultCard.insertBefore(box, share || null);
    }

    const t = translations[currentLang] || translations.en;
    const fmt = (n) => (typeof formatBytes === 'function' ? formatBytes(n) : `${n} B`);
    const dims = info.width && info.height ? `${info.width} × ${info.height}` : '—';

    box.innerHTML = `
      <dl class="report-list">
        <div class="report-row"><dt>${t.reportFormat}</dt><dd>${info.inputFormat} → ${info.outputFormat}</dd></div>
        <div class="report-row"><dt>${t.reportDims}</dt><dd>${dims}</dd></div>
        <div class="report-row"><dt>${t.reportBefore}</dt><dd>${fmt(info.inputSize)}</dd></div>
        <div class="report-row"><dt>${t.reportAfter}</dt><dd>${fmt(info.outputSize)}</dd></div>
      </dl>
      <span class="report-badge">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        ${t.reportBadge}
      </span>
      <button type="button" class="report-link">${t.reportLink}</button>
    `;

    // El enlace abre el modal explicativo
    box.querySelector('.report-link').addEventListener('click', () => {
      open();
    });
  }

  function init() {
    initModal();
    bindFooterLink();
    lockScrollDuringIntro();
  }

  return { init, onResult, open, close };
})();

document.addEventListener('DOMContentLoaded', GorillaTrust.init);