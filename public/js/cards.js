/**
 * UNO Royale — Tactile SVG Card & Avatar Renderer
 * Supports Classic, Flip (Light & Dark Sides), and Liar 3D Reveal Cards.
 */
(function () {
  const AVATAR_SVGS = {
    crown: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17l-1-9 5.5 4.2L12 5l4.5 7.2L22 8l-1 9H3zm0 2h18v2H3v-2z"/></svg>`,
    spade: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C9 6.2 4 9.2 4 13.4c0 2.5 1.9 4.3 4.3 4.3 1.2 0 2.3-.5 3.1-1.3-.3 1.8-1 3.4-2.4 4.6h6c-1.4-1.2-2.1-2.8-2.4-4.6.8.8 1.9 1.3 3.1 1.3 2.4 0 4.3-1.8 4.3-4.3C20 9.2 15 6.2 12 2z"/></svg>`,
    diamond: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L4 12l8 10 8-10L12 2z"/></svg>`,
    star: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.2L22 9.2l-5 4.9 1.2 6.9L12 17.7 5.8 21 7 14.1l-5-4.9 7.1-1L12 2z"/></svg>`,
    flame: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.2 2s4.8 3.6 4.8 8.7c0 1.4-.4 2.7-1.1 3.8.5-.4 1-.9 1.3-1.6.7 1.1 1 2.4.8 3.8-.5 3.1-3.3 5.3-6.5 5.3-3.6 0-6.5-2.8-6.5-6.4 0-3 1.9-5.3 3.7-7.1-.2 1.2.1 2.4.9 3.1-.1-3.2 1.3-6.9 2.6-9.6z"/></svg>`,
    heart: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-9.4-9C1.1 8.5 3.2 5 6.8 5c2 0 3.7 1.1 5.2 2.9C13.5 6.1 15.2 5 17.2 5c3.6 0 5.7 3.5 4.2 7-1.9 4.4-9.4 9-9.4 9z"/></svg>`,
    moon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.4 14.5A8.5 8.5 0 019.5 3.6a8.5 8.5 0 1010.9 10.9z"/></svg>`,
    bolt: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h6l-1 8 11-12h-6l-1-8z"/></svg>`,
    boy: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#3b82f6" opacity="0.22"/><path d="M11 44c1.5-8 6.5-12 13-12s11.5 4 13 12" fill="#2563eb"/><circle cx="24" cy="21" r="10.5" fill="#fde0c5"/><path d="M13.5 19c1-7 6-10 10.5-10 5 0 9.5 3.2 10.5 10-2.5-2.5-5.5-3.8-8.5-3.8-2.6 0-5.2 1.2-7.5 2.5-2-1-3.6-0.5-5 1.3z" fill="#2c1b12"/><path d="M14 14c2-4 6-6 10-6 5 0 9.5 2.5 10.5 7l-15 1c-2.2 0-4.2-.8-5.5-2z" fill="#ef4444"/><circle cx="20" cy="22" r="1.5" fill="#1e1b18"/><circle cx="28" cy="22" r="1.5" fill="#1e1b18"/><path d="M20.5 26.5c2 1.8 5 1.8 7 0" fill="none" stroke="#b45309" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    girl: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#ec4899" opacity="0.22"/><circle cx="11" cy="18" r="5" fill="#5b2c1d"/><circle cx="37" cy="18" r="5" fill="#5b2c1d"/><path d="M11 44c1.5-8 6.5-12 13-12s11.5 4 13 12" fill="#db2777"/><circle cx="24" cy="22" r="10.5" fill="#fde2cc"/><path d="M13 21c0-8 4.8-12 11-12s11 4 11 12c-3-4.2-6.5-5.8-11-5.8S16 16.8 13 21z" fill="#5b2c1d"/><circle cx="20" cy="23" r="1.5" fill="#1e1b18"/><circle cx="28" cy="23" r="1.5" fill="#1e1b18"/><circle cx="17.2" cy="25.5" r="1.6" fill="#f472b6" opacity="0.55"/><circle cx="30.8" cy="25.5" r="1.6" fill="#f472b6" opacity="0.55"/><path d="M20.8 27.2c2 1.7 4.4 1.7 6.4 0" fill="none" stroke="#be185d" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    man: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#10b981" opacity="0.2"/><path d="M10 44c1.8-8.5 7-12.5 14-12.5s12.2 4 14 12.5" fill="#0f766e"/><path d="M21 31.5l3 5 3-5" fill="#f8fafc"/><circle cx="24" cy="21" r="10.5" fill="#e8be9e"/><path d="M13.5 18.5c0-6.5 4.8-10.5 10.5-10.5s10.5 4 10.5 10.5c-2.8-2.2-6.5-3.2-10.5-3.2s-7.7 1-10.5 3.2z" fill="#1f2937"/><path d="M16.5 24.5c1.5 4.5 4.2 6.8 7.5 6.8s6-2.3 7.5-6.8c-1.8 2-4.4 3-7.5 3s-5.7-1-7.5-3z" fill="#374151"/><circle cx="20" cy="21.5" r="1.5" fill="#111827"/><circle cx="28" cy="21.5" r="1.5" fill="#111827"/><path d="M21 26.2c2 1.1 4 1.1 6 0" fill="none" stroke="#fde68a" stroke-width="1.3" stroke-linecap="round"/></svg>`,
    woman: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#a855f7" opacity="0.22"/><path d="M12 20c0-8 5.2-12.5 12-12.5S36 12 36 20v12c-3 2-6 3-12 3s-9-1-12-3V20z" fill="#3b1d5e"/><path d="M10.5 44c1.6-8 6.8-12 13.5-12s11.9 4 13.5 12" fill="#7c3aed"/><circle cx="24" cy="21.5" r="10" fill="#f6d2b6"/><path d="M14.5 19c2-4 5.5-6 9.5-6s7.5 2 9.5 6c-3-2-6.2-3-9.5-3s-6.5 1-9.5 3z" fill="#3b1d5e"/><circle cx="20" cy="22.5" r="1.5" fill="#1e1b18"/><circle cx="28" cy="22.5" r="1.5" fill="#1e1b18"/><path d="M20.8 26.8c2 1.6 4.4 1.6 6.4 0" fill="none" stroke="#be123c" stroke-width="1.8" stroke-linecap="round"/><circle cx="14" cy="25" r="1.3" fill="#fbbf24"/><circle cx="34" cy="25" r="1.3" fill="#fbbf24"/></svg>`,
    cat: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#f59e0b" opacity="0.22"/><path d="M13 21l2-11 8 6h2l8-6 2 11c1.2 2.2 1.5 5 1.5 7.5 0 7.5-5.6 12.5-12.5 12.5S11.5 36 11.5 28.5c0-2.5.3-5.3 1.5-7.5z" fill="#fbbf24"/><path d="M15.8 18.5l1-6 4.5 3.6h-5.5zm16.4 0l-1-6-4.5 3.6h5.5z" fill="#f472b6"/><circle cx="19" cy="26" r="2" fill="#1f2937"/><circle cx="29" cy="26" r="2" fill="#1f2937"/><path d="M22.5 30l1.5 1.6 1.5-1.6z" fill="#ec4899"/><path d="M21 33.5c1.5 1.2 4.5 1.2 6 0" fill="none" stroke="#78350f" stroke-width="1.6" stroke-linecap="round"/><line x1="12" y1="29" x2="17" y2="29.5" stroke="#92400e" stroke-width="1.4" stroke-linecap="round"/><line x1="36" y1="29" x2="31" y2="29.5" stroke="#92400e" stroke-width="1.4" stroke-linecap="round"/></svg>`
  };

  function skipSvg(size = 'center') {
    return `<svg class="card-icon card-icon-${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round">
      <circle cx="32" cy="32" r="22"></circle>
      <line x1="17" y1="47" x2="47" y2="17"></line>
    </svg>`;
  }

  function skipAllSvg(size = 'center') {
    return `<svg class="card-icon card-icon-${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round">
      <circle cx="32" cy="32" r="24"></circle>
      <circle cx="32" cy="32" r="13"></circle>
      <line x1="14" y1="50" x2="50" y2="14"></line>
    </svg>`;
  }

  function reverseSvg(size = 'center') {
    return `<svg class="card-icon card-icon-${size}" viewBox="0 0 64 64" fill="currentColor">
      <path d="M18 22h23v-7l13 11.5L41 38v-7H18a4 4 0 010-9z"></path>
      <path d="M46 42H23v7L10 37.5 23 26v7h23a4 4 0 010 9z"></path>
    </svg>`;
  }

  function flipSvg(size = 'center') {
    return `<svg class="card-icon card-icon-${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M16 26c3-10 12-16 22-14 7 1 12 6 15 12"></path>
      <polyline points="54 14 54 25 43 25"></polyline>
      <path d="M48 38c-3 10-12 16-22 14-7-1-12-6-15-12"></path>
      <polyline points="10 50 10 39 21 39"></polyline>
    </svg>`;
  }

  function drawStackCenterSvg(label, cardCount = 2) {
    if (cardCount === 1) {
      return `<div class="card-draw2-stack"><span class="mini-card mini-card-single"></span><span class="draw2-label">${label}</span></div>`;
    }
    return `<div class="card-draw2-stack">
      <span class="mini-card mini-card-back"></span>
      <span class="mini-card mini-card-front"></span>
      <span class="draw2-label">${label}</span>
    </div>`;
  }

  function wildJewelSvg(isDark = false) {
    const colors = isDark
      ? ['#fb923c', '#14b8a6', '#a855f7', '#ec4899']
      : ['#f9b625', '#1ea857', '#2575e8', '#e53935'];
    return `<svg class="card-wild-wheel" viewBox="0 0 80 80">
      <path d="M40 40 L40 4 A36 36 0 0 1 76 40 Z" fill="${colors[0]}"/>
      <path d="M40 40 L76 40 A36 36 0 0 1 40 76 Z" fill="${colors[1]}"/>
      <path d="M40 40 L40 76 A36 36 0 0 1 4 40 Z" fill="${colors[2]}"/>
      <path d="M40 40 L4 40 A36 36 0 0 1 40 4 Z" fill="${colors[3]}"/>
      <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="3.5"/>
    </svg>`;
  }

  function wildFanCenterSvg(label = '+4', isDark = false) {
    const cls = isDark
      ? ['w4-purple', 'w4-teal', 'w4-orange', 'w4-pink']
      : ['w4-blue', 'w4-green', 'w4-yellow', 'w4-red'];
    return `<div class="card-wild4-fan">
      <span class="w4c ${cls[0]}"></span>
      <span class="w4c ${cls[1]}"></span>
      <span class="w4c ${cls[2]}"></span>
      <span class="w4c ${cls[3]}"></span>
      <span class="w4-text">${label}</span>
    </div>`;
  }

  function isWildCard(card) {
    return ['wild', 'wild4', 'wild2', 'wild_color'].includes(card.value) || card.color === 'wild';
  }

  function getCornerLabel(card) {
    if (card.value === 'draw1') return '+1';
    if (card.value === 'draw2') return '+2';
    if (card.value === 'draw5') return '+5';
    if (card.value === 'wild2') return '+2';
    if (card.value === 'wild4') return '+4';
    if (card.value === 'wild_color') return '✦';
    if (card.value === 'wild') return 'W';
    if (card.value === 'skip') return skipSvg('corner');
    if (card.value === 'skip_all') return skipAllSvg('corner');
    if (card.value === 'reverse') return reverseSvg('corner');
    if (card.value === 'flip') return flipSvg('corner');
    return card.value;
  }

  function getCenterGraphic(card) {
    const isDark = card.side === 'dark';
    if (card.value === 'skip') return skipSvg('center');
    if (card.value === 'skip_all') return skipAllSvg('center');
    if (card.value === 'reverse') return reverseSvg('center');
    if (card.value === 'flip') return flipSvg('center');
    if (card.value === 'draw1') return drawStackCenterSvg('+1', 1);
    if (card.value === 'draw2') return drawStackCenterSvg('+2', 2);
    if (card.value === 'draw5') return drawStackCenterSvg('+5', 2);
    if (card.value === 'wild') return wildJewelSvg(isDark);
    if (card.value === 'wild2') return wildFanCenterSvg('+2', false);
    if (card.value === 'wild4') return wildFanCenterSvg('+4', false);
    if (card.value === 'wild_color') return wildFanCenterSvg('CLR', true);
    return `<span class="card-number">${card.value}</span>`;
  }

  function renderCardHTML(card, opts = {}) {
    if (!card) return '';
    const classes = ['uno-card'];
    const colorClass = isWildCard(card) ? 'wild' : card.color;
    const isDark = card.side === 'dark';
    classes.push(`card-${colorClass}`);
    if (isDark) classes.push('is-dark-side');
    if (opts.size) classes.push(`size-${opts.size}`);
    if (opts.playable) classes.push('is-playable');
    if (opts.unplayable) classes.push('is-unplayable');
    if (opts.justDrawn) classes.push('is-just-drawn');
    if (opts.selected) classes.push('is-selected');
    if (opts.extraClass) classes.push(opts.extraClass);

    const corner = getCornerLabel(card);
    const center = getCenterGraphic(card);
    const dataAttrs = [
      `data-uid="${card.uid || ''}"`,
      `data-color="${colorClass}"`,
      `data-value="${card.value}"`,
      `data-side="${card.side || 'light'}"`
    ].join(' ');

    const tag = opts.interactive ? 'button' : 'div';
    const typeAttr = opts.interactive ? 'type="button"' : '';
    const labelMap = {
      skip: 'Skip',
      skip_all: 'Skip Everyone',
      reverse: 'Reverse',
      draw1: 'Draw One',
      draw2: 'Draw Two',
      draw5: 'Draw Five',
      flip: 'Flip',
      wild: 'Wild',
      wild2: 'Wild Draw Two',
      wild4: 'Wild Draw Four',
      wild_color: 'Wild Draw Color'
    };
    const aria = opts.interactive
      ? `aria-label="${colorClass === 'wild' ? '' : colorClass + ' '}${labelMap[card.value] || card.value}"`
      : '';

    return `<${tag} ${typeAttr} class="${classes.join(' ')}" ${dataAttrs} ${aria}>
      <span class="card-face">
        <span class="card-corner card-corner-tl">${corner}</span>
        <span class="card-oval">
          <span class="card-center">${center}</span>
        </span>
        <span class="card-corner card-corner-br">${corner}</span>
        <span class="card-sheen"></span>
      </span>
    </${tag}>`;
  }

  function renderCardBackHTML(size = 'md', side = 'light') {
    const darkCls = side === 'dark' ? 'is-dark-back' : '';
    const label = side === 'dark' ? 'FLIP' : 'UNO';
    return `<div class="uno-card card-back ${darkCls} size-${size}">
      <span class="card-face">
        <span class="card-back-inner">
          <span class="card-back-oval">
            <span class="card-back-logo">${label}</span>
          </span>
        </span>
        <span class="card-sheen"></span>
      </span>
    </div>`;
  }

  function renderRevealCardHTML(card, size = 'md', matchClass = '') {
    return `<div class="reveal-card-3d size-${size} ${matchClass}">
      <div class="reveal-card-inner">
        <div class="reveal-face reveal-back">${renderCardBackHTML(size)}</div>
        <div class="reveal-face reveal-front">${renderCardHTML(card, { size })}</div>
      </div>
    </div>`;
  }

  function renderAvatarSVG(name = 'crown') {
    return AVATAR_SVGS[name] || AVATAR_SVGS.crown;
  }

  window.UnoCards = {
    AVATAR_KEYS: Object.keys(AVATAR_SVGS),
    renderCardHTML,
    renderCardBackHTML,
    renderRevealCardHTML,
    renderAvatarSVG
  };
})();
