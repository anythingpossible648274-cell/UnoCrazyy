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
    bolt: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h6l-1 8 11-12h-6l-1-8z"/></svg>`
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
