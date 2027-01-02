'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  FREE_AVATARS,
  LEVEL_UNLOCKS,
  DEFAULT_STORE_ITEMS,
  DEFAULT_REWARDS,
  DEFAULT_MISSIONS,
  XP_RULES,
  sortStoreItems,
  computeLevelFromTotalXp
} = require('./progression');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function getTodayKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

function getWeekKey(ts = Date.now()) {
  const d = new Date(ts);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getMonthKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 7);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  try {
    const derived = crypto.scryptSync(String(password), salt, 32);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function makeShortId(prefix = 'U') {
  return `${prefix}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function makeToken() {
  return crypto.randomBytes(24).toString('hex');
}

function sanitizeUsername(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^\w\-'. ]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 18);
}

function createEmptyDb() {
  return {
    version: 1,
    users: {},           // userId -> user object
    usernameIndex: {},   // lowercase username -> userId
    sessions: {},        // token -> { userId, createdAt }
    storeItems: DEFAULT_STORE_ITEMS.map((i) => ({ ...i })),
    rewards: DEFAULT_REWARDS.map((r) => ({ ...r })),
    missions: DEFAULT_MISSIONS.map((m) => ({ ...m })),
    redeemCodes: {},     // CODE -> { code, coins, xp, maxUses, usedCount, usedBy:[], active, createdAt, createdBy }
    events: [],          // { id, title, desc, xpMult, coinMult, active, createdAt }
    announcements: [],   // { id, text, createdAt, by }
    reports: [],         // { id, reporterId, reporterName, targetId, targetName, reason, status, createdAt }
    transactions: [],    // { id, userId, username, amount, balanceAfter, type, reason, actor, createdAt }
    adminAudit: [],      // { id, actor, action, target, detail, createdAt }
    meta: {
      totalMatches: 0,
      createdAt: Date.now(),
      addedSeedIds: []
    }
  };
}

class GameDB {
  constructor() {
    this.data = createEmptyDb();
    this.saveTimer = null;
    this.mongoClient = null;
    this.mongoCol = null;
    this.cloudSaveTimer = null;
    this.cloudSaving = false;
    this.cloudDirty = false;
    this.storageMode = 'local_json';
    this.load();
    this.ensureSeedData();
  }

  async connectCloud() {
    const uri = String(process.env.MONGODB_URI || '').trim();
    if (!uri) {
      this.storageMode = 'local_json';
      console.log('[DB] MONGODB_URI not set — using local file storage (set MONGODB_URI on Render for permanent persistence).');
      return false;
    }
    try {
      const { MongoClient } = require('mongodb');
      const dbName = String(process.env.MONGODB_DB || 'uno_royale').trim() || 'uno_royale';
      this.mongoClient = new MongoClient(uri, {
        maxPoolSize: 4,
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000
      });
      await this.mongoClient.connect();
      const mongoDb = this.mongoClient.db(dbName);
      this.mongoCol = mongoDb.collection('game_state');

      const doc = await this.mongoCol.findOne({ _id: 'main_db' });
      if (doc && doc.data && typeof doc.data === 'object') {
        this.data = { ...createEmptyDb(), ...doc.data };
        this.data.meta = { totalMatches: 0, createdAt: Date.now(), ...(doc.data.meta || {}) };
        this.ensureSeedData();
        // Mirror cloud state locally as cache
        this.saveLocalOnly();
        this.storageMode = 'mongodb';
        console.log(`[DB] Connected to MongoDB Atlas (${dbName}) — loaded ${Object.keys(this.data.users || {}).length} player account(s).`);
      } else {
        this.ensureSeedData();
        this.storageMode = 'mongodb';
        await this.flushCloudSave();
        console.log(`[DB] Connected to MongoDB Atlas (${dbName}) — initialized fresh cloud DB.`);
      }
      return true;
    } catch (err) {
      this.storageMode = 'local_json';
      this.mongoCol = null;
      if (this.mongoClient) {
        try { await this.mongoClient.close(); } catch {}
        this.mongoClient = null;
      }
      console.error('[DB] MongoDB connection failed, falling back to local JSON:', err.message);
      return false;
    }
  }

  pruneBeforeSave() {
    const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
    if (this.data.sessions && typeof this.data.sessions === 'object') {
      for (const [tok, s] of Object.entries(this.data.sessions)) {
        if (!s || (s.createdAt && s.createdAt < cutoff)) {
          delete this.data.sessions[tok];
        }
      }
    }
    if (Array.isArray(this.data.transactions) && this.data.transactions.length > 500) {
      this.data.transactions.length = 500;
    }
    if (Array.isArray(this.data.adminAudit) && this.data.adminAudit.length > 250) {
      this.data.adminAudit.length = 250;
    }
    if (Array.isArray(this.data.reports) && this.data.reports.length > 100) {
      this.data.reports.length = 100;
    }
  }

  saveLocalOnly() {
    try {
      this.pruneBeforeSave();
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[DB] Failed to save db.json:', err.message);
    }
  }

  queueCloudSave() {
    if (!this.mongoCol) return;
    this.cloudDirty = true;
    if (this.cloudSaveTimer) return;
    this.cloudSaveTimer = setTimeout(() => {
      this.cloudSaveTimer = null;
      this.flushCloudSave().catch((err) => {
        console.error('[DB] Cloud save error:', err.message);
      });
    }, 600);
  }

  async flushCloudSave() {
    if (!this.mongoCol) return;
    if (this.cloudSaveTimer) {
      clearTimeout(this.cloudSaveTimer);
      this.cloudSaveTimer = null;
    }
    if (this.cloudSaving) {
      this.cloudDirty = true;
      return;
    }
    this.cloudSaving = true;
    try {
      do {
        this.cloudDirty = false;
        this.pruneBeforeSave();
        await this.mongoCol.replaceOne(
          { _id: 'main_db' },
          { _id: 'main_db', updatedAt: Date.now(), data: this.data },
          { upsert: true }
        );
      } while (this.cloudDirty);
    } catch (err) {
      this.cloudDirty = true;
      console.error('[DB] Failed to upsert MongoDB snapshot:', err.message);
    } finally {
      this.cloudSaving = false;
    }
  }

  async closeCloud() {
    try {
      await this.flushCloudSave();
    } catch {}
    if (this.mongoClient) {
      try { await this.mongoClient.close(); } catch {}
      this.mongoClient = null;
      this.mongoCol = null;
    }
  }

  load() {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.data = { ...createEmptyDb(), ...parsed };
          this.data.meta = { totalMatches: 0, createdAt: Date.now(), ...(parsed.meta || {}) };
        }
      }
    } catch (err) {
      console.error('[DB] Failed to load db.json, starting fresh:', err.message);
      this.data = createEmptyDb();
    }
  }

  saveNow() {
    this.saveLocalOnly();
    this.queueCloudSave();
  }

  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 350);
  }

  ensureSeedData() {
    // Ensure catalog defaults exist
    if (!Array.isArray(this.data.storeItems) || this.data.storeItems.length === 0) {
      this.data.storeItems = DEFAULT_STORE_ITEMS.map((i) => ({ ...i }));
    }
    if (!Array.isArray(this.data.rewards) || this.data.rewards.length === 0) {
      this.data.rewards = DEFAULT_REWARDS.map((r) => ({ ...r }));
    }
    if (!Array.isArray(this.data.missions) || this.data.missions.length === 0) {
      this.data.missions = DEFAULT_MISSIONS.map((m) => ({ ...m }));
    }

    // One-time seed migration for newly added default store items (safe for existing MongoDB Atlas DBs)
    if (!this.data.meta || typeof this.data.meta !== 'object') {
      this.data.meta = { totalMatches: 0, createdAt: Date.now() };
    }
    if (!Array.isArray(this.data.meta.addedSeedIds)) {
      this.data.meta.addedSeedIds = [];
    }
    const ONE_TIME_SEED_IDS = [
      'title_skill_issue',
      'title_innocent_face',
      'title_trust_issues',
      'title_terimeekii',
      // 12 New Avatars + Admin Exclusive Animated Avatar
      'avatar_cyber_fox',
      'avatar_chill_panda',
      'avatar_shadow_ninja',
      'avatar_galaxy_alien',
      'avatar_royal_lion',
      'avatar_street_wolf',
      'avatar_joker_clown',
      'avatar_pirate_captain',
      'avatar_mecha_bot',
      'avatar_frost_dragon',
      'avatar_golden_phoenix',
      'avatar_ghostly_kid',
      'avatar_admin_sovereign',
      // 12 New Frames
      'frame_neon_magenta',
      'frame_electric_violet',
      'frame_sakura_breeze',
      'frame_toxic_lime',
      'frame_solar_flare',
      'frame_midnight_eclipse',
      'frame_rainbow_chroma',
      'frame_lightning_surge',
      'frame_rose_gold',
      'frame_blood_moon',
      'frame_starlight_halo',
      'frame_diamond_prism',
      // 12 New Lobby / Table Themes
      'theme_sunset_palms',
      'theme_cyberpunk_grid',
      'theme_sakura_garden',
      'theme_golden_palace',
      'theme_arctic_glacier',
      'theme_obsidian_vault',
      'theme_toxic_lab',
      'theme_ocean_abyss',
      'theme_lava_crater',
      'theme_aurora_borealis',
      'theme_vintage_wood',
      'theme_nebula_galaxy'
    ];
    let seededNew = false;
    for (const seedId of ONE_TIME_SEED_IDS) {
      if (this.data.meta.addedSeedIds.includes(seedId)) continue;
      if (!this.data.storeItems.some((i) => i.id === seedId)) {
        const def = DEFAULT_STORE_ITEMS.find((i) => i.id === seedId);
        if (def) this.data.storeItems.push({ ...def });
      }
      this.data.meta.addedSeedIds.push(seedId);
      seededNew = true;
    }
    if (seededNew) this.saveNow();

    // Seed Admin account: NaahNotMeDude (password read from env ADMIN_SEED_PASS or initial default hashed immediately)
    const adminKey = 'naahnotmedude';
    let adminId = this.data.usernameIndex[adminKey];
    if (!adminId || !this.data.users[adminId]) {
      const seedPass = process.env.ADMIN_SEED_PASS || '12345';
      const user = this.buildNewUser('NaahNotMeDude', seedPass, 'admin');
      user.coins = 5000;
      if (!user.inventory.includes('avatar_admin_sovereign')) {
        user.inventory.push('avatar_admin_sovereign');
      }
      this.data.users[user.id] = user;
      this.data.usernameIndex[adminKey] = user.id;
      this.logTransaction(user, 5000, 'seed', 'Initial admin grant', 'system');
      this.saveNow();
    } else {
      const adminUser = this.data.users[adminId];
      adminUser.role = 'admin';
      adminUser.status = 'active';
      let cleaned = false;
      if (!Array.isArray(adminUser.inventory)) adminUser.inventory = [];
      if (!adminUser.inventory.includes('avatar_admin_sovereign')) {
        adminUser.inventory.push('avatar_admin_sovereign');
        cleaned = true;
      }
      // Clean up legacy unearned seeded items if never purchased and below unlock level
      const legacySeeded = ['frame_gold_lv20', 'skin_royal_gold', 'theme_midnight', 'title_legend_lv50'];
      const adminLevel = computeLevelFromTotalXp(adminUser.totalXp).level;
      const boughtReasons = new Set(
        (this.data.transactions || [])
          .filter((t) => t.userId === adminUser.id && t.reason === 'store_buy')
          .map((t) => String(t.note || '').toLowerCase())
      );
      for (const itemId of legacySeeded) {
        if (!adminUser.inventory.includes(itemId)) continue;
        const item = this.data.storeItems.find((i) => i.id === itemId);
        if (!item) continue;
        const wasBought = boughtReasons.has(`bought ${item.name.toLowerCase()}`);
        const levelUnlocked = item.unlockLevel && adminLevel >= item.unlockLevel;
        if (!wasBought && !levelUnlocked && !item.free) {
          adminUser.inventory = adminUser.inventory.filter((id) => id !== itemId);
          if (adminUser.equipped.frame === itemId) adminUser.equipped.frame = 'frame_none';
          if (adminUser.equipped.cardSkin === itemId) adminUser.equipped.cardSkin = 'skin_classic';
          if (adminUser.equipped.lobbyTheme === itemId) adminUser.equipped.lobbyTheme = 'theme_emerald';
          if (adminUser.equipped.title === itemId) adminUser.equipped.title = 'title_none';
          cleaned = true;
        }
      }
      if (cleaned) this.saveNow();
    }
  }

  buildNewUser(username, password, role = 'user') {
    const starterAvatar = FREE_AVATARS[Math.floor(Math.random() * FREE_AVATARS.length)].id;
    const starterAvatarItem = `avatar_${starterAvatar}`;
    const freeIds = this.data.storeItems.filter((i) => i.free === true).map((i) => i.id);
    const now = Date.now();
    return {
      id: makeShortId('U'),
      username,
      passwordHash: hashPassword(password),
      role, // 'user' | 'admin'
      status: 'active', // 'active' | 'suspended' | 'banned'
      banUntil: null,
      banReason: '',
      coins: 100,
      totalXp: 0,
      trophies: 0,
      equipped: {
        avatar: starterAvatarItem,
        frame: 'frame_none',
        cardSkin: 'skin_classic',
        lobbyTheme: 'theme_emerald',
        entranceFx: 'entrance_none',
        title: 'title_none'
      },
      inventory: Array.from(new Set([...freeIds, starterAvatarItem])),
      stats: {
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        currentStreak: 0,
        bestStreak: 0,
        flipWins: 0,
        flipMatches: 0,
        liarWins: 0,
        liarMatches: 0,
        classicWins: 0,
        classicMatches: 0,
        teamWins: 0,
        dailyKey: getTodayKey(now),
        dailyMatches: 0,
        dailyWins: 0,
        weeklyKey: getWeekKey(now),
        weeklyMatches: 0,
        weeklyWins: 0,
        weeklyXp: 0,
        monthlyKey: getMonthKey(now),
        monthlyMatches: 0,
        monthlyWins: 0,
        monthlyXp: 0
      },
      matchHistory: [], // private! max 40 entries
      friends: [],      // userId[]
      incomingRequests: [], // { fromId, fromName, at }
      outgoingRequests: [], // userId[]
      blocked: [],      // userId[]
      recentlyPlayed: [], // { userId, username, at }
      claimedRewards: {}, // rewardId -> true (or date string for daily)
      claimedMissions: {}, // missionId -> date/week key
      createdAt: now,
      lastLoginAt: now
    };
  }

  refreshPeriodCounters(user) {
    const now = Date.now();
    const dk = getTodayKey(now);
    const wk = getWeekKey(now);
    const mk = getMonthKey(now);
    if (user.stats.dailyKey !== dk) {
      user.stats.dailyKey = dk;
      user.stats.dailyMatches = 0;
      user.stats.dailyWins = 0;
    }
    if (user.stats.weeklyKey !== wk) {
      user.stats.weeklyKey = wk;
      user.stats.weeklyMatches = 0;
      user.stats.weeklyWins = 0;
      user.stats.weeklyXp = 0;
    }
    if (user.stats.monthlyKey !== mk) {
      user.stats.monthlyKey = mk;
      user.stats.monthlyMatches = 0;
      user.stats.monthlyWins = 0;
      user.stats.monthlyXp = 0;
    }
  }

  getAvatarKeyForUser(user) {
    if (!user) return 'boy';
    const item = this.data.storeItems.find((i) => i.id === user.equipped.avatar);
    if (item && item.avatarKey) return item.avatarKey;
    return 'boy';
  }

  getCosmeticsForUser(user) {
    if (!user) return {};
    const findItem = (id) => this.data.storeItems.find((i) => i.id === id) || null;
    const frameItem = findItem(user.equipped.frame);
    const skinItem = findItem(user.equipped.cardSkin);
    const themeItem = findItem(user.equipped.lobbyTheme);
    const titleItem = findItem(user.equipped.title);
    const avatarItem = findItem(user.equipped.avatar);
    return {
      avatar: avatarItem ? avatarItem.avatarKey || 'boy' : 'boy',
      frameClass: frameItem ? frameItem.cssClass || '' : '',
      cardSkinClass: skinItem ? skinItem.cssClass || '' : '',
      lobbyThemeClass: themeItem ? themeItem.cssClass || '' : '',
      entranceFx: user.equipped.entranceFx || 'entrance_none',
      titleText: titleItem ? titleItem.titleText || '' : ''
    };
  }

  isUserBanned(user) {
    if (!user) return false;
    if (user.status === 'banned') return true;
    if (user.status === 'suspended') {
      if (user.banUntil && Date.now() > user.banUntil) {
        user.status = 'active';
        user.banUntil = null;
        user.banReason = '';
        this.scheduleSave();
        return false;
      }
      return true;
    }
    return false;
  }

  logTransaction(user, amount, type, reason, actor = 'system') {
    const entry = {
      id: makeShortId('TX'),
      userId: user.id,
      username: user.username,
      amount: Math.round(amount),
      balanceAfter: user.coins,
      type,
      reason: String(reason || '').slice(0, 140),
      actor,
      createdAt: Date.now()
    };
    this.data.transactions.unshift(entry);
    if (this.data.transactions.length > 500) this.data.transactions.length = 500;
    return entry;
  }

  logAdminAudit(actor, action, target, detail) {
    const entry = {
      id: makeShortId('AUD'),
      actor,
      action,
      target: String(target || ''),
      detail: String(detail || '').slice(0, 200),
      createdAt: Date.now()
    };
    this.data.adminAudit.unshift(entry);
    if (this.data.adminAudit.length > 300) this.data.adminAudit.length = 300;
    return entry;
  }

  applyLevelUnlocks(user) {
    const lvlInfo = computeLevelFromTotalXp(user.totalXp);
    const unlocked = [];
    for (const u of LEVEL_UNLOCKS) {
      if (lvlInfo.level >= u.level && !user.inventory.includes(u.itemId)) {
        user.inventory.push(u.itemId);
        unlocked.push(u);
      }
    }
    return { lvlInfo, unlocked };
  }

  getActiveEventMultipliers() {
    let xpMult = 1;
    let coinMult = 1;
    const active = (this.data.events || []).filter((e) => e.active);
    for (const e of active) {
      if (e.xpMult && e.xpMult > xpMult) xpMult = e.xpMult;
      if (e.coinMult && e.coinMult > coinMult) coinMult = e.coinMult;
    }
    return { xpMult, coinMult, active };
  }

  grantCoins(user, amount, type, reason, actor = 'system', allowNegative = false) {
    const amt = Math.round(Number(amount) || 0);
    if (amt === 0) return { ok: true, delta: 0 };
    if (!allowNegative && user.coins + amt < 0) {
      return { error: 'Not enough coins.' };
    }
    user.coins = Math.max(0, user.coins + amt);
    const tx = this.logTransaction(user, amt, type, reason, actor);
    this.scheduleSave();
    return { ok: true, delta: amt, tx };
  }

  grantXp(user, amount) {
    this.refreshPeriodCounters(user);
    const before = computeLevelFromTotalXp(user.totalXp).level;
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    user.totalXp += amt;
    user.stats.weeklyXp = (user.stats.weeklyXp || 0) + amt;
    user.stats.monthlyXp = (user.stats.monthlyXp || 0) + amt;
    const { lvlInfo, unlocked } = this.applyLevelUnlocks(user);
    this.scheduleSave();
    return { gained: amt, leveledUp: lvlInfo.level > before, newLevel: lvlInfo.level, unlocked, lvlInfo };
  }

  // ==================== PUBLIC PROFILE PROJECTION ====================

  getPublicProfile(user) {
    if (!user) return null;
    this.refreshPeriodCounters(user);
    const lvlInfo = computeLevelFromTotalXp(user.totalXp);
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      level: lvlInfo.level,
      rank: lvlInfo.rank,
      trophies: user.trophies || 0,
      wins: user.stats.wins || 0,
      matchesPlayed: user.stats.matchesPlayed || 0,
      cosmetics: this.getCosmeticsForUser(user)
    };
  }

  getPrivateProfile(user) {
    if (!user) return null;
    this.refreshPeriodCounters(user);
    const lvlInfo = computeLevelFromTotalXp(user.totalXp);
    const todayKey = getTodayKey();
    const weekKey = getWeekKey();
    const recentTx = this.data.transactions.filter((t) => t.userId === user.id).slice(0, 30);

    const rewards = this.data.rewards.filter((r) => r.active).map((r) => {
      let claimed = false;
      let progress = 0;
      let target = r.target || 1;
      if (r.type === 'daily') {
        claimed = user.claimedRewards[r.id] === todayKey;
        progress = 1;
      } else {
        claimed = Boolean(user.claimedRewards[r.id]);
        progress = Math.min(target, user.stats[r.metric] || 0);
      }
      return { ...r, claimed, progress, target, canClaim: !claimed && progress >= target };
    });

    const missions = this.data.missions.filter((m) => m.active).map((m) => {
      const pKey = m.period === 'weekly' ? weekKey : todayKey;
      const claimed = user.claimedMissions[m.id] === pKey;
      const progress = Math.min(m.target || 1, user.stats[m.metric] || 0);
      return { ...m, claimed, progress, canClaim: !claimed && progress >= (m.target || 1) };
    });

    return {
      id: user.id,
      username: user.username,
      role: user.role,
      coins: user.coins,
      trophies: user.trophies || 0,
      ...lvlInfo,
      equipped: { ...user.equipped },
      cosmetics: this.getCosmeticsForUser(user),
      inventory: user.inventory.slice(),
      stats: { ...user.stats },
      matchHistory: (user.matchHistory || []).slice(0, 30),
      transactions: recentTx,
      rewards,
      missions,
      events: this.getActiveEventMultipliers().active,
      announcements: (this.data.announcements || []).slice(0, 5),
      levelUnlocks: LEVEL_UNLOCKS,
      blocked: (user.blocked || []).slice(),
      recentlyPlayed: (user.recentlyPlayed || []).slice(0, 15)
    };
  }

  // ==================== AUTH ====================

  signup(rawUsername, rawPassword) {
    const username = sanitizeUsername(rawUsername);
    const password = String(rawPassword || '');
    if (username.length < 3) return { error: 'Username must be at least 3 characters.' };
    if (password.length < 4) return { error: 'Password must be at least 4 characters.' };
    const key = username.toLowerCase();
    if (this.data.usernameIndex[key]) return { error: 'Username is already taken.' };

    const user = this.buildNewUser(username, password, 'user');
    this.data.users[user.id] = user;
    this.data.usernameIndex[key] = user.id;
    this.logTransaction(user, user.coins, 'signup_bonus', 'Welcome starter bonus', 'system');
    const token = makeToken();
    this.data.sessions[token] = { userId: user.id, createdAt: Date.now() };
    this.saveNow();
    return { ok: true, token, user };
  }

  login(rawUsername, rawPassword) {
    const username = sanitizeUsername(rawUsername);
    const key = username.toLowerCase();
    const userId = this.data.usernameIndex[key];
    const user = userId ? this.data.users[userId] : null;
    if (!user || !verifyPassword(rawPassword, user.passwordHash)) {
      return { error: 'Invalid username or password.' };
    }
    if (this.isUserBanned(user)) {
      const msg = user.status === 'suspended' && user.banUntil
        ? `Account suspended until ${new Date(user.banUntil).toLocaleString()}.`
        : 'This account has been banned.';
      return { error: `${msg}${user.banReason ? ' Reason: ' + user.banReason : ''}` };
    }
    user.lastLoginAt = Date.now();
    this.refreshPeriodCounters(user);
    const token = makeToken();
    this.data.sessions[token] = { userId: user.id, createdAt: Date.now() };
    this.scheduleSave();
    return { ok: true, token, user };
  }

  getUserBySession(token) {
    if (!token) return null;
    const sess = this.data.sessions[token];
    if (!sess) return null;
    const user = this.data.users[sess.userId];
    if (!user || this.isUserBanned(user)) return null;
    return user;
  }

  logout(token) {
    if (token && this.data.sessions[token]) {
      delete this.data.sessions[token];
      this.scheduleSave();
    }
  }

  // ==================== STORE, INVENTORY & EQUIP ====================

  getStoreCatalog() {
    return sortStoreItems((this.data.storeItems || []).filter((i) => i.active !== false));
  }

  buyItem(user, itemId) {
    const item = this.data.storeItems.find((i) => i.id === itemId && i.active !== false);
    if (!item) return { error: 'Item not found.' };
    if (item.adminOnly) {
      if (user.role !== 'admin') return { error: 'Admin required for this exclusive item.' };
      if (!user.inventory.includes(item.id)) {
        user.inventory.push(item.id);
        this.scheduleSave();
      }
      return { ok: true, item, unlockedFree: true };
    }
    if (user.inventory.includes(item.id)) return { error: 'You already own this item.' };
    const lvl = computeLevelFromTotalXp(user.totalXp).level;
    if (item.unlockLevel && lvl >= item.unlockLevel) {
      user.inventory.push(item.id);
      this.scheduleSave();
      return { ok: true, item, unlockedFree: true };
    }
    if (item.price <= 0) {
      user.inventory.push(item.id);
      this.scheduleSave();
      return { ok: true, item };
    }
    const pay = this.grantCoins(user, -item.price, 'store_buy', `Bought ${item.name}`, user.username);
    if (pay.error) return pay;
    user.inventory.push(item.id);
    this.scheduleSave();
    return { ok: true, item };
  }

  findUserByIdOrName(query) {
    const q = String(query || '').trim();
    if (!q) return null;
    if (this.data.users[q]) return this.data.users[q];
    const uid = this.data.usernameIndex[q.toLowerCase()];
    return uid ? this.data.users[uid] || null : null;
  }

  equipItem(user, itemId) {
    const item = this.data.storeItems.find((i) => i.id === itemId && i.active !== false);
    if (!item) return { error: 'Item not found.' };
    if (item.adminOnly) {
      if (user.role !== 'admin') {
        return { error: 'Admin required to equip this exclusive item.' };
      }
      if (!user.inventory.includes(item.id)) user.inventory.push(item.id);
    }
    const isFree = Boolean(item.free);
    const owns = user.inventory.includes(item.id);
    if (!owns && !isFree && !(item.adminOnly && user.role === 'admin')) {
      return { error: item.unlockLevel ? `Reach Level ${item.unlockLevel} or purchase this item first.` : 'Purchase this item first.' };
    }
    const slotMap = {
      avatar: 'avatar',
      frame: 'frame',
      card_skin: 'cardSkin',
      lobby_theme: 'lobbyTheme',
      entrance_fx: 'entranceFx',
      title: 'title'
    };
    const slot = slotMap[item.category];
    if (!slot) return { error: 'This item cannot be equipped.' };
    user.equipped[slot] = item.id;
    this.scheduleSave();
    return { ok: true, slot, item };
  }

  // ==================== REWARDS, MISSIONS & REDEEM CODES ====================

  claimReward(user, rewardId) {
    this.refreshPeriodCounters(user);
    const r = this.data.rewards.find((x) => x.id === rewardId && x.active);
    if (!r) return { error: 'Reward not available.' };
    const todayKey = getTodayKey();
    if (r.type === 'daily') {
      if (user.claimedRewards[r.id] === todayKey) return { error: 'Daily reward already claimed today.' };
      user.claimedRewards[r.id] = todayKey;
    } else {
      if (user.claimedRewards[r.id]) return { error: 'Reward already claimed.' };
      const progress = user.stats[r.metric] || 0;
      if (progress < (r.target || 1)) return { error: 'Task not completed yet.' };
      user.claimedRewards[r.id] = true;
    }
    const { coinMult, xpMult } = this.getActiveEventMultipliers();
    const coins = Math.round((r.coins || 0) * coinMult);
    const xp = Math.round((r.xp || 0) * xpMult);
    if (coins > 0) this.grantCoins(user, coins, 'reward', `Claimed: ${r.title}`, 'system');
    const xpRes = xp > 0 ? this.grantXp(user, xp) : null;
    this.scheduleSave();
    return { ok: true, coins, xp, xpRes, title: r.title };
  }

  claimMission(user, missionId) {
    this.refreshPeriodCounters(user);
    const m = this.data.missions.find((x) => x.id === missionId && x.active);
    if (!m) return { error: 'Mission not available.' };
    const pKey = m.period === 'weekly' ? getWeekKey() : getTodayKey();
    if (user.claimedMissions[m.id] === pKey) return { error: 'Mission already claimed.' };
    const progress = user.stats[m.metric] || 0;
    if (progress < (m.target || 1)) return { error: 'Mission not completed yet.' };
    user.claimedMissions[m.id] = pKey;
    const { coinMult, xpMult } = this.getActiveEventMultipliers();
    const coins = Math.round((m.coins || 0) * coinMult);
    const xp = Math.round((m.xp || 0) * xpMult);
    if (coins > 0) this.grantCoins(user, coins, 'mission', `Mission: ${m.title}`, 'system');
    const xpRes = xp > 0 ? this.grantXp(user, xp) : null;
    this.scheduleSave();
    return { ok: true, coins, xp, xpRes, title: m.title };
  }

  redeemCode(user, rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return { error: 'Enter a redeem code.' };
    const entry = this.data.redeemCodes[code];
    if (!entry || !entry.active) return { error: 'Invalid or disabled redeem code.' };
    if (entry.maxUses > 0 && entry.usedCount >= entry.maxUses) return { error: 'This code has reached its usage limit.' };
    if (entry.usedBy.includes(user.id)) return { error: 'You already redeemed this code.' };
    entry.usedBy.push(user.id);
    entry.usedCount++;
    if (entry.coins > 0) this.grantCoins(user, entry.coins, 'redeem_code', `Redeemed code ${code}`, 'system');
    const xpRes = entry.xp > 0 ? this.grantXp(user, entry.xp) : null;
    this.scheduleSave();
    return { ok: true, code, coins: entry.coins || 0, xp: entry.xp || 0, xpRes };
  }

  // ==================== MATCH RESULT PROCESSING ====================

  recordMatchResult(userId, payload) {
    const user = this.data.users[userId];
    if (!user) return null;
    this.refreshPeriodCounters(user);
    this.data.meta.totalMatches = (this.data.meta.totalMatches || 0) + 1;

    const { won, rank, mode, isTeam, teamFormat, opponentSummaries } = payload;
    user.stats.matchesPlayed++;
    user.stats.dailyMatches++;
    user.stats.weeklyMatches++;
    user.stats.monthlyMatches++;
    if (mode === 'flip') user.stats.flipMatches++;
    else if (mode === 'liar') user.stats.liarMatches++;
    else user.stats.classicMatches++;

    let xpGain = XP_RULES.matchComplete;
    let coinGain = 10;

    if (won) {
      user.stats.wins++;
      user.stats.dailyWins++;
      user.stats.weeklyWins++;
      user.stats.monthlyWins++;
      user.stats.currentStreak++;
      if (user.stats.currentStreak > user.stats.bestStreak) {
        user.stats.bestStreak = user.stats.currentStreak;
      }
      if (mode === 'flip') user.stats.flipWins++;
      else if (mode === 'liar') user.stats.liarWins++;
      else user.stats.classicWins++;
      if (isTeam) user.stats.teamWins++;

      user.trophies = (user.trophies || 0) + (isTeam ? 15 : 20);
      xpGain += isTeam ? XP_RULES.teamWinBonus : XP_RULES.matchWinBonus;
      coinGain = isTeam ? 30 : 35;

      if (user.stats.currentStreak >= 3) {
        const bonus = Math.min(XP_RULES.streakBonusCap, (user.stats.currentStreak - 2) * XP_RULES.streakBonusPerWin);
        xpGain += bonus;
      }
    } else {
      user.stats.losses++;
      user.stats.currentStreak = 0;
      if (rank === 2) {
        xpGain += XP_RULES.secondPlaceBonus;
        coinGain = 18;
        user.trophies = (user.trophies || 0) + 6;
      } else if (rank === 3) {
        xpGain += XP_RULES.thirdPlaceBonus;
        coinGain = 14;
        user.trophies = (user.trophies || 0) + 2;
      } else {
        user.trophies = Math.max(0, (user.trophies || 0) - 3);
      }
    }

    const { xpMult, coinMult } = this.getActiveEventMultipliers();
    xpGain = Math.round(xpGain * xpMult);
    coinGain = Math.round(coinGain * coinMult);

    this.grantCoins(user, coinGain, 'match_reward', `${mode.toUpperCase()} ${won ? 'Victory' : 'Match'}`, 'system');
    const xpRes = this.grantXp(user, xpGain);

    user.matchHistory.unshift({
      id: makeShortId('M'),
      at: Date.now(),
      mode,
      teamFormat: teamFormat || 'single',
      result: won ? 'WIN' : 'LOSS',
      rank: rank || 0,
      coinsEarned: coinGain,
      xpEarned: xpGain
    });
    if (user.matchHistory.length > 40) user.matchHistory.length = 40;

    // Update recently played real users
    for (const opp of opponentSummaries || []) {
      if (!opp.userId || opp.userId === user.id) continue;
      user.recentlyPlayed = user.recentlyPlayed.filter((r) => r.userId !== opp.userId);
      user.recentlyPlayed.unshift({ userId: opp.userId, username: opp.username, at: Date.now() });
    }
    if (user.recentlyPlayed.length > 20) user.recentlyPlayed.length = 20;

    this.scheduleSave();
    return { coins: coinGain, xp: xpGain, xpRes };
  }

  // ==================== FRIENDS, BLOCK & REPORT ====================

  searchUsers(query, excludeId) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const results = [];
    for (const u of Object.values(this.data.users)) {
      if (u.id === excludeId) continue;
      if (u.username.toLowerCase().includes(q) || u.id.toLowerCase() === q) {
        results.push(this.getPublicProfile(u));
      }
      if (results.length >= 15) break;
    }
    return results;
  }

  sendFriendRequest(fromUser, targetQuery) {
    const q = String(targetQuery || '').trim().toLowerCase();
    if (!q) return { error: 'Enter a username or player ID.' };
    let targetId = this.data.usernameIndex[q];
    if (!targetId) {
      const byId = Object.values(this.data.users).find((u) => u.id.toLowerCase() === q);
      if (byId) targetId = byId.id;
    }
    const target = targetId ? this.data.users[targetId] : null;
    if (!target) return { error: 'Player not found.' };
    if (target.id === fromUser.id) return { error: 'You cannot add yourself.' };
    if (fromUser.friends.includes(target.id)) return { error: 'Already in your friends list.' };
    if ((target.blocked || []).includes(fromUser.id)) return { error: 'Cannot send request to this player.' };
    if (target.incomingRequests.some((r) => r.fromId === fromUser.id)) {
      return { error: 'Friend request already sent.' };
    }
    target.incomingRequests.unshift({ fromId: fromUser.id, fromName: fromUser.username, at: Date.now() });
    if (!fromUser.outgoingRequests.includes(target.id)) fromUser.outgoingRequests.push(target.id);
    this.scheduleSave();
    return { ok: true, target };
  }

  respondFriendRequest(user, fromId, accept) {
    const idx = user.incomingRequests.findIndex((r) => r.fromId === fromId);
    if (idx === -1) return { error: 'Friend request not found.' };
    user.incomingRequests.splice(idx, 1);
    const other = this.data.users[fromId];
    if (other) {
      other.outgoingRequests = other.outgoingRequests.filter((id) => id !== user.id);
      if (accept) {
        if (!user.friends.includes(other.id)) user.friends.push(other.id);
        if (!other.friends.includes(user.id)) other.friends.push(user.id);
      }
    }
    this.scheduleSave();
    return { ok: true, accept, other };
  }

  removeFriend(user, friendId) {
    user.friends = user.friends.filter((id) => id !== friendId);
    const other = this.data.users[friendId];
    if (other) {
      other.friends = other.friends.filter((id) => id !== user.id);
    }
    this.scheduleSave();
    return { ok: true };
  }

  blockUser(user, targetId) {
    if (!targetId || targetId === user.id) return { error: 'Invalid player.' };
    if (!user.blocked.includes(targetId)) user.blocked.push(targetId);
    this.removeFriend(user, targetId);
    user.incomingRequests = user.incomingRequests.filter((r) => r.fromId !== targetId);
    this.scheduleSave();
    return { ok: true };
  }

  reportUser(reporter, targetId, reason) {
    const target = this.data.users[targetId];
    if (!target) return { error: 'Player not found.' };
    const cleanReason = String(reason || 'Unsportsmanlike behavior').trim().slice(0, 200);
    const rep = {
      id: makeShortId('REP'),
      reporterId: reporter.id,
      reporterName: reporter.username,
      targetId: target.id,
      targetName: target.username,
      reason: cleanReason,
      status: 'open',
      createdAt: Date.now()
    };
    this.data.reports.unshift(rep);
    if (this.data.reports.length > 200) this.data.reports.length = 200;
    this.scheduleSave();
    return { ok: true, report: rep };
  }

  getFriendsSnapshot(user, onlineUserIds) {
    const friends = (user.friends || [])
      .map((id) => this.data.users[id])
      .filter(Boolean)
      .map((u) => ({ ...this.getPublicProfile(u), online: onlineUserIds.has(u.id) }));
    const incoming = (user.incomingRequests || []).map((r) => {
      const u = this.data.users[r.fromId];
      return { fromId: r.fromId, fromName: u ? u.username : r.fromName, at: r.at, online: onlineUserIds.has(r.fromId) };
    });
    const recent = (user.recentlyPlayed || [])
      .map((r) => {
        const u = this.data.users[r.userId];
        if (!u) return null;
        return { ...this.getPublicProfile(u), at: r.at, online: onlineUserIds.has(u.id), isFriend: user.friends.includes(u.id) };
      })
      .filter(Boolean);
    return { friends, incoming, recent };
  }

  // ==================== 9 LEADERBOARDS ====================

  getLeaderboard(category = 'global') {
    const wk = getWeekKey();
    const mk = getMonthKey();
    const all = Object.values(this.data.users).filter((u) => u.status !== 'banned');
    all.forEach((u) => this.refreshPeriodCounters(u));

    let metricFn = (u) => u.trophies || 0;
    let label = 'Trophies';
    switch (category) {
      case 'weekly':
        metricFn = (u) => (u.stats.weeklyKey === wk ? u.stats.weeklyXp || 0 : 0);
        label = 'Weekly XP';
        break;
      case 'monthly':
        metricFn = (u) => (u.stats.monthlyKey === mk ? u.stats.monthlyXp || 0 : 0);
        label = 'Monthly XP';
        break;
      case 'most_wins':
        metricFn = (u) => u.stats.wins || 0;
        label = 'Wins';
        break;
      case 'streak':
        metricFn = (u) => u.stats.bestStreak || 0;
        label = 'Best Streak';
        break;
      case 'xp':
        metricFn = (u) => u.totalXp || 0;
        label = 'Total XP';
        break;
      case 'liar':
        metricFn = (u) => u.stats.liarWins || 0;
        label = 'Liar Wins';
        break;
      case 'flip':
        metricFn = (u) => u.stats.flipWins || 0;
        label = 'Flip Wins';
        break;
      case 'active':
        metricFn = (u) => u.stats.matchesPlayed || 0;
        label = 'Matches';
        break;
      default:
        category = 'global';
        metricFn = (u) => u.trophies || 0;
        label = 'Trophies';
        break;
    }

    const rows = all
      .map((u) => {
        const lvl = computeLevelFromTotalXp(u.totalXp);
        return {
          id: u.id,
          username: u.username,
          level: lvl.level,
          rankName: lvl.rank.name,
          value: metricFn(u),
          wins: u.stats.wins || 0,
          matches: u.stats.matchesPlayed || 0,
          cosmetics: this.getCosmeticsForUser(u)
        };
      })
      .sort((a, b) => b.value - a.value || b.wins - a.wins)
      .slice(0, 30);

    return { category, label, rows };
  }

  // ==================== ADMIN CONTROLS ====================

  getAdminDashboard(onlineCount, activeRoomsCount) {
    const users = Object.values(this.data.users).map((u) => {
      const lvl = computeLevelFromTotalXp(u.totalXp);
      return {
        id: u.id,
        username: u.username,
        role: u.role,
        status: u.status,
        banUntil: u.banUntil,
        banReason: u.banReason,
        coins: u.coins,
        totalXp: u.totalXp,
        level: lvl.level,
        rank: lvl.rank.name,
        wins: u.stats.wins,
        matchesPlayed: u.stats.matchesPlayed,
        bestStreak: u.stats.bestStreak,
        lastLoginAt: u.lastLoginAt
      };
    });

    // Suspicious activity flags (e.g. abnormal win rate or rapid coin grants)
    const suspicious = users.filter((u) => u.matchesPlayed >= 5 && u.wins / u.matchesPlayed > 0.92);

    return {
      stats: {
        totalUsers: users.length,
        activeOnline: onlineCount,
        activeRooms: activeRoomsCount,
        totalMatches: this.data.meta.totalMatches || 0,
        openReports: this.data.reports.filter((r) => r.status === 'open').length,
        storageMode: this.storageMode
      },
      users: users.slice(0, 120),
      redeemCodes: Object.values(this.data.redeemCodes),
      rewards: this.data.rewards,
      missions: this.data.missions,
      storeItems: sortStoreItems(this.data.storeItems),
      events: this.data.events,
      announcements: this.data.announcements.slice(0, 15),
      reports: this.data.reports.slice(0, 50),
      transactions: this.data.transactions.slice(0, 80),
      audit: this.data.adminAudit.slice(0, 60),
      suspicious
    };
  }

  getSafeBackupSnapshot() {
    const sanitizedUsers = {};
    for (const [id, u] of Object.entries(this.data.users)) {
      const copy = { ...u };
      delete copy.passwordHash;
      sanitizedUsers[id] = copy;
    }
    return {
      exportedAt: new Date().toISOString(),
      meta: this.data.meta,
      users: sanitizedUsers,
      storeItems: this.data.storeItems,
      rewards: this.data.rewards,
      missions: this.data.missions,
      redeemCodes: this.data.redeemCodes,
      events: this.data.events,
      announcements: this.data.announcements,
      transactions: this.data.transactions
    };
  }
}

module.exports = { GameDB, makeShortId, sanitizeUsername };
