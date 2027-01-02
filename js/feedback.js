/* ==========================================================================
   feedback.js - Góp ý riêng tư (Người khác không thấy Feedback của nhau;
                 chỉ Chủ sở hữu/Quản trị viên mới nhận & mở xem được)
   ========================================================================== */

let fbSelectedType = 'review';
let fbSelectedRating = 5;
let fbFilter = 'all';
let fbAdminUnlocked = false;
let fbShowReceiverConfig = false;
let fbResult = null; // góp ý vừa gửi và phòng, người đã gửi nó; giữ lại để bấm "Gửi lại"

function hashFeedbackPinLegacy(pin) {
  const str = 'rmhub_fb_salt::' + String(pin || '').trim();
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'p_' + (h >>> 0).toString(16);
}

function hashFeedbackPin(pin) {
  if (typeof hashSecretSync === 'function') {
    return 's256_' + hashSecretSync(String(pin || '').trim(), 'rmhub_fb_salt_v2');
  }
  return hashFeedbackPinLegacy(pin);
}

function verifyFeedbackPin(pin, storedHash) {
  if (!storedHash) return false;
  if (storedHash.startsWith('s256_')) {
    return hashFeedbackPin(pin) === storedHash;
  }
  return hashFeedbackPinLegacy(pin) === storedHash;
}

function getFeedbackAdminConfig() {
  if (!state.feedbackAdmin || typeof state.feedbackAdmin !== 'object') {
    state.feedbackAdmin = { ownerPhone: '', ownerEmail: '', webhookUrl: '', pinHash: '' };
  }
  const cfg = (typeof FEEDBACK_OWNER_CONFIG !== 'undefined') ? FEEDBACK_OWNER_CONFIG : {};
  const fixedUrl = (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL : '').trim();
  const webhookUrl = (fixedUrl || cfg.webhookUrl || state.feedbackAdmin.webhookUrl || '').trim();
  const pinHash = state.feedbackAdmin.pinHash || (cfg.defaultAdminPin ? hashFeedbackPin(cfg.defaultAdminPin) : '');
  return { webhookUrl, pinHash };
}

function isCurrentUserFeedbackOwner() {
  if (!currentUser) return false;
  if (typeof isCurrentUserRoomOwner === 'function') return isCurrentUserRoomOwner();
  return false;
}

function lockFeedbackAdmin(shouldRender = true) {
  fbAdminUnlocked = false;
  fbShowReceiverConfig = false;
  const kpiEl = document.getElementById('feedbackKpiGrid');
  const listEl = document.getElementById('feedbackList');
  if (kpiEl) kpiEl.innerHTML = '';
  if (listEl) listEl.innerHTML = '';
  if (shouldRender && state) renderFeedback();
}

function syncFeedbackFormUI() {
  document.querySelectorAll('.fb-type-btn').forEach(btn => {
    const active = btn.dataset.fbType === fbSelectedType;
    btn.className = `fb-type-btn py-2 px-1.5 rounded-xl border text-[11px] font-semibold transition ${
      active ? 'bg-brand-50 border-brand-200 text-brand-700 shadow-xs' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
    }`;
  });
  document.querySelectorAll('.fb-star').forEach(btn => {
    const n = Number(btn.dataset.star);
    btn.className = `fb-star inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-2xl leading-none rounded-lg transition ${n <= fbSelectedRating ? 'text-amber-400' : 'text-slate-300'}`;
  });
  const lbl = document.getElementById('fbStarLabel');
  if (lbl) lbl.textContent = FB_STAR_LABELS[fbSelectedRating] || '';
  const authorEl = document.getElementById('fbAuthor');
  if (authorEl && !authorEl.value && currentUser) authorEl.value = currentUser.name;
}

function renderFeedbackDeliveryBadge() {
  const badge = document.getElementById('fbPrivateDeliveryNote');
  if (!badge) return;
  const admin = getFeedbackAdminConfig();
  if (admin.webhookUrl) {
    badge.innerHTML = `<i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i><span>Phản hồi sẽ được ghi vào Google Sheet của web, thành viên khác không xem được.</span>`;
  } else {
    badge.innerHTML = `<i data-lucide="info" class="w-3.5 h-3.5 text-amber-600 shrink-0"></i><span>Chưa gắn Google Apps Script: phản hồi chỉ lưu cục bộ trên trình duyệt này (không gửi ra dịch vụ bên ngoài).</span>`;
  }
}

function renderFeedbackAdminSection() {
  const admin = getFeedbackAdminConfig();
  const isOwner = isCurrentUserFeedbackOwner();

  const toggleBtn = document.getElementById('openFbAdminBtn');
  const adminPanel = document.getElementById('fbAdminPanel');
  const kpiEl = document.getElementById('feedbackKpiGrid');
  const listEl = document.getElementById('feedbackList');
  const receiverBox = document.getElementById('fbReceiverConfigBox');

  if (!isOwner) {
    fbAdminUnlocked = false;
    if (toggleBtn) toggleBtn.classList.add('hidden');
    if (adminPanel) adminPanel.classList.add('hidden');
    if (kpiEl) kpiEl.innerHTML = '';
    if (listEl) listEl.innerHTML = '';
    return;
  }

  if (toggleBtn) {
    toggleBtn.classList.remove('hidden');
    toggleBtn.innerHTML = fbAdminUnlocked
      ? `<i data-lucide="lock-open" class="w-3.5 h-3.5"></i><span>Đang mở Hộp thư của tôi</span>`
      : `<i data-lucide="key-round" class="w-3.5 h-3.5"></i><span>Hộp thư của tôi (Chủ phòng)</span>`;
  }

  if (!fbAdminUnlocked) {
    if (adminPanel) adminPanel.classList.add('hidden');
    if (kpiEl) kpiEl.innerHTML = '';
    if (listEl) listEl.innerHTML = '';
    return;
  }

  if (adminPanel) adminPanel.classList.remove('hidden');
  if (receiverBox) receiverBox.classList.toggle('hidden', !fbShowReceiverConfig);

  const hasServer = !!getActiveAppsScriptUrl();
  const receiverDesc = document.getElementById('fbReceiverDesc');
  document.querySelectorAll('[data-fb-no-server]').forEach(el => el.classList.toggle('hidden', hasServer));
  if (receiverDesc) {
    receiverDesc.textContent = hasServer
      ? 'Góp ý từ mọi máy đang tự ghi vào Google Sheet của web, bạn không cần cài gì thêm. Ở đây chỉ để đổi mã PIN hộp thư.'
      : 'Web chưa gắn máy chủ. Điền URL Google Apps Script hoặc Formspree của bạn để nhận góp ý gửi từ máy khác.';
  }
  const hookInput = document.getElementById('fbAdminWebhookInput');
  const statusPill = document.getElementById('fbDeliveryStatusPill');
  if (hookInput) hookInput.value = state.feedbackAdmin.webhookUrl || '';
  if (statusPill) {
    if (admin.webhookUrl) {
      statusPill.textContent = 'Đã bật: Google Sheets (Apps Script)';
      statusPill.className = 'text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
    } else {
      statusPill.textContent = 'Chỉ lưu cục bộ trên máy này';
      statusPill.className = 'text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200';
    }
  }

  const list = state.feedbacks || [];
  const total = list.length;
  const avg = total ? (list.reduce((s, f) => s + (Number(f.rating) || 0), 0) / total).toFixed(1) : '0.0';
  const satisfiedCount = list.filter(f => (Number(f.rating) || 0) >= 4).length;
  const satisfiedPct = total ? Math.round((satisfiedCount / total) * 100) : 0;
  const bugCount = list.filter(f => f.type === 'bug').length;

  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="card kpi-card p-3.5">
        <p class="text-[11px] font-medium text-slate-500">Tổng phiếu Feedback</p>
        <p class="text-lg font-extrabold text-slate-900 mt-1 num-tabular" data-count-target="${total}" data-count-format="int" data-count-key="fb_total">${total}</p>
        <p class="text-[11px] text-slate-500 mt-0.5">Chỉ mình bạn xem được</p>
      </div>
      <div class="card kpi-card p-3.5">
        <p class="text-[11px] font-medium text-slate-500">Điểm trung bình</p>
        <p class="text-lg font-extrabold text-amber-500 mt-1 num-tabular" data-count-target="${avg}" data-count-format="star" data-count-key="fb_avg">${avg} / 5 ★</p>
        <p class="text-[11px] text-slate-500 mt-0.5">${total} lượt đánh giá</p>
      </div>
      <div class="card kpi-card p-3.5">
        <p class="text-[11px] font-medium text-slate-500">Tỷ lệ hài lòng (4–5★)</p>
        <p class="text-lg font-extrabold text-brand-700 mt-1 num-tabular" data-count-target="${satisfiedPct}" data-count-format="pct" data-count-key="fb_pct">${satisfiedPct}%</p>
        <p class="text-[11px] text-slate-500 mt-0.5">Mục tiêu: ≥ 85%</p>
      </div>
      <div class="card kpi-card p-3.5">
        <p class="text-[11px] font-medium text-slate-500">Báo lỗi cần xử lý</p>
        <p class="text-lg font-extrabold ${bugCount > 0 ? 'text-rose-600' : 'text-brand-700'} mt-1 num-tabular" data-count-target="${bugCount}" data-count-format="int" data-count-key="fb_bug">${bugCount}</p>
        <p class="text-[11px] text-slate-500 mt-0.5">${list.filter(f => f.type === 'feature').length} đề xuất bổ sung</p>
      </div>
    `;
  }

  document.querySelectorAll('.fb-filter-btn').forEach(btn => {
    const active = btn.dataset.fbFilter === fbFilter;
    btn.className = `fb-filter-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
      active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
    }`;
  });

  const filtered = fbFilter === 'all' ? list : list.filter(f => f.type === fbFilter);
  if (listEl) {
    if (!filtered.length) {
      listEl.innerHTML = `<p class="text-xs text-slate-500 py-8 text-center">Chưa có phản hồi nào trong hộp thư riêng của bạn.</p>`;
    } else {
      listEl.innerHTML = filtered.map(f => {
        const meta = FB_TYPE_META[f.type] || FB_TYPE_META.review;
        const rating = Math.max(1, Math.min(5, Number(f.rating) || 5));
        const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
        const stCls = f.status === 'Đã xử lý'
          ? 'bg-brand-50 text-brand-700 border-brand-200'
          : f.status === 'Đang xem'
            ? 'bg-amber-50 text-amber-700 border-amber-200'
            : 'bg-slate-100 text-slate-600 border-slate-200';
        const deliveryTag = f.deliveredVia
          ? `<span class="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">${escapeHtml(f.deliveredVia)}</span>`
          : `<span class="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Lưu cục bộ</span>`;
        return `
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-2 hover:border-brand-200 transition">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.cls}">${meta.label}</span>
                <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">${escapeHtml(f.feature)}</span>
                <span class="text-xs text-amber-400 tracking-tight">${stars}</span>
                ${deliveryTag}
              </div>
              <span class="text-[11px] text-slate-400">${fmtDateVN(f.createdAt)}</span>
            </div>
            <p class="text-xs text-slate-800 leading-relaxed whitespace-pre-line">${escapeHtml(f.content)}</p>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span class="text-[11px] font-semibold text-slate-600">Người gửi: ${escapeHtml(f.author || 'Ẩn danh')}${f.senderPhone ? ` (${escapeHtml(f.senderPhone)})` : ''}</span>
              <div class="flex items-center gap-2">
                <select data-fb-status="${escapeHtml(f.id)}" class="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border ${stCls}">
                  <option value="Mới" ${f.status === 'Mới' ? 'selected' : ''}>Mới</option>
                  <option value="Đang xem" ${f.status === 'Đang xem' ? 'selected' : ''}>Đang xem</option>
                  <option value="Đã xử lý" ${f.status === 'Đã xử lý' ? 'selected' : ''}>Đã xử lý</option>
                </select>
                <button data-del-fb="${escapeHtml(f.id)}" class="rmh-touch-danger text-xs text-rose-500 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg font-medium transition">Xóa</button>
              </div>
            </div>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('[data-fb-status]').forEach(sel => {
        sel.onchange = () => {
          const item = state.feedbacks.find(x => x.id === sel.dataset.fbStatus);
          if (item) {
            item.status = sel.value;
            markRoomDirty('feedbackIds', item.id);
            saveState();
            renderFeedbackAdminSection();
          }
        };
      });

      listEl.querySelectorAll('[data-del-fb]').forEach(btn => {
        btn.onclick = () => {
          if (!window.confirm('Xóa phản hồi này khỏi hộp thư?')) return;
          if (typeof trackDeletedRoomItem === 'function') trackDeletedRoomItem(btn.dataset.delFb);
          state.feedbacks = state.feedbacks.filter(x => x.id !== btn.dataset.delFb);
          saveState();
          renderFeedbackAdminSection();
          showToast('Đã xóa phản hồi khỏi hộp thư.', 'dark');
        };
      });
    }
  }

  if (typeof animateCountTargetsIn === 'function' && kpiEl) animateCountTargetsIn(kpiEl);
}

function renderFeedback() {
  if (fbResult && fbResult.scope !== getPendingScopeKey()) closeFeedbackResult();
  syncFeedbackFormUI();
  renderFeedbackDeliveryBadge();
  renderFeedbackAdminSection();
  if (window.lucide) lucide.createIcons();
}

function openFeedbackPinModal() {
  if (!isCurrentUserFeedbackOwner()) {
    showToast('Chỉ Chủ sở hữu mới có quyền xem hộp thư Feedback.', 'error');
    return;
  }
  const admin = getFeedbackAdminConfig();
  const isSetup = !admin.pinHash;
  const titleEl = document.getElementById('fbPinModalTitle');
  const descEl = document.getElementById('fbPinModalDesc');
  const confirmWrap = document.getElementById('fbPinConfirmWrap');
  const submitBtn = document.getElementById('fbPinSubmitBtn');
  const pinInput = document.getElementById('fbPinInput');
  const pinConfirm = document.getElementById('fbPinConfirmInput');

  if (pinInput) pinInput.value = '';
  if (pinConfirm) pinConfirm.value = '';
  if (typeof resetAllPasswordVisibility === 'function') resetAllPasswordVisibility();

  if (isSetup) {
    titleEl.textContent = 'Đặt Mã PIN Hộp thư riêng';
    descEl.textContent = 'Tạo mã PIN (tối thiểu 4 ký tự) để bảo vệ hộp thư Feedback (băm SHA-256).';
    confirmWrap.classList.remove('hidden');
    if (pinConfirm) pinConfirm.required = true;
    submitBtn.textContent = 'Lưu PIN & Mở hộp thư';
  } else {
    titleEl.textContent = 'Mở Hộp thư Feedback của tôi';
    descEl.textContent = 'Nhập Mã PIN Quản trị để xem các phản hồi gửi tới bạn.';
    confirmWrap.classList.add('hidden');
    if (pinConfirm) pinConfirm.required = false;
    submitBtn.textContent = 'Mở khóa hộp thư';
  }
  openModal('fbPinModal');
  setTimeout(() => { if (pinInput) pinInput.focus(); }, 60);
}

async function deliverPrivateFeedbackToOwner(fb) {
  const { webhookUrl } = getFeedbackAdminConfig();
  if (!webhookUrl) return { sent: false, error: '' };
  const payload = {
    event: 'private_feedback',
    feedbackId: fb.id, // bấm "Gửi lại" thì máy chủ nhận ra góp ý cũ, không ghi thêm dòng
    room: state.roomName,
    roomCode: state.roomCode,
    typeCode: fb.type,
    type: (FB_TYPE_META[fb.type] || FB_TYPE_META.review).label,
    rating: `${fb.rating}/5 ★`,
    author: fb.anonymous ? 'Ẩn danh' : (fb.author || 'Ẩn danh'),
    senderPhone: fb.anonymous ? '' : (fb.senderPhone || ''),
    feature: fb.feature,
    content: fb.content,
    createdAt: fb.createdAt
  };
  if (webhookUrl === getActiveAppsScriptUrl()) {
    const res = await callCloudAuthApi(payload);
    return { sent: res.ok === true, error: res.error || '' };
  }

  // Webhook riêng do Chủ phòng tự gắn: không gửi kèm mã chung hay phiên đăng nhập của web
  try {
    const isFormspree = webhookUrl.includes('formspree.io');
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: isFormspree
        ? { 'Content-Type': 'application/json', Accept: 'application/json' }
        : { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => null);
    return { sent: res.ok && (!data || data.ok !== false), error: (data && data.error) || '' };
  } catch (e) {
    return { sent: false, error: 'Không kết nối được tới nơi nhận góp ý.' };
  }
}

function closeFeedbackResult() {
  fbResult = null;
  document.getElementById('fbSubmitSuccessBox').className = 'hidden';
  document.getElementById('feedbackForm').classList.remove('hidden');
}

function showFeedbackResult(fb, result) {
  const canResend = !result.sent && !!getFeedbackAdminConfig().webhookUrl;
  const view = result.sent
    ? { box: 'bg-emerald-50/70 border-emerald-200', mark: 'bg-emerald-100 text-emerald-700', icon: 'check-circle-2', title: 'Đã gửi phản hồi riêng tư thành công!', text: 'Cảm ơn bạn đã đóng góp. Phản hồi đã tới người quản lý web, thành viên khác không xem được.' }
    : canResend
      ? { box: 'bg-amber-50/70 border-amber-200', mark: 'bg-amber-100 text-amber-700', icon: 'cloud-off', title: 'Chưa gửi được tới người quản lý web', text: `${result.error} Góp ý của bạn vẫn được lưu trong phòng, chỉ Chủ phòng đọc được.`.trim() }
      : { box: 'bg-amber-50/70 border-amber-200', mark: 'bg-amber-100 text-amber-700', icon: 'hard-drive', title: 'Đã lưu góp ý trên máy này', text: 'Web chưa gắn máy chủ nên góp ý chưa được gửi đi đâu.' };
  const box = document.getElementById('fbSubmitSuccessBox');
  fbResult = { fb, scope: getPendingScopeKey() };
  document.getElementById('feedbackForm').classList.add('hidden');
  box.className = `py-6 px-4 rounded-2xl border text-center space-y-3 ${view.box}`;
  box.innerHTML = `
    <div class="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center ${view.mark}">
      <i data-lucide="${view.icon}" class="w-6 h-6"></i>
    </div>
    <div class="space-y-1">
      <h4 class="text-sm font-extrabold text-slate-900">${view.title}</h4>
      <p class="text-xs text-slate-600 max-w-md mx-auto">${escapeHtml(view.text)}</p>
    </div>
    <div class="flex flex-wrap justify-center gap-2">
      ${canResend ? `<button type="button" id="fbResendBtn" class="btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60">
        <i data-lucide="send" class="w-3.5 h-3.5"></i> <span>Gửi lại</span>
      </button>` : ''}
      <button type="button" id="fbSendAnotherBtn" class="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition inline-flex items-center gap-1.5">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i> Gửi thêm phản hồi khác
      </button>
    </div>`;
  if (canResend) document.getElementById('fbResendBtn').onclick = resendFeedback;
  document.getElementById('fbSendAnotherBtn').onclick = () => {
    closeFeedbackResult();
    document.getElementById('fbContent').focus();
  };
}

function finishFeedbackSend(fb, result) {
  if (result.sent) {
    // Tìm lại theo mã vì dữ liệu phòng có thể vừa được tải mới trong lúc chờ
    const saved = (state.feedbacks || []).find(f => f.id === fb.id);
    if (saved) {
      saved.deliveredVia = 'Đã gửi tới người quản lý web';
      saveState();
    }
  }
  showFeedbackResult(fb, result);
  renderFeedback();
  if (result.sent) {
    showToast('Đã gửi góp ý tới người quản lý web!', 'success');
    if (typeof triggerConfetti === 'function') triggerConfetti();
  } else {
    showToast(result.error || 'Góp ý mới được lưu lại, chưa gửi đi.', result.error ? 'error' : 'dark');
  }
}

async function resendFeedback() {
  const pending = fbResult;
  const btn = document.getElementById('fbResendBtn');
  if (!pending || !btn || btn.disabled) return;
  btn.disabled = true;
  btn.querySelector('span').textContent = 'Đang gửi...';
  const result = await deliverPrivateFeedbackToOwner(pending.fb);
  if (fbResult === pending && pending.scope === getPendingScopeKey()) finishFeedbackSend(pending.fb, result);
}
function buildGoogleAppsScriptFeedbackSnippet() {
  return `function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var data = JSON.parse(e.postData.contents);
    if (data.event === 'private_feedback') {
      var typeCode = String(data.typeCode || '').toLowerCase();
      var sheetName = typeCode === 'bug' ? 'Báo lỗi' : (typeCode === 'feature' ? 'Đề xuất mới' : 'Nhận xét');
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(['Thời gian gửi', 'Ngày', 'Mã phòng', 'Phòng', 'Đánh giá', 'Người gửi', 'SĐT', 'Mục liên quan', 'Nội dung chi tiết', 'Trạng thái']);
      }
      var safe = function(v) { var s = String(v || ''); return /^[\\s]*[=+\\-@\\t\\r]/.test(s) ? "'" + s : s; };
      var nowStr = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy HH:mm:ss');
      sheet.appendRow([
        nowStr, safe(data.createdAt), safe(data.roomCode), safe(data.room),
        safe(data.rating), safe(data.author || 'Ẩn danh'), safe(data.senderPhone),
        safe(data.feature), safe(data.content), 'Mới'
      ]);
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}`;
}

function exportFeedbackCSV() {
  if (!isCurrentUserFeedbackOwner() || !fbAdminUnlocked) {
    showToast('Vui lòng mở khóa Hộp thư Chủ sở hữu để xuất dữ liệu.', 'error');
    return;
  }
  const rows = [['Ngày', 'Loại', 'Mức độ (1-5)', 'Người gửi', 'SĐT', 'Mục liên quan', 'Nội dung', 'Trạng thái']];
  (state.feedbacks || []).forEach(f => {
    rows.push([
      f.createdAt,
      (FB_TYPE_META[f.type] || FB_TYPE_META.review).label,
      String(f.rating || 5),
      f.author || 'Ẩn danh',
      f.senderPhone || '',
      f.feature || '',
      (f.content || '').replace(/\n/g, ' '),
      f.status || 'Mới'
    ]);
  });
  const safeCell = typeof sanitizeCsvCell === 'function'
    ? sanitizeCsvCell
    : (v => `"${String(v ?? '').replace(/"/g, '""')}"`);
  const csv = '\uFEFF' + rows.map(r => r.map(v => safeCell(v)).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `RoomMate_Hub_Feedback_${isoDate(0)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Đã xuất file CSV Feedback (đã chống lỗi công thức Excel)!', 'success');
}

function initFeedbackEvents() {
  document.querySelectorAll('.fb-type-btn').forEach(btn => {
    btn.onclick = () => {
      fbSelectedType = btn.dataset.fbType;
      syncFeedbackFormUI();
    };
  });

  document.querySelectorAll('.fb-star').forEach(btn => {
    btn.onclick = () => {
      fbSelectedRating = Number(btn.dataset.star);
      syncFeedbackFormUI();
      if (typeof triggerPop === 'function') triggerPop(btn);
    };
  });

  document.querySelectorAll('.fb-filter-btn').forEach(btn => {
    btn.onclick = () => {
      fbFilter = btn.dataset.fbFilter;
      renderFeedbackAdminSection();
    };
  });

  const exportBtn = document.getElementById('exportFeedbackCsvBtn');
  if (exportBtn) exportBtn.onclick = exportFeedbackCSV;

  const openAdminBtn = document.getElementById('openFbAdminBtn');
  if (openAdminBtn) {
    openAdminBtn.onclick = () => {
      if (fbAdminUnlocked) {
        lockFeedbackAdmin(true);
        showToast('Đã khóa hộp thư Feedback riêng tư.', 'dark');
      } else {
        openFeedbackPinModal();
      }
    };
  }

  const lockAdminBtn = document.getElementById('lockFbAdminBtn');
  if (lockAdminBtn) {
    lockAdminBtn.onclick = () => {
      lockFeedbackAdmin(true);
      showToast('Đã khóa hộp thư Feedback.', 'dark');
    };
  }

  const toggleConfigBtn = document.getElementById('toggleFbReceiverConfigBtn');
  if (toggleConfigBtn) {
    toggleConfigBtn.onclick = () => {
      fbShowReceiverConfig = !fbShowReceiverConfig;
      renderFeedbackAdminSection();
    };
  }

  const fbPinForm = document.getElementById('fbPinForm');
  if (fbPinForm) {
    fbPinForm.onsubmit = (e) => {
      e.preventDefault();
      if (!isCurrentUserFeedbackOwner()) {
        closeModal('fbPinModal');
        return;
      }
      const admin = getFeedbackAdminConfig();
      const pin = document.getElementById('fbPinInput').value.trim();
      const confirmPin = document.getElementById('fbPinConfirmInput').value.trim();

      if (!admin.pinHash) {
        if (pin.length < 4) {
          showToast('Mã PIN cần tối thiểu 4 ký tự.', 'error');
          if (typeof triggerShake === 'function') triggerShake(document.getElementById('fbPinInput'));
          return;
        }
        if (pin !== confirmPin) {
          showToast('Mã PIN xác nhận không khớp.', 'error');
          if (typeof triggerShake === 'function') triggerShake(document.getElementById('fbPinConfirmInput'));
          return;
        }
        state.feedbackAdmin.pinHash = hashFeedbackPin(pin);
        stampRoomMeta('feedbackPin');
        if (currentUser && currentUser.phone && !state.feedbackAdmin.ownerPhone) {
          state.feedbackAdmin.ownerPhone = normalizePhone(currentUser.phone);
        }
        saveState();
        fbAdminUnlocked = true;
        closeModal('fbPinModal');
        renderFeedback();
    if (typeof renderAdminDashboard === 'function') renderAdminDashboard();
        showToast('Đã tạo Mã PIN và mở Hộp thư Feedback của bạn!', 'success');
      } else {
        if (!verifyFeedbackPin(pin, admin.pinHash)) {
          showToast('Mã PIN không chính xác.', 'error');
          if (typeof triggerShake === 'function') triggerShake(document.getElementById('fbPinInput'));
          return;
        }
        // Tự nâng cấp hash PIN cũ lên SHA-256
        if (state.feedbackAdmin.pinHash && !state.feedbackAdmin.pinHash.startsWith('s256_')) {
          state.feedbackAdmin.pinHash = hashFeedbackPin(pin);
          stampRoomMeta('feedbackPin');
          saveState();
        }
        fbAdminUnlocked = true;
        closeModal('fbPinModal');
        renderFeedback();
        showToast('Đã mở Hộp thư Feedback riêng của bạn.', 'success');
      }
    };
  }

  const receiverForm = document.getElementById('fbReceiverConfigForm');
  if (receiverForm) {
    receiverForm.onsubmit = (e) => {
      e.preventDefault();
      if (!isCurrentUserFeedbackOwner() || !fbAdminUnlocked) return;
      const newPin = document.getElementById('fbAdminNewPinInput').value.trim();
      if (newPin && newPin.length < 4) {
        showToast('Mã PIN mới cần tối thiểu 4 ký tự.', 'error');
        return;
      }
      if (!getActiveAppsScriptUrl()) state.feedbackAdmin.webhookUrl = document.getElementById('fbAdminWebhookInput').value.trim();
      if (newPin) {
        state.feedbackAdmin.pinHash = hashFeedbackPin(newPin);
        stampRoomMeta('feedbackPin');
        document.getElementById('fbAdminNewPinInput').value = '';
      }
      saveState();
      renderFeedback();
      showToast('Đã lưu cài đặt hộp thư!', 'success');
    };
  }

  const copyScriptBtn = document.getElementById('copyFbAppsScriptBtn');
  if (copyScriptBtn) {
    copyScriptBtn.onclick = () => {
      copyText(buildGoogleAppsScriptFeedbackSnippet(), 'Đã sao chép mã Google Apps Script nhận góp ý về Google Sheets!');
    };
  }

  document.getElementById('feedbackForm').onsubmit = async (e) => {
    e.preventDefault();
    const rawAuthor = document.getElementById('fbAuthor').value.trim();
    const isAnonymous = !rawAuthor || /^(ẩn danh|an danh|anonymous)$/i.test(rawAuthor);
    const author = isAnonymous ? 'Ẩn danh' : rawAuthor;
    const feature = document.getElementById('fbFeature').value;
    const content = document.getElementById('fbContent').value.trim();
    if (!content) {
      if (typeof triggerShake === 'function') triggerShake(document.getElementById('fbContent'));
      return;
    }

    const submitBtn = document.getElementById('fbSubmitBtn');
    const originalHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i> Đang gửi...`;
      if (window.lucide) lucide.createIcons();
    }

    const fb = {
      id: generateUid('fb'),
      type: fbSelectedType,
      rating: fbSelectedRating,
      author,
      anonymous: isAnonymous,
      senderPhone: isAnonymous ? '' : (currentUser ? currentUser.phone : ''),
      feature,
      content,
      status: 'Mới',
      createdAt: isoDate(0),
      deliveredVia: ''
    };

    if (!Array.isArray(state.feedbacks)) state.feedbacks = [];
    state.feedbacks.unshift(fb);
    if (!saveState()) {
      state.feedbacks.shift();
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHtml;
      }
      return;
    }
    if (typeof renderAdminDashboard === 'function') renderAdminDashboard();

    const scope = getPendingScopeKey();
    const result = await deliverPrivateFeedbackToOwner(fb);
    document.getElementById('fbContent').value = '';
    fbSelectedType = 'review';
    fbSelectedRating = 5;

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHtml;
    }

    // Đã đăng xuất hoặc đổi phòng trong lúc chờ thì không hiện kết quả cho người khác
    if (scope === getPendingScopeKey()) finishFeedbackSend(fb, result);
  };
}
