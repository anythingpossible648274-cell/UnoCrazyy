'use strict';

/**
 * UNO Royale — WebSocket handlers for Auth, Profile, Store, Inventory,
 * Rewards, Missions, Redeem Codes, Leaderboards, Friends/Social, and Admin Panel.
 */

const { makeShortId } = require('./db');
const { FREE_AVATARS, LEVEL_UNLOCKS, computeLevelFromTotalXp } = require('./progression');

function sanitizeGuestName(raw) {
  return String(raw || '').trim().replace(/[^\w\-]/g, '').slice(0, 18);
}

function buildGuestProfile(username, db) {
  const starterAvatar = FREE_AVATARS[Math.floor(Math.random() * FREE_AVATARS.length)].id;
  const starterAvatarItem = `avatar_${starterAvatar}`;
  const freeIds = (db.data.storeItems || []).filter((i) => i.free === true).map((i) => i.id);
  const lvlInfo = computeLevelFromTotalXp(0);
  const profile = {
    id: `GUEST_${Math.floor(1000 + Math.random() * 8999)}`,
    username,
    role: 'guest',
    isGuest: true,
    coins: 100,
    totalXp: 0,
    trophies: 0,
    ...lvlInfo,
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
      matchesPlayed: 0, wins: 0, losses: 0, currentStreak: 0, bestStreak: 0,
      classicWins: 0, flipWins: 0, liarWins: 0, teamWins: 0,
      dailyMatches: 0, dailyWins: 0, weeklyMatches: 0, weeklyWins: 0
    },
    matchHistory: [],
    transactions: [],
    rewards: [],
    missions: [],
    levelUnlocks: LEVEL_UNLOCKS
  };
  profile.cosmetics = db.getCosmeticsForUser(profile);
  return profile;
}

function handleAccountMessage({ msg, ws, meta, db, rooms, safeSend, getOnlineUserIds, sendToUser, broadcastGlobal, broadcastFriendsForUser, pushAccountUpdate, syncUserCosmeticsInRooms, broadcastRoomState }) {
  const getAuthUser = () => (meta.userId ? db.data.users[meta.userId] : null);
  const requireAuth = () => {
    const u = getAuthUser();
    if (!u) {
      safeSend(ws, { type: 'error', message: 'Please log in or sign up to use this feature.' });
      return null;
    }
    if (db.isUserBanned(u)) {
      meta.userId = null;
      meta.sessionToken = null;
      safeSend(ws, { type: 'auth_cleared', reason: 'Your account has been suspended or banned.' });
      return null;
    }
    return u;
  };
  const requireAdmin = () => {
    const u = requireAuth();
    if (!u) return null;
    if (u.role !== 'admin') {
      safeSend(ws, { type: 'error', message: 'Admin access required.' });
      return null;
    }
    return u;
  };

  switch (msg.type) {
    // ==================== AUTH ====================
    case 'auth_signup': {
      const res = db.signup(msg.username, msg.password);
      if (res.error) {
        safeSend(ws, { type: 'auth_error', message: res.error });
        return true;
      }
      meta.userId = res.user.id;
      meta.sessionToken = res.token;
      meta.isGuest = false;
      safeSend(ws, {
        type: 'auth_ok',
        token: res.token,
        isGuest: false,
        profile: db.getPrivateProfile(res.user),
        store: db.getStoreCatalog(),
        friends: db.getFriendsSnapshot(res.user, getOnlineUserIds())
      });
      return true;
    }

    case 'auth_login': {
      const res = db.login(msg.username, msg.password);
      if (res.error) {
        safeSend(ws, { type: 'auth_error', message: res.error });
        return true;
      }
      meta.userId = res.user.id;
      meta.sessionToken = res.token;
      meta.isGuest = false;
      safeSend(ws, {
        type: 'auth_ok',
        token: res.token,
        isGuest: false,
        profile: db.getPrivateProfile(res.user),
        store: db.getStoreCatalog(),
        friends: db.getFriendsSnapshot(res.user, getOnlineUserIds())
      });
      // Notify online friends
      for (const fid of res.user.friends || []) broadcastFriendsForUser(fid);
      return true;
    }

    case 'auth_restore': {
      const user = db.getUserBySession(msg.token);
      if (!user) {
        safeSend(ws, { type: 'auth_cleared' });
        return true;
      }
      meta.userId = user.id;
      meta.sessionToken = msg.token;
      meta.isGuest = false;
      safeSend(ws, {
        type: 'auth_ok',
        token: msg.token,
        isGuest: false,
        profile: db.getPrivateProfile(user),
        store: db.getStoreCatalog(),
        friends: db.getFriendsSnapshot(user, getOnlineUserIds())
      });
      for (const fid of user.friends || []) broadcastFriendsForUser(fid);
      return true;
    }

    case 'auth_guest': {
      let guestName = sanitizeGuestName(msg.username);
      if (!guestName) {
        // Generate random Player1..Player100 avoiding registered usernames
        for (let i = 0; i < 30; i++) {
          const candidate = `Player${Math.floor(1 + Math.random() * 100)}`;
          if (!db.data.usernameIndex[candidate.toLowerCase()]) {
            guestName = candidate;
            break;
          }
        }
        if (!guestName) guestName = `Player${Math.floor(101 + Math.random() * 899)}`;
      }
      if (guestName.length < 3) {
        safeSend(ws, { type: 'auth_error', form: 'guest', message: 'Username must be at least 3 characters.' });
        return true;
      }
      // Strictly block impersonating ANY registered account (including admin NaahNotMeDude)
      if (db.data.usernameIndex[guestName.toLowerCase()]) {
        safeSend(ws, { type: 'auth_error', form: 'guest', message: `"${guestName}" already exists — try another username!` });
        return true;
      }

      meta.userId = null;
      meta.sessionToken = null;
      meta.isGuest = true;
      meta.guestProfile = buildGuestProfile(guestName, db);
      safeSend(ws, {
        type: 'auth_guest_ok',
        token: null,
        isGuest: true,
        guestName,
        profile: meta.guestProfile,
        store: db.getStoreCatalog()
      });
      return true;
    }

    case 'guest_set_name': {
      if (!meta.isGuest || !meta.guestProfile) return true;
      const next = sanitizeGuestName(msg.username);
      if (next.length < 3) {
        safeSend(ws, { type: 'error', message: 'Username must be at least 3 characters.' });
        return true;
      }
      if (db.data.usernameIndex[next.toLowerCase()]) {
        safeSend(ws, { type: 'error', message: `"${next}" already exists — try another username!` });
        return true;
      }
      meta.guestProfile.username = next;
      safeSend(ws, { type: 'account_update', profile: meta.guestProfile });
      safeSend(ws, { type: 'toast', text: `Guest name set to ${next}` });
      return true;
    }

    case 'auth_logout': {
      const prevUser = getAuthUser();
      if (meta.sessionToken) db.logout(meta.sessionToken);
      meta.userId = null;
      meta.sessionToken = null;
      meta.isGuest = false;
      meta.guestProfile = null;
      safeSend(ws, { type: 'auth_cleared' });
      if (prevUser) {
        for (const fid of prevUser.friends || []) broadcastFriendsForUser(fid);
      }
      return true;
    }

    // ==================== PROFILE, STORE & INVENTORY ====================
    case 'get_profile': {
      if (meta.isGuest && meta.guestProfile) {
        safeSend(ws, {
          type: 'account_update',
          profile: meta.guestProfile,
          store: db.getStoreCatalog()
        });
        return true;
      }
      const user = requireAuth();
      if (!user) return true;
      safeSend(ws, {
        type: 'account_update',
        profile: db.getPrivateProfile(user),
        store: db.getStoreCatalog()
      });
      return true;
    }

    case 'get_store': {
      safeSend(ws, { type: 'store_catalog', store: db.getStoreCatalog() });
      return true;
    }

    case 'buy_item': {
      // Guest session-only purchase (not saved to DB)
      if (meta.isGuest && meta.guestProfile) {
        const gp = meta.guestProfile;
        const item = db.data.storeItems.find((i) => i.id === msg.itemId && i.active !== false);
        if (!item) {
          safeSend(ws, { type: 'error', message: 'Item not found.' });
          return true;
        }
        if (item.adminOnly) {
          safeSend(ws, { type: 'error', message: 'Admin required for this exclusive item.' });
          return true;
        }
        if (gp.inventory.includes(item.id) || item.free) {
          safeSend(ws, { type: 'error', message: 'You already own this item.' });
          return true;
        }
        if (item.unlockLevel && gp.level < item.unlockLevel) {
          safeSend(ws, { type: 'error', message: `Reach Level ${item.unlockLevel} to unlock this item.` });
          return true;
        }
        if (gp.coins < item.price) {
          safeSend(ws, { type: 'error', message: `Not enough coins (need ¢${item.price}).` });
          return true;
        }
        gp.coins -= item.price;
        gp.inventory.push(item.id);
        safeSend(ws, { type: 'toast', text: `Equipped-ready (Guest session): ${item.name}!` });
        safeSend(ws, { type: 'account_update', profile: gp });
        return true;
      }
      const user = requireAuth();
      if (!user) return true;
      const res = db.buyItem(user, msg.itemId);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, {
        type: 'toast',
        text: res.unlockedFree ? `Unlocked ${res.item.name}!` : `Purchased ${res.item.name}!`
      });
      pushAccountUpdate(user.id);
      return true;
    }

    case 'equip_item': {
      if (meta.isGuest && meta.guestProfile) {
        const gp = meta.guestProfile;
        const item = db.data.storeItems.find((i) => i.id === msg.itemId && i.active !== false);
        if (!item) {
          safeSend(ws, { type: 'error', message: 'Item not found.' });
          return true;
        }
        if (item.adminOnly) {
          safeSend(ws, { type: 'error', message: 'Admin required for this exclusive item.' });
          return true;
        }
        if (!gp.inventory.includes(item.id) && !item.free) {
          safeSend(ws, { type: 'error', message: 'Purchase or unlock this item first.' });
          return true;
        }
        const slotMap = { avatar: 'avatar', frame: 'frame', card_skin: 'cardSkin', lobby_theme: 'lobbyTheme', entrance_fx: 'entranceFx', title: 'title' };
        const slot = slotMap[item.category];
        if (!slot) return true;
        gp.equipped[slot] = item.id;
        gp.cosmetics = db.getCosmeticsForUser(gp);
        if (meta.roomCode && rooms.has(meta.roomCode)) {
          const room = rooms.get(meta.roomCode);
          const p = room.getPlayer(meta.playerId);
          if (p) {
            p.avatar = db.getAvatarKeyForUser(gp);
            p.cosmetics = gp.cosmetics;
            if (typeof broadcastRoomState === 'function') broadcastRoomState(room);
          }
        }
        safeSend(ws, { type: 'toast', text: `Equipped ${item.name}!` });
        safeSend(ws, { type: 'account_update', profile: gp });
        return true;
      }
      const user = requireAuth();
      if (!user) return true;
      const res = db.equipItem(user, msg.itemId);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      syncUserCosmeticsInRooms(user);
      safeSend(ws, { type: 'toast', text: `Equipped ${res.item.name}!` });
      pushAccountUpdate(user.id);
      return true;
    }

    // ==================== REWARDS, MISSIONS & REDEEM ====================
    case 'claim_reward': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.claimReward(user, msg.rewardId);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, {
        type: 'toast',
        text: `Claimed ${res.title}: +${res.coins} coins, +${res.xp} XP!`
      });
      if (res.xpRes && res.xpRes.leveledUp) {
        safeSend(ws, { type: 'level_up', level: res.xpRes.newLevel, unlocked: res.xpRes.unlocked });
      }
      pushAccountUpdate(user.id);
      return true;
    }

    case 'claim_mission': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.claimMission(user, msg.missionId);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, {
        type: 'toast',
        text: `Mission complete: +${res.coins} coins, +${res.xp} XP!`
      });
      if (res.xpRes && res.xpRes.leveledUp) {
        safeSend(ws, { type: 'level_up', level: res.xpRes.newLevel, unlocked: res.xpRes.unlocked });
      }
      pushAccountUpdate(user.id);
      return true;
    }

    case 'redeem_code': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.redeemCode(user, msg.code);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, {
        type: 'toast',
        text: `Code ${res.code} redeemed! +${res.coins} coins${res.xp ? `, +${res.xp} XP` : ''}!`
      });
      if (res.xpRes && res.xpRes.leveledUp) {
        safeSend(ws, { type: 'level_up', level: res.xpRes.newLevel, unlocked: res.xpRes.unlocked });
      }
      pushAccountUpdate(user.id);
      return true;
    }

    // ==================== LEADERBOARDS ====================
    case 'get_leaderboard': {
      safeSend(ws, {
        type: 'leaderboard_data',
        ...db.getLeaderboard(msg.category || 'global')
      });
      return true;
    }

    // ==================== FRIENDS & SOCIAL ====================
    case 'get_friends': {
      const user = requireAuth();
      if (!user) return true;
      safeSend(ws, {
        type: 'friends_data',
        ...db.getFriendsSnapshot(user, getOnlineUserIds())
      });
      return true;
    }

    case 'search_players': {
      const user = requireAuth();
      if (!user) return true;
      safeSend(ws, {
        type: 'search_results',
        results: db.searchUsers(msg.query, user.id)
      });
      return true;
    }

    case 'friend_request': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.sendFriendRequest(user, msg.target);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, { type: 'toast', text: `Friend request sent to ${res.target.username}!` });
      sendToUser(res.target.id, {
        type: 'friend_request_received',
        fromId: user.id,
        fromName: user.username
      });
      broadcastFriendsForUser(res.target.id);
      broadcastFriendsForUser(user.id);
      return true;
    }

    case 'friend_respond': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.respondFriendRequest(user, msg.fromId, Boolean(msg.accept));
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, {
        type: 'toast',
        text: res.accept ? `You are now friends with ${res.other ? res.other.username : 'player'}!` : 'Friend request rejected.'
      });
      broadcastFriendsForUser(user.id);
      if (res.other) {
        broadcastFriendsForUser(res.other.id);
        if (res.accept) {
          sendToUser(res.other.id, {
            type: 'toast',
            text: `${user.username} accepted your friend request!`
          });
        }
      }
      return true;
    }

    case 'friend_remove': {
      const user = requireAuth();
      if (!user) return true;
      db.removeFriend(user, msg.friendId);
      safeSend(ws, { type: 'toast', text: 'Friend removed.' });
      broadcastFriendsForUser(user.id);
      broadcastFriendsForUser(msg.friendId);
      return true;
    }

    case 'block_player': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.blockUser(user, msg.targetId);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, { type: 'toast', text: 'Player blocked.' });
      broadcastFriendsForUser(user.id);
      pushAccountUpdate(user.id);
      return true;
    }

    case 'report_player': {
      const user = requireAuth();
      if (!user) return true;
      const res = db.reportUser(user, msg.targetId, msg.reason);
      if (res.error) {
        safeSend(ws, { type: 'error', message: res.error });
        return true;
      }
      safeSend(ws, { type: 'toast', text: 'Report submitted to admins. Thank you!' });
      return true;
    }

    case 'invite_friend': {
      const user = requireAuth();
      if (!user) return true;
      if (!meta.roomCode || !rooms.has(meta.roomCode)) {
        safeSend(ws, { type: 'error', message: 'Create or join a room first to invite friends.' });
        return true;
      }
      const friendId = msg.friendId;
      const room = rooms.get(meta.roomCode);
      const sent = sendToUser(friendId, {
        type: 'room_invite',
        fromName: user.username,
        fromId: user.id,
        roomCode: room.code,
        mode: room.settings.mode,
        teamFormat: room.settings.teamFormat
      });
      if (!sent) {
        safeSend(ws, { type: 'error', message: 'Friend is currently offline.' });
        return true;
      }
      safeSend(ws, { type: 'toast', text: 'Match invite sent!' });
      return true;
    }

    // ==================== ADMIN PANEL ====================
    case 'admin_dashboard': {
      if (!requireAdmin()) return true;
      safeSend(ws, {
        type: 'admin_data',
        ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size)
      });
      return true;
    }

    case 'admin_set_status': {
      const admin = requireAdmin();
      if (!admin) return true;
      const target = db.data.users[msg.targetId];
      if (!target) {
        safeSend(ws, { type: 'error', message: 'User not found.' });
        return true;
      }
      if (target.role === 'admin') {
        safeSend(ws, { type: 'error', message: 'Cannot ban/suspend an admin.' });
        return true;
      }
      target.status = ['active', 'suspended', 'banned'].includes(msg.status) ? msg.status : 'active';
      target.banReason = String(msg.reason || '').slice(0, 140);
      target.banUntil = target.status === 'suspended' ? Date.now() + (Number(msg.hours || 24) * 3600 * 1000) : null;
      db.logAdminAudit(admin.username, `set_status:${target.status}`, target.username, target.banReason);
      db.scheduleSave();
      if (target.status !== 'active') {
        sendToUser(target.id, { type: 'auth_cleared', reason: `Account ${target.status}${target.banReason ? ': ' + target.banReason : '.'}` });
      }
      safeSend(ws, { type: 'toast', text: `${target.username} set to ${target.status.toUpperCase()}.` });
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_adjust_coins': {
      const admin = requireAdmin();
      if (!admin) return true;
      const target = msg.targetSelf ? admin : db.findUserByIdOrName(msg.targetId || msg.target);
      if (!target) {
        safeSend(ws, { type: 'error', message: 'User not found.' });
        return true;
      }
      const amt = Math.round(Number(msg.amount) || 0);
      if (!amt) {
        safeSend(ws, { type: 'error', message: 'Enter a non-zero amount.' });
        return true;
      }
      const reason = String(msg.reason || (msg.targetSelf ? 'Admin self grant' : 'Admin adjustment')).slice(0, 120);
      db.grantCoins(target, amt, 'admin_adjust', reason, admin.username, true);
      db.logAdminAudit(admin.username, 'adjust_coins', target.username, `${amt > 0 ? '+' : ''}${amt} (${reason})`);
      pushAccountUpdate(target.id);
      if (!msg.targetSelf) {
        sendToUser(target.id, { type: 'toast', text: `Admin updated your balance: ${amt > 0 ? '+' : ''}${amt} coins.` });
      }
      safeSend(ws, { type: 'toast', text: `Updated ${target.username}: ${amt > 0 ? '+' : ''}${amt} coins.` });
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_create_code': {
      const admin = requireAdmin();
      if (!admin) return true;
      let code = String(msg.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
      if (!code) {
        code = `UNO-${makeShortId('C').slice(1, 7)}`;
      }
      if (code.length < 3) {
        safeSend(ws, { type: 'error', message: 'Code must be at least 3 characters.' });
        return true;
      }
      const coins = Math.max(0, Math.round(Number(msg.coins) || 100));
      const xp = Math.max(0, Math.round(Number(msg.xp) || 0));
      const maxUses = Math.max(0, Math.round(Number(msg.maxUses) || 50));
      db.data.redeemCodes[code] = {
        code, coins, xp, maxUses, usedCount: 0, usedBy: [], active: true, createdAt: Date.now(), createdBy: admin.username
      };
      db.logAdminAudit(admin.username, 'create_code', code, `+${coins} coins, +${xp} XP (max ${maxUses})`);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Created redeem code ${code}!` });
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_toggle_code': {
      const admin = requireAdmin();
      if (!admin) return true;
      const entry = db.data.redeemCodes[String(msg.code || '').toUpperCase()];
      if (!entry) return true;
      entry.active = !entry.active;
      db.logAdminAudit(admin.username, entry.active ? 'enable_code' : 'disable_code', entry.code, '');
      db.scheduleSave();
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_delete_code': {
      const admin = requireAdmin();
      if (!admin) return true;
      const code = String(msg.code || '').toUpperCase();
      if (db.data.redeemCodes[code]) {
        delete db.data.redeemCodes[code];
        db.logAdminAudit(admin.username, 'delete_code', code, 'Removed redeem code');
        db.scheduleSave();
        safeSend(ws, { type: 'toast', text: `Deleted code ${code}.` });
      }
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_save_store_item': {
      const admin = requireAdmin();
      if (!admin) return true;
      const src = msg.item && typeof msg.item === 'object' ? msg.item : msg;
      const price = Math.max(0, Math.round(Number(src.price) || 0));
      const existing = src.id ? db.data.storeItems.find((i) => i.id === src.id) : null;
      if (existing) {
        if (src.name) existing.name = String(src.name).trim().slice(0, 32);
        existing.price = price;
        if (typeof src.active === 'boolean') existing.active = src.active;
        db.logAdminAudit(admin.username, 'update_store_price', existing.name, `Price set to ${price} coins`);
        db.scheduleSave();
        safeSend(ws, { type: 'toast', text: `Updated ${existing.name} price to ¢${price}!` });
        broadcastGlobal({ type: 'store_catalog', store: db.getStoreCatalog() });
        safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
        return true;
      }
      const name = String(src.name || '').trim().slice(0, 32);
      const rawCat = String(src.category || 'title');
      const catAlias = { cardSkin: 'card_skin', lobbyTheme: 'lobby_theme', entranceFx: 'entrance_fx' };
      const mappedCat = catAlias[rawCat] || rawCat;
      const category = ['card_skin', 'avatar', 'frame', 'lobby_theme', 'entrance_fx', 'emote', 'title'].includes(mappedCat) ? mappedCat : 'title';
      if (!name) {
        safeSend(ws, { type: 'error', message: 'Item name is required.' });
        return true;
      }
      db.data.storeItems.push({
        id: `${category}_${makeShortId('I').toLowerCase()}`,
        name,
        category,
        price,
        desc: String(src.desc || 'Custom store item.').slice(0, 100),
        titleText: category === 'title' ? name.toUpperCase() : undefined,
        avatarKey: category === 'avatar' ? 'star' : undefined,
        emote: category === 'emote' ? '🔥' : undefined,
        cssClass: category === 'frame' ? 'frame-emerald' : (category === 'card_skin' ? 'skin-neon' : (category === 'lobby_theme' ? 'theme-midnight' : '')),
        active: true
      });
      db.logAdminAudit(admin.username, 'save_store_item', name, `${category} @ ${price} coins`);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Saved store item: ${name}` });
      broadcastGlobal({ type: 'store_catalog', store: db.getStoreCatalog() });
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_delete_store_item': {
      const admin = requireAdmin();
      if (!admin) return true;
      const itemId = String(msg.itemId || msg.id || '');
      const protectedIds = new Set(['skin_classic', 'theme_emerald', 'frame_none', 'entrance_none', 'title_none', 'avatar_boy', 'avatar_admin_sovereign']);
      if (protectedIds.has(itemId)) {
        safeSend(ws, { type: 'error', message: 'Core default item cannot be deleted.' });
        return true;
      }
      const idx = db.data.storeItems.findIndex((i) => i.id === itemId);
      if (idx === -1) {
        safeSend(ws, { type: 'error', message: 'Store item not found.' });
        return true;
      }
      const removed = db.data.storeItems.splice(idx, 1)[0];
      // Clean references in user inventories/equipped slots
      for (const u of Object.values(db.data.users)) {
        u.inventory = (u.inventory || []).filter((id) => id !== itemId);
        if (u.equipped.avatar === itemId) u.equipped.avatar = 'avatar_boy';
        if (u.equipped.frame === itemId) u.equipped.frame = 'frame_none';
        if (u.equipped.cardSkin === itemId) u.equipped.cardSkin = 'skin_classic';
        if (u.equipped.lobbyTheme === itemId) u.equipped.lobbyTheme = 'theme_emerald';
        if (u.equipped.entranceFx === itemId) u.equipped.entranceFx = 'entrance_none';
        if (u.equipped.title === itemId) u.equipped.title = 'title_none';
      }
      db.logAdminAudit(admin.username, 'delete_store_item', removed.name, removed.id);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Deleted store item: ${removed.name}` });
      broadcastGlobal({ type: 'store_catalog', store: db.getStoreCatalog() });
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_save_event': {
      const admin = requireAdmin();
      if (!admin) return true;
      if (msg.toggleId) {
        const ev = db.data.events.find((e) => e.id === msg.toggleId);
        if (ev) {
          ev.active = !ev.active;
          db.logAdminAudit(admin.username, ev.active ? 'start_event' : 'end_event', ev.title, '');
        }
      } else if (msg.active === false) {
        for (const ev of db.data.events) ev.active = false;
        db.logAdminAudit(admin.username, 'end_all_events', 'all', 'Ended active events');
        safeSend(ws, { type: 'toast', text: 'All events ended.' });
      } else {
        const title = String(msg.title || msg.name || '').trim().slice(0, 48);
        if (!title) return true;
        const xpMult = Math.max(1, Math.min(5, Number(msg.xpMult != null ? msg.xpMult : msg.xpMultiplier) || 1));
        const coinMult = Math.max(1, Math.min(5, Number(msg.coinMult != null ? msg.coinMult : msg.coinMultiplier) || 1));
        db.data.events.unshift({
          id: makeShortId('EVT'),
          title,
          desc: String(msg.desc || 'Special bonus event!').slice(0, 120),
          xpMult,
          coinMult,
          active: true,
          createdAt: Date.now()
        });
        db.logAdminAudit(admin.username, 'create_event', title, `XP x${xpMult}, Coins x${coinMult}`);
        safeSend(ws, { type: 'toast', text: `Started event: ${title}!` });
      }
      db.scheduleSave();
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_delete_event': {
      const admin = requireAdmin();
      if (!admin) return true;
      const idx = db.data.events.findIndex((e) => e.id === msg.eventId);
      if (idx !== -1) {
        const removed = db.data.events.splice(idx, 1)[0];
        db.logAdminAudit(admin.username, 'delete_event', removed.title, removed.id);
        db.scheduleSave();
        safeSend(ws, { type: 'toast', text: `Deleted event: ${removed.title}` });
      }
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_announce': {
      const admin = requireAdmin();
      if (!admin) return true;
      const text = String(msg.text != null ? msg.text : (msg.message || '')).trim().slice(0, 180);
      if (!text) {
        db.data.announcements = [];
        db.logAdminAudit(admin.username, 'clear_announce', 'global', 'Cleared announcements');
        db.scheduleSave();
        broadcastGlobal({ type: 'announcement', announcement: null });
        safeSend(ws, { type: 'toast', text: 'Announcement cleared.' });
        safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
        return true;
      }
      const ann = { id: makeShortId('ANN'), text, message: text, by: admin.username, createdAt: Date.now(), at: Date.now() };
      db.data.announcements.unshift(ann);
      if (db.data.announcements.length > 20) db.data.announcements.length = 20;
      db.logAdminAudit(admin.username, 'announce', 'global', text);
      db.scheduleSave();
      broadcastGlobal({ type: 'announcement', announcement: ann });
      safeSend(ws, { type: 'toast', text: 'Announcement broadcasted!' });
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_resolve_report': {
      const admin = requireAdmin();
      if (!admin) return true;
      const rep = db.data.reports.find((r) => r.id === msg.reportId);
      if (rep) {
        rep.status = 'resolved';
        db.logAdminAudit(admin.username, 'resolve_report', rep.targetName, rep.reason);
        db.scheduleSave();
      }
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_save_reward': {
      const admin = requireAdmin();
      if (!admin) return true;
      const src = msg.reward && typeof msg.reward === 'object' ? msg.reward : msg;
      const title = String(src.title || src.name || '').trim().slice(0, 40);
      if (!title) {
        safeSend(ws, { type: 'error', message: 'Reward name is required.' });
        return true;
      }
      const existing = src.id ? db.data.rewards.find((r) => r.id === src.id) : null;
      if (existing) {
        existing.title = title;
        existing.coins = Math.max(0, Math.round(Number(src.coins) || 0));
        existing.xp = Math.max(0, Math.round(Number(src.xp) || 0));
        if (typeof src.active === 'boolean') existing.active = src.active;
      } else {
        const rType = (src.rewardType || src.type) === 'daily' ? 'daily' : 'onetime';
        db.data.rewards.push({
          id: `rw_${makeShortId('R').toLowerCase()}`,
          type: rType,
          metric: 'matchesPlayed',
          target: Math.max(1, Math.round(Number(src.target) || 1)),
          title,
          desc: String(src.desc || 'Special activity reward.').slice(0, 100),
          coins: Math.max(0, Math.round(Number(src.coins) || 50)),
          xp: Math.max(0, Math.round(Number(src.xp) || 25)),
          active: true
        });
      }
      db.logAdminAudit(admin.username, 'save_reward', title, `+${src.coins || 0}c`);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Saved reward: ${title}` });
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_delete_reward': {
      const admin = requireAdmin();
      if (!admin) return true;
      const rewardId = String(msg.rewardId || msg.id || '');
      const idx = db.data.rewards.findIndex((r) => r.id === rewardId);
      if (idx === -1) {
        safeSend(ws, { type: 'error', message: 'Reward not found.' });
        return true;
      }
      const removed = db.data.rewards.splice(idx, 1)[0];
      db.logAdminAudit(admin.username, 'delete_reward', removed.title, removed.id);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Deleted reward: ${removed.title}` });
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_save_mission': {
      const admin = requireAdmin();
      if (!admin) return true;
      const src = msg.mission && typeof msg.mission === 'object' ? msg.mission : msg;
      const title = String(src.title || src.name || '').trim().slice(0, 40);
      if (!title) {
        safeSend(ws, { type: 'error', message: 'Mission name is required.' });
        return true;
      }
      const period = src.period === 'weekly' ? 'weekly' : 'daily';
      const metric = period === 'weekly' ? (src.metric === 'wins' ? 'weeklyWins' : 'weeklyMatches') : (src.metric === 'wins' ? 'dailyWins' : 'dailyMatches');
      db.data.missions.push({
        id: `m_${makeShortId('MS').toLowerCase()}`,
        period,
        metric,
        target: Math.max(1, Math.round(Number(src.target) || 2)),
        title,
        desc: `${period === 'weekly' ? 'Weekly' : 'Daily'}: reach ${src.target || 2}.`,
        coins: Math.max(0, Math.round(Number(src.coins) || 60)),
        xp: Math.max(0, Math.round(Number(src.xp) || 80)),
        active: true
      });
      db.logAdminAudit(admin.username, 'save_mission', title, `${period} +${src.coins || 60}c`);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Added mission: ${title}` });
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    case 'admin_delete_mission': {
      const admin = requireAdmin();
      if (!admin) return true;
      const missionId = String(msg.missionId || msg.id || '');
      const idx = db.data.missions.findIndex((m) => m.id === missionId);
      if (idx === -1) {
        safeSend(ws, { type: 'error', message: 'Mission not found.' });
        return true;
      }
      const removed = db.data.missions.splice(idx, 1)[0];
      db.logAdminAudit(admin.username, 'delete_mission', removed.title, removed.id);
      db.scheduleSave();
      safeSend(ws, { type: 'toast', text: `Deleted mission: ${removed.title}` });
      for (const uid of getOnlineUserIds()) pushAccountUpdate(uid);
      safeSend(ws, { type: 'admin_data', ...db.getAdminDashboard(getOnlineUserIds().size, rooms.size) });
      return true;
    }

    default:
      return false;
  }
}

module.exports = { handleAccountMessage };
