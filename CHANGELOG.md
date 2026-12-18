# 2.3.0 (2026-12-17)
- Added: new footer with links, source code, issue reporting, social links and legal notices, translated into the seven interface languages.
- Changed: the "How it works" entry point moved from the top corner to a link in the footer, with a soft pulse every 4 seconds.
- Fix: the report now shows the image dimensions instead of a dash.
- Fix: the processing status ("Compressing…") is shown during compression, in the selected language.
- Fix: the footer is inert while a result dialog is open, so it cannot receive clicks or focus.
- Fix: Shift+Tab no longer moves focus out of the "How it works" dialog.
- Internal: code split into `compress-core.js`, `banana.js`, `i18n.js`, `tabs.js` and `trust.js`; `footer.css` added; sticky footer removed.

# 2.2.2 (2026-12-12)
- Fix: the intro overlay now blocks clicks, touch and scroll while it plays, so the upload area underneath no longer responds.
- Fix: the "How it works" dialog and the top controls are adjusted for phones (spacing, touch targets and text wrapping).
- Fix: the header and drop zone spacing is adjusted on small screens.

# 2.2.1 (2026-12-11)
- Fix: the download button in the result dialog now shows its label in the selected language (it always showed "Download").

# 2.2.0 (2026-12-11)
- "How it works" moved to a modal opened from a button next to the theme toggle. The modal closes with the button, Escape or a click outside, and returns focus to the button.

# 2.1.0 (2026-12-10)
- Added "How it works" section with animated icons that explain the compression process step by step.
- Added technical details and acknowledgements sections, crediting the open-source libraries used.
- Internal: new `trust.css` and `trust.js` files for the trust section and animations; icon animations use CSS only.
- Texts added in seven languages for the new sections.

# 2.0.0 (2026-12-03)
- Breaking: the tool now compresses images only. PDF, MP3, WAV, JSON, CSV, TXT and SVG are no longer accepted.
- Initial language is detected from the browser and the user's choice is remembered.
- Internal: code reduced to two own files (`kong-engine.js` and `uhoh-ah-ah.js`) plus `image-worker.js`. Unused libraries removed (pdf.js, pdf-lib, lamejs, jszip, FFmpeg).
- Content security policy is stricter.

# 1.4.2 (2026-11-26)
- Video removed: MP4 and WEBM files are no longer accepted, since the in-browser video engine (FFmpeg) was not reliable.
- FFmpeg is no longer loaded by the page, so `unpkg.com` is no longer needed for video, and the content security policy is stricter.

## 1.4.1 (11/25/2026)
- Fix: Video compression was not working due to the Content Security Policy (CSP), which was blocking the loading of the FFmpeg core.
- The FFmpeg core is loaded from unpkg.com.

# 1.4.0 (2026-11-25)
- Compression level selector with per-file analysis (only levels that reduce file size).
- PNG compression in Web Worker with SHA-384 verification of the libraries.
- Limits on video size (60 MB) and image pixel count, plus specific error messages.
- Percentage ring and final size displayed in the results.
- Share on WhatsApp, X, Facebook, LinkedIn, and copy link.
- Interface translated into 7 languages and privacy notice.
- SRI hashes and Content Security Policy.