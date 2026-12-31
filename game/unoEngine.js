'use strict';

const COLORS = ['red', 'yellow', 'green', 'blue'];
const VALUES_TWO = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
const MAX_PLAYERS = 5;
const MIN_PLAYERS = 2;
const INITIAL_HAND_SIZE = 7;
const TURN_DURATION_MS = 25000;

const BOT_NAMES = ['Nova', 'Atlas', 'Vesper', 'Kai', 'Soren', 'Lyra', 'Orion', 'Mila'];
const SEAT_ACCENTS = ['#e05a47', '#eab308', '#34d399', '#38bdf8', '#f472b6'];
const AVATAR_EMBLEMS = ['spade', 'crown', 'diamond', 'star', 'flame'];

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

function createDeck() {
  const deck = [];
  let seq = 1;
  for (const color of COLORS) {
    deck.push({ uid: `c${seq++}`, color, value: '0' });
    for (const value of VALUES_TWO) {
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

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function cardPoints(card) {
  if (!card) return 0;
  if (card.value === 'wild' || card.value === 'wild4') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return parseInt(card.value, 10) || 0;
}

function isWild(card) {
  return card.color === 'wild' || card.value === 'wild' || card.value === 'wild4';
}

function isValidPlay(card, topCard, currentColor, pendingDraw, pendingDrawType, settings) {
  if (!card || !topCard) return false;

  if (pendingDraw > 0 && settings.stacking) {
    if (pendingDrawType === 'draw2') {
      return card.value === 'draw2' || card.value === 'wild4';
    }
    if (pendingDrawType === 'wild4') {
      return card.value === 'wild4';
    }
    return false;
  }

  if (isWild(card)) return true;
  if (card.color === currentColor) return true;
  if (card.value === topCard.value) return true;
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
      stacking: true,
      drawUntilPlayable: false,
      turnTimerSec: 25
    };

    this.phase = 'lobby'; // 'lobby' | 'playing' | 'finished'
    this.players = [];
    this.hostId = null;

    this.drawPile = [];
    this.discardPile = [];
    this.currentColor = 'red';
    this.turnIndex = 0;
    this.direction = 1; // 1 = clockwise, -1 = counter-clockwise
    this.pendingDraw = 0;
    this.pendingDrawType = null; // 'draw2' | 'wild4' | null
    this.drawnCardUid = null;
    this.turnDeadline = null;
    this.roundNumber = 0;
    this.winnerId = null;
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

  addPlayer(rawName, preferredAvatar = null, isBot = false) {
    if (this.players.length >= MAX_PLAYERS) {
      return { error: 'Room is full (max 5 players).' };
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
    const validAvatars = ['spade', 'crown', 'diamond', 'star', 'flame', 'moon', 'bolt', 'heart'];
    const avatar = preferredAvatar && validAvatars.includes(preferredAvatar) ? preferredAvatar : appearance.avatar;

    const player = {
      id: randomId(isBot ? 'b' : 'p'),
      token: randomId('tok'),
      name,
      avatar,
      accent: appearance.accent,
      isBot,
      connected: true,
      hand: [],
      calledUno: false,
      caughtUno: false,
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

    if (this.players.length === 0) {
      this.clearAllTimers();
      return { removed, empty: true };
    }

    if (this.hostId === playerId) {
      const nextHuman = this.players.find((p) => !p.isBot) || this.players[0];
      this.hostId = nextHuman.id;
    }

    if (this.phase === 'playing') {
      // Return removed player's cards back into draw pile
      if (removed.hand.length > 0) {
        this.drawPile.push(...removed.hand);
        this.drawPile = shuffle(this.drawPile);
      }

      if (this.players.length < MIN_PLAYERS) {
        this.clearAllTimers();
        this.phase = 'lobby';
        this.discardPile = [];
        this.drawPile = [];
        this.pendingDraw = 0;
        this.pendingDrawType = null;
        this.drawnCardUid = null;
        this.lastActionText = `${removed.name} left — returning to lobby.`;
      } else {
        if (idx < this.turnIndex) {
          this.turnIndex--;
        }
        this.turnIndex = ((this.turnIndex % this.players.length) + this.players.length) % this.players.length;
        this.lastActionText = `${removed.name} left the table.`;
        this.scheduleTurnSideEffects();
      }
    }

    this.touch();
    return { removed, empty: false };
  }

  updateSettings(requesterId, nextSettings = {}) {
    if (requesterId !== this.hostId) {
      return { error: 'Only the host can change room settings.' };
    }
    if (this.phase !== 'lobby') {
      return { error: 'Cannot change settings mid-game.' };
    }

    if (typeof nextSettings.stacking === 'boolean') {
      this.settings.stacking = nextSettings.stacking;
    }
    if (typeof nextSettings.drawUntilPlayable === 'boolean') {
      this.settings.drawUntilPlayable = nextSettings.drawUntilPlayable;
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
    const recycled = this.discardPile.map((c) => {
      if (c.value === 'wild' || c.value === 'wild4') {
        return { uid: c.uid, color: 'wild', value: c.value };
      }
      return c;
    });
    this.discardPile = [top];
    this.drawPile.push(...shuffle(recycled));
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
    if (this.players.length < MIN_PLAYERS) {
      return { error: 'Need at least 2 players (or add AI bots) to start.' };
    }
    if (this.phase === 'playing') {
      return { error: 'Game is already running.' };
    }

    this.clearAllTimers();
    this.roundNumber++;
    this.phase = 'playing';
    this.winnerId = null;
    this.lastRoundSummary = null;
    this.pendingDraw = 0;
    this.pendingDrawType = null;
    this.drawnCardUid = null;
    this.direction = 1;
    this.turnSeq = 0;

    this.drawPile = createDeck();
    this.discardPile = [];

    for (const p of this.players) {
      p.hand = [];
      p.calledUno = false;
      p.caughtUno = false;
    }

    // Round-robin deal
    for (let r = 0; r < INITIAL_HAND_SIZE; r++) {
      for (const p of this.players) {
        p.hand.push(this.drawPile.pop());
      }
    }

    // Opening card (never wild4)
    let opener = this.drawPile.pop();
    while (opener.value === 'wild4') {
      this.drawPile.unshift(opener);
      this.drawPile = shuffle(this.drawPile);
      opener = this.drawPile.pop();
    }
    this.discardPile.push(opener);

    this.turnIndex = Math.floor(Math.random() * this.players.length);
    let openingFx = [];

    if (opener.value === 'wild') {
      this.currentColor = COLORS[Math.floor(Math.random() * COLORS.length)];
      this.lastActionText = `Opening Wild! Color starts on ${this.currentColor.toUpperCase()}.`;
      openingFx.push({ type: 'wild_color', color: this.currentColor });
    } else {
      this.currentColor = opener.color;
      const firstPlayer = this.getCurrentPlayer();
      if (opener.value === 'reverse') {
        this.direction = -1;
        this.lastActionText = `Opening Reverse! Counter-clockwise from ${firstPlayer.name}.`;
        openingFx.push({ type: 'reverse' });
      } else if (opener.value === 'skip') {
        this.lastActionText = `Opening Skip! ${firstPlayer.name} is skipped.`;
        openingFx.push({ type: 'skip', targetId: firstPlayer.id });
        this.advanceTurnIndex(1);
      } else if (opener.value === 'draw2') {
        if (this.settings.stacking) {
          this.pendingDraw = 2;
          this.pendingDrawType = 'draw2';
          this.lastActionText = `Opening +2! ${firstPlayer.name} can stack or draw 2.`;
        } else {
          const cards = this.drawCardsFromPile(2);
          firstPlayer.hand.push(...cards);
          this.lastActionText = `Opening +2! ${firstPlayer.name} draws 2 and is skipped.`;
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
    this.pendingDraw = 0;
    this.pendingDrawType = null;
    this.drawnCardUid = null;
    this.winnerId = null;
    this.lastActionText = 'Ready for the next round!';
    for (const p of this.players) {
      p.hand = [];
      p.calledUno = false;
      p.caughtUno = false;
    }
    this.touch();
    this.emitState();
    return { ok: true };
  }

  advanceTurnIndex(steps = 1) {
    const n = this.players.length;
    if (n === 0) return;
    this.turnIndex = ((this.turnIndex + this.direction * steps) % n + n) % n;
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

    if (this.phase !== 'playing') return;

    this.turnSeq++;
    const current = this.getCurrentPlayer();
    if (!current) return;

    const durationMs = (this.settings.turnTimerSec || 25) * 1000;
    this.turnDeadline = Date.now() + durationMs;

    const capturedSeq = this.turnSeq;
    this.turnTimer = setTimeout(() => {
      if (this.phase !== 'playing' || this.turnSeq !== capturedSeq) return;
      this.handleTurnTimeout(current.id);
    }, durationMs);

    if (current.isBot) {
      const thinkDelay = 850 + Math.floor(Math.random() * 850);
      this.botTimer = setTimeout(() => {
        if (this.phase !== 'playing' || this.turnSeq !== capturedSeq) return;
        this.runBotTurn(current);
      }, thinkDelay);
    }

    // Check if any player is vulnerable to UNO catch -> bots may catch them!
    this.scheduleBotCatches();
  }

  scheduleBotCatches() {
    for (const vulnerable of this.players) {
      if (vulnerable.hand.length === 1 && !vulnerable.calledUno && !vulnerable.caughtUno) {
        if (this.botCatchTimers.has(vulnerable.id)) continue;
        const bots = this.players.filter((p) => p.isBot && p.id !== vulnerable.id);
        if (bots.length === 0) continue;
        // 70% chance a bot notices a forgotten UNO after 2.6 - 4.4s
        if (Math.random() > 0.7) continue;
        const catcher = bots[Math.floor(Math.random() * bots.length)];
        const delay = 2600 + Math.floor(Math.random() * 1800);
        const timer = setTimeout(() => {
          this.botCatchTimers.delete(vulnerable.id);
          if (this.phase !== 'playing') return;
          if (vulnerable.hand.length === 1 && !vulnerable.calledUno && !vulnerable.caughtUno) {
            this.catchUno(catcher.id, vulnerable.id);
          }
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

    // Try to play first valid card if player is AFK, otherwise draw
    const top = this.getTopCard();
    const playable = current.hand.find((c) =>
      isValidPlay(c, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings)
    );
    if (playable && !current.connected) {
      const color = isWild(playable) ? this.chooseBestColorForHand(current.hand) : undefined;
      this.playCard(playerId, playable.uid, color, true);
    } else {
      this.drawAction(playerId, true);
    }
  }

  chooseBestColorForHand(hand) {
    const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const c of hand) {
      if (COLORS.includes(c.color)) counts[c.color]++;
    }
    let best = COLORS[Math.floor(Math.random() * COLORS.length)];
    let max = -1;
    for (const color of COLORS) {
      if (counts[color] > max) {
        max = counts[color];
        best = color;
      }
    }
    return best;
  }

  runBotTurn(bot) {
    if (this.phase !== 'playing') return;
    const top = this.getTopCard();

    if (this.drawnCardUid) {
      const drawn = bot.hand.find((c) => c.uid === this.drawnCardUid);
      if (drawn && isValidPlay(drawn, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings)) {
        const chosenColor = isWild(drawn) ? this.chooseBestColorForHand(bot.hand) : undefined;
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
      isValidPlay(c, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings)
    );

    if (validCards.length === 0) {
      this.drawAction(bot.id);
      return;
    }

    // Smart card scoring
    const nextIdx = ((this.turnIndex + this.direction) % this.players.length + this.players.length) % this.players.length;
    const nextPlayer = this.players[nextIdx];
    const nextLow = nextPlayer && nextPlayer.hand.length <= 2;

    const scored = validCards.map((c) => {
      let score = 0;
      if (this.pendingDraw > 0) {
        // Prefer stacking +2 over +4
        score += c.value === 'draw2' ? 100 : 80;
        return { c, score };
      }
      if (c.color === this.currentColor && !isWild(c)) score += 12;
      if (c.value === 'draw2') score += nextLow ? 45 : 22;
      if (c.value === 'skip') score += nextLow ? 40 : 18;
      if (c.value === 'reverse') score += nextLow ? 30 : 14;
      if (!isWild(c)) {
        const sameColorCount = bot.hand.filter((h) => h.color === c.color).length;
        score += sameColorCount * 4;
      }
      if (c.value === 'wild') score += bot.hand.length <= 2 ? 25 : -10;
      if (c.value === 'wild4') score += nextLow ? 35 : (bot.hand.length <= 2 ? 28 : -15);
      // Slight tie-breaker for higher numbers to shed points
      const num = parseInt(c.value, 10);
      if (!Number.isNaN(num)) score += num * 0.5;
      return { c, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0].c;
    const chosenColor = isWild(chosen) ? this.chooseBestColorForHand(bot.hand.filter((h) => h.uid !== chosen.uid)) : undefined;

    // 84% chance bot calls UNO smoothly when going down to 1 card
    const willCallUno = bot.hand.length === 2 && Math.random() < 0.84;
    if (willCallUno && Math.random() < 0.55) {
      this.callUno(bot.id);
    }

    this.playCard(bot.id, chosen.uid, chosenColor);

    if (willCallUno && bot.hand.length === 1 && !bot.calledUno && this.phase === 'playing') {
      const t = setTimeout(() => {
        this.botUnoTimers.delete(bot.id);
        if (this.phase === 'playing' && bot.hand.length === 1 && !bot.calledUno && !bot.caughtUno) {
          this.callUno(bot.id);
        }
      }, 650 + Math.floor(Math.random() * 600));
      this.botUnoTimers.set(bot.id, t);
    }
  }

  playCard(playerId, cardUid, chosenColor, fromTimeout = false) {
    if (this.phase !== 'playing') {
      return { error: 'Game is not active.' };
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
    const top = this.getTopCard();
    if (!isValidPlay(card, top, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings)) {
      return { error: 'That card cannot be played right now.' };
    }

    if (isWild(card)) {
      if (!COLORS.includes(chosenColor)) {
        return { error: 'Please select a color for your Wild card.' };
      }
    }

    // Clear auto-pass timer if any
    if (this.autoPassTimer) {
      clearTimeout(this.autoPassTimer);
      this.autoPassTimer = null;
    }

    // Remove card from hand and push to discard
    current.hand.splice(cardIdx, 1);
    this.discardPile.push(card);
    this.drawnCardUid = null;

    // Reset UNO vulnerability if somehow back above 1 (safety)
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
        card: {
          uid: card.uid,
          color: card.color,
          value: card.value,
          chosenColor: isWild(card) ? chosenColor : undefined
        },
        auto: fromTimeout
      }
    ];

    if (isWild(card)) {
      this.currentColor = chosenColor;
      fx.push({ type: 'wild_color', color: chosenColor, playerId: current.id });
    } else {
      this.currentColor = card.color;
    }

    // Check WIN condition!
    if (current.hand.length === 0) {
      this.finishRound(current, fx);
      return { ok: true };
    }

    // Apply card effects
    let stepAdvance = 1;
    let actionMsg = `${current.name} played ${this.describeCard(card, chosenColor)}`;

    if (card.value === 'reverse') {
      if (this.players.length === 2) {
        stepAdvance = 2;
        const skipped = this.players[(this.turnIndex + this.direction + this.players.length) % this.players.length];
        actionMsg = `${current.name} played Reverse (acts as Skip on ${skipped.name}!)`;
        fx.push({ type: 'skip', targetId: skipped.id });
      } else {
        this.direction *= -1;
        actionMsg = `${current.name} reversed the table direction!`;
        fx.push({ type: 'reverse', playerId: current.id, direction: this.direction });
      }
    } else if (card.value === 'skip') {
      const n = this.players.length;
      const skipped = this.players[((this.turnIndex + this.direction) % n + n) % n];
      stepAdvance = 2;
      actionMsg = `${current.name} skipped ${skipped.name}!`;
      fx.push({ type: 'skip', targetId: skipped.id, byId: current.id });
    } else if (card.value === 'draw2') {
      if (this.settings.stacking) {
        this.pendingDraw += 2;
        this.pendingDrawType = 'draw2';
        actionMsg = `${current.name} stacked +2! (${this.pendingDraw} pending)`;
        fx.push({ type: 'stack', amount: this.pendingDraw, playerId: current.id });
      } else {
        const n = this.players.length;
        const target = this.players[((this.turnIndex + this.direction) % n + n) % n];
        const drawn = this.drawCardsFromPile(2);
        target.hand.push(...drawn);
        target.calledUno = false;
        target.caughtUno = false;
        stepAdvance = 2;
        actionMsg = `${current.name} hit ${target.name} with +2!`;
        fx.push({ type: 'draw_penalty', targetId: target.id, count: drawn.length, byId: current.id });
      }
    } else if (card.value === 'wild4') {
      if (this.settings.stacking) {
        this.pendingDraw += 4;
        this.pendingDrawType = 'wild4';
        actionMsg = `${current.name} dropped Wild +4 (${chosenColor.toUpperCase()})! ${this.pendingDraw} pending`;
        fx.push({ type: 'stack', amount: this.pendingDraw, playerId: current.id });
      } else {
        const n = this.players.length;
        const target = this.players[((this.turnIndex + this.direction) % n + n) % n];
        const drawn = this.drawCardsFromPile(4);
        target.hand.push(...drawn);
        target.calledUno = false;
        target.caughtUno = false;
        stepAdvance = 2;
        actionMsg = `${current.name} hit ${target.name} with Wild +4 (${chosenColor.toUpperCase()})!`;
        fx.push({ type: 'draw_penalty', targetId: target.id, count: drawn.length, byId: current.id });
      }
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
    if (this.phase !== 'playing') {
      return { error: 'Game is not active.' };
    }
    const current = this.getCurrentPlayer();
    if (!current || current.id !== playerId) {
      return { error: 'Not your turn.' };
    }
    if (this.drawnCardUid) {
      return { error: 'Already drew a card — play it or pass.' };
    }

    // Paying off a stacked penalty
    if (this.pendingDraw > 0) {
      const amount = this.pendingDraw;
      const drawn = this.drawCardsFromPile(amount);
      current.hand.push(...drawn);
      current.calledUno = false;
      current.caughtUno = false;
      this.pendingDraw = 0;
      this.pendingDrawType = null;
      this.drawnCardUid = null;

      this.lastActionText = `${current.name} drew ${drawn.length} penalty cards!`;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitFx([{ type: 'draw_penalty', targetId: current.id, count: drawn.length }]);
      return { ok: true };
    }

    // Regular draw
    const top = this.getTopCard();
    if (this.settings.drawUntilPlayable) {
      const drawnList = [];
      let playableCard = null;
      const maxPull = 12;
      for (let i = 0; i < maxPull; i++) {
        const [card] = this.drawCardsFromPile(1);
        if (!card) break;
        current.hand.push(card);
        drawnList.push(card);
        if (isValidPlay(card, top, this.currentColor, 0, null, this.settings)) {
          playableCard = card;
          break;
        }
      }
      current.calledUno = false;
      current.caughtUno = false;

      if (playableCard && !fromTimeout) {
        this.drawnCardUid = playableCard.uid;
        this.lastActionText = `${current.name} drew ${drawnList.length} card${drawnList.length === 1 ? '' : 's'} — can play or pass!`;
        this.touch();
        this.emitFx([{ type: 'draw', playerId: current.id, count: drawnList.length }]);
        if (current.isBot) {
          this.scheduleBotPostDraw(current);
        }
        return { ok: true };
      }

      this.lastActionText = `${current.name} drew ${drawnList.length} card${drawnList.length === 1 ? '' : 's'} and passed.`;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitFx([{ type: 'draw', playerId: current.id, count: drawnList.length }]);
      return { ok: true };
    }

    // Standard single draw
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

    const canPlayDrawn = !fromTimeout && isValidPlay(card, top, this.currentColor, 0, null, this.settings);
    if (canPlayDrawn) {
      this.drawnCardUid = card.uid;
      this.lastActionText = `${current.name} drew a playable card!`;
      this.touch();
      this.emitFx([{ type: 'draw', playerId: current.id, count: 1 }]);
      if (current.isBot) {
        this.scheduleBotPostDraw(current);
      }
      return { ok: true };
    }

    this.lastActionText = `${current.name} drew a card${fromTimeout ? ' (time up)' : ''}.`;
    this.touch();
    this.emitFx([{ type: 'draw', playerId: current.id, count: 1 }]);

    // Brief visual beat before advancing turn
    const seq = this.turnSeq;
    if (this.autoPassTimer) clearTimeout(this.autoPassTimer);
    this.autoPassTimer = setTimeout(() => {
      this.autoPassTimer = null;
      if (this.phase !== 'playing' || this.turnSeq !== seq) return;
      this.advanceTurnIndex(1);
      this.touch();
      this.scheduleTurnSideEffects();
      this.emitState();
    }, fromTimeout ? 150 : 480);

    return { ok: true };
  }

  scheduleBotPostDraw(bot) {
    if (this.botTimer) clearTimeout(this.botTimer);
    const seq = this.turnSeq;
    this.botTimer = setTimeout(() => {
      if (this.phase !== 'playing' || this.turnSeq !== seq) return;
      this.runBotTurn(bot);
    }, 650);
  }

  passTurn(playerId, fromTimeout = false) {
    if (this.phase !== 'playing') return { error: 'Game is not active.' };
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
    if (this.phase !== 'playing') return { error: 'Game is not active.' };
    const player = this.getPlayer(playerId);
    if (!player) return { error: 'Player not found.' };

    if (player.hand.length > 2) {
      return { error: 'You can only call UNO with 1 or 2 cards left.' };
    }
    if (player.calledUno) {
      return { ok: true };
    }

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
    if (this.phase !== 'playing') return { error: 'Game is not active.' };
    const catcher = this.getPlayer(catcherId);
    const target = this.getPlayer(targetId);
    if (!catcher || !target || catcher.id === target.id) {
      return { error: 'Invalid UNO catch.' };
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
    this.emitFx([
      {
        type: 'uno_catch',
        catcherId: catcher.id,
        catcherName: catcher.name,
        targetId: target.id,
        targetName: target.name,
        count: penalty.length
      }
    ]);
    return { ok: true };
  }

  sendEmote(playerId, emote) {
    const player = this.getPlayer(playerId);
    if (!player) return { error: 'Player not found.' };
    const allowed = ['🔥', '😱', '😂', '👏', '💀', 'GG!', 'HURRY!', 'NICE!'];
    if (!allowed.includes(emote)) return { error: 'Unsupported reaction.' };
    this.emitFx([{ type: 'emote', playerId: player.id, playerName: player.name, emote }], false);
    return { ok: true };
  }

  finishRound(winner, fx) {
    this.clearAllTimers();
    this.phase = 'finished';
    this.winnerId = winner.id;

    let pointsEarned = 0;
    const breakdowns = this.players.map((p) => {
      const handPoints = p.id === winner.id ? 0 : p.hand.reduce((sum, c) => sum + cardPoints(c), 0);
      if (p.id !== winner.id) pointsEarned += handPoints;
      return {
        playerId: p.id,
        name: p.name,
        accent: p.accent,
        avatar: p.avatar,
        isBot: p.isBot,
        cardsLeft: p.hand.length,
        handPoints,
        remainingCards: p.id === winner.id ? [] : p.hand
      };
    });

    winner.score += pointsEarned;
    winner.wins += 1;

    const rankings = this.players
      .map((p) => ({
        playerId: p.id,
        name: p.name,
        accent: p.accent,
        avatar: p.avatar,
        isBot: p.isBot,
        score: p.score,
        wins: p.wins,
        cardsLeft: p.hand.length,
        roundPoints: p.id === winner.id ? pointsEarned : 0
      }))
      .sort((a, b) => b.wins - a.wins || b.score - a.score || a.cardsLeft - b.cardsLeft);

    this.lastRoundSummary = {
      roundNumber: this.roundNumber,
      winnerId: winner.id,
      winnerName: winner.name,
      pointsEarned,
      breakdowns,
      rankings
    };

    this.lastActionText = `${winner.name} wins Round ${this.roundNumber}! (+${pointsEarned} pts)`;
    this.turnDeadline = null;
    this.touch();
    fx.push({ type: 'win', winnerId: winner.id, winnerName: winner.name, pointsEarned });
    this.emitFx(fx);
  }

  describeCard(card, chosenColor) {
    const labelMap = {
      skip: 'Skip',
      reverse: 'Reverse',
      draw2: '+2',
      wild: 'Wild',
      wild4: 'Wild +4'
    };
    const val = labelMap[card.value] || card.value;
    if (isWild(card)) {
      return `${val} (${(chosenColor || this.currentColor).toUpperCase()})`;
    }
    return `${card.color.charAt(0).toUpperCase() + card.color.slice(1)} ${val}`;
  }

  emitState() {
    this.onEvent({ type: 'state' });
  }

  emitFx(fx, includeState = true) {
    this.onEvent({ type: 'fx', fx, includeState });
  }

  getPublicSummary() {
    return {
      code: this.code,
      phase: this.phase,
      playerCount: this.players.length,
      maxPlayers: MAX_PLAYERS,
      hostName: (this.getPlayer(this.hostId) || {}).name || 'Host',
      stacking: this.settings.stacking,
      drawUntilPlayable: this.settings.drawUntilPlayable
    };
  }

  getStateForPlayer(viewerId) {
    const topCard = this.getTopCard();
    const current = this.getCurrentPlayer();
    const isViewerTurn = this.phase === 'playing' && current && current.id === viewerId;

    return {
      code: this.code,
      isPublic: this.isPublic,
      phase: this.phase,
      hostId: this.hostId,
      roundNumber: this.roundNumber,
      settings: { ...this.settings },
      maxPlayers: MAX_PLAYERS,
      minPlayers: MIN_PLAYERS,
      direction: this.direction,
      currentColor: this.currentColor,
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
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        accent: p.accent,
        isBot: p.isBot,
        connected: p.connected,
        seatIndex: p.seatIndex,
        cardCount: p.hand.length,
        calledUno: p.calledUno,
        caughtUno: p.caughtUno,
        score: p.score,
        wins: p.wins,
        canCatch:
          this.phase === 'playing' &&
          p.id !== viewerId &&
          p.hand.length === 1 &&
          !p.calledUno &&
          !p.caughtUno,
        hand: p.id === viewerId ? p.hand : undefined,
        playableUids:
          p.id === viewerId && isViewerTurn
            ? p.hand
                .filter((c) => {
                  if (this.drawnCardUid && c.uid !== this.drawnCardUid) return false;
                  return isValidPlay(c, topCard, this.currentColor, this.pendingDraw, this.pendingDrawType, this.settings);
                })
                .map((c) => c.uid)
            : []
      }))
    };
  }
}

module.exports = {
  UnoRoom,
  MAX_PLAYERS,
  MIN_PLAYERS,
  randomRoomCode,
  cardPoints,
  isValidPlay
};
