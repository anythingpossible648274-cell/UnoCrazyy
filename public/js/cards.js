/**
 * UNO Royale — Tactile SVG Card & Avatar Renderer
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

  function reverseSvg(size = 'center') {
    return `<svg class="card-icon card-icon-${size}" viewBox="0 0 64 64" fill="currentColor">
      <path d="M18 22h23v-7l13 11.5L41 38v-7H18a4 4 0 010-9z"></path>
      <path d="M46 42H23v7L10 37.5 23 26v7h23a4 4 0 010 9z"></path>
    </svg>`;
  }

  function draw2CenterSvg() {
    return `<div class="card-draw2-stack">
      <span class="mini-card mini-card-back"></span>
      <span class="mini-card mini-card-front"></span>
      <span class="draw2-label">+2</span>
    </div>`;
  }

  function wildJewelSvg() {
    return `<svg class="card-wild-wheel" viewBox="0 0 80 80">
      <path d="M40 40 L40 4 A36 36 0 0 1 76 40 Z" fill="#f9b625"/>
      <path d="M40 40 L76 40 A36 36 0 0 1 40 76 Z" fill="#1ea857"/>
      <path d="M40 40 L40 76 A36 36 0 0 1 4 40 Z" fill="#2575e8"/>
      <path d="M40 40 L4 40 A36 36 0 0 1 40 4 Z" fill="#e53935"/>
      <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="3.5"/>
    </svg>`;
  }

  function wild4CenterSvg() {
    return `<div class="card-wild4-fan">
      <span class="w4c w4-blue"></span>
      <span class="w4c w4-green"></span>
      <span class="w4c w4-yellow"></span>
      <span class="w4c w4-red"></span>
      <span class="w4-text">+4</span>
    </div>`;
  }

  function getCornerLabel(card) {
    if (card.value === 'draw2') return '+2';
    if (card.value === 'wild4') return '+4';
    if (card.value === 'wild') return 'W';
    if (card.value === 'skip') return skipSvg('corner');
    if (card.value === 'reverse') return reverseSvg('corner');
    return card.value;
  }

  function getCenterGraphic(card) {
    if (card.value === 'skip') return skipSvg('center');
    if (card.value === 'reverse') return reverseSvg('center');
    if (card.value === 'draw2') return draw2CenterSvg();
    if (card.value === 'wild') return wildJewelSvg();
    if (card.value === 'wild4') return wild4CenterSvg();
    return `<span class="card-number">${card.value}</span>`;
  }

  function renderCardHTML(card, opts = {}) {
    if (!card) return '';
    const classes = ['uno-card'];
    const colorClass = card.value === 'wild' || card.value === 'wild4' ? 'wild' : card.color;
    classes.push(`card-${colorClass}`);
    if (opts.size) classes.push(`size-${opts.size}`);
    if (opts.playable) classes.push('is-playable');
    if (opts.unplayable) classes.push('is-unplayable');
    if (opts.justDrawn) classes.push('is-just-drawn');
    if (opts.extraClass) classes.push(opts.extraClass);

    const corner = getCornerLabel(card);
    const center = getCenterGraphic(card);
    const dataAttrs = [
      `data-uid="${card.uid || ''}"`,
      `data-color="${colorClass}"`,
      `data-value="${card.value}"`
    ].join(' ');

    const tag = opts.interactive ? 'button' : 'div';
    const typeAttr = opts.interactive ? 'type="button"' : '';
    const labelMap = {
      skip: 'Skip',
      reverse: 'Reverse',
      draw2: 'Draw Two',
      wild: 'Wild',
      wild4: 'Wild Draw Four'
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

  function renderCardBackHTML(size = 'md') {
    return `<div class="uno-card card-back size-${size}">
      <span class="card-face">
        <span class="card-back-inner">
          <span class="card-back-oval">
            <span class="card-back-logo">UNO</span>
          </span>
        </span>
        <span class="card-sheen"></span>
      </span>
    </div>`;
  }

  function renderAvatarSVG(name = 'crown') {
    return AVATAR_SVGS[name] || AVATAR_SVGS.crown;
  }

  window.UnoCards = {
    AVATAR_KEYS: Object.keys(AVATAR_SVGS),
    renderCardHTML,
    renderCardBackHTML,
    renderAvatarSVG
  };
})();
