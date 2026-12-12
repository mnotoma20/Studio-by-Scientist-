/* ============================================================================
 * Moving glow backgrounds (Aurora, Violet, Rose, Midnight Blue)
 * ----------------------------------------------------------------------------
 * Drawn live instead of from a picture: soft coloured lights drift slowly over
 * a dark base. A theme stores a short reference ('glow:aurora') in
 * background_url, so it syncs through the cloud and works on any computer
 * with no file to copy.
 *
 * Loaded with <script src="glowBackground.js"> in control.html and
 * display.html. Exposes window.StudioGlow:
 *   StudioGlow.isRef(v)            -> true for 'glow:<key>'
 *   StudioGlow.keyOf(v)            -> 'aurora' or null
 *   StudioGlow.mount(host, key)    -> puts the moving layer inside host (replaces any old one)
 *   StudioGlow.unmount(host)
 *
 * Only transform is animated, so the graphics card does the work and the
 * computer stays cool during a long service.
 * ========================================================================== */
(function () {
  'use strict';

  // Each light: colour, centre (x, y in % of the screen), size (w, h in %), which drift path, seconds per sweep.
  const GLOWS = {
    aurora: {
      base: 'linear-gradient(180deg, #120a2e, #07051a)',
      lights: [
        { c: 'rgba(139,92,246,0.62)', x: 82, y: 14, w: 98, h: 102, path: 'a', s: 13 },
        { c: 'rgba(236,72,153,0.42)', x: 12, y: 96, w: 86, h: 94, path: 'b', s: 16 },
        { c: 'rgba(56,189,248,0.16)', x: 45, y: 55, w: 66, h: 74, path: 'c', s: 20 },
      ],
    },
    violet: {
      base: 'linear-gradient(160deg, #23124d, #0b0820)',
      lights: [
        { c: 'rgba(139,92,246,0.78)', x: 80, y: 10, w: 102, h: 107, path: 'a', s: 13 },
        { c: 'rgba(192,132,252,0.30)', x: 15, y: 85, w: 78, h: 90, path: 'b', s: 17 },
      ],
    },
    rose: {
      base: 'linear-gradient(160deg, #2a0f3a, #0b0820)',
      lights: [
        { c: 'rgba(236,72,153,0.64)', x: 20, y: 10, w: 102, h: 107, path: 'b', s: 13 },
        { c: 'rgba(139,92,246,0.30)', x: 85, y: 88, w: 82, h: 90, path: 'a', s: 18 },
      ],
    },
    midnight: {
      base: 'linear-gradient(160deg, #0f1c45, #0b0820)',
      lights: [
        { c: 'rgba(56,189,248,0.52)', x: 80, y: 90, w: 102, h: 107, path: 'c', s: 13 },
        { c: 'rgba(99,102,241,0.34)', x: 15, y: 15, w: 82, h: 90, path: 'a', s: 18 },
      ],
    },
  };

  const CSS = `
    .sg-glow { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
    .sg-light { position:absolute; border-radius:50%; will-change:transform;
      animation-timing-function:ease-in-out; animation-iteration-count:infinite; animation-direction:alternate; }
    .sg-grain { position:absolute; inset:0; opacity:0.05; mix-blend-mode:overlay; background-repeat:repeat; }
    @keyframes sg-a { 0% { transform:translate(0,0) scale(1); } 33% { transform:translate(-22%,14%) scale(1.18); }
                      66% { transform:translate(-8%,28%) scale(0.9); } 100% { transform:translate(-30%,4%) scale(1.08); } }
    @keyframes sg-b { 0% { transform:translate(0,0) scale(1); } 33% { transform:translate(24%,-16%) scale(1.15); }
                      66% { transform:translate(36%,-4%) scale(0.92); } 100% { transform:translate(10%,-26%) scale(1.1); } }
    @keyframes sg-c { 0% { transform:translate(0,0) scale(0.95); } 33% { transform:translate(-20%,-18%) scale(1.2); }
                      66% { transform:translate(18%,-10%) scale(1); } 100% { transform:translate(6%,16%) scale(1.15); } }
  `;

  let grainUrl = null;
  function grain() {
    // A faint grain stops the gradients showing bands on projectors.
    if (grainUrl !== null) return grainUrl;
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 192;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(192, 192);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      grainUrl = cv.toDataURL('image/png');
    } catch (_) { grainUrl = ''; }
    return grainUrl;
  }

  function injectCss() {
    if (document.getElementById('sgGlowCss')) return;
    const st = document.createElement('style');
    st.id = 'sgGlowCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  const isRef = (v) => typeof v === 'string' && /^glow:[a-z]+$/.test(v) && !!GLOWS[v.slice(5)];
  const keyOf = (v) => (isRef(v) ? v.slice(5) : null);

  function unmount(host) {
    if (!host) return;
    host.querySelectorAll(':scope > .sg-glow').forEach((el) => el.remove());
  }

  function mount(host, key, opts) {
    const g = GLOWS[key];
    if (!host || !g) return null;
    injectCss();
    const old = host.querySelector(':scope > .sg-glow');
    if (old && old.dataset.key === key) return old;   // already showing: don't restart the motion
    unmount(host);

    const layer = document.createElement('div');
    layer.className = 'sg-glow';
    layer.dataset.key = key;
    layer.style.background = g.base;
    if (opts && opts.zIndex != null) layer.style.zIndex = String(opts.zIndex);
    if (opts && opts.fixed) layer.style.position = 'fixed';

    g.lights.forEach((l, i) => {
      const d = document.createElement('div');
      d.className = 'sg-light';
      d.style.left = (l.x - l.w / 2) + '%';
      d.style.top = (l.y - l.h / 2) + '%';
      d.style.width = l.w + '%';
      d.style.height = l.h + '%';
      d.style.background = `radial-gradient(closest-side, ${l.c}, rgba(0,0,0,0))`;
      d.style.animationName = 'sg-' + l.path;
      d.style.animationDuration = l.s + 's';
      d.style.animationDelay = (-i * 4) + 's';   // lights start mid-path, so it never opens still
      layer.appendChild(d);
    });

    const gu = grain();
    if (gu) {
      const gr = document.createElement('div');
      gr.className = 'sg-grain';
      gr.style.backgroundImage = `url(${gu})`;
      layer.appendChild(gr);
    }

    host.insertBefore(layer, host.firstChild);
    return layer;
  }

  window.StudioGlow = { GLOWS, isRef, keyOf, mount, unmount };
})();
