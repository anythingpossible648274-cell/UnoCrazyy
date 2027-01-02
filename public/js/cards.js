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
    cat: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#f59e0b" opacity="0.22"/><path d="M13 21l2-11 8 6h2l8-6 2 11c1.2 2.2 1.5 5 1.5 7.5 0 7.5-5.6 12.5-12.5 12.5S11.5 36 11.5 28.5c0-2.5.3-5.3 1.5-7.5z" fill="#fbbf24"/><path d="M15.8 18.5l1-6 4.5 3.6h-5.5zm16.4 0l-1-6-4.5 3.6h5.5z" fill="#f472b6"/><circle cx="19" cy="26" r="2" fill="#1f2937"/><circle cx="29" cy="26" r="2" fill="#1f2937"/><path d="M22.5 30l1.5 1.6 1.5-1.6z" fill="#ec4899"/><path d="M21 33.5c1.5 1.2 4.5 1.2 6 0" fill="none" stroke="#78350f" stroke-width="1.6" stroke-linecap="round"/><line x1="12" y1="29" x2="17" y2="29.5" stroke="#92400e" stroke-width="1.4" stroke-linecap="round"/><line x1="36" y1="29" x2="31" y2="29.5" stroke="#92400e" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    fox: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#ec4899" opacity="0.22"/><path d="M10 12l9 7h10l9-7-2 15c0 8-5.5 13-12 13s-12-5-12-13L10 12z" fill="#f97316"/><path d="M13 15l4 4h-4zm22 0l-4 4h4z" fill="#22d3ee"/><path d="M14 27l10 11 10-11-5 2-5-4-5 4z" fill="#fff7ed"/><path d="M15 22l5 2-5 1.5zm18 0l-5 2 5 1.5z" fill="#0f172a"/><line x1="16" y1="22.8" x2="19.5" y2="24" stroke="#22d3ee" stroke-width="1.4" stroke-linecap="round"/><line x1="32" y1="22.8" x2="28.5" y2="24" stroke="#f472b6" stroke-width="1.4" stroke-linecap="round"/><path d="M22 31l2 2 2-2z" fill="#0f172a"/></svg>`,
    panda: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#22c55e" opacity="0.2"/><circle cx="13" cy="14" r="5.5" fill="#18181b"/><circle cx="35" cy="14" r="5.5" fill="#18181b"/><circle cx="24" cy="26" r="14" fill="#f8fafc"/><rect x="12" y="20" width="10" height="7" rx="3" fill="#09090b"/><rect x="26" y="20" width="10" height="7" rx="3" fill="#09090b"/><rect x="21.5" y="22.5" width="5" height="2" fill="#09090b"/><line x1="14" y1="21.8" x2="18.5" y2="21.8" stroke="#38bdf8" stroke-width="1.3" stroke-linecap="round"/><line x1="28" y1="21.8" x2="32.5" y2="21.8" stroke="#38bdf8" stroke-width="1.3" stroke-linecap="round"/><ellipse cx="24" cy="30" rx="2.6" ry="1.8" fill="#18181b"/><path d="M21 33.5c2 1.6 4 1.6 6 0" fill="none" stroke="#18181b" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    ninja: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#6366f1" opacity="0.24"/><path d="M9 44c2-9 7-13 15-13s13 4 15 13" fill="#1e1b4b"/><circle cx="24" cy="22" r="12" fill="#0f172a"/><rect x="13" y="18" width="22" height="7" rx="3.5" fill="#fde68a"/><rect x="12" y="13" width="24" height="5" rx="2.5" fill="#ef4444"/><path d="M36 15l5 3-2 4-5-3z" fill="#dc2626"/><path d="M16 21l5 1-5 1.6zm16 0l-5 1 5 1.6z" fill="#0f172a"/><circle cx="19" cy="21.5" r="1.2" fill="#22d3ee"/><circle cx="29" cy="21.5" r="1.2" fill="#22d3ee"/></svg>`,
    alien: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#8b5cf6" opacity="0.25"/><line x1="17" y1="12" x2="12" y2="6" stroke="#4ade80" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="6" r="2.2" fill="#a855f7"/><line x1="31" y1="12" x2="36" y2="6" stroke="#4ade80" stroke-width="2" stroke-linecap="round"/><circle cx="36" cy="6" r="2.2" fill="#22d3ee"/><path d="M24 9c9.5 0 14 7.5 14 15 0 8.5-7 16-14 16S10 32.5 10 24c0-7.5 4.5-15 14-15z" fill="#4ade80"/><ellipse cx="18" cy="23.5" rx="4.2" ry="6" transform="rotate(-18 18 23.5)" fill="#0f172a"/><ellipse cx="30" cy="23.5" rx="4.2" ry="6" transform="rotate(18 30 23.5)" fill="#0f172a"/><circle cx="17" cy="21.5" r="1.3" fill="#fff"/><circle cx="29" cy="21.5" r="1.3" fill="#fff"/><path d="M20.5 33c2 1.4 5 1.4 7 0" fill="none" stroke="#14532d" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    lion: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#eab308" opacity="0.24"/><path d="M24 7l5 4 6-1 1 6 5 4-2 6 2 6-5 4-1 6-6-1-5 4-5-4-6 1-1-6-5-4 2-6-2-6 5-4 1-6 6 1z" fill="#b45309"/><circle cx="24" cy="26" r="10.5" fill="#fbbf24"/><path d="M16 14l4-5 4 4 4-4 4 5z" fill="#fde047" stroke="#b45309" stroke-width="1.2"/><circle cx="20" cy="25" r="1.7" fill="#1e1b18"/><circle cx="28" cy="25" r="1.7" fill="#1e1b18"/><path d="M22 28.5l2 2.2 2-2.2z" fill="#78350f"/><path d="M20.5 32c1.8 1.5 5.2 1.5 7 0" fill="none" stroke="#78350f" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    wolf: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#38bdf8" opacity="0.22"/><path d="M12 20l1-12 9 7h4l9-7 1 12 2 8c-1.5 7-7 12-14 12S11.5 35 10 28z" fill="#475569"/><path d="M14.5 17l.6-6 4.8 4zm19 0l-.6-6-4.8 4z" fill="#94a3b8"/><path d="M13 28l11 11 11-11-6 1-5-3-5 3z" fill="#e2e8f0"/><path d="M16 23l5 1.8-5 1.4zm16 0l-5 1.8 5 1.4z" fill="#38bdf8"/><path d="M22 30.5l2 2.2 2-2.2z" fill="#0f172a"/><path d="M20 34.2l4-1.2 4 1.2" fill="none" stroke="#0f172a" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    joker: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#a855f7" opacity="0.24"/><path d="M9 17c4-6 10-7 15-4 5-3 11-2 15 4l-6 4-9-3-9 3z" fill="#ef4444"/><path d="M15 21l9-5 9 5-4-8-5 2-5-2z" fill="#7c3aed"/><circle cx="9" cy="17" r="2.6" fill="#facc15"/><circle cx="39" cy="17" r="2.6" fill="#22c55e"/><circle cx="24" cy="27" r="10.5" fill="#f8fafc"/><path d="M17 24l4 1.5-2 2zm14 0l-4 1.5 2 2z" fill="#1e1b4b"/><circle cx="24" cy="28" r="2.4" fill="#ef4444"/><path d="M17.5 31c3 4 10 4 13 0" fill="none" stroke="#dc2626" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    pirate: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#dc2626" opacity="0.22"/><path d="M10 44c2-8 7-12 14-12s12 4 14 12" fill="#1e293b"/><circle cx="24" cy="24" r="11" fill="#f5cfa8"/><path d="M12 20c0-7 5-11 12-11s12 4 12 11z" fill="#dc2626"/><circle cx="24" cy="14" r="2.4" fill="#f8fafc"/><line x1="21" y1="16.5" x2="27" y2="12" stroke="#f8fafc" stroke-width="1.2"/><line x1="13" y1="22" x2="35" y2="26" stroke="#0f172a" stroke-width="2"/><circle cx="20" cy="24" r="3.4" fill="#0f172a"/><circle cx="29" cy="24" r="1.5" fill="#1e1b18"/><path d="M21 29.5c2 1.5 4.5 1.5 6.5 0" fill="none" stroke="#7c2d12" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    mecha: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#06b6d4" opacity="0.22"/><line x1="24" y1="6" x2="24" y2="12" stroke="#22d3ee" stroke-width="2.5"/><circle cx="24" cy="6" r="2.2" fill="#22d3ee"/><rect x="11" y="12" width="26" height="24" rx="7" fill="#334155" stroke="#94a3b8" stroke-width="1.8"/><rect x="15" y="18" width="18" height="8" rx="4" fill="#020617"/><circle cx="20" cy="22" r="2.5" fill="#22d3ee"/><circle cx="28" cy="22" r="2.5" fill="#22d3ee"/><rect x="18" y="30" width="12" height="2.4" rx="1.2" fill="#38bdf8"/><rect x="7" y="20" width="4" height="8" rx="2" fill="#64748b"/><rect x="37" y="20" width="4" height="8" rx="2" fill="#64748b"/></svg>`,
    dragon: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#0ea5e9" opacity="0.25"/><path d="M12 16L9 7l9 6zm24 0l3-9-9 6z" fill="#e0f2fe"/><path d="M24 11c8 0 13 6 13 14 0 9-6 15-13 15s-13-6-13-15c0-8 5-14 13-14z" fill="#0284c7"/><path d="M16 25l8 12 8-12-4 2-4-3-4 3z" fill="#bae6fd"/><path d="M15 21l6 2-6 1.5zm18 0l-6 2 6 1.5z" fill="#fde047"/><circle cx="21" cy="31" r="1.2" fill="#0c4a6e"/><circle cx="27" cy="31" r="1.2" fill="#0c4a6e"/><path d="M19 35l2-2 2 2 2-2 2 2" fill="none" stroke="#f8fafc" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    phoenix: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#f97316" opacity="0.25"/><path d="M24 6c4 6 3 10 0 12 4-3 9-2 11 4-5 0-7 2-8 5 4-1 8 2 9 7-6-1-9 2-12 8-3-6-6-9-12-8 1-5 5-8 9-7-1-3-3-5-8-5 2-6 7-7 11-4-3-2-4-6 0-12z" fill="#f97316"/><path d="M24 13c2.5 5 6 7 6 14 0 5-2.5 9-6 12-3.5-3-6-7-6-12 0-7 3.5-9 6-14z" fill="#facc15"/><path d="M21 25l3 5 3-5z" fill="#fffbeb"/><circle cx="20.5" cy="23" r="1.5" fill="#7c2d12"/><circle cx="27.5" cy="23" r="1.5" fill="#7c2d12"/></svg>`,
    ghost: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#94a3b8" opacity="0.22"/><path d="M12 24c0-8 5.2-14 12-14s12 6 12 14v14l-4-3-4 3-4-3-4 3-4-3-4 3z" fill="#f1f5f9"/><ellipse cx="19" cy="23" rx="2.3" ry="3.2" fill="#0f172a"/><ellipse cx="29" cy="23" rx="2.3" ry="3.2" fill="#0f172a"/><circle cx="19" cy="22" r="0.9" fill="#38bdf8"/><circle cx="29" cy="22" r="0.9" fill="#38bdf8"/><circle cx="15.5" cy="27" r="2" fill="#f472b6" opacity="0.45"/><circle cx="32.5" cy="27" r="2" fill="#f472b6" opacity="0.45"/><ellipse cx="24" cy="29.5" rx="2" ry="1.6" fill="#0f172a"/></svg>`,
    admin_sovereign: `<span class="avatar-admin-sovereign" aria-label="Frost Sovereign"><img src="/assets/admin-sovereign.jpg" alt="Frost Sovereign" draggable="false" /><span class="aas-ring"></span><span class="aas-arc"></span><i class="aas-spark s1"></i><i class="aas-spark s2"></i><i class="aas-spark s3"></i><i class="aas-spark s4"></i></span>`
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
