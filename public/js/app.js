/**
 * UNO Royale — Main Client Controller
 */
(function () {
  const sound = new window.SoundEngine();
  const confetti = new window.ConfettiEngine(document.getElementById('confetti-canvas'));

  const ICONS = {
    soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
    soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
  };

  const TIMER_STEPS = [20, 25, 35, 45];
  const COLOR_ORDER = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
  const VALUE_ORDER = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, skip: 10, reverse: 11, draw2: 12, wild: 13, wild4: 14 };

  const state = {
    view: 'home',
    room: null,
    selectedAvatar: localStorage.getItem('uno_royale_avatar') || 'crown',
    createIsPublic: true,
    pendingWildCardUid: null,
    lastTopCardUid: null,
    lastTurnPlayerId: null,
    lastTickSecond: null,
    sortedMode: false,
    discardHistory: [],
    timerRaf: null,
    clientServerOffset: 0
  };

  // --- DOM refs ---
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

  // --- Init ---
  function init() {
    renderHeroFan();
    renderAvatarPicker();
    updateMuteIcons();

    const savedName = localStorage.getItem('uno_royale_name');
    if (savedName) inputName.value = savedName;

    // Pre-fill room code from ?room=CODE invite URL
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      inputRoomCode.value = inviteCode.toUpperCase().slice(0, 6);
      showToast(`Invite loaded for room ${inputRoomCode.value}`);
    }

    bindEvents();
    setupOrientationGate();

    network = new window.UnoNetwork(handleServerMessage, handleConnStatus);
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
          // Browser blocked programmatic rotation (common on iOS Safari)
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

  function bindEvents() {
    // Unlock Web Audio on first user gesture
    document.addEventListener('pointerdown', () => sound.unlock(), { once: true });

    // Mute buttons
    $('btn-mute-global').addEventListener('click', () => {
      sound.toggleMute();
      updateMuteIcons();
    });
    $('btn-mute-game').addEventListener('click', () => {
      sound.toggleMute();
      updateMuteIcons();
    });

    // Rules modal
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

    // Visibility toggle on Home
    $('btn-toggle-public').addEventListener('click', () => {
      sound.playClick();
      state.createIsPublic = !state.createIsPublic;
      $('btn-toggle-public').setAttribute('aria-pressed', String(state.createIsPublic));
      $('vis-label').textContent = state.createIsPublic ? 'Public' : 'Private';
    });

    // Create room
    $('btn-create-room').addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      const name = getPlayerName();
      network.send({
        type: 'create_room',
        name,
        avatar: state.selectedAvatar,
        isPublic: state.createIsPublic
      });
    });

    // Join room by code
    inputRoomCode.addEventListener('input', () => {
      inputRoomCode.value = inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });

    $('form-join-code').addEventListener('submit', (e) => {
      e.preventDefault();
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

    $('toggle-stacking').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playClick();
      network.send({
        type: 'update_settings',
        settings: { stacking: !state.room.settings.stacking }
      });
    });

    $('toggle-draw-until').addEventListener('click', () => {
      if (!isHost()) return;
      sound.playClick();
      network.send({
        type: 'update_settings',
        settings: { drawUntilPlayable: !state.room.settings.drawUntilPlayable }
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
      const needed = state.room.maxPlayers - state.room.players.length;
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
      if (!state.room || state.room.phase !== 'playing') return;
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

    // Emote menu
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

    // Wild color picker
    document.querySelectorAll('[data-pick-color]').forEach((btn) => {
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

    $('btn-cancel-wild').addEventListener('click', () => {
      sound.playClick();
      state.pendingWildCardUid = null;
      $('modal-wild').classList.add('hidden');
    });

    // Results buttons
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

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        $('modal-rules').classList.add('hidden');
        $('modal-wild').classList.add('hidden');
        $('emote-popover').classList.add('hidden');
        state.pendingWildCardUid = null;
      }
      if (state.view !== 'game' || !state.room || state.room.phase !== 'playing') return;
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
    });

    window.addEventListener('resize', () => confetti.resize());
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
    network.send({ type: 'leave_room' });
    switchView('home');
    appShell.dataset.activeColor = 'emerald';
  }

  function copyRoomCode() {
    if (!state.room) return;
    copyText(state.room.code, `Copied room code ${state.room.code}`);
  }

  function copyInviteLink() {
    if (!state.room) return;
    const url = `${window.location.origin}/?room=${state.room.code}`;
    copyText(url, 'Invite link copied — share with up to 4 friends!');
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
      $('modal-results').classList.add('hidden');
      $('emote-popover').classList.add('hidden');
    }
  }

  // --- WebSocket Handling ---
  function handleConnStatus(status) {
    connDot.classList.remove('is-connecting', 'is-disconnected');
    if (status === 'connecting') connDot.classList.add('is-connecting');
    if (status === 'disconnected') connDot.classList.add('is-disconnected');
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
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
      case 'reconnect_failed':
        sessionStorage.removeItem('uno_room_code');
        sessionStorage.removeItem('uno_player_token');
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
        showToast(msg.message || 'Action unavailable.', true);
        break;

      default:
        break;
    }
  }

  // --- Open Rooms Browser ---
  function renderOpenRooms(rooms) {
    if (!rooms.length) {
      openRoomsList.innerHTML = `<div class="empty-rooms">No open tables yet — create one to start a 5-player match.</div>`;
      return;
    }

    openRoomsList.innerHTML = rooms
      .map((r) => {
        const pips = Array.from({ length: r.maxPlayers }, (_, i) => `<span class="seat-pip ${i < r.playerCount ? 'filled' : ''}"></span>`).join('');
        return `<div class="room-row">
          <div class="room-row-info">
            <span class="room-row-title">${escapeHtml(r.hostName)}'s Table</span>
            <span class="room-row-meta">
              <span class="seat-pips">${pips}</span>
              <span>${r.playerCount}/${r.maxPlayers}</span>
              <span>${r.stacking ? 'Stacking' : 'Classic'}</span>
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

  // --- Apply Room State ---
  function applyRoomState(room, fxList = null) {
    const prevTopUid = state.lastTopCardUid;
    const prevTurnId = state.lastTurnPlayerId;
    const prevPhase = state.room ? state.room.phase : null;

    if (room.serverNow) {
      state.clientServerOffset = room.serverNow - Date.now();
    }

    // Track slight messy pile history for discarded cards
    if (room.topCard && room.topCard.uid !== prevTopUid) {
      if (state.room && state.room.topCard) {
        state.discardHistory.push({
          card: state.room.topCard,
          rot: (Math.random() - 0.5) * 18
        });
        if (state.discardHistory.length > 3) state.discardHistory.shift();
      }
    }
    if (room.phase === 'lobby' || (prevPhase !== 'playing' && room.phase === 'playing')) {
      state.discardHistory = [];
    }

    state.room = room;

    if (room.phase === 'lobby') {
      switchView('lobby');
      appShell.dataset.activeColor = 'emerald';
      renderLobby(room);
    } else {
      if (state.view !== 'game') switchView('game');
      appShell.dataset.activeColor = room.currentColor || 'emerald';
      renderGameTable(room, prevTopUid);

      if (room.phase === 'finished') {
        renderResultsModal(room);
      } else {
        $('modal-results').classList.add('hidden');
        confetti.stop();
      }

      // Notify player gently when it becomes their turn
      if (
        room.phase === 'playing' &&
        room.currentPlayerId === room.youId &&
        prevTurnId !== room.youId
      ) {
        sound.playYourTurn();
        state.lastTickSecond = null;
      }
    }

    state.lastTopCardUid = room.topCard ? room.topCard.uid : null;
    state.lastTurnPlayerId = room.currentPlayerId;

    if (fxList && fxList.length > 0) {
      processFxEvents(fxList);
    }
  }

  // --- Render Lobby ---
  function renderLobby(room) {
    $('lobby-room-code').textContent = room.code;
    $('lobby-seat-count').textContent = `${room.players.length} / ${room.maxPlayers}`;
    const host = isHost();

    $('lobby-status-text').textContent =
      room.players.length < 2
        ? 'Invite friends or add AI bots (at least 2 seats to start)'
        : host
        ? `${room.players.length} seated — ready to deal whenever you are`
        : 'Waiting for the host to start the match';

    const seatsEl = $('lobby-seats');
    const items = [];
    for (let i = 0; i < room.maxPlayers; i++) {
      const p = room.players[i];
      if (p) {
        const isYou = p.id === room.youId;
        const pIsHost = p.id === room.hostId;
        const canRemove = host && !isYou;
        items.push(`<div class="lobby-seat ${isYou ? 'is-you' : ''}" style="--seat-color:${p.accent}">
          ${canRemove ? `<button type="button" class="lobby-seat-kick" data-kick="${p.id}" title="Remove player" aria-label="Remove ${escapeHtml(p.name)}">×</button>` : ''}
          <div class="lobby-seat-avatar">${window.UnoCards.renderAvatarSVG(p.avatar)}</div>
          <span class="lobby-seat-name">${escapeHtml(p.name)}${isYou ? ' (You)' : ''}</span>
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

    // Settings toggles
    $('toggle-stacking').setAttribute('aria-pressed', String(room.settings.stacking));
    $('toggle-draw-until').setAttribute('aria-pressed', String(room.settings.drawUntilPlayable));
    $('toggle-lobby-public').setAttribute('aria-pressed', String(room.isPublic));
    $('label-lobby-public').textContent = room.isPublic ? 'Public Table' : 'Private Table';
    $('label-timer').textContent = `${room.settings.turnTimerSec || 25}s Turn Timer`;

    ['toggle-stacking', 'toggle-draw-until', 'toggle-timer', 'toggle-lobby-public'].forEach((id) => {
      $(id).disabled = !host;
    });

    const btnFill = $('btn-fill-bots');
    btnFill.classList.toggle('hidden', !host || room.players.length >= room.maxPlayers);

    const btnStart = $('btn-start-game');
    if (host) {
      btnStart.disabled = room.players.length < room.minPlayers;
      btnStart.textContent = room.players.length < 2 ? 'Need 2+ Players' : 'Start Match';
    } else {
      btnStart.disabled = true;
      btnStart.textContent = 'Waiting for Host';
    }
  }

  // --- Render Game Table ---
  function getSeatPositions(count) {
    if (count === 1) return ['pos-top'];
    if (count === 2) return ['pos-top-left', 'pos-top-right'];
    if (count === 3) return ['pos-left', 'pos-top', 'pos-right'];
    return ['pos-left-low', 'pos-top-left', 'pos-top-right', 'pos-right-low'];
  }

  function renderGameTable(room, prevTopUid) {
    $('hud-room-code').textContent = room.code;
    $('hud-round').textContent = room.roundNumber || 1;
    $('action-ticker').textContent = room.lastActionText || 'Game in progress';

    // Direction orbit
    const orbit = $('direction-orbit');
    orbit.dataset.dir = String(room.direction || 1);

    // Draw deck
    $('deck-top').innerHTML = window.UnoCards.renderCardBackHTML('lg');
    $('deck-count').textContent = room.deckCount;
    const isMyTurn = room.phase === 'playing' && room.currentPlayerId === room.youId;
    const drawBtn = $('btn-draw-pile');
    drawBtn.disabled = !isMyTurn || Boolean(room.drawnCardUid);
    drawBtn.classList.toggle('can-draw', isMyTurn && !room.drawnCardUid);
    drawBtn.classList.toggle('is-penalty', isMyTurn && room.pendingDraw > 0);
    $('deck-cta').textContent = room.pendingDraw > 0 ? `DRAW +${room.pendingDraw}` : 'DRAW';

    // Pending draw banner
    const pdb = $('pending-draw-banner');
    if (room.pendingDraw > 0) {
      pdb.classList.remove('hidden');
      $('pdb-value').textContent = `+${room.pendingDraw}`;
    } else {
      pdb.classList.add('hidden');
    }

    // Discard pile underlay + top card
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

    // Opponents ordered clockwise starting from your next neighbor
    const youIndex = room.players.findIndex((p) => p.id === room.youId);
    const opponents = [];
    for (let offset = 1; offset < room.players.length; offset++) {
      opponents.push(room.players[(youIndex + offset) % room.players.length]);
    }
    const positions = getSeatPositions(opponents.length);

    const oppLayer = $('opponents-layer');
    oppLayer.innerHTML = opponents
      .map((p, idx) => {
        const isActive = room.phase === 'playing' && room.currentPlayerId === p.id;
        const miniCount = Math.min(p.cardCount, 5);
        const miniCards = Array.from({ length: miniCount }, () => `<span class="opp-mini-card"></span>`).join('');
        return `<div class="opponent-seat ${positions[idx]} ${isActive ? 'is-active' : ''} ${!p.connected ? 'is-disconnected' : ''}" data-seat-player="${p.id}" style="--seat-color:${p.accent}">
          <div class="opp-card">
            ${p.calledUno && p.cardCount === 1 ? `<span class="opp-uno-badge">UNO!</span>` : ''}
            <div class="seat-avatar-wrap">
              <svg class="timer-ring" viewBox="0 0 60 60">
                <circle class="tr-bg" cx="30" cy="30" r="27"/>
                <circle class="tr-fg" data-timer-for="${p.id}" cx="30" cy="30" r="27"/>
              </svg>
              <div class="seat-avatar">${window.UnoCards.renderAvatarSVG(p.avatar)}</div>
            </div>
            <div class="opp-info">
              <div class="opp-name-row">
                <span class="opp-name">${escapeHtml(p.name)}</span>
                ${p.isBot ? `<span class="opp-bot-dot">BOT</span>` : ''}
              </div>
              <div class="opp-cards-row">
                <div class="opp-mini-fan">${miniCards}</div>
                <span class="opp-count">${p.cardCount}</span>
              </div>
            </div>
          </div>
          ${p.canCatch ? `<button type="button" class="btn-catch-uno" data-catch="${p.id}">CATCH!</button>` : ''}
        </div>`;
      })
      .join('');

    oppLayer.querySelectorAll('[data-catch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        network.send({ type: 'catch_uno', targetId: btn.dataset.catch });
      });
    });

    // Self badge & controls
    const you = getSelf();
    if (you) {
      $('self-avatar-wrap').style.setProperty('--seat-color', you.accent);
      $('self-avatar').innerHTML = window.UnoCards.renderAvatarSVG(you.avatar);
      $('self-name').textContent = you.name;
      $('self-badge').classList.toggle('is-active', isMyTurn);
      $('self-turn-hint').textContent = isMyTurn
        ? room.drawnCardUid
          ? 'Play drawn card or pass'
          : room.pendingDraw > 0
          ? `Stack or draw +${room.pendingDraw}`
          : 'Your turn!'
        : `Waiting...`;

      // Pass button
      $('btn-pass-turn').classList.toggle('hidden', !(isMyTurn && room.drawnCardUid));

      // UNO button
      const unoBtn = $('btn-call-uno');
      const canCall = room.phase === 'playing' && you.hand && you.hand.length <= 2 && !you.calledUno;
      const isSafe = you.calledUno && you.hand && you.hand.length <= 2;
      unoBtn.disabled = !canCall;
      unoBtn.classList.toggle('is-ready', canCall);
      unoBtn.classList.toggle('is-safe', isSafe);
    }

    renderHand(room);
  }

  function renderHand(room) {
    const you = getSelf();
    const tray = $('hand-tray');
    if (!you || !you.hand) {
      tray.innerHTML = '';
      return;
    }

    let cards = you.hand.slice();
    if (state.sortedMode) {
      cards.sort((a, b) => {
        const cd = (COLOR_ORDER[a.color] ?? 9) - (COLOR_ORDER[b.color] ?? 9);
        if (cd !== 0) return cd;
        return (VALUE_ORDER[a.value] ?? 99) - (VALUE_ORDER[b.value] ?? 99);
      });
    }

    const playableSet = new Set(you.playableUids || []);
    const isMyTurn = room.phase === 'playing' && room.currentPlayerId === room.youId;
    const n = cards.length;
    const isCompactLandscape = window.innerHeight <= 520 && window.innerWidth > window.innerHeight;
    const dockChrome = isCompactLandscape ? 255 : 430;
    const maxSpread = Math.min(Math.max(220, window.innerWidth - dockChrome), 720);
    const cardW = isCompactLandscape ? 60 : (window.innerWidth <= 600 ? 68 : 96);
    let overlap = isCompactLandscape ? -16 : -24;
    if (n > 1) {
      const idealGap = (maxSpread - cardW) / (n - 1);
      const minOverlap = isCompactLandscape ? -38 : -58;
      const maxOverlap = isCompactLandscape ? -6 : -10;
      overlap = Math.min(maxOverlap, Math.max(minOverlap, idealGap - cardW));
    }

    tray.style.setProperty('--hand-overlap', `${overlap}px`);

    tray.innerHTML = cards
      .map((c, idx) => {
        const norm = n > 1 ? (idx / (n - 1)) * 2 - 1 : 0; // -1 to 1
        const rot = n > 1 ? norm * Math.min(isCompactLandscape ? 9 : 13, n * (isCompactLandscape ? 1.0 : 1.35)) : 0;
        const arcY = Math.abs(norm) * Math.abs(norm) * Math.min(isCompactLandscape ? 5 : 10, n * (isCompactLandscape ? 0.7 : 1.2));
        const playable = isMyTurn && playableSet.has(c.uid);
        const unplayable = isMyTurn && !playable;
        const justDrawn = isMyTurn && room.drawnCardUid === c.uid;
        return `<div class="hand-card-slot" style="--fan-rot:${rot.toFixed(2)}deg;--fan-y:${arcY.toFixed(1)}px;--z:${idx + 1}">
          ${window.UnoCards.renderCardHTML(c, {
            size: 'md',
            interactive: true,
            playable,
            unplayable,
            justDrawn
          })}
        </div>`;
      })
      .join('');

    tray.querySelectorAll('.uno-card').forEach((el) => {
      el.addEventListener('pointerenter', () => sound.playHover());
      el.addEventListener('click', () => {
        const uid = el.dataset.uid;
        const card = you.hand.find((c) => c.uid === uid);
        if (!card) return;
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
          return;
        }

        if (card.value === 'wild' || card.value === 'wild4') {
          sound.playWild();
          state.pendingWildCardUid = card.uid;
          $('modal-wild').classList.remove('hidden');
          return;
        }

        network.send({ type: 'play_card', cardUid: card.uid });
      });
    });
  }

  // --- Turn Timer Loop ---
  function startTimerLoop() {
    const circumference = 169.6;
    const tick = () => {
      if (state.room && state.room.phase === 'playing' && state.room.turnDeadline) {
        const durationMs = (state.room.settings.turnTimerSec || 25) * 1000;
        const now = Date.now() + state.clientServerOffset;
        const remaining = Math.max(0, state.room.turnDeadline - now);
        const pct = remaining / durationMs;
        const offset = circumference * (1 - pct);
        const urgent = remaining <= 5500;

        // Tick audio warning on your turn
        if (state.room.currentPlayerId === state.room.youId && remaining > 0 && remaining <= 5000) {
          const sec = Math.ceil(remaining / 1000);
          if (sec !== state.lastTickSecond) {
            state.lastTickSecond = sec;
            sound.playTick();
          }
        }

        document.querySelectorAll('[data-timer-for]').forEach((circle) => {
          const pid = circle.dataset.timerFor;
          if (pid === state.room.currentPlayerId) {
            circle.style.strokeDashoffset = String(offset);
            circle.classList.toggle('is-urgent', urgent);
          } else {
            circle.style.strokeDashoffset = String(circumference);
            circle.classList.remove('is-urgent');
          }
        });

        const selfRing = $('self-timer-fg');
        if (state.room.currentPlayerId === state.room.youId) {
          selfRing.style.strokeDashoffset = String(offset);
          selfRing.classList.toggle('is-urgent', urgent);
        } else {
          selfRing.style.strokeDashoffset = String(circumference);
          selfRing.classList.remove('is-urgent');
        }
      }
      state.timerRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  // --- FX & Animations ---
  function getAnchorPoint(playerId) {
    if (!state.room) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    if (playerId === 'deck') {
      const r = $('btn-draw-pile').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    if (playerId === 'discard') {
      const r = $('discard-anchor').getBoundingClientRect();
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
    el.innerHTML = cardObj
      ? window.UnoCards.renderCardHTML(cardObj, { size: 'sm' })
      : window.UnoCards.renderCardBackHTML('sm');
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
      blue: 'rgba(30, 111, 217, 0.55)'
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
        case 'reverse': {
          sound.playReverse();
          const orbit = $('direction-orbit');
          orbit.classList.add('is-flash');
          setTimeout(() => orbit.classList.remove('is-flash'), 650);
          spawnStamp('REVERSE!', { x: window.innerWidth / 2, y: window.innerHeight * 0.44 }, 'gold');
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
        case 'emote': {
          sound.playEmote();
          spawnEmote(evt.emote, getAnchorPoint(evt.playerId));
          break;
        }
        case 'player_join': {
          sound.playJoin();
          showToast(`${evt.name} joined the table`);
          break;
        }
        case 'win': {
          sound.playVictory();
          confetti.burst(150);
          setTimeout(() => confetti.burst(90), 500);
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

  // --- Results Modal ---
  function renderResultsModal(room) {
    const summary = room.lastRoundSummary;
    if (!summary) return;
    $('results-kicker').textContent = `ROUND ${summary.roundNumber} COMPLETE`;
    $('results-winner').textContent = `${summary.winnerName} Wins!`;
    $('results-points').textContent = `+${summary.pointsEarned} points awarded`;

    $('results-leaderboard').innerHTML = summary.rankings
      .map(
        (r, i) => `
      <div class="lb-row ${r.playerId === summary.winnerId ? 'is-winner' : ''}">
        <div class="lb-left">
          <span class="lb-rank">#${i + 1}</span>
          <span class="lb-name">${escapeHtml(r.name)}${r.playerId === room.youId ? ' (You)' : ''}</span>
        </div>
        <div class="lb-stats">
          <span>${r.wins}W</span>
          <span class="lb-score">${r.score} pts</span>
        </div>
      </div>`
      )
      .join('');

    const host = isHost();
    $('btn-results-rematch').classList.toggle('hidden', !host);
    $('btn-results-lobby').classList.toggle('hidden', !host);
    $('modal-results').classList.remove('hidden');
  }

  // --- Toasts ---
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

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  init();
})();
