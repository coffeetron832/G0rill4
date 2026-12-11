// =============================================================================
// CONFIANZA / TRUST · trust.js
// - Revelado de la sección "¿Cómo funciona?" al entrar en pantalla (activa las
//   animaciones de iconos una vez).
// - Informe tras cada compresión (llamado desde kong-engine.js vía GorillaTrust.onResult).
// Depende de uhoh-ah-ah.js (textos). Se carga después de kong-engine.js.
// =============================================================================

const GorillaTrust = (() => {

  // Activa las animaciones de los iconos cuando la sección entra en pantalla (una vez)
  function initRevealOnScroll() {
    const section = document.getElementById('howItWorks');
    if (!section) return;

    if (!('IntersectionObserver' in window)) {
      section.classList.add('is-visible');
      return;
    }

    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        section.classList.add('is-visible');
        io.disconnect();
      }
    }, { threshold: 0.3 });

    io.observe(section);
  }

  // Informe tras una compresión: se inserta en el modal de resultado visible
  function onResult(info) {
    const card = document.querySelector('.tab-panel:not([hidden]) .result-card');
    if (!card) return;

    let box = card.querySelector('.report');
    if (!box) {
      box = document.createElement('div');
      box.className = 'report';
      const share = card.querySelector('.share-block');
      card.insertBefore(box, share || null);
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

    box.querySelector('.report-link').addEventListener('click', () => {
      const section = document.getElementById('howItWorks');
      if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function init() {
    initRevealOnScroll();
  }

  return { init, onResult };
})();

document.addEventListener('DOMContentLoaded', GorillaTrust.init);