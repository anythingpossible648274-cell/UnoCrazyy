'use strict';

const LIGHT_COLORS = ['red', 'yellow', 'green', 'blue'];
const DARK_COLORS = ['pink', 'teal', 'purple', 'orange'];
const CLASSIC_VALUES_TWO = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
const FLIP_LIGHT_VALUES_TWO = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw1', 'flip'];
const FLIP_DARK_VALUES_TWO = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip_all', 'reverse', 'draw5', 'flip'];
const LIAR_NUMBERS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const GAME_MODES = ['classic', 'flip', 'liar'];
const TEAM_FORMATS = ['single', '2v2', '3v3'];

const MAX_PLAYERS = 7;
const MIN_PLAYERS = 2;
const INITIAL_HAND_SIZE = 7;
const LIAR_HAND_SIZE = 8;

const BOT_NAMES = ['Nova', 'Atlas', 'Vesper', 'Kai', 'Soren', 'Lyra', 'Orion', 'Mila', 'Zara', 'Theo'];
const SEAT_ACCENTS = ['#e05a47', '#eab308', '#34d399', '#38bdf8', '#f472b6', '#a78bfa', '#fb923c'];
const AVATAR_EMBLEMS = ['spade', 'crown', 'diamond', 'star', 'flame', 'heart', 'bolt'];

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function randomId(prefix = 'p') {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createClassicDeck() {
  const deck = [];
  let seq = 1;
  for (const color of LIGHT_COLORS) {
    deck.push({ uid: `c${seq++}`, color, value: '0' });
    for (const value of CLASSIC_VALUES_TWO) {
      deck.push({ uid: `c${seq++}`, color, value });
      deck.push({ uid: `c${seq++}`, color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ uid: `c${seq++}`, color: 'wild', value: 'wild' });
    deck.push({ uid: `c${seq++}`, color: 'wild', value: 'wild4' });
  }
  return shuffle(deck);
}

function createFlipDeck() {
  // 112 double-sided cards: Light Side & Dark Side shuffled independently and paired
  const lightFaces = [];
  for (const color of LIGHT_COLORS) {
    for (const value of FLIP_LIGHT_VALUES_TWO) {
      lightFaces.push({ color, value });
      lightFaces.push({ color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    lightFaces.push({ color: 'wild', value: 'wild' });
    lightFaces.push({ color: 'wild', value: 'wild2' });
  }

  const darkFaces = [];
  for (const color of DARK_COLORS) {
    for (const value of FLIP_DARK_VALUES_TWO) {
      darkFaces.push({ color, value });
      darkFaces.push({ color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    darkFaces.push({ color: 'wild', value: 'wild' });
    darkFaces.push({ color: 'wild', value: 'wild_color' });
  }

  const shuffledLight = shuffle(lightFaces);
  const shuffledDark = shuffle(darkFaces);
  const deck = shuffledLight.map((light, i) => ({
    uid: `f${i + 1}`,
    light,
    dark: shuffledDark[i]
  }));
  return shuffle(deck);
}

function createLiarDeck() {
  // 80 clean number cards: 4 colors x 2 copies each of 0-9
  const deck = [];
  let seq = 1;
  for (const color of LIGHT_COLORS) {
    for (const value of LIAR_NUMBERS) {
      deck.push({ uid: `l${seq++}`, color, value });
      deck.push({ uid: `l${seq++}`, color, value });
    }
  }
  return shuffle(deck);
}

function projectCard(card, side = 'light', mode = 'classic') {
  if (!card) return null;
  if (mode === 'flip' && card.light && card.dark) {
    const face = side === 'dark' ? card.dark : card.light;
    return { uid: card.uid, color: face.color, value: face.value, side };
  }
  return { uid: card.uid, color: card.color, value: card.value, side: 'light' };
}

function cardPoints(card, mode = 'classic', side = 'light') {
  if (!card) return 0;
  const view = projectCard(card, side, mode);
  if (mode === 'liar') {
    return parseInt(view.value, 10) || 1;
  }
  if (mode === 'flip') {
    switch (view.value) {
      case 'wild_color': return 60;
      case 'wild2': return 50;
      case 'wild': return 40;
      case 'skip_all': return 30;
      case 'draw5':
      case 'reverse':
      case 'skip':
      case 'flip': return 20;
      case 'draw1': return 10;
      default: return parseInt(view.value, 10) || 0;
    }
  }
  if (view.value === 'wild' || view.value === 'wild4') return 50;
  if (view.value === 'skip' || view.value === 'reverse' || view.value === 'draw2') return 20;
  return parseInt(view.value, 10) || 0;
}

function isWild(face) {
  if (!face) return false;
  return face.color === 'wild' || face.value === 'wild' || face.value === 'wild4' || face.value === 'wild2' || face.value === 'wild_color';
}

function getActiveColors(mode, side) {
  if (mode === 'flip' && side === 'dark') return DARK_COLORS;
  return LIGHT_COLORS;
}

function isValidPlay(card, topCard, currentColor, pendingDraw, pendingDrawType, settings, mode = 'classic', side = 'light') {
  if (!card || !topCard) return false;
  const face = projectCard(card, side, mode);
  const topFace = projectCard(topCard, side, mode);

  if (pendingDraw > 0 && settings.stacking) {
    // Dark Side remains unchanged
    if (side === 'dark' && mode === 'flip') {
      if (pendingDrawType === 'draw5') {
        return face.value === 'draw5';
      }
      return false;
    }

    // Light Side strict power hierarchy: +1 < +2 (draw2/wild2) < +4
    if (pendingDrawType === 'draw1') {
      return ['draw1', 'draw2', 'wild2', 'wild4'].includes(face.value);
    }
    if (pendingDrawType === 'draw2' || pendingDrawType === 'wild2') {
      return ['draw2', 'wild2', 'wild4'].includes(face.value);
    }
    if (pendingDrawType === 'wild4') {
      return face.value === 'wild4';
    }
    if (pendingDrawType === 'draw5') {
      return face.value === 'draw5';
    }
    return false;
  }

  if (isWild(face)) return true;
  if (face.color === currentColor) return true;
  if (face.value === topFace.value) return true;
  return false;
}

class UnoRoom {
  constructor(code, hostName, hostAvatar, isPublic = true, onEvent = () => {}) {
    this.code = code;
    this.isPublic = Boolean(isPublic);
    this.onEvent = onEvent;
    this.createdAt = Date.now();
    this.updatedAt = Date.now();

    this.settings = {
      mode: 'classic', // 'classic' | 'flip' | 'liar'
      teamFormat: 'single', // 'single' | '2v2' | '3v3'
      stacking: true,
      drawUntilPlayable: false,
      ruleSevenSwap: false,
      ruleMultiPlay: false,
      turnTimerSec: 25
    };

    this.teamScores = { A: 0, B: 0 };
    this.teamWins = { A: 0, B: 0 };

    this.phase = 'lobby'; // 'lobby' | 'playing' | 'finished'
    this.players = [];
    this.hostId = null;

    // Classic & Flip state
    this.side = 'light'; // 'light' | 'dark'
    this.drawPile = [];
    this.discardPile = [];
    this.currentColor = 'red';
    this.turnIndex = 0;
    this.direction = 1;
    this.pendingDraw = 0;
    this.pendingDrawType = null;
    this.drawnCardUid = null;

    // Liar mode state
    this.liarSubPhase = 'play'; // 'play' | 'reveal'
    this.liarTablePile = []; // all face-down cards accumulated on table
    this.liarActiveClaim = null; // '0'..'9'
    this.liarMustChooseClaim = false;
    this.liarLastThrow = null; // { playerId, playerName, cards: [], claim, count }
    this.liarSkipAllVotes = {}; // playerId -> true
    this.liarFinalCheckTimer = null;
    this.liarFinalCheckDeadline = null;
    this.liarRevealData = null;
    this.liarRevealTimer = null;
    this.liarRevealDeadline = null;
    this.liarBotChallengeTimer = null;

    this.turnDeadline = null;
    this.roundNumber = 0;
    this.winnerId = null;
    this.finishOrder = [];
    this.pendingReshuffleFx = false;
    this.lastRoundSummary = null;
    this.lastActionText = '';
    this.turnSeq = 0;

    this.turnTimer = null;
    this.botTimer = null;
    this.botUnoTimers = new Map();
    this.botCatchTimers = new Map();
    this.autoPassTimer = null;

    this.addPlayer(hostName, hostAvatar, false);
    this.hostId = this.players[0].id;
  }

  touch() {
    this.updatedAt = Date.now();
  }

  runSafe(label, fn) {
    try {
      return fn();
    } catch (err) {
      console.error(`[UnoRoom ${this.code}] error in ${label}:`, err);
      if (this.phase === 'playing') {
        try {
          if (this.settings.mode === 'liar') {
            this.clearLiarActionTimers();
            if (this.liarRevealTimer) {
              clearTimeout(this.liarRevealTimer);
              this.liarRevealTimer = null;
            }
            this.liarRevealDeadline = null;
            this.liarFinalCheckDeadline = null;
            this.liarRevealData = null;
            this.liarSubPhase = 'play';
            this.liarMustChooseClaim = !this.liarLastThrow;
            const cur = this.getCurrentPlayer();
            if (!cur || cur.finishedRank || cur.hand.length === 0) {
              this.advanceTurnIndex(1);
            }
            this.lastActionText = 'Recovered turn — play continues!';
            this.touch();
            this.scheduleLiarTurn();
            this.emitState();
          } else {
            this.advanceTurnIndex(1);
            this.lastActionText = 'Recovered turn — play continues!';
            this.touch();
            this.scheduleTurnSideEffects();
            this.emitState();
          }
        } catch (recErr) {
          console.error(`[UnoRoom ${this.code}] recovery failed:`, recErr);
        }
      }
      return undefined;
    }
  }

  ensureHealthyProgress() {
    if (this.phase !== 'playing') return false;
    const now = Date.now();

    // Ensure at least 2 active players or end cleanly
    const active = this.getActivePlayers();
    if (active.length <= 1) {
      const winner = this.getPlayer(this.finishOrder[0]) || active[0] || this.players[0];
      const fx = [];
      this.finishRound(winner, fx);
      return true;
    }

    if (this.settings.mode === 'liar') {
      if (this.liarSubPhase === 'reveal') {
        if (!this.liarRevealDeadline || now > this.liarRevealDeadline + 2500) {
          this.completeLiarReveal();
          return true;
        }
        return false;
      }

      if (this.liarFinalCheckDeadline) {
        if (now > this.liarFinalCheckDeadline + 2500) {
          this.completeLiarFinalCheck();
          return true;
        }
        return false;
      }

      const cur = this.getCurrentPlayer();
      if (!cur || cur.finishedRank || cur.hand.length === 0) {
        this.liarMustChooseClaim = !this.liarLastThrow;
        this.advanceTurnIndex(1);
        this.touch();
        this.scheduleLiarTurn();
        this.emitState();
        return true;
      }

      if (!this.turnDeadline) {
        this.scheduleLiarTurn();
        this.emitState();
        return true;
      }

      if (now > this.turnDeadline + 2500) {
        if (this.liarLastThrow && !this.liarMustChooseClaim) {
          this.liarSkipTurn(cur.id, true);
        } else {
          const pick = cur.hand[0];
          this.liarThrow(cur.id, [pick.uid], pick.value);
        }
        return true;
      }
      return false;
    }

    // Classic & Flip watchdog
    const cur = this.getCurrentPlayer();
    if (!cur || cur.finishedRank) {
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitState();
      return true;
    }

    if (!this.turnDeadline) {
      this.scheduleTurnSideEffects();
      this.emitState();
      return true;
    }

    if (now > this.turnDeadline + 2500) {
      this.handleTurnTimeout(cur.id);
      return true;
    }
    return false;
  }

  clearAllTimers() {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.autoPassTimer) {
      clearTimeout(this.autoPassTimer);
      this.autoPassTimer = null;
    }
    if (this.liarRevealTimer) {
      clearTimeout(this.liarRevealTimer);
      this.liarRevealTimer = null;
    }
    this.liarRevealDeadline = null;
    if (this.liarFinalCheckTimer) {
      clearTimeout(this.liarFinalCheckTimer);
      this.liarFinalCheckTimer = null;
    }
    this.liarFinalCheckDeadline = null;
    if (this.liarBotChallengeTimer) {
      clearTimeout(this.liarBotChallengeTimer);
      this.liarBotChallengeTimer = null;
    }
    for (const t of this.botUnoTimers.values()) clearTimeout(t);
    this.botUnoTimers.clear();
    for (const t of this.botCatchTimers.values()) clearTimeout(t);
    this.botCatchTimers.clear();
  }

  getPlayer(playerId) {
    return this.players.find((p) => p.id === playerId) || null;
  }

  getPlayerByToken(token) {
    return this.players.find((p) => p.token === token) || null;
  }

  getCurrentPlayer() {
    if (this.players.length === 0) return null;
    return this.players[this.turnIndex % this.players.length] || null;
  }

  getTopCard() {
    return this.discardPile.length > 0 ? this.discardPile[this.discardPile.length - 1] : null;
  }

  pickSeatAppearance() {
    const usedAccents = new Set(this.players.map((p) => p.accent));
    const accent = SEAT_ACCENTS.find((c) => !usedAccents.has(c)) || SEAT_ACCENTS[this.players.length % SEAT_ACCENTS.length];
    const usedEmblems = new Set(this.players.map((p) => p.avatar));
    const avatar = AVATAR_EMBLEMS.find((a) => !usedEmblems.has(a)) || AVATAR_EMBLEMS[this.players.length % AVATAR_EMBLEMS.length];
    return { accent, avatar };
  }

  addPlayer(rawName, preferredAvatar = null, isBot = false, extraMeta = null) {
    if (this.players.length >= MAX_PLAYERS) {
      return { error: 'Room is full (max 7 players).' };
    }
    if (this.phase !== 'lobby') {
      return { error: 'Game is already in progress.' };
    }

    const sanitizedName = String(rawName || '')
      .trim()
      .replace(/[^\w\s\-'.!]/g, '')
      .slice(0, 18);

    const usedNames = new Set(this.players.map((p) => p.name.toLowerCase()));
    let name = sanitizedName || (isBot ? this.pickBotName(usedNames) : `Player ${this.players.length + 1}`);
    if (usedNames.has(name.toLowerCase())) {
      let suffix = 2;
      while (usedNames.has(`${name} ${suffix}`.toLowerCase())) suffix++;
      name = `${name} ${suffix}`.slice(0, 18);
    }

    const appearance = this.pickSeatAppearance();
    const validAvatars = new Set([
      'spade', 'crown', 'diamond', 'star', 'flame', 'moon', 'bolt', 'heart',
      'boy', 'girl', 'man', 'woman', 'cat',
      'fox', 'panda', 'ninja', 'alien', 'lion', 'wolf', 'joker', 'pirate', 'mecha', 'dragon', 'phoenix', 'ghost',
      'admin_sovereign'
    ]);
    const rawAvatar = typeof preferredAvatar === 'string' ? preferredAvatar.trim() : '';
    const isSafeAvatarKey = rawAvatar && (validAvatars.has(rawAvatar) || /^[a-z0-9_]{1,28}$/.test(rawAvatar));
    const avatar = isSafeAvatarKey ? rawAvatar : appearance.avatar;

    const counts = this.getTeamCounts();
    const initialTeam = this.isTeamMode() ? (counts.A <= counts.B ? 'A' : 'B') : null;

    const player = {
      id: randomId(isBot ? 'b' : 'p'),
      token: randomId('tok'),
      accountId: extraMeta && extraMeta.accountId ? extraMeta.accountId : null,
      cosmetics: extraMeta && extraMeta.cosmetics ? { ...extraMeta.cosmetics } : null,
      name,
      avatar,
      accent: appearance.accent,
      isBot,
      connected: true,
      team: initialTeam,
      hand: [],
      calledUno: false,
      caughtUno: false,
      finishedRank: 0,
      score: 0,
      wins: 0,
      seatIndex: this.players.length
    };

    this.players.push(player);
    this.reindexSeats();
    this.touch();
    return { player };
  }

  pickBotName(usedNames) {
    const available = BOT_NAMES.filter((n) => !usedNames.has(n.toLowerCase()));
    if (available.length > 0) {
      return available[Math.floor(Math.random() * available.length)];
    }
    return `Bot ${this.players.length + 1}`;
  }

  reindexSeats() {
    this.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
  }

  removePlayer(playerId) {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { error: 'Player not found.' };

    const removed = this.players[idx];
    this.players.splice(idx, 1);
    this.reindexSeats();

    const humanPlayers = this.players.filter((p) => !p.isBot);
    if (this.players.length === 0 || humanPlayers.length === 0) {
      this.clearAllTimers();
      return { removed, empty: true };
    }

    if (this.hostId === playerId) {
      const nextHost = humanPlayers.find((p) => p.connected) || humanPlayers[0];
      this.hostId = nextHost.id;
    }

    if (this.phase === 'playing') {
      if (removed.hand.length > 0 && this.settings.mode !== 'liar') {
        this.drawPile.push(...removed.hand);
        this.drawPile = shuffle(this.drawPile);
      }

      if (this.players.length < MIN_PLAYERS) {
        this.clearAllTimers();
        this.phase = 'lobby';
        this.discardPile = [];
        this.drawPile = [];
        this.liarTablePile = [];
        this.pendingDraw = 0;
        this.pendingDrawType = null;
        this.drawnCardUid = null;
        this.lastActionText = `${removed.name} left — returning to lobby.`;
      } else {
        if (idx < this.turnIndex) this.turnIndex--;
        this.turnIndex = ((this.turnIndex % this.players.length) + this.players.length) % this.players.length;
        this.lastActionText = `${removed.name} left the table.`;
        if (this.settings.mode === 'liar') {
          if (this.liarSubPhase === 'play') {
            if (this.liarLastThrow && this.liarLastThrow.playerId === removed.id) {
              this.clearLiarActionTimers();
              this.liarLastThrow = null;
              this.liarSkipAllVotes = {};
              this.liarFinalCheckDeadline = null;
              this.liarMustChooseClaim = true;
            } else {
              delete this.liarSkipAllVotes[removed.id];
              const resolved = this.checkLiarAllSkipAll();
              if (resolved) {
                this.touch();
                return { removed, empty: false };
              }
            }
            if (!this.liarFinalCheckDeadline) {
              this.scheduleLiarTurn();
            }
          }
        } else {
          this.scheduleTurnSideEffects();
        }
      }
    }

    this.touch();
    return { removed, empty: false };
  }

  isTeamMode() {
    return this.settings.teamFormat === '2v2' || this.settings.teamFormat === '3v3';
  }

  getRequiredPlayersForFormat() {
    if (this.settings.teamFormat === '2v2') return 4;
    if (this.settings.teamFormat === '3v3') return 6;
    return null;
  }

  getTeamSizeLimit() {
    if (this.settings.teamFormat === '2v2') return 2;
    if (this.settings.teamFormat === '3v3') return 3;
    return MAX_PLAYERS;
  }

  getTeamCounts() {
    let A = 0;
    let B = 0;
    let none = 0;
    for (const p of this.players) {
      if (p.team === 'A') A++;
      else if (p.team === 'B') B++;
      else none++;
    }
    return { A, B, none };
  }

  autoAssignTeams() {
    if (!this.isTeamMode()) {
      for (const p of this.players) p.team = null;
      return;
    }
    this.players.forEach((p, idx) => {
      p.team = idx % 2 === 0 ? 'A' : 'B';
    });
  }

  interleavePlayersByTeam() {
    if (!this.isTeamMode()) return;
    const teamA = this.players.filter((p) => p.team === 'A');
    const teamB = this.players.filter((p) => p.team === 'B');
    const interleaved = [];
    const maxLen = Math.max(teamA.length, teamB.length);
    for (let i = 0; i < maxLen; i++) {
      if (teamA[i]) interleaved.push(teamA[i]);
      if (teamB[i]) interleaved.push(teamB[i]);
    }
    if (interleaved.length === this.players.length) {
      this.players = interleaved;
      this.reindexSeats();
    }
  }

  setPlayerTeam(requesterId, targetId, requestedTeam = 'swap') {
    if (!this.isTeamMode()) {
      return { error: 'Switch to 2v2 or 3v3 mode to pick teams.' };
    }
    if (this.phase !== 'lobby') {
      return { error: 'Cannot change teams during a match.' };
    }
    const target = this.getPlayer(targetId);
    if (!target) {
      return { error: 'Player not found.' };
    }
    if (requesterId !== targetId && requesterId !== this.hostId) {
      return { error: 'Only the player or host can change that team.' };
    }
    if (requestedTeam === 'A' || requestedTeam === 'B') {
      target.team = requestedTeam;
    } else {
      target.team = target.team === 'A' ? 'B' : 'A';
    }
    this.touch();
    return { ok: true, player: target };
  }

  validateStartConditions() {
    const fmt = this.settings.teamFormat;
    if (fmt === '2v2' || fmt === '3v3') {
      const req = fmt === '2v2' ? 4 : 6;
      const perTeam = req / 2;
      if (this.players.length !== req) {
        const diff = req - this.players.length;
        const detail =
          diff > 0
            ? `Add ${diff} more player${diff === 1 ? '' : 's'} (or bots) to start.`
            : `Remove ${Math.abs(diff)} player${Math.abs(diff) === 1 ? '' : 's'} — ${fmt} cannot start with ${this.players.length} players.`;
        return {
          errorTitle: fmt === '2v2' ? '2v2 Needs Exactly 4 Players' : '3v3 Needs Exactly 6 Players',
          error: `${fmt} mode requires exactly ${req} players (currently ${this.players.length}). ${detail}`,
          errorCode: 'TEAM_PLAYERS'
        };
      }
      const counts = this.getTeamCounts();
      if (counts.none > 0) {
        return {
          errorTitle: 'Teams Not Selected',
          error: `Every player must pick Team A or Team B before starting ${fmt} (${counts.none} unassigned).`,
          errorCode: 'TEAM_UNASSIGNED'
        };
      }
      if (counts.A !== perTeam || counts.B !== perTeam) {
        return {
          errorTitle: 'Teams Are Unbalanced',
          error: `${fmt} needs ${perTeam} players on each team (currently Team A: ${counts.A}, Team B: ${counts.B}). Swap teams in the lobby to balance!`,
          errorCode: 'TEAM_BALANCE'
        };
      }
      return { ok: true };
    }

    if (this.players.length < MIN_PLAYERS) {
      return {
        errorTitle: 'Not Enough Players',
        error: 'Need at least 2 players (or add AI bots) to start.',
        errorCode: 'MIN_PLAYERS'
      };
    }
    return { ok: true };
  }

  updateSettings(requesterId, nextSettings = {}) {
    if (requesterId !== this.hostId) {
      return { error: 'Only the host can change room settings.' };
    }
    if (this.phase !== 'lobby') {
      return { error: 'Cannot change settings mid-game.' };
    }

    if (typeof nextSettings.mode === 'string' && GAME_MODES.includes(nextSettings.mode)) {
      this.settings.mode = nextSettings.mode;
    }
    if (typeof nextSettings.teamFormat === 'string' && TEAM_FORMATS.includes(nextSettings.teamFormat)) {
      const prevFmt = this.settings.teamFormat;
      this.settings.teamFormat = nextSettings.teamFormat;
      if (prevFmt !== nextSettings.teamFormat) {
        this.teamScores = { A: 0, B: 0 };
        this.teamWins = { A: 0, B: 0 };
        this.autoAssignTeams();
      }
    }
    if (typeof nextSettings.stacking === 'boolean') {
      this.settings.stacking = nextSettings.stacking;
    }
    if (typeof nextSettings.drawUntilPlayable === 'boolean') {
      this.settings.drawUntilPlayable = nextSettings.drawUntilPlayable;
    }
    if (typeof nextSettings.ruleSevenSwap === 'boolean') {
      this.settings.ruleSevenSwap = nextSettings.ruleSevenSwap;
    }
    if (typeof nextSettings.ruleMultiPlay === 'boolean') {
      this.settings.ruleMultiPlay = nextSettings.ruleMultiPlay;
    }
    if (typeof nextSettings.isPublic === 'boolean') {
      this.isPublic = nextSettings.isPublic;
    }
    if (typeof nextSettings.turnTimerSec === 'number') {
      this.settings.turnTimerSec = Math.max(12, Math.min(60, Math.round(nextSettings.turnTimerSec)));
    }
    this.touch();
    return { ok: true };
  }

  ensureDrawPile(count = 1) {
    if (this.drawPile.length >= count) return;
    if (this.discardPile.length <= 1) return;

    const top = this.discardPile.pop();
    const recycled = this.discardPile;
    this.discardPile = [top];
    this.drawPile.push(...shuffle(recycled));
    this.pendingReshuffleFx = true;
  }

  drawCardsFromPile(count) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      this.ensureDrawPile(1);
      if (this.drawPile.length === 0) break;
      drawn.push(this.drawPile.pop());
    }
    return drawn;
  }

  startGame(requesterId) {
    if (requesterId !== this.hostId) {
      return { error: 'Only the host can start the game.' };
    }
    if (this.phase === 'playing') {
      return { error: 'Game is already running.' };
    }
    const valid = this.validateStartConditions();
    if (valid.error) {
      return valid;
    }

    if (this.isTeamMode()) {
      this.interleavePlayersByTeam(); // Guarantee opposite (2v2) / alternating (3v3) seating!
    }

    this.clearAllTimers();
    this.roundNumber++;
    this.phase = 'playing';
    this.winnerId = null;
    this.finishOrder = [];
    this.pendingReshuffleFx = false;
    this.lastRoundSummary = null;
    this.pendingDraw = 0;
    this.pendingDrawType = null;
    this.drawnCardUid = null;
    this.direction = 1;
    this.side = 'light';
    this.turnSeq = 0;

    for (const p of this.players) {
      p.hand = [];
      p.calledUno = false;
      p.caughtUno = false;
      p.finishedRank = 0;
    }

    if (this.settings.mode === 'liar') {
      this.startLiarRound();
      return { ok: true };
    }

    this.drawPile = this.settings.mode === 'flip' ? createFlipDeck() : createClassicDeck();
    this.discardPile = [];

    // Round-robin deal
    for (let r = 0; r < INITIAL_HAND_SIZE; r++) {
      for (const p of this.players) {
        p.hand.push(this.drawPile.pop());
      }
    }

    // Opening card (never wild4 / wild2 / wild_color)
    let opener = this.drawPile.pop();
    while (['wild4', 'wild2', 'wild_color'].includes(projectCard(opener, this.side, this.settings.mode).value)) {
      this.drawPile.unshift(opener);
      this.drawPile = shuffle(this.drawPile);
      opener = this.drawPile.pop();
    }
    this.discardPile.push(opener);

    this.turnIndex = Math.floor(Math.random() * this.players.length);
    const openerFace = projectCard(opener, this.side, this.settings.mode);
    const openingFx = [];

    if (isWild(openerFace)) {
      const colors = getActiveColors(this.settings.mode, this.side);
      this.currentColor = colors[Math.floor(Math.random() * colors.length)];
      this.lastActionText = `Opening Wild! Color starts on ${this.currentColor.toUpperCase()}.`;
      openingFx.push({ type: 'wild_color', color: this.currentColor });
    } else if (openerFace.value === 'flip') {
      this.side = 'dark';
      const newTop = projectCard(opener, this.side, this.settings.mode);
      this.currentColor = isWild(newTop) ? DARK_COLORS[0] : newTop.color;
      this.lastActionText = `Opening Flip! Welcome to the Dark Side!`;
      openingFx.push({ type: 'flip_side', side: 'dark' });
    } else {
      this.currentColor = openerFace.color;
      const firstPlayer = this.getCurrentPlayer();
      if (openerFace.value === 'reverse') {
        this.direction = -1;
        this.lastActionText = `Opening Reverse! Counter-clockwise from ${firstPlayer.name}.`;
        openingFx.push({ type: 'reverse' });
      } else if (openerFace.value === 'skip') {
        this.lastActionText = `Opening Skip! ${firstPlayer.name} is skipped.`;
        openingFx.push({ type: 'skip', targetId: firstPlayer.id });
        this.advanceTurnIndex(1);
      } else if (openerFace.value === 'draw2' || openerFace.value === 'draw1') {
        const amt = openerFace.value === 'draw1' ? 1 : 2;
        if (this.settings.stacking) {
          this.pendingDraw = amt;
          this.pendingDrawType = openerFace.value;
          this.lastActionText = `Opening +${amt}! ${firstPlayer.name} can stack or draw ${amt}.`;
        } else {
          const cards = this.drawCardsFromPile(amt);
          firstPlayer.hand.push(...cards);
          this.lastActionText = `Opening +${amt}! ${firstPlayer.name} draws ${amt} and is skipped.`;
          openingFx.push({ type: 'draw_penalty', targetId: firstPlayer.id, count: cards.length });
          this.advanceTurnIndex(1);
        }
      } else {
        this.lastActionText = `${firstPlayer.name}'s turn to start!`;
      }
    }

    this.touch();
    this.emitFx([
      { type: 'deal', count: INITIAL_HAND_SIZE, playerIds: this.players.map((p) => p.id) },
      ...openingFx
    ]);
    this.scheduleTurnSideEffects();
    return { ok: true };
  }

  returnToLobby(requesterId) {
    if (requesterId !== this.hostId) {
      return { error: 'Only the host can return to the lobby.' };
    }
    this.clearAllTimers();
    this.phase = 'lobby';
    this.drawPile = [];
    this.discardPile = [];
    this.liarTablePile = [];
    this.liarActiveClaim = null;
    this.liarLastThrow = null;
    this.liarSkipAllVotes = {};
    this.liarFinalCheckDeadline = null;
    this.liarRevealData = null;
    this.liarSubPhase = 'play';
    this.liarMustChooseClaim = false;
    this.pendingDraw = 0;
    this.pendingDrawType = null;
    this.drawnCardUid = null;
    this.side = 'light';
    this.winnerId = null;
    this.finishOrder = [];
    this.pendingReshuffleFx = false;
    this.lastActionText = 'Ready for the next round!';
    for (const p of this.players) {
      p.hand = [];
      p.calledUno = false;
      p.caughtUno = false;
      p.finishedRank = 0;
    }
    this.touch();
    this.emitState();
    return { ok: true };
  }

  isActivePlayer(player) {
    return Boolean(player && !player.finishedRank);
  }

  getActivePlayers() {
    return this.players.filter((p) => !p.finishedRank);
  }

  getTargetWinnersCount() {
    const n = this.players.length;
    if (n <= 2) return 1;
    if (n === 3) return 2;
    return 3; // 4, 5, 6, 7 players all play until Top 3 podium finishes!
  }

  getNextActiveIndex(fromIdx, steps = 1) {
    const n = this.players.length;
    if (n === 0) return 0;
    if (steps === 0) {
      // Check current first; if finished, advance 1 step
      if (this.players[fromIdx] && !this.players[fromIdx].finishedRank) return fromIdx;
      steps = 1;
    }
    let idx = ((fromIdx % n) + n) % n;
    let remaining = Math.abs(steps);
    let safety = 0;
    while (remaining > 0 && safety < n * 3) {
      idx = ((idx + this.direction) % n + n) % n;
      if (!this.players[idx].finishedRank) {
        remaining--;
      }
      safety++;
    }
    return idx;
  }

  advanceTurnIndex(steps = 1) {
    this.turnIndex = this.getNextActiveIndex(this.turnIndex, steps);
  }

  handlePlayerFinished(player, fx = []) {
    if (!player || player.finishedRank) return false;
    this.finishOrder.push(player.id);
    player.finishedRank = this.finishOrder.length;
    player.calledUno = false;
    player.caughtUno = false;

    if (this.isTeamMode()) {
      const team = player.team || 'A';
      const goal = this.settings.teamFormat === '3v3' ? 2 : 1;
      const teamDoneCount = this.players.filter((p) => p.team === team && p.finishedRank > 0).length;
      const activeLeft = this.getActivePlayers();

      if (teamDoneCount >= goal || activeLeft.length <= 1) {
        this.finishRound(player, fx, team);
        return true;
      }

      // 3v3: 1st finisher on a team goes to spectate until a 2nd teammate finishes!
      this.lastActionText = `${player.name} (Team ${team}) finished (${teamDoneCount}/${goal})! Spectating — 1 more needed for Team ${team} Victory!`;
      fx.push({
        type: 'player_finished',
        playerId: player.id,
        playerName: player.name,
        rank: player.finishedRank,
        team,
        teamDoneCount,
        teamGoal: goal
      });
      return false;
    }

    const target = this.getTargetWinnersCount();
    const activeLeft = this.getActivePlayers();

    // End round if Top-3 (or target count) filled OR only 1 active player remains!
    if (this.finishOrder.length >= target || activeLeft.length <= 1) {
      const winner = this.getPlayer(this.finishOrder[0]) || player;
      this.finishRound(winner, fx);
      return true;
    }

    // Otherwise player enters SPECTATE mode & match continues!
    const suffix = player.finishedRank === 1 ? 'st' : (player.finishedRank === 2 ? 'nd' : 'rd');
    this.lastActionText = `${player.name} finished #${player.finishedRank} (${player.finishedRank}${suffix})! Now spectating — battle continues!`;
    fx.push({
      type: 'player_finished',
      playerId: player.id,
      playerName: player.name,
      rank: player.finishedRank,
      targetWinners: target
    });
    return false;
  }

  // ==================== CLASSIC & FLIP LOGIC ====================

  flipAllCards() {
    this.side = this.side === 'light' ? 'dark' : 'light';
    // Flip discard pile so the played Flip card ends on the bottom, exposing opposite side
    this.discardPile.reverse();
    this.drawPile.reverse();
    const top = this.getTopCard();
    const topFace = projectCard(top, this.side, 'flip');
    if (topFace && !isWild(topFace)) {
      this.currentColor = topFace.color;
    } else if (topFace && isWild(topFace)) {
      const colors = getActiveColors('flip', this.side);
      this.currentColor = colors[Math.floor(Math.random() * colors.length)];
    }
  }

  drawUntilColor(player, targetColor) {
    const drawn = [];
    const maxPull = 14;
    for (let i = 0; i < maxPull; i++) {
      const [card] = this.drawCardsFromPile(1);
      if (!card) break;
      player.hand.push(card);
      drawn.push(card);
      const face = projectCard(card, this.side, this.settings.mode);
      if (!isWild(face) && face.color === targetColor) {
        break;
      }
    }
    return drawn;
  }

  scheduleTurnSideEffects() {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.autoPassTimer) {
      clearTimeout(this.autoPassTimer);
      this.autoPassTimer = null;
    }

    if (this.phase !== 'playing' || this.settings.mode === 'liar') return;

    this.turnSeq++;
    let current = this.getCurrentPlayer();
    if (!current) return;
    if (current.finishedRank) {
      this.advanceTurnIndex(1);
      current = this.getCurrentPlayer();
      if (!current || current.finishedRank) return;
    }

    const durationMs = (this.settings.turnTimerSec || 25) * 1000;
    this.turnDeadline = Date.now() + durationMs;

    const capturedSeq = this.turnSeq;
    this.turnTimer = setTimeout(() => {
      this.runSafe('turnTimer', () => {
        if (this.phase !== 'playing' || this.turnSeq !== capturedSeq) return;
        this.handleTurnTimeout(current.id);
      });
    }, durationMs);

    if (current.isBot) {
      const thinkDelay = 1550 + Math.floor(Math.random() * 750);
      this.botTimer = setTimeout(() => {
        this.runSafe('botTimer', () => {
          if (this.phase !== 'playing' || this.turnSeq !== capturedSeq) return;
          this.runBotTurn(current);
        });
      }, thinkDelay);
    }

    this.scheduleBotCatches();
  }

  scheduleBotCatches() {
    for (const vulnerable of this.players) {
      if (!vulnerable.finishedRank && vulnerable.hand.length === 1 && !vulnerable.calledUno && !vulnerable.caughtUno) {
        if (this.botCatchTimers.has(vulnerable.id)) continue;
        const bots = this.players.filter(
          (p) => !p.finishedRank && p.isBot && p.id !== vulnerable.id && (!this.isTeamMode() || p.team !== vulnerable.team)
        );
        if (bots.length === 0) continue;
        if (Math.random() > 0.7) continue;
        const catcher = bots[Math.floor(Math.random() * bots.length)];
        const delay = 2600 + Math.floor(Math.random() * 1800);
        const timer = setTimeout(() => {
          this.runSafe('botCatchTimer', () => {
            this.botCatchTimers.delete(vulnerable.id);
            if (this.phase !== 'playing') return;
            if (vulnerable.hand.length === 1 && !vulnerable.calledUno && !vulnerable.caughtUno) {
              this.catchUno(catcher.id, vulnerable.id);
            }
          });
        }, delay);
        this.botCatchTimers.set(vulnerable.id, timer);
      } else if (this.botCatchTimers.has(vulnerable.id)) {
        clearTimeout(this.botCatchTimers.get(vulnerable.id));
        this.botCatchTimers.delete(vulnerable.id);
      }
    }
  }

  handleTurnTimeout(playerId) {
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return;

    if (this.drawnCardUid) {
      this.passTurn(playerId, true);
      return;
    }

    if (this.pendingDraw > 0) {
      this.drawAction(playerId, true);
      return;
    }

    const top = this.getTopCard();
    const playable = current.hand.find((c) =>
      isValidPlay(c, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings, this.settings.mode, this.side)
    );
    if (playable && !current.connected) {
      const face = projectCard(playable, this.side, this.settings.mode);
      const color = isWild(face) ? this.chooseBestColorForHand(current.hand) : undefined;
      this.playCard(playerId, playable.uid, color, true);
    } else {
      this.drawAction(playerId, true);
    }
  }

  chooseBestColorForHand(hand) {
    const palette = getActiveColors(this.settings.mode, this.side);
    const counts = {};
    for (const col of palette) counts[col] = 0;
    for (const c of hand) {
      const face = projectCard(c, this.side, this.settings.mode);
      if (palette.includes(face.color)) counts[face.color]++;
    }
    let best = palette[Math.floor(Math.random() * palette.length)];
    let max = -1;
    for (const col of palette) {
      if (counts[col] > max) {
        max = counts[col];
        best = col;
      }
    }
    return best;
  }

  runBotTurn(bot) {
    if (this.phase !== 'playing') return;
    const top = this.getTopCard();

    if (this.drawnCardUid) {
      const drawn = bot.hand.find((c) => c.uid === this.drawnCardUid);
      if (drawn && isValidPlay(drawn, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings, this.settings.mode, this.side)) {
        const face = projectCard(drawn, this.side, this.settings.mode);
        const chosenColor = isWild(face) ? this.chooseBestColorForHand(bot.hand) : undefined;
        if (bot.hand.length === 2 && Math.random() < 0.84) {
          this.callUno(bot.id);
        }
        this.playCard(bot.id, drawn.uid, chosenColor);
      } else {
        this.passTurn(bot.id);
      }
      return;
    }

    const validCards = bot.hand.filter((c) =>
      isValidPlay(c, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings, this.settings.mode, this.side)
    );

    if (validCards.length === 0) {
      this.drawAction(bot.id);
      return;
    }

    const nextIdx = this.getNextActiveIndex(this.turnIndex, 1);
    const nextPlayer = this.players[nextIdx];
    const nextIsTeammate = this.isTeamMode() && nextPlayer && nextPlayer.team && nextPlayer.team === bot.team;
    const nextLow = !nextIsTeammate && nextPlayer && nextPlayer.hand.length <= 2;

    const scored = validCards.map((c) => {
      const face = projectCard(c, this.side, this.settings.mode);
      let score = 0;
      if (this.pendingDraw > 0) {
        score += isWild(face) ? 75 : 100;
        return { c, face, score };
      }
      if (face.color === this.currentColor && !isWild(face)) score += 12;
      if (face.value === 'draw5') score += nextIsTeammate ? -35 : (nextLow ? 65 : 40);
      if (face.value === 'skip_all') score += 48;
      if (face.value === 'draw2' || face.value === 'draw1') score += nextIsTeammate ? -28 : (nextLow ? 42 : 20);
      if (face.value === 'skip') score += nextIsTeammate ? -24 : (nextLow ? 38 : 18);
      if (face.value === 'reverse') score += nextIsTeammate ? 22 : (nextLow ? 30 : 14);
      if (face.value === 'flip') score += nextLow ? 35 : (this.side === 'light' ? 26 : 12);
      if (this.settings.ruleSevenSwap && this.side === 'light' && face.value === '7' && bot.hand.length > 1) {
        const oppPool = this.players.filter(
          (p) => !p.finishedRank && p.id !== bot.id && (!this.isTeamMode() || p.team !== bot.team)
        );
        const oppCounts = oppPool.map((p) => p.hand.length);
        const minOpp = oppCounts.length ? Math.min(...oppCounts) : bot.hand.length;
        // Bots love swapping when an opponent has fewer cards!
        score += minOpp + 1 < bot.hand.length ? 52 : -22;
      }
      if (this.settings.ruleMultiPlay && /^[0-9]$/.test(face.value)) {
        const dupes = bot.hand.filter((h) => projectCard(h, this.side, this.settings.mode).value === face.value).length;
        if (dupes >= 2) score += dupes * 14;
      }
      if (!isWild(face)) {
        const sameColor = bot.hand.filter((h) => projectCard(h, this.side, this.settings.mode).color === face.color).length;
        score += sameColor * 4;
      }
      if (face.value === 'wild') score += bot.hand.length <= 2 ? 25 : -10;
      if (face.value === 'wild4' || face.value === 'wild2' || face.value === 'wild_color') {
        score += nextIsTeammate ? -30 : (nextLow ? 38 : (bot.hand.length <= 2 ? 28 : -12));
      }
      const num = parseInt(face.value, 10);
      if (!Number.isNaN(num)) score += num * 0.5;
      return { c, face, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0].c;
    const chosenFace = scored[0].face;
    const chosenColor = isWild(chosenFace)
      ? this.chooseBestColorForHand(bot.hand.filter((h) => h.uid !== chosen.uid))
      : undefined;

    let swapTargetId = null;
    if (this.settings.ruleSevenSwap && this.side === 'light' && chosenFace.value === '7') {
      let opps = this.players.filter(
        (p) => !p.finishedRank && p.id !== bot.id && (!this.isTeamMode() || p.team !== bot.team)
      );
      if (opps.length === 0) opps = this.players.filter((p) => !p.finishedRank && p.id !== bot.id);
      if (opps.length > 0) {
        opps.sort((a, b) => a.hand.length - b.hand.length);
        swapTargetId = opps[0].id;
      }
    }

    // If Multiple Card Play is ON, bundle all identical-number cards (0-9) together
    if (this.settings.ruleMultiPlay && this.pendingDraw === 0 && /^[0-9]$/.test(chosenFace.value)) {
      const sameNum = bot.hand.filter((h) => projectCard(h, this.side, this.settings.mode).value === chosenFace.value);
      if (sameNum.length >= 2) {
        const ordered = [chosen, ...sameNum.filter((h) => h.uid !== chosen.uid)];
        const leftAfter = bot.hand.length - ordered.length;
        const willCallUno = leftAfter === 1 && Math.random() < 0.84;
        if (willCallUno && Math.random() < 0.55) this.callUno(bot.id);
        this.playCards(bot.id, ordered.map((h) => h.uid), chosenColor, swapTargetId);
        if (willCallUno && bot.hand.length === 1 && !bot.calledUno && this.phase === 'playing') {
          const t = setTimeout(() => {
            this.runSafe('botUnoTimer', () => {
              this.botUnoTimers.delete(bot.id);
              if (this.phase === 'playing' && bot.hand.length === 1 && !bot.calledUno && !bot.caughtUno) {
                this.callUno(bot.id);
              }
            });
          }, 650 + Math.floor(Math.random() * 600));
          this.botUnoTimers.set(bot.id, t);
        }
        return;
      }
    }

    const willCallUno = bot.hand.length === 2 && Math.random() < 0.84;
    if (willCallUno && Math.random() < 0.55) {
      this.callUno(bot.id);
    }

    this.playCard(bot.id, chosen.uid, chosenColor, false, swapTargetId);

    if (willCallUno && bot.hand.length === 1 && !bot.calledUno && this.phase === 'playing') {
      const t = setTimeout(() => {
        this.runSafe('botUnoTimer', () => {
          this.botUnoTimers.delete(bot.id);
          if (this.phase === 'playing' && bot.hand.length === 1 && !bot.calledUno && !bot.caughtUno) {
            this.callUno(bot.id);
          }
        });
      }, 650 + Math.floor(Math.random() * 600));
      this.botUnoTimers.set(bot.id, t);
    }
  }

  executeSevenSwap(current, swapTargetId, fx) {
    const candidates = this.players.filter((p) => !p.finishedRank && p.id !== current.id);
    if (candidates.length === 0) return null;

    let target = swapTargetId ? candidates.find((p) => p.id === swapTargetId) : null;
    if (!target) {
      // Safe fallback: active opponent with fewest cards
      candidates.sort((a, b) => a.hand.length - b.hand.length);
      target = candidates[0];
    }

    const fromHand = current.hand;
    const toHand = target.hand;
    current.hand = toHand;
    target.hand = fromHand;

    current.calledUno = false;
    current.caughtUno = false;
    target.calledUno = false;
    target.caughtUno = false;

    fx.push({
      type: 'hand_swap',
      fromId: current.id,
      toId: target.id,
      fromCount: current.hand.length,
      toCount: target.hand.length
    });
    return target;
  }

  playCards(playerId, cardUids, chosenColor, swapTargetId = null) {
    if (!Array.isArray(cardUids) || cardUids.length === 0) {
      return { error: 'Select at least 1 card to play.' };
    }
    const uniqueUids = Array.from(new Set(cardUids));
    if (uniqueUids.length === 1) {
      return this.playCard(playerId, uniqueUids[0], chosenColor, false, swapTargetId);
    }

    if (this.phase !== 'playing' || this.settings.mode === 'liar') {
      return { error: 'Not available in this mode.' };
    }
    if (!this.settings.ruleMultiPlay) {
      return { error: 'Multiple Card Play is disabled in Custom Rules.' };
    }
    if (this.drawnCardUid) {
      return { error: 'Play the drawn card singly or pass.' };
    }
    if (this.pendingDraw > 0) {
      return { error: 'You can only stack a draw card or draw the penalty.' };
    }

    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) {
      return { error: 'Not your turn.' };
    }

    const cards = [];
    for (const uid of uniqueUids) {
      const c = current.hand.find((h) => h.uid === uid);
      if (!c) return { error: 'Invalid card selected.' };
      cards.push(c);
    }

    const faces = cards.map((c) => projectCard(c, this.side, this.settings.mode));
    const sharedValue = faces[0].value;
    if (!/^[0-9]$/.test(sharedValue)) {
      return { error: 'Only same-number cards (0–9) can be played together.' };
    }
    if (!faces.every((f) => f.value === sharedValue)) {
      return { error: 'All selected cards must have the same number.' };
    }

    const top = this.getTopCard();
    const matchIdx = cards.findIndex((c) =>
      isValidPlay(c, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings, this.settings.mode, this.side)
    );
    if (matchIdx === -1) {
      return { error: 'At least one selected card must match the table card.' };
    }

    // Order cards so a valid matching card goes onto discard first, and last selected card sets active color
    const orderedCards = cards.slice();
    const orderedFaces = faces.slice();
    if (matchIdx !== 0) {
      const [mc] = orderedCards.splice(matchIdx, 1);
      const [mf] = orderedFaces.splice(matchIdx, 1);
      orderedCards.unshift(mc);
      orderedFaces.unshift(mf);
    }

    if (this.autoPassTimer) {
      clearTimeout(this.autoPassTimer);
      this.autoPassTimer = null;
    }

    const uidSet = new Set(uniqueUids);
    current.hand = current.hand.filter((c) => !uidSet.has(c.uid));
    this.discardPile.push(...orderedCards);
    this.drawnCardUid = null;

    const topFace = orderedFaces[orderedFaces.length - 1];
    this.currentColor = topFace.color;

    if (current.hand.length > 1) {
      current.calledUno = false;
      current.caughtUno = false;
    } else if (current.hand.length === 1) {
      current.caughtUno = false;
    }

    const fx = [
      {
        type: 'multi_play',
        playerId: current.id,
        cards: orderedFaces.map((f) => ({ ...f })),
        count: orderedFaces.length,
        value: sharedValue
      }
    ];

    if (current.hand.length === 0) {
      const roundEnded = this.handlePlayerFinished(current, fx);
      if (roundEnded) return { ok: true };
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitFx(fx);
      return { ok: true };
    }

    let actionMsg = `${current.name} played ${orderedFaces.length}× [${sharedValue}] (${topFace.color.toUpperCase()})!`;

    // If 7 Card Rule is ON (Light Side only), playing 7s triggers one hand swap!
    if (this.settings.ruleSevenSwap && this.side === 'light' && sharedValue === '7') {
      const target = this.executeSevenSwap(current, swapTargetId, fx);
      if (target) {
        actionMsg = `${current.name} played ${orderedFaces.length}× [7] & swapped hands with ${target.name}!`;
      }
    }

    if (current.hand.length === 1 && current.calledUno) {
      fx.push({ type: 'uno_call', playerId: current.id, playerName: current.name });
      actionMsg += ' — UNO!';
    }

    this.advanceTurnIndex(1);
    this.lastActionText = actionMsg;
    this.touch();
    this.scheduleTurnSideEffects();
    this.emitFx(fx);
    return { ok: true };
  }

  playCard(playerId, cardUid, chosenColor, fromTimeout = false, swapTargetId = null) {
    if (this.phase !== 'playing' || this.settings.mode === 'liar') {
      return { error: 'Not available in this mode.' };
    }
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) {
      return { error: 'Not your turn.' };
    }

    if (this.drawnCardUid && cardUid !== this.drawnCardUid) {
      return { error: 'You can only play the card you just drew, or pass.' };
    }

    const cardIdx = current.hand.findIndex((c) => c.uid === cardUid);
    if (cardIdx === -1) {
      return { error: 'Card not found in hand.' };
    }

    const card = current.hand[cardIdx];
    const face = projectCard(card, this.side, this.settings.mode);
    const top = this.getTopCard();
    if (!isValidPlay(card, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings, this.settings.mode, this.side)) {
      return { error: 'That card cannot be played right now.' };
    }

    const activeColors = getActiveColors(this.settings.mode, this.side);
    if (isWild(face) && !activeColors.includes(chosenColor)) {
      return { error: 'Please select a color for your Wild card.' };
    }

    if (this.autoPassTimer) {
      clearTimeout(this.autoPassTimer);
      this.autoPassTimer = null;
    }

    current.hand.splice(cardIdx, 1);
    this.discardPile.push(card);
    this.drawnCardUid = null;

    if (current.hand.length > 1) {
      current.calledUno = false;
      current.caughtUno = false;
    } else if (current.hand.length === 1) {
      current.caughtUno = false;
    }

    const fx = [
      {
        type: 'play',
        playerId: current.id,
        card: { ...face, chosenColor: isWild(face) ? chosenColor : undefined },
        auto: fromTimeout
      }
    ];

    if (isWild(face)) {
      this.currentColor = chosenColor;
      fx.push({ type: 'wild_color', color: chosenColor, playerId: current.id });
    } else {
      this.currentColor = face.color;
    }

    if (current.hand.length === 0) {
      const roundEnded = this.handlePlayerFinished(current, fx);
      if (roundEnded) return { ok: true };
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitFx(fx);
      return { ok: true };
    }

    let stepAdvance = 1;
    let actionMsg = `${current.name} played ${this.describeCard(face, chosenColor)}`;
    const activeCount = this.getActivePlayers().length;

    if (this.settings.ruleSevenSwap && this.side === 'light' && face.value === '7') {
      const target = this.executeSevenSwap(current, swapTargetId, fx);
      if (target) {
        actionMsg = `${current.name} played 7 & swapped hands with ${target.name}!`;
      }
    } else if (face.value === 'flip' && this.settings.mode === 'flip') {
      this.flipAllCards();
      actionMsg = `${current.name} played FLIP! Everyone flips to the ${this.side.toUpperCase()} side!`;
      fx.push({ type: 'flip_side', side: this.side, byId: current.id });
    } else if (face.value === 'skip_all') {
      stepAdvance = 0; // Everyone else skipped — same player plays again!
      actionMsg = `${current.name} skipped EVERYONE and goes again!`;
      fx.push({ type: 'skip_all', byId: current.id });
    } else if (face.value === 'reverse') {
      if (activeCount === 2) {
        stepAdvance = 2;
        const skipped = this.players[this.getNextActiveIndex(this.turnIndex, 1)];
        actionMsg = `${current.name} played Reverse (skips ${skipped.name}!)`;
        fx.push({ type: 'skip', targetId: skipped.id });
      } else {
        this.direction *= -1;
        actionMsg = `${current.name} reversed the table direction!`;
        fx.push({ type: 'reverse', playerId: current.id, direction: this.direction });
      }
    } else if (face.value === 'skip') {
      const skipped = this.players[this.getNextActiveIndex(this.turnIndex, 1)];
      stepAdvance = 2;
      actionMsg = `${current.name} skipped ${skipped.name}!`;
      fx.push({ type: 'skip', targetId: skipped.id, byId: current.id });
    } else if (face.value === 'draw1' || face.value === 'draw2' || face.value === 'draw5') {
      const amt = face.value === 'draw1' ? 1 : (face.value === 'draw5' ? 5 : 2);
      if (this.settings.stacking) {
        this.pendingDraw += amt;
        this.pendingDrawType = face.value;
        actionMsg = `${current.name} stacked +${amt}! (${this.pendingDraw} pending)`;
        fx.push({ type: 'stack', amount: this.pendingDraw, playerId: current.id });
      } else {
        const target = this.players[this.getNextActiveIndex(this.turnIndex, 1)];
        const drawn = this.drawCardsFromPile(amt);
        target.hand.push(...drawn);
        target.calledUno = false;
        target.caughtUno = false;
        stepAdvance = 2;
        actionMsg = `${current.name} hit ${target.name} with +${amt}!`;
        fx.push({ type: 'draw_penalty', targetId: target.id, count: drawn.length, byId: current.id });
      }
    } else if (face.value === 'wild2' || face.value === 'wild4') {
      const amt = face.value === 'wild2' ? 2 : 4;
      if (this.settings.stacking) {
        this.pendingDraw += amt;
        this.pendingDrawType = face.value;
        actionMsg = `${current.name} dropped Wild +${amt} (${chosenColor.toUpperCase()})! ${this.pendingDraw} pending`;
        fx.push({ type: 'stack', amount: this.pendingDraw, playerId: current.id });
      } else {
        const target = this.players[this.getNextActiveIndex(this.turnIndex, 1)];
        const drawn = this.drawCardsFromPile(amt);
        target.hand.push(...drawn);
        target.calledUno = false;
        target.caughtUno = false;
        stepAdvance = 2;
        actionMsg = `${current.name} hit ${target.name} with Wild +${amt} (${chosenColor.toUpperCase()})!`;
        fx.push({ type: 'draw_penalty', targetId: target.id, count: drawn.length, byId: current.id });
      }
    } else if (face.value === 'wild_color') {
      const target = this.players[this.getNextActiveIndex(this.turnIndex, 1)];
      const drawn = this.drawUntilColor(target, chosenColor);
      target.calledUno = false;
      target.caughtUno = false;
      stepAdvance = 2;
      actionMsg = `${current.name} used Wild Draw Color (${chosenColor.toUpperCase()})! ${target.name} drew ${drawn.length}!`;
      fx.push({ type: 'draw_penalty', targetId: target.id, count: drawn.length, byId: current.id });
    }

    if (current.hand.length === 1 && current.calledUno) {
      fx.push({ type: 'uno_call', playerId: current.id, playerName: current.name });
      actionMsg += ' — UNO!';
    }

    this.advanceTurnIndex(stepAdvance);
    this.lastActionText = actionMsg;
    this.touch();
    this.scheduleTurnSideEffects();
    this.emitFx(fx);
    return { ok: true };
  }

  drawAction(playerId, fromTimeout = false) {
    if (this.phase !== 'playing' || this.settings.mode === 'liar') {
      return { error: 'Not available in this mode.' };
    }
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) {
      return { error: 'Not your turn.' };
    }
    if (this.drawnCardUid) {
      return { error: 'Already drew a card — play it or pass.' };
    }

    if (this.pendingDraw > 0) {
      const amount = this.pendingDraw;
      const drawn = this.drawCardsFromPile(amount);
      current.hand.push(...drawn);
      current.calledUno = false;
      current.caughtUno = false;
      this.pendingDraw = 0;
      this.pendingDrawType = null;
      this.drawnCardUid = null;

      this.lastActionText = `${current.name} drew ${drawn.length} penalty card${drawn.length === 1 ? '' : 's'}!`;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitFx([{ type: 'draw_penalty', targetId: current.id, count: drawn.length }]);
      return { ok: true };
    }

    const top = this.getTopCard();
    if (this.settings.drawUntilPlayable) {
      const drawnList = [];
      let playableCard = null;
      for (let i = 0; i < 12; i++) {
        const [card] = this.drawCardsFromPile(1);
        if (!card) break;
        current.hand.push(card);
        drawnList.push(card);
        if (isValidPlay(card, top, this.currentColor, 0, null, this.settings, this.settings.mode, this.side)) {
          playableCard = card;
          break;
        }
      }
      current.calledUno = false;
      current.caughtUno = false;

      if (playableCard && !fromTimeout) {
        this.drawnCardUid = playableCard.uid;
        this.lastActionText = `${current.name} drew ${drawnList.length} card${drawnList.length === 1 ? '' : 's'} — play or pass!`;
        this.touch();
        this.emitFx([{ type: 'draw', playerId: current.id, count: drawnList.length }]);
        if (current.isBot) this.scheduleBotPostDraw(current);
        return { ok: true };
      }

      this.lastActionText = `${current.name} drew ${drawnList.length} card${drawnList.length === 1 ? '' : 's'} and passed.`;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitFx([{ type: 'draw', playerId: current.id, count: drawnList.length }]);
      return { ok: true };
    }

    const [card] = this.drawCardsFromPile(1);
    if (!card) {
      this.lastActionText = `Deck empty! ${current.name} passes.`;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitState();
      return { ok: true };
    }

    current.hand.push(card);
    current.calledUno = false;
    current.caughtUno = false;

    const canPlayDrawn = !fromTimeout && isValidPlay(card, top, this.currentColor, 0, null, this.settings, this.settings.mode, this.side);
    if (canPlayDrawn) {
      this.drawnCardUid = card.uid;
      this.lastActionText = `${current.name} drew a playable card!`;
      this.touch();
      this.emitFx([{ type: 'draw', playerId: current.id, count: 1 }]);
      if (current.isBot) this.scheduleBotPostDraw(current);
      return { ok: true };
    }

    this.lastActionText = `${current.name} drew a card${fromTimeout ? ' (time up)' : ''}.`;
    this.touch();
    this.emitFx([{ type: 'draw', playerId: current.id, count: 1 }]);

    const seq = this.turnSeq;
    if (this.autoPassTimer) clearTimeout(this.autoPassTimer);
    this.autoPassTimer = setTimeout(() => {
      this.runSafe('autoPassTimer', () => {
        this.autoPassTimer = null;
        if (this.phase !== 'playing' || this.turnSeq !== seq) return;
        this.advanceTurnIndex(1);
        this.touch();
        this.scheduleTurnSideEffects();
        this.emitState();
      });
    }, fromTimeout ? 150 : 480);

    return { ok: true };
  }

  scheduleBotPostDraw(bot) {
    if (this.botTimer) clearTimeout(this.botTimer);
    const seq = this.turnSeq;
    this.botTimer = setTimeout(() => {
      this.runSafe('botPostDrawTimer', () => {
        if (this.phase !== 'playing' || this.turnSeq !== seq) return;
        this.runBotTurn(bot);
      });
    }, 650);
  }

  passTurn(playerId, fromTimeout = false) {
    if (this.phase !== 'playing' || this.settings.mode === 'liar') {
      return { error: 'Not available right now.' };
    }
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { error: 'Not your turn.' };
    if (!this.drawnCardUid) return { error: 'Draw a card first before passing.' };

    this.drawnCardUid = null;
    this.lastActionText = `${current.name} kept the drawn card and passed${fromTimeout ? ' (time up)' : ''}.`;
    this.advanceTurnIndex(1);
    this.touch();
    this.scheduleTurnSideEffects();
    this.emitState();
    return { ok: true };
  }

  callUno(playerId) {
    if (this.phase !== 'playing' || this.settings.mode === 'liar') {
      return { error: 'Not available in this mode.' };
    }
    const player = this.getPlayer(playerId);
    if (!player) return { error: 'Player not found.' };
    if (player.hand.length > 2) return { error: 'You can only call UNO with 1 or 2 cards left.' };
    if (player.calledUno) return { ok: true };

    player.calledUno = true;
    if (this.botCatchTimers.has(player.id)) {
      clearTimeout(this.botCatchTimers.get(player.id));
      this.botCatchTimers.delete(player.id);
    }

    this.lastActionText = `${player.name} shouted UNO!`;
    this.touch();
    this.emitFx([{ type: 'uno_call', playerId: player.id, playerName: player.name }]);
    return { ok: true };
  }

  catchUno(catcherId, targetId) {
    if (this.phase !== 'playing' || this.settings.mode === 'liar') {
      return { error: 'Not available in this mode.' };
    }
    const catcher = this.getPlayer(catcherId);
    const target = this.getPlayer(targetId);
    if (!catcher || !target || catcher.id === target.id) return { error: 'Invalid UNO catch.' };
    if (this.isTeamMode() && catcher.team && catcher.team === target.team) {
      return { error: "You can't catch your own teammate!" };
    }
    if (target.hand.length !== 1 || target.calledUno || target.caughtUno) {
      return { error: `${target.name} is already safe!` };
    }

    target.caughtUno = true;
    target.calledUno = false;
    const penalty = this.drawCardsFromPile(2);
    target.hand.push(...penalty);

    this.lastActionText = `${catcher.name} caught ${target.name} forgetting UNO! (+2 cards)`;
    this.touch();
    this.emitFx([{
      type: 'uno_catch',
      catcherId: catcher.id,
      catcherName: catcher.name,
      targetId: target.id,
      targetName: target.name,
      count: penalty.length
    }]);
    return { ok: true };
  }

  // ==================== LIAR (BLUFF) MODE LOGIC ====================

  startLiarRound() {
    this.drawPile = createLiarDeck();
    this.discardPile = [];
    this.liarTablePile = [];
    this.liarLastThrow = null;
    this.liarSkipAllVotes = {};
    this.liarFinalCheckDeadline = null;
    this.liarRevealData = null;
    this.liarSubPhase = 'play';
    this.direction = 1;

    for (let r = 0; r < LIAR_HAND_SIZE; r++) {
      for (const p of this.players) {
        if (this.drawPile.length > 0) {
          p.hand.push(this.drawPile.pop());
        }
      }
    }

    // Flip one random opening reference card on the table
    const opener = this.drawPile.pop();
    if (opener) {
      this.liarActiveClaim = opener.value;
      this.liarTablePile.push(opener);
      this.discardPile.push(opener);
    } else {
      this.liarActiveClaim = String(Math.floor(Math.random() * 10));
    }
    this.liarMustChooseClaim = false;
    this.turnIndex = Math.floor(Math.random() * this.players.length);
    const starter = this.getCurrentPlayer();
    this.lastActionText = `Table opened on [${this.liarActiveClaim}]! ${starter.name} starts — clockwise turns!`;
    this.touch();
    this.scheduleLiarTurn();
    this.emitFx([
      { type: 'deal', count: LIAR_HAND_SIZE, playerIds: this.players.map((p) => p.id) },
      { type: 'liar_open', claim: this.liarActiveClaim }
    ]);
  }

  clearLiarActionTimers() {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.liarFinalCheckTimer) {
      clearTimeout(this.liarFinalCheckTimer);
      this.liarFinalCheckTimer = null;
    }
    if (this.liarBotChallengeTimer) {
      clearTimeout(this.liarBotChallengeTimer);
      this.liarBotChallengeTimer = null;
    }
  }

  scheduleLiarTurn() {
    this.clearLiarActionTimers();
    if (this.phase !== 'playing' || this.settings.mode !== 'liar' || this.liarSubPhase !== 'play') return;

    this.turnSeq++;
    let current = this.getCurrentPlayer();
    if (!current) return;

    // Never leave the turn parked on a finished or empty-hand player
    if (current.finishedRank || current.hand.length === 0) {
      const fx = [];
      if (!current.finishedRank && current.hand.length === 0) {
        if (this.handlePlayerFinished(current, fx)) return;
      }
      this.advanceTurnIndex(1);
      current = this.getCurrentPlayer();
      if (!current || current.finishedRank || current.hand.length === 0) {
        const active = this.getActivePlayers();
        if (active.length <= 1) {
          this.finishRound(this.getPlayer(this.finishOrder[0]) || active[0], fx);
        }
        return;
      }
      if (fx.length > 0) this.emitFx(fx);
    }

    const isFinalCheck = Boolean(this.liarFinalCheckDeadline);
    if (isFinalCheck) return; // Handled by liarFinalCheckTimer

    const durationMs = (this.settings.turnTimerSec || 25) * 1000;
    this.turnDeadline = Date.now() + durationMs;
    const capturedSeq = this.turnSeq;

    this.turnTimer = setTimeout(() => {
      this.runSafe('liarTurnTimer', () => {
        if (this.phase !== 'playing' || this.turnSeq !== capturedSeq || this.liarSubPhase !== 'play') return;
        if (this.liarLastThrow && !this.liarMustChooseClaim) {
          this.liarSkipTurn(current.id, true);
        } else if (current.hand.length > 0) {
          const pick = current.hand[0];
          this.liarThrow(current.id, [pick.uid], pick.value);
        } else {
          this.advanceTurnIndex(1);
          this.touch();
          this.scheduleLiarTurn();
          this.emitState();
        }
      });
    }, durationMs);

    if (current.isBot) {
      const delay = 1850 + Math.floor(Math.random() * 800);
      this.botTimer = setTimeout(() => {
        this.runSafe('liarBotTimer', () => {
          if (this.phase !== 'playing' || this.turnSeq !== capturedSeq || this.liarSubPhase !== 'play') return;
          this.runLiarBotTurn(current);
        });
      }, delay);
    }
  }

  scheduleSingleBotChallenge(lastThrow, capturedSeq, isFinalCheck = false) {
    if (this.liarBotChallengeTimer) {
      clearTimeout(this.liarBotChallengeTimer);
      this.liarBotChallengeTimer = null;
    }
    const thrower = this.getPlayer(lastThrow.playerId);
    const eligibleBots = this.players.filter(
      (p) =>
        p.isBot &&
        !p.finishedRank &&
        p.id !== lastThrow.playerId &&
        (!this.isTeamMode() || !thrower || p.team !== thrower.team)
    );
    if (eligibleBots.length === 0) return;

    // Pick AT MOST ONE bot to evaluate calling LIAR (huge CPU savings on Render free tier!)
    const challenger = eligibleBots[Math.floor(Math.random() * eligibleBots.length)];
    const botSameCount = challenger.hand.filter((c) => c.value === lastThrow.claim).length;

    let lieChance = 0.14;
    if (lastThrow.count >= 3) lieChance += 0.34;
    if (lastThrow.count >= 4) lieChance += 0.28;
    if (botSameCount >= 3) lieChance += 0.3;
    if (botSameCount + lastThrow.count > 8) lieChance = 0.94;
    if (isFinalCheck) lieChance = Math.max(lieChance, 0.55);

    if (Math.random() > lieChance) return;

    const delay = isFinalCheck ? (1500 + Math.floor(Math.random() * 1400)) : (1100 + Math.floor(Math.random() * 750));
    this.liarBotChallengeTimer = setTimeout(() => {
      this.runSafe('liarBotChallengeTimer', () => {
        this.liarBotChallengeTimer = null;
        if (this.phase !== 'playing' || this.turnSeq !== capturedSeq || this.liarSubPhase !== 'play') return;
        if (!this.liarLastThrow || this.liarLastThrow.playerId !== lastThrow.playerId) return;
        if (challenger.finishedRank) return;
        this.triggerLiarReveal(challenger);
      });
    }, delay);
  }

  runLiarBotTurn(bot) {
    if (!bot || bot.finishedRank || bot.hand.length === 0) {
      // Never silently stall the turn!
      this.liarMustChooseClaim = !this.liarLastThrow;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleLiarTurn();
      this.emitState();
      return;
    }

    // Bot can also decide to SKIP its turn occasionally if it has zero matching cards
    if (this.liarLastThrow && !this.liarMustChooseClaim) {
      const matching = bot.hand.filter((c) => c.value === this.liarActiveClaim);
      if (matching.length === 0 && Math.random() < 0.42) {
        this.liarSkipTurn(bot.id);
        return;
      }
      if (matching.length > 0 && Math.random() < 0.12) {
        this.liarSkipTurn(bot.id);
        return;
      }
    }

    let chosenClaim = this.liarActiveClaim;
    if (this.liarMustChooseClaim || !chosenClaim) {
      const counts = {};
      for (const c of bot.hand) counts[c.value] = (counts[c.value] || 0) + 1;
      const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      chosenClaim = Math.random() < 0.8
        ? entries[0][0]
        : LIAR_NUMBERS[Math.floor(Math.random() * LIAR_NUMBERS.length)];
    }

    const matching = bot.hand.filter((c) => c.value === chosenClaim);
    let selected = [];

    if (matching.length > 0 && Math.random() < 0.8) {
      const maxTake = Math.min(matching.length, Math.random() < 0.38 ? 2 : 1);
      selected = matching.slice(0, maxTake).map((c) => c.uid);
    } else {
      const pool = shuffle(bot.hand);
      const count = bot.hand.length > 2 && Math.random() < 0.25 ? 2 : 1;
      selected = pool.slice(0, count).map((c) => c.uid);
    }

    const res = this.liarThrow(bot.id, selected, chosenClaim);
    if (res && res.error) {
      // Failsafe: if bot throw was rejected for any reason, skip or advance cleanly
      if (this.liarLastThrow && !this.liarMustChooseClaim) {
        this.liarSkipTurn(bot.id, true);
      } else {
        this.advanceTurnIndex(1);
        this.touch();
        this.scheduleLiarTurn();
        this.emitState();
      }
    }
  }

  completeLiarFinalCheck() {
    if (this.liarFinalCheckTimer) {
      clearTimeout(this.liarFinalCheckTimer);
      this.liarFinalCheckTimer = null;
    }
    this.liarFinalCheckDeadline = null;
    if (this.phase !== 'playing' || this.settings.mode !== 'liar' || this.liarSubPhase !== 'play') return;

    const current = this.liarLastThrow ? this.getPlayer(this.liarLastThrow.playerId) : this.getCurrentPlayer();
    const fx = [];
    if (current && current.hand.length === 0 && !current.finishedRank) {
      const ended = this.handlePlayerFinished(current, fx);
      if (ended) return;
    }
    this.liarLastThrow = null;
    this.liarSkipAllVotes = {};
    this.liarMustChooseClaim = true;
    this.advanceTurnIndex(1);
    this.touch();
    this.scheduleLiarTurn();
    this.emitFx(fx);
  }

  liarThrow(playerId, cardUids, declaredClaim) {
    if (this.phase !== 'playing' || this.settings.mode !== 'liar' || this.liarSubPhase !== 'play') {
      return { error: 'Cannot throw cards right now.' };
    }
    if (this.liarFinalCheckDeadline) {
      return { error: 'Final throw check in progress — call LIAR or Skip All!' };
    }
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { error: 'Not your turn.' };

    const uniqueUids = Array.from(new Set(Array.isArray(cardUids) ? cardUids : []));
    if (uniqueUids.length < 1) return { error: 'Select at least 1 card to throw.' };
    if (uniqueUids.length > 4) return { error: 'You can throw up to 4 cards at a time.' };

    const selectedCards = [];
    for (const uid of uniqueUids) {
      const card = current.hand.find((c) => c.uid === uid);
      if (!card) return { error: 'Invalid card selected.' };
      selectedCards.push(card);
    }

    let claim = this.liarActiveClaim;
    if (this.liarMustChooseClaim || !claim) {
      const cStr = String(declaredClaim ?? '');
      if (!LIAR_NUMBERS.includes(cStr)) return { error: 'Pick a claim number (0–9) first.' };
      claim = cStr;
    }

    this.clearLiarActionTimers();

    const uidSet = new Set(uniqueUids);
    current.hand = current.hand.filter((c) => !uidSet.has(c.uid));
    this.liarTablePile.push(...selectedCards);
    this.liarActiveClaim = claim;
    this.liarMustChooseClaim = false;
    this.liarLastThrow = {
      playerId: current.id,
      playerName: current.name,
      cards: selectedCards,
      claim,
      count: selectedCards.length
    };
    this.liarSkipAllVotes = {};
    this.liarFinalCheckDeadline = null;
    this.liarRevealData = null;

    // If player threw their VERY last card(s), give a brief 5s LIAR! window before crowning them!
    if (current.hand.length === 0) {
      const checkMs = 5000;
      this.liarFinalCheckDeadline = Date.now() + checkMs;
      this.turnDeadline = this.liarFinalCheckDeadline;
      this.lastActionText = `${current.name} played their LAST card(s) as [${claim}]! Call LIAR or Skip All!`;
      this.turnSeq++;
      const capturedSeq = this.turnSeq;

      this.liarFinalCheckTimer = setTimeout(() => {
        this.runSafe('liarFinalCheckTimer', () => {
          this.liarFinalCheckTimer = null;
          if (this.phase !== 'playing' || this.turnSeq !== capturedSeq || this.liarSubPhase !== 'play') return;
          this.completeLiarFinalCheck();
        });
      }, checkMs);

      this.scheduleSingleBotChallenge(this.liarLastThrow, capturedSeq, true);
      this.touch();
      this.emitFx([{ type: 'liar_throw', playerId: current.id, count: selectedCards.length, claim }]);
      return { ok: true };
    }

    // Advance turn CLOCKWISE to the next active player immediately!
    this.advanceTurnIndex(1);
    const nextPlayer = this.getCurrentPlayer();
    this.lastActionText = `${current.name} threw ${selectedCards.length}× [${claim}] — ${nextPlayer.name}'s turn!`;

    this.touch();
    this.scheduleLiarTurn();
    this.scheduleSingleBotChallenge(this.liarLastThrow, this.turnSeq, false);
    this.emitFx([{ type: 'liar_throw', playerId: current.id, count: selectedCards.length, claim }]);
    return { ok: true };
  }

  liarSkipTurn(playerId, fromTimeout = false) {
    if (this.phase !== 'playing' || this.settings.mode !== 'liar' || this.liarSubPhase !== 'play') {
      return { error: 'Cannot skip right now.' };
    }
    if (this.liarFinalCheckDeadline) {
      return { error: 'Final throw check in progress — call LIAR or Skip All!' };
    }
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) return { error: 'Not your turn.' };
    if (!this.liarLastThrow || this.liarMustChooseClaim) {
      return { error: 'Throw at least 1 card to start this round.' };
    }

    this.advanceTurnIndex(1);
    const nextPlayer = this.getCurrentPlayer();

    if (nextPlayer && this.liarLastThrow && nextPlayer.id === this.liarLastThrow.playerId) {
      this.resolveLiarRoundReset(`${nextPlayer.name} leads again — pick any new claim number!`);
      return { ok: true };
    }

    this.lastActionText = `${current.name} skipped${fromTimeout ? ' (time up)' : ''} — ${nextPlayer.name}'s turn on [${this.liarActiveClaim}].`;
    this.touch();
    this.scheduleLiarTurn();
    this.emitState();
    return { ok: true };
  }

  liarVote(voterId, action) {
    if (this.phase !== 'playing' || this.settings.mode !== 'liar' || this.liarSubPhase !== 'play') {
      return { error: 'Not available right now.' };
    }
    const voter = this.getPlayer(voterId);
    if (!voter || voter.finishedRank) return { error: 'Spectators cannot vote.' };

    if (action === 'skip' || action === 'skip_turn') {
      return this.liarSkipTurn(voterId);
    }

    if (!this.liarLastThrow) return { error: 'No throw to challenge yet.' };
    if (voterId === this.liarLastThrow.playerId) return { error: 'You cannot challenge your own throw.' };

    if (action === 'liar') {
      const thrower = this.getPlayer(this.liarLastThrow.playerId);
      if (this.isTeamMode() && thrower && voter.team && voter.team === thrower.team) {
        return { error: "You can't call LIAR on your own teammate!" };
      }
      this.triggerLiarReveal(voter);
      return { ok: true };
    }

    if (action === 'skip_all') {
      this.liarSkipAllVotes[voterId] = true;
      const eligible = this.players.filter((p) => !p.finishedRank && p.id !== this.liarLastThrow.playerId);
      const count = eligible.filter((p) => this.liarSkipAllVotes[p.id]).length;
      this.lastActionText = `${voter.name} voted Skip All (${count}/${eligible.length}).`;
      this.touch();
      const finished = this.checkLiarAllSkipAll();
      if (!finished) {
        this.emitState();
      }
      return { ok: true };
    }

    return { error: 'Invalid action.' };
  }

  checkLiarAllSkipAll() {
    if (!this.liarLastThrow || this.liarSubPhase !== 'play') return false;
    const eligible = this.players.filter((p) => !p.finishedRank && p.id !== this.liarLastThrow.playerId);
    const allSkipped = eligible.length > 0 && eligible.every((p) => this.liarSkipAllVotes[p.id]);
    if (allSkipped) {
      const lastPlayer = this.getPlayer(this.liarLastThrow.playerId);
      if (lastPlayer && lastPlayer.hand.length === 0) {
        const fx = [];
        const ended = this.handlePlayerFinished(lastPlayer, fx);
        if (ended) return true;
        this.clearLiarActionTimers();
        this.liarLastThrow = null;
        this.liarSkipAllVotes = {};
        this.liarMustChooseClaim = true;
        this.liarFinalCheckDeadline = null;
        this.advanceTurnIndex(1);
        this.touch();
        this.scheduleLiarTurn();
        this.emitFx(fx);
        return true;
      }
      this.resolveLiarRoundReset(`All skipped! ${lastPlayer ? lastPlayer.name : 'Player'} starts a fresh round & picks any claim!`);
      return true;
    }
    return false;
  }

  resolveLiarRoundReset(message) {
    this.clearLiarActionTimers();
    const lastPlayer = this.liarLastThrow ? this.getPlayer(this.liarLastThrow.playerId) : this.getCurrentPlayer();
    const lpIdx = lastPlayer && !lastPlayer.finishedRank ? this.players.findIndex((p) => p.id === lastPlayer.id) : this.getNextActiveIndex(this.turnIndex, 1);
    this.turnIndex = lpIdx >= 0 ? lpIdx : 0;
    this.liarSubPhase = 'play';
    this.liarMustChooseClaim = true;
    this.liarSkipAllVotes = {};
    this.liarLastThrow = null;
    this.liarFinalCheckDeadline = null;
    this.lastActionText = message;
    this.touch();
    this.scheduleLiarTurn();
    this.emitFx([{ type: 'liar_all_skip', playerId: lastPlayer ? lastPlayer.id : null }]);
  }

  triggerLiarReveal(challenger) {
    if (this.phase !== 'playing' || this.settings.mode !== 'liar' || this.liarSubPhase !== 'play') return;
    if (!this.liarLastThrow || !challenger || challenger.finishedRank) return;

    this.clearLiarActionTimers();

    const throwData = this.liarLastThrow;
    const thrower = this.getPlayer(throwData.playerId);
    const isTruth = throwData.cards.every((c) => c.value === throwData.claim);

    const lastCardUids = new Set(throwData.cards.map((c) => c.uid));
    const previousCards = this.liarTablePile.filter((c) => !lastCardUids.has(c.uid));

    const loser = isTruth ? challenger : thrower;
    const nextLeader = isTruth ? thrower : challenger;

    this.liarSubPhase = 'reveal';
    this.liarFinalCheckDeadline = null;
    this.turnDeadline = null;
    this.liarRevealDeadline = Date.now() + 3200;
    this.liarRevealMeta = { isTruth, throwerId: thrower ? thrower.id : null, loserId: loser ? loser.id : null, nextLeaderId: nextLeader ? nextLeader.id : null };
    this.liarRevealData = {
      isTruth,
      claim: throwData.claim,
      throwerId: thrower ? thrower.id : null,
      throwerName: throwData.playerName,
      challengerId: challenger.id,
      challengerName: challenger.name,
      loserId: loser ? loser.id : null,
      loserName: loser ? loser.name : 'Player',
      lastCards: throwData.cards.map((c) => ({ uid: c.uid, color: c.color, value: c.value, matches: c.value === throwData.claim })),
      previousCards: previousCards.slice(-14).map((c) => ({ uid: c.uid, color: c.color, value: c.value })),
      totalPickedUp: this.liarTablePile.length
    };

    this.lastActionText = isTruth
      ? `TRUTH! ${challenger.name} picks up all ${this.liarTablePile.length} cards!`
      : `LIAR! ${throwData.playerName} got caught — picks up all ${this.liarTablePile.length} cards!`;

    this.touch();
    this.emitFx([
      {
        type: 'liar_reveal',
        isTruth,
        loserId: loser ? loser.id : null,
        challengerId: challenger.id,
        throwerId: thrower ? thrower.id : null,
        count: this.liarTablePile.length
      }
    ]);

    this.turnSeq++;
    const capturedSeq = this.turnSeq;
    this.liarRevealTimer = setTimeout(() => {
      this.runSafe('liarRevealTimer', () => {
        this.liarRevealTimer = null;
        if (this.phase !== 'playing' || this.turnSeq !== capturedSeq) return;
        this.completeLiarReveal();
      });
    }, 3200);
  }

  completeLiarReveal() {
    if (this.liarRevealTimer) {
      clearTimeout(this.liarRevealTimer);
      this.liarRevealTimer = null;
    }
    this.liarRevealDeadline = null;
    if (this.phase !== 'playing' || this.settings.mode !== 'liar') return;

    const meta = this.liarRevealMeta || {};
    this.liarRevealMeta = null;
    const loser = meta.loserId ? this.getPlayer(meta.loserId) : null;
    const thrower = meta.throwerId ? this.getPlayer(meta.throwerId) : null;
    const nextLeader = meta.nextLeaderId ? this.getPlayer(meta.nextLeaderId) : null;

    const sweepCount = this.liarTablePile.length;
    if (loser && !loser.finishedRank && sweepCount > 0) {
      loser.hand.push(...this.liarTablePile);
    }
    this.liarTablePile = [];
    this.discardPile = [];
    this.liarLastThrow = null;
    this.liarSkipAllVotes = {};
    this.liarRevealData = null;

    const fx = [{ type: 'liar_sweep', targetId: loser ? loser.id : null, count: sweepCount }];
    if (meta.isTruth && thrower && !thrower.finishedRank && thrower.hand.length === 0) {
      const ended = this.handlePlayerFinished(thrower, fx);
      if (ended) return;
    }

    const leaderIdx = nextLeader && !nextLeader.finishedRank && nextLeader.hand.length > 0
      ? this.players.findIndex((p) => p.id === nextLeader.id)
      : this.getNextActiveIndex(this.turnIndex, 1);
    this.turnIndex = leaderIdx >= 0 ? leaderIdx : 0;
    this.liarSubPhase = 'play';
    this.liarActiveClaim = null;
    this.liarMustChooseClaim = true;
    const leaderPlayer = this.getCurrentPlayer();
    this.lastActionText = `${leaderPlayer ? leaderPlayer.name : 'Player'} starts a fresh round — pick any claim number!`;
    this.touch();
    this.scheduleLiarTurn();
    this.emitFx(fx);
  }

  // ==================== SHARED UTILITIES ====================

  sendEmote(playerId, emote) {
    const player = this.getPlayer(playerId);
    if (!player) return { error: 'Player not found.' };
    const allowed = ['🔥', '😱', '😂', '👏', '💀', 'GG!', 'HURRY!', 'NICE!'];
    if (!allowed.includes(emote)) return { error: 'Unsupported reaction.' };
    this.emitFx([{ type: 'emote', playerId: player.id, playerName: player.name, emote }], false);
    return { ok: true };
  }

  finishRound(winner, fx, explicitWinningTeam = null) {
    this.clearAllTimers();
    this.phase = 'finished';
    if (!winner && this.finishOrder.length > 0) {
      winner = this.getPlayer(this.finishOrder[0]);
    }
    if (!winner) winner = this.players[0];
    this.winnerId = winner.id;

    const isTeam = this.isTeamMode();
    const winningTeam = isTeam ? (explicitWinningTeam || winner.team || 'A') : null;

    let pointsEarned = 0;
    const breakdowns = this.players.map((p) => {
      const countsForPoints = isTeam ? p.team !== winningTeam : p.id !== winner.id;
      const handPoints = countsForPoints
        ? p.hand.reduce((sum, c) => sum + cardPoints(c, this.settings.mode, this.side), 0)
        : 0;
      if (countsForPoints) pointsEarned += handPoints;
      return {
        playerId: p.id,
        name: p.name,
        accent: p.accent,
        avatar: p.avatar,
        team: p.team || null,
        isBot: p.isBot,
        cardsLeft: p.hand.length,
        finishedRank: p.finishedRank || 0,
        handPoints
      };
    });

    if (isTeam) {
      this.teamScores[winningTeam] = (this.teamScores[winningTeam] || 0) + pointsEarned;
      this.teamWins[winningTeam] = (this.teamWins[winningTeam] || 0) + 1;
      for (const p of this.players) {
        if (p.team === winningTeam) {
          p.score += pointsEarned;
          p.wins += 1;
        }
      }
    } else {
      winner.score += pointsEarned;
      winner.wins += 1;
    }

    // Sort: in team mode winning team first, then by finishedRank / fewest cards left
    const rankings = this.players
      .map((p) => ({
        playerId: p.id,
        name: p.name,
        accent: p.accent,
        avatar: p.avatar,
        team: p.team || null,
        isBot: p.isBot,
        score: p.score,
        wins: p.wins,
        cardsLeft: p.hand.length,
        finishedRank: p.finishedRank || 0,
        roundPoints: isTeam ? (p.team === winningTeam ? pointsEarned : 0) : (p.id === winner.id ? pointsEarned : 0)
      }))
      .sort((a, b) => {
        if (isTeam) {
          const aw = a.team === winningTeam ? 0 : 1;
          const bw = b.team === winningTeam ? 0 : 1;
          if (aw !== bw) return aw - bw;
        }
        const ra = a.finishedRank || 999;
        const rb = b.finishedRank || 999;
        if (ra !== rb) return ra - rb;
        return a.cardsLeft - b.cardsLeft || b.score - a.score;
      });

    this.lastRoundSummary = {
      roundNumber: this.roundNumber,
      mode: this.settings.mode,
      teamFormat: this.settings.teamFormat,
      side: this.side,
      winnerId: winner.id,
      winnerName: winner.name,
      winningTeam,
      teamScores: { ...this.teamScores },
      teamWins: { ...this.teamWins },
      targetWinners: this.getTargetWinnersCount(),
      pointsEarned,
      breakdowns,
      rankings
    };

    if (isTeam) {
      const finishers = rankings
        .filter((r) => r.team === winningTeam && r.finishedRank > 0)
        .map((r) => r.name)
        .join(' & ');
      this.lastActionText = `TEAM ${winningTeam} wins Round ${this.roundNumber}! (${finishers || winner.name}, +${pointsEarned} pts)`;
    } else {
      const top3Names = rankings
        .filter((r) => r.finishedRank >= 1 && r.finishedRank <= 3)
        .map((r) => `#${r.finishedRank} ${r.name}`)
        .join(' · ');
      this.lastActionText = top3Names
        ? `Round ${this.roundNumber} complete! ${top3Names}`
        : `${winner.name} wins Round ${this.roundNumber}! (+${pointsEarned} pts)`;
    }
    this.turnDeadline = null;
    this.touch();
    fx.push({
      type: 'win',
      winnerId: winner.id,
      winnerName: winner.name,
      winningTeam,
      pointsEarned
    });
    this.emitFx(fx);
    this.onEvent({
      type: 'round_complete',
      summary: this.lastRoundSummary,
      players: this.players.map((p) => ({
        id: p.id,
        accountId: p.accountId || null,
        name: p.name,
        isBot: p.isBot,
        team: p.team || null,
        finishedRank: p.finishedRank || 0
      }))
    });
  }

  describeCard(face, chosenColor) {
    const labelMap = {
      skip: 'Skip',
      skip_all: 'Skip Everyone',
      reverse: 'Reverse',
      draw1: '+1',
      draw2: '+2',
      draw5: '+5',
      flip: 'FLIP',
      wild: 'Wild',
      wild2: 'Wild +2',
      wild4: 'Wild +4',
      wild_color: 'Wild Draw Color'
    };
    const val = labelMap[face.value] || face.value;
    if (isWild(face)) {
      return `${val} (${(chosenColor || this.currentColor).toUpperCase()})`;
    }
    return `${face.color.charAt(0).toUpperCase() + face.color.slice(1)} ${val}`;
  }

  emitState() {
    if (this.pendingReshuffleFx) {
      this.pendingReshuffleFx = false;
      this.onEvent({ type: 'fx', fx: [{ type: 'reshuffle' }], includeState: true });
      return;
    }
    this.onEvent({ type: 'state' });
  }

  emitFx(fx, includeState = true) {
    const list = Array.isArray(fx) ? fx.slice() : [];
    if (this.pendingReshuffleFx) {
      this.pendingReshuffleFx = false;
      list.push({ type: 'reshuffle' });
    }
    this.onEvent({ type: 'fx', fx: list, includeState });
  }

  getPublicSummary() {
    return {
      code: this.code,
      phase: this.phase,
      mode: this.settings.mode,
      teamFormat: this.settings.teamFormat,
      playerCount: this.players.length,
      maxPlayers: this.getRequiredPlayersForFormat() || MAX_PLAYERS,
      hostName: (this.getPlayer(this.hostId) || {}).name || 'Host',
      stacking: this.settings.stacking,
      drawUntilPlayable: this.settings.drawUntilPlayable
    };
  }

  getStateForPlayer(viewerId) {
    const isLiar = this.settings.mode === 'liar';
    const isTeam = this.isTeamMode();
    const topRaw = this.getTopCard();
    const topCard = isLiar ? null : projectCard(topRaw, this.side, this.settings.mode);
    const current = this.getCurrentPlayer();
    const viewer = this.getPlayer(viewerId);
    const isViewerSpectating = Boolean(viewer && viewer.finishedRank > 0);
    const isViewerTurn = this.phase === 'playing' && !isViewerSpectating && current && current.id === viewerId;
    const isFinalCheck = Boolean(isLiar && this.liarFinalCheckDeadline);
    const lastThrower = this.liarLastThrow ? this.getPlayer(this.liarLastThrow.playerId) : null;
    const isLastThrowTeammate = Boolean(
      isTeam && viewer && lastThrower && viewer.team && viewer.team === lastThrower.team
    );
    const canChallengeLast =
      isLiar &&
      this.phase === 'playing' &&
      !isViewerSpectating &&
      this.liarSubPhase === 'play' &&
      Boolean(this.liarLastThrow) &&
      this.liarLastThrow.playerId !== viewerId;
    const eligibleSkipAll = this.liarLastThrow
      ? this.players.filter((p) => !p.finishedRank && p.id !== this.liarLastThrow.playerId)
      : [];
    const skipAllRequired = eligibleSkipAll.length;
    const skipAllCount = eligibleSkipAll.filter((p) => this.liarSkipAllVotes[p.id]).length;
    const teamCounts = this.getTeamCounts();
    const teamFinished = {
      A: this.players.filter((p) => p.team === 'A' && p.finishedRank > 0).length,
      B: this.players.filter((p) => p.team === 'B' && p.finishedRank > 0).length
    };

    return {
      code: this.code,
      isPublic: this.isPublic,
      phase: this.phase,
      mode: this.settings.mode,
      teamFormat: this.settings.teamFormat,
      isTeamMode: isTeam,
      requiredPlayers: this.getRequiredPlayersForFormat(),
      teamWinGoal: this.settings.teamFormat === '3v3' ? 2 : (this.settings.teamFormat === '2v2' ? 1 : null),
      teamCounts,
      teamFinished,
      teamScores: { ...this.teamScores },
      teamWins: { ...this.teamWins },
      side: this.side,
      hostId: this.hostId,
      roundNumber: this.roundNumber,
      settings: { ...this.settings },
      maxPlayers: MAX_PLAYERS,
      minPlayers: MIN_PLAYERS,
      targetWinners: this.getTargetWinnersCount(),
      finishOrder: this.finishOrder.slice(),
      isSpectating: isViewerSpectating,
      direction: this.direction,
      currentColor: this.currentColor,
      activeColors: getActiveColors(this.settings.mode, this.side),
      topCard,
      deckCount: this.drawPile.length,
      pendingDraw: this.pendingDraw,
      pendingDrawType: this.pendingDrawType,
      currentPlayerId: current ? current.id : null,
      drawnCardUid: isViewerTurn ? this.drawnCardUid : null,
      turnDeadline: this.turnDeadline,
      serverNow: Date.now(),
      lastActionText: this.lastActionText,
      winnerId: this.winnerId,
      lastRoundSummary: this.lastRoundSummary,
      youId: viewerId,
      liar: isLiar
        ? {
            subPhase: this.liarSubPhase,
            tableCount: this.liarTablePile.length,
            activeClaim: this.liarActiveClaim,
            mustChooseClaim: this.liarMustChooseClaim,
            isFinalCheck,
            isLastThrowTeammate,
            lastThrow: this.liarLastThrow
              ? {
                  playerId: this.liarLastThrow.playerId,
                  playerName: this.liarLastThrow.playerName,
                  claim: this.liarLastThrow.claim,
                  count: this.liarLastThrow.count
                }
              : null,
            canCallLiar: Boolean(canChallengeLast && !isLastThrowTeammate),
            canSkipTurn: Boolean(isViewerTurn && !isFinalCheck && this.liarSubPhase === 'play' && this.liarLastThrow && !this.liarMustChooseClaim),
            canSkipAll: Boolean(canChallengeLast && !this.liarSkipAllVotes[viewerId]),
            hasVotedSkipAll: Boolean(this.liarSkipAllVotes[viewerId]),
            skipAllCount,
            skipAllRequired,
            reveal: this.liarRevealData
          }
        : null,
      players: this.players.map((p) => {
        const isTeammate = Boolean(
          isTeam && viewer && p.id !== viewerId && p.team && viewer.team && p.team === viewer.team
        );
        const projectedHand =
          p.id === viewerId
            ? p.hand.map((c) => projectCard(c, this.side, this.settings.mode))
            : undefined;
        // STRICT authority: ONLY same-team players receive teammateHand!
        const teammateHand =
          isTeammate && this.phase === 'playing' && !p.finishedRank
            ? p.hand.map((c) => projectCard(c, this.side, this.settings.mode))
            : undefined;
        const playableUids =
          !isLiar && p.id === viewerId && isViewerTurn
            ? p.hand
                .filter((c) => {
                  if (this.drawnCardUid && c.uid !== this.drawnCardUid) return false;
                  return isValidPlay(c, topRaw, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings, this.settings.mode, this.side);
                })
                .map((c) => c.uid)
            : [];
        return {
          id: p.id,
          accountId: p.accountId || null,
          cosmetics: p.cosmetics || null,
          name: p.name,
          avatar: p.avatar,
          accent: p.accent,
          team: p.team || null,
          isTeammate,
          isBot: p.isBot,
          connected: p.connected,
          seatIndex: p.seatIndex,
          cardCount: p.hand.length,
          finishedRank: p.finishedRank || 0,
          calledUno: p.calledUno,
          caughtUno: p.caughtUno,
          score: p.score,
          wins: p.wins,
          votedSkipAll: isLiar && Boolean(this.liarSkipAllVotes[p.id]),
          canCatch:
            !isLiar &&
            !isViewerSpectating &&
            !p.finishedRank &&
            !isTeammate &&
            this.phase === 'playing' &&
            p.id !== viewerId &&
            p.hand.length === 1 &&
            !p.calledUno &&
            !p.caughtUno,
          hand: projectedHand,
          teammateHand,
          playableUids
        };
      })
    };
  }
}

module.exports = {
  UnoRoom,
  GAME_MODES,
  TEAM_FORMATS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  randomRoomCode,
  cardPoints,
  isValidPlay
};
