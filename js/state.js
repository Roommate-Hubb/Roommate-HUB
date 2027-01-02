/* ==========================================================================
   state.js - Quản lý trạng thái độc lập theo phòng, đồng bộ & LocalStorage an toàn
   ========================================================================== */

const MAX_AMOUNT_VND = 1000000000; // Giới hạn tối đa 1 tỷ VNĐ tránh vỡ hiển thị & thống kê
const MAX_CHAT_LENGTH = 1000;      // Giới hạn tối đa 1.000 ký tự mỗi tin nhắn
const ADMIN_LOGIN_LOGS_KEY = 'roommate_hub_admin_login_logs_v1';

let accounts = [];
let currentUser = null;
let state = null;
let pendingQrMemberId = null;

function isValidMoneyAmount(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT_VND;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `RM-${suffix}`;
}

function cleanupLegacyDemoStorage() {
  try {
    ['roommate_hub_state_v3', 'roommate_hub_accounts_v1', 'roommate_hub_session_v1'].forEach(k => {
      localStorage.removeItem(k);
    });
  } catch (e) {}
}

function createDefaultAccounts() {
  return [];
}

function loadAccounts() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return createDefaultAccounts();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : createDefaultAccounts();
  } catch (e) {
    return createDefaultAccounts();
  }
}

function saveAccounts(arr) {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(arr));
    return true;
  } catch (e) {
    showToast('Bộ nhớ trình duyệt đã đầy! Không thể lưu thông tin tài khoản.', 'error');
    return false;
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function saveSession(user) {
  try {
    if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else localStorage.removeItem(SESSION_KEY);
    return true;
  } catch (e) {
    return false;
  }
}

function loadRoomsMap() {
  try {
    const raw = localStorage.getItem(ROOMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    }
    // One-time migration from legacy single-room STORAGE_KEY
    const legacyRaw = localStorage.getItem(STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && Array.isArray(legacy.members)) {
        const code = (legacy.roomCode || generateRoomCode()).toUpperCase();
        legacy.roomCode = code;
        const map = { [code]: legacy };
        localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(map));
        return map;
      }
    }
  } catch (e) {}
  return {};
}

// quiet: máy chủ đã hoặc sẽ giữ dữ liệu này nên không báo "chưa được lưu", nơi gọi tự báo nếu cần
function saveRoomsMap(map, { quiet = false } = {}) {
  try {
    localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch (e) {
    if (quiet) return false;
    const isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
    showToast(
      isQuota
        ? 'Bộ nhớ trình duyệt đã đầy! Dữ liệu vừa nhập chưa được lưu — hãy xóa bớt ảnh nền hoặc ảnh QR cũ.'
        : 'Không thể lưu dữ liệu vào trình duyệt. Vui lòng thử lại.',
      'error'
    );
    return false;
  }
}

// Ảnh biên lai chỉ cần tới lúc duyệt xong. Giữ mãi thì bộ nhớ trình duyệt đầy dần rồi không lưu được gì nữa.
function dropSettledProofImages(room) {
  (room && Array.isArray(room.expenses) ? room.expenses : []).forEach(exp => {
    const proofs = exp && exp.paymentProofs && typeof exp.paymentProofs === 'object' ? exp.paymentProofs : {};
    Object.keys(proofs).forEach(pid => {
      const p = proofs[pid];
      if (!p || typeof p !== 'object' || !(p.proofImage || p.image)) return;
      if (p.status !== 'approved' && p.status !== 'reverted' && !(exp.paidMap && exp.paidMap[pid] === true)) return;
      p.proofImage = '';
      if (p.image) p.image = '';
    });
  });
}

function normalizeRoomState(parsed, ownerUser = null) {
  if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.expenses)) {
    return createDefaultState(ownerUser);
  }
  // Mã (id) được chèn thẳng vào thuộc tính HTML ở nhiều màn hình. Mã do app sinh ra không bao giờ có < > " ' &
  const dropUnsafeIds = arr => (Array.isArray(arr) ? arr.filter(x => !/[<>"'&]/.test(String((x && x.id) || ''))) : arr);
  ['members', 'expenses', 'quickNotes', 'trips', 'tasks', 'schedule', 'feedbacks', 'joinRequests'].forEach(k => {
    parsed[k] = dropUnsafeIds(parsed[k]);
  });
  (Array.isArray(parsed.trips) ? parsed.trips : []).forEach(tr => {
    if (!tr) return;
    tr.expenses = dropUnsafeIds(tr.expenses);
    tr.payments = dropUnsafeIds(tr.payments);
  });
  // Mã người tham gia khoản chi và số phần chia cũng được chèn vào trang: chỉ giữ mã sạch và giá trị là số
  // Tên trùng thuộc tính có sẵn của JavaScript ("constructor", "__proto__"...) làm các phép cộng tiền bị lỗi nên cũng bỏ
  const isSafeKey = v => !/[<>"'&]/.test(String(v ?? '')) && !(String(v ?? '') in {});
  const numbersOnly = obj => Object.fromEntries(Object.entries(obj).filter(
    ([k, v]) => isSafeKey(k) && (typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v))
  ));
  parsed.expenses = parsed.expenses.map(ex => {
    if (!ex || typeof ex !== 'object') return ex;
    const next = { ...ex };
    if (Array.isArray(ex.participants)) next.participants = ex.participants.filter(isSafeKey);
    ['splitWeights', 'customShares'].forEach(k => {
      if (ex[k] && typeof ex[k] === 'object') next[k] = numbersOnly(ex[k]);
    });
    return next;
  });
  if (!parsed.roomName) parsed.roomName = 'Phòng của tôi';
  if (!parsed.roomCode) parsed.roomCode = generateRoomCode();
  if (!parsed.ownerMemberId && Array.isArray(parsed.members) && parsed.members.length) {
    const ownerPh = parsed.feedbackAdmin && parsed.feedbackAdmin.ownerPhone ? normalizePhone(parsed.feedbackAdmin.ownerPhone) : '';
    const byPhone = ownerPh ? parsed.members.find(m => normalizePhone(m.phone) === ownerPh) : null;
    parsed.ownerMemberId = (byPhone || parsed.members[0]).id;
  }
  parsed.roomCode = String(parsed.roomCode).toUpperCase();
  if (!Number.isFinite(Number(parsed.version))) parsed.version = 0;
  parsed.paymentDueDay = Math.max(1, Math.min(28, Math.round(Number(parsed.paymentDueDay) || 5)));
  parsed.webhookUrl = (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL.trim() : '');
  if (!Array.isArray(parsed.quickNotes)) parsed.quickNotes = [];
  if (!Array.isArray(parsed.trips)) parsed.trips = [];
  if (!parsed.fundSubTab) parsed.fundSubTab = 'expenses';
  if (!parsed.activeTripId && parsed.trips.length) parsed.activeTripId = parsed.trips[0].id;
  if (!Array.isArray(parsed.roomChatMessages)) parsed.roomChatMessages = null;
  else parsed.roomChatMessages = parsed.roomChatMessages.filter(m => m && typeof m === 'object');
  if (!Array.isArray(parsed.feedbacks)) parsed.feedbacks = [];
  if (!parsed.feedbackAdmin || typeof parsed.feedbackAdmin !== 'object') {
    parsed.feedbackAdmin = { ownerPhone: '', ownerEmail: '', webhookUrl: '', pinHash: '' };
  }
  if (typeof FEEDBACK_OWNER_CONFIG !== 'undefined') {
    if (FEEDBACK_OWNER_CONFIG.webhookUrl && !parsed.feedbackAdmin.webhookUrl) {
      parsed.feedbackAdmin.webhookUrl = FEEDBACK_OWNER_CONFIG.webhookUrl.trim();
    }
  }
  if (!Array.isArray(parsed.history)) parsed.history = [];
  if (typeof parsed.deputyMemberId !== 'string') parsed.deputyMemberId = '';
  if (typeof parsed.requireJoinApproval !== 'boolean') parsed.requireJoinApproval = true;
  if (!Array.isArray(parsed.joinRequests)) parsed.joinRequests = [];
  if (parsed.deputyMemberId && (parsed.deputyMemberId === parsed.ownerMemberId || !parsed.members.some(m => m.id === parsed.deputyMemberId))) {
    parsed.deputyMemberId = '';
  }

  // Phòng hờ dữ liệu cũ thiếu trường gây sập app lúc mở (VD: Note/Expense thiếu date, participants, paidMap)
  const fallbackDate = typeof isoDate === 'function' ? isoDate(0) : new Date().toISOString().slice(0, 10);
  parsed.members = parsed.members
    .filter(m => m && typeof m === 'object')
    .map(m => ({
      ...m,
      id: m.id || generateUid('m'),
      name: String(m.name || 'Thành viên').trim() || 'Thành viên',
      phone: String(m.phone || ''),
      email: String(m.email || ''),
      busyDays: Array.isArray(m.busyDays) ? m.busyDays.map(Number).filter(d => d >= 0 && d <= 6) : [],
      qrImage: typeof m.qrImage === 'string' ? m.qrImage : ''
    }));

  parsed.expenses = parsed.expenses
    .filter(e => e && typeof e === 'object')
    .map(e => ({
      ...e,
      id: e.id || generateUid('e'),
      title: String(e.title || 'Khoản chi chung'),
      amount: Math.min(MAX_AMOUNT_VND, Math.max(0, Math.round(Number(e.amount) || 0))),
      category: String(e.category || 'Khác'),
      date: (typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(e.date)) ? e.date.slice(0, 10) : fallbackDate,
      participants: Array.isArray(e.participants) ? e.participants : [],
      paidMap: (e.paidMap && typeof e.paidMap === 'object') ? e.paidMap : {},
      paymentProofs: (e.paymentProofs && typeof e.paymentProofs === 'object') ? e.paymentProofs : {}
    }));
  dropSettledProofImages(parsed);

  parsed.quickNotes = parsed.quickNotes
    .filter(n => n && typeof n === 'object')
    .map(n => ({
      ...n,
      id: n.id || generateUid('n'),
      buyerId: n.buyerId || '',
      buyerName: String(n.buyerName || 'Thành viên'),
      item: String(n.item || 'Chi vặt'),
      amount: Math.min(MAX_AMOUNT_VND, Math.max(0, Math.round(Number(n.amount) || 0))),
      date: (typeof n.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(n.date)) ? n.date.slice(0, 10) : fallbackDate,
      raw: String(n.raw || '')
    }));

  parsed.trips = parsed.trips
    .filter(tr => tr && typeof tr === 'object')
    .map(tr => ({
      ...tr,
      id: tr.id || generateUid('tr'),
      name: String(tr.name || 'Chuyến đi'),
      people: Array.isArray(tr.people) ? tr.people.filter(p => typeof p === 'string' && p) : [],
      payments: Array.isArray(tr.payments) ? tr.payments.filter(x => x && typeof x === 'object') : tr.payments,
      expenses: Array.isArray(tr.expenses) ? tr.expenses.filter(x => x && typeof x === 'object').map(x => ({
        ...x,
        amount: Math.min(MAX_AMOUNT_VND, Math.max(0, Math.round(Number(x.amount) || 0))),
        date: (typeof x.date === 'string' && x.date) ? x.date : fallbackDate,
        participants: Array.isArray(x.participants) ? x.participants : []
      })) : []
    }));

  if (!Array.isArray(parsed.tasks) || !parsed.tasks.length) {
    parsed.tasks = [
      { id: 't1', name: 'Dọn phòng & đổ rác', weight: 1, daysOfWeek: [1, 3, 5] },
      { id: 't2', name: 'Rửa bát & lau bếp', weight: 2, daysOfWeek: [2, 4, 6] },
      { id: 't3', name: 'Lau nhà & cọ nhà vệ sinh', weight: 3, daysOfWeek: [0] }
    ];
  } else {
    parsed.tasks = parsed.tasks.filter(t => t && typeof t === 'object').map(t => ({
      ...t,
      id: t.id || generateUid('t'),
      name: String(t.name || 'Việc trực nhật'),
      weight: Number(t.weight) || 2,
      daysOfWeek: Array.isArray(t.daysOfWeek)
        ? Array.from(new Set(t.daysOfWeek.map(Number).filter(d => d >= 0 && d <= 6)))
        : [1, 2, 3, 4, 5, 6, 0]
    }));
  }

  if (!Array.isArray(parsed.schedule)) {
    parsed.schedule = parsed.members.length
      ? buildSmartSchedule(parsed.members, parsed.tasks, !!parsed.aiOptimized)
      : [];
  } else {
    parsed.schedule = parsed.schedule.filter(s => s && typeof s === 'object' && typeof s.date === 'string');
  }

  parsed.theme = { ...DEFAULT_THEME, ...(parsed.theme || {}) };
  return parsed;
}

function createDefaultState(ownerUser = null, forcedCode = '') {
  const members = ownerUser
    ? [{
        id: generateUid('m'),
        userId: ownerUser.id || normalizePhone(ownerUser.phone),
        name: ownerUser.name,
        phone: ownerUser.phone,
        email: ownerUser.email || '',
        busyDays: [],
        qrImage: ''
      }]
    : [];

  const tasks = [
    { id: 't1', name: 'Dọn phòng & đổ rác', weight: 1, daysOfWeek: [1, 3, 5] },
    { id: 't2', name: 'Rửa bát & lau bếp', weight: 2, daysOfWeek: [2, 4, 6] },
    { id: 't3', name: 'Lau nhà & cọ nhà vệ sinh', weight: 3, daysOfWeek: [0] }
  ];

  const schedule = members.length ? buildSmartSchedule(members, tasks, true) : [];

  return {
    roomName: 'Phòng của tôi',
    roomCode: (forcedCode || generateRoomCode()).toUpperCase(),
    version: 0,
    ownerMemberId: members[0] ? members[0].id : '',
    deputyMemberId: '',
    requireJoinApproval: true,
    joinRequests: [],
    monthlyBudget: 1500000,
    paymentDueDay: 5,
    webhookUrl: (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL.trim() : ''),
    members,
    tasks,
    expenses: [],
    quickNotes: [],
    trips: [],
    activeTripId: '',
    schedule,
    history: ownerUser
      ? [{ id: generateUid('h'), time: 'Vừa tạo', text: `${ownerUser.name} đã khởi tạo phòng mới.` }]
      : [],
    aiOptimized: true,
    activeTab: 'dashboard',
    fundSubTab: 'expenses',
    roomChatMessages: null,
    feedbacks: [],
    feedbackAdmin: {
      ownerPhone: ownerUser ? normalizePhone(ownerUser.phone) : '',
      ownerEmail: ownerUser ? (ownerUser.email || '') : '',
      webhookUrl: (typeof FEEDBACK_OWNER_CONFIG !== 'undefined' && FEEDBACK_OWNER_CONFIG.webhookUrl)
        ? FEEDBACK_OWNER_CONFIG.webhookUrl.trim()
        : '',
      pinHash: ''
    },
    theme: { ...DEFAULT_THEME }
  };
}

function loadStateForUser(user) {
  const rooms = loadRoomsMap();
  if (user) {
    const code = (user.roomCode || '').toUpperCase();
    if (code && rooms[code]) {
      return normalizeRoomState(rooms[code], user);
    }
    // Find any existing room that already contains this user by userId or phone
    const myPhone = normalizePhone(user.phone);
    for (const [rCode, roomData] of Object.entries(rooms)) {
      if (Array.isArray(roomData.members) && roomData.members.some(
        m => (user.id && m.userId === user.id) || (myPhone && normalizePhone(m.phone) === myPhone)
      )) {
        user.roomCode = rCode;
        const acc = accounts.find(a => (user.id && a.id === user.id) || normalizePhone(a.phone) === myPhone);
        if (acc) {
          acc.roomCode = rCode;
          saveAccounts(accounts);
        }
        saveSession(user);
        return normalizeRoomState(roomData, user);
      }
    }
    // Otherwise create an isolated brand-new room strictly for this user
    let newCode = generateRoomCode();
    while (rooms[newCode]) newCode = generateRoomCode();
    const fresh = createDefaultState(user, newCode);
    user.roomCode = fresh.roomCode;
    const acc = accounts.find(a => (user.id && a.id === user.id) || normalizePhone(a.phone) === myPhone);
    if (acc) {
      acc.roomCode = fresh.roomCode;
      saveAccounts(accounts);
    }
    saveSession(user);
    rooms[fresh.roomCode] = fresh;
    saveRoomsMap(rooms);
    return fresh;
  }

  // Not logged in yet: always return clean default state (never leak another room's theme/wallpaper)
  return createDefaultState(null);
}

function loadState() {
  return loadStateForUser(currentUser);
}

// Tài khoản đã có phòng nhưng máy này không còn bản lưu (bộ nhớ đầy hoặc bị xóa): phải tải từ máy chủ, không được tạo phòng trống
function isRoomOnlyOnServer(user) {
  const code = String((user && user.roomCode) || '').toUpperCase();
  return !!code && !loadRoomsMap()[code] && typeof getActiveAppsScriptUrl === 'function' && !!getActiveAppsScriptUrl();
}

// Tab đang xem là của riêng máy này, lưu khóa riêng để khỏi ghi lại cả phòng mỗi lần chuyển tab
const ACTIVE_TAB_KEY = 'rmh_active_tab_v1';
function rememberActiveTab(tab) {
  if (!state || !currentUser) return;
  try { localStorage.setItem(ACTIVE_TAB_KEY, `${state.roomCode}|${tab}`); } catch {}
}
function restoreActiveTab() {
  try {
    const [code, tab] = String(localStorage.getItem(ACTIVE_TAB_KEY) || '').split('|');
    if (state && tab && code === state.roomCode) state.activeTab = tab;
  } catch {}
}

let cloudSyncTimer = null;
// Cờ "còn thay đổi chưa gửi" lưu RIÊNG THEO NGƯỜI + PHÒNG: <khóa gốc>::<mã người>|<MÃ PHÒNG> (bản v60 trở về trước chỉ theo phòng)
const PENDING_SYNC_KEY = 'rmh_pending_cloud_sync_v1';
function getActiveRoomCodeForSync() {
  if (typeof state !== 'undefined' && state && state.roomCode) return String(state.roomCode).toUpperCase();
  if (typeof currentUser !== 'undefined' && currentUser && currentUser.roomCode) return String(currentUser.roomCode).toUpperCase();
  return '';
}
const pendingWhenFull = new Set(); // bộ nhớ máy đầy đến mức không ghi nổi cờ thì nhớ tạm ở đây tới khi đóng trang
function markCloudSyncPending(flag, scope = getPendingScopeKey()) {
  if (!scope) return;
  pendingWhenFull.delete(scope);
  try {
    const key = `${PENDING_SYNC_KEY}::${scope}`;
    if (flag) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    if (flag) pendingWhenFull.add(scope);
  }
}
function isCloudSyncFlagged(scope = getPendingScopeKey()) {
  if (!scope) return false;
  if (pendingWhenFull.has(scope)) return true;
  try {
    return localStorage.getItem(`${PENDING_SYNC_KEY}::${scope}`) === '1';
  } catch {
    return false;
  }
}
function hasPendingCloudSync() {
  ensurePendingScope();
  return isCloudSyncFlagged() || !!cloudSyncTimer || pendingDeletedIds.length > 0;
}
if (typeof window !== 'undefined' && !window.__rmhOnlineBound) {
  window.__rmhOnlineBound = true;
  window.addEventListener('online', () => {
    if (currentUser && hasPendingCloudSync()) flushCloudRoomSync();
  });
}

let cloudSyncInFlight = false;
let cloudSyncPendingAgain = false;
let cloudPullTimer = null;
let isApplyingCloudSync = false;
// Hai hàng chờ này lưu RIÊNG THEO NGƯỜI + PHÒNG: <khóa gốc>::<mã người>|<MÃ PHÒNG>
const PENDING_DIRTY_KEY = 'rmh_pending_dirty_v1';
const PENDING_DELETED_KEY = 'rmh_pending_deleted_v1';
function getPendingScopeKey() {
  const u = (typeof currentUser !== 'undefined' && currentUser)
    ? String(currentUser.id || (typeof normalizePhone === 'function' ? normalizePhone(currentUser.phone) : currentUser.phone) || '')
    : '';
  const rc = getActiveRoomCodeForSync();
  return u && rc ? `${u}|${rc}` : '';
}
function emptyPendingDirty() {
  return {
    fields: [],
    memberNames: [],
    memberQrs: [],
    memberBusy: [],
    taskIds: [],
    scheduleKeys: [],
    paidKeys: [],
    feedbackIds: [],
    paidSeen: {}, // "<khoản chi>|<người>" -> các mốc paidUpdatedAt máy này đã thấy hoặc tự ghi, để máy chủ biết bấm lúc còn bản cũ
    scheduleGen: false
  };
}
function copyPaidSeen(map) {
  const next = {};
  Object.entries(map && typeof map === 'object' ? map : {}).forEach(([k, v]) => {
    if (Array.isArray(v)) next[k] = v.map(Number).filter(Number.isFinite);
  });
  return next;
}
function loadPendingDirty(scope) {
  const base = emptyPendingDirty();
  if (!scope) return base;
  try {
    const parsed = JSON.parse(localStorage.getItem(`${PENDING_DIRTY_KEY}::${scope}`) || 'null');
    if (parsed && typeof parsed === 'object') {
      Object.keys(base).forEach(k => {
        if (k === 'scheduleGen') base.scheduleGen = !!parsed.scheduleGen;
        else if (k === 'paidSeen') base.paidSeen = copyPaidSeen(parsed.paidSeen);
        else if (Array.isArray(parsed[k])) base[k] = parsed[k].map(String).filter(Boolean).slice(-120);
      });
    }
    return base;
  } catch {
    return emptyPendingDirty();
  }
}
function loadPendingDeletedIds(scope) {
  if (!scope) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(`${PENDING_DELETED_KEY}::${scope}`) || 'null');
    return parsed && Array.isArray(parsed.ids) ? parsed.ids.map(String).filter(Boolean).slice(-60) : [];
  } catch {
    return [];
  }
}
function writePendingDeletedIds(scope, ids) {
  if (!scope) return;
  try {
    const key = `${PENDING_DELETED_KEY}::${scope}`;
    if (ids.length) localStorage.setItem(key, JSON.stringify({ ids: ids.slice(-60) }));
    else localStorage.removeItem(key);
  } catch {}
}
function writePendingDirty(scope, dirty) {
  if (!scope) return;
  try {
    const key = `${PENDING_DIRTY_KEY}::${scope}`;
    const hasAny = dirty.scheduleGen || Object.keys(dirty).some(k => Array.isArray(dirty[k]) && dirty[k].length > 0);
    if (hasAny) localStorage.setItem(key, JSON.stringify(dirty));
    else localStorage.removeItem(key);
  } catch {}
}
let pendingScope = '';            // hai biến dưới đây đang là của người + phòng nào
let pendingDeletedIds = [];
let pendingDirty = emptyPendingDirty();
let localStateSeq = 0;
const roomStateSeq = {};          // mã phòng -> lần sửa gần nhất của phòng đó trên máy này
function persistPendingDeletedIds() {
  writePendingDeletedIds(pendingScope, pendingDeletedIds);
}
function persistPendingDirty() {
  writePendingDirty(pendingScope, pendingDirty);
}
// Những người (trên máy này) có khóa loại `base` ở một phòng
function findScopesOfRoom(base, roomCode) {
  return Object.keys(localStorage)
    .filter(k => k.startsWith(`${base}::`) && k.endsWith(`|${roomCode}`))
    .map(k => k.slice(base.length + 2));
}
/**
 * Bản phòng trên máy dùng chung cho mọi tài khoản. Người trước đăng xuất khi còn thay đổi chưa gửi thì cất riêng bản của họ,
 * để người đang mở không gửi hộ và cũng không ghi đè mất. Họ đăng nhập lại ở máy này thì lấy ra gửi tiếp.
 */
const UNSENT_ROOM_KEY = 'rmh_unsent_room_v1';
function separateUnsentRoom(roomCode, { restoreMine = true } = {}) {
  const scope = getPendingScopeKey();
  const code = String(roomCode || '').toUpperCase();
  if (!scope || !code) return;
  const mine = `${scope.slice(0, scope.lastIndexOf('|'))}|${code}`;
  migrateLegacyPendingKeys(mine);
  try {
    const rooms = loadRoomsMap();
    const other = isCloudSyncFlagged(mine) ? '' : findScopesOfRoom(PENDING_SYNC_KEY, code)
      .find(s => s !== mine && !localStorage.getItem(`${UNSENT_ROOM_KEY}::${s}`));
    if (other && rooms[code]) {
      const room = rooms[code];
      delete rooms[code];
      saveRoomsMap(rooms, { quiet: true });
      try {
        localStorage.setItem(`${UNSENT_ROOM_KEY}::${other}`, JSON.stringify(room));
      } catch {
        // Máy đầy, không cất riêng được: gửi chung như bản cũ còn hơn mất dữ liệu của người trước
        rooms[code] = room;
        saveRoomsMap(rooms, { quiet: true });
        markCloudSyncPending(true, mine);
        return;
      }
    }
    const savedKey = `${UNSENT_ROOM_KEY}::${mine}`;
    const saved = restoreMine ? JSON.parse(localStorage.getItem(savedKey) || 'null') : null;
    if (saved) {
      if (isCloudSyncFlagged(mine)) {
        rooms[code] = saved;
        if (!saveRoomsMap(rooms, { quiet: true })) return;
      }
      localStorage.removeItem(savedKey);
    }
  } catch {}
}
// Chuyển một lần các khóa dùng chung của bản cũ sang khóa riêng
function migrateLegacyPendingKeys(scope) {
  try {
    const targets = [];
    [PENDING_DIRTY_KEY, PENDING_DELETED_KEY].forEach(base => {
      const raw = localStorage.getItem(base);
      if (!raw) return;
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch {}
      const target = (parsed && !Array.isArray(parsed) && parsed._scope) || scope;
      if (!target) return;
      const value = Array.isArray(parsed) ? { ids: parsed } : parsed;
      const key = `${base}::${target}`;
      if (value && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
      localStorage.removeItem(base);
      targets.push(String(target));
    });
    if (localStorage.getItem(PENDING_SYNC_KEY) === '1') {
      if (!targets.length && scope) targets.push(scope);
      if (targets.length) {
        targets.forEach(t => markCloudSyncPending(true, t));
        localStorage.removeItem(PENDING_SYNC_KEY);
      }
    }
    // Bản v60 trở về trước ghi cờ theo phòng: trả cờ về đúng người còn hàng chờ ở phòng đó, không có ai thì là của người đang mở
    const roomCode = scope ? scope.split('|').pop() : '';
    const roomKey = `${PENDING_SYNC_KEY}::${roomCode}`;
    if (roomCode && localStorage.getItem(roomKey) === '1') {
      const owners = [PENDING_DIRTY_KEY, PENDING_DELETED_KEY].flatMap(base => findScopesOfRoom(base, roomCode));
      (owners.length ? owners : [scope]).forEach(t => markCloudSyncPending(true, t));
      localStorage.removeItem(roomKey);
    }
  } catch {}
}
// Đổi người hoặc đổi phòng thì tự nạp đúng hàng chờ. Mọi hàm đọc/ghi hàng chờ đều gọi hàm này trước.
function ensurePendingScope() {
  const scope = getPendingScopeKey();
  if (scope !== pendingScope) reloadPendingSyncBuffersForScope();
}
// Bỏ hẳn hàng chờ của người + phòng đang mở (chỉ dùng khi đã bị xóa khỏi phòng đó)
function discardPendingForCurrentScope() {
  ensurePendingScope();
  markCloudSyncPending(false);
  pendingDirty = emptyPendingDirty();
  pendingDeletedIds = [];
  persistPendingDirty();
  persistPendingDeletedIds();
}
function reloadPendingSyncBuffersForScope() {
  const scope = getPendingScopeKey();
  migrateLegacyPendingKeys(scope);
  pendingScope = scope;
  pendingDirty = loadPendingDirty(scope);
  pendingDeletedIds = loadPendingDeletedIds(scope);
}
function markRoomDirty(category, key) {
  if (!category) return;
  ensurePendingScope();
  if (category === 'scheduleGen') {
    pendingDirty.scheduleGen = true;
    persistPendingDirty();
    return;
  }
  if (!Array.isArray(pendingDirty[category])) return;
  const s = String(key || '').trim();
  if (!s) return;
  if (!pendingDirty[category].includes(s)) {
    pendingDirty[category].push(s);
    if (pendingDirty[category].length > 120) pendingDirty[category] = pendingDirty[category].slice(-120);
    persistPendingDirty();
  }
}
function clonePendingDirty() {
  ensurePendingScope();
  return {
    fields: pendingDirty.fields.slice(),
    memberNames: pendingDirty.memberNames.slice(),
    memberQrs: pendingDirty.memberQrs.slice(),
    memberBusy: pendingDirty.memberBusy.slice(),
    taskIds: pendingDirty.taskIds.slice(),
    scheduleKeys: pendingDirty.scheduleKeys.slice(),
    paidKeys: pendingDirty.paidKeys.slice(),
    feedbackIds: pendingDirty.feedbackIds.slice(),
    paidSeen: copyPaidSeen(pendingDirty.paidSeen),
    scheduleGen: !!pendingDirty.scheduleGen
  };
}
function subtractPendingDirty(dirty, snapshot) {
  const next = Object.assign(emptyPendingDirty(), dirty);
  ['fields', 'memberNames', 'memberQrs', 'memberBusy', 'taskIds', 'scheduleKeys', 'paidKeys', 'feedbackIds'].forEach(k => {
    const sent = Array.isArray(snapshot[k]) ? snapshot[k] : [];
    next[k] = next[k].filter(x => !sent.includes(x));
  });
  next.paidSeen = copyPaidSeen(next.paidSeen);
  Object.keys(next.paidSeen).forEach(k => { if (!next.paidKeys.includes(k)) delete next.paidSeen[k]; });
  if (snapshot.scheduleGen) next.scheduleGen = false;
  return next;
}
function clearPendingDirty(snapshot) {
  ensurePendingScope();
  pendingDirty = snapshot ? subtractPendingDirty(pendingDirty, snapshot) : emptyPendingDirty();
  persistPendingDirty();
}
/**
 * Ghi mốc thời gian cho một thay đổi đóng tiền và trả về mốc đó. Gọi TRƯỚC khi sửa hay xóa biên lai.
 * Mốc mới luôn lớn hơn mốc cũ nên điện thoại chậm giờ vẫn hủy được thông báo chuyển khoản.
 */
function stampPaidChange(exp, pid) {
  if (!exp.paidUpdatedAt || typeof exp.paidUpdatedAt !== 'object') exp.paidUpdatedAt = {};
  const proof = exp.paymentProofs && exp.paymentProofs[pid];
  const seen = Number(exp.paidUpdatedAt[pid] || (proof && proof.updatedAt) || 0);
  const ts = Math.max(Date.now(), seen + 1);
  exp.paidUpdatedAt[pid] = ts;
  ensurePendingScope();
  const key = `${exp.id}|${pid}`;
  const list = pendingDirty.paidSeen[key];
  if (list) list.push(ts);
  // Cặp này còn chờ gửi từ bản web cũ (không có mốc): để máy chủ xử lý theo cách cũ
  else if (!pendingDirty.paidKeys.includes(key)) pendingDirty.paidSeen[key] = [seen, ts];
  markRoomDirty('paidKeys', key);
  persistPendingDirty();
  return ts;
}
function stampRoomMeta(field) {
  if (!state || !field) return;
  if (!state._meta || typeof state._meta !== 'object') state._meta = {};
  state._meta[field + 'At'] = Date.now();
  if (field === 'scheduleGen') markRoomDirty('scheduleGen', true);
  else markRoomDirty('fields', field);
}

function trackDeletedRoomItem(id) {
  if (!id) return;
  ensurePendingScope();
  const s = String(id);
  if (!pendingDeletedIds.includes(s)) {
    pendingDeletedIds.push(s);
    if (pendingDeletedIds.length > 60) pendingDeletedIds = pendingDeletedIds.slice(-60);
    persistPendingDeletedIds();
  }
}

// Phòng đã tự gửi lại ảnh QR từ lúc mở trang. Chỉ gửi lại một lần, để máy chủ bản cũ không làm các máy gửi đi gửi lại mãi.
const qrResentRooms = new Set();

function applyCloudRoomToLocal(cloudRoom, opts = {}) {
  if (!cloudRoom || typeof cloudRoom !== 'object') return false;
  const code = String(cloudRoom.roomCode || (state && state.roomCode) || '').toUpperCase();
  if (!code) return false;

  // Vừa chuyển sang phòng mà người khác trên máy này còn thay đổi chưa gửi: cất riêng bản của họ trước khi ghi đè
  if (currentUser && (!state || String(state.roomCode || '').toUpperCase() !== code)) separateUnsentRoom(code, { restoreMine: false });
  const before = state;
  const prevBg = state && state.theme ? state.theme.customBgImage : '';
  const prevTab = state ? state.activeTab : 'dashboard';
  const prevFundSub = state ? state.fundSubTab : 'expenses';
  const prevQrByMember = {};
  if (state && Array.isArray(state.members)) {
    state.members.forEach(m => {
      if (m && m.id && m.qrImage) prevQrByMember[m.id] = m.qrImage;
    });
  }

  const normalized = normalizeRoomState(cloudRoom, currentUser);
  normalized.roomCode = code;
  normalized.version = Number(cloudRoom.version || normalized.version || 1);
  if (opts.preserveUiState !== false) {
    normalized.activeTab = prevTab || normalized.activeTab || 'dashboard';
    normalized.fundSubTab = prevFundSub || normalized.fundSubTab || 'expenses';
  }
  // Chuyến đi đang xem là của riêng từng máy: người khác bấm chuyến khác thì máy này không nhảy theo
  if (state && state.activeTripId && (normalized.trips || []).some(t => t.id === state.activeTripId)) {
    normalized.activeTripId = state.activeTripId;
  }
  if (typeof loadDeviceTheme === 'function') {
    normalized.theme = loadDeviceTheme();
  } else if (prevBg && normalized.theme && !normalized.theme.customBgImage) {
    normalized.theme.customBgImage = prevBg;
  }
  // Ảnh QR tải lên lúc máy chủ Google Sheets chưa biết giữ ảnh (bản v56 trở về trước) chỉ còn trên máy của chính chủ: gửi lại để cả phòng thấy
  let resendQrOf = '';
  normalized.members = (normalized.members || []).map(m => {
    if (m.qrImage || m.qrClearedAt || !prevQrByMember[m.id]) return m; // qrClearedAt: chính chủ đã xóa ảnh
    if (isMemberCurrentUser(m) && !qrResentRooms.has(code)) resendQrOf = m.id;
    return { ...m, qrImage: prevQrByMember[m.id] };
  });

  lastRoomChangeAt = Date.now();
  isApplyingCloudSync = true;
  try {
    state = normalized;
    const rooms = loadRoomsMap();
    rooms[code] = state;
    saveRoomsMap(rooms, { quiet: true }); // bản này vừa tải từ máy chủ về, máy đầy thì vẫn không mất
  } finally {
    isApplyingCloudSync = false;
  }
  trackIncomingRoomChat(before);
  if (resendQrOf) {
    qrResentRooms.add(code);
    markRoomDirty('memberQrs', resendQrOf);
    saveState();
  }
  return true;
}

// Phiên đăng nhập hết hạn: báo cả cho người chỉ mở xem, vì dữ liệu của họ không còn cập nhật. Nhắc lại tối đa 5 phút một lần.
let sessionExpiredNoticeAt = 0;
function notifySessionExpired(sentToken) {
  // Thông tin tài khoản vừa đổi nên máy này đã có phiên mới: câu trả lời cho phiên cũ không còn ý nghĩa
  if (sentToken && currentUser && currentUser.sessionToken !== sentToken) return;
  if (typeof showToast !== 'function' || Math.abs(Date.now() - sessionExpiredNoticeAt) < 5 * 60 * 1000) return;
  sessionExpiredNoticeAt = Date.now();
  showToast('Phiên đăng nhập đã hết hiệu lực (có thể do mật khẩu, số điện thoại hoặc Gmail vừa được đổi) nên dữ liệu phòng không còn được cập nhật. Vui lòng đăng xuất rồi đăng nhập lại.', 'error');
}

// Máy chủ báo không còn là thành viên của phòng đang mở. Tài khoản đang ở phòng khác thì mở phòng đó, không tạo thêm phòng trống.
async function leaveRemovedRoom(res) {
  const scopeAtStart = getPendingScopeKey();
  const homeCode = String(res.myRoomCode || '').toUpperCase();
  let homeRoom = null;
  if (homeCode && homeCode !== getActiveRoomCodeForSync()) {
    const home = await fetchRoomFromCloud(homeCode, 0, { returnMeta: true });
    if (getPendingScopeKey() !== scopeAtStart) return;
    if (home.offline || home.badReply) return; // mất mạng giữa chừng: lượt tải kế tiếp sẽ hỏi lại
    if (home.ok && home.room) homeRoom = home.room;
  }
  handleRemovedFromRoom(res.error, homeRoom);
}

// Gửi phòng lên máy chủ ngay, không đợi 1,2 giây
function pushRoomNow() {
  if (!saveState()) return;
  if (cloudSyncTimer) { clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  flushCloudRoomSync();
}

// Phòng trống để đặt lại: giữ mã phòng, chủ phòng (cùng mã thành viên và ảnh QR) và giao diện của máy này
function buildEmptyRoom() {
  const fresh = createDefaultState(currentUser, state.roomCode);
  const me = state.members.find(isMemberCurrentUser);
  if (me) {
    const freshId = fresh.members[0].id;
    fresh.members[0].id = me.id;
    fresh.members[0].qrImage = me.qrImage || '';
    fresh.ownerMemberId = me.id;
    fresh.schedule.forEach(s => { if (s.memberId === freshId) s.memberId = me.id; });
  }
  fresh.theme = state.theme;
  fresh.version = Number(state.version || 0);
  return fresh;
}

// Đặt lại phòng trên máy chủ trước, máy chủ nhận xong mới xóa dữ liệu trên máy này
async function resetRoomOnCloud() {
  const scopeAtStart = getPendingScopeKey();
  if (!(await flushPendingBeforeLeave(15000))) {
    scheduleCloudRoomSync();
    return { ok: false, unsent: true };
  }
  if (getPendingScopeKey() !== scopeAtStart) return { ok: false, left: true };
  if (!isCurrentUserRoomOwner()) return { ok: false, code: 'not_owner', error: 'Bạn không còn là Chủ phòng nên không đặt lại được phòng.' };
  if (cloudSyncInFlight) return { ok: false, unsent: true };
  const fresh = buildEmptyRoom();
  cloudSyncInFlight = true;
  try {
    const res = await saveRoomToCloud(fresh, { forceReplace: true });
    if (getPendingScopeKey() !== scopeAtStart) return { ok: false, left: true };
    if (!res.ok) return res;
    discardPendingForCurrentScope();
    cloudSyncPendingAgain = false;
    fresh.version = Number(res.version || fresh.version);
    state = fresh;
    saveState({ skipCloud: true });
    return res;
  } finally {
    cloudSyncInFlight = false;
    if (cloudSyncPendingAgain) {
      cloudSyncPendingAgain = false;
      scheduleCloudRoomSync();
    }
  }
}

async function flushCloudRoomSync() {
  if (!currentUser || !state || !state.roomCode || isApplyingCloudSync) return;
  if (typeof saveRoomToCloud !== 'function') return;
  if (cloudSyncInFlight) {
    cloudSyncPendingAgain = true;
    return;
  }
  cloudSyncInFlight = true;
  ensurePendingScope();
  // Ghi lại đang gửi cho AI, phòng NÀO: trong lúc chờ mạng có thể đã đăng xuất, đổi tài khoản hoặc chuyển phòng
  const scopeAtStart = pendingScope;
  const roomAtStart = getActiveRoomCodeForSync();
  const seqAtStart = roomStateSeq[roomAtStart] || 0;
  const isSameScope = () => getPendingScopeKey() === scopeAtStart;
  const deletedSnapshot = pendingDeletedIds.slice();
  const dirtySnapshot = clonePendingDirty();
  const tokenAtStart = currentUser.sessionToken;
  try {
    const res = await saveRoomToCloud(state, {
      deletedIds: deletedSnapshot,
      dirty: dirtySnapshot
    });
    const changedWhileSending = (roomStateSeq[roomAtStart] || 0) !== seqAtStart;
    if (!isSameScope()) {
      // Người khác hoặc phòng khác đang mở: chỉ dọn hàng chờ của người + phòng đã gửi, KHÔNG đụng state đang mở
      if (res && res.ok) {
        writePendingDeletedIds(scopeAtStart, loadPendingDeletedIds(scopeAtStart).filter(id => !deletedSnapshot.includes(id)));
        if (!changedWhileSending) {
          writePendingDirty(scopeAtStart, subtractPendingDirty(loadPendingDirty(scopeAtStart), dirtySnapshot));
          markCloudSyncPending(false, scopeAtStart);
        }
      } else if (res && res.code === 'not_member') {
        markCloudSyncPending(false, scopeAtStart);
      }
      return;
    }
    if (res && res.ok) {
      pendingDeletedIds = pendingDeletedIds.filter(id => !deletedSnapshot.includes(id));
      persistPendingDeletedIds();
      // Nếu người dùng vừa ghi thêm dữ liệu TRONG LÚC request đang bay:
      // KHÔNG ghi đè state bằng res.room VÀ KHÔNG tăng state.version (giữ baseVersion cũ để lần gửi kế tiếp tự động gộp với thay đổi đồng thời trên máy chủ!)
      if (changedWhileSending) {
        markCloudSyncPending(true);
        cloudSyncPendingAgain = true;
      } else {
        clearPendingDirty(dirtySnapshot);
        markCloudSyncPending(false);
        if (onlyOnServer) {
          onlyOnServer = false;
          if (typeof showToast === 'function') showToast('Đã gửi xong lên máy chủ. Dữ liệu của bạn đã an toàn.', 'success');
        }
        // chatRelabeled: máy chủ vừa ghi lại tên người gửi cho tin gửi hộ, cần hiện đúng trên máy này
        if ((res.merged || res.chatRelabeled) && res.room) {
          applyCloudRoomToLocal(res.room, { preserveUiState: true });
          if (typeof renderAll === 'function') renderAll();
          if (res.wasReset) {
            showToast('Phòng vừa được đặt lại từ máy khác. Thay đổi vừa ghi trên máy này không được lưu, nếu cần thì bạn ghi lại.', 'error');
          } else if (res.merged && typeof showToast === 'function' && state && Array.isArray(state.members) && state.members.length > 1) {
            showToast('Đã tự động gộp thay đổi mới từ bạn cùng phòng!', 'dark');
          }
        } else if (res.version) {
          state.version = Number(res.version);
          const rooms = loadRoomsMap();
          rooms[state.roomCode] = state;
          saveRoomsMap(rooms, { quiet: true });
        }
        if (res.paidConflict && typeof showToast === 'function') {
          showToast('Khoản này vừa được người khác xử lý nên thao tác đóng tiền của bạn không được áp dụng. Bạn xem lại trạng thái mới nhất nhé.', 'error');
        }
      }
    } else if (res && res.code === 'not_member') {
      markCloudSyncPending(false);
      await leaveRemovedRoom(res);
    } else if (res && res.code === 'auth_required') {
      markCloudSyncPending(true);
      notifySessionExpired(tokenAtStart);
    } else if (res && (res.offline || res.badReply)) {
      markCloudSyncPending(true);
    } else if (res && res.error) {
      markCloudSyncPending(true);
      if (typeof showToast === 'function') showToast('Chưa lưu được lên máy chủ: ' + res.error, 'error');
    }
  } catch (e) {
    markCloudSyncPending(true, scopeAtStart);
  } finally {
    cloudSyncInFlight = false;
    if (cloudSyncPendingAgain) {
      cloudSyncPendingAgain = false;
      scheduleCloudRoomSync();
    }
  }
}

// Gửi nốt thay đổi trước khi đăng xuất, chờ tối đa maxMs. Trả về true nếu không còn gì chưa gửi.
async function flushPendingBeforeLeave(maxMs = 5000) {
  const url = typeof getActiveAppsScriptUrl === 'function' ? getActiveAppsScriptUrl() : '';
  if (!url || !currentUser || !state) return true;
  if (!hasPendingCloudSync()) return true;
  const me = currentUser;
  const deadline = Date.now() + maxMs;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  if (cloudSyncTimer) { clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  const work = (async () => {
    while (cloudSyncInFlight && Date.now() < deadline) await pause(100);
    if (currentUser === me && !cloudSyncInFlight && hasPendingCloudSync()) await flushCloudRoomSync();
  })();
  await Promise.race([work, pause(maxMs)]);
  if (currentUser !== me) return true;
  if (cloudSyncTimer) { clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  return !hasPendingCloudSync();
}

// Email nhắc nợ / nhắc trực do máy chủ tính từ dữ liệu phòng đã lưu, nên phải gửi nốt thay đổi trên máy này trước
async function ensureSyncedForEmail() {
  if (await flushPendingBeforeLeave(15000)) return true;
  scheduleCloudRoomSync();
  return false;
}

function scheduleCloudRoomSync() {
  if (!currentUser || !state || !state.roomCode || isApplyingCloudSync) return;
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    flushCloudRoomSync();
  }, 1200);
}

async function checkPendingJoinApproval() {
  if (!currentUser || !currentUser.pendingJoinRoomCode || typeof fetchRoomFromCloud !== 'function') return false;
  const me = currentUser;
  const pendingCode = String(currentUser.pendingJoinRoomCode).trim().toUpperCase();
  try {
    const res = await fetchRoomFromCloud(pendingCode, 0, { returnMeta: true });
    if (currentUser !== me) return false;
    if (res && !res.ok && (res.code === 'not_member' || res.code === 'room_not_found') && typeof callCloudAuthApi === 'function') {
      const prev = await callCloudAuthApi({ event: 'get_room', roomCode: pendingCode, previewOnly: true });
      if (currentUser !== me) return false;
      const rejected = prev && prev.ok && !prev.isMember && prev.pendingStatus !== 'pending';
      const gone = prev && prev.code === 'room_not_found';
      if (rejected || gone) {
        delete currentUser.pendingJoinRoomCode;
        saveSession(currentUser);
        if (typeof renderPendingJoinStatusBanner === 'function') renderPendingJoinStatusBanner();
        if (typeof showToast === 'function') {
          showToast(
            gone
              ? `Phòng ${pendingCode} không còn tồn tại.`
              : `Yêu cầu xin vào phòng ${pendingCode} đã bị từ chối. Bạn có thể gửi lại yêu cầu nếu cần.`,
            'error'
          );
        }
        return true;
      }
      return false;
    }
    const cloudRoom = (res && res.ok && res.room) ? res.room : null;
    if (!cloudRoom || !Array.isArray(cloudRoom.members)) return false;
    const myPhone = normalizePhone(currentUser.phone);
    const myId = currentUser.id || myPhone;
    const approved = cloudRoom.members.some(
      m => (m.userId && m.userId === myId) || (myPhone && normalizePhone(m.phone) === myPhone)
    );
    if (approved) {
      if (hasPendingCloudSync()) flushCloudRoomSync();
      delete currentUser.pendingJoinRoomCode;
      currentUser.roomCode = pendingCode;
      const acc = accounts.find(a => (currentUser.id && a.id === currentUser.id) || normalizePhone(a.phone) === myPhone);
      if (acc) { acc.roomCode = pendingCode; saveAccounts(accounts); }
      saveSession(currentUser);
      applyCloudRoomToLocal(cloudRoom, { preserveUiState: false });
      if (state) state.activeTab = 'dashboard';
      applyTheme();
      if (typeof renderPendingJoinStatusBanner === 'function') renderPendingJoinStatusBanner();
      if (typeof setTab === 'function') setTab('dashboard');
      if (typeof renderAll === 'function') renderAll();
      if (typeof showToast === 'function') {
        showToast(`Chủ/Phó phòng đã duyệt! Chào mừng bạn vào phòng ${state.roomName} (${pendingCode})!`, 'success');
      }
      if (typeof triggerConfetti === 'function') triggerConfetti();
      return true;
    }
  } catch (e) {}
  return false;
}

async function pullRoomFromCloudIfNewer(silent = true) {
  if (!currentUser || !state || !state.roomCode || cloudSyncInFlight || isApplyingCloudSync) return false;
  if (typeof fetchRoomFromCloud !== 'function') return false;
  // N4: Nếu có thay đổi cục bộ chưa kịp đẩy lên (đang chờ debounce 1.2s hoặc vừa có mạng lại) -> đẩy & gộp trước, KHÔNG ghi đè mất dữ liệu!
  if (hasPendingCloudSync()) {
    if (cloudSyncTimer) { clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
    await flushCloudRoomSync();
    return true;
  }
  if (currentUser.pendingJoinRoomCode) {
    const switched = await checkPendingJoinApproval();
    if (switched) return true;
  }
  try {
    const seqAtStart = localStateSeq;
    const scopeAtStart = getPendingScopeKey();
    const tokenAtStart = currentUser.sessionToken;
    const res = await fetchRoomFromCloud(state.roomCode, Number(state.version || 0), { returnMeta: true, wantMyRoom: true });
    if (getPendingScopeKey() !== scopeAtStart) return false;
    if (res && res.code === 'not_member') {
      await leaveRemovedRoom(res);
      return true;
    }
    if (res && res.code === 'auth_required') notifySessionExpired(tokenAtStart);
    if (!res || !res.ok || res.unchanged || !res.room) return false;
    // Nếu người dùng vừa thao tác cục bộ trong lúc đang tải về -> hủy áp dụng để không mất dữ liệu vừa ghi
    if (localStateSeq !== seqAtStart || hasPendingCloudSync()) return false;
    const serverVer = Number(res.version || res.room.version || 0);
    if (serverVer > Number(state.version || 0)) {
      applyCloudRoomToLocal(res.room, { preserveUiState: true });
      if (typeof renderAll === 'function') renderAll();
      if (!silent && typeof showToast === 'function') {
        showToast('Đã cập nhật dữ liệu mới nhất của phòng!', 'success');
      }
      return true;
    }
  } catch (e) {}
  return false;
}

// Phòng 5 phút không có gì mới thì hỏi máy chủ mỗi 60 giây thay vì 20 giây, đỡ tốn hạn mức của Google
const ROOM_QUIET_AFTER_MS = 5 * 60 * 1000;
let lastRoomChangeAt = Date.now();
let lastAutoPullAt = 0;
function isAutoPullDue() {
  const now = Date.now();
  const isQuiet = now - lastRoomChangeAt > ROOM_QUIET_AFTER_MS && !hasPendingCloudSync() && !currentUser.pendingJoinRoomCode;
  if (isQuiet && Math.abs(now - lastAutoPullAt) < 55000) return false;
  lastAutoPullAt = now;
  return true;
}

// Thẻ khác của cùng trình duyệt vừa lưu phòng: dùng bản đó, nếu không lần lưu kế tiếp của thẻ này sẽ xóa mất dữ liệu của thẻ kia
function adoptRoomFromOtherTab() {
  if (!currentUser || !state || !state.roomCode || isApplyingCloudSync || onlyOnServer) return false;
  const code = String(state.roomCode).toUpperCase();
  const saved = loadRoomsMap()[code];
  if (!saved || !Array.isArray(saved.members) || !Array.isArray(saved.expenses)) return false;
  // Máy đầy thì bản trong bộ nhớ có thể cũ hơn bản đang mở
  if (Number(saved.version || 0) < Number(state.version || 0) && !isCloudSyncFlagged()) return false;
  const withoutUi = room => JSON.stringify({ ...room, activeTab: '', fundSubTab: '', activeTripId: '', theme: null });
  if (withoutUi(saved) === withoutUi(state)) return false;
  const before = state;
  const next = normalizeRoomState(saved, currentUser);
  next.activeTab = before.activeTab;
  next.fundSubTab = before.fundSubTab;
  if (next.trips.some(t => t.id === before.activeTripId)) next.activeTripId = before.activeTripId;
  next.theme = before.theme;
  state = next;
  lastRoomChangeAt = Date.now();
  // Câu trả lời đang trên đường về là của bản cũ: coi như vừa có thay đổi để không ghi đè
  localStateSeq += 1;
  roomStateSeq[code] = localStateSeq;
  reloadPendingSyncBuffersForScope();
  if (typeof trackIncomingRoomChat === 'function') trackIncomingRoomChat(before);
  if (typeof renderAll === 'function') renderAll();
  return true;
}
// Thẻ khác của cùng trình duyệt vừa đổi thông tin tài khoản: nhận phiên và thông tin mới, không để thẻ này gửi lại cái cũ
function adoptSessionFromOtherTab() {
  const saved = loadSession();
  if (!saved || !saved.sessionToken || saved.id !== currentUser.id) return;
  ['name', 'phone', 'email', 'sessionToken'].forEach(k => { if (saved[k] !== undefined) currentUser[k] = saved[k]; });
}
if (typeof window !== 'undefined' && !window.__rmhStorageBound) {
  window.__rmhStorageBound = true;
  window.addEventListener('storage', e => {
    if (!currentUser || !state || !e.key) return;
    if (e.key === SESSION_KEY) adoptSessionFromOtherTab();
    else if (e.key === ROOMS_STORAGE_KEY) adoptRoomFromOtherTab();
    else if (pendingScope && (e.key === `${PENDING_DIRTY_KEY}::${pendingScope}` || e.key === `${PENDING_DELETED_KEY}::${pendingScope}`)) {
      reloadPendingSyncBuffersForScope();
    }
  });
}

function startCloudRoomAutoPull() {
  if (cloudPullTimer) clearInterval(cloudPullTimer);
  cloudPullTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && currentUser && state && state.roomCode && isAutoPullDue()) {
      pullRoomFromCloudIfNewer(true);
    }
  }, 20000);
  if (!window.__rmVisibilitySyncBound) {
    window.__rmVisibilitySyncBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && currentUser && state && state.roomCode) {
        lastRoomChangeAt = Date.now(); // vừa quay lại xem: hỏi nhanh như thường
        adoptRoomFromOtherTab();
        pullRoomFromCloudIfNewer(true);
      }
    });
  }
}

// Đăng xuất hoặc bị xóa khỏi phòng: ngừng tự gửi và tự tải. Thay đổi chưa gửi vẫn nằm trong hàng chờ trên máy.
function stopCloudRoomAutoSync() {
  clearTimeout(cloudSyncTimer);
  clearInterval(cloudPullTimer);
  cloudSyncTimer = null;
  cloudPullTimer = null;
}

// Lần lưu gần nhất không vào được bộ nhớ máy (đầy), dữ liệu đang chờ gửi thẳng lên máy chủ
let onlyOnServer = false;

function saveState(opts = {}) {
  if (!state) return false;
  if (!state.roomCode) state.roomCode = generateRoomCode();
  const code = String(state.roomCode).toUpperCase();
  state.roomCode = code;
  const rooms = loadRoomsMap();
  rooms[code] = state;
  Object.values(rooms).forEach(dropSettledProofImages); // dọn cả các phòng cũ còn lưu trên máy này
  const willSync = !opts.skipCloud && !isApplyingCloudSync;
  // Máy đầy nhưng đang có mạng và máy chủ thì vẫn gửi lên máy chủ, không bỏ thao tác của người dùng
  const canSendInstead = willSync && !!currentUser && navigator.onLine !== false
    && typeof getActiveAppsScriptUrl === 'function' && !!getActiveAppsScriptUrl();
  let ok = saveRoomsMap(rooms, { quiet: canSendInstead });
  if (!ok && canSendInstead) {
    if (!onlyOnServer) showToast('Bộ nhớ của máy này đã đầy nên dữ liệu đang được gửi thẳng lên máy chủ. Đừng đóng trang vội. Để máy nhẹ hơn, hãy duyệt các biên lai đang chờ hoặc xóa ảnh nền.', 'error');
    onlyOnServer = true;
    ok = true;
  }
  if (ok && willSync) {
    localStateSeq += 1;
    roomStateSeq[code] = localStateSeq;
    lastRoomChangeAt = Date.now();
    markCloudSyncPending(true);
    scheduleCloudRoomSync();
  }
  return ok;
}

function ensureCurrentUserInRoom() {
  if (!currentUser || !state) return;
  if (!state.feedbackAdmin || typeof state.feedbackAdmin !== 'object') {
    state.feedbackAdmin = { ownerPhone: '', ownerEmail: '', webhookUrl: '', pinHash: '' };
  }
  // Máy chủ giấu mục này với thành viên thường, nên chỉ Chủ phòng mới được điền khi thấy trống
  if (!state.feedbackAdmin.ownerPhone && currentUser.phone && (!state.members.length || isCurrentUserRoomOwner())) {
    state.feedbackAdmin.ownerPhone = normalizePhone(currentUser.phone);
    if (!state.feedbackAdmin.ownerEmail && currentUser.email) {
      state.feedbackAdmin.ownerEmail = currentUser.email;
    }
    saveState();
  }
  const myPhone = normalizePhone(currentUser.phone);
  const myId = currentUser.id || myPhone;
  const myName = (currentUser.name || '').trim();
  let changed = false;

  if (state.members.length === 0) {
    const firstId = generateUid('m');
    state.ownerMemberId = firstId;
    state.members.push({
      id: firstId,
      userId: myId,
      name: myName,
      phone: currentUser.phone,
      email: currentUser.email || '',
      busyDays: [],
      qrImage: ''
    });
    if (typeof ensureChoreScheduleFresh === 'function') ensureChoreScheduleFresh(true);
    logHistory(`${myName} đã tạo phòng ${state.roomName}.`);
    saveState();
    return;
  }

  // Match strictly by userId or phone — NEVER overwrite a different user's member record
  const matched = state.members.find(m => m.userId && m.userId === myId)
    || state.members.find(m => myPhone && normalizePhone(m.phone) === myPhone);
  if (matched) {
    // Khác mã mà vẫn được máy chủ cho vào phòng: cùng một người vừa tạo lại tài khoản
    const isLinked = matched.userId === myId;
    if (!isLinked) { matched.userId = myId; changed = true; }
    // Chỗ đã gắn tài khoản trong phòng lấy từ máy chủ: tên khác nghĩa là vừa đổi ở máy khác, nhận tên mới chứ không ghi tên cũ đè lên
    if (isLinked && Number(state.version || 0) > 0 && matched.name && matched.name !== myName) {
      currentUser.name = matched.name;
      saveSession(currentUser);
    } else if (myName && matched.name !== myName) { matched.name = myName; changed = true; }
    if (currentUser.email && matched.email !== currentUser.email) { matched.email = currentUser.email; changed = true; }
  } else if (Number(state.version || 0) > 0 && state.members.length > 0) {
    // Phòng đã đồng bộ từ server và không còn thành viên này -> đã bị xóa khỏi phòng, KHÔNG tự thêm lại!
    if (typeof handleRemovedFromRoom === 'function') {
      handleRemovedFromRoom('Bạn đã được xóa khỏi phòng này.');
    }
    return;
  } else {
    state.members.push({
      id: generateUid('m'),
      userId: myId,
      name: myName,
      phone: currentUser.phone,
      email: currentUser.email || '',
      busyDays: [],
      qrImage: ''
    });
    changed = true;
  }

  if (typeof ensureChoreScheduleFresh === 'function') {
    if (ensureChoreScheduleFresh(false)) changed = true;
  }

  if (changed) {
    saveState();
  }
}

function logHistory(text) {
  const now = new Date();
  const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} • ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}`;
  state.history.unshift({
    id: generateUid('h'),
    time: stamp,
    text
  });
  if (state.history.length > 50) state.history = state.history.slice(0, 50);
}

function getMember(id) {
  return (state && state.members ? state.members.find(m => m.id === id) : null) || {
    id: '',
    name: 'Đã xóa',
    phone: '',
    email: '',
    qrImage: ''
  };
}

function getRoomOwnerMember() {
  if (!state || !Array.isArray(state.members) || !state.members.length) return null;
  if (state.ownerMemberId) {
    const byId = state.members.find(m => m.id === state.ownerMemberId);
    if (byId) return byId;
  }
  const ownerPhone = state.feedbackAdmin && state.feedbackAdmin.ownerPhone
    ? normalizePhone(state.feedbackAdmin.ownerPhone)
    : '';
  if (ownerPhone) {
    const byPhone = state.members.find(m => normalizePhone(m.phone) === ownerPhone);
    if (byPhone) return byPhone;
  }
  return state.members[0];
}

function isMemberRoomOwner(member) {
  const owner = getRoomOwnerMember();
  return !!(owner && member && owner.id === member.id);
}

function isCurrentUserRoomOwner() {
  if (!currentUser || !state || !Array.isArray(state.members) || !state.members.length) return false;
  const owner = getRoomOwnerMember();
  if (!owner) return false;
  return isMemberCurrentUser(owner);
}

function getRoomDeputyMember() {
  if (!state || !Array.isArray(state.members) || !state.deputyMemberId) return null;
  if (state.deputyMemberId === state.ownerMemberId) return null;
  return state.members.find(m => m.id === state.deputyMemberId) || null;
}

function isMemberRoomDeputy(member) {
  const dep = getRoomDeputyMember();
  return !!(dep && member && dep.id === member.id);
}

function isCurrentUserRoomDeputy() {
  if (!currentUser || !state) return false;
  const dep = getRoomDeputyMember();
  if (!dep) return false;
  return isMemberCurrentUser(dep);
}

function canCurrentUserApproveMembers() {
  return isCurrentUserRoomOwner() || isCurrentUserRoomDeputy();
}

function canCurrentUserVerifyExpense(exp) {
  if (isCurrentUserRoomOwner() || isCurrentUserRoomDeputy()) return true;
  if (!exp || !currentUser || !state || !Array.isArray(state.members)) return false;
  const payer = state.members.find(m => m.id === exp.payerId);
  if (!payer) return false;
  return isMemberCurrentUser(payer);
}

/**
 * Tính chính xác phần chia của từng thành viên (số nguyên VNĐ, tổng luôn khớp 100% với exp.amount,
 * không bị lệch 1đ khi chia đều không chia hết như 100.000đ / 3).
 */
function getExpenseShare(exp, pid) {
  if (!exp) return 0;
  if (exp.customShares && pid && exp.customShares[pid] !== undefined && Number.isFinite(Number(exp.customShares[pid]))) {
    return Math.round(Number(exp.customShares[pid]));
  }
  const parts = Array.isArray(exp.participants) ? exp.participants : [];
  const count = parts.length || 1;
  const total = Math.round(Number(exp.amount) || 0);
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  const idx = pid ? parts.indexOf(pid) : -1;
  if (idx === -1) return base;
  // Dồn phần dư 1đ vào những người cuối (khớp với màn hình xem trước)
  return idx >= count - remainder ? base + 1 : base;
}

function getPaymentStatus(exp, pid) {
  if (!exp || !pid) return 'unpaid';
  if (exp.paidMap && exp.paidMap[pid] === true) return 'paid';
  const proof = exp.paymentProofs && exp.paymentProofs[pid];
  if (proof && proof.status === 'pending') return 'pending';
  if (proof && proof.status === 'rejected') return 'rejected';
  return 'unpaid';
}

function loadAdminLoginLogs() {
  try {
    const raw = localStorage.getItem(ADMIN_LOGIN_LOGS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function saveAdminLoginLogs(logs) {
  try {
    const trimmed = Array.isArray(logs) ? logs.slice(0, 500) : [];
    localStorage.setItem(ADMIN_LOGIN_LOGS_KEY, JSON.stringify(trimmed));
    return true;
  } catch (e) {
    return false;
  }
}

function recordAdminLoginEvent(user, action = 'Đăng nhập') {
  if (!user) return;
  const logs = loadAdminLoginLogs();
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  logs.unshift({
    id: generateUid('log'),
    userName: String(user.name || 'Người dùng'),
    phone: String(user.phone || ''),
    email: String(user.email || ''),
    roomCode: String(user.roomCode || (state && state.roomCode) || ''),
    action,
    device: isMobile ? 'Mobile' : 'Desktop',
    timestamp: new Date().toISOString()
  });
  saveAdminLoginLogs(logs);
}
