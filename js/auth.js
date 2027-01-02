/* ==========================================================================
   auth.js - Đăng nhập, Đăng ký (SHA-256 + xác thực SĐT/Email), Bảo mật tài khoản
   ========================================================================== */

let pendingResetPhone = null;
let pendingResetEmail = ''; // quên mật khẩu bằng Gmail mà máy này chưa biết SĐT
let verifiedRegEmail = '';
let regEmailProof = ''; // mã chứng nhận máy chủ cấp khi nhập đúng OTP, gửi kèm lúc tạo tài khoản
let regOtpSentTo = '';
let reRegisterAccount = null; // tài khoản chỉ còn trên máy này, đang được tạo lại trên máy chủ

// Mở app Gmail lấy mã rồi quay lại, điện thoại có thể tải lại trang: nhớ trong tab này để còn ô nhập mã
const REG_OTP_MEMO_KEY = 'rmh_reg_otp_v1';
function saveRegOtpMemo(memo) {
  try {
    if (memo) sessionStorage.setItem(REG_OTP_MEMO_KEY, JSON.stringify({ ...memo, at: Date.now() }));
    else sessionStorage.removeItem(REG_OTP_MEMO_KEY);
  } catch (_) {}
}
function readRegOtpMemo() {
  try {
    const memo = JSON.parse(sessionStorage.getItem(REG_OTP_MEMO_KEY) || 'null');
    return memo && memo.email && Date.now() - Number(memo.at || 0) < 10 * 60 * 1000 ? memo : null;
  } catch (_) {
    return null;
  }
}

function validateStrongPassword(password) {
  const pw = String(password || '');
  const hasMinLen = pw.length >= 6;
  const hasUpper = /\p{Lu}/u.test(pw);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(pw);
  const hasDigit = /\d/.test(pw);

  const missing = [];
  if (!hasMinLen) missing.push('ít nhất 6 ký tự');
  if (!hasUpper) missing.push('ít nhất 1 chữ viết hoa');
  if (!hasSpecial) missing.push('ít nhất 1 ký tự đặc biệt (!@#$%^&*...)');

  let score = 0;
  if (hasMinLen) score += 1;
  if (hasUpper) score += 1;
  if (hasSpecial) score += 1;
  if (hasDigit && pw.length >= 8) score += 1;

  return {
    valid: hasMinLen && hasUpper && hasSpecial,
    hasMinLen,
    hasUpper,
    hasSpecial,
    score,
    message: missing.length ? `Mật khẩu cần có ${missing.join(', ')}.` : ''
  };
}

function updatePasswordRulesUI(password) {
  const check = validateStrongPassword(password);
  const rules = [
    { id: 'pwRuleLen', ok: check.hasMinLen, text: 'Ít nhất 6 ký tự' },
    { id: 'pwRuleUpper', ok: check.hasUpper, text: 'Có chữ viết hoa (A-Z)' },
    { id: 'pwRuleSpecial', ok: check.hasSpecial, text: 'Có ký tự đặc biệt (!@#$...)' }
  ];
  rules.forEach(r => {
    const el = document.getElementById(r.id);
    if (!el) return;
    el.textContent = `${r.ok ? '✓' : '○'} ${r.text}`;
    el.classList.toggle('passed', r.ok);
  });

  const fillEl = document.getElementById('pwStrengthFill');
  const labelEl = document.getElementById('pwStrengthLabel');
  if (fillEl && labelEl) {
    if (!password) {
      fillEl.style.width = '0%';
      fillEl.style.backgroundColor = '#cbd5e1';
      labelEl.textContent = 'Chưa nhập';
      labelEl.className = 'text-[11px] font-semibold text-slate-400';
    } else if (check.score <= 1) {
      fillEl.style.width = '28%';
      fillEl.style.backgroundColor = '#ef4444';
      labelEl.textContent = 'Yếu';
      labelEl.className = 'text-[11px] font-semibold text-rose-600';
    } else if (check.score === 2) {
      fillEl.style.width = '60%';
      fillEl.style.backgroundColor = '#f59e0b';
      labelEl.textContent = 'Trung bình';
      labelEl.className = 'text-[11px] font-semibold text-amber-600';
    } else if (check.score === 3) {
      fillEl.style.width = '85%';
      fillEl.style.backgroundColor = '#10b981';
      labelEl.textContent = 'Mạnh';
      labelEl.className = 'text-[11px] font-semibold text-emerald-600';
    } else {
      fillEl.style.width = '100%';
      fillEl.style.backgroundColor = '#059669';
      labelEl.textContent = 'Rất mạnh';
      labelEl.className = 'text-[11px] font-semibold text-emerald-700';
    }
  }
}

function setPasswordVisibility(inputId, btn, visible) {
  const input = document.getElementById(inputId);
  if (!input || !btn) return;
  input.type = visible ? 'text' : 'password';
  btn.setAttribute('aria-pressed', visible ? 'true' : 'false');
  btn.setAttribute('aria-label', visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  btn.setAttribute('title', visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  btn.innerHTML = `<i data-lucide="${visible ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
  if (window.lucide) lucide.createIcons();
}

function resetAllPasswordVisibility() {
  document.querySelectorAll('.pw-toggle-btn[data-toggle-pw]').forEach(btn => {
    setPasswordVisibility(btn.dataset.togglePw, btn, false);
  });
}

function initPasswordToggles() {
  document.querySelectorAll('.pw-toggle-btn[data-toggle-pw]').forEach(btn => {
    btn.onclick = () => {
      const targetId = btn.dataset.togglePw;
      const input = document.getElementById(targetId);
      if (!input) return;
      const shouldShow = input.type === 'password';
      setPasswordVisibility(targetId, btn, shouldShow);
      input.focus();
    };
  });
}

async function verifyAccountPassword(acc, plainPass) {
  if (!acc) return false;
  if (acc.passwordHash && acc.passwordSalt) {
    const computed = await hashSecretAsync(plainPass, acc.passwordSalt);
    return computed === acc.passwordHash;
  }
  // Seamless migration for legacy plaintext accounts
  if (typeof acc.password === 'string' && acc.password === plainPass) {
    const salt = generateSalt(16);
    acc.passwordSalt = salt;
    acc.passwordHash = await hashSecretAsync(plainPass, salt);
    delete acc.password;
    saveAccounts(accounts);
    return true;
  }
  return false;
}

function showAuthScreen(mode = 'login') {
  if (typeof lockFeedbackAdmin === 'function') lockFeedbackAdmin(false);
  document.body.classList.add('auth-locked');

  const sidebarUserName = document.getElementById('sidebarUserName');
  const sidebarUserPhone = document.getElementById('sidebarUserPhone');
  if (sidebarUserName) sidebarUserName.textContent = '';
  if (sidebarUserPhone) sidebarUserPhone.textContent = '';

  const loginPassEl = document.getElementById('loginPassword');
  if (loginPassEl) loginPassEl.value = '';
  resetAllPasswordVisibility();

  switchAuthMode(mode);

  const params = new URLSearchParams(window.location.search);
  const invCode = params.get('invite');
  const notice = document.getElementById('authInviteNotice');
  if (invCode) {
    notice.classList.remove('hidden');
    notice.innerHTML = `Bạn mở link mời phòng mã <strong>${escapeHtml(invCode)}</strong>. Đăng nhập hoặc tạo tài khoản để tham gia và tự động đồng bộ dữ liệu phòng qua Google Sheet.`;
  } else {
    notice.classList.add('hidden');
  }
  if (window.lucide) lucide.createIcons();
}

function hideAuthScreen() {
  document.body.classList.remove('auth-locked');
  resetAllPasswordVisibility();
  if (typeof resetAIChatBox === 'function') resetAIChatBox();
  // Phòng vừa tải từ máy chủ đang mở sẵn thì dùng luôn: máy đầy thì bản đó không lưu được, đọc lại từ bộ nhớ sẽ ra phòng trống
  const isRoomOpen = !!(currentUser && currentUser.roomCode && state && state.roomCode
    && String(state.roomCode).toUpperCase() === String(currentUser.roomCode).toUpperCase());
  state = isRoomOpen ? normalizeRoomState(state, currentUser) : loadStateForUser(currentUser);
  if (typeof reloadPendingSyncBuffersForScope === 'function') reloadPendingSyncBuffersForScope();
  applyTheme();
  ensureCurrentUserInRoom();

  const params = new URLSearchParams(window.location.search);
  const invCode = params.get('invite');
  if (invCode && currentUser) {
    const handledKey = `${currentUser.id || currentUser.phone || ''}|${String(invCode).trim().toUpperCase()}`;
    let alreadyHandled = false;
    try { alreadyHandled = sessionStorage.getItem('rmh_handled_invite_v1') === handledKey; } catch (_) {}
    if (!alreadyHandled) {
      Promise.resolve(joinCurrentUserToRoom(invCode, true)).then(ok => {
        if (!ok) return;
        try { sessionStorage.setItem('rmh_handled_invite_v1', handledKey); } catch (_) {}
        try {
          const p2 = new URLSearchParams(window.location.search);
          p2.delete('invite');
          const nextUrl = window.location.pathname + (p2.toString() ? '?' + p2.toString() : '') + window.location.hash;
          window.history.replaceState({}, '', nextUrl);
        } catch (_) {}
      });
    }
  }
}

function switchAuthMode(mode) {
  const loginF = document.getElementById('loginForm');
  const regF = document.getElementById('registerForm');
  const titleEl = document.querySelector('#authScreen h1.auth-brand-title');
  if (titleEl) titleEl.textContent = mode === 'register' ? 'Tạo tài khoản mới' : 'Chào mừng trở lại';
  const fgF = document.getElementById('forgotFormWrap');
  loginF.classList.toggle('hidden', mode !== 'login');
  regF.classList.toggle('hidden', mode !== 'register');
  fgF.classList.toggle('hidden', mode !== 'forgot');
  if (typeof animateAuthFormEnter === 'function') {
    animateAuthFormEnter(mode === 'login' ? loginF : mode === 'register' ? regF : fgF);
  }
  document.getElementById('authTabs').classList.toggle('hidden', mode === 'forgot');
  document.querySelectorAll('.auth-tab-btn').forEach(btn => {
    const active = btn.dataset.authMode === mode;
    btn.className = `auth-tab-btn py-2 rounded-lg text-xs font-semibold transition ${
      active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
    }`;
  });
  resetAllPasswordVisibility();
  if (mode === 'register') {
    const regPw = document.getElementById('regPassword');
    updatePasswordRulesUI(regPw ? regPw.value : '');
  }
}

let serverClockOffsetMs = 0;
function getServerNowMs() {
  return Date.now() + serverClockOffsetMs;
}
function syncServerClockOffset(serverTime) {
  const st = Number(serverTime || 0);
  if (st > 1600000000000) serverClockOffsetMs = st - Date.now();
}

// Máy chủ vừa cấp phiên mới thay cho phiên sắp cũ. Chỉ nhận khi vẫn là đúng người đó, trên cả thẻ này lẫn phiên đang lưu ở máy.
function keepRenewedSession(sentToken, nextToken) {
  if (!currentUser || !sentToken || currentUser.sessionToken !== sentToken) return;
  const saved = loadSession();
  if (!saved || saved.id !== currentUser.id) return;
  currentUser.sessionToken = nextToken;
  saveSession({ ...saved, sessionToken: nextToken });
}

async function callCloudAuthApi(payload) {
  const url = (typeof getActiveAppsScriptUrl === 'function'
    ? getActiveAppsScriptUrl()
    : (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL : '')
  ).trim();
  if (!url) return { ok: false, offline: true, unconfigured: true, error: 'Chưa cấu hình APPS_SCRIPT_URL.' };
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 18000) : null;
  try {
    const secret = (typeof APPS_SCRIPT_SECRET !== 'undefined' ? String(APPS_SCRIPT_SECRET || '') : '').trim();
    const sentToken = (payload && payload.sessionToken) || (typeof currentUser !== 'undefined' && currentUser && currentUser.sessionToken) || '';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      signal: ctrl ? ctrl.signal : undefined,
      body: JSON.stringify({ ...payload, secret, sessionToken: sentToken })
    });
    const data = await res.json().catch(() => null);
    // Trang báo lỗi của Google thay vì câu trả lời: không biết việc vừa gửi đã làm xong hay chưa
    if (!data || typeof data !== 'object') return { ok: false, badReply: true, error: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.' };
    if (data.serverTime) syncServerClockOffset(data.serverTime);
    if (data.renewedToken) keepRenewedSession(sentToken, String(data.renewedToken));
    return data;
  } catch (e) {
    const isTimeout = e && e.name === 'AbortError';
    return { ok: false, offline: true, error: isTimeout ? 'Máy chủ phản hồi quá lâu (hết thời gian chờ). Vui lòng thử lại.' : 'Không kết nối được tới máy chủ đồng bộ.' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildCompactCloudRoomPayload(roomState) {
  if (!roomState || typeof roomState !== 'object') return null;
  return {
    ...roomState,
    members: (roomState.members || []).map(m => {
      const rawQr = typeof m.qrImage === 'string' ? m.qrImage.trim() : '';
      const safeQr = (rawQr.startsWith('data:image/') && rawQr.length <= 220000) ? rawQr : '';
      return {
        id: m.id,
        userId: m.userId || '',
        name: m.name,
        phone: m.phone || '',
        email: m.email || '',
        busyDays: Array.isArray(m.busyDays) ? m.busyDays : [],
        busyDaysUpdatedAt: Number(m.busyDaysUpdatedAt || 0),
        qrImage: safeQr
      };
    }),
    theme: undefined
  };
}

async function saveRoomToCloud(roomState, opts = {}) {
  if (!roomState || !roomState.roomCode) return { ok: false };
  const compact = buildCompactCloudRoomPayload(roomState);
  const data = await callCloudAuthApi({
    event: 'save_room',
    roomCode: roomState.roomCode,
    roomName: roomState.roomName,
    paymentDueDay: roomState.paymentDueDay || 5,
    monthlyBudget: roomState.monthlyBudget || 1500000,
    ownerMemberId: roomState.ownerMemberId || (roomState.members && roomState.members[0] ? roomState.members[0].id : ''),
    baseVersion: Number(roomState.version || 0),
    updatedBy: (currentUser && (currentUser.name || currentUser.phone)) || '',
    deletedIds: Array.isArray(opts.deletedIds) ? opts.deletedIds : [],
    dirty: (opts && opts.dirty && typeof opts.dirty === 'object') ? opts.dirty : null,
    forceReplace: !!opts.forceReplace,
    wantMyRoom: true,
    members: compact.members,
    roomState: compact
  });
  return data;
}

async function fetchRoomFromCloud(code, sinceVersion = 0, opts = {}) {
  if (!code) return opts.returnMeta ? { ok: false } : null;
  const data = await callCloudAuthApi({
    event: 'get_room',
    roomCode: code,
    sinceVersion: Number(sinceVersion || 0),
    wantMyRoom: !!opts.wantMyRoom
  });
  if (opts.returnMeta) return data;
  return (data && data.ok && data.room) ? data.room : null;
}

function syncUserRoomCodeToCloud(user) {
  if (!user || !user.roomCode) return;
  callCloudAuthApi({
    event: 'update_user_room',
    userId: user.id || '',
    phone: user.phone || '',
    roomCode: user.roomCode
  });
}

async function reviewJoinRequestOnCloud(requestId, action) {
  if (!currentUser || !state || !state.roomCode) return { ok: false, error: 'Chưa xác định phòng.' };
  // Phản hồi duyệt sẽ thay bản trên máy bằng bản máy chủ, nên phải gửi nốt thay đổi đang chờ trước
  if (hasPendingCloudSync() && getActiveAppsScriptUrl()) {
    await flushCloudRoomSync();
    if (isCloudSyncFlagged()) return { ok: false, error: 'Thay đổi trên máy chưa gửi xong. Hãy kiểm tra mạng rồi bấm lại sau vài giây.' };
  }
  const res = await callCloudAuthApi({
    event: 'review_join_request',
    roomCode: state.roomCode,
    requestId,
    action,
    actor: {
      userId: currentUser.id || '',
      phone: currentUser.phone || '',
      name: currentUser.name || ''
    }
  });
  if (res && res.ok && res.room && typeof applyCloudRoomToLocal === 'function') {
    applyCloudRoomToLocal(res.room, { preserveUiState: true });
    if (typeof syncScheduleAfterChange === 'function' && action === 'approve') {
      stampRoomMeta('scheduleGen'); // đúng lúc đó có người khác lưu phòng thì vẫn giữ lịch vừa xếp
      syncScheduleAfterChange();
      saveState();
    }
    renderAll();
    if (typeof renderMembersModal === 'function') renderMembersModal();
  }
  return res;
}

function finalizeSwitchToApprovedRoom(cloudRoom, targetCode, showNotice) {
  const myPhone = normalizePhone(currentUser.phone);
  const myId = currentUser.id || myPhone;
  // Gửi nốt thay đổi của phòng đang mở TRƯỚC khi đổi currentUser.roomCode và state
  const hadPending = typeof hasPendingCloudSync === 'function' && hasPendingCloudSync();
  const isSameRoom = !!(state && String(state.roomCode || '').toUpperCase() === targetCode);
  if (hadPending && typeof flushCloudRoomSync === 'function') flushCloudRoomSync();
  delete currentUser.pendingJoinRoomCode;
  currentUser.roomCode = targetCode;
  const acc = accounts.find(a => (currentUser.id && a.id === currentUser.id) || normalizePhone(a.phone) === myPhone);
  if (acc) {
    acc.roomCode = targetCode;
    saveAccounts(accounts);
  }
  saveSession(currentUser);
  syncUserRoomCodeToCloud(currentUser);
  // Đang ở đúng phòng này mà còn thay đổi chưa gửi thì giữ bản trên máy, lượt gửi ở trên sẽ tự gộp
  if (!(isSameRoom && hadPending)) applyCloudRoomToLocal(cloudRoom, { preserveUiState: false });
  applyTheme();
  renderAll();
  const joinInp = document.getElementById('joinCodeInput');
  if (joinInp) joinInp.value = '';
  if (typeof closeModal === 'function') closeModal('inviteModal');
  if (showNotice) showToast(`Chào mừng ${currentUser.name} đã vào phòng ${state.roomName} (${targetCode})!`, 'success');
  return true;
}

function joinCurrentUserToRoom(code, showNotice = true) {
  if (!currentUser) return false;
  const targetCode = String(code || '').trim().toUpperCase();
  if (!targetCode) {
    if (showNotice) showToast('Vui lòng nhập mã phòng hợp lệ.', 'error');
    return false;
  }

  const myPhone = normalizePhone(currentUser.phone);
  const myId = currentUser.id || myPhone;
  const rooms = loadRoomsMap();
  const localRoom = rooms[targetCode];
  const alreadyLocalMember = !!(localRoom && Array.isArray(localRoom.members) && localRoom.members.some(
    m => (m.userId && m.userId === myId) || (myPhone && normalizePhone(m.phone) === myPhone)
  ));

  // Luồng trực tuyến qua Supabase/Apps Script: LUÔN kiểm tra với máy chủ trước (tránh máy cũ tin cache sau khi bị xóa/Đặt lại phòng)
  const me = currentUser;
  if (showNotice) showToast(`Đang gửi yêu cầu tham gia phòng "${targetCode}"...`, 'dark');
  return callCloudAuthApi({
    event: 'request_join_room',
    roomCode: targetCode,
    user: {
      id: myId,
      name: currentUser.name,
      phone: currentUser.phone,
      email: currentUser.email || ''
    }
  }).then(res => {
    if (currentUser !== me) return false; // đã đăng xuất hoặc đổi tài khoản trong lúc chờ
    if (res && res.ok) {
      if (res.status === 'already_member' || res.status === 'joined') {
        finalizeSwitchToApprovedRoom(res.room, targetCode, showNotice);
        if (res.status === 'joined') { // phòng tắt duyệt: không có ai bấm duyệt nên máy của người mới tự xếp lại lịch trực có mình
          stampRoomMeta('scheduleGen');
          syncScheduleAfterChange();
          renderAll();
        }
        return true;
      }
      if (res.status === 'pending') {
        currentUser.pendingJoinRoomCode = targetCode;
        saveSession(currentUser);
        renderPendingJoinStatusBanner();
        const joinInp = document.getElementById('joinCodeInput');
        if (joinInp) joinInp.value = '';
        if (typeof closeModal === 'function') closeModal('inviteModal');
        showToast(
          res.alreadyRequested
            ? `Bạn đã gửi yêu cầu vào phòng ${res.roomName || targetCode} rồi. Vui lòng chờ Chủ phòng hoặc Phó phòng duyệt!`
            : `Đã gửi yêu cầu vào phòng ${res.roomName || targetCode}! Vui lòng chờ Chủ phòng hoặc Phó phòng duyệt.`,
          'success'
        );
        return true;
      }
    }

    // Đã cấu hình máy chủ nhưng mất mạng hoặc hết giờ chờ: KHÔNG tự ghi yêu cầu/thành viên vào bản trên máy
    if (res && (res.offline || res.badReply) && !res.unconfigured) {
      if (alreadyLocalMember) {
        const isOpenRoom = !!(state && String(state.roomCode || '').toUpperCase() === targetCode);
        if (!isOpenRoom) finalizeSwitchToApprovedRoom(loadRoomsMap()[targetCode] || localRoom, targetCode, showNotice);
        else if (showNotice) showToast('Bạn đang ở phòng này rồi. Hiện chưa có mạng nên chưa cập nhật được dữ liệu mới.', 'dark');
        return true;
      }
      showToast(`Chưa xác nhận được yêu cầu vào phòng "${targetCode}" vì mất mạng hoặc máy chủ phản hồi chậm. Khi có mạng, bạn bấm tham gia lại nhé (bấm lại không bị gửi trùng).`, 'error');
      return false;
    }

    // Chế độ chạy cục bộ (chưa cấu hình máy chủ): dùng phòng có sẵn trên cùng thiết bị
    if (res && res.unconfigured && localRoom) {
      if (alreadyLocalMember) {
        finalizeSwitchToApprovedRoom(localRoom, targetCode, showNotice);
        return true;
      }
      if (localRoom.requireJoinApproval !== false) {
        if (!Array.isArray(localRoom.joinRequests)) localRoom.joinRequests = [];
        if (!localRoom.joinRequests.some(r => (r.userId === myId) || (myPhone && normalizePhone(r.phone) === myPhone))) {
          localRoom.joinRequests.unshift({
            id: generateUid('jr'),
            userId: myId,
            name: currentUser.name,
            phone: currentUser.phone,
            email: currentUser.email || '',
            requestedAt: 'Vừa gửi',
            status: 'pending'
          });
          rooms[targetCode] = localRoom;
          saveRoomsMap(rooms);
        }
        showToast(`Đã gửi yêu cầu vào phòng ${localRoom.roomName} — đang chờ Chủ phòng/Phó phòng duyệt.`, 'success');
        return true;
      }
      localRoom.members.push({
        id: generateUid('m'),
        userId: myId,
        name: currentUser.name,
        phone: currentUser.phone,
        email: currentUser.email || '',
        busyDays: [],
        qrImage: ''
      });
      finalizeSwitchToApprovedRoom(localRoom, targetCode, showNotice);
      return true;
    }

    if (showNotice) {
      showToast((res && res.error) || `Không tìm thấy mã phòng "${targetCode}". Hãy nhờ chủ phòng mở "Mời QR" trước.`, 'error');
    }
    return false;
  });
}

function initAuthEvents() {
  initPasswordToggles();

  document.querySelectorAll('.auth-tab-btn').forEach(btn => {
    btn.onclick = () => {
      if (btn.dataset.authMode !== 'register') cancelReRegister();
      switchAuthMode(btn.dataset.authMode);
    };
  });

  const regPwInput = document.getElementById('regPassword');
  if (regPwInput) {
    regPwInput.oninput = (e) => updatePasswordRulesUI(e.target.value);
  }

  const regPhoneInput = document.getElementById('regPhone');
  const regEmailInput = document.getElementById('regEmail');
  const regSendOtpBtn = document.getElementById('regSendEmailOtpBtn');
  const regOtpRow = document.getElementById('regEmailOtpRow');
  const regOtpInput = document.getElementById('regEmailOtpInput');
  const regConfirmOtpBtn = document.getElementById('regConfirmEmailOtpBtn');

  const hasAuthServer = () => typeof getActiveAppsScriptUrl === 'function' && !!getActiveAppsScriptUrl();
  // Tài khoản đang tạo lại trên máy chủ thì không tính là trùng với chính nó
  const otherLocalAccounts = () => accounts.filter(
    a => !reRegisterAccount || normalizePhone(a.phone) !== normalizePhone(reRegisterAccount.phone)
  );

  const updateRegPhoneLive = () => {
    if (!regPhoneInput) return;
    const res = inspectVietnamPhone(regPhoneInput.value, {
      existingPhones: otherLocalAccounts().map(a => a.phone),
      duplicateMessage: 'Số điện thoại này đã được đăng ký tài khoản.'
    });
    const zaloLink = res.valid
      ? `<a href="https://zalo.me/${escapeHtml(res.normalized)}" target="_blank" rel="noopener" class="underline font-semibold text-brand-700">Thử mở Zalo</a>`
      : '';
    renderFieldFeedback('regPhoneFeedback', res, {
      okText: res.carrier ? `Đầu số ${res.carrier} hợp lệ.` : 'Số điện thoại hợp lệ.',
      extraHtml: zaloLink
    });
  };

  const updateRegEmailLive = () => {
    if (!regEmailInput) return;
    const raw = regEmailInput.value.trim();
    const res = inspectEmailAddress(raw, {
      existingEmails: otherLocalAccounts().map(a => a.email).filter(Boolean),
      duplicateMessage: 'Email này đã được đăng ký cho tài khoản khác.'
    });
    const isVerified = res.valid && verifiedRegEmail && verifiedRegEmail === res.normalized;
    const hasAppsScript = hasAuthServer();
    const isWaitingCode = res.valid && !isVerified && hasAppsScript && regOtpSentTo === res.normalized;
    if (regSendOtpBtn) {
      regSendOtpBtn.classList.toggle('hidden', !res.valid || isVerified || !hasAppsScript);
      if (!regSendOtpBtn.disabled) regSendOtpBtn.textContent = isWaitingCode ? 'Gửi lại' : 'Gửi mã';
    }
    if (regOtpRow) regOtpRow.classList.toggle('hidden', !isWaitingCode);
    const labelEl = document.getElementById('regEmailLabel');
    if (labelEl && !hasAppsScript) labelEl.textContent = 'Email (tùy chọn khi chưa gắn máy chủ)';
    let okText = 'Đã xác minh Gmail!';
    if (!hasAppsScript) okText = `${res.message} (Gắn APPS_SCRIPT_URL để bật gửi mã OTP thật)`;
    else if (isWaitingCode) okText = 'Nhập mã 6 số trong hộp thư Gmail này vào ô bên dưới.';
    else if (!isVerified) okText = `${res.message} Bấm "Gửi mã" để xác minh.`;
    renderFieldFeedback('regEmailFeedback', res, {
      okText,
      onApplySuggestion: (fixed) => {
        regEmailInput.value = fixed;
        updateRegEmailLive();
      }
    });
  };

  if (regPhoneInput) regPhoneInput.oninput = updateRegPhoneLive;
  if (regEmailInput) regEmailInput.oninput = updateRegEmailLive;

  if (regSendOtpBtn) {
    regSendOtpBtn.onclick = async () => {
      const email = regEmailInput.value.trim().toLowerCase();
      const name = (document.getElementById('regName')?.value || '').trim() || 'bạn';
      regSendOtpBtn.disabled = true;
      regSendOtpBtn.textContent = 'Đang gửi...';
      const resp = await callEmailOtpApi({ event: 'send_email_otp', email, name, purpose: 'Đăng ký tài khoản RoomMate Hub' });
      regSendOtpBtn.disabled = false;
      // Mất phản hồi hoặc phải chờ gửi lại thì mã có thể đã tới Gmail rồi: vẫn mở ô nhập mã
      const mayHaveCode = resp.ok || resp.code === 'otp_wait' || resp.noAnswer;
      if (mayHaveCode) {
        regOtpSentTo = email;
        saveRegOtpMemo({ email, name: document.getElementById('regName').value.trim(), phone: regPhoneInput.value.trim() });
      }
      updateRegEmailLive();
      if (mayHaveCode && !regOtpRow.classList.contains('hidden')) regOtpInput.focus();
      if (resp.ok) {
        showToast(`Đã gửi mã xác minh 6 số tới ${email}. Hãy kiểm tra hộp thư!`, 'success');
      } else if (resp.noAnswer) {
        showToast('Chưa nhận được phản hồi từ máy chủ. Nếu Gmail đã có mã thì nhập vào ô bên dưới, chưa có thì đợi 1 phút rồi bấm Gửi lại.', 'error');
      } else {
        showToast(`${resp.error || 'Không gửi được mã xác minh Email.'}${mayHaveCode ? ' Nếu Gmail đã có mã thì nhập vào ô bên dưới.' : ''}`, 'error');
      }
    };
  }

  const confirmRegOtp = async () => {
    if (regConfirmOtpBtn.disabled) return false;
    const email = regEmailInput.value.trim().toLowerCase();
    const code = (regOtpInput.value || '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) {
      showToast('Vui lòng nhập đủ 6 chữ số trong thư Gmail vừa nhận.', 'error');
      if (typeof triggerShake === 'function') triggerShake(regOtpRow);
      regOtpInput.focus();
      return false;
    }
    regConfirmOtpBtn.disabled = true;
    regConfirmOtpBtn.textContent = 'Kiểm tra...';
    const resp = await callEmailOtpApi({ event: 'verify_email_otp', email, code });
    regConfirmOtpBtn.disabled = false;
    regConfirmOtpBtn.textContent = 'Xác nhận mã';
    if (!resp.ok || !resp.verified) {
      showToast(resp.error || 'Mã OTP không đúng hoặc đã hết hạn.', 'error');
      return false;
    }
    verifiedRegEmail = email;
    regEmailProof = resp.emailProof || '';
    regOtpSentTo = '';
    saveRegOtpMemo(null);
    regOtpInput.value = '';
    updateRegEmailLive();
    showToast('Xác minh Gmail thành công!', 'success');
    return verifiedRegEmail === email;
  };
  if (regConfirmOtpBtn) regConfirmOtpBtn.onclick = confirmRegOtp;
  if (regOtpInput) {
    regOtpInput.onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      confirmRegOtp();
    };
  }

  const otpMemo = readRegOtpMemo();
  if (otpMemo && regEmailInput && !regEmailInput.value) {
    document.getElementById('regName').value = otpMemo.name || '';
    if (regPhoneInput) regPhoneInput.value = otpMemo.phone || '';
    regEmailInput.value = otpMemo.email;
    regOtpSentTo = otpMemo.email;
    updateRegPhoneLive();
  }
  updateRegEmailLive();

  // Bỏ dở việc tạo lại tài khoản: không để tên, số và mật khẩu của người đó nằm sẵn trong ô cho người dùng máy sau
  const cancelReRegister = () => {
    if (!reRegisterAccount) return;
    reRegisterAccount = null;
    document.getElementById('registerForm').reset();
    updatePasswordRulesUI('');
    updateRegPhoneLive();
    updateRegEmailLive();
  };

  // Đúng mật khẩu nhưng tài khoản chỉ còn trên máy này: tạo lại trên máy chủ cũng phải xác minh Gmail
  const startReRegister = (found, pass) => {
    reRegisterAccount = found;
    switchAuthMode('register');
    document.getElementById('regName').value = found.name || '';
    document.getElementById('regPassword').value = pass;
    document.getElementById('regConfirm').value = pass;
    regPhoneInput.value = found.phone || '';
    regEmailInput.value = found.email || '';
    updatePasswordRulesUI(pass);
    updateRegPhoneLive();
    updateRegEmailLive();
    showToast('Tài khoản này chưa có trên máy chủ. Hãy xác minh Gmail rồi bấm Tạo tài khoản để dùng tiếp, dữ liệu trên máy vẫn giữ nguyên.', 'dark');
  };

  document.getElementById('openForgotBtn').onclick = () => {
    document.getElementById('forgotStep1').classList.remove('hidden');
    document.getElementById('forgotStep2').classList.add('hidden');
    pendingResetPhone = null;
    pendingResetEmail = '';
    switchAuthMode('forgot');
  };

  document.getElementById('backToLoginBtn').onclick = () => switchAuthMode('login');

  document.getElementById('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const rawPhone = document.getElementById('loginPhone').value;
    const pass = document.getElementById('loginPassword').value;
    const loginPhoneCheck = inspectVietnamPhone(rawPhone);
    if (!loginPhoneCheck.valid) {
      showToast(loginPhoneCheck.message || 'Số điện thoại di động Việt Nam phải gồm đúng 10 chữ số hợp lệ.', 'error');
      return;
    }
    const phone = normalizePhone(rawPhone);
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const origBtnText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Đang đăng nhập...'; }

    let loggedUser = null;
    try {
      const cloudRes = await callCloudAuthApi({ event: 'login_user', phone, password: pass });
      if (cloudRes && cloudRes.ok && cloudRes.user) {
        loggedUser = { ...cloudRes.user, sessionToken: cloudRes.sessionToken || '' };
        // Đồng bộ cache cục bộ để máy này có thể đăng nhập nhanh kể cả khi mất mạng tạm thời
        const localIdx = accounts.findIndex(a => normalizePhone(a.phone) === phone);
        const salt = generateSalt(16);
        const pHash = await hashSecretAsync(pass, salt);
        const cachedAcc = {
          id: loggedUser.id || generateUid('u'),
          phone: loggedUser.phone || phone,
          name: loggedUser.name || 'Thành viên',
          email: loggedUser.email || '',
          emailVerified: !!loggedUser.emailVerified,
          roomCode: loggedUser.roomCode || '',
          passwordHash: pHash,
          passwordSalt: salt
        };
        if (localIdx !== -1) accounts[localIdx] = { ...accounts[localIdx], ...cachedAcc };
        else accounts.push(cachedAcc);
        saveAccounts(accounts);
      } else if (cloudRes && cloudRes.code === 'wrong_password') {
        showToast(cloudRes.error || 'Sai số điện thoại hoặc mật khẩu.', 'error');
        if (typeof triggerShake === 'function') triggerShake(document.querySelector('#authScreen .auth-card'));
        return;
      } else if (cloudRes && cloudRes.offline && !cloudRes.unconfigured) {
        showToast(cloudRes.error || 'Không thể kết nối máy chủ để đăng nhập. Vui lòng kiểm tra mạng và thử lại.', 'error');
        if (typeof triggerShake === 'function') triggerShake(document.querySelector('#authScreen .auth-card'));
        return;
      } else if (cloudRes && !cloudRes.unconfigured && cloudRes.code !== 'not_found') {
        // Máy chủ đang lỗi: cho vào bằng mật khẩu lưu trên máy thì không có phiên đăng nhập, mọi thứ ghi sau đó không được lưu lên máy chủ
        showToast(`Máy chủ đang gặp sự cố nên chưa đăng nhập được, không phải do sai mật khẩu. Vui lòng thử lại sau ít phút.${cloudRes.error && !cloudRes.badReply ? ` (${cloudRes.error})` : ''}`, 'error');
        return;
      } else {
        // Chưa cấu hình máy chủ, hoặc máy chủ không có tài khoản này nhưng máy đang dùng thì có
        const found = accounts.find(a => normalizePhone(a.phone) === phone);
        const ok = found ? await verifyAccountPassword(found, pass) : false;
        if (!ok) {
          showToast(accounts.length ? 'Sai số điện thoại hoặc mật khẩu.' : 'Sai số điện thoại/mật khẩu hoặc chưa có tài khoản trên hệ thống.', 'error');
          if (typeof triggerShake === 'function') triggerShake(document.querySelector('#authScreen .auth-card'));
          return;
        }
        if (cloudRes && !cloudRes.unconfigured) {
          startReRegister(found, pass);
          return;
        }
        if (!found.id) {
          found.id = generateUid('u');
          saveAccounts(accounts);
        }
        loggedUser = {
          id: found.id,
          phone: found.phone,
          name: found.name,
          email: found.email || '',
          emailVerified: !!found.emailVerified,
          roomCode: found.roomCode || ''
        };

      }

      if (typeof lockFeedbackAdmin === 'function') lockFeedbackAdmin(false);
      currentUser = {
        id: loggedUser.id,
        phone: loggedUser.phone,
        name: loggedUser.name,
        email: loggedUser.email || '',
        emailVerified: !!loggedUser.emailVerified,
        roomCode: loggedUser.roomCode || '',
        sessionToken: loggedUser.sessionToken || ''
      };
      saveSession(currentUser);
      sessionExpiredNoticeAt = 0;
      let removedFromRoom = false;

      // Nếu tài khoản đã có mã phòng -> ưu tiên đẩy và gộp dữ liệu chờ đồng bộ trên máy trước khi kéo bản mới nhất về
      if (currentUser.roomCode) {
        separateUnsentRoom(currentUser.roomCode);
        const roomsMap = typeof loadRoomsMap === 'function' ? loadRoomsMap() : {};
        const localRoom = roomsMap[currentUser.roomCode];
        if (localRoom) {
          state = localRoom;
          // Nạp đúng thay đổi chờ gửi của NGƯỜI VỪA ĐĂNG NHẬP, không dùng của người trước trên cùng điện thoại
          if (typeof reloadPendingSyncBuffersForScope === 'function') reloadPendingSyncBuffersForScope();
        }
        const hasPending = typeof hasPendingCloudSync === 'function' && hasPendingCloudSync();
        if (hasPending && localRoom && typeof flushCloudRoomSync === 'function') {
          await flushCloudRoomSync();
        } else {
          const roomRes = await fetchRoomFromCloud(currentUser.roomCode, 0, { returnMeta: true });
          removedFromRoom = !!roomRes && roomRes.code === 'not_member';
          const roomGone = removedFromRoom || (!!roomRes && roomRes.code === 'room_not_found');
          if (roomRes && roomRes.ok && roomRes.room) {
            applyCloudRoomToLocal(roomRes.room, { preserveUiState: false });
          } else if (!localRoom && !roomGone) {
            // Máy này chưa có bản lưu của phòng: dừng lại, KHÔNG để loadStateForUser tạo phòng trống
            currentUser = null;
            saveSession(null);
            showToast(`Đúng mật khẩu nhưng chưa tải được dữ liệu phòng. ${roomRes && roomRes.code === 'room_data_broken' ? roomRes.error : 'Hãy kiểm tra mạng rồi bấm Đăng nhập lại.'}`, 'error');
            return;
          }
        }
      }

      hideAuthScreen();
      if (typeof recordAdminLoginEvent === 'function') recordAdminLoginEvent(currentUser, 'Đăng nhập');
      renderAll();
      setTab(state.activeTab || 'dashboard');
      if (typeof startCloudRoomAutoPull === 'function') startCloudRoomAutoPull();
      showToast(`Xin chào ${currentUser.name}!`, 'success');
      // Phòng vừa tạo trên máy này thì gửi lên ngay, để máy khác đăng nhập vào đúng phòng đó. Phòng đã bị xóa khỏi thì kiểm tra ngay, không đợi 20 giây.
      if (!Number(state.version || 0)) pushRoomNow();
      else if (removedFromRoom) pullRoomFromCloudIfNewer(true);
    } finally {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origBtnText || 'Đăng nhập'; }
    }
  };

  let regLostPhone = ''; // số điện thoại của lần đăng ký bị mất câu trả lời: tài khoản có thể đã được tạo rồi
  const PHONE_TAKEN_HINT = 'Số điện thoại này đã có tài khoản. Nếu là số của bạn, hãy chuyển sang Đăng nhập, hoặc bấm "Quên mật khẩu".';
  // Tài khoản đã có trên máy chủ: đăng nhập như bình thường để lấy đúng phòng cũ
  const loginAfterRegister = async (regForm, phone, pass) => {
    regLostPhone = '';
    reRegisterAccount = null;
    verifiedRegEmail = '';
    regEmailProof = '';
    regForm.reset();
    updatePasswordRulesUI('');
    updateRegPhoneLive();
    updateRegEmailLive();
    switchAuthMode('login');
    const loginForm = document.getElementById('loginForm');
    document.getElementById('loginPhone').value = phone;
    document.getElementById('loginPassword').value = pass;
    await loginForm.onsubmit({ preventDefault() {}, target: loginForm });
  };

  document.getElementById('registerForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('regName').value.trim();
    const rawPhone = document.getElementById('regPhone').value.trim();
    const pass = document.getElementById('regPassword').value;
    const confirm = document.getElementById('regConfirm').value;
    const email = document.getElementById('regEmail').value.trim();

    if (!name || name.length < 2) {
      showToast('Vui lòng nhập đầy đủ họ và tên của bạn.', 'error');
      document.getElementById('regName').focus();
      return;
    }
    const phoneCheck = inspectVietnamPhone(rawPhone, {
      existingPhones: otherLocalAccounts().map(a => a.phone),
      duplicateMessage: 'Số điện thoại này đã được đăng ký.'
    });
    updateRegPhoneLive();
    if (!phoneCheck.valid) {
      showToast(phoneCheck.message || 'Số điện thoại không hợp lệ.', 'error');
      document.getElementById('regPhone').focus();
      return;
    }
    let normalizedEmail = '';
    if (!email && hasAuthServer()) {
      showToast('Vui lòng nhập Gmail để nhận mã xác minh. Tài khoản chỉ được tạo sau khi xác minh Gmail.', 'error');
      regEmailInput.focus();
      return;
    }
    if (email) {
      const emailCheck = inspectEmailAddress(email, {
        existingEmails: otherLocalAccounts().map(a => a.email).filter(Boolean),
        duplicateMessage: 'Email này đã được đăng ký cho tài khoản khác.'
      });
      updateRegEmailLive();
      if (!emailCheck.valid) {
        showToast(emailCheck.suggestion ? `${emailCheck.message} Ý bạn là ${emailCheck.suggestion}?` : emailCheck.message, 'error');
        document.getElementById('regEmail').focus();
        return;
      }
      normalizedEmail = emailCheck.normalized;
    }

    const phone = phoneCheck.normalized;
    const pwCheck = validateStrongPassword(pass);
    updatePasswordRulesUI(pass);
    if (!pwCheck.valid) {
      showToast(pwCheck.message, 'error');
      if (typeof triggerShake === 'function') triggerShake(document.getElementById('pwRulesBox'));
      document.getElementById('regPassword').focus();
      return;
    }
    if (pass !== confirm) {
      showToast('Mật khẩu xác nhận không khớp.', 'error');
      if (typeof triggerShake === 'function') triggerShake(document.getElementById('regConfirm'));
      document.getElementById('regConfirm').focus();
      return;
    }
    if (otherLocalAccounts().some(a => normalizePhone(a.phone) === phone)) {
      showToast('Số điện thoại này đã được đăng ký.', 'error');
      return;
    }
    if (hasAuthServer() && verifiedRegEmail !== normalizedEmail && regOtpSentTo !== normalizedEmail) {
      showToast('Bạn cần xác minh Gmail trước: bấm "Gửi mã", rồi nhập mã 6 số nhận được trong hộp thư.', 'error');
      if (typeof triggerShake === 'function') triggerShake(regSendOtpBtn);
      regSendOtpBtn.focus();
      return;
    }

    const regSubmitBtn = e.target.querySelector('button[type="submit"]');
    const origRegText = regSubmitBtn ? regSubmitBtn.textContent : '';
    if (regSubmitBtn) { regSubmitBtn.disabled = true; regSubmitBtn.textContent = 'Đang tạo tài khoản...'; }

    try {
      // Đã gửi mã nhưng chưa bấm "Xác nhận mã": kiểm tra luôn mã đang có trong ô
      if (hasAuthServer() && verifiedRegEmail !== normalizedEmail) {
        const confirmed = await confirmRegOtp();
        if (!confirmed || verifiedRegEmail !== normalizedEmail) return;
      }
      if (regLostPhone === phone) {
        const made = await callCloudAuthApi({ event: 'login_user', phone, password: pass });
        if (made.ok) {
          await loginAfterRegister(e.target, phone, pass);
          return;
        }
        if (made.code !== 'not_found') {
          showToast(made.code === 'wrong_password' ? PHONE_TAKEN_HINT : (made.error || 'Chưa kiểm tra được tài khoản. Vui lòng thử lại.'), 'error');
          return;
        }
        regLostPhone = '';
      }
      const redo = reRegisterAccount && normalizePhone(reRegisterAccount.phone) === phone ? reRegisterAccount : null;
      const salt = generateSalt(16);
      const passwordHash = await hashSecretAsync(pass, salt);
      const userId = (redo && redo.id) || generateUid('u');
      const emailVerified = !!(normalizedEmail && verifiedRegEmail === normalizedEmail);

      // Lưu tài khoản (chỉ lưu mật khẩu đã băm SHA-256 + salt) lên máy chủ
      const cloudReg = await callCloudAuthApi({
        event: 'register_user',
        id: userId,
        phone,
        name,
        email: normalizedEmail,
        emailVerified,
        emailProof: regEmailProof,
        roomCode: (redo && redo.roomCode) || '',
        passwordHash,
        passwordSalt: salt
      });
      if (cloudReg && !cloudReg.ok && !cloudReg.unconfigured) {
        if (cloudReg.code === 'email_not_verified') {
          verifiedRegEmail = '';
          regEmailProof = '';
          updateRegEmailLive();
        }
        const taken = cloudReg.code === 'phone_taken';
        if (taken || cloudReg.code === 'phone_or_email_taken') {
          const made = await callCloudAuthApi({ event: 'login_user', phone, password: pass });
          if (made.ok) {
            await loginAfterRegister(e.target, phone, pass);
            return;
          }
        }
        if (cloudReg.offline || cloudReg.badReply) {
          regLostPhone = phone;
          showToast(`${cloudReg.error} Chưa rõ tài khoản đã tạo xong chưa: hãy bấm "Tạo tài khoản" lần nữa, web sẽ tự kiểm tra.`, 'error');
          return;
        }
        showToast(taken ? PHONE_TAKEN_HINT : (cloudReg.error || 'Không thể đăng ký tài khoản trên hệ thống.'), 'error');
        return;
      }

      if (redo && cloudReg && cloudReg.ok) {
        await loginAfterRegister(e.target, phone, pass);
        return;
      }

      // Máy chủ có quyền cấp mã tài khoản khác nếu mã đề nghị đã có người dùng
      const finalUserId = (cloudReg && cloudReg.ok && cloudReg.user && cloudReg.user.id) || userId;
      const acc = { id: finalUserId, phone, passwordHash, passwordSalt: salt, name, email: normalizedEmail, emailVerified, roomCode: '' };
      accounts.push(acc);
      if (!saveAccounts(accounts)) {
        accounts.pop();
        return;
      }
      if (typeof lockFeedbackAdmin === 'function') lockFeedbackAdmin(false);
      currentUser = { id: finalUserId, phone, name, email: normalizedEmail, emailVerified, roomCode: '', sessionToken: (cloudReg && cloudReg.sessionToken) || '' };
      saveSession(currentUser);
      sessionExpiredNoticeAt = 0;
      verifiedRegEmail = '';
      regEmailProof = '';
      reRegisterAccount = null;
      e.target.reset();
      updatePasswordRulesUI('');
      updateRegPhoneLive();
      updateRegEmailLive();
      hideAuthScreen();
      if (state && state.roomCode) {
        currentUser.roomCode = state.roomCode;
        acc.roomCode = state.roomCode;
        saveAccounts(accounts);
        saveSession(currentUser);
        syncUserRoomCodeToCloud(currentUser);
        if (typeof flushCloudRoomSync === 'function') flushCloudRoomSync();
      }
      if (typeof recordAdminLoginEvent === 'function') recordAdminLoginEvent(currentUser, 'Đăng ký');
      renderAll();
      setTab('dashboard');
      if (typeof startCloudRoomAutoPull === 'function') startCloudRoomAutoPull();
      showToast(`Tạo tài khoản thành công! Phòng mới của ${name} đã sẵn sàng.`, 'success');
      if (typeof triggerConfetti === 'function') triggerConfetti();
    } finally {
      if (regSubmitBtn) { regSubmitBtn.disabled = false; regSubmitBtn.textContent = origRegText || 'Tạo tài khoản'; }
    }
  };

  // Secure password recovery: NEVER allow shared roomCode-only reset (prevents roommate account takeover)
  let pendingResetNeedsOtp = false;
  let pendingResetOtpVerified = false;
  document.getElementById('sendOtpBtn').onclick = async () => {
    const rawInput = (document.getElementById('forgotPhone').value || '').trim();
    if (!rawInput) {
      showToast('Vui lòng nhập số điện thoại hoặc Gmail đã đăng ký.', 'error');
      return;
    }
    const isEmailInput = rawInput.includes('@');
    let found = null;
    if (isEmailInput) {
      const normalizedEmail = rawInput.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail)) {
        showToast('Địa chỉ Gmail không hợp lệ.', 'error');
        return;
      }
      found = accounts.find(a => (a.email || '').trim().toLowerCase() === normalizedEmail);
    } else {
      if (!isValidVietnamPhone(rawInput)) {
        showToast('Vui lòng nhập số điện thoại hoặc Gmail hợp lệ.', 'error');
        return;
      }
      const phone = normalizePhone(rawInput);
      found = accounts.find(a => normalizePhone(a.phone) === phone);
    }
    // Tài khoản ghi tạm từ lần "Quên mật khẩu" trước không kèm Gmail: hỏi lại máy chủ, không kết luận là chưa gắn Email
    if (found && !found.email && hasAuthServer()) found = null;
    if (!found) {
      const cloudFind = await callCloudAuthApi({ event: 'find_user_for_reset', identifier: rawInput });
      if ((cloudFind.offline || cloudFind.badReply) && !cloudFind.unconfigured) {
        showToast(cloudFind.error, 'error'); // chưa hỏi được máy chủ thì không được nói là không có tài khoản
        return;
      }
      if (cloudFind && cloudFind.ok && cloudFind.user) {
        found = cloudFind.user;
        // Tìm bằng Gmail thì máy chủ không cho biết SĐT: các bước sau dùng chính Gmail vừa nhập
        if (!found.phone) found = { ...found, resetEmail: rawInput.toLowerCase() };
        else if (!accounts.some(a => normalizePhone(a.phone) === normalizePhone(found.phone))) {
          accounts.push({ id: found.id, name: found.maskedName || found.name || 'Thành viên', phone: found.phone, email: found.email || '', roomCode: '' });
          saveAccounts(accounts);
        }
      }
    }
    if (!found) {
      showToast(isEmailInput ? 'Không tìm thấy tài khoản với Gmail này.' : 'Không tìm thấy tài khoản với số điện thoại này.', 'error');
      return;
    }
    const accountHasEmail = !!(found.email || found.hasEmail);
    if (!accountHasEmail) {
      showToast('Tài khoản này chưa gắn Email nên không hỗ trợ khôi phục tự động (không dùng Mã phòng chung để tránh bị chiếm tài khoản).', 'error');
      return;
    }
    pendingResetPhone = normalizePhone(found.phone);
    pendingResetEmail = found.resetEmail || '';
    pendingResetNeedsOtp = false;
    pendingResetOtpVerified = false;
    const hintEl = document.getElementById('forgotStep2Hint');
    const otpInput = document.getElementById('forgotOtpInput');
    const hasAppsScript = typeof getActiveAppsScriptUrl === 'function' && !!getActiveAppsScriptUrl();

    if (hasAppsScript) {
      const btn = document.getElementById('sendOtpBtn');
      btn.disabled = true;
      btn.textContent = 'Đang gửi mã OTP...';
      const resp = await callEmailOtpApi({
        event: 'send_email_otp',
        email: found.email || '',
        ...(pendingResetEmail ? { resetEmail: pendingResetEmail } : { resetPhone: found.phone }),
        name: found.name || 'bạn',
        purpose: 'Khôi phục mật khẩu RoomMate Hub'
      });
      btn.disabled = false;
      btn.textContent = 'Tiếp tục xác minh';
      if (!resp.ok) {
        showToast(resp.error || 'Không gửi được mã OTP về Gmail. Vui lòng thử lại.', 'error');
        return;
      }
      pendingResetNeedsOtp = true;
      if (hintEl) hintEl.innerHTML = `Đã gửi <strong>mã OTP 6 số</strong> tới Gmail đã đăng ký của tài khoản này. Nhập mã OTP bên dưới để đặt lại mật khẩu.`;
      if (otpInput) otpInput.placeholder = 'Nhập mã OTP 6 số từ Gmail';
      showToast('Đã gửi mã OTP 6 số về Gmail đăng ký!', 'success');
    } else {
      if (hintEl) hintEl.innerHTML = `Chế độ cục bộ: nhập chính xác <strong>Email đã đăng ký</strong> của tài khoản này để xác minh (không chấp nhận Mã phòng dùng chung).`;
      if (otpInput) otpInput.placeholder = 'Nhập Email đã đăng ký của tài khoản';
    }

    document.getElementById('forgotStep1').classList.add('hidden');
    document.getElementById('forgotStep2').classList.remove('hidden');
  };

  document.getElementById('forgotStep2').onsubmit = async (e) => {
    e.preventDefault();
    const verifyVal = (document.getElementById('forgotOtpInput').value || '').trim();
    const newPass = document.getElementById('forgotNewPass').value;
    const acc = pendingResetPhone ? accounts.find(a => normalizePhone(a.phone) === pendingResetPhone) : null;
    if (!acc && !pendingResetEmail) {
      showToast('Phiên khôi phục không hợp lệ.', 'error');
      return;
    }
    const pwCheck = validateStrongPassword(newPass);
    if (!pwCheck.valid) {
      showToast(pwCheck.message, 'error');
      document.getElementById('forgotNewPass').focus();
      return;
    }
    if (pendingResetNeedsOtp && !pendingResetOtpVerified) {
      if (!/^\d{6}$/.test(verifyVal)) {
        showToast('Vui lòng nhập đủ 6 chữ số OTP từ Gmail.', 'error');
        if (typeof triggerShake === 'function') triggerShake(document.getElementById('forgotOtpInput'));
        return;
      }
    } else if (!pendingResetNeedsOtp) {
      const matchEmail = acc.email && verifyVal.toLowerCase() === acc.email.trim().toLowerCase();
      if (!matchEmail) {
        showToast('Email đã đăng ký không khớp. Không thể đặt lại mật khẩu.', 'error');
        if (typeof triggerShake === 'function') triggerShake(document.getElementById('forgotOtpInput'));
        return;
      }
    }
    const salt = generateSalt(16);
    const newHash = await hashSecretAsync(newPass, salt);
    const resetResp = await callCloudAuthApi({
      event: 'reset_user_password',
      ...(acc ? { phone: acc.phone } : { resetEmail: pendingResetEmail }),
      otpCode: verifyVal,
      passwordHash: newHash,
      passwordSalt: salt
    });
    // Web chưa gắn máy chủ: đã đối chiếu đúng Email ở trên nên đổi mật khẩu ngay trên máy này
    const localOnly = !!(resetResp && resetResp.unconfigured) && !pendingResetNeedsOtp;
    if (!localOnly && (!resetResp || !resetResp.ok)) {
      const errMsg = resetResp && resetResp.offline
        ? 'Cần có kết nối mạng để xác thực mã OTP Gmail trên máy chủ trước khi đặt lại mật khẩu.'
        : ((resetResp && resetResp.error) || 'Mã OTP Gmail không hợp lệ hoặc đã hết hạn.');
      showToast(errMsg, 'error');
      if (typeof triggerShake === 'function') triggerShake(document.getElementById('forgotOtpInput'));
      return;
    }
    if (acc) { // đặt lại bằng Gmail trên máy lạ thì chưa có tài khoản lưu ở máy này, đăng nhập xong sẽ có
      acc.passwordSalt = salt;
      acc.passwordHash = newHash;
      delete acc.password;
      saveAccounts(accounts);
    }
    pendingResetPhone = null;
    pendingResetEmail = '';
    pendingResetNeedsOtp = false;
    pendingResetOtpVerified = false;
    e.target.reset();
    switchAuthMode('login');
    showToast('Đặt lại mật khẩu thành công! Bạn có thể đăng nhập lại.', 'success');
  };

  let isLoggingOut = false;
  const doLogout = async () => {
    if (isLoggingOut) return;
    if (!window.confirm('Bạn có chắc muốn đăng xuất khỏi tài khoản hiện tại?')) return;
    isLoggingOut = true;
    try {
      const me = currentUser;
      if (hasPendingCloudSync()) showToast('Đang gửi nốt thay đổi trước khi đăng xuất...', 'dark');
      const allSent = await flushPendingBeforeLeave(5000);
      if (currentUser !== me) return;
      if (!allSent && !window.confirm('Còn thay đổi chưa gửi được lên máy chủ. Nếu đăng xuất bây giờ, thay đổi vẫn nằm trên máy này và sẽ gửi khi bạn đăng nhập lại ở đây. Vẫn đăng xuất?')) {
        scheduleCloudRoomSync();
        return;
      }
    } finally {
      isLoggingOut = false;
    }
    currentUser = null;
    saveSession(null);
    if (typeof stopCloudRoomAutoSync === 'function') stopCloudRoomAutoSync();
    if (typeof reloadPendingSyncBuffersForScope === 'function') reloadPendingSyncBuffersForScope();
    if (typeof resetAIChatBox === 'function') resetAIChatBox();
    showAuthScreen('login');
  };
  document.getElementById('logoutBtnDesktop').onclick = doLogout;
  document.getElementById('logoutBtnMobile').onclick = doLogout;
}


// homeRoom: phòng hiện tại của tài khoản (ví dụ phòng mà máy kia đã tạo) thì mở phòng đó. Không có thì tạo phòng mới.
function handleRemovedFromRoom(reasonMsg, homeRoom = null) {
  if (!currentUser) return;
  if (typeof stopCloudRoomAutoSync === 'function') stopCloudRoomAutoSync();
  if (typeof discardPendingForCurrentScope === 'function') discardPendingForCurrentScope();
  const oldCode = currentUser.roomCode || '';
  const openTab = state && state.activeTab;
  if (oldCode && typeof loadRoomsMap === 'function' && typeof saveRoomsMap === 'function') {
    const roomsMap = loadRoomsMap();
    if (roomsMap[oldCode]) {
      delete roomsMap[oldCode];
      saveRoomsMap(roomsMap);
    }
  }
  const newCode = homeRoom ? String(homeRoom.roomCode).toUpperCase() : generateRoomCode();
  currentUser.roomCode = newCode;
  saveSession(currentUser);
  const myPhone = normalizePhone(currentUser.phone);
  const acc = accounts.find(a => (currentUser.id && a.id === currentUser.id) || normalizePhone(a.phone) === myPhone);
  if (acc && acc.roomCode === oldCode) {
    acc.roomCode = newCode;
    saveAccounts(accounts);
  }
  if (typeof showToast === 'function') {
    showToast((reasonMsg || 'Bạn đã được xóa khỏi phòng này.') + (homeRoom ? ' Đang mở phòng hiện tại của bạn.' : ''), 'error');
  }
  if (homeRoom) {
    applyCloudRoomToLocal(homeRoom, { preserveUiState: true });
  } else {
    state = createDefaultState(currentUser, newCode);
    state.activeTab = openTab || state.activeTab;
    pushRoomNow(); // máy chủ ghi phòng mới vào tài khoản, đăng nhập ở máy khác sẽ vào đúng phòng này
  }
  if (typeof startCloudRoomAutoPull === 'function') startCloudRoomAutoPull(); // phòng mới cũng cần tự đồng bộ
  if (typeof renderAll === 'function') renderAll();
}

function renderPendingJoinStatusBanner() {
  const host = document.getElementById('pendingJoinStatusBanner');
  if (!host) return;
  const pendingCode = currentUser && currentUser.pendingJoinRoomCode ? String(currentUser.pendingJoinRoomCode).trim().toUpperCase() : '';
  if (!pendingCode) {
    host.classList.add('hidden');
    host.innerHTML = '';
    return;
  }
  host.classList.remove('hidden');
  host.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 shadow-sm">
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <i data-lucide="clock-4" class="w-4 h-4"></i>
        </span>
        <div class="min-w-0">
          <p class="text-xs font-bold">Đang chờ duyệt vào phòng <span class="font-mono">${escapeHtml(pendingCode)}</span></p>
          <p class="text-[11px] text-amber-800">Yêu cầu đã gửi tới Chủ phòng / Phó phòng. Bạn sẽ tự động vào phòng ngay khi được duyệt.</p>
        </div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button type="button" id="checkPendingJoinNowBtn" class="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition">Kiểm tra lại</button>
        <button type="button" id="cancelPendingJoinBannerBtn" class="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition">Ẩn</button>
      </div>
    </div>
  `;
  if (window.lucide) lucide.createIcons();
  const chkBtn = document.getElementById('checkPendingJoinNowBtn');
  if (chkBtn) {
    chkBtn.onclick = async () => {
      chkBtn.disabled = true;
      chkBtn.textContent = 'Đang kiểm tra...';
      const ok = typeof checkPendingJoinApproval === 'function' ? await checkPendingJoinApproval() : false;
      chkBtn.disabled = false;
      chkBtn.textContent = 'Kiểm tra lại';
      if (!ok) showToast(`Phòng ${pendingCode} vẫn đang chờ Chủ/Phó phòng duyệt.`, 'dark');
      else renderPendingJoinStatusBanner();
    };
  }
  const cancelBtn = document.getElementById('cancelPendingJoinBannerBtn');
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      delete currentUser.pendingJoinRoomCode;
      saveSession(currentUser);
      renderPendingJoinStatusBanner();
    };
  }
}
