/**
 * UNO Royale — Main Client Controller
 * Supports Classic, Flip (Light & Dark Side), and Liar (Bluff) modes.
 */
(function () {
  const sound = new window.SoundEngine();
  const confetti = new window.ConfettiEngine(document.getElementById('confetti-canvas'));

  const ICONS = {
    soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
    soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
  };

  const TIMER_STEPS = [20, 25, 35, 45];
  const MODE_ORDER = ['classic', 'flip', 'liar'];
  const MODE_LABELS = { classic: 'Classic', flip: 'Flip', liar: 'Liar' };
  const MODE_TITLES = { classic: 'CLASSIC TABLE', flip: 'UNO FLIP LOUNGE', liar: 'LIAR BLUFF TABLE' };
  const TEAM_FORMAT_ORDER = ['single', '2v2', '3v3'];
  const TEAM_FORMAT_LABELS = { single: 'Single', '2v2': '2v2', '3v3': '3v3' };
  const COLOR_ORDER = {
    red: 0, yellow: 1, green: 2, blue: 3,
    pink: 0, teal: 1, purple: 2, orange: 3,
    wild: 4
  };
  const VALUE_ORDER = {
    '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
    skip: 10, skip_all: 10, reverse: 11, flip: 12,
    draw1: 13, draw2: 14, draw5: 15, wild: 16, wild2: 17, wild4: 18, wild_color: 19
  };

  const state = {
    view: 'home',
    room: null,
    selectedAvatar: localStorage.getItem('uno_royale_avatar') || 'crown',
    createIsPublic: true,
    pendingWildCardUid: null,
    lastTopCardUid: null,
    lastTurnPlayerId: null,
    lastSide: 'light',
    lastRevealKey: null,
    lastTickSecond: null,
    sortedMode: false,
    discardHistory: [],
    timerRaf: null,
    clientServerOffset: 0,
    lastSyncRequestAt: 0,
    // Liar mode UI state
    liarSelectedUids: new Set(),
    liarChosenClaim: '9',
    // Custom Rules UI state (Multi-card play & 7-card swap)
    multiSelectedUids: new Set(),
    pendingSwapAction: null,
    // Performance & graphics preferences
    gfxSetting: localStorage.getItem('uno_royale_gfx') || 'default',
    fpsSetting: localStorage.getItem('uno_royale_fps') || 'auto',
    effectiveGfx: 'high'
  };

  const $ = (id) => document.getElementById(id);
  const appShell = $('app');
  const views = { home: $('view-home'), lobby: $('view-lobby'), game: $('view-game') };
  const floatingUtils = $('floating-utils');
  const connDot = $('conn-dot');
  const inputName = $('input-player-name');
  const inputRoomCode = $('input-room-code');
  const openRoomsList = $('open-rooms-list');
  const fxLayer = $('fx-layer');

  let network;

  function resolveEffectiveGraphics(pref) {
    if (pref === 'low' || pref === 'medium' || pref === 'high') return pref;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    if (mem <= 2 || cores <= 2) return 'low';
    if (mem <= 4 || cores <= 4 || isMobileDevice()) return 'medium';
    return 'high';
  }

  function applyPerformanceSettings() {
    state.effectiveGfx = resolveEffectiveGraphics(state.gfxSetting);
    appShell.dataset.gfx = state.effectiveGfx;
    appShell.dataset.fps = state.fpsSetting;

    const noteMap = {
      default: `Auto detected: ${state.effectiveGfx.toUpperCase()} graphics for your device.`,
      low: 'Minimal GPU effects — best for budget phones and zero lag.',
      medium: 'Balanced visuals and smooth animations.',
      high: 'Full lighting, blur, glossy sheen, color waves, and confetti.'
    };
    const gfxNote = $('gfx-note');
    if (gfxNote) gfxNote.textContent = noteMap[state.gfxSetting] || noteMap.default;

    document.querySelectorAll('[data-gfx-opt]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gfxOpt === state.gfxSetting);
    });
    document.querySelectorAll('[data-fps-opt]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.fpsOpt === state.fpsSetting);
    });
  }

  function init() {
    renderHeroFan();
    renderAvatarPicker();
    buildLiarClaimPicker();
    updateMuteIcons();
    applyPerformanceSettings();

    const savedName = localStorage.getItem('uno_royale_name');
    if (savedName) inputName.value = savedName;

    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      inputRoomCode.value = inviteCode.toUpperCase().slice(0, 6);
      showToast(`Invite loaded for room ${inputRoomCode.value}`);
    }

    bindEvents();
    setupOrientationGate();

    network = new window.UnoNetwork(handleServerMessage, handleConnStatus);
    if (window.UnoAccount) {
      window.UnoAccount.init({
        send: (payload) => network.send(payload),
        toast: (msg, kind) => showToast(msg, kind),
        joinRoom: (code) => {
          const name = (inputName.value || '').trim() || 'Player';
          network.send({ type: 'join_room', code, name, avatar: state.selectedAvatar });
        },
        getCurrentRoomCode: () => (state.room ? state.room.code : null),
        onAuthChange: (profile) => {
          if (profile && profile.username) {
            inputName.value = profile.username;
            inputName.readOnly = !profile.isGuest;
          } else {
            inputName.readOnly = false;
            if (!window.UnoAccount.isGuest()) {
              inputName.value = '';
            } else if (!inputName.value || inputName.value.trim().toLowerCase() === 'naahnotmedude') {
              inputName.value = `Player${Math.floor(1 + Math.random() * 100)}`;
            }
          }
        }
      });
    }
    startTimerLoop();
  }

  function isMobileDevice() {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(navigator.userAgent || '');
    const smallSide = Math.min(window.innerWidth, window.innerHeight) <= 640;
    return coarse || uaMobile || smallSide;
  }

  function updateOrientationGate() {
    const gate = $('rotate-gate');
    if (!gate) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    const shouldLock = isMobileDevice() && isPortrait;
    gate.classList.toggle('hidden', !shouldLock);
    document.body.classList.toggle('is-portrait-locked', shouldLock);
  }

  function setupOrientationGate() {
    updateOrientationGate();

    const onViewportChange = () => {
      updateOrientationGate();
      confetti.resize();
      if (state.room && state.view === 'game') {
        renderHand(state.room);
      }
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', () => {
      setTimeout(onViewportChange, 120);
      setTimeout(onViewportChange, 360);
    });
    if (screen.orientation && screen.orientation.addEventListener) {
      screen.orientation.addEventListener('change', onViewportChange);
    }

    const forceBtn = $('btn-force-landscape');
    if (forceBtn) {
      forceBtn.addEventListener('click', async () => {
        sound.unlock();
        sound.playClick();
        const hint = $('rotate-hint');
        try {
          const el = document.documentElement;
          if (!document.fullscreenElement && el.requestFullscreen) {
            await el.requestFullscreen();
          } else if (!document.fullscreenElement && el.webkitRequestFullscreen) {
            el.webkitRequestFullscreen();
          }
          if (screen.orientation && screen.orientation.lock) {
            await screen.orientation.lock('landscape');
            setTimeout(updateOrientationGate, 180);
            return;
          }
        } catch {
          // Blocked by browser
        }
        if (hint) {
          hint.textContent = 'Auto-lock is restricted by your browser — turn on Auto-Rotate and tilt your phone sideways.';
        }
        showToast('Turn your phone sideways to play in landscape.');
      });
    }
  }

  function renderHeroFan() {
    const sample = [
      { uid: 'h1', color: 'red', value: '7' },
      { uid: 'h2', color: 'yellow', value: 'reverse' },
      { uid: 'h3', color: 'green', value: 'draw2' },
      { uid: 'h4', color: 'wild', value: 'wild4' }
    ];
    $('hero-fan').innerHTML = sample.map((c) => window.UnoCards.renderCardHTML(c, { size: 'md' })).join('');
  }

  function renderAvatarPicker() {
    const keys = ['crown', 'spade', 'diamond', 'star', 'flame'];
    const wrap = $('avatar-picker');
    wrap.innerHTML = keys
      .map(
        (key) => `
      <button type="button" class="avatar-option ${state.selectedAvatar === key ? 'is-selected' : ''}" data-avatar="${key}" role="radio" aria-checked="${state.selectedAvatar === key}" aria-label="${key}">
        ${window.UnoCards.renderAvatarSVG(key)}
      </button>`
      )
      .join('');

    wrap.querySelectorAll('.avatar-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        state.selectedAvatar = btn.dataset.avatar;
        localStorage.setItem('uno_royale_avatar', state.selectedAvatar);
        renderAvatarPicker();
      });
    });
  }

  function buildLiarClaimPicker() {
    const grid = $('lcp-grid');
    if (!grid) return;
    grid.innerHTML = Array.from({ length: 10 }, (_, i) => {
      const val = String(i);
      return `<button type="button" class="lcp-btn ${state.liarChosenClaim === val ? 'is-active' : ''}" data-claim="${val}">${val}</button>`;
    }).join('');

    grid.querySelectorAll('.lcp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playSelect();
        state.liarChosenClaim = btn.dataset.claim;
        grid.querySelectorAll('.lcp-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.claim === state.liarChosenClaim));
        if (state.room) updateLiarThrowButton(state.room);
      });
    });
  }

  function openWildColorPicker(colors, isDark) {
    $('wild-title').textContent = isDark ? 'Choose Dark Color' : 'Choose Color';
    const grid = $('wild-grid');
    grid.innerHTML = colors
      .map((c) => {
        const label = c.charAt(0).toUpperCase() + c.slice(1);
        return `<button type="button" class="wild-quad wq-${c}" data-pick-color="${c}" aria-label="${label}"><span>${label}</span></button>`;
      })
      .join('');

    grid.querySelectorAll('[data-pick-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.pickColor;
        const uid = state.pendingWildCardUid;
        state.pendingWildCardUid = null;
        $('modal-wild').classList.add('hidden');
        if (uid) {
          sound.playColorPick(color);
          network.send({ type: 'play_card', cardUid: uid, chosenColor: color });
        }
      });
    });

    $('modal-wild').classList.remove('hidden');
  }

  function bindEvents() {
    document.addEventListener('pointerdown', () => sound.unlock(), { once: true });

    $('btn-mute-global').addEventListener('click', () => {
      sound.toggleMute();
      updateMuteIcons();
    });
    $('btn-mute-game').addEventListener('click', () => {
      sound.toggleMute();
      updateMuteIcons();
    });

    const openRules = () => {
      sound.playClick();
      $('modal-rules').classList.remove('hidden');
    };
    const closeRules = () => {
      sound.playClick();
      $('modal-rules').classList.add('hidden');
    };
    $('btn-rules-global').addEventListener('click', openRules);
    $('btn-rules-game').addEventListener('click', openRules);
    $('btn-close-rules').addEventListener('click', closeRules);
    $('modal-rules').addEventListener('click', (e) => {
      if (e.target === $('modal-rules')) closeRules();
    });

    // Graphics & FPS settings modal
    const openSettings = () => {
      sound.playClick();
      applyPerformanceSettings();
      $('modal-settings').classList.remove('hidden');
    };
    const closeSettings = () => {
      sound.playClick();
      $('modal-settings').classList.add('hidden');
    };
    $('btn-settings-global').addEventListener('click', openSettings);
    $('btn-settings-game').addEventListener('click', openSettings);
    $('btn-close-settings').addEventListener('click', closeSettings);
    $('modal-settings').addEventListener('click', (e) => {
      if (e.target === $('modal-settings')) closeSettings();
    });

    document.querySelectorAll('[data-gfx-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playSelect();
        state.gfxSetting = btn.dataset.gfxOpt;
        localStorage.setItem('uno_royale_gfx', state.gfxSetting);
        applyPerformanceSettings();
        showToast(`Graphics: ${state.gfxSetting.toUpperCase()}`);
      });
    });

    document.querySelectorAll('[data-fps-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playSelect();
        state.fpsSetting = btn.dataset.fpsOpt;
        localStorage.setItem('uno_royale_fps', state.fpsSetting);
        applyPerformanceSettings();
        showToast(`Frame rate: ${state.fpsSetting === 'auto' ? 'Auto' : state.fpsSetting + ' FPS'}`);
      });
    });

    $('btn-toggle-public').addEventListener('click', () => {
      sound.playClick();
      state.createIsPublic = !state.createIsPublic;
      $('btn-toggle-public').setAttribute('aria-pressed', String(state.createIsPublic));
      $('vis-label').textContent = state.createIsPublic ? 'Public' : 'Private';
    });

    $('btn-create-room').addEventListener('click', () => {
      if (window.UnoAccount && !window.UnoAccount.hasEntered()) {
        window.UnoAccount.openAuthModal();
        showToast('Please log in, sign up, or continue as Guest first.', true);
        return;
      }
      sound.unlock();
      sound.playClick();
      network.send({
        type: 'create_room',
        name: getPlayerName(),
        avatar: state.selectedAvatar,
        isPublic: state.createIsPublic
      });
    });

    inputRoomCode.addEventListener('input', () => {
      inputRoomCode.value = inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });

    $('form-join-code').addEventListener('submit', (e) => {
      e.preventDefault();
      if (window.UnoAccount && !window.UnoAccount.hasEntered()) {
        window.UnoAccount.openAuthModal();
        showToast('Please log in, sign up, or continue as Guest first.', true);
        return;
      }
      sound.unlock();
      const code = inputRoomCode.value.trim().toUpperCase();
      if (code.length < 4) {
        sound.playError();
        showToast('Enter a valid 6-character room code.', true);
        inputRoomCode.focus();
        return;
      }
      sound.playClick();
      network.send({
        type: 'join_room',
        code,
        name: getPlayerName(),
        avatar: state.selectedAvatar
      });
    });

    $('btn-refresh-rooms').addEventListener('click', () => {
      sound.playClick();
      network.send({ type: 'list_rooms' });
    });

    // Lobby controls
    $('btn-lobby-leave').addEventListener('click', leaveRoom);
    $('btn-copy-code').addEventListener('click', copyRoomCode);
    $('btn-hud-copy-code').addEventListener('click', copyRoomCode);
    $('btn-copy-invite').addEventListener('click', copyInviteLink);

    $('btn-cycle-team-format').addEventListener('click', () => {
      if (!isHost() || !state.room) return;
      sound.playSelect();
      const cur = state.room.settings.teamFormat || 'single';
      const next = TEAM_FORMAT_ORDER[(TEAM_FORMAT_ORDER.indexOf(cur) + 1) % TEAM_FORMAT_ORDER.length];
      network.send({ type: 'update_settings', settings: { teamFormat: next } });
    });

    $('btn-cycle-mode').addEventListener('click', () => {
      if (!isHost() || !state.room) return;
      sound.playSelect();
      const cur = state.room.settings.mode || 'classic';
      const next = MODE_ORDER[(MODE_ORDER.indexOf(cur) + 1) % MODE_ORDER.length];
      network.send({ type: 'update_settings', settings: { mode: next } });
    });

    const openCustomRules = () => {
      if (!state.room) return;
      sound.playClick();
      $('modal-custom-rules').classList.remove('hidden');
    };
    const closeCustomRules = () => {
      sound.playClick();
      $('modal-custom-rules').classList.add('hidden');
    };
    $('btn-custom-rules').addEventListener('click', openCustomRules);
    $('btn-close-custom-rules').addEventListener('click', closeCustomRules);
    $('btn-cr-done').addEventListener('click', closeCustomRules);
    $('modal-custom-rules').addEventListener('click', (e) => {
      if (e.target === $('modal-custom-rules')) closeCustomRules();
    });

    $('toggle-stacking').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playSelect();
      network.send({
        type: 'update_settings',
        settings: { stacking: !state.room.settings.stacking }
      });
    });

    $('toggle-draw-until').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playSelect();
      network.send({
        type: 'update_settings',
        settings: { drawUntilPlayable: !state.room.settings.drawUntilPlayable }
      });
    });

    $('toggle-seven-swap').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playSelect();
      network.send({
        type: 'update_settings',
        settings: { ruleSevenSwap: !state.room.settings.ruleSevenSwap }
      });
    });

    $('toggle-multi-play').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playSelect();
      network.send({
        type: 'update_settings',
        settings: { ruleMultiPlay: !state.room.settings.ruleMultiPlay }
      });
    });

    $('btn-cr-select-all').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playSelect();
      network.send({
        type: 'update_settings',
        settings: { stacking: true, drawUntilPlayable: true, ruleSevenSwap: true, ruleMultiPlay: true }
      });
    });

    $('btn-cr-clear-all').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playClick();
      network.send({
        type: 'update_settings',
        settings: { stacking: false, drawUntilPlayable: false, ruleSevenSwap: false, ruleMultiPlay: false }
      });
    });

    $('toggle-lobby-public').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playClick();
      network.send({
        type: 'update_settings',
        settings: { isPublic: !state.room.isPublic }
      });
    });

    $('toggle-timer').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playClick();
      const cur = state.room.settings.turnTimerSec || 25;
      const next = TIMER_STEPS[(TIMER_STEPS.indexOf(cur) + 1) % TIMER_STEPS.length];
      network.send({
        type: 'update_settings',
        settings: { turnTimerSec: next }
      });
    });

    $('btn-fill-bots').addEventListener('click', () => {
      if (!isHost() || !state.room) return;
      sound.playClick();
      const targetCap = state.room.requiredPlayers || state.room.maxPlayers;
      const needed = Math.max(0, targetCap - state.room.players.length);
      for (let i = 0; i < needed; i++) {
        network.send({ type: 'add_bot' });
      }
    });

    $('btn-start-game').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playClick();
      network.send({ type: 'start_game' });
    });

    // Game controls
    $('btn-game-leave').addEventListener('click', leaveRoom);

    $('btn-draw-pile').addEventListener('click', () => {
      if (!state.room || state.room.phase !== 'playing' || state.room.mode === 'liar') return;
      if (state.room.currentPlayerId !== state.room.youId) return;
      if (state.room.drawnCardUid) return;
      sound.playClick();
      network.send({ type: 'draw_card' });
    });

    $('btn-pass-turn').addEventListener('click', () => {
      sound.playClick();
      network.send({ type: 'pass_turn' });
    });

    $('btn-call-uno').addEventListener('click', () => {
      sound.playUnoCall();
      network.send({ type: 'call_uno' });
    });

    $('btn-sort-hand').addEventListener('click', () => {
      sound.playClick();
      state.sortedMode = !state.sortedMode;
      $('btn-sort-hand').textContent = state.sortedMode ? 'Sorted' : 'Sort';
      if (state.room) renderHand(state.room);
    });

    // Liar mode buttons
    $('btn-liar-throw').addEventListener('click', () => {
      if (!state.room || state.room.mode !== 'liar' || !state.room.liar) return;
      if (state.liarSelectedUids.size === 0) return;
      const claim = state.room.liar.mustChooseClaim
        ? state.liarChosenClaim
        : state.room.liar.activeClaim;
      network.send({
        type: 'liar_throw',
        cardUids: Array.from(state.liarSelectedUids),
        claim
      });
      state.liarSelectedUids.clear();
    });

    $('btn-vote-liar').addEventListener('click', () => {
      sound.playClick();
      network.send({ type: 'liar_vote', action: 'liar' });
    });

    $('btn-vote-skip').addEventListener('click', () => {
      sound.playClick();
      network.send({ type: 'liar_vote', action: 'skip_turn' });
    });

    $('btn-vote-skip-all').addEventListener('click', () => {
      sound.playClick();
      network.send({ type: 'liar_vote', action: 'skip_all' });
    });

    // Emotes
    $('btn-emote-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      sound.playClick();
      $('emote-popover').classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#emote-popover') && !e.target.closest('#btn-emote-toggle')) {
        $('emote-popover').classList.add('hidden');
      }
    });

    document.querySelectorAll('.emote-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        network.send({ type: 'emote', emote: btn.dataset.emote });
        $('emote-popover').classList.add('hidden');
      });
    });

    $('btn-multi-play').addEventListener('click', () => {
      if (!state.room || state.room.mode === 'liar') return;
      const uids = Array.from(state.multiSelectedUids);
      if (uids.length === 0) return;
      submitClassicPlay(uids, undefined);
    });

    $('btn-multi-cancel').addEventListener('click', () => {
      sound.playClick();
      state.multiSelectedUids.clear();
      if (state.room) renderHand(state.room);
    });

    $('btn-cancel-swap').addEventListener('click', () => {
      sound.playClick();
      state.pendingSwapAction = null;
      $('modal-swap-player').classList.add('hidden');
    });

    const closeAlert = () => {
      sound.playClick();
      $('modal-alert').classList.add('hidden');
    };
    $('btn-close-alert').addEventListener('click', closeAlert);
    $('modal-alert').addEventListener('click', (e) => {
      if (e.target === $('modal-alert')) closeAlert();
    });

    const closePeek = () => {
      sound.playClick();
      $('modal-teammate-peek').classList.add('hidden');
    };
    $('btn-close-peek').addEventListener('click', closePeek);
    $('modal-teammate-peek').addEventListener('click', (e) => {
      if (e.target === $('modal-teammate-peek')) closePeek();
    });

    $('btn-cancel-wild').addEventListener('click', () => {
      sound.playClick();
      state.pendingWildCardUid = null;
      $('modal-wild').classList.add('hidden');
    });

    $('btn-results-rematch').addEventListener('click', () => {
      sound.playClick();
      confetti.stop();
      network.send({ type: 'start_game' });
    });

    $('btn-results-lobby').addEventListener('click', () => {
      sound.playClick();
      confetti.stop();
      network.send({ type: 'return_lobby' });
    });

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        $('modal-rules').classList.add('hidden');
        $('modal-custom-rules').classList.add('hidden');
        $('modal-swap-player').classList.add('hidden');
        $('modal-alert').classList.add('hidden');
        $('modal-teammate-peek').classList.add('hidden');
        $('modal-wild').classList.add('hidden');
        $('emote-popover').classList.add('hidden');
        state.pendingWildCardUid = null;
        state.pendingSwapAction = null;
      }
      if (state.view !== 'game' || !state.room || state.room.phase !== 'playing') return;
      if (state.room.mode !== 'liar') {
        if (e.key.toLowerCase() === 'u') {
          const you = getSelf();
          if (you && you.hand && you.hand.length <= 2 && !you.calledUno) {
            sound.playUnoCall();
            network.send({ type: 'call_uno' });
          }
        }
        if (e.key === ' ') {
          e.preventDefault();
          if (state.room.currentPlayerId === state.room.youId && !state.room.drawnCardUid) {
            network.send({ type: 'draw_card' });
          }
        }
      }
    });
  }

  function getPlayerName() {
    const val = inputName.value.trim().slice(0, 18);
    if (val) {
      localStorage.setItem('uno_royale_name', val);
      return val;
    }
    const fallback = `Player ${Math.floor(10 + Math.random() * 89)}`;
    inputName.value = fallback;
    localStorage.setItem('uno_royale_name', fallback);
    return fallback;
  }

  function isHost() {
    return state.room && state.room.hostId === state.room.youId;
  }

  function getSelf() {
    if (!state.room) return null;
    return state.room.players.find((p) => p.id === state.room.youId) || null;
  }

  function leaveRoom() {
    sound.playClick();
    confetti.stop();
    sessionStorage.removeItem('uno_room_code');
    sessionStorage.removeItem('uno_player_token');
    state.room = null;
    state.discardHistory = [];
    state.liarSelectedUids.clear();
    state.lastRevealKey = null;
    network.send({ type: 'leave_room' });
    switchView('home');
    appShell.dataset.activeColor = 'emerald';
    appShell.dataset.side = 'light';
    appShell.dataset.mode = 'classic';
  }

  function copyRoomCode() {
    if (!state.room) return;
    copyText(state.room.code, `Copied room code ${state.room.code}`);
  }

  function copyInviteLink() {
    if (!state.room) return;
    const url = `${window.location.origin}/?room=${state.room.code}`;
    copyText(url, 'Invite link copied — share with up to 6 friends!');
  }

  function copyText(text, successMsg) {
    sound.playClick();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, msg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(msg);
    } catch {
      showToast(text);
    }
    document.body.removeChild(ta);
  }

  function updateMuteIcons() {
    const html = sound.muted ? ICONS.soundOff : ICONS.soundOn;
    $('btn-mute-global').innerHTML = html;
    $('btn-mute-game').innerHTML = html;
  }

  function switchView(next) {
    state.view = next;
    Object.entries(views).forEach(([key, el]) => {
      el.classList.toggle('is-active', key === next);
    });
    floatingUtils.classList.toggle('hidden', next === 'game');
    if (next !== 'game') {
      $('modal-wild').classList.add('hidden');
      $('modal-swap-player').classList.add('hidden');
      $('modal-results').classList.add('hidden');
      $('modal-liar-reveal').classList.add('hidden');
      $('emote-popover').classList.add('hidden');
      state.pendingSwapAction = null;
    }
    if (next !== 'lobby') {
      $('modal-custom-rules').classList.add('hidden');
    }
  }

  function handleConnStatus(status) {
    connDot.classList.remove('is-connecting', 'is-disconnected');
    if (status === 'connecting') connDot.classList.add('is-connecting');
    if (status === 'disconnected') connDot.classList.add('is-disconnected');
    if (status === 'connected' && window.UnoAccount) {
      window.UnoAccount.onConnected();
    }
  }

  function handleServerMessage(msg) {
    if (window.UnoAccount && window.UnoAccount.handleServerMessage(msg)) {
      return;
    }
    switch (msg.type) {
      case 'pong':
        if (network && network.handlePong) network.handlePong();
        if (msg.serverNow) state.clientServerOffset = msg.serverNow - Date.now();
        break;

      case 'rooms':
        renderOpenRooms(msg.rooms || []);
        break;

      case 'joined':
        sessionStorage.setItem('uno_room_code', msg.roomCode);
        sessionStorage.setItem('uno_player_token', msg.token);
        if (window.location.search.includes('room=')) {
          window.history.replaceState({}, '', '/');
        }
        if (!msg.reconnected) sound.playJoin();
        else showToast(`Reconnected to room ${msg.roomCode}`);
        applyRoomState(msg.state);
        break;

      case 'state':
        applyRoomState(msg.state, msg.fx);
        break;

      case 'fx':
        processFxEvents(msg.fx || []);
        break;

      case 'left':
        sessionStorage.removeItem('uno_room_code');
        sessionStorage.removeItem('uno_player_token');
        break;

      case 'reconnect_failed':
        sessionStorage.removeItem('uno_room_code');
        sessionStorage.removeItem('uno_player_token');
        if (state.view !== 'home' || state.room) {
          confetti.stop();
          state.room = null;
          state.liarSelectedUids.clear();
          state.lastRevealKey = null;
          switchView('home');
          appShell.dataset.activeColor = 'emerald';
          appShell.dataset.side = 'light';
          appShell.dataset.mode = 'classic';
          showToast(msg.reason || 'Room expired or server restarted — create or join a new room.', true);
        }
        break;

      case 'kicked':
        sessionStorage.removeItem('uno_room_code');
        sessionStorage.removeItem('uno_player_token');
        state.room = null;
        switchView('home');
        sound.playError();
        showToast(msg.message || 'Removed from room.', true);
        break;

      case 'error':
        sound.playError();
        if (msg.modal) {
          $('alert-title').textContent = msg.title || 'Cannot Start Match';
          $('alert-message').textContent = msg.message || 'Please check room requirements.';
          $('modal-alert').classList.remove('hidden');
        } else {
          showToast(msg.message || 'Action unavailable.', true);
        }
        break;

      default:
        break;
    }
  }

  function renderOpenRooms(rooms) {
    if (!rooms.length) {
      openRoomsList.innerHTML = `<div class="empty-rooms">No open tables yet — create one to start a match.</div>`;
      return;
    }

    openRoomsList.innerHTML = rooms
      .map((r) => {
        const pips = Array.from({ length: r.maxPlayers }, (_, i) => `<span class="seat-pip ${i < r.playerCount ? 'filled' : ''}"></span>`).join('');
        const modeTag = MODE_LABELS[r.mode] || 'Classic';
        const fmtTag = r.teamFormat && r.teamFormat !== 'single' ? ` · ${r.teamFormat.toUpperCase()}` : '';
        const vip = isVipName(r.hostName);
        return `<div class="room-row ${vip ? 'is-vip' : ''}">
          <div class="room-row-info">
            <span class="room-row-title">${renderPlayerNameHTML(r.hostName)}'s Table</span>
            <span class="room-row-meta">
              <span class="seat-pips">${pips}</span>
              <span>${r.playerCount}/${r.maxPlayers}</span>
              <span>${modeTag}${fmtTag}</span>
            </span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-join-code="${r.code}">Join</button>
        </div>`;
      })
      .join('');

    openRoomsList.querySelectorAll('[data-join-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.unlock();
        sound.playClick();
        network.send({
          type: 'join_room',
          code: btn.dataset.joinCode,
          name: getPlayerName(),
          avatar: state.selectedAvatar
        });
      });
    });
  }

  function applyRoomState(room, fxList = null) {
    const prevTopUid = state.lastTopCardUid;
    const prevTurnId = state.lastTurnPlayerId;
    const prevPhase = state.room ? state.room.phase : null;
    const prevSide = state.lastSide;
    const mode = room.mode || (room.settings && room.settings.mode) || 'classic';

    if (room.serverNow) {
      state.clientServerOffset = room.serverNow - Date.now();
    }

    if (mode !== 'liar' && room.topCard && room.topCard.uid !== prevTopUid) {
      if (state.room && state.room.topCard && room.side === prevSide) {
        state.discardHistory.push({
          card: state.room.topCard,
          rot: (Math.random() - 0.5) * 18
        });
        if (state.discardHistory.length > 3) state.discardHistory.shift();
      } else if (room.side !== prevSide) {
        state.discardHistory = [];
      }
    }
    if (room.phase === 'lobby' || (prevPhase !== 'playing' && room.phase === 'playing')) {
      state.discardHistory = [];
      state.liarSelectedUids.clear();
      state.multiSelectedUids.clear();
      state.pendingSwapAction = null;
      state.lastRevealKey = null;
      $('modal-swap-player').classList.add('hidden');
    }

    if (mode !== 'liar' && (room.side !== prevSide || room.currentPlayerId !== room.youId || room.pendingDraw > 0 || room.drawnCardUid)) {
      state.multiSelectedUids.clear();
      if (room.currentPlayerId !== room.youId) {
        state.pendingSwapAction = null;
        $('modal-swap-player').classList.add('hidden');
      }
    }

    // Drop any liar selected uids that are no longer in player's hand
    if (mode === 'liar') {
      const you = room.players.find((p) => p.id === room.youId);
      const handSet = new Set(you && you.hand ? you.hand.map((c) => c.uid) : []);
      for (const uid of Array.from(state.liarSelectedUids)) {
        if (!handSet.has(uid)) state.liarSelectedUids.delete(uid);
      }
    } else if (state.multiSelectedUids.size > 0) {
      const you = room.players.find((p) => p.id === room.youId);
      const handSet = new Set(you && you.hand ? you.hand.map((c) => c.uid) : []);
      for (const uid of Array.from(state.multiSelectedUids)) {
        if (!handSet.has(uid)) state.multiSelectedUids.delete(uid);
      }
    }

    state.room = room;
    appShell.dataset.mode = mode;
    appShell.dataset.side = mode === 'flip' ? (room.side || 'light') : 'light';

    if (room.phase === 'lobby') {
      switchView('lobby');
      appShell.dataset.activeColor = 'emerald';
      renderLobby(room);
    } else {
      if (state.view !== 'game') switchView('game');
      appShell.dataset.activeColor = mode === 'liar' ? 'emerald' : (room.currentColor || 'emerald');
      renderGameTable(room, prevTopUid);

      if (room.phase === 'finished') {
        $('modal-liar-reveal').classList.add('hidden');
        renderResultsModal(room);
      } else {
        $('modal-results').classList.add('hidden');
        confetti.stop();
      }

      if (
        room.phase === 'playing' &&
        room.currentPlayerId === room.youId &&
        prevTurnId !== room.youId &&
        (!room.liar || room.liar.subPhase === 'play')
      ) {
        sound.playYourTurn();
        state.lastTickSecond = null;
      }
    }

    state.lastTopCardUid = room.topCard ? room.topCard.uid : null;
    state.lastTurnPlayerId = room.currentPlayerId;
    state.lastSide = room.side || 'light';

    if (fxList && fxList.length > 0) {
      processFxEvents(fxList);
    }
  }

  function renderLobby(room) {
    const teamFormat = room.teamFormat || (room.settings && room.settings.teamFormat) || 'single';
    const isTeam = teamFormat === '2v2' || teamFormat === '3v3';
    const reqCap = room.requiredPlayers || room.maxPlayers;
    const perTeam = isTeam ? reqCap / 2 : 0;
    const tc = room.teamCounts || { A: 0, B: 0, none: 0 };

    $('lobby-room-code').textContent = room.code;
    $('lobby-seat-count').textContent = isTeam
      ? `${room.players.length} / ${reqCap}`
      : `${room.players.length} / ${room.maxPlayers}`;
    const host = isHost();
    const mode = room.settings.mode || 'classic';

    $('lobby-mode-title').textContent = isTeam
      ? `${teamFormat.toUpperCase()} · ${MODE_TITLES[mode] || 'TABLE'}`
      : (MODE_TITLES[mode] || 'CLASSIC TABLE');
    $('lobby-status-text').textContent = isTeam
      ? `Team A (${tc.A}/${perTeam}) vs Team B (${tc.B}/${perTeam}) — ${teamFormat === '3v3' ? '2 finishers win!' : '1 finisher wins!'} Tap team badge to swap.`
      : room.players.length < 2
      ? 'Invite friends or add AI bots (at least 2 seats to start)'
      : host
      ? `${room.players.length} seated — Mode: ${MODE_LABELS[mode]}`
      : `Waiting for host · Mode: ${MODE_LABELS[mode]}`;

    const seatsEl = $('lobby-seats');
    const displaySeats = isTeam ? Math.max(reqCap, room.players.length) : room.maxPlayers;
    seatsEl.classList.toggle('is-seven', displaySeats >= 7);
    const items = [];
    for (let i = 0; i < displaySeats; i++) {
      const p = room.players[i];
      if (p) {
        const isYou = p.id === room.youId;
        const pIsHost = p.id === room.hostId;
        const canRemove = host && !isYou;
        const canSwapTeam = isTeam && (isYou || host);
        const vip = isVipName(p.name);
        const frameCls = (p.cosmetics && p.cosmetics.frameClass) || '';
        const titleTxt = (p.cosmetics && p.cosmetics.titleText) || '';
        const teamCls = isTeam && p.team ? `is-team-${p.team.toLowerCase()}` : '';
        items.push(`<div class="lobby-seat ${isYou ? 'is-you' : ''} ${vip ? 'is-vip' : ''} ${teamCls}" style="--seat-color:${p.accent}">
          ${canRemove ? `<button type="button" class="lobby-seat-kick" data-kick="${p.id}" title="Remove player" aria-label="Remove ${escapeHtml(p.name)}">×</button>` : ''}
          <div class="lobby-seat-avatar ${escapeHtml(frameCls)}">${window.UnoCards.renderAvatarSVG((p.cosmetics && p.cosmetics.avatar) || p.avatar)}</div>
          <span class="lobby-seat-name ${vip ? 'is-vip-name' : ''}">${renderPlayerNameHTML(p.name)}${isYou ? `<span class="seat-you-suffix">${vip ? 'You' : ' (You)'}</span>` : ''}</span>
          ${titleTxt ? `<span class="acct-title-tag">${escapeHtml(titleTxt)}</span>` : ''}
          ${
            isTeam
              ? `<button type="button" class="team-swap-pill ${p.team === 'B' ? 'is-b' : 'is-a'}" data-swap-team="${p.id}" ${canSwapTeam ? '' : 'disabled'} title="${canSwapTeam ? 'Tap to swap team' : ''}">TEAM ${p.team || '?'} ${canSwapTeam ? '⇄' : ''}</button>`
              : ''
          }
          ${
            pIsHost
              ? `<span class="lobby-seat-tag">Host</span>`
              : p.isBot
              ? `<span class="lobby-seat-tag is-bot">AI Bot</span>`
              : `<span class="lobby-seat-tag">Ready</span>`
          }
        </div>`);
      } else {
        items.push(`<div class="lobby-seat is-empty">
          <span class="empty-seat-label">Seat ${i + 1}</span>
          ${host ? `<button type="button" class="btn-add-bot-seat" data-add-bot="1">+ Add Bot</button>` : `<span class="empty-seat-label">Open</span>`}
        </div>`);
      }
    }
    seatsEl.innerHTML = items.join('');

    seatsEl.querySelectorAll('[data-add-bot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        network.send({ type: 'add_bot' });
      });
    });

    seatsEl.querySelectorAll('[data-kick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        network.send({ type: 'kick_player', targetId: btn.dataset.kick });
      });
    });

    seatsEl.querySelectorAll('[data-swap-team]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playSelect();
        network.send({ type: 'set_team', targetId: btn.dataset.swapTeam, team: 'swap' });
      });
    });

    // Team Format button (Single / 2v2 / 3v3)
    const tfBtn = $('btn-cycle-team-format');
    if (tfBtn) {
      tfBtn.dataset.format = teamFormat;
      tfBtn.disabled = !host;
      $('label-team-format').textContent = TEAM_FORMAT_LABELS[teamFormat] || 'Single';
    }

    // Mode toggle button
    const modeBtn = $('btn-cycle-mode');
    modeBtn.dataset.mode = mode;
    modeBtn.disabled = !host;
    $('label-game-mode').textContent = MODE_LABELS[mode] || 'Classic';

    // Custom Rules button (left of Mode toggle) & modal toggles
    const isLiar = mode === 'liar';
    const customBtn = $('btn-custom-rules');
    customBtn.classList.toggle('hidden', isLiar);

    const activeCustomCount = [
      Boolean(room.settings.stacking),
      Boolean(room.settings.drawUntilPlayable),
      Boolean(room.settings.ruleSevenSwap),
      Boolean(room.settings.ruleMultiPlay)
    ].filter(Boolean).length;
    const countPill = $('custom-rules-count');
    if (countPill) {
      countPill.textContent = String(activeCustomCount);
      countPill.classList.toggle('is-zero', activeCustomCount === 0);
    }

    $('label-stacking').textContent =
      mode === 'flip' ? 'Stacking (+1/+2/+4 · Dark +5)' : 'Stacking (+2 / +4)';
    $('toggle-stacking').setAttribute('aria-pressed', String(Boolean(room.settings.stacking)));
    $('toggle-draw-until').setAttribute('aria-pressed', String(Boolean(room.settings.drawUntilPlayable)));
    $('toggle-seven-swap').setAttribute('aria-pressed', String(Boolean(room.settings.ruleSevenSwap)));
    $('toggle-multi-play').setAttribute('aria-pressed', String(Boolean(room.settings.ruleMultiPlay)));
    $('toggle-lobby-public').setAttribute('aria-pressed', String(room.isPublic));
    $('label-lobby-public').textContent = room.isPublic ? 'Public Table' : 'Private Table';
    $('label-timer').textContent = `${room.settings.turnTimerSec || 25}s Turn Timer`;

    const crSub = $('cr-modal-sub');
    if (crSub) {
      crSub.textContent = host
        ? 'Select one or more house rules for Classic & Flip.'
        : 'Viewing host custom rules (read-only).';
    }
    const crBulk = $('cr-bulk-btns');
    if (crBulk) crBulk.classList.toggle('hidden', !host);

    ['toggle-stacking', 'toggle-draw-until', 'toggle-seven-swap', 'toggle-multi-play', 'toggle-timer', 'toggle-lobby-public'].forEach((id) => {
      $(id).disabled = !host;
    });
    if (isLiar) {
      $('modal-custom-rules').classList.add('hidden');
    }

    const btnFill = $('btn-fill-bots');
    btnFill.classList.toggle('hidden', !host || room.players.length >= reqCap);

    const btnStart = $('btn-start-game');
    if (host) {
      if (isTeam) {
        // Keep clickable so server returns clear modal popup when count != 4/6 or teams unbalanced!
        btnStart.disabled = false;
        const ready =
          room.players.length === reqCap && tc.none === 0 && tc.A === perTeam && tc.B === perTeam;
        btnStart.textContent = ready ? 'Start Match' : `Start ${teamFormat}`;
      } else {
        btnStart.disabled = room.players.length < room.minPlayers;
        btnStart.textContent = room.players.length < 2 ? 'Need 2+ Players' : 'Start Match';
      }
    } else {
      btnStart.disabled = true;
      btnStart.textContent = 'Waiting for Host';
    }
  }

  function getSeatPositions(count) {
    if (count === 1) return ['pos-top'];
    if (count === 2) return ['pos-top-left', 'pos-top-right'];
    if (count === 3) return ['pos-left', 'pos-top', 'pos-right'];
    if (count === 4) return ['pos-left-low', 'pos-top-left', 'pos-top-right', 'pos-right-low'];
    if (count === 5) return ['pos-left-far', 'pos-left-high', 'pos-top', 'pos-right-high', 'pos-right-far'];
    return ['pos-left-far', 'pos-left-high', 'pos-top-left-wide', 'pos-top-right-wide', 'pos-right-high', 'pos-right-far'];
  }

  function shortCardGlyph(value) {
    switch (value) {
      case 'skip': return '⊘';
      case 'skip_all': return '⊘*';
      case 'reverse': return '⇄';
      case 'flip': return '↻';
      case 'draw1': return '+1';
      case 'draw2': return '+2';
      case 'draw5': return '+5';
      case 'wild': return 'W';
      case 'wild2': return 'W2';
      case 'wild4': return 'W4';
      case 'wild_color': return 'WC';
      default: return String(value);
    }
  }

  function openTeammatePeek(player) {
    if (!player || !Array.isArray(player.teammateHand)) return;
    $('peek-kicker').textContent = `TEAM ${player.team || 'A'} · TEAMMATE HAND (${player.teammateHand.length})`;
    $('peek-title').innerHTML = renderPlayerNameHTML(player.name);
    const grid = $('peek-cards-grid');
    grid.innerHTML = player.teammateHand
      .map((c) => window.UnoCards.renderCardHTML(c, { size: 'sm' }))
      .join('');
    sound.playSelect();
    $('modal-teammate-peek').classList.remove('hidden');
  }

  function renderOpponents(room) {
    const isLiar = room.mode === 'liar';
    const isTeam = Boolean(room.isTeamMode);
    const youIndex = room.players.findIndex((p) => p.id === room.youId);
    const opponents = [];
    for (let offset = 1; offset < room.players.length; offset++) {
      opponents.push(room.players[(youIndex + offset) % room.players.length]);
    }
    const positions = getSeatPositions(opponents.length);
    const oppLayer = $('opponents-layer');

    oppLayer.innerHTML = opponents
      .map((p, idx) => {
        const isFinished = Boolean(p.finishedRank && p.finishedRank > 0);
        const isActive =
          room.phase === 'playing' &&
          !isFinished &&
          (!isLiar || (room.liar && room.liar.subPhase === 'play')) &&
          room.currentPlayerId === p.id;
        const canSeeHand = Boolean(isTeam && p.isTeammate && Array.isArray(p.teammateHand) && !isFinished);
        const oppSkin = escapeHtml((p.cosmetics && p.cosmetics.cardSkinClass) || '');
        const miniCount = isFinished ? 0 : Math.min(p.cardCount, 5);
        const miniCards = Array.from({ length: miniCount }, () => `<span class="opp-mini-card ${oppSkin}"></span>`).join('');
        const rankLabel = isFinished ? `#${p.finishedRank}` : '';
        const vip = isVipName(p.name);
        const teamCls = isTeam && p.team ? `is-team-${p.team.toLowerCase()}` : '';

        let teammateFanHtml = '';
        if (canSeeHand && p.teammateHand.length > 0) {
          const shown = p.teammateHand.slice(0, 8);
          const extra = p.teammateHand.length - shown.length;
          teammateFanHtml = `<button type="button" class="teammate-hand-strip" data-peek-player="${p.id}" title="Tap to view all of ${escapeHtml(p.name)}'s cards">
            ${shown.map((c) => `<span class="tm-mini-card tm-c-${c.color}">${shortCardGlyph(c.value)}</span>`).join('')}
            ${extra > 0 ? `<span class="tm-mini-more">+${extra}</span>` : ''}
          </button>`;
        }

        return `<div class="opponent-seat ${positions[idx]} ${isActive ? 'is-active' : ''} ${isFinished ? 'is-finished' : ''} ${vip ? 'is-vip-seat' : ''} ${teamCls} ${p.isTeammate ? 'is-ally' : ''} ${!p.connected ? 'is-disconnected' : ''}" data-seat-player="${p.id}" style="--seat-color:${p.accent}">
          <div class="opp-card ${vip ? 'is-vip' : ''} ${teamCls}">
            ${isFinished ? `<span class="opp-rank-badge rank-${p.finishedRank}">${isTeam ? 'DONE' : `${rankLabel} DONE`}</span>` : ''}
            ${!isFinished && isTeam && p.team ? `<span class="opp-team-badge is-${p.team.toLowerCase()}">${p.isTeammate ? `ALLY · ${p.team}` : `TEAM ${p.team}`}</span>` : ''}
            ${!isFinished && !isLiar && p.calledUno && p.cardCount === 1 ? `<span class="opp-uno-badge">UNO!</span>` : ''}
            ${!isFinished && isLiar && p.votedSkipAll ? `<span class="opp-skip-badge">SKIP ALL</span>` : ''}
            <div class="seat-avatar-wrap">
              <svg class="timer-ring" viewBox="0 0 60 60">
                <circle class="tr-bg" cx="30" cy="30" r="27"/>
                <circle class="tr-fg" data-timer-for="${p.id}" cx="30" cy="30" r="27"/>
              </svg>
              <div class="seat-avatar ${escapeHtml((p.cosmetics && p.cosmetics.frameClass) || '')}">${window.UnoCards.renderAvatarSVG((p.cosmetics && p.cosmetics.avatar) || p.avatar)}</div>
            </div>
            <div class="opp-info">
              <div class="opp-name-row">
                <span class="opp-name ${vip ? 'is-vip-name' : ''}">${renderPlayerNameHTML(p.name)}</span>
                ${p.isBot ? `<span class="opp-bot-dot">BOT</span>` : ''}
              </div>
              <div class="opp-cards-row">
                ${isFinished ? `<span class="opp-count">Spectating</span>` : `<div class="opp-mini-fan">${miniCards}</div><span class="opp-count">${p.cardCount}</span>`}
              </div>
            </div>
          </div>
          ${teammateFanHtml}
          ${!isLiar && !isFinished && p.canCatch ? `<button type="button" class="btn-catch-uno" data-catch="${p.id}">CATCH!</button>` : ''}
        </div>`;
      })
      .join('');

    oppLayer.querySelectorAll('[data-catch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        network.send({ type: 'catch_uno', targetId: btn.dataset.catch });
      });
    });

    oppLayer.querySelectorAll('[data-peek-player]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = room.players.find((pl) => pl.id === btn.dataset.peekPlayer);
        if (target) openTeammatePeek(target);
      });
    });
  }

  function renderGameTable(room, prevTopUid) {
    const mode = room.mode || 'classic';
    const isLiar = mode === 'liar';
    const isFlip = mode === 'flip';
    const isTeam = Boolean(room.isTeamMode);
    const fmtPrefix = isTeam ? `${(room.teamFormat || '').toUpperCase()} · ` : '';

    $('hud-room-code').textContent = room.code;
    $('hud-round').textContent = room.roundNumber || 1;
    $('hud-mode-label').textContent = isFlip
      ? `${fmtPrefix}FLIP · ${(room.side || 'light').toUpperCase()}`
      : `${fmtPrefix}${mode.toUpperCase()}`;

    const tsHud = $('hud-team-scores');
    if (tsHud) {
      tsHud.classList.toggle('hidden', !isTeam);
      if (isTeam) {
        const ts = room.teamScores || { A: 0, B: 0 };
        const tf = room.teamFinished || { A: 0, B: 0 };
        const goal = room.teamWinGoal || 1;
        $('hud-score-a').textContent = goal > 1 ? `A ${ts.A} (${tf.A}/${goal})` : `A ${ts.A}`;
        $('hud-score-b').textContent = goal > 1 ? `(${tf.B}/${goal}) ${ts.B} B` : `${ts.B} B`;
      }
    }

    $('action-ticker').innerHTML = highlightVipInTextHTML(room.lastActionText || 'Game in progress');

    // Switch arena & bottom controls by mode
    $('center-arena').classList.toggle('hidden', isLiar);
    $('liar-center-arena').classList.toggle('hidden', !isLiar);
    $('dock-classic-controls').classList.toggle('hidden', isLiar);
    $('dock-liar-controls').classList.toggle('hidden', !isLiar);

    renderOpponents(room);

    if (isLiar) {
      renderLiarTable(room);
    } else {
      renderClassicOrFlipTable(room, prevTopUid);
    }

    renderHand(room);
  }

  function renderClassicOrFlipTable(room, prevTopUid) {
    const isFlip = room.mode === 'flip';
    const side = isFlip ? (room.side || 'light') : 'light';

    const sidePill = $('side-indicator-pill');
    sidePill.classList.toggle('hidden', !isFlip);
    sidePill.textContent = side === 'dark' ? 'DARK SIDE' : 'LIGHT SIDE';

    $('direction-orbit').dataset.dir = String(room.direction || 1);
    $('deck-top').innerHTML = window.UnoCards.renderCardBackHTML('lg', side);
    $('deck-count').textContent = room.deckCount;

    const isMyTurn = room.phase === 'playing' && room.currentPlayerId === room.youId;
    const drawBtn = $('btn-draw-pile');
    drawBtn.disabled = !isMyTurn || Boolean(room.drawnCardUid);
    drawBtn.classList.toggle('can-draw', isMyTurn && !room.drawnCardUid);
    drawBtn.classList.toggle('is-penalty', isMyTurn && room.pendingDraw > 0);
    $('deck-cta').textContent = room.pendingDraw > 0 ? `DRAW +${room.pendingDraw}` : 'DRAW';

    const pdb = $('pending-draw-banner');
    if (room.pendingDraw > 0) {
      pdb.classList.remove('hidden');
      $('pdb-value').textContent = `+${room.pendingDraw}`;
    } else {
      pdb.classList.add('hidden');
    }

    $('discard-underlay').innerHTML = state.discardHistory
      .map(
        (h) =>
          `<div style="position:absolute;inset:0;transform:rotate(${h.rot}deg)">${window.UnoCards.renderCardHTML(h.card, { size: 'lg' })}</div>`
      )
      .join('');

    const isNewTop = room.topCard && room.topCard.uid !== prevTopUid;
    $('discard-top').innerHTML = window.UnoCards.renderCardHTML(room.topCard, {
      size: 'lg',
      extraClass: isNewTop ? 'is-landed' : ''
    });

    const acb = $('active-color-badge');
    acb.dataset.color = room.currentColor || 'red';
    $('active-color-name').textContent = (room.currentColor || 'red').toUpperCase();

    const you = getSelf();
    if (you) {
      const vip = isVipName(you.name);
      $('self-avatar-wrap').style.setProperty('--seat-color', you.accent);
      const selfFrame = (you.cosmetics && you.cosmetics.frameClass) || '';
      $('self-avatar').className = `seat-avatar ${selfFrame}`;
      $('self-avatar').innerHTML = window.UnoCards.renderAvatarSVG((you.cosmetics && you.cosmetics.avatar) || you.avatar);
      $('self-name').classList.toggle('is-vip-name', vip);
      $('self-name').innerHTML = renderPlayerNameHTML(you.name);
      $('self-badge').classList.toggle('is-vip', vip);
      $('self-badge').classList.toggle('is-team-a', Boolean(room.isTeamMode && you.team === 'A'));
      $('self-badge').classList.toggle('is-team-b', Boolean(room.isTeamMode && you.team === 'B'));
      $('self-badge').classList.toggle('is-active', isMyTurn);
      $('self-turn-hint').textContent = isMyTurn
        ? room.drawnCardUid
          ? 'Play drawn card or pass'
          : room.pendingDraw > 0
          ? `Stack or draw +${room.pendingDraw}`
          : 'Your turn!'
        : `Waiting...`;

      $('btn-pass-turn').classList.toggle('hidden', !(isMyTurn && room.drawnCardUid));

      const unoBtn = $('btn-call-uno');
      const canCall = room.phase === 'playing' && you.hand && you.hand.length <= 2 && !you.calledUno;
      const isSafe = you.calledUno && you.hand && you.hand.length <= 2;
      unoBtn.disabled = !canCall;
      unoBtn.classList.toggle('is-ready', canCall);
      unoBtn.classList.toggle('is-safe', isSafe);
    }
  }

  function renderLiarTable(room) {
    const liar = room.liar;
    if (!liar) return;

    const isMyTurn = room.phase === 'playing' && liar.subPhase === 'play' && room.currentPlayerId === room.youId;

    // Claim banner
    if (liar.mustChooseClaim) {
      $('lcb-kicker').textContent = isMyTurn ? 'PICK NEW CLAIM' : 'NEW ROUND';
      $('lcb-num').textContent = isMyTurn ? state.liarChosenClaim : '?';
    } else {
      $('lcb-kicker').textContent = 'ACTIVE CLAIM';
      $('lcb-num').textContent = liar.activeClaim !== null ? liar.activeClaim : '?';
    }

    // Face-down pile
    const stackEl = $('liar-pile-stack');
    if (liar.tableCount === 0) {
      stackEl.innerHTML = `<div class="liar-pile-empty">Empty</div>`;
    } else {
      const show = Math.min(liar.tableCount, 5);
      stackEl.innerHTML = Array.from({ length: show }, (_, i) => {
        const rot = ((i * 7) % 14) - 7;
        const off = i * -2;
        return `<div style="position:absolute;transform:translate(${off}px,${off}px) rotate(${rot}deg)">${window.UnoCards.renderCardBackHTML('lg', 'light')}</div>`;
      }).join('');
    }
    $('liar-pile-count').textContent = `${liar.tableCount} ON TABLE`;

    // Last throw banner
    const ltEl = $('liar-last-throw');
    if (liar.lastThrow && liar.subPhase === 'play') {
      ltEl.classList.remove('hidden');
      const ltMsg = liar.isFinalCheck
        ? `${liar.lastThrow.playerName} played LAST card(s) as [${liar.lastThrow.claim}]!`
        : `Last: ${liar.lastThrow.playerName} threw ${liar.lastThrow.count}× [${liar.lastThrow.claim}]`;
      ltEl.innerHTML = highlightVipInTextHTML(ltMsg);
    } else {
      ltEl.classList.add('hidden');
    }

    // Action Bar:
    // - LIAR!     -> visible to ALL players except the last thrower
    // - SKIP TURN -> visible ONLY to the player whose turn it is right now
    // - SKIP ALL  -> visible to ALL players except the last thrower
    const voteBar = $('liar-vote-bar');
    const voteStatus = $('liar-vote-status');
    const btnLiar = $('btn-vote-liar');
    const btnSkipTurn = $('btn-vote-skip');
    const btnSkipAll = $('btn-vote-skip-all');

    const showAnyAction = liar.subPhase === 'play' && (liar.canCallLiar || liar.canSkipTurn || liar.canSkipAll || liar.hasVotedSkipAll);
    voteBar.classList.toggle('hidden', !showAnyAction);

    btnLiar.classList.toggle('hidden', !liar.canCallLiar);
    btnSkipTurn.classList.toggle('hidden', !liar.canSkipTurn);
    const showSkipAllBtn = liar.subPhase === 'play' && Boolean(liar.lastThrow) && liar.lastThrow.playerId !== room.youId;
    btnSkipAll.classList.toggle('hidden', !showSkipAllBtn);
    btnSkipAll.disabled = !liar.canSkipAll;
    btnSkipAll.textContent = liar.hasVotedSkipAll
      ? `SKIPPED (${liar.skipAllCount}/${liar.skipAllRequired})`
      : liar.skipAllCount > 0
      ? `SKIP ALL (${liar.skipAllCount}/${liar.skipAllRequired})`
      : 'SKIP ALL';

    if (liar.subPhase === 'play' && liar.lastThrow && (liar.skipAllCount > 0 || liar.isFinalCheck)) {
      voteStatus.classList.remove('hidden');
      voteStatus.textContent = liar.isFinalCheck
        ? `Final check! Call LIAR! or Skip All (${liar.skipAllCount}/${liar.skipAllRequired})`
        : `Skip All votes: ${liar.skipAllCount}/${liar.skipAllRequired}`;
    } else {
      voteStatus.classList.add('hidden');
    }

    // Claim picker & throw button
    const picker = $('liar-claim-picker');
    picker.classList.toggle('hidden', !(isMyTurn && liar.mustChooseClaim && !liar.isFinalCheck));
    updateLiarThrowButton(room);

    // Self badge
    const you = getSelf();
    if (you) {
      const vip = isVipName(you.name);
      $('self-avatar-wrap').style.setProperty('--seat-color', you.accent);
      const selfFrame = (you.cosmetics && you.cosmetics.frameClass) || '';
      $('self-avatar').className = `seat-avatar ${selfFrame}`;
      $('self-avatar').innerHTML = window.UnoCards.renderAvatarSVG((you.cosmetics && you.cosmetics.avatar) || you.avatar);
      $('self-name').classList.toggle('is-vip-name', vip);
      $('self-name').innerHTML = renderPlayerNameHTML(you.name);
      $('self-badge').classList.toggle('is-vip', vip);
      $('self-badge').classList.toggle('is-team-a', Boolean(room.isTeamMode && you.team === 'A'));
      $('self-badge').classList.toggle('is-team-b', Boolean(room.isTeamMode && you.team === 'B'));
      $('self-badge').classList.toggle('is-active', isMyTurn && !liar.isFinalCheck);
      $('self-turn-hint').textContent =
        liar.isFinalCheck
          ? liar.isLastThrowTeammate
            ? 'Ally final throw! Protect them'
            : liar.canCallLiar ? 'Final check: LIAR or Skip All!' : 'Waiting for check...'
          : liar.subPhase === 'reveal'
          ? 'Revealing cards...'
          : isMyTurn
          ? liar.mustChooseClaim
            ? 'Pick claim & throw!'
            : `Throw [${liar.activeClaim}] or Skip`
          : liar.isLastThrowTeammate
          ? 'Teammate threw last'
          : liar.canCallLiar
          ? 'Can call LIAR anytime'
          : 'Waiting...';
    }

    // Dramatic 3D Reveal Modal
    const revealModal = $('modal-liar-reveal');
    if (liar.subPhase === 'reveal' && liar.reveal) {
      const r = liar.reveal;
      const key = `${r.throwerId}_${r.challengerId}_${r.totalPickedUp}_${r.isTruth}`;
      revealModal.classList.remove('hidden');
      if (state.lastRevealKey !== key) {
        state.lastRevealKey = key;
        renderLiarRevealOverlay(r);
      }
    } else {
      revealModal.classList.add('hidden');
      state.lastRevealKey = null;
    }
  }

  function updateLiarThrowButton(room) {
    const liar = room.liar;
    if (!liar) return;
    const isMyTurn =
      room.phase === 'playing' &&
      liar.subPhase === 'play' &&
      !liar.isFinalCheck &&
      room.currentPlayerId === room.youId;
    const btn = $('btn-liar-throw');
    const lbl = $('liar-throw-label');
    const count = state.liarSelectedUids.size;
    btn.disabled = !isMyTurn || count === 0;
    if (!isMyTurn) {
      lbl.textContent = liar.isFinalCheck ? 'Checking...' : 'Wait Turn';
    } else if (count === 0) {
      lbl.textContent = 'Select Cards';
    } else {
      const claim = liar.mustChooseClaim ? state.liarChosenClaim : liar.activeClaim;
      lbl.textContent = `Throw ${count} as [${claim}]`;
    }
  }

  function renderLiarRevealOverlay(r) {
    const card = $('liar-reveal-card');
    card.classList.toggle('is-truth', r.isTruth);
    card.classList.toggle('is-lie', !r.isTruth);
    $('reveal-kicker').innerHTML = highlightVipInTextHTML(`${r.challengerName.toUpperCase()} CALLED LIAR!`);
    $('reveal-verdict').textContent = r.isTruth ? 'TRUTH!' : 'CAUGHT LYING!';
    const subMsg = r.isTruth
      ? `${r.throwerName} told the truth — ${r.challengerName} picks up all ${r.totalPickedUp} cards!`
      : `${r.throwerName} was bluffing — picks up all ${r.totalPickedUp} cards!`;
    $('reveal-sub').innerHTML = highlightVipInTextHTML(subMsg);
    $('reveal-last-label').innerHTML = highlightVipInTextHTML(`${r.throwerName}'s Throw (Claimed ${r.claim})`);

    const lastWrap = $('reveal-last-cards');
    lastWrap.innerHTML = r.lastCards
      .map((c) => window.UnoCards.renderRevealCardHTML(c, 'md', c.matches ? 'is-match' : 'is-mismatch'))
      .join('');

    const prevSec = $('reveal-prev-section');
    const prevWrap = $('reveal-prev-cards');
    if (r.previousCards && r.previousCards.length > 0) {
      prevSec.classList.remove('hidden');
      prevWrap.innerHTML = r.previousCards
        .slice(0, 14)
        .map((c) => window.UnoCards.renderRevealCardHTML(c, 'sm'))
        .join('');
    } else {
      prevSec.classList.add('hidden');
    }

    // Staggered 3D card flip reveals!
    const lastEls = lastWrap.querySelectorAll('.reveal-card-3d');
    lastEls.forEach((el, i) => {
      setTimeout(() => {
        el.classList.add('is-flipped');
        sound.playCardSnap();
      }, 260 + i * 220);
    });

    const prevEls = prevWrap.querySelectorAll('.reveal-card-3d');
    const prevBaseDelay = 260 + lastEls.length * 220 + 260;
    prevEls.forEach((el, i) => {
      setTimeout(() => {
        el.classList.add('is-flipped');
      }, prevBaseDelay + i * 70);
    });
  }

  function renderHand(room) {
    const you = getSelf();
    const tray = $('hand-tray');
    if (!you || !you.hand) {
      tray.innerHTML = '';
      return;
    }

    if (room.isSpectating || (you.finishedRank && you.finishedRank > 0)) {
      const rank = you.finishedRank || 1;
      const suffix = rank === 1 ? 'st' : (rank === 2 ? 'nd' : 'rd');
      tray.innerHTML = `<div class="spectate-banner">
        <span class="spectate-rank-pill">#${rank}</span>
        <span>You finished ${rank}${suffix}! Spectating live battle...</span>
      </div>`;
      return;
    }

    const isLiar = room.mode === 'liar';
    let cards = you.hand.slice();
    if (state.sortedMode) {
      cards.sort((a, b) => {
        if (isLiar) {
          const vd = (VALUE_ORDER[a.value] ?? 99) - (VALUE_ORDER[b.value] ?? 99);
          if (vd !== 0) return vd;
          return (COLOR_ORDER[a.color] ?? 9) - (COLOR_ORDER[b.color] ?? 9);
        }
        const cd = (COLOR_ORDER[a.color] ?? 9) - (COLOR_ORDER[b.color] ?? 9);
        if (cd !== 0) return cd;
        return (VALUE_ORDER[a.value] ?? 99) - (VALUE_ORDER[b.value] ?? 99);
      });
    }

    const playableSet = new Set(you.playableUids || []);
    const isMyTurn = isLiar
      ? room.phase === 'playing' && room.liar && room.liar.subPhase === 'play' && room.currentPlayerId === room.youId
      : room.phase === 'playing' && room.currentPlayerId === room.youId;

    const multiRuleActive =
      !isLiar &&
      isMyTurn &&
      Boolean(room.settings && room.settings.ruleMultiPlay) &&
      !room.drawnCardUid &&
      (room.pendingDraw || 0) === 0;

    // Determine currently selected number value for multi-card play
    let multiVal = null;
    if (multiRuleActive && state.multiSelectedUids.size > 0) {
      const firstSel = you.hand.find((h) => state.multiSelectedUids.has(h.uid));
      if (firstSel && /^[0-9]$/.test(firstSel.value)) {
        multiVal = firstSel.value;
      } else {
        state.multiSelectedUids.clear();
      }
    }

    const n = cards.length;
    const isCompactLandscape = window.innerHeight <= 520 && window.innerWidth > window.innerHeight;
    const dockChrome = isCompactLandscape ? 290 : 450;
    const maxSpread = Math.min(Math.max(220, window.innerWidth - dockChrome), 720);
    const cardW = isCompactLandscape ? 60 : (window.innerWidth <= 600 ? 68 : 96);
    let overlap = isCompactLandscape ? -16 : -24;
    if (n > 1) {
      const idealGap = (maxSpread - cardW) / (n - 1);
      const minOverlap = isCompactLandscape ? -44 : -68;
      const maxOverlap = isCompactLandscape ? -6 : -10;
      overlap = Math.min(maxOverlap, Math.max(minOverlap, idealGap - cardW));
    }

    tray.style.setProperty('--hand-overlap', `${overlap}px`);

    tray.innerHTML = cards
      .map((c, idx) => {
        const norm = n > 1 ? (idx / (n - 1)) * 2 - 1 : 0;
        const rot = n > 1 ? norm * Math.min(isCompactLandscape ? 9 : 13, n * (isCompactLandscape ? 1.0 : 1.35)) : 0;
        const arcY = Math.abs(norm) * Math.abs(norm) * Math.min(isCompactLandscape ? 5 : 10, n * (isCompactLandscape ? 0.7 : 1.2));
        const selected = isLiar
          ? state.liarSelectedUids.has(c.uid)
          : (multiRuleActive && state.multiSelectedUids.has(c.uid));
        const isMultiMatch =
          multiRuleActive &&
          multiVal !== null &&
          c.value === multiVal &&
          !state.multiSelectedUids.has(c.uid);
        const playable = isLiar ? isMyTurn : (isMyTurn && (playableSet.has(c.uid) || isMultiMatch));
        const unplayable = !isLiar && isMyTurn && !playable;
        const justDrawn = !isLiar && isMyTurn && room.drawnCardUid === c.uid;
        return `<div class="hand-card-slot ${selected ? 'is-slot-selected' : ''} ${isMultiMatch ? 'is-multi-match' : ''}" style="--fan-rot:${rot.toFixed(2)}deg;--fan-y:${arcY.toFixed(1)}px;--z:${idx + 1}">
          ${window.UnoCards.renderCardHTML(c, {
            size: 'md',
            interactive: true,
            playable: isLiar ? false : playable,
            unplayable,
            justDrawn,
            selected
          })}
        </div>`;
      })
      .join('');

    updateMultiPlayBar(room, multiVal);

    tray.querySelectorAll('.uno-card').forEach((el) => {
      el.addEventListener('pointerenter', () => sound.playHover());
      el.addEventListener('click', () => {
        const uid = el.dataset.uid;
        const card = you.hand.find((c) => c.uid === uid);
        if (!card) return;

        if (isLiar) {
          if (!isMyTurn) {
            sound.playError();
            return;
          }
          if (state.liarSelectedUids.has(uid)) {
            state.liarSelectedUids.delete(uid);
            sound.playClick();
          } else {
            if (state.liarSelectedUids.size >= 4) {
              sound.playError();
              showToast('You can throw up to 4 cards at once.');
              return;
            }
            state.liarSelectedUids.add(uid);
            sound.playSelect();
          }
          renderHand(room);
          updateLiarThrowButton(room);
          return;
        }

        // Classic & Flip: Multiple Card Play selection flow (same number 0-9)
        if (multiRuleActive && /^[0-9]$/.test(card.value)) {
          if (state.multiSelectedUids.has(uid)) {
            state.multiSelectedUids.delete(uid);
            sound.playClick();
            renderHand(room);
            return;
          }

          if (multiVal !== null && card.value === multiVal) {
            state.multiSelectedUids.add(uid);
            sound.playSelect();
            renderHand(room);
            return;
          }

          const sameCount = you.hand.filter((h) => h.value === card.value).length;
          if (playableSet.has(uid) && sameCount >= 2) {
            state.multiSelectedUids.clear();
            state.multiSelectedUids.add(uid);
            sound.playSelect();
            renderHand(room);
            return;
          }
        }

        // Clear stale multi selection if clicking another card
        if (state.multiSelectedUids.size > 0) {
          state.multiSelectedUids.clear();
        }

        // Classic & Flip single-card play
        if (!isMyTurn || !playableSet.has(uid)) {
          sound.playError();
          el.animate(
            [
              { transform: 'translateX(0)' },
              { transform: 'translateX(-6px)' },
              { transform: 'translateX(6px)' },
              { transform: 'translateX(0)' }
            ],
            { duration: 220 }
          );
          if (multiRuleActive) renderHand(room);
          return;
        }

        if (['wild', 'wild4', 'wild2', 'wild_color'].includes(card.value)) {
          sound.playWild();
          state.pendingWildCardUid = card.uid;
          const colors = room.activeColors || ['red', 'yellow', 'green', 'blue'];
          openWildColorPicker(colors, room.side === 'dark');
          return;
        }

        submitClassicPlay([card.uid], undefined);
      });
    });
  }

  function updateMultiPlayBar(room, multiVal) {
    const bar = $('multi-play-bar');
    if (!bar) return;
    const isLiar = room.mode === 'liar';
    const count = state.multiSelectedUids.size;
    const show = !isLiar && room.phase === 'playing' && room.currentPlayerId === room.youId && count > 0;
    bar.classList.toggle('hidden', !show);
    if (show) {
      $('btn-multi-play').textContent = multiVal !== null ? `Play ${count}× [${multiVal}]` : `Play ${count}`;
    }
  }

  function submitClassicPlay(cardUids, chosenColor) {
    const room = state.room;
    const you = getSelf();
    if (!room || !you || !you.hand || cardUids.length === 0) return;

    const firstCard = you.hand.find((c) => c.uid === cardUids[0]);
    const isSevenSwap =
      firstCard &&
      firstCard.value === '7' &&
      room.side === 'light' &&
      Boolean(room.settings && room.settings.ruleSevenSwap) &&
      you.hand.length > cardUids.length;

    if (isSevenSwap) {
      const activeOpps = room.players.filter((p) => !p.finishedRank && p.id !== room.youId);
      if (activeOpps.length >= 2) {
        state.pendingSwapAction = { cardUids: cardUids.slice(), chosenColor };
        openSwapPlayerPicker(activeOpps);
        return;
      }
      const soleTargetId = activeOpps.length === 1 ? activeOpps[0].id : null;
      state.multiSelectedUids.clear();
      if (cardUids.length === 1) {
        network.send({ type: 'play_card', cardUid: cardUids[0], chosenColor, swapTargetId: soleTargetId });
      } else {
        network.send({ type: 'play_cards', cardUids, chosenColor, swapTargetId: soleTargetId });
      }
      return;
    }

    state.multiSelectedUids.clear();
    if (cardUids.length === 1) {
      network.send({ type: 'play_card', cardUid: cardUids[0], chosenColor });
    } else {
      network.send({ type: 'play_cards', cardUids, chosenColor });
    }
  }

  function openSwapPlayerPicker(opponents) {
    const grid = $('swap-players-grid');
    if (!grid) return;
    grid.innerHTML = opponents
      .map(
        (p) => `
      <button type="button" class="swap-target-btn ${isVipName(p.name) ? 'is-vip' : ''}" data-swap-id="${p.id}" style="--seat-color:${p.accent}">
        <span class="swap-target-avatar">${window.UnoCards.renderAvatarSVG((p.cosmetics && p.cosmetics.avatar) || p.avatar)}</span>
        <span class="swap-target-meta">
          <span class="swap-target-name">${renderPlayerNameHTML(p.name)}</span>
          <span class="swap-target-count">${p.cardCount} card${p.cardCount === 1 ? '' : 's'}${p.team ? (p.isTeammate ? ` · ALLY (${p.team})` : ` · TEAM ${p.team}`) : ''}</span>
        </span>
      </button>`
      )
      .join('');

    grid.querySelectorAll('[data-swap-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.swapId;
        const pending = state.pendingSwapAction;
        state.pendingSwapAction = null;
        $('modal-swap-player').classList.add('hidden');
        state.multiSelectedUids.clear();
        if (!pending) return;
        sound.playSelect();
        if (pending.cardUids.length === 1) {
          network.send({ type: 'play_card', cardUid: pending.cardUids[0], chosenColor: pending.chosenColor, swapTargetId: targetId });
        } else {
          network.send({ type: 'play_cards', cardUids: pending.cardUids, chosenColor: pending.chosenColor, swapTargetId: targetId });
        }
      });
    });

    sound.playSelect();
    $('modal-swap-player').classList.remove('hidden');
  }

  function getFrameIntervalMs() {
    if (state.fpsSetting === '120') return 0; // Uncapped native 120Hz+ rAF
    if (state.fpsSetting === '60') return 16;
    // Auto mode adapts to effective graphics tier
    if (state.effectiveGfx === 'low') return 100;
    if (state.effectiveGfx === 'medium') return 33;
    return 0;
  }

  function startTimerLoop() {
    const circumference = 169.6;
    let lastDraw = 0;
    const tick = (ts) => {
      const interval = getFrameIntervalMs();
      if (interval === 0 || ts - lastDraw >= interval) {
        lastDraw = ts;
        const room = state.room;
        if (room && room.phase === 'playing') {
          const isReveal = Boolean(room.liar && room.liar.subPhase === 'reveal');
          const selfRing = $('self-timer-fg');

          if (!room.turnDeadline || isReveal) {
            if (selfRing) {
              selfRing.style.strokeDashoffset = String(circumference);
              selfRing.classList.remove('is-urgent');
            }
          } else {
            const isFinal = Boolean(room.liar && room.liar.isFinalCheck);
            const durationMs = isFinal ? 5000 : (room.settings.turnTimerSec || 25) * 1000;
            const now = Date.now() + state.clientServerOffset;
            const rawDiff = room.turnDeadline - now;
            const remaining = Math.max(0, rawDiff);
            const pct = Math.min(1, remaining / durationMs);
            const offset = circumference * (1 - pct);
            const urgent = remaining <= (isFinal ? 2500 : 5500);

            if (!isFinal && room.currentPlayerId === room.youId && remaining > 0 && remaining <= 5000) {
              const sec = Math.ceil(remaining / 1000);
              if (sec !== state.lastTickSecond) {
                state.lastTickSecond = sec;
                sound.playTick();
              }
            }

            const activePid = isFinal ? null : room.currentPlayerId;
            const activeCircle = activePid ? document.querySelector(`[data-timer-for="${activePid}"]`) : null;
            if (activeCircle) {
              activeCircle.style.strokeDashoffset = String(offset);
              activeCircle.classList.toggle('is-urgent', urgent);
            }

            if (selfRing) {
              if (!isFinal && room.currentPlayerId === room.youId) {
                selfRing.style.strokeDashoffset = String(offset);
                selfRing.classList.toggle('is-urgent', urgent);
              } else {
                selfRing.style.strokeDashoffset = String(circumference);
                selfRing.classList.remove('is-urgent');
              }
            }

            // Failsafe auto-resync if server hasn't advanced >3.5s past turnDeadline
            if (rawDiff < -3500) {
              const wallNow = Date.now();
              if (wallNow - state.lastSyncRequestAt > 4000) {
                state.lastSyncRequestAt = wallNow;
                if (network) {
                  if (network.ws && network.ws.readyState === WebSocket.OPEN) {
                    network.send({ type: 'sync_state' });
                  } else {
                    network.connect();
                  }
                }
              }
              if (rawDiff < -5500) {
                const ticker = $('action-ticker');
                if (ticker && ticker.textContent !== 'Syncing table...') {
                  ticker.textContent = 'Syncing table...';
                }
              }
            }
          }
        }
      }
      state.timerRaf = requestAnimationFrame(tick);
    };
    state.timerRaf = requestAnimationFrame(tick);
  }

  function getAnchorPoint(playerId) {
    if (!state.room) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    if (playerId === 'deck') {
      const el = state.room.mode === 'liar' ? $('liar-pile-wrap') : $('btn-draw-pile');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    if (playerId === 'discard') {
      const el = state.room.mode === 'liar' ? $('liar-pile-wrap') : $('discard-anchor');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    if (playerId === state.room.youId) {
      const r = $('hand-tray').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    const seat = document.querySelector(`[data-seat-player="${playerId}"]`);
    if (seat) {
      const r = seat.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }

  function spawnFlyingCard(fromPt, toPt, cardObj = null, delayMs = 0) {
    const el = document.createElement('div');
    el.className = 'flying-card';
    const side = state.room && state.room.side ? state.room.side : 'light';
    el.innerHTML = cardObj
      ? window.UnoCards.renderCardHTML(cardObj, { size: 'sm' })
      : window.UnoCards.renderCardBackHTML('sm', side);
    fxLayer.appendChild(el);

    const rotStart = (Math.random() - 0.5) * 24;
    const rotEnd = (Math.random() - 0.5) * 16;

    const anim = el.animate(
      [
        { transform: `translate(${fromPt.x - 27}px, ${fromPt.y - 39}px) scale(0.9) rotate(${rotStart}deg)`, opacity: 0.95 },
        { transform: `translate(${toPt.x - 27}px, ${toPt.y - 39}px) scale(1.06) rotate(${rotEnd}deg)`, opacity: 1 }
      ],
      { duration: 360, delay: delayMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );
    anim.onfinish = () => el.remove();
  }

  function spawnStamp(text, pt, tone = 'gold') {
    const el = document.createElement('div');
    el.className = `fx-stamp is-${tone}`;
    el.textContent = text;
    el.style.left = `${pt.x}px`;
    el.style.top = `${pt.y}px`;
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  function spawnEmote(text, pt) {
    const el = document.createElement('div');
    el.className = 'fx-emote';
    el.textContent = text;
    el.style.left = `${pt.x}px`;
    el.style.top = `${pt.y}px`;
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }

  function triggerColorWave(color) {
    const palette = {
      red: 'rgba(224, 51, 45, 0.55)',
      yellow: 'rgba(246, 181, 30, 0.52)',
      green: 'rgba(28, 156, 83, 0.55)',
      blue: 'rgba(30, 111, 217, 0.55)',
      pink: 'rgba(225, 38, 135, 0.6)',
      teal: 'rgba(14, 165, 160, 0.58)',
      purple: 'rgba(139, 63, 224, 0.6)',
      orange: 'rgba(242, 116, 24, 0.58)'
    };
    const wave = $('color-wave');
    wave.style.background = `radial-gradient(circle, ${palette[color] || palette.red} 0%, transparent 72%)`;
    wave.classList.remove('is-bursting');
    void wave.offsetWidth;
    wave.classList.add('is-bursting');
  }

  function shakeScreen() {
    appShell.classList.remove('screen-shake');
    void appShell.offsetWidth;
    appShell.classList.add('screen-shake');
  }

  function triggerFlipAnimation() {
    [$('hand-tray'), $('deck-stack'), $('discard-anchor')].forEach((el) => {
      if (!el) return;
      el.classList.remove('is-flipping-3d');
      void el.offsetWidth;
      el.classList.add('is-flipping-3d');
    });
  }

  function processFxEvents(fxList) {
    const deckPt = getAnchorPoint('deck');
    const discardPt = getAnchorPoint('discard');

    for (const evt of fxList) {
      switch (evt.type) {
        case 'deal': {
          const players = evt.playerIds || [];
          let i = 0;
          for (let r = 0; r < 2; r++) {
            for (const pid of players) {
              sound.playCardDeal(i);
              spawnFlyingCard(deckPt, getAnchorPoint(pid), null, i * 65);
              i++;
            }
          }
          break;
        }
        case 'play': {
          sound.playCardSnap();
          spawnFlyingCard(getAnchorPoint(evt.playerId), discardPt, evt.card);
          break;
        }
        case 'draw': {
          sound.playCardDraw(evt.count || 1);
          const to = getAnchorPoint(evt.playerId);
          for (let i = 0; i < Math.min(evt.count || 1, 5); i++) {
            spawnFlyingCard(deckPt, to, null, i * 80);
          }
          break;
        }
        case 'draw_penalty': {
          sound.playPenalty(evt.count || 2);
          shakeScreen();
          const to = getAnchorPoint(evt.targetId);
          for (let i = 0; i < Math.min(evt.count || 2, 6); i++) {
            spawnFlyingCard(deckPt, to, null, i * 70);
          }
          spawnStamp(`+${evt.count}!`, to, 'red');
          break;
        }
        case 'skip': {
          sound.playSkip();
          spawnStamp('SKIPPED!', getAnchorPoint(evt.targetId), 'red');
          break;
        }
        case 'skip_all': {
          sound.playSkipAll();
          spawnStamp('SKIP ALL!', getAnchorPoint(evt.byId), 'gold');
          break;
        }
        case 'reverse': {
          sound.playReverse();
          const orbit = $('direction-orbit');
          orbit.classList.add('is-flash');
          setTimeout(() => orbit.classList.remove('is-flash'), 650);
          spawnStamp('REVERSE!', { x: window.innerWidth / 2, y: window.innerHeight * 0.44 }, 'gold');
          break;
        }
        case 'flip_side': {
          sound.playFlip(evt.side === 'dark');
          triggerFlipAnimation();
          triggerColorWave(evt.side === 'dark' ? 'pink' : 'teal');
          spawnStamp(
            evt.side === 'dark' ? 'DARK SIDE!' : 'LIGHT SIDE!',
            { x: window.innerWidth / 2, y: window.innerHeight * 0.4 },
            evt.side === 'dark' ? 'red' : 'gold'
          );
          break;
        }
        case 'wild_color': {
          triggerColorWave(evt.color);
          break;
        }
        case 'stack': {
          sound.playWild();
          spawnStamp(`STACK +${evt.amount}!`, { x: window.innerWidth / 2, y: window.innerHeight * 0.36 }, 'red');
          break;
        }
        case 'multi_play': {
          const cardsPlayed = evt.cards || [];
          const count = evt.count || cardsPlayed.length || 2;
          sound.playMultiPlay(count);
          const from = getAnchorPoint(evt.playerId);
          cardsPlayed.slice(0, 6).forEach((cardObj, i) => {
            spawnFlyingCard(from, discardPt, cardObj, i * 70);
          });
          spawnStamp(`${count}× [${evt.value}]!`, { x: window.innerWidth / 2, y: window.innerHeight * 0.36 }, 'gold');
          break;
        }
        case 'hand_swap': {
          sound.playHandSwap();
          const a = getAnchorPoint(evt.fromId);
          const b = getAnchorPoint(evt.toId);
          for (let i = 0; i < 3; i++) {
            spawnFlyingCard(a, b, null, i * 75);
            spawnFlyingCard(b, a, null, i * 75 + 40);
          }
          spawnStamp('HAND SWAP!', { x: window.innerWidth / 2, y: window.innerHeight * 0.4 }, 'gold');
          break;
        }
        case 'uno_call': {
          sound.playUnoCall();
          spawnStamp('UNO!', getAnchorPoint(evt.playerId), 'gold');
          break;
        }
        case 'uno_catch': {
          sound.playUnoCatch();
          shakeScreen();
          const pt = getAnchorPoint(evt.targetId);
          spawnFlyingCard(deckPt, pt, null, 0);
          spawnFlyingCard(deckPt, pt, null, 90);
          spawnStamp('CAUGHT +2!', pt, 'red');
          break;
        }
        case 'liar_open': {
          sound.playCardSnap();
          spawnStamp(`OPEN: ${evt.claim}`, { x: window.innerWidth / 2, y: window.innerHeight * 0.36 }, 'gold');
          break;
        }
        case 'liar_throw': {
          sound.playLiarThrow(evt.count || 1);
          const from = getAnchorPoint(evt.playerId);
          for (let i = 0; i < Math.min(evt.count || 1, 4); i++) {
            spawnFlyingCard(from, discardPt, null, i * 75);
          }
          break;
        }
        case 'liar_all_skip': {
          sound.playSkipAll();
          spawnStamp('ALL SKIPPED!', { x: window.innerWidth / 2, y: window.innerHeight * 0.38 }, 'gold');
          break;
        }
        case 'liar_reveal': {
          if (evt.isTruth) {
            sound.playLiarTruth();
          } else {
            sound.playLiarCaught();
            shakeScreen();
          }
          break;
        }
        case 'liar_sweep': {
          sound.playSweep(evt.count || 4);
          if (evt.targetId) {
            const to = getAnchorPoint(evt.targetId);
            for (let i = 0; i < Math.min(evt.count || 3, 6); i++) {
              spawnFlyingCard(discardPt, to, null, i * 60);
            }
          }
          break;
        }
        case 'emote': {
          sound.playEmote();
          spawnEmote(evt.emote, getAnchorPoint(evt.playerId));
          break;
        }
        case 'reshuffle': {
          sound.playReshuffle();
          const deck = $('deck-stack');
          if (deck) {
            deck.classList.remove('is-reshuffling');
            void deck.offsetWidth;
            deck.classList.add('is-reshuffling');
          }
          showToast('Deck reshuffled!');
          break;
        }
        case 'player_finished': {
          sound.playUnoCall();
          if (evt.team && evt.teamGoal) {
            spawnStamp(`TEAM ${evt.team} ${evt.teamDoneCount}/${evt.teamGoal}`, getAnchorPoint(evt.playerId), 'gold');
            showToast(`${evt.playerName} (Team ${evt.team}) finished ${evt.teamDoneCount}/${evt.teamGoal} — 1 more needed to win!`);
          } else {
            const suffix = evt.rank === 1 ? 'st' : (evt.rank === 2 ? 'nd' : 'rd');
            spawnStamp(`#${evt.rank} ${evt.rank === 1 ? 'WINNER!' : 'PLACE!'}`, getAnchorPoint(evt.playerId), 'gold');
            showToast(`${evt.playerName} finished ${evt.rank}${suffix} — now spectating!`);
          }
          if (state.effectiveGfx !== 'low') {
            confetti.burst(state.effectiveGfx === 'medium' ? 35 : 70);
          }
          break;
        }
        case 'player_join': {
          sound.playJoin();
          showToast(`${evt.name} joined the table`);
          break;
        }
        case 'win': {
          sound.playVictory();
          if (state.effectiveGfx === 'high') {
            confetti.burst(150);
            setTimeout(() => confetti.burst(90), 500);
          } else if (state.effectiveGfx === 'medium') {
            confetti.burst(55);
          }
          break;
        }
        case 'system': {
          if (evt.text) showToast(evt.text);
          break;
        }
        default:
          break;
      }
    }
  }

  function renderResultsModal(room) {
    const summary = room.lastRoundSummary;
    if (!summary) return;
    const isTeam = Boolean(summary.winningTeam);
    const fmtLabel = isTeam ? ` · ${(summary.teamFormat || '').toUpperCase()}` : '';
    $('results-kicker').textContent = `ROUND ${summary.roundNumber} · ${(summary.mode || 'classic').toUpperCase()}${fmtLabel}`;
    $('results-winner').innerHTML = isTeam
      ? `TEAM ${summary.winningTeam} WINS!`
      : `${renderPlayerNameHTML(summary.winnerName)} Wins!`;
    $('results-points').textContent = isTeam
      ? `+${summary.pointsEarned} opposing-team pts awarded`
      : `+${summary.pointsEarned} points awarded`;

    const banner = $('results-team-banner');
    if (banner) {
      banner.classList.toggle('hidden', !isTeam);
      if (isTeam && summary.teamScores) {
        $('rtb-a').classList.toggle('is-champ', summary.winningTeam === 'A');
        $('rtb-b').classList.toggle('is-champ', summary.winningTeam === 'B');
        $('rtb-score-a').textContent = `${summary.teamScores.A || 0} pts`;
        $('rtb-wins-a').textContent = `${(summary.teamWins && summary.teamWins.A) || 0}W`;
        $('rtb-score-b').textContent = `${summary.teamScores.B || 0} pts`;
        $('rtb-wins-b').textContent = `${(summary.teamWins && summary.teamWins.B) || 0}W`;
      }
    }

    $('results-leaderboard').innerHTML = summary.rankings
      .map((r, i) => {
        const displayRank = r.finishedRank > 0 ? r.finishedRank : i + 1;
        const rankCls = displayRank <= 3 ? `is-r${displayRank}` : '';
        const statusText = r.finishedRank > 0 ? (isTeam ? 'OUT' : `${r.wins}W`) : `${r.cardsLeft} left`;
        const vip = isVipName(r.name);
        const isWinRow = isTeam ? r.team === summary.winningTeam : r.playerId === summary.winnerId;
        return `
      <div class="lb-row ${isWinRow ? 'is-winner' : ''} ${vip ? 'is-vip' : ''}">
        <div class="lb-left">
          <span class="lb-rank ${rankCls}">${isTeam && r.team ? r.team : `#${displayRank}`}</span>
          <span class="lb-name ${vip ? 'is-vip-name' : ''}">${renderPlayerNameHTML(r.name)}${r.playerId === room.youId ? ' (You)' : ''}</span>
        </div>
        <div class="lb-stats">
          <span>${statusText}</span>
          <span class="lb-score">${r.score} pts</span>
        </div>
      </div>`;
      })
      .join('');

    const host = isHost();
    $('btn-results-rematch').classList.toggle('hidden', !host);
    $('btn-results-lobby').classList.toggle('hidden', !host);
    $('modal-results').classList.remove('hidden');
  }

  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = `toast ${isError ? 'is-error' : ''}`;
    el.textContent = text;
    $('toast-container').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  function isVipName(name) {
    const cleaned = String(name || '').trim().toLowerCase();
    return /^naahnotmedude(\s+\d+)?$/.test(cleaned);
  }

  function renderPlayerNameHTML(name, suffix = '') {
    const safeName = escapeHtml(name);
    const safeSuffix = suffix ? escapeHtml(suffix) : '';
    if (!isVipName(name)) {
      return `${safeName}${safeSuffix}`;
    }
    return `<span class="vip-name-wrap"><span class="vip-name-text" data-text="${safeName}">${safeName}</span><i class="vip-sparkle s1" aria-hidden="true"></i><i class="vip-sparkle s2" aria-hidden="true"></i><i class="vip-sparkle s3" aria-hidden="true"></i></span>${safeSuffix}`;
  }

  function highlightVipInTextHTML(text) {
    const safe = escapeHtml(text);
    return safe.replace(/\b(NaahNotMeDude(?:\s+\d+)?)\b/gi, (match) => {
      return `<span class="vip-name-wrap is-inline"><span class="vip-name-text" data-text="${match}">${match}</span><i class="vip-sparkle s1" aria-hidden="true"></i><i class="vip-sparkle s2" aria-hidden="true"></i></span>`;
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  init();
})();
