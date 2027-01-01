'use strict';

/**
 * UNO Royale — Progression, Slow XP Curve, Rank Tiers, Level Unlocks,
 * Default Crazyy Store Catalog, Activity Rewards & Missions.
 */

const FREE_AVATARS = [
  { id: 'boy', name: 'Boy', category: 'avatar', price: 0, free: true },
  { id: 'girl', name: 'Girl', category: 'avatar', price: 0, free: true },
  { id: 'man', name: 'Man', category: 'avatar', price: 0, free: true },
  { id: 'woman', name: 'Woman', category: 'avatar', price: 0, free: true },
  { id: 'cat', name: 'Cool Cat', category: 'avatar', price: 0, free: true }
];

const RANK_TIERS = [
  { min: 1, max: 5, name: 'Rookie', color: '#94a3b8' },
  { min: 6, max: 10, name: 'Beginner', color: '#34d399' },
  { min: 11, max: 20, name: 'Skilled', color: '#38bdf8' },
  { min: 21, max: 30, name: 'Expert', color: '#a78bfa' },
  { min: 31, max: 40, name: 'Master', color: '#fb923c' },
  { min: 41, max: 50, name: 'Champion', color: '#facc15' },
  { min: 51, max: 9999, name: 'Legend', color: '#f472b6' }
];

// XP required to advance FROM level L to L+1
const EARLY_XP_TABLE = {
  1: 50,
  2: 100,
  3: 200,
  4: 400,
  5: 800,
  6: 1500,
  7: 2500,
  8: 4000,
  9: 6000,
  10: 10000
};

function xpRequiredForLevel(level) {
  const L = Math.max(1, Math.floor(level || 1));
  if (EARLY_XP_TABLE[L]) return EARLY_XP_TABLE[L];
  if (L <= 20) return 12000 + (L - 11) * 2000;      // 12,000 -> 30,000
  if (L <= 30) return 34000 + (L - 21) * 4000;      // 34,000 -> 70,000
  if (L <= 40) return 76000 + (L - 31) * 6000;      // 76,000 -> 130,000
  if (L <= 50) return 140000 + (L - 41) * 8000;     // 140,000 -> 212,000
  return 225000 + (L - 51) * 15000;                 // 51+ endless legend grind
}

function computeLevelFromTotalXp(totalXp) {
  let xp = Math.max(0, Math.floor(totalXp || 0));
  let level = 1;
  while (level < 500) {
    const req = xpRequiredForLevel(level);
    if (xp < req) {
      return {
        level,
        currentXp: xp,
        nextLevelXp: req,
        progressPct: Math.max(0, Math.min(100, Math.round((xp / req) * 100))),
        totalXp: Math.max(0, Math.floor(totalXp || 0)),
        rank: getRankForLevel(level)
      };
    }
    xp -= req;
    level++;
  }
  return {
    level: 500,
    currentXp: xp,
    nextLevelXp: xpRequiredForLevel(500),
    progressPct: 100,
    totalXp: Math.max(0, Math.floor(totalXp || 0)),
    rank: getRankForLevel(500)
  };
}

function getRankForLevel(level) {
  const L = Math.max(1, Math.floor(level || 1));
  return RANK_TIERS.find((t) => L >= t.min && L <= t.max) || RANK_TIERS[RANK_TIERS.length - 1];
}

const LEVEL_UNLOCKS = [
  { level: 5, itemId: 'avatar_rookie_star', name: 'Rookie Star Avatar', category: 'avatar' },
  { level: 10, itemId: 'skin_aurora_back', name: 'Aurora Card Back', category: 'card_skin' },
  { level: 20, itemId: 'frame_gold_lv20', name: 'Gold Champion Frame', category: 'frame' },
  { level: 30, itemId: 'emote_crown_lv30', name: 'Royal Crown Emote', category: 'emote' },
  { level: 50, itemId: 'title_legend_lv50', name: 'LEGEND', category: 'title' }
];

const DEFAULT_STORE_ITEMS = [
  // Card Skins (300 - 2,000 coins)
  { id: 'skin_classic', name: 'Classic Royal', category: 'card_skin', price: 0, free: true, desc: 'Standard glossy UNO Royale card design.', cssClass: '' },
  { id: 'skin_neon_cyber', name: 'Neon Cyber', category: 'card_skin', price: 450, desc: 'Glowing cyber borders on every card.', cssClass: 'skin-neon' },
  { id: 'skin_royal_gold', name: 'Royal Gold', category: 'card_skin', price: 950, desc: 'Brushed gold trim & velvet sheen.', cssClass: 'skin-gold' },
  { id: 'skin_obsidian', name: 'Obsidian Frost', category: 'card_skin', price: 1400, desc: 'Dark matte edges with icy silver shine.', cssClass: 'skin-obsidian' },
  { id: 'skin_aurora_back', name: 'Aurora Card Back', category: 'card_skin', price: 2000, unlockLevel: 10, desc: 'Shimmering northern lights card deck (Free at Lv 10).', cssClass: 'skin-aurora' },

  // Avatars (200 - 1,500 coins)
  { id: 'avatar_boy', name: 'Boy', category: 'avatar', price: 0, free: true, avatarKey: 'boy', desc: 'Free starter cartoon avatar.' },
  { id: 'avatar_girl', name: 'Girl', category: 'avatar', price: 0, free: true, avatarKey: 'girl', desc: 'Free starter cartoon avatar.' },
  { id: 'avatar_man', name: 'Man', category: 'avatar', price: 0, free: true, avatarKey: 'man', desc: 'Free starter cartoon avatar.' },
  { id: 'avatar_woman', name: 'Woman', category: 'avatar', price: 0, free: true, avatarKey: 'woman', desc: 'Free starter cartoon avatar.' },
  { id: 'avatar_cat', name: 'Cool Cat', category: 'avatar', price: 0, free: true, avatarKey: 'cat', desc: 'Free starter cartoon avatar.' },
  { id: 'avatar_rookie_star', name: 'Rookie Star', category: 'avatar', price: 350, unlockLevel: 5, avatarKey: 'star', desc: 'Unlocked free at Level 5!' },
  { id: 'avatar_flame_ace', name: 'Blaze Ace', category: 'avatar', price: 650, avatarKey: 'flame', desc: 'Fiery cartoon badge for bold players.' },
  { id: 'avatar_bolt_pro', name: 'Volt Striker', category: 'avatar', price: 900, avatarKey: 'bolt', desc: 'Electric lightning avatar.' },
  { id: 'avatar_diamond_vip', name: 'Diamond Ace', category: 'avatar', price: 1500, avatarKey: 'diamond', desc: 'Luxury faceted diamond crest.' },

  // Profile Frames (500 - 2,000 coins)
  { id: 'frame_none', name: 'Clean Ring', category: 'frame', price: 0, free: true, cssClass: '' },
  { id: 'frame_emerald', name: 'Emerald Pulse', category: 'frame', price: 500, cssClass: 'frame-emerald', desc: 'Soft glowing emerald border.' },
  { id: 'frame_frost', name: 'Arctic Halo', category: 'frame', price: 900, cssClass: 'frame-frost', desc: 'Crisp icy cyan glow frame.' },
  { id: 'frame_crimson', name: 'Inferno Rim', category: 'frame', price: 1350, cssClass: 'frame-crimson', desc: 'Animated fiery red-orange aura.' },
  { id: 'frame_gold_lv20', name: 'Gold Champion Frame', category: 'frame', price: 2000, unlockLevel: 20, cssClass: 'frame-gold', desc: 'Gleaming gold frame (Free at Lv 20).' },

  // Lobby Themes (1,000 - 3,000 coins)
  { id: 'theme_emerald', name: 'Emerald Lounge', category: 'lobby_theme', price: 0, free: true, cssClass: '', desc: 'Default classic emerald felt table.' },
  { id: 'theme_midnight', name: 'Midnight Sapphire', category: 'lobby_theme', price: 1200, cssClass: 'theme-midnight', desc: 'Deep royal blue night table.' },
  { id: 'theme_ruby', name: 'Ruby Casino', category: 'lobby_theme', price: 1900, cssClass: 'theme-ruby', desc: 'Warm crimson velvet lounge.' },
  { id: 'theme_cosmic', name: 'Cosmic Velvet', category: 'lobby_theme', price: 2800, cssClass: 'theme-cosmic', desc: 'Rich violet starlit table.' },

  // Animated Entrance Effects
  { id: 'entrance_none', name: 'Standard Entry', category: 'entrance_fx', price: 0, free: true, desc: 'Normal seat arrival.' },
  { id: 'entrance_spark', name: 'Golden Spark Burst', category: 'entrance_fx', price: 700, desc: 'Shining burst stamp when you enter a table.' },
  { id: 'entrance_shockwave', name: 'Royal Shockwave', category: 'entrance_fx', price: 1400, desc: 'Dramatic glowing wave entrance when joining!' },

  // Emotes & Titles (Level unlocks + earnable)
  { id: 'emote_crown_lv30', name: 'Royal Crown Emote', category: 'emote', price: 1200, unlockLevel: 30, emote: '👑', desc: 'Exclusive 👑 emote (Free at Lv 30).' },
  { id: 'title_none', name: 'No Title', category: 'title', price: 0, free: true, titleText: '' },
  { id: 'title_rookie', name: 'Card Shark', category: 'title', price: 400, titleText: 'CARD SHARK', desc: 'Show off under your name.' },
  { id: 'title_bluffer', name: 'Master Bluffer', category: 'title', price: 750, titleText: 'BLUFFER', desc: 'Made for Liar mode legends.' },
  { id: 'title_skill_issue', name: 'Skill Issue', category: 'title', price: 500, titleText: 'SKILL ISSUE', desc: 'Blame the cards, not the player.' },
  { id: 'title_innocent_face', name: 'Innocent Face', category: 'title', price: 550, titleText: 'INNOCENT FACE', desc: 'Totally not holding a +4.' },
  { id: 'title_trust_issues', name: 'Trust Issues', category: 'title', price: 650, titleText: 'TRUST ISSUES', desc: 'Never believe a Liar claim.' },
  { id: 'title_terimeekii', name: 'TeriMeeKii', category: 'title', price: 800, titleText: 'TERIMEEKII', desc: 'Signature meme title.' },
  { id: 'title_legend_lv50', name: 'LEGEND', category: 'title', price: 0, unlockLevel: 50, titleText: 'LEGEND', desc: 'Exclusive prestige title (Unlocked at Lv 50).' }
];

const DEFAULT_REWARDS = [
  { id: 'daily_login', type: 'daily', title: 'Daily Login Bonus', desc: 'Log in once every day to claim free coins & XP.', coins: 50, xp: 20, active: true },
  { id: 'task_first_match', type: 'onetime', metric: 'matchesPlayed', target: 1, title: 'First Match Complete', desc: 'Finish your very first match.', coins: 25, xp: 100, active: true },
  { id: 'task_first_win', type: 'onetime', metric: 'wins', target: 1, title: 'First Victory', desc: 'Win a match for the first time.', coins: 100, xp: 150, active: true },
  { id: 'task_5_matches', type: 'onetime', metric: 'matchesPlayed', target: 5, title: 'Play 5 Matches', desc: 'Complete 5 full matches in any mode.', coins: 150, xp: 200, active: true },
  { id: 'task_3_streak', type: 'onetime', metric: 'bestStreak', target: 3, title: '3 Win Streak', desc: 'Win 3 matches consecutively.', coins: 200, xp: 300, active: true }
];

const DEFAULT_MISSIONS = [
  { id: 'm_daily_play2', period: 'daily', metric: 'dailyMatches', target: 2, title: 'Daily Warmup', desc: 'Play 2 matches today.', coins: 40, xp: 60, active: true },
  { id: 'm_daily_win1', period: 'daily', metric: 'dailyWins', target: 1, title: 'Daily Winner', desc: 'Win 1 match today.', coins: 65, xp: 90, active: true },
  { id: 'm_weekly_play10', period: 'weekly', metric: 'weeklyMatches', target: 10, title: 'Weekly Grinder', desc: 'Play 10 matches this week.', coins: 180, xp: 300, active: true },
  { id: 'm_weekly_win5', period: 'weekly', metric: 'weeklyWins', target: 5, title: 'Weekly Champion', desc: 'Win 5 matches this week.', coins: 260, xp: 450, active: true }
];

const XP_RULES = {
  matchComplete: 15,
  matchWinBonus: 35,
  secondPlaceBonus: 20,
  thirdPlaceBonus: 10,
  teamWinBonus: 40,
  streakBonusPerWin: 15,
  streakBonusCap: 60
};

module.exports = {
  FREE_AVATARS,
  RANK_TIERS,
  LEVEL_UNLOCKS,
  DEFAULT_STORE_ITEMS,
  DEFAULT_REWARDS,
  DEFAULT_MISSIONS,
  XP_RULES,
  xpRequiredForLevel,
  computeLevelFromTotalXp,
  getRankForLevel
};
