/**
 * UNO Royale — Account, Economy, Store, Inventory, Social, Leaderboard & Admin UI Controller
 */
(function () {
  const SESSION_KEY = 'uno_session_token';
  const GUEST_KEY = 'uno_guest_mode';

  const state = {
    token: null,
    isGuest: false,
    profile: null,
    store: { items: [], rewards: [], missions: [], activeEvent: null, announcement: null, levelUnlocks: [], rankTiers: [] },
    friends: { friends: [], incoming: [], outgoing: [], recentlyPlayed: [], blocked: [] },
    searchResults: [],
    leaderboard: [],
    lbCat: 'global',
    storeCat: 'all',
    invCat: 'all',
    profTab: 'overview',
    frTab: 'list',
    admTab: 'stats',
    adminData: null,
    pendingInvite: null
  };

  let sendFn = () => {};
  let toastFn = () => {};
  let joinRoomFn = () => {};
  let getCurrentRoomCodeFn = () => null;
  let onAuthChangeFn = () => {};
  let authModalShownOnce = false;

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function isVipName(name) {
    return String(name || '').trim().toLowerCase() === 'naahnotmedude';
  }

  function formatNameHTML(name) {
    const safe = esc(name || 'Player');
    if (isVipName(name)) {
      return `<span class="vip-name-wrap is-inline"><span class="vip-name-text" data-text="${safe}">${safe}</span><i class="vip-sparkle s1" aria-hidden="true"></i><i class="vip-sparkle s2" aria-hidden="true"></i><i class="vip-sparkle s3" aria-hidden="true"></i></span>`;
    }
    return safe;
  }

  function applyStorePayload(store) {
    if (!store) return;
    if (Array.isArray(store)) {
      state.store.items = store;
    } else if (typeof store === 'object') {
      state.store = { ...state.store, ...store };
    }
  }

  function avatarKeyFromItem(itemId) {
    if (!itemId) return 'boy';
    const found = (state.store.items || []).find((i) => i.id === itemId);
    if (found && found.avatarKey) return found.avatarKey;
    return String(itemId).replace(/^avatar_/, '') || 'boy';
  }

  function hasEntered() {
    return Boolean(state.profile || state.isGuest);
  }

  function syncAuthCloseButton() {
    const closeBtn = $('btn-close-auth');
    if (closeBtn) {
      closeBtn.classList.toggle('hidden', !hasEntered());
    }
  }

  function openModal(id) {
    if (id === 'modal-auth') syncAuthCloseButton();
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    if (id === 'modal-auth' && !hasEntered()) {
      syncAuthCloseButton();
      return;
    }
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function setAuthError(formType, msg) {
    const idMap = { signup: 'auth-signup-error', guest: 'auth-guest-error', login: 'auth-login-error' };
    const el = $(idMap[formType] || 'auth-login-error');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
    } else {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  }

  function switchTab(containerId, activeBtnAttr, value) {
    const c = $(containerId);
    if (!c) return;
    c.querySelectorAll('.hub-tab').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute(activeBtnAttr) === value);
    });
  }

  function applyCosmeticsToShell() {
    const shell = $('app');
    if (!shell) return;
    const eq = (state.profile && state.profile.cosmetics) || {};
    shell.setAttribute('data-theme', eq.lobbyThemeClass || '');
    shell.setAttribute('data-card-skin', eq.cardSkinClass || '');
  }

  function updateAccountHUD() {
    const p = state.profile;
    const nameEl = $('acct-display-name');
    const titleEl = $('acct-title-tag');
    const lvlEl = $('acct-level-label');
    const xpTrack = $('acct-xp-track');
    const xpFill = $('acct-xp-fill');
    const coinsEl = $('acct-coins-value');
    const lobbyCoinsEl = $('lobby-coins-value');
    const lobbyCoinsPill = $('lobby-coins-pill');
    const lobbyInviteBtn = $('btn-lobby-invite');
    const storeCoinsEl = $('store-coins-val');
    const avatarWrap = $('acct-avatar-wrap');
    const adminBtn = $('btn-open-admin');
    const authBtn = $('btn-open-auth');
    const reqBadge = $('friends-req-badge');
    const signedInBar = $('auth-signed-in-bar');
    const currentLabel = $('auth-current-label');

    if (p) {
      if (nameEl) nameEl.innerHTML = formatNameHTML(p.username);
      if (titleEl) {
        const title = p.cosmetics && p.cosmetics.titleText;
        if (title) {
          titleEl.textContent = title;
          titleEl.classList.remove('hidden');
        } else {
          titleEl.classList.add('hidden');
        }
      }
      const rankLabel = p.rank && typeof p.rank === 'object' ? p.rank.name : (p.rank || 'Rookie');
      if (lvlEl) lvlEl.textContent = `Lv ${p.level} · ${rankLabel}`;
      if (xpTrack && xpFill) {
        xpTrack.classList.remove('hidden');
        const pct = typeof p.progressPct === 'number'
          ? Math.min(100, Math.max(0, p.progressPct))
          : (p.nextLevelXp ? Math.min(100, Math.round(((p.currentXp || p.xpIntoLevel || 0) / p.nextLevelXp) * 100)) : 100);
        xpFill.style.width = `${pct}%`;
      }
      if (coinsEl) coinsEl.textContent = Number(p.coins || 0).toLocaleString();
      if (lobbyCoinsEl) lobbyCoinsEl.textContent = Number(p.coins || 0).toLocaleString();
      if (lobbyCoinsPill) lobbyCoinsPill.classList.remove('hidden');
      if (lobbyInviteBtn) lobbyInviteBtn.classList.remove('hidden');
      if (storeCoinsEl) storeCoinsEl.textContent = Number(p.coins || 0).toLocaleString();
      if (avatarWrap && window.UnoCards) {
        const key = avatarKeyFromItem(p.equipped && p.equipped.avatar);
        const frame = (p.cosmetics && p.cosmetics.frameClass) || '';
        avatarWrap.className = `acct-avatar-wrap ${frame}`;
        avatarWrap.innerHTML = window.UnoCards.renderAvatarSVG(key);
      }
      if (adminBtn) adminBtn.classList.toggle('hidden', p.role !== 'admin');
      if (authBtn) authBtn.textContent = 'Acct';
      if (signedInBar && currentLabel) {
        signedInBar.classList.remove('hidden');
        currentLabel.innerHTML = `Signed in as <strong>${esc(p.username)}</strong> (${esc(p.id)})`;
      }
      const pending = (state.friends.incoming || []).length;
      if (reqBadge) {
        reqBadge.textContent = String(pending);
        reqBadge.classList.toggle('hidden', pending === 0);
      }
    } else {
      if (nameEl) nameEl.textContent = state.isGuest ? 'Guest' : 'Sign In';
      if (titleEl) titleEl.classList.add('hidden');
      if (lvlEl) lvlEl.textContent = state.isGuest ? 'Progress not saved' : 'Tap Login to save';
      if (xpTrack) xpTrack.classList.add('hidden');
      if (coinsEl) coinsEl.textContent = '0';
      if (lobbyCoinsPill) lobbyCoinsPill.classList.add('hidden');
      if (lobbyInviteBtn) lobbyInviteBtn.classList.add('hidden');
      if (storeCoinsEl) storeCoinsEl.textContent = '0';
      if (avatarWrap && window.UnoCards) {
        avatarWrap.className = 'acct-avatar-wrap';
        avatarWrap.innerHTML = window.UnoCards.renderAvatarSVG('boy');
      }
      if (adminBtn) adminBtn.classList.add('hidden');
      if (authBtn) authBtn.textContent = 'Login';
      if (signedInBar) signedInBar.classList.add('hidden');
      if (reqBadge) reqBadge.classList.add('hidden');
    }

    applyCosmeticsToShell();
    syncAuthCloseButton();
    renderAnnouncementBanner();
    onAuthChangeFn(p);
  }

  function renderAnnouncementBanner() {
    const ann = state.store && state.store.announcement;
    const banner = $('announcement-banner');
    const textEl = $('announcement-text');
    if (!banner || !textEl) return;
    const msgText = ann && (ann.message || ann.text);
    const annId = ann && (ann.at || ann.createdAt || ann.id);
    if (msgText && sessionStorage.getItem('uno_dismiss_ann') !== String(annId)) {
      textEl.textContent = msgText;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function requireSignedIn(actionLabel) {
    if (!state.profile) {
      toastFn(`Please log in or sign up to access ${actionLabel}.`, 'info');
      openModal('modal-auth');
      return false;
    }
    return true;
  }

  function equippedKeyForCategory(cat) {
    if (cat === 'card_skin') return 'cardSkin';
    if (cat === 'lobby_theme') return 'lobbyTheme';
    if (cat === 'entrance_fx') return 'entranceFx';
    return cat;
  }

  // ==================== STORE & INVENTORY ====================
  function previewMarkup(item) {
    if (item.category === 'avatar' && window.UnoCards) {
      return `<div class="store-prev-avatar">${window.UnoCards.renderAvatarSVG(item.avatarKey || 'boy')}</div>`;
    }
    if (item.category === 'frame') {
      return `<div class="store-prev-avatar ${esc(item.cssClass || '')}">${window.UnoCards ? window.UnoCards.renderAvatarSVG('boy') : ''}</div>`;
    }
    if (item.category === 'card_skin' || item.category === 'cardSkin') {
      const cls = esc(item.cssClass || 'skin-classic');
      return `<div class="store-prev-card ${cls}">
        <span class="spc-rim"></span>
        <span class="spc-oval"><span>UNO</span></span>
      </div>`;
    }
    if (item.category === 'lobby_theme' || item.category === 'lobbyTheme') {
      const cls = esc(item.cssClass || 'theme-emerald');
      let deco = '';
      if (item.id === 'theme_cosmic' || item.id === 'theme_nebula_galaxy' || item.id === 'theme_aurora_borealis') {
        deco = '<i class="spt-star s1"></i><i class="spt-star s2"></i><i class="spt-star s3"></i>';
      } else if (item.id === 'theme_sakura_garden') {
        deco = '<i class="spt-petal p1"></i><i class="spt-petal p2"></i>';
      } else if (item.id === 'theme_lava_crater') {
        deco = '<i class="spt-ember e1"></i><i class="spt-ember e2"></i><i class="spt-ember e3"></i>';
      }
      return `<div class="store-prev-table ${cls}">
        <span class="spt-felt"><span class="spt-deck"></span><span class="spt-discard"></span></span>
        ${deco}
      </div>`;
    }
    if (item.category === 'emote') {
      return `<div class="store-prev-emote">${esc(item.emote || '✨')}</div>`;
    }
    if (item.category === 'title') {
      return `<div class="store-prev-title">${esc(item.titleText || item.name)}</div>`;
    }
    if (item.category === 'entrance_fx' || item.category === 'entranceFx') {
      if (item.id === 'entrance_shockwave') {
        return `<div class="store-prev-fx is-shock"><span class="pfx-ring"></span><span class="pfx-core">✦</span></div>`;
      }
      if (item.id === 'entrance_spark') {
        return `<div class="store-prev-fx is-spark"><span class="pfx-core">✨</span><i class="pfx-dot d1"></i><i class="pfx-dot d2"></i><i class="pfx-dot d3"></i></div>`;
      }
      return `<div class="store-prev-fx is-std"><span>→</span></div>`;
    }
    return `<div class="store-prev-fx">★</div>`;
  }

  function storeSortGroup(item) {
    if (item && item.adminOnly) return 2;
    if (item && item.unlockLevel > 0) return 1;
    return 0;
  }

  function sortStoreItems(list) {
    return [...(list || [])].sort((a, b) => {
      const ga = storeSortGroup(a);
      const gb = storeSortGroup(b);
      if (ga !== gb) return ga - gb;
      if (ga === 1) {
        const lvDiff = (Number(a.unlockLevel) || 0) - (Number(b.unlockLevel) || 0);
        if (lvDiff !== 0) return lvDiff;
      }
      const priceDiff = (Number(a.price) || 0) - (Number(b.price) || 0);
      if (priceDiff !== 0) return priceDiff;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }

  function renderStore() {
    const grid = $('store-items-grid');
    if (!grid) return;
    const p = state.profile;
    const isAdmin = Boolean(p && p.role === 'admin');
    const owned = new Set((p && p.inventory) || []);
    const equipped = (p && p.equipped) || {};
    const items = sortStoreItems((state.store.items || []).filter((i) => {
      if (state.storeCat !== 'all' && i.category !== state.storeCat) return false;
      return i.enabled !== false && i.active !== false;
    }));
    if (!items.length) {
      grid.innerHTML = `<div class="hub-empty">No items in this category yet.</div>`;
      return;
    }
    const groupsPresent = new Set(items.map(storeSortGroup));
    const showHeaders = groupsPresent.size > 1;
    let lastGroup = -1;
    const htmlParts = [];
    for (const item of items) {
      const grp = storeSortGroup(item);
      if (showHeaders && grp !== lastGroup) {
        lastGroup = grp;
        if (grp === 0) {
          htmlParts.push(`<div class="store-section-header">🛍 Shop Items (Low → High)</div>`);
        } else if (grp === 1) {
          htmlParts.push(`<div class="store-section-header is-level">⭐ Level Unlock Rewards</div>`);
        } else {
          htmlParts.push(`<div class="store-section-header is-admin">👑 Admin Exclusive</div>`);
        }
      }
      const isAdminItem = Boolean(item.adminOnly);
      const isOwned = isAdminItem ? isAdmin : (owned.has(item.id) || Boolean(item.free));
      const isEquipped = equipped[equippedKeyForCategory(item.category)] === item.id;
      const levelLock = !isAdminItem && item.unlockLevel && (!p || p.level < item.unlockLevel) && !isOwned;
      let actionHtml = '';
      if (isAdminItem && !isAdmin) {
        actionHtml = `<span class="hub-pill is-admin-lock">🔒 Admin Required</span>`;
      } else if (!p) {
        actionHtml = `<button type="button" class="btn btn-secondary btn-sm" data-buy-need-auth="1">${item.price ? `¢ ${item.price}` : 'Free'}</button>`;
      } else if (isEquipped) {
        actionHtml = `<span class="hub-pill is-equipped">Equipped</span>`;
      } else if (isOwned) {
        actionHtml = `<button type="button" class="btn btn-secondary btn-sm" data-equip-id="${esc(item.id)}">Equip</button>`;
      } else if (levelLock) {
        actionHtml = `<span class="hub-pill is-locked">Lv ${item.unlockLevel} Lock</span>`;
      } else {
        actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-buy-id="${esc(item.id)}">Buy · ¢${item.price}</button>`;
      }
      htmlParts.push(`<div class="store-card ${isOwned ? '' : 'is-unowned'} ${isAdminItem ? 'is-admin-exclusive' : ''}">
        <div class="store-preview">${previewMarkup(item)}</div>
        <div class="store-info">
          <div class="store-name">${esc(item.name)}</div>
          <div class="store-desc">${esc(item.desc || '')}</div>
          <div class="store-actions">${actionHtml}</div>
        </div>
      </div>`);
    }
    grid.innerHTML = htmlParts.join('');
  }

  function renderInventory() {
    const grid = $('inv-items-grid');
    if (!grid || !state.profile) return;
    const owned = new Set(state.profile.inventory || []);
    const equipped = state.profile.equipped || {};
    const items = sortStoreItems((state.store.items || []).filter((i) => {
      if (i.adminOnly && state.profile.role !== 'admin') return false;
      if (!owned.has(i.id) && !(i.adminOnly && state.profile.role === 'admin')) return false;
      if (state.invCat !== 'all' && i.category !== state.invCat) return false;
      return true;
    }));
    if (!items.length) {
      grid.innerHTML = `<div class="hub-empty">Nothing owned in this category yet. Visit CRAZYY STORE!</div>`;
      return;
    }
    grid.innerHTML = items.map((item) => {
      const isEquipped = equipped[equippedKeyForCategory(item.category)] === item.id;
      return `<div class="store-card">
        <div class="store-preview">${previewMarkup(item)}</div>
        <div class="store-info">
          <div class="store-name">${esc(item.name)}</div>
          <div class="store-desc">${esc(item.category)}</div>
          <div class="store-actions">
            ${isEquipped
              ? `<span class="hub-pill is-equipped">Equipped</span>`
              : `<button type="button" class="btn btn-secondary btn-sm" data-equip-id="${esc(item.id)}">Equip</button>`}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // ==================== REWARDS & MISSIONS ====================
  function renderRewards() {
    const p = state.profile;
    const evBanner = $('rewards-event-banner');
    if (evBanner) {
      const ev = state.store.activeEvent;
      if (ev && ev.active) {
        evBanner.classList.remove('hidden');
        evBanner.innerHTML = `🎉 <strong>${esc(ev.name)}</strong> — ${ev.xpMultiplier}x XP · ${ev.coinMultiplier}x Coins!`;
      } else {
        evBanner.classList.add('hidden');
      }
    }
    const rList = $('rewards-list');
    if (rList) {
      const rewards = (p && p.rewards) || state.store.rewards || [];
      rList.innerHTML = rewards.map((r) => {
        const claimed = Boolean(r.claimed);
        const canClaim = Boolean(p && (r.canClaim || r.claimable) && !claimed);
        return `<div class="reward-row ${claimed ? 'is-done' : ''}">
          <div>
            <div class="reward-title">${esc(r.title || r.name)}</div>
            <div class="reward-meta">+${r.coins}¢ · +${r.xp || 0} XP · ${esc(r.type === 'daily' ? 'Daily' : 'One-Time')}</div>
          </div>
          ${claimed
            ? `<span class="hub-pill is-equipped">Claimed</span>`
            : `<button type="button" class="btn ${canClaim ? 'btn-primary' : 'btn-ghost'} btn-sm" ${canClaim ? '' : 'disabled'} data-claim-reward="${esc(r.id)}">${canClaim ? 'Claim' : `${r.progress || 0}/${r.target || 1}`}</button>`}
        </div>`;
      }).join('');
    }
    const mList = $('missions-list');
    if (mList) {
      const missions = (p && p.missions) || state.store.missions || [];
      mList.innerHTML = missions.map((m) => {
        const claimed = Boolean(m.claimed);
        const canClaim = Boolean(p && (m.canClaim || m.claimable) && !claimed);
        return `<div class="reward-row ${claimed ? 'is-done' : ''}">
          <div>
            <div class="reward-title">${esc(m.title || m.name)}</div>
            <div class="reward-meta">${esc(m.desc || '')} · +${m.coins}¢ · +${m.xp || 0} XP · ${esc(m.period || 'daily')}</div>
          </div>
          ${claimed
            ? `<span class="hub-pill is-equipped">Claimed</span>`
            : `<button type="button" class="btn ${canClaim ? 'btn-primary' : 'btn-ghost'} btn-sm" ${canClaim ? '' : 'disabled'} data-claim-mission="${esc(m.id)}">${canClaim ? 'Claim' : `${m.progress || 0}/${m.target || 1}`}</button>`}
        </div>`;
      }).join('');
    }
  }

  function renderMissionsModal() {
    const list = $('missions-only-list');
    const evBanner = $('missions-event-banner');
    const p = state.profile;
    if (!list) return;
    if (evBanner) {
      const ev = state.store.activeEvent;
      if (ev && ev.active) {
        evBanner.classList.remove('hidden');
        evBanner.innerHTML = `🎉 <strong>${esc(ev.name)}</strong> — ${ev.xpMultiplier}x XP · ${ev.coinMultiplier}x Coins!`;
      } else {
        evBanner.classList.add('hidden');
      }
    }
    const missions = (p && p.missions) || state.store.missions || [];
    if (!missions.length) {
      list.innerHTML = `<div class="hub-empty">No active missions right now. Check back soon!</div>`;
      return;
    }
    list.innerHTML = missions.map((m) => {
      const claimed = Boolean(m.claimed);
      const canClaim = Boolean(p && !p.isGuest && (m.canClaim || m.claimable) && !claimed);
      return `<div class="reward-row ${claimed ? 'is-done' : ''}">
        <div>
          <div class="reward-title">${esc(m.title || m.name)}</div>
          <div class="reward-meta">${esc(m.desc || '')} · +${m.coins}¢ · +${m.xp || 0} XP · ${esc(m.period || 'daily')}</div>
        </div>
        ${claimed
          ? `<span class="hub-pill is-equipped">Claimed</span>`
          : `<button type="button" class="btn ${canClaim ? 'btn-primary' : 'btn-ghost'} btn-sm" ${canClaim ? '' : 'disabled'} data-claim-mission="${esc(m.id)}">${canClaim ? 'Claim' : `${m.progress || 0}/${m.target || 1}`}</button>`}
      </div>`;
    }).join('');
  }

  // ==================== PROFILE, STATS, HISTORY, LEDGER ====================
  function renderProfile() {
    const body = $('profile-tab-body');
    const title = $('profile-modal-title');
    const p = state.profile;
    if (!body || !p) return;
    if (title) title.innerHTML = `${formatNameHTML(p.username)} <span class="acct-id-chip">${esc(p.id)}</span>`;

    if (state.profTab === 'overview') {
      const s = p.stats || {};
      const winRate = s.matchesPlayed ? Math.round((s.wins / s.matchesPlayed) * 100) : 0;
      const curXp = p.currentXp != null ? p.currentXp : (p.xpIntoLevel || 0);
      const pct = typeof p.progressPct === 'number'
        ? Math.min(100, Math.max(0, p.progressPct))
        : (p.nextLevelXp ? Math.min(100, Math.round((curXp / p.nextLevelXp) * 100)) : 100);
      const rankLabel = p.rank && typeof p.rank === 'object' ? p.rank.name : (p.rank || 'Rookie');
      body.innerHTML = `
        <div class="prof-hero">
          <div class="acct-avatar-wrap lg ${(p.cosmetics && p.cosmetics.frameClass) || ''}">
            ${window.UnoCards ? window.UnoCards.renderAvatarSVG(avatarKeyFromItem(p.equipped && p.equipped.avatar)) : ''}
          </div>
          <div class="prof-hero-meta">
            <div class="prof-hero-name">${formatNameHTML(p.username)} ${p.role === 'admin' ? '<span class="hub-pill is-admin">ADMIN</span>' : ''}${p.isGuest ? '<span class="hub-pill is-locked">GUEST</span>' : ''}</div>
            <div class="prof-hero-rank">Level ${p.level} · <strong>${esc(rankLabel)}</strong> · Total XP: ${Number(p.totalXp || 0).toLocaleString()}</div>
            <div class="prof-xp-bar"><span style="width:${pct}%"></span></div>
            <div class="prof-xp-caption">${Number(curXp).toLocaleString()} / ${Number(p.nextLevelXp || 0).toLocaleString()} XP to Level ${p.level + 1}</div>
          </div>
        </div>
        <div class="stat-grid">
          <div class="stat-card"><span>Coins</span><strong>¢ ${Number(p.coins || 0).toLocaleString()}</strong></div>
          <div class="stat-card"><span>Trophies</span><strong>🏆 ${Number(p.trophies || 0)}</strong></div>
          <div class="stat-card"><span>Matches</span><strong>${s.matchesPlayed || 0}</strong></div>
          <div class="stat-card"><span>Wins</span><strong>${s.wins || 0}</strong></div>
          <div class="stat-card"><span>Losses</span><strong>${s.losses || 0}</strong></div>
          <div class="stat-card"><span>Win Rate</span><strong>${winRate}%</strong></div>
          <div class="stat-card"><span>Current Streak</span><strong>${s.currentStreak || 0}</strong></div>
          <div class="stat-card"><span>Best Streak</span><strong>${s.bestStreak || 0}</strong></div>
          <div class="stat-card"><span>Classic Wins</span><strong>${s.classicWins || 0}</strong></div>
          <div class="stat-card"><span>Flip Wins</span><strong>${s.flipWins || 0}</strong></div>
          <div class="stat-card"><span>Liar Wins</span><strong>${s.liarWins || 0}</strong></div>
          <div class="stat-card"><span>Team Wins</span><strong>${s.teamWins || 0}</strong></div>
        </div>`;
    } else if (state.profTab === 'history') {
      const hist = p.matchHistory || [];
      body.innerHTML = hist.length
        ? `<div class="hub-table">${hist.map((h) => `
          <div class="hub-row">
            <span class="hub-pill ${h.won ? 'is-win' : 'is-loss'}">${h.won ? 'WIN' : 'LOSS'}</span>
            <div><strong>${esc(String(h.mode || 'classic').toUpperCase())}</strong> ${h.isTeam ? `(${esc(h.teamFormat)})` : ''} · Rank #${h.rank || '-'}</div>
            <div class="hub-dim">+${h.coins || 0}¢ · +${h.xp || 0} XP · ${new Date(h.at).toLocaleString()}</div>
          </div>`).join('')}</div>`
        : `<div class="hub-empty">No matches played yet. Finish a game to record private match history!</div>`;
    } else if (state.profTab === 'ledger') {
      const tx = p.transactions || [];
      body.innerHTML = tx.length
        ? `<div class="hub-table">${tx.map((t) => `
          <div class="hub-row">
            <span class="hub-pill ${t.amount >= 0 ? 'is-win' : 'is-loss'}">${t.amount >= 0 ? `+${t.amount}` : t.amount}¢</span>
            <div><strong>${esc(t.reason)}</strong></div>
            <div class="hub-dim">Bal: ${t.balanceAfter}¢ · ${new Date(t.at).toLocaleString()}</div>
          </div>`).join('')}</div>`
        : `<div class="hub-empty">No coin transactions yet.</div>`;
    } else if (state.profTab === 'unlocks') {
      const unlocks = p.levelUnlocks || state.store.levelUnlocks || [];
      body.innerHTML = `<div class="reward-list">${unlocks.length ? unlocks.map((u) => {
        const unlocked = p.level >= u.level;
        return `<div class="reward-row ${unlocked ? 'is-done' : ''}">
          <div><strong>Level ${u.level}</strong> — ${esc(u.name)}</div>
          <span class="hub-pill ${unlocked ? 'is-equipped' : 'is-locked'}">${unlocked ? 'Unlocked' : `Need Lv ${u.level}`}</span>
        </div>`;
      }).join('') : '<div class="hub-empty">No level unlocks listed.</div>'}</div>`;
    }
  }

  // ==================== FRIENDS & SOCIAL ====================
  function renderFriends() {
    const body = $('friends-tab-body');
    if (!body || !state.profile) return;
    const f = state.friends;
    const inRoom = Boolean(getCurrentRoomCodeFn());

    if (state.frTab === 'list') {
      body.innerHTML = (f.friends || []).length
        ? `<div class="hub-table">${f.friends.map((u) => `
          <div class="hub-row">
            <span class="status-dot ${u.online ? 'is-on' : ''}"></span>
            <div class="grow">
              <strong>${formatNameHTML(u.username)}</strong> <span class="hub-dim">Lv ${u.level} · ${esc(u.id)}</span>
              <div class="hub-dim">${u.online ? 'Online' : 'Offline'}</div>
            </div>
            <div class="row-actions">
              ${inRoom && u.online ? `<button type="button" class="btn btn-primary btn-sm" data-invite-id="${esc(u.id)}">Invite</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-report-id="${esc(u.id)}" data-report-name="${esc(u.username)}">Report</button>
              <button type="button" class="btn btn-ghost btn-sm" data-block-id="${esc(u.id)}">Block</button>
              <button type="button" class="btn btn-ghost btn-sm" data-remove-friend="${esc(u.id)}">Remove</button>
            </div>
          </div>`).join('')}</div>`
        : `<div class="hub-empty">No friends added yet. Use the Search / Add tab!</div>`;
    } else if (state.frTab === 'requests') {
      const inc = f.incoming || [];
      const out = f.outgoing || [];
      body.innerHTML = `
        <h3 class="hub-section-title">Incoming Requests (${inc.length})</h3>
        ${inc.length ? inc.map((r) => `
          <div class="hub-row">
            <div class="grow"><strong>${formatNameHTML(r.fromName)}</strong> <span class="hub-dim">${esc(r.fromId)}</span></div>
            <div class="row-actions">
              <button type="button" class="btn btn-primary btn-sm" data-fr-resp="accept" data-fr-id="${esc(r.fromId)}">Accept</button>
              <button type="button" class="btn btn-ghost btn-sm" data-fr-resp="reject" data-fr-id="${esc(r.fromId)}">Reject</button>
            </div>
          </div>`).join('') : '<div class="hub-empty">No incoming requests.</div>'}
        <h3 class="hub-section-title">Sent Requests (${out.length})</h3>
        ${out.length ? out.map((o) => `<div class="hub-row"><div class="grow">${esc(o.username || o.id)}</div><span class="hub-dim">Pending</span></div>`).join('') : '<div class="hub-empty">No sent requests.</div>'}`;
    } else if (state.frTab === 'search') {
      body.innerHTML = `
        <form id="form-search-players" class="redeem-box">
          <input id="input-search-player" type="text" maxlength="24" placeholder="Search by username or player ID (e.g. U...)" class="text-input" />
          <button type="submit" class="btn btn-primary btn-sm">Search</button>
        </form>
        <div class="hub-table" id="search-results-list">
          ${state.searchResults.length ? state.searchResults.map((u) => `
            <div class="hub-row">
              <span class="status-dot ${u.online ? 'is-on' : ''}"></span>
              <div class="grow"><strong>${formatNameHTML(u.username)}</strong> <span class="hub-dim">Lv ${u.level} · ${esc(u.id)}</span></div>
              <div class="row-actions">
                ${u.isFriend
                  ? '<span class="hub-pill is-equipped">Friend</span>'
                  : `<button type="button" class="btn btn-primary btn-sm" data-add-friend="${esc(u.id)}">Add Friend</button>`}
              </div>
            </div>`).join('') : '<div class="hub-empty">Search a username or player ID to send a live friend request.</div>'}
        </div>`;
    } else if (state.frTab === 'recent') {
      const rec = f.recentlyPlayed || [];
      body.innerHTML = rec.length ? rec.map((r) => `
        <div class="hub-row">
          <div class="grow"><strong>${formatNameHTML(r.username)}</strong> <span class="hub-dim">${esc(r.userId)}</span></div>
          <div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-add-friend="${esc(r.userId)}">Add</button>
            <button type="button" class="btn btn-ghost btn-sm" data-block-id="${esc(r.userId)}">Block</button>
          </div>
        </div>`).join('') : '<div class="hub-empty">No recently played accounts yet.</div>';
    } else if (state.frTab === 'blocked') {
      const blk = f.blocked || [];
      body.innerHTML = blk.length ? blk.map((b) => `
        <div class="hub-row">
          <div class="grow"><strong>${esc(b.username || b.id)}</strong> <span class="hub-dim">${esc(b.id)}</span></div>
          <button type="button" class="btn btn-ghost btn-sm" data-unblock-id="${esc(b.id)}">Unblock</button>
        </div>`).join('') : '<div class="hub-empty">No blocked players.</div>';
    }
  }

  // ==================== LEADERBOARD ====================
  function renderLeaderboard() {
    const list = $('lb-list');
    if (!list) return;
    const rows = state.leaderboard || [];
    if (!rows.length) {
      list.innerHTML = `<div class="hub-empty">No ranked players yet — play a match to claim #1!</div>`;
      return;
    }
    list.innerHTML = rows.map((r, i) => {
      const cos = r.cosmetics || {};
      const metric = r.metricLabel || `${Number(r.value || 0).toLocaleString()} ${state.lbLabel || ''}`.trim();
      const rankTxt = r.rankName || (r.rank && r.rank.name) || r.rank || 'Rookie';
      const avatarKey = cos.avatar || cos.avatarKey || r.avatarKey || 'boy';
      return `<div class="lb-row ${i < 3 ? `is-top-${i + 1}` : ''}">
        <span class="lb-rank">#${i + 1}</span>
        <span class="acct-avatar-wrap sm ${esc(cos.frameClass || r.frameClass || '')}">${window.UnoCards ? window.UnoCards.renderAvatarSVG(avatarKey) : ''}</span>
        <div class="grow">
          <div class="lb-name">${formatNameHTML(r.username)} ${cos.titleText ? `<span class="acct-title-tag">${esc(cos.titleText)}</span>` : ''}</div>
          <div class="hub-dim">Lv ${r.level} · ${esc(rankTxt)}</div>
        </div>
        <div class="lb-metric">${esc(metric)}</div>
      </div>`;
    }).join('');
  }

  // ==================== ADMIN CONSOLE ====================
  function renderAdmin() {
    const body = $('admin-tab-body');
    const data = state.adminData;
    if (!body || !data) {
      if (body) body.innerHTML = `<div class="hub-empty">Loading admin dashboard...</div>`;
      return;
    }
    const tab = state.admTab;
    if (tab === 'stats') {
      const s = data.stats || {};
      body.innerHTML = `
        <div class="stat-grid">
          <div class="stat-card"><span>Total Users</span><strong>${s.totalUsers || 0}</strong></div>
          <div class="stat-card"><span>Active Online</span><strong>${s.activeOnline || s.onlineUsers || 0}</strong></div>
          <div class="stat-card"><span>Matches Played</span><strong>${s.totalMatches || 0}</strong></div>
          <div class="stat-card"><span>Active Rooms</span><strong>${s.activeRooms || 0}</strong></div>
          <div class="stat-card"><span>Open Reports</span><strong>${(data.reports || []).filter((r) => r.status !== 'resolved').length}</strong></div>
          <div class="stat-card"><span>Redeem Codes</span><strong>${(data.redeemCodes || []).length}</strong></div>
          <div class="stat-card"><span>Storage</span><strong>${s.storageMode === 'mongodb' ? 'MongoDB Atlas' : 'Local JSON'}</strong></div>
        </div>`;
    } else if (tab === 'players') {
      const list = data.users || data.players || [];
      body.innerHTML = `<div class="hub-table">${list.length ? list.map((u) => `
        <div class="hub-row">
          <div class="grow">
            <strong>${formatNameHTML(u.username)}</strong> <span class="hub-dim">${esc(u.id)} · ${esc(u.role)} · Lv ${u.level} · ¢${u.coins}</span>
            <div class="hub-dim">Status: <strong>${esc(u.status)}</strong> · Wins: ${u.wins} · Streak: ${u.bestStreak}</div>
          </div>
          ${u.role !== 'admin' ? `
          <div class="row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-adm-status="active" data-adm-uid="${esc(u.id)}">Unban</button>
            <button type="button" class="btn btn-secondary btn-sm" data-adm-status="suspended" data-adm-uid="${esc(u.id)}">Suspend</button>
            <button type="button" class="btn btn-ghost btn-sm" data-adm-status="banned" data-adm-uid="${esc(u.id)}">Ban</button>
          </div>` : '<span class="hub-pill is-admin">Protected</span>'}
        </div>`).join('') : '<div class="hub-empty">No players found.</div>'}</div>`;
    } else if (tab === 'coins') {
      const logs = data.audit || data.auditLog || [];
      body.innerHTML = `
        <div class="adm-self-coins">
          <span class="adm-self-label">Add Coins to Self (${esc(state.profile ? state.profile.username : 'Admin')}):</span>
          <div class="row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-adm-self-coins="500">+500¢</button>
            <button type="button" class="btn btn-secondary btn-sm" data-adm-self-coins="1000">+1,000¢</button>
            <button type="button" class="btn btn-secondary btn-sm" data-adm-self-coins="5000">+5,000¢</button>
          </div>
          <form id="form-adm-self-coin" class="adm-self-form">
            <input id="adm-self-amt" type="number" class="text-input" placeholder="Custom amount" value="1000" min="1" required />
            <button type="submit" class="btn btn-primary btn-sm">Add to Me</button>
          </form>
        </div>
        <h3 class="hub-section-title">Adjust Any Player Coins</h3>
        <form id="form-adm-coins" class="adm-form">
          <input id="adm-coin-target" class="text-input" placeholder="Username or User ID" required />
          <input id="adm-coin-amount" type="number" class="text-input" placeholder="Amount (+add / -deduct)" required />
          <input id="adm-coin-reason" class="text-input" placeholder="Audit reason" required />
          <button type="submit" class="btn btn-primary btn-sm">Apply</button>
        </form>
        <h3 class="hub-section-title">Recent Coin Audit Log</h3>
        <div class="hub-table">${logs.length ? logs.slice(0, 25).map((a) => `
          <div class="hub-row"><div class="grow"><strong>${esc(a.action)}</strong> — ${esc(a.details || '')}</div><span class="hub-dim">${new Date(a.at).toLocaleString()}</span></div>`).join('') : '<div class="hub-empty">No audit entries yet.</div>'}</div>`;
    } else if (tab === 'codes') {
      body.innerHTML = `
        <form id="form-adm-code" class="adm-form">
          <input id="adm-code-text" class="text-input" placeholder="CODE (blank = auto)" maxlength="24" />
          <input id="adm-code-coins" type="number" class="text-input" placeholder="Coins" value="100" required />
          <input id="adm-code-xp" type="number" class="text-input" placeholder="XP" value="0" />
          <input id="adm-code-max" type="number" class="text-input" placeholder="Max uses" value="50" required />
          <button type="submit" class="btn btn-primary btn-sm">Generate Code</button>
        </form>
        <div class="hub-table">${(data.redeemCodes || []).map((c) => `
          <div class="hub-row">
            <div class="grow"><strong>${esc(c.code)}</strong> · +${c.coins}¢ · +${c.xp || 0} XP · Used ${c.usedCount != null ? c.usedCount : (c.uses || 0)}/${c.maxUses}</div>
            <div class="row-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-adm-toggle-code="${esc(c.code)}">${c.active ? 'Disable' : 'Enable'}</button>
              <button type="button" class="btn btn-danger-sm" data-adm-del-code="${esc(c.code)}">Delete</button>
            </div>
          </div>`).join('') || '<div class="hub-empty">No redeem codes yet.</div>'}</div>`;
    } else if (tab === 'store') {
      const protectedIds = new Set(['skin_classic', 'theme_emerald', 'frame_none', 'entrance_none', 'title_none', 'avatar_boy', 'avatar_admin_sovereign']);
      body.innerHTML = `
        <form id="form-adm-store" class="adm-form">
          <input id="adm-st-name" class="text-input" placeholder="Item name" required />
          <select id="adm-st-cat" class="text-input">
            <option value="card_skin">Card Skin</option><option value="avatar">Avatar</option>
            <option value="frame">Frame</option><option value="lobby_theme">Theme</option>
            <option value="entrance_fx">Entrance FX</option><option value="emote">Emote</option><option value="title">Title</option>
          </select>
          <input id="adm-st-price" type="number" class="text-input" placeholder="Price" value="500" required />
          <input id="adm-st-desc" class="text-input" placeholder="Description" />
          <button type="submit" class="btn btn-primary btn-sm">Add Item</button>
        </form>
        <div class="hub-table">${(data.storeItems || []).map((i) => `
          <div class="hub-row adm-store-row">
            <div class="grow"><strong>${esc(i.name)}</strong> <span class="hub-dim">(${esc(i.category)}) · ${esc(i.id)}</span></div>
            <div class="row-actions adm-price-edit">
              <input type="number" min="0" class="text-input adm-price-input" data-adm-price-input="${esc(i.id)}" value="${Number(i.price || 0)}" aria-label="Price for ${esc(i.name)}" />
              <button type="button" class="btn btn-secondary btn-sm" data-adm-save-price="${esc(i.id)}">Save</button>
              ${protectedIds.has(i.id)
                ? `<span class="hub-pill is-locked">Default</span>`
                : `<button type="button" class="btn btn-danger-sm" data-adm-del-store="${esc(i.id)}">Delete</button>`}
            </div>
          </div>`).join('') || '<div class="hub-empty">No store items.</div>'}</div>`;
    } else if (tab === 'rewards') {
      body.innerHTML = `
        <form id="form-adm-reward" class="adm-form">
          <input id="adm-rw-name" class="text-input" placeholder="Reward name" required />
          <select id="adm-rw-type" class="text-input"><option value="daily">Daily</option><option value="onetime">One-time</option></select>
          <input id="adm-rw-coins" type="number" class="text-input" placeholder="Coins" value="50" required />
          <input id="adm-rw-xp" type="number" class="text-input" placeholder="XP" value="25" />
          <button type="submit" class="btn btn-primary btn-sm">Save Reward</button>
        </form>
        <div class="hub-table">${(data.rewards || []).map((r) => `
          <div class="hub-row">
            <div class="grow"><strong>${esc(r.title || r.name)}</strong> (${esc(r.type)}) · <span class="hub-dim">+${r.coins}¢ · +${r.xp || 0} XP</span></div>
            <button type="button" class="btn btn-danger-sm" data-adm-del-reward="${esc(r.id)}">Delete</button>
          </div>`).join('') || '<div class="hub-empty">No rewards yet.</div>'}</div>`;
    } else if (tab === 'missions') {
      body.innerHTML = `
        <form id="form-adm-mission" class="adm-form">
          <input id="adm-ms-name" class="text-input" placeholder="Mission name" required />
          <select id="adm-ms-period" class="text-input"><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
          <input id="adm-ms-target" type="number" class="text-input" placeholder="Target matches" value="3" required />
          <input id="adm-ms-coins" type="number" class="text-input" placeholder="Coins" value="75" required />
          <input id="adm-ms-xp" type="number" class="text-input" placeholder="XP" value="50" />
          <button type="submit" class="btn btn-primary btn-sm">Add Mission</button>
        </form>
        <div class="hub-table">${(data.missions || []).map((m) => `
          <div class="hub-row">
            <div class="grow"><strong>${esc(m.title || m.name)}</strong> (${esc(m.period)}) · Target: ${m.target} · <span class="hub-dim">+${m.coins}¢ · +${m.xp || 0} XP</span></div>
            <button type="button" class="btn btn-danger-sm" data-adm-del-mission="${esc(m.id)}">Delete</button>
          </div>`).join('') || '<div class="hub-empty">No missions yet.</div>'}</div>`;
    } else if (tab === 'events') {
      const events = data.events || [];
      body.innerHTML = `
        <form id="form-adm-event" class="adm-form">
          <input id="adm-ev-name" class="text-input" placeholder="Event name" value="Weekend Double XP" required />
          <input id="adm-ev-xp" type="number" step="0.5" class="text-input" placeholder="XP Mult" value="2" required />
          <input id="adm-ev-coin" type="number" step="0.5" class="text-input" placeholder="Coin Mult" value="2" required />
          <button type="submit" class="btn btn-primary btn-sm">Start Event</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-adm-end-event">End All</button>
        </form>
        <div class="hub-table">${events.length ? events.map((ev) => `
          <div class="hub-row">
            <div class="grow"><strong>${esc(ev.title || ev.name)}</strong> · ${ev.xpMult || ev.xpMultiplier || 1}x XP · ${ev.coinMult || ev.coinMultiplier || 1}x Coins · <span class="hub-pill ${ev.active ? 'is-win' : 'is-locked'}">${ev.active ? 'Active' : 'Ended'}</span></div>
            <div class="row-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-adm-toggle-event="${esc(ev.id)}">${ev.active ? 'End' : 'Start'}</button>
              <button type="button" class="btn btn-danger-sm" data-adm-del-event="${esc(ev.id)}">Delete</button>
            </div>
          </div>`).join('') : '<div class="hub-empty">No special events created yet.</div>'}</div>`;
    } else if (tab === 'announce') {
      const anns = data.announcements || [];
      body.innerHTML = `
        <form id="form-adm-announce" class="adm-form">
          <input id="adm-ann-msg" class="text-input" placeholder="Broadcast global message to all players..." maxlength="180" required />
          <button type="submit" class="btn btn-primary btn-sm">Send Broadcast</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-adm-clear-ann">Clear All</button>
        </form>
        <div class="hub-table">${anns.length ? anns.map((a) => `
          <div class="hub-row"><div class="grow">${esc(a.text || a.message)}</div><span class="hub-dim">${esc(a.by || 'admin')}</span></div>`).join('') : '<div class="hub-empty">No announcements sent.</div>'}</div>`;
    } else if (tab === 'flags') {
      const reps = data.reports || [];
      const susp = data.suspicious || [];
      body.innerHTML = `
        <h3 class="hub-section-title">Suspicious Activity (${susp.length})</h3>
        ${susp.length ? susp.map((s) => `<div class="hub-row"><div class="grow"><strong>${esc(s.username)}</strong> — ${esc(s.reason)}</div></div>`).join('') : '<div class="hub-empty">No suspicious leaderboard activity detected.</div>'}
        <h3 class="hub-section-title">Player Reports (${reps.length})</h3>
        ${reps.length ? reps.map((r) => `
          <div class="hub-row">
            <div class="grow"><strong>${esc(r.targetName)}</strong> reported by ${esc(r.fromName)}: ${esc(r.reason)}</div>
            ${r.status === 'resolved' ? '<span class="hub-pill is-equipped">Resolved</span>' : `<button type="button" class="btn btn-secondary btn-sm" data-adm-resolve="${esc(r.id)}">Resolve</button>`}
          </div>`).join('') : '<div class="hub-empty">No player reports.</div>'}`;
    }
  }

  // ==================== INCOMING WS MESSAGES ====================
  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'auth_ok':
        state.token = msg.token || state.token;
        if (msg.token) localStorage.setItem(SESSION_KEY, msg.token);
        localStorage.removeItem(GUEST_KEY);
        state.isGuest = false;
        state.profile = msg.profile || null;
        if (msg.store) applyStorePayload(msg.store);
        if (msg.friends) state.friends = msg.friends;
        setAuthError('login', '');
        setAuthError('signup', '');
        closeModal('modal-auth');
        updateAccountHUD();
        toastFn(`Welcome, ${state.profile.username}!`, 'success');
        return true;

      case 'auth_guest_ok':
        state.isGuest = true;
        state.profile = msg.profile || null;
        state.token = null;
        if (msg.store) applyStorePayload(msg.store);
        localStorage.removeItem(SESSION_KEY);
        localStorage.setItem(GUEST_KEY, '1');
        setAuthError('login', '');
        setAuthError('signup', '');
        setAuthError('guest', '');
        closeModal('modal-auth');
        updateAccountHUD();
        toastFn(`Playing as Guest (${(state.profile && state.profile.username) || msg.guestName}) — not on leaderboards.`, 'info');
        return true;

      case 'auth_error': {
        if (msg.form === 'guest' || !$('auth-guest-panel').classList.contains('hidden')) {
          const el = $('auth-guest-error');
          if (el) {
            el.textContent = msg.message || 'Invalid guest username.';
            el.classList.remove('hidden');
          }
          return true;
        }
        const isSignup = !$('form-auth-signup').classList.contains('hidden');
        setAuthError(isSignup ? 'signup' : 'login', msg.message || 'Authentication failed.');
        return true;
      }

      case 'auth_cleared':
        state.token = null;
        state.profile = null;
        localStorage.removeItem(SESSION_KEY);
        updateAccountHUD();
        if (msg.reason) toastFn(msg.reason, 'error');
        if (!authModalShownOnce && !localStorage.getItem(GUEST_KEY)) {
          authModalShownOnce = true;
          openModal('modal-auth');
        }
        return true;

      case 'account_update':
        state.profile = msg.profile || state.profile;
        if (msg.store) applyStorePayload(msg.store);
        updateAccountHUD();
        if (!$('modal-store').classList.contains('hidden')) renderStore();
        if (!$('modal-inventory').classList.contains('hidden')) renderInventory();
        if (!$('modal-missions').classList.contains('hidden')) renderMissionsModal();
        if (!$('modal-rewards').classList.contains('hidden')) renderRewards();
        if (!$('modal-profile').classList.contains('hidden')) renderProfile();
        return true;

      case 'store_catalog':
      case 'store_data':
        if (msg.store) applyStorePayload(msg.store);
        renderStore();
        renderInventory();
        renderMissionsModal();
        renderRewards();
        renderAnnouncementBanner();
        return true;

      case 'friends_data':
        state.friends = {
          friends: msg.friends || (msg.data && msg.data.friends) || [],
          incoming: msg.incoming || (msg.data && msg.data.incoming) || [],
          outgoing: msg.outgoing || (msg.data && msg.data.outgoing) || [],
          recentlyPlayed: msg.recentlyPlayed || (msg.data && msg.data.recentlyPlayed) || [],
          blocked: msg.blocked || (msg.data && msg.data.blocked) || []
        };
        updateAccountHUD();
        if (!$('modal-friends').classList.contains('hidden')) renderFriends();
        return true;

      case 'search_results':
        state.searchResults = msg.results || [];
        renderFriends();
        return true;

      case 'leaderboard_data':
        state.lbLabel = msg.label || '';
        state.leaderboard = msg.rows || msg.entries || [];
        renderLeaderboard();
        return true;

      case 'admin_data':
        state.adminData = msg.dashboard || msg;
        renderAdmin();
        return true;

      case 'toast':
        if (msg.text) toastFn(msg.text, 'success');
        return true;

      case 'level_up':
        toastFn(`LEVEL UP! You reached Level ${msg.level}!`, 'success');
        return true;

      case 'reward_claimed':
        toastFn(`Claimed +${msg.coins || 0}¢${msg.xp ? ` and +${msg.xp} XP` : ''}!`, 'success');
        if (msg.leveledUp) toastFn(`LEVEL UP! You reached Level ${msg.newLevel}!`, 'success');
        return true;

      case 'match_rewards': {
        const r = msg.reward;
        if (!r) return true;
        const c = r.coinsEarned != null ? r.coinsEarned : (r.coins || 0);
        const x = r.xpEarned != null ? r.xpEarned : (r.xp || 0);
        toastFn(`Match complete: +${c}¢ · +${x} XP`, 'success');
        const leveled = r.leveledUp || (r.xpRes && r.xpRes.leveledUp);
        const newLvl = r.newLevel || (r.xpRes && r.xpRes.newLevel);
        const rankObj = r.rank || (r.xpRes && r.xpRes.lvlInfo && r.xpRes.lvlInfo.rank);
        const rankName = typeof rankObj === 'object' && rankObj ? rankObj.name : (rankObj || '');
        if (leveled) toastFn(`LEVEL UP! Now Level ${newLvl}${rankName ? ` (${rankName})` : ''}!`, 'success');
        return true;
      }

      case 'room_invite':
        state.pendingInvite = msg;
        $('invite-from-name').innerHTML = formatNameHTML(msg.fromName || 'Friend');
        $('invite-message').textContent = `is inviting you to a UNO match (${msg.mode || 'classic'} · Room ${msg.roomCode})`;
        openModal('modal-room-invite');
        return true;

      case 'announcement':
        state.store.announcement = msg.announcement || null;
        sessionStorage.removeItem('uno_dismiss_ann');
        renderAnnouncementBanner();
        if (msg.announcement && msg.announcement.message) {
          toastFn(`Announcement: ${msg.announcement.message}`, 'info');
        }
        return true;

      case 'notice':
        if (msg.message) toastFn(msg.message, msg.kind || 'info');
        return true;

      default:
        return false;
    }
  }

  // ==================== WIRE EVENTS ====================
  function bindEvents() {
    document.querySelectorAll('[data-close-hub]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-hub')));
    });

    $('btn-close-announcement')?.addEventListener('click', () => {
      if (state.store.announcement) {
        sessionStorage.setItem('uno_dismiss_ann', String(state.store.announcement.at));
      }
      $('announcement-banner')?.classList.add('hidden');
    });

    // Top bar buttons
    $('btn-open-auth')?.addEventListener('click', () => openModal('modal-auth'));
    $('btn-open-store')?.addEventListener('click', () => {
      sendFn({ type: 'get_store' });
      renderStore();
      openModal('modal-store');
    });
    $('btn-open-inventory')?.addEventListener('click', () => {
      if (!state.profile) {
        if (!requireSignedIn('Inventory')) return;
      }
      renderInventory();
      openModal('modal-inventory');
    });
    $('btn-open-missions')?.addEventListener('click', () => {
      if (!state.profile) {
        if (!requireSignedIn('Missions')) return;
      }
      sendFn({ type: 'get_store' });
      renderMissionsModal();
      openModal('modal-missions');
    });
    $('btn-open-rewards')?.addEventListener('click', () => {
      if (!requireSignedIn('Rewards & Redeem')) return;
      sendFn({ type: 'get_store' });
      renderRewards();
      openModal('modal-rewards');
    });
    $('btn-open-profile')?.addEventListener('click', () => {
      if (!state.profile) {
        if (!requireSignedIn('Account Stats')) return;
      }
      sendFn({ type: 'get_profile' });
      renderProfile();
      openModal('modal-profile');
    });
    $('btn-open-friends')?.addEventListener('click', () => {
      if (!requireSignedIn('Friends')) return;
      sendFn({ type: 'get_friends' });
      renderFriends();
      openModal('modal-friends');
    });
    $('btn-lobby-invite')?.addEventListener('click', () => {
      if (!requireSignedIn('Inviting Friends')) return;
      state.frTab = 'list';
      switchTab('friends-tabs', 'data-fr-tab', 'list');
      sendFn({ type: 'get_friends' });
      renderFriends();
      openModal('modal-friends');
    });
    $('btn-open-leaderboard')?.addEventListener('click', () => {
      sendFn({ type: 'get_leaderboard', category: state.lbCat });
      openModal('modal-leaderboard');
    });
    $('btn-open-admin')?.addEventListener('click', () => {
      if (!state.profile || state.profile.role !== 'admin') return;
      sendFn({ type: 'admin_dashboard' });
      openModal('modal-admin');
    });
    $('btn-admin-backup')?.addEventListener('click', () => {
      if (!state.token) return;
      window.open(`/api/admin/backup?token=${encodeURIComponent(state.token)}`, '_blank');
    });
    $('btn-admin-restore')?.addEventListener('click', () => {
      $('input-admin-restore')?.click();
    });
    $('input-admin-restore')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file || !state.token) return;
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        const res = await fetch(`/api/admin/restore?token=${encodeURIComponent(state.token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(json)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Restore failed.');
        toastFn(`Restored ${data.restoredUsers} player account(s)!`, 'success');
        sendFn({ type: 'admin_dashboard' });
      } catch (err) {
        toastFn(`Restore failed: ${err.message}`, 'error');
      }
    });

    // Auth tabs
    $('auth-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-auth-tab]');
      if (!btn) return;
      const tab = btn.getAttribute('data-auth-tab');
      switchTab('auth-tabs', 'data-auth-tab', tab);
      $('form-auth-login').classList.toggle('hidden', tab !== 'login');
      $('form-auth-signup').classList.toggle('hidden', tab !== 'signup');
      $('auth-guest-panel').classList.toggle('hidden', tab !== 'guest');
      if (tab === 'guest') {
        setAuthError('guest', '');
        const gInput = $('auth-guest-user');
        if (gInput && !gInput.value.trim()) {
          gInput.value = `Player${Math.floor(1 + Math.random() * 100)}`;
        }
      }
    });

    $('form-auth-login')?.addEventListener('submit', (e) => {
      e.preventDefault();
      setAuthError('login', '');
      sendFn({
        type: 'auth_login',
        username: $('auth-login-user').value.trim(),
        password: $('auth-login-pass').value
      });
    });

    $('form-auth-signup')?.addEventListener('submit', (e) => {
      e.preventDefault();
      setAuthError('signup', '');
      sendFn({
        type: 'auth_signup',
        username: $('auth-signup-user').value.trim(),
        password: $('auth-signup-pass').value
      });
    });

    $('auth-guest-panel')?.addEventListener('submit', (e) => {
      e.preventDefault();
      setAuthError('guest', '');
      const username = ($('auth-guest-user') && $('auth-guest-user').value.trim()) || '';
      sendFn({ type: 'auth_guest', username });
    });
    $('btn-auth-logout')?.addEventListener('click', () => {
      sendFn({ type: 'auth_logout' });
      state.token = null;
      state.profile = null;
      state.isGuest = false;
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(GUEST_KEY);
      updateAccountHUD();
      openModal('modal-auth');
      toastFn('Logged out.', 'info');
    });

    // Store & Inv tabs + actions
    $('store-cat-tabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-store-cat]');
      if (!b) return;
      state.storeCat = b.getAttribute('data-store-cat');
      switchTab('store-cat-tabs', 'data-store-cat', state.storeCat);
      renderStore();
    });
    $('inv-cat-tabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-inv-cat]');
      if (!b) return;
      state.invCat = b.getAttribute('data-inv-cat');
      switchTab('inv-cat-tabs', 'data-inv-cat', state.invCat);
      renderInventory();
    });

    document.addEventListener('click', (e) => {
      const buyBtn = e.target.closest('[data-buy-id]');
      if (buyBtn) return sendFn({ type: 'buy_item', itemId: buyBtn.getAttribute('data-buy-id') });
      const needAuth = e.target.closest('[data-buy-need-auth]');
      if (needAuth) return requireSignedIn('Store');
      const eqBtn = e.target.closest('[data-equip-id]');
      if (eqBtn) return sendFn({ type: 'equip_item', itemId: eqBtn.getAttribute('data-equip-id') });
      const crBtn = e.target.closest('[data-claim-reward]');
      if (crBtn && !crBtn.disabled) return sendFn({ type: 'claim_reward', rewardId: crBtn.getAttribute('data-claim-reward') });
      const cmBtn = e.target.closest('[data-claim-mission]');
      if (cmBtn && !cmBtn.disabled) return sendFn({ type: 'claim_mission', missionId: cmBtn.getAttribute('data-claim-mission') });
      const invBtn = e.target.closest('[data-invite-id]');
      if (invBtn) {
        const code = getCurrentRoomCodeFn();
        if (code) sendFn({ type: 'invite_friend', friendId: invBtn.getAttribute('data-invite-id'), roomCode: code });
        return;
      }
      const addF = e.target.closest('[data-add-friend]');
      if (addF) return sendFn({ type: 'friend_request', targetId: addF.getAttribute('data-add-friend') });
      const frResp = e.target.closest('[data-fr-resp]');
      if (frResp) return sendFn({ type: 'friend_respond', fromId: frResp.getAttribute('data-fr-id'), accept: frResp.getAttribute('data-fr-resp') === 'accept' });
      const rmF = e.target.closest('[data-remove-friend]');
      if (rmF) return sendFn({ type: 'friend_remove', targetId: rmF.getAttribute('data-remove-friend') });
      const blk = e.target.closest('[data-block-id]');
      if (blk) return sendFn({ type: 'block_player', targetId: blk.getAttribute('data-block-id'), block: true });
      const unblk = e.target.closest('[data-unblock-id]');
      if (unblk) return sendFn({ type: 'block_player', targetId: unblk.getAttribute('data-unblock-id'), block: false });
      const rep = e.target.closest('[data-report-id]');
      if (rep) {
        const reason = window.prompt(`Report ${rep.getAttribute('data-report-name') || 'player'} — reason:`);
        if (reason && reason.trim()) {
          sendFn({ type: 'report_player', targetId: rep.getAttribute('data-report-id'), reason: reason.trim() });
        }
        return;
      }
      const admSt = e.target.closest('[data-adm-status]');
      if (admSt) return sendFn({ type: 'admin_set_status', targetId: admSt.getAttribute('data-adm-uid'), status: admSt.getAttribute('data-adm-status') });
      const admCode = e.target.closest('[data-adm-toggle-code]');
      if (admCode) return sendFn({ type: 'admin_toggle_code', code: admCode.getAttribute('data-adm-toggle-code') });
      const admDelCode = e.target.closest('[data-adm-del-code]');
      if (admDelCode) return sendFn({ type: 'admin_delete_code', code: admDelCode.getAttribute('data-adm-del-code') });
      const admDelStore = e.target.closest('[data-adm-del-store]');
      if (admDelStore) return sendFn({ type: 'admin_delete_store_item', itemId: admDelStore.getAttribute('data-adm-del-store') });
      const admSavePrice = e.target.closest('[data-adm-save-price]');
      if (admSavePrice) {
        const id = admSavePrice.getAttribute('data-adm-save-price');
        const input = document.querySelector(`[data-adm-price-input="${id}"]`);
        if (input) {
          sendFn({ type: 'admin_save_store_item', id, price: Math.max(0, Number(input.value) || 0) });
        }
        return;
      }
      const admSelfCoin = e.target.closest('[data-adm-self-coins]');
      if (admSelfCoin) {
        const amt = Number(admSelfCoin.getAttribute('data-adm-self-coins')) || 0;
        if (amt > 0) sendFn({ type: 'admin_adjust_coins', targetSelf: true, amount: amt, reason: `Admin quick self-grant +${amt}` });
        return;
      }
      const admDelReward = e.target.closest('[data-adm-del-reward]');
      if (admDelReward) return sendFn({ type: 'admin_delete_reward', rewardId: admDelReward.getAttribute('data-adm-del-reward') });
      const admDelMission = e.target.closest('[data-adm-del-mission]');
      if (admDelMission) return sendFn({ type: 'admin_delete_mission', missionId: admDelMission.getAttribute('data-adm-del-mission') });
      const admToggleEv = e.target.closest('[data-adm-toggle-event]');
      if (admToggleEv) return sendFn({ type: 'admin_save_event', toggleId: admToggleEv.getAttribute('data-adm-toggle-event') });
      const admDelEv = e.target.closest('[data-adm-del-event]');
      if (admDelEv) return sendFn({ type: 'admin_delete_event', eventId: admDelEv.getAttribute('data-adm-del-event') });
      const admRes = e.target.closest('[data-adm-resolve]');
      if (admRes) return sendFn({ type: 'admin_resolve_report', reportId: admRes.getAttribute('data-adm-resolve') });
      if (e.target.id === 'btn-adm-end-event') return sendFn({ type: 'admin_save_event', active: false });
      if (e.target.id === 'btn-adm-clear-ann') return sendFn({ type: 'admin_announce', message: '' });
    });

    $('form-redeem-code')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('input-redeem-code');
      const code = input.value.trim();
      if (!code) return;
      sendFn({ type: 'redeem_code', code });
      input.value = '';
    });

    $('profile-tabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-prof-tab]');
      if (!b) return;
      state.profTab = b.getAttribute('data-prof-tab');
      switchTab('profile-tabs', 'data-prof-tab', state.profTab);
      renderProfile();
    });

    $('friends-tabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fr-tab]');
      if (!b) return;
      state.frTab = b.getAttribute('data-fr-tab');
      switchTab('friends-tabs', 'data-fr-tab', state.frTab);
      renderFriends();
    });

    $('lb-tabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lb-cat]');
      if (!b) return;
      state.lbCat = b.getAttribute('data-lb-cat');
      switchTab('lb-tabs', 'data-lb-cat', state.lbCat);
      sendFn({ type: 'get_leaderboard', category: state.lbCat });
    });

    $('admin-tabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-adm-tab]');
      if (!b) return;
      state.admTab = b.getAttribute('data-adm-tab');
      switchTab('admin-tabs', 'data-adm-tab', state.admTab);
      renderAdmin();
    });

    // Dynamic forms inside Friends & Admin
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'form-search-players') {
        e.preventDefault();
        const q = $('input-search-player').value.trim();
        if (q) sendFn({ type: 'search_players', query: q });
      } else if (e.target.id === 'form-adm-self-coin') {
        e.preventDefault();
        const amt = Math.max(1, Math.round(Number($('adm-self-amt').value) || 0));
        if (amt > 0) {
          sendFn({ type: 'admin_adjust_coins', targetSelf: true, amount: amt, reason: `Admin self-grant +${amt}` });
        }
      } else if (e.target.id === 'form-adm-coins') {
        e.preventDefault();
        sendFn({
          type: 'admin_adjust_coins',
          targetId: $('adm-coin-target').value.trim(),
          amount: Number($('adm-coin-amount').value),
          reason: $('adm-coin-reason').value.trim()
        });
        e.target.reset();
      } else if (e.target.id === 'form-adm-code') {
        e.preventDefault();
        sendFn({
          type: 'admin_create_code',
          code: $('adm-code-text').value.trim(),
          coins: Number($('adm-code-coins').value),
          xp: Number($('adm-code-xp').value || 0),
          maxUses: Number($('adm-code-max').value)
        });
        e.target.reset();
      } else if (e.target.id === 'form-adm-store') {
        e.preventDefault();
        sendFn({
          type: 'admin_save_store_item',
          name: $('adm-st-name').value.trim(),
          category: $('adm-st-cat').value,
          price: Number($('adm-st-price').value),
          desc: $('adm-st-desc').value.trim()
        });
        e.target.reset();
      } else if (e.target.id === 'form-adm-reward') {
        e.preventDefault();
        sendFn({
          type: 'admin_save_reward',
          title: $('adm-rw-name').value.trim(),
          rewardType: $('adm-rw-type').value,
          coins: Number($('adm-rw-coins').value),
          xp: Number($('adm-rw-xp').value || 0)
        });
        e.target.reset();
      } else if (e.target.id === 'form-adm-mission') {
        e.preventDefault();
        sendFn({
          type: 'admin_save_mission',
          title: $('adm-ms-name').value.trim(),
          period: $('adm-ms-period').value,
          target: Number($('adm-ms-target').value),
          coins: Number($('adm-ms-coins').value),
          xp: Number($('adm-ms-xp').value || 0)
        });
        e.target.reset();
      } else if (e.target.id === 'form-adm-event') {
        e.preventDefault();
        sendFn({
          type: 'admin_save_event',
          active: true,
          title: $('adm-ev-name').value.trim(),
          xpMult: Number($('adm-ev-xp').value || 2),
          coinMult: Number($('adm-ev-coin').value || 2)
        });
      } else if (e.target.id === 'form-adm-announce') {
        e.preventDefault();
        sendFn({ type: 'admin_announce', text: $('adm-ann-msg').value.trim() });
        e.target.reset();
      }
    });

    // Room invite accept / reject
    $('btn-accept-invite')?.addEventListener('click', () => {
      const inv = state.pendingInvite;
      closeModal('modal-room-invite');
      state.pendingInvite = null;
      if (inv && inv.roomCode) joinRoomFn(inv.roomCode);
    });
    $('btn-reject-invite')?.addEventListener('click', () => {
      closeModal('modal-room-invite');
      state.pendingInvite = null;
    });
  }

  function init(opts = {}) {
    sendFn = opts.send || sendFn;
    toastFn = opts.toast || toastFn;
    joinRoomFn = opts.joinRoom || joinRoomFn;
    getCurrentRoomCodeFn = opts.getCurrentRoomCode || getCurrentRoomCodeFn;
    onAuthChangeFn = opts.onAuthChange || onAuthChangeFn;
    state.token = localStorage.getItem(SESSION_KEY) || null;
    state.isGuest = localStorage.getItem(GUEST_KEY) === '1';
    bindEvents();
    updateAccountHUD();
    // Mandatory Login / Sign Up / Guest gate immediately on first visit
    if (!state.token && !state.isGuest) {
      authModalShownOnce = true;
      openModal('modal-auth');
    }
  }

  function onConnected() {
    if (state.token) {
      sendFn({ type: 'auth_restore', token: state.token });
    } else if (!state.isGuest) {
      authModalShownOnce = true;
      openModal('modal-auth');
    }
    sendFn({ type: 'get_store' });
  }

  window.UnoAccount = {
    init,
    onConnected,
    handleServerMessage,
    getProfile: () => state.profile,
    isSignedIn: () => Boolean(state.profile),
    isGuest: () => Boolean(state.isGuest),
    hasEntered,
    formatNameHTML,
    openAuthModal: () => openModal('modal-auth')
  };
})();
