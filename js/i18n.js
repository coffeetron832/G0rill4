// =============================================================================
// GORILLA IMAGE COMPRESSOR · i18n.js
// Búsqueda de textos y mensajes que dependen del idioma (usa translations y
// currentLang de uhoh-ah-ah.js, y formatInfo de compress-core.js).
// Orden de carga: uhoh-ah-ah.js → compress-core.js → banana.js → i18n.js → tabs.js → kong-engine.js → trust.js
// =============================================================================

const i18n = (key) => (translations[currentLang] || translations.en)[key] || translations.en[key] || '';
const plainText = (text) => text.replace(/^[^\p{L}\p{N}¿¡]+/u, '').trim();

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