/* ==========================================================================
   admin.js - Trang Quản lý Admin (Quản trị viên, Thống kê lượt đăng nhập & đánh giá)
   ========================================================================== */

// Ai là quản trị viên do máy chủ quyết định (thuộc tính ADMIN_USER_IDS trong Apps Script).
// Chỉ nhớ trong lúc trang đang mở, không ghi vào máy, để sửa bộ nhớ trình duyệt cũng không mở được tab Quản trị.
let adminConfirmedUserId = '';
let adminCheckedToken = '';
let adminCheckRetryAt = 0;
let adminCloudUsersCache = null;
let adminCloudUsersFetching = false;

function hasAdminServer() {
  return typeof getActiveAppsScriptUrl === 'function' && !!getActiveAppsScriptUrl();
}

function canCurrentUserAccessAdmin() {
  if (!currentUser) return false;
  if (hasAdminServer()) return !!currentUser.id && currentUser.id === adminConfirmedUserId;
  // Web chưa gắn máy chủ: dữ liệu chỉ nằm trên máy này nên tài khoản đầu tiên của máy là quản trị viên
  const first = loadAccounts()[0];
  return !first || normalizePhone(first.phone) === normalizePhone(currentUser.phone);
}

function updateAdminNavVisibility() {
  const token = currentUser && currentUser.sessionToken;
  if (token && token !== adminCheckedToken && Date.now() >= adminCheckRetryAt) fetchAdminCloudUsers();
  const allowed = canCurrentUserAccessAdmin();
  document.querySelectorAll('[data-tab="admin"]').forEach(btn => {
    btn.classList.toggle('hidden', !allowed);
    btn.setAttribute('aria-hidden', allowed ? 'false' : 'true');
  });
  const panel = document.getElementById('tab-admin');
  if (panel && !allowed && panel.classList.contains('active')) {
    panel.classList.remove('active');
    if (typeof setTab === 'function') setTab('dashboard');
  }
}

async function fetchAdminCloudUsers() {
  const token = currentUser && currentUser.sessionToken;
  if (!token || adminCloudUsersFetching || !hasAdminServer()) return;
  adminCloudUsersFetching = true;
  const res = await callCloudAuthApi({ event: 'list_users_admin' });
  adminCloudUsersFetching = false;
  // Đã đổi tài khoản trong lúc chờ thì bỏ kết quả này, updateAdminNavVisibility sẽ hỏi lại cho người mới
  if (currentUser && currentUser.sessionToken === token) {
    if (res.ok || res.code === 'not_admin') {
      adminCheckedToken = token;
      adminConfirmedUserId = res.ok ? currentUser.id : '';
      adminCloudUsersCache = res.ok && Array.isArray(res.users) ? res.users : null;
    } else {
      adminCheckRetryAt = Date.now() + 60000; // mất mạng hoặc máy chủ lỗi: một phút sau mới hỏi lại
    }
  }
  updateAdminNavVisibility();
  if (!adminCloudUsersCache || !canCurrentUserAccessAdmin()) return;
  renderAdminAccessManager();
  const el = document.getElementById('adminCloudUsersCount');
  if (el) el.textContent = String(adminCloudUsersCache.length);
  const sub = document.getElementById('adminCloudUsersSource');
  if (sub) sub.textContent = res.storage === 'supabase' ? 'Trên hệ thống (Supabase)' : 'Trên hệ thống';
}

function renderAdminAccessManager() {
  const card = document.getElementById('adminAccessCard');
  const listEl = document.getElementById('adminAllowedList');
  if (!card || !listEl) return;
  card.classList.toggle('hidden', !hasAdminServer());
  const admins = (adminCloudUsersCache || []).filter(u => u.isAdmin || u.id === adminConfirmedUserId);
  listEl.innerHTML = admins.map(u => `
    <div class="flex flex-wrap items-center gap-x-1.5 gap-y-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs">
      <span class="font-semibold text-slate-800 break-all">${escapeHtml(u.name || 'Người dùng')} (${escapeHtml(u.phone || u.email || '')})</span>
      ${u.id === adminConfirmedUserId ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-brand-50 text-brand-700">Bạn</span>' : ''}
    </div>
  `).join('');
}

function copyAdminUserId(rawIdentifier) {
  const val = String(rawIdentifier || '').trim().toLowerCase();
  const user = (adminCloudUsersCache || []).find(u => val.includes('@')
    ? String(u.email || '').trim().toLowerCase() === val
    : !!normalizePhone(val) && normalizePhone(u.phone) === normalizePhone(val));
  if (!user) {
    showToast('Không có tài khoản nào dùng SĐT hoặc Gmail này.', 'error');
    return;
  }
  copyText(user.id, `Đã chép mã tài khoản của ${user.name || user.phone}. Dán vào ADMIN_USER_IDS trong Apps Script.`);
}

function collectAllRoomFeedbacks() {
  const rooms = typeof loadRoomsMap === 'function' ? loadRoomsMap() : {};
  const list = [];
  const seenIds = new Set();

  // Gom phản hồi từ tất cả phòng trên thiết bị (ưu tiên phòng hiện tại trước)
  const addItems = (roomCode, roomName, arr) => {
    (Array.isArray(arr) ? arr : []).forEach(fb => {
      if (!fb || typeof fb !== 'object') return;
      const uid = fb.id || `${roomCode}_${fb.createdAt}_${fb.content}`;
      if (seenIds.has(uid)) return;
      seenIds.add(uid);
      list.push({
        ...fb,
        _roomCode: roomCode || '',
        _roomName: roomName || 'Phòng'
      });
    });
  };

  if (state) addItems(state.roomCode, state.roomName, state.feedbacks);
  Object.entries(rooms).forEach(([code, r]) => {
    if (r && Array.isArray(r.feedbacks)) {
      addItems(code, r.roomName, r.feedbacks);
    }
  });

  return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function formatAdminTime(isoStr) {
  if (!isoStr) return '--';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(isoStr))) return fmtDateVN(isoStr); // góp ý chỉ lưu ngày, không có giờ
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} • ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}


// Ngày theo giờ trên máy (cùng cách tính với isoDate), không theo giờ quốc tế
function localDayOf(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Sửa hoặc xóa góp ý của một phòng trên máy chủ. Trả về false nếu máy chủ chưa nhận.
async function sendAdminFeedbackChange(roomCode, feedbackId, action, handled) {
  if (!getActiveAppsScriptUrl()) return true;
  // Góp ý vừa gửi ở phòng đang mở có thể chưa lên máy chủ
  if (state && state.roomCode === roomCode) await flushPendingBeforeLeave(15000);
  const res = await callCloudAuthApi({ event: 'admin_update_feedback', roomCode, feedbackId, action, handled: !!handled });
  if (res && res.ok) return true;
  showToast('Chưa lưu được lên máy chủ: ' + ((res && res.error) || 'vui lòng thử lại.'), 'error');
  return false;
}

// Ghi thay đổi đã được máy chủ nhận vào bản lưu trên máy này
function applyAdminFeedbackLocally(roomCode, change) {
  const isOpenRoom = !!(state && state.roomCode === roomCode);
  const rooms = loadRoomsMap();
  const room = isOpenRoom ? state : rooms[roomCode];
  if (!room || !Array.isArray(room.feedbacks)) return;
  room.feedbacks = change(room.feedbacks);
  if (isOpenRoom) saveState({ skipCloud: !!getActiveAppsScriptUrl() });
  else saveRoomsMap(rooms);
}

function renderAdminDashboard() {
  updateAdminNavVisibility();
  if (!canCurrentUserAccessAdmin()) return;
  const kpiWrap = document.getElementById('adminKpiCards');
  const loginListEl = document.getElementById('adminLoginLogsList');
  const fbListEl = document.getElementById('adminFeedbacksList');
  if (!kpiWrap || !loginListEl || !fbListEl) return;
  renderAdminAccessManager();
  fetchAdminCloudUsers();

  const logs = typeof loadAdminLoginLogs === 'function' ? loadAdminLoginLogs() : [];
  const allAccounts = typeof loadAccounts === 'function' ? loadAccounts() : (accounts || []);
  const allFeedbacks = collectAllRoomFeedbacks();

  const ratedFeedbacks = allFeedbacks.filter(f => Number(f.rating) > 0);
  const avgRating = ratedFeedbacks.length
    ? (ratedFeedbacks.reduce((s, f) => s + Number(f.rating || 0), 0) / ratedFeedbacks.length).toFixed(1)
    : '--';
  const todayStr = isoDate(0);
  const todayLogins = logs.filter(l => l && localDayOf(l.timestamp) === todayStr).length;

  kpiWrap.innerHTML = `
    <div class="card p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="text-[11px] font-semibold text-slate-500">Tổng lượt đăng nhập</p>
          <p class="text-xl font-extrabold text-slate-900 mt-1 num-tabular">${logs.length}</p>
        </div>
        <div class="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
          <i data-lucide="log-in" class="w-4 h-4"></i>
        </div>
      </div>
      <p class="text-[11px] text-slate-500 mt-2">Hôm nay: <strong class="text-brand-700 num-tabular">${todayLogins}</strong> lượt</p>
    </div>

    <div class="card p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="text-[11px] font-semibold text-slate-500">Tài khoản đăng ký</p>
          <p id="adminCloudUsersCount" class="text-xl font-extrabold text-slate-900 mt-1 num-tabular">${adminCloudUsersCache ? adminCloudUsersCache.length : allAccounts.length}</p>
          <p id="adminCloudUsersSource" class="text-[10px] text-slate-400 mt-0.5">${adminCloudUsersCache ? 'Trên hệ thống' : (hasAdminServer() ? 'Đang đồng bộ hệ thống...' : 'Trên máy này')}</p>
        </div>
        <div class="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
          <i data-lucide="users" class="w-4 h-4"></i>
        </div>
      </div>
      <p class="text-[11px] text-slate-500 mt-2">Phòng hiện tại: <strong>${escapeHtml(state ? state.roomCode : '--')}</strong></p>
    </div>

    <div class="card p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="text-[11px] font-semibold text-slate-500">Tổng lượt đánh giá</p>
          <p class="text-xl font-extrabold text-slate-900 mt-1 num-tabular">${allFeedbacks.length}</p>
        </div>
        <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
          <i data-lucide="message-square-heart" class="w-4 h-4"></i>
        </div>
      </div>
      <p class="text-[11px] text-slate-500 mt-2">Đã xử lý: <strong class="text-emerald-700 num-tabular">${allFeedbacks.filter(f => f.adminHandled).length}/${allFeedbacks.length}</strong></p>
    </div>

    <div class="card p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="text-[11px] font-semibold text-slate-500">Điểm đánh giá TB</p>
          <p class="text-xl font-extrabold text-amber-600 mt-1 num-tabular">${avgRating === '--' ? '--' : `${avgRating} / 5 ★`}</p>
        </div>
        <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
          <i data-lucide="star" class="w-4 h-4"></i>
        </div>
      </div>
      <p class="text-[11px] text-slate-500 mt-2">${ratedFeedbacks.length} lượt chấm sao</p>
    </div>
  `;

  // 1. Render Login Logs with search & action filter
  const searchVal = (document.getElementById('adminLoginSearch')?.value || '').trim().toLowerCase();
  const actionVal = document.getElementById('adminLoginActionFilter')?.value || 'all';
  const filteredLogs = logs.filter(l => {
    if (actionVal !== 'all' && l.action !== actionVal) return false;
    if (searchVal) {
      const hay = `${l.userName || ''} ${l.phone || ''} ${l.email || ''} ${l.roomCode || ''}`.toLowerCase();
      if (!hay.includes(searchVal)) return false;
    }
    return true;
  });

  if (!filteredLogs.length) {
    loginListEl.innerHTML = `<p class="p-6 text-center text-xs text-slate-500">Chưa có lượt đăng nhập nào phù hợp bộ lọc.</p>`;
  } else {
    loginListEl.innerHTML = filteredLogs.slice(0, 80).map(l => `
      <div class="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 last:border-b-0">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs font-bold text-slate-900">${escapeHtml(l.userName)}</span>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${l.action === 'Đăng ký' ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-50 text-brand-700'}">${escapeHtml(l.action || 'Đăng nhập')}</span>
            <span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHtml(l.device || 'Desktop')}</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5 num-tabular break-words">${escapeHtml(l.phone || 'Chưa có SĐT')}${l.email ? ` • ${escapeHtml(l.email)}` : ''}${l.roomCode ? ` • Phòng ${escapeHtml(l.roomCode)}` : ''}</p>
        </div>
        <span class="text-[11px] text-slate-500 shrink-0 num-tabular">${formatAdminTime(l.timestamp)}</span>
      </div>
    `).join('');
  }

  // 2. Render Feedback / Ratings Management
  const fbTypeVal = document.getElementById('adminFbTypeFilter')?.value || 'all';
  const filteredFbs = allFeedbacks.filter(f => {
    if (fbTypeVal === 'all') return true;
    const cat = String(f.type || f.category || '').toLowerCase();
    if (fbTypeVal === 'review') return cat.includes('nhận xét') || cat === 'review';
    if (fbTypeVal === 'bug') return cat.includes('lỗi') || cat === 'bug';
    if (fbTypeVal === 'feature') return cat.includes('đề xuất') || cat === 'feature';
    return true;
  });

  if (!filteredFbs.length) {
    fbListEl.innerHTML = `<p class="p-6 text-center text-xs text-slate-500">Chưa có lượt đánh giá / phản hồi nào.</p>`;
  } else {
    fbListEl.innerHTML = filteredFbs.map(fb => {
      const stars = Number(fb.rating) > 0 ? '★'.repeat(Math.min(5, Math.round(Number(fb.rating)))) : '';
      const sender = fb.author || fb.senderName || fb.name || 'Ẩn danh';
      const title = fb.feature || fb.title || fb.subject || fb.category || 'Đánh giá';
      const msg = fb.message || fb.content || '';
      const handled = !!fb.adminHandled;
      return `
        <div class="p-4 border-b border-slate-100 last:border-b-0 space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-xs font-bold text-slate-900">${escapeHtml(sender)}</span>
                ${stars ? `<span class="text-xs font-bold text-amber-500">${stars}</span>` : ''}
                <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${escapeHtml(fb.category || fb.type || 'Góp ý')}</span>
                <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${handled ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}">${handled ? 'Đã xử lý' : 'Mới'}</span>
              </div>
              <p class="text-xs font-semibold text-slate-800 mt-1">${escapeHtml(title)}</p>
              ${msg ? `<p class="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap break-words">${escapeHtml(msg)}</p>` : ''}
              <p class="text-[10px] text-slate-400 mt-1">${formatAdminTime(fb.createdAt)} • Phòng ${escapeHtml(fb._roomCode || '--')}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-admin-toggle-fb="${escapeHtml(fb._roomCode)}|${escapeHtml(fb.id || '')}" class="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                ${handled ? 'Mở lại' : 'Đã xử lý'}
              </button>
              <button type="button" data-admin-del-fb="${escapeHtml(fb._roomCode)}|${escapeHtml(fb.id || '')}" class="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50">
                Xóa
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    fbListEl.querySelectorAll('[data-admin-toggle-fb]').forEach(btn => {
      btn.onclick = async () => {
        const [rCode, fbId] = btn.dataset.adminToggleFb.split('|');
        const rooms = loadRoomsMap();
        const targetRoom = (state && state.roomCode === rCode) ? state : rooms[rCode];
        if (!targetRoom || !Array.isArray(targetRoom.feedbacks)) return;
        const item = targetRoom.feedbacks.find(x => x.id === fbId);
        if (!item) return;
        const handled = !item.adminHandled;
        btn.disabled = true;
        const saved = await sendAdminFeedbackChange(rCode, fbId, 'toggle', handled);
        btn.disabled = false;
        if (!saved) return;
        applyAdminFeedbackLocally(rCode, list => list.map(x => (x && x.id === fbId ? { ...x, adminHandled: handled } : x)));
        renderAdminDashboard();
        showToast(handled ? 'Đã đánh dấu phản hồi là Đã xử lý.' : 'Đã mở lại phản hồi.', 'success');
      };
    });

    fbListEl.querySelectorAll('[data-admin-del-fb]').forEach(btn => {
      btn.onclick = async () => {
        const [rCode, fbId] = btn.dataset.adminDelFb.split('|');
        if (!window.confirm('Bạn có chắc muốn xóa lượt đánh giá / phản hồi này?')) return;
        const rooms = loadRoomsMap();
        const targetRoom = (state && state.roomCode === rCode) ? state : rooms[rCode];
        if (!targetRoom || !Array.isArray(targetRoom.feedbacks)) return;
        btn.disabled = true;
        const saved = await sendAdminFeedbackChange(rCode, fbId, 'delete');
        btn.disabled = false;
        if (!saved) return;
        applyAdminFeedbackLocally(rCode, list => list.filter(x => x && x.id !== fbId));
        renderAdminDashboard();
        if (typeof renderFeedback === 'function') renderFeedback();
        showToast('Đã xóa lượt đánh giá.', 'dark');
      };
    });
  }

  if (window.lucide) lucide.createIcons();
}

// ---------- Xóa tài khoản theo SĐT: tra trên máy chủ -> hỏi lại -> mới xóa ----------
let adminDeleteTarget = null;
let adminDeleteBusy = false;

function showAdminDeleteNote(message, type = 'error') {
  const el = document.getElementById('adminDeleteNote');
  if (!el) return;
  const tone = type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700';
  el.className = message ? `p-3 rounded-xl border text-xs leading-relaxed break-words ${tone}` : 'hidden';
  el.textContent = message || '';
}

function describeAdminDeleteError(res) {
  if (!res) return 'Không nhận được phản hồi từ máy chủ. Vui lòng thử lại.';
  if (res.unconfigured) return 'Web chưa gắn máy chủ (APPS_SCRIPT_URL) nên chưa xóa được tài khoản trên hệ thống.';
  if (res.code === 'not_admin') {
    return `Máy chủ chưa nhận bạn là quản trị viên. Vào Apps Script → Project Settings → Script Properties, thêm thuộc tính ADMIN_USER_IDS với giá trị ${res.yourId || (currentUser && currentUser.id) || ''} rồi bấm Save (đã có sẵn thì thêm dấu phẩy và mã này vào cuối).`;
  }
  if (/^Unknown event/i.test(String(res.error || ''))) return 'Máy chủ đang chạy Code.gs bản cũ. Hãy dán Code.gs mới vào Apps Script rồi triển khai phiên bản mới.';
  return res.error || 'Không xóa được tài khoản. Vui lòng thử lại.';
}

async function lookupAdminDeleteUser(rawPhone) {
  if (adminDeleteBusy) return;
  if (!canCurrentUserAccessAdmin()) {
    showToast('Bạn không có quyền quản trị để thực hiện thao tác này.', 'error');
    return;
  }
  const phone = normalizePhone(rawPhone);
  if (phone.length < 9 || phone.length > 11) {
    showAdminDeleteNote('Số điện thoại không hợp lệ (VD: 0912345678).');
    return;
  }
  const btn = document.getElementById('adminDeleteUserBtn');
  adminDeleteBusy = true;
  adminDeleteTarget = null;
  showAdminDeleteNote('');
  if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Đang tìm...'; }
  try {
    const res = await callCloudAuthApi({ event: 'admin_delete_user', phone });
    if (!res || !res.ok || !res.preview || !res.user) {
      showAdminDeleteNote(describeAdminDeleteError(res));
      return;
    }
    openAdminDeleteConfirm(res);
  } finally {
    adminDeleteBusy = false;
    if (btn) { btn.disabled = false; btn.querySelector('span').textContent = 'Xóa tài khoản'; }
  }
}

function openAdminDeleteConfirm(res) {
  const u = res.user;
  const room = res.room;
  adminDeleteTarget = { id: u.id, phone: u.phone, name: u.name || u.phone };
  const roleText = { owner: 'Chủ phòng', deputy: 'Phó phòng', member: 'Thành viên' };
  const rows = [
    ['Tên', u.name || '(không có tên)'],
    ['Số điện thoại', u.phone],
    ['Gmail', u.email || '(chưa có)'],
    ['Phòng', room ? `${room.roomName ? `${room.roomName} · ` : ''}${room.roomCode} · ${roleText[room.role] || 'Thành viên'} · ${room.memberCount} người` : '(không ở phòng nào)']
  ];
  document.getElementById('adminDeleteInfo').innerHTML = rows.map(([k, v]) => `
    <div class="flex gap-3 text-xs">
      <span class="w-24 shrink-0 text-slate-500">${escapeHtml(k)}</span>
      <span class="min-w-0 font-semibold text-slate-900 break-words">${escapeHtml(v)}</span>
    </div>`).join('');
  const notes = ['Tài khoản bị xóa hẳn, không khôi phục được.', 'Máy đang đăng nhập bằng tài khoản này không xem được dữ liệu mới và không lưu được gì nữa.'];
  if (room && room.memberCount > 1) notes.push('Người này ra khỏi phòng. Các khoản chi cũ của phòng vẫn giữ nguyên.');
  notes.push('Sau này họ vẫn đăng ký lại được nếu xác minh Gmail.');
  document.getElementById('adminDeleteNotes').innerHTML = notes.map(n => `<div>• ${escapeHtml(n)}</div>`).join('');
  openModal('adminDeleteModal');
  document.getElementById('adminDeleteCancelBtn').focus();
}

async function confirmAdminDeleteUser() {
  const target = adminDeleteTarget;
  if (!target || adminDeleteBusy) return;
  // Hộp đang đóng dần sau khi bấm Không xóa thì không nhận bấm nhầm nữa
  if (document.getElementById('adminDeleteModal').classList.contains('modal-closing')) return;
  const btn = document.getElementById('adminDeleteConfirmBtn');
  const cancelBtn = document.getElementById('adminDeleteCancelBtn');
  adminDeleteBusy = true;
  btn.disabled = true;
  cancelBtn.disabled = true;
  btn.textContent = 'Đang xóa...';
  try {
    const res = await callCloudAuthApi({ event: 'admin_delete_user', phone: target.phone, confirmUserId: target.id });
    adminDeleteTarget = null;
    closeModal('adminDeleteModal');
    if (!res || !res.ok || !res.deleted) {
      showAdminDeleteNote(res && (res.offline || res.badReply)
        ? 'Chưa nhận được phản hồi từ máy chủ nên chưa rõ đã xóa hay chưa. Hãy bấm "Xóa tài khoản" lần nữa để kiểm tra: nếu báo không có tài khoản thì đã xóa xong.'
        : describeAdminDeleteError(res));
      return;
    }
    forgetDeletedUserLocally(target);
    const input = document.getElementById('adminDeletePhone');
    if (input) input.value = '';
    const done = `Đã xóa tài khoản ${target.name} (${target.phone}).`;
    showAdminDeleteNote(done, 'success');
    showToast(done, 'success');
    renderAdminDashboard();
    if (res.roomCode && state && state.roomCode === res.roomCode && typeof pullRoomFromCloudIfNewer === 'function') pullRoomFromCloudIfNewer(true);
  } finally {
    adminDeleteBusy = false;
    btn.disabled = false;
    cancelBtn.disabled = false;
    btn.textContent = 'Có, xóa tài khoản';
  }
}

// Dọn tài khoản vừa xóa khỏi danh sách đăng nhập trên máy quản trị viên
function forgetDeletedUserLocally(target) {
  const kept = accounts.filter(a => a.id !== target.id && normalizePhone(a.phone) !== target.phone);
  if (kept.length !== accounts.length) {
    accounts = kept;
    saveAccounts(accounts);
  }
  if (adminCloudUsersCache) adminCloudUsersCache = adminCloudUsersCache.filter(u => u.id !== target.id);
}

function initAdminEvents() {
  const deleteForm = document.getElementById('adminDeleteUserForm');
  const deleteConfirmBtn = document.getElementById('adminDeleteConfirmBtn');
  if (deleteForm) {
    deleteForm.onsubmit = (e) => {
      e.preventDefault();
      lookupAdminDeleteUser(document.getElementById('adminDeletePhone').value);
    };
  }
  if (deleteConfirmBtn) deleteConfirmBtn.onclick = confirmAdminDeleteUser;

  const searchInp = document.getElementById('adminLoginSearch');
  const actionSel = document.getElementById('adminLoginActionFilter');
  const fbTypeSel = document.getElementById('adminFbTypeFilter');
  const exportBtn = document.getElementById('adminExportLoginsBtn');
  const clearBtn = document.getElementById('adminClearLoginsBtn');

  const copyIdForm = document.getElementById('adminCopyIdForm');
  if (copyIdForm) {
    copyIdForm.onsubmit = (e) => {
      e.preventDefault();
      copyAdminUserId(document.getElementById('adminCopyIdInput').value);
    };
  }
  if (searchInp) searchInp.oninput = renderAdminDashboard;
  if (actionSel) actionSel.onchange = renderAdminDashboard;
  if (fbTypeSel) fbTypeSel.onchange = renderAdminDashboard;

  if (exportBtn) {
    exportBtn.onclick = () => {
      const logs = loadAdminLoginLogs();
      if (!logs.length) {
        showToast('Chưa có nhật ký đăng nhập để xuất.', 'error');
        return;
      }
      const csvRows = [
        ['Thoi gian', 'Ten nguoi dung', 'SDT', 'Phong', 'Hanh dong', 'Thiet bi'],
        ...logs.map(l => [l.timestamp, l.userName, l.phone, l.roomCode, l.action, l.device])
      ];
      const csv = '\uFEFF' + csvRows.map(r => r.map(sanitizeCsvCell).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `roommate-hub-logins-${isoDate(0)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Đã xuất file CSV nhật ký đăng nhập!', 'success');
    };
  }

  if (clearBtn) {
    clearBtn.onclick = () => {
      if (!window.confirm('Xóa toàn bộ lịch sử lượt đăng nhập trên thiết bị này?')) return;
      saveAdminLoginLogs([]);
      renderAdminDashboard();
      showToast('Đã xóa nhật ký đăng nhập.', 'dark');
    };
  }
}
