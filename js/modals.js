/* ==========================================================================
   modals.js - Quản lý các Modal: Mời QR, Thêm chi, Thành viên (Thêm/Sửa/Xóa), Cài đặt
   ========================================================================== */

let editingMemberId = null;
let verifiedNewMemberEmail = '';
let pendingRoleConfirmAction = null;

function openRoleConfirmModal({ type, target, currentDeputyName, onConfirm }) {
  const modal = document.getElementById('roleConfirmModal');
  if (!modal) {
    if (typeof onConfirm === 'function') onConfirm();
    return;
  }
  const iconBox = document.getElementById('roleConfirmIconBox');
  const titleEl = document.getElementById('roleConfirmTitle');
  const descEl = document.getElementById('roleConfirmDesc');
  const noticeEl = document.getElementById('roleConfirmNotice');
  const checkWrap = document.getElementById('roleConfirmCheckWrap');
  const checkbox = document.getElementById('roleConfirmCheckbox');
  const checkLabel = document.getElementById('roleConfirmCheckLabel');
  const submitBtn = document.getElementById('roleConfirmSubmitBtn');

  pendingRoleConfirmAction = typeof onConfirm === 'function' ? onConfirm : null;
  const targetNameHtml = escapeHtml(target?.name || 'thành viên này');

  if (type === 'owner') {
    iconBox.className = 'w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0';
    iconBox.innerHTML = '<i data-lucide="shield-alert" class="w-5 h-5"></i>';
    titleEl.textContent = 'Xác nhận nhượng quyền Chủ phòng';
    descEl.innerHTML = `Bạn đang chuyển nhượng toàn bộ quyền <strong>Chủ phòng</strong> cho <strong>${targetNameHtml}</strong>.`;
    noticeEl.className = 'p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed space-y-1';
    noticeEl.innerHTML = `
      <div>• Bạn sẽ <strong>mất quyền Chủ phòng</strong> ngay sau khi xác nhận và trở thành thành viên thường.</div>
      <div>• <strong>${targetNameHtml}</strong> sẽ có toàn quyền quản lý phòng, duyệt thành viên mới, bổ nhiệm Phó phòng và quản lý quỹ.</div>
    `;
    checkWrap.classList.remove('hidden');
    checkbox.checked = false;
    checkLabel.textContent = `Tôi chắc chắn muốn chuyển quyền Chủ phòng cho ${target?.name || 'thành viên này'} (không thể tự hoàn tác).`;
    submitBtn.textContent = 'Xác nhận nhượng quyền';
    submitBtn.className = 'px-4 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 disabled:opacity-45 disabled:cursor-not-allowed transition';
    submitBtn.disabled = true;
    checkbox.onchange = () => {
      submitBtn.disabled = !checkbox.checked;
    };
  } else if (type === 'deputy_assign') {
    iconBox.className = 'w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0';
    iconBox.innerHTML = '<i data-lucide="user-check" class="w-5 h-5"></i>';
    titleEl.textContent = 'Xác nhận bổ nhiệm Phó phòng';
    descEl.innerHTML = `Bạn có chắc muốn chọn <strong>${targetNameHtml}</strong> làm <strong>Phó phòng</strong> không?`;
    noticeEl.className = 'p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-800 leading-relaxed space-y-1';
    noticeEl.innerHTML = `
      <div>• Phó phòng có quyền <strong>duyệt thành viên mới</strong>, <strong>duyệt biên lai đóng quỹ</strong> và <strong>xóa thành viên thường</strong>.</div>
      ${currentDeputyName ? `<div>• Lưu ý: Chức Phó phòng hiện tại của <strong>${escapeHtml(currentDeputyName)}</strong> sẽ được chuyển sang cho <strong>${targetNameHtml}</strong>.</div>` : ''}
    `;
    checkWrap.classList.add('hidden');
    checkbox.checked = false;
    checkbox.onchange = null;
    submitBtn.textContent = 'Xác nhận bổ nhiệm';
    submitBtn.className = 'px-4 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-45 disabled:cursor-not-allowed transition';
    submitBtn.disabled = false;
  } else {
    iconBox.className = 'w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0';
    iconBox.innerHTML = '<i data-lucide="user-minus" class="w-5 h-5"></i>';
    titleEl.textContent = 'Xác nhận gỡ chức Phó phòng';
    descEl.innerHTML = `Bạn có chắc muốn gỡ chức <strong>Phó phòng</strong> của <strong>${targetNameHtml}</strong> không?`;
    noticeEl.className = 'p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed space-y-1';
    noticeEl.innerHTML = `
      <div>• <strong>${targetNameHtml}</strong> sẽ trở lại làm thành viên thường và không còn quyền duyệt thành viên mới hay xóa thành viên.</div>
    `;
    checkWrap.classList.add('hidden');
    checkbox.checked = false;
    checkbox.onchange = null;
    submitBtn.textContent = 'Xác nhận gỡ chức';
    submitBtn.className = 'px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed transition';
    submitBtn.disabled = false;
  }

  submitBtn.onclick = () => {
    if (type === 'owner' && !checkbox.checked) return;
    const action = pendingRoleConfirmAction;
    pendingRoleConfirmAction = null;
    closeModal('roleConfirmModal');
    if (typeof action === 'function') action();
  };

  openModal('roleConfirmModal');
}


function isMemberCurrentUser(m) {
  if (!m || !currentUser) return false;
  if (currentUser.id && m.userId && m.userId === currentUser.id) return true;
  // Đã có chỗ riêng gắn đúng tài khoản thì người khác trùng SĐT không phải là mình (máy chủ cũng xét như vậy)
  if (m.userId && currentUser.id && state && (state.members || []).some(x => x && x.userId === currentUser.id)) return false;
  const myPhone = normalizePhone(currentUser.phone);
  return !!(myPhone && normalizePhone(m.phone) === myPhone);
}

function memberHasUnsettledExpenses(memberId) {
  return (state.expenses || []).some(exp => {
    const participants = exp.participants || [];
    const hasUnpaidAny = participants.some(pid => !exp.paidMap?.[pid]);
    if (!hasUnpaidAny) return false;
    // Đang nợ khoản này hoặc đang là người ứng trước mà người khác chưa trả hết
    const owesThis = participants.includes(memberId) && !exp.paidMap?.[memberId];
    const isPayerWithUnpaid = exp.payerId === memberId && hasUnpaidAny;
    return owesThis || isPayerWithUnpaid;
  });
}

function openInviteModal() {
  document.getElementById('inviteRoomLabel').textContent = state.roomName;
  document.getElementById('inviteRoomCodeText').textContent = state.roomCode;
  const baseUrl = window.location.href.split('?')[0];
  const inviteLink = `${baseUrl}?invite=${encodeURIComponent(state.roomCode)}&room=${encodeURIComponent(state.roomName)}`;
  document.getElementById('inviteLinkInput').value = inviteLink;

  const qrBox = document.getElementById('inviteQrCanvas');
  qrBox.innerHTML = '';
  if (typeof QRCode !== 'undefined') {
    new QRCode(qrBox, {
      text: inviteLink,
      width: 156,
      height: 156,
      colorDark: '#064e3b',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  } else {
    qrBox.innerHTML = `<p class="text-xs text-slate-500 p-4">Mã phòng: ${escapeHtml(state.roomCode)}</p>`;
  }
  openModal('inviteModal');
  // Bảo đảm phòng đã có trên máy chủ để người được mời vào được. Phải đi qua flushCloudRoomSync để số phiên bản trên máy
  // luôn khớp máy chủ, nếu không lần ghi kế tiếp sẽ bị coi là bản cũ và báo gộp nhầm.
  if (typeof flushCloudRoomSync === 'function' && state) flushCloudRoomSync();
}

function computeExpenseModalShares() {
  const amt = parseMoneyInput(document.getElementById('expAmount')?.value);
  const mode = document.getElementById('expSplitMode')?.value || 'equal';
  const checked = Array.from(document.querySelectorAll('.exp-part-chk:checked')).map(c => c.value);
  const shares = {};
  const weights = {};
  if (!checked.length || amt <= 0) {
    return { amt, mode, checked, shares, weights, valid: false, sum: 0 };
  }
  if (mode === 'equal') {
    const each = Math.round(amt / checked.length);
    let assigned = 0;
    checked.forEach((pid, idx) => {
      const val = idx === checked.length - 1 ? Math.max(0, amt - assigned) : each;
      shares[pid] = val;
      assigned += val;
    });
    return { amt, mode, checked, shares, weights, valid: true, sum: amt };
  }
  if (mode === 'owner_fund') {
    let totalW = 0;
    checked.forEach(pid => {
      const inp = document.querySelector(`.exp-weight-input[data-pid="${CSS.escape(pid)}"]`);
      const w = Math.max(0, Number(inp ? inp.value : 1) || 0);
      weights[pid] = w;
      totalW += w;
    });
    if (totalW <= 0) return { amt, mode, checked, shares, weights, valid: false, sum: 0 };
    // Phần lẻ dồn cho người cuối cùng có hệ số > 0 (người hệ số 0 không phải trả)
    const lastPayer = checked.filter(pid => weights[pid] > 0).pop();
    let assigned = 0;
    checked.forEach(pid => {
      const val = pid === lastPayer
        ? Math.max(0, amt - assigned)
        : Math.round((amt * weights[pid]) / totalW);
      shares[pid] = val;
      assigned += val;
    });
    return { amt, mode, checked, shares, weights, valid: true, sum: amt };
  }
  // mode === 'custom'
  let sum = 0;
  checked.forEach(pid => {
    const inp = document.querySelector(`.exp-custom-input[data-pid="${CSS.escape(pid)}"]`);
    const v = Math.max(0, Math.round(Number(inp ? inp.value : 0) || 0));
    shares[pid] = v;
    sum += v;
  });
  return { amt, mode, checked, shares, weights, valid: sum === amt, sum };
}

function renderExpenseParticipantsInputs() {
  const wrap = document.getElementById('expParticipants');
  const mode = document.getElementById('expSplitMode')?.value || 'equal';
  const prevChecked = new Set(Array.from(document.querySelectorAll('.exp-part-chk:checked')).map(c => c.value));
  const hasPrev = document.querySelectorAll('.exp-part-chk').length > 0;
  const amt = parseMoneyInput(document.getElementById('expAmount')?.value);
  const checkedMembers = state.members.filter(m => (hasPrev ? prevChecked.has(m.id) : true));
  const activeCount = Math.max(1, checkedMembers.length);
  const customDefaults = {};
  if (amt > 0 && checkedMembers.length) {
    const base = Math.floor(amt / activeCount);
    const rem = amt - base * activeCount;
    checkedMembers.forEach((cm, idx) => {
      customDefaults[cm.id] = base + (idx < rem ? 1 : 0);
    });
  }

  wrap.className = mode === 'equal' ? 'grid grid-cols-2 gap-2' : 'space-y-2';
  wrap.innerHTML = state.members.map(m => {
    const isChecked = hasPrev ? prevChecked.has(m.id) : true;
    const ownerTag = isMemberRoomOwner(m) ? ' (Chủ phòng)' : '';
    if (mode === 'owner_fund') {
      return `
        <div class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white">
          <label class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
            <input type="checkbox" class="exp-part-chk accent-emerald-600" value="${escapeHtml(m.id)}" ${isChecked ? 'checked' : ''} />
            <span class="truncate font-medium">${escapeHtml(m.name)}${ownerTag}</span>
          </label>
          <div class="flex items-center gap-1 shrink-0">
            <input type="number" min="0" step="0.5" value="1" data-pid="${escapeHtml(m.id)}" class="exp-weight-input w-16 px-2 py-1 rounded-lg border border-slate-200 text-xs text-right font-semibold" />
            <span class="text-[11px] text-slate-500">phần</span>
          </div>
        </div>`;
    }
    if (mode === 'custom') {
      return `
        <div class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white">
          <label class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
            <input type="checkbox" class="exp-part-chk accent-emerald-600" value="${escapeHtml(m.id)}" ${isChecked ? 'checked' : ''} />
            <span class="truncate font-medium">${escapeHtml(m.name)}${ownerTag}</span>
          </label>
          <div class="flex items-center gap-1 shrink-0">
            <input type="number" min="0" step="1000" value="${isChecked ? (customDefaults[m.id] ?? '') : 0}" data-pid="${escapeHtml(m.id)}" class="exp-custom-input w-24 px-2 py-1 rounded-lg border border-slate-200 text-xs text-right font-semibold" placeholder="VNĐ" />
            <span class="text-[11px] text-slate-500">đ</span>
          </div>
        </div>`;
    }
    return `
      <label class="flex items-center gap-2 px-2.5 py-2 rounded-xl border border-slate-200 text-xs cursor-pointer hover:bg-slate-50">
        <input type="checkbox" class="exp-part-chk accent-emerald-600" value="${escapeHtml(m.id)}" ${isChecked ? 'checked' : ''} />
        <span class="truncate">${escapeHtml(m.name)}${ownerTag}</span>
      </label>`;
  }).join('');

  wrap.querySelectorAll('.exp-part-chk, .exp-weight-input, .exp-custom-input').forEach(el => {
    el.oninput = updateSplitPreview;
    el.onchange = updateSplitPreview;
  });
  updateSplitPreview();
}

function updateSplitPreview() {
  const preview = document.getElementById('expSplitPreview');
  if (!preview) return;
  const res = computeExpenseModalShares();
  if (!res.checked.length) {
    preview.textContent = 'Chọn ít nhất 1 người để chia tiền.';
    return;
  }
  if (res.amt <= 0) {
    preview.textContent = 'Nhập số tiền (> 0đ) để xem chi tiết phần chia.';
    return;
  }
  if (res.mode === 'equal') {
    const vals = res.checked.map(pid => res.shares[pid]);
    const allSame = vals.every(v => v === vals[0]);
    preview.textContent = allSame
      ? `Chia đều cho ${res.checked.length} bạn: ${fmtVND(vals[0])} / người (tổng khớp ${fmtVND(res.amt)}).`
      : `Chia đều ${fmtVND(res.amt)} cho ${res.checked.length} bạn: ${vals.slice(0, -1).map(v => fmtVND(v)).join(', ')} và ${fmtVND(vals[vals.length - 1])} (tổng khớp 100%).`;
    return;
  }
  if (res.mode === 'owner_fund') {
    if (!res.valid) {
      preview.textContent = 'Tổng hệ số phần phải lớn hơn 0.';
      return;
    }
    const parts = res.checked.map(pid => `${getMember(pid).name}: ${fmtVND(res.shares[pid])}`);
    preview.textContent = `Chia theo quỹ chủ phòng — ${parts.join(' • ')}`;
    return;
  }
  const diff = res.amt - res.sum;
  if (diff === 0) {
    preview.textContent = `Tổng khớp 100% (${fmtVND(res.sum)}) cho ${res.checked.length} bạn.`;
  } else if (diff > 0) {
    preview.textContent = `Chưa đủ tổng quỹ: còn thiếu ${fmtVND(diff)} (đã phân bổ ${fmtVND(res.sum)} / ${fmtVND(res.amt)}).`;
  } else {
    preview.textContent = `Vượt tổng quỹ ${fmtVND(Math.abs(diff))} (đã phân bổ ${fmtVND(res.sum)} / ${fmtVND(res.amt)}).`;
  }
}

function openExpenseModal(options = {}) {
  const opts = (options && typeof options === 'object' && !(options instanceof Event)) ? options : {};
  if (!state.members.length) {
    showToast('Hãy thêm ít nhất 1 thành viên trước khi ghi khoản chi.', 'error');
    renderMembersModal();
    openModal('membersModal');
    return;
  }
  const owner = getRoomOwnerMember();
  const meMember = (typeof isMemberCurrentUser === 'function')
    ? state.members.find(m => isMemberCurrentUser(m))
    : null;
  document.getElementById('expDate').value = isoDate(0);
  document.getElementById('expPayer').innerHTML = state.members
    .map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}${isMemberRoomOwner(m) ? ' (Chủ phòng)' : ''}</option>`)
    .join('');
  const defaultPayer = opts.presetOwnerFund ? (owner || meMember) : (meMember || owner);
  if (defaultPayer) document.getElementById('expPayer').value = defaultPayer.id;

  const splitModeEl = document.getElementById('expSplitMode');
  const titleEl = document.getElementById('expTitle');
  const amtEl = document.getElementById('expAmount');
  const catEl = document.getElementById('expCategory');
  const autoPaidEl = document.getElementById('expPayerAutoPaid');

  if (opts.presetOwnerFund) {
    const [y, mm] = monthKey(0).split('-');
    if (titleEl) titleEl.value = `Thu quỹ phòng tháng ${Number(mm)}/${y}`;
    if (amtEl) amtEl.value = String(state.monthlyBudget || 1500000);
    if (catEl) catEl.value = 'Quỹ phòng';
    if (splitModeEl) splitModeEl.value = 'owner_fund';
    if (autoPaidEl) autoPaidEl.checked = true;
  } else {
    if (titleEl) titleEl.value = '';
    if (amtEl) amtEl.value = '';
    if (catEl && catEl.options && catEl.options.length) catEl.selectedIndex = 0;
    if (splitModeEl) splitModeEl.value = 'equal';
    if (autoPaidEl) autoPaidEl.checked = true;
  }

  // Clear old checkboxes before rendering fresh
  document.getElementById('expParticipants').innerHTML = '';
  renderExpenseParticipantsInputs();
  if (splitModeEl) splitModeEl.onchange = renderExpenseParticipantsInputs;
  document.getElementById('expAmount').oninput = updateSplitPreview;
  openModal('expenseModal');
}

function renderJoinRequestsPanel() {
  const box = document.getElementById('joinRequestsSection');
  if (!box) return;
  const reqs = Array.isArray(state && state.joinRequests) ? state.joinRequests : [];
  const canApprove = typeof canCurrentUserApproveMembers === 'function' && canCurrentUserApproveMembers();
  if (!canApprove || !reqs.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs font-bold text-amber-900 flex items-center gap-1.5">
          <i data-lucide="user-check" class="w-4 h-4 text-amber-600"></i>
          Yêu cầu chờ duyệt (${reqs.length})
        </p>
        <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900">Chủ / Phó phòng</span>
      </div>
      <div class="space-y-2">
        ${reqs.map(r => `
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-amber-200/80">
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-900 truncate">${escapeHtml(r.name || 'Người dùng mới')}</p>
              <p class="text-[11px] text-slate-500 truncate">${escapeHtml(r.phone || '')}${r.email ? ` • ${escapeHtml(r.email)}` : ''}${r.requestedAt ? ` • ${escapeHtml(r.requestedAt)}` : ''}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-approve-join="${escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 transition">Duyệt</button>
              <button type="button" data-reject-join="${escapeHtml(r.id)}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 text-[11px] font-semibold hover:bg-rose-100 transition">Từ chối</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  const bindReview = (selector, action) => {
    box.querySelectorAll(selector).forEach(btn => {
      btn.onclick = async () => {
        const reqId = btn.getAttribute(action === 'approve' ? 'data-approve-join' : 'data-reject-join');
        btn.disabled = true;
        btn.textContent = action === 'approve' ? 'Đang duyệt...' : 'Đang hủy...';
        const res = await reviewJoinRequestOnCloud(reqId, action);
        if (res && res.ok) {
          showToast(
            action === 'approve'
              ? `Đã duyệt ${(res.approvedUser && res.approvedUser.name) || 'thành viên mới'} gia nhập phòng!`
              : 'Đã từ chối yêu cầu tham gia.',
            action === 'approve' ? 'success' : 'dark'
          );
        } else if (res && res.offline && res.unconfigured) {
          // Chế độ chạy cục bộ (chưa cấu hình máy chủ)
          const idx = (state.joinRequests || []).findIndex(x => x.id === reqId);
          if (idx !== -1) {
            const [item] = state.joinRequests.splice(idx, 1);
            if (action === 'approve') {
              state.members.push({ id: generateUid('m'), userId: item.userId, name: item.name, phone: item.phone, email: item.email || '', busyDays: [], qrImage: '' });
            }
            if (typeof trackDeletedRoomItem === 'function') trackDeletedRoomItem(reqId);
            saveState();
            renderAll();
            renderMembersModal();
            showToast(action === 'approve' ? `Đã duyệt ${item.name}!` : 'Đã từ chối yêu cầu.', 'success');
          }
        } else {
          btn.disabled = false;
          btn.textContent = action === 'approve' ? 'Duyệt' : 'Từ chối';
          showToast((res && res.error) || 'Không thể xử lý yêu cầu duyệt.', 'error');
        }
      };
    });
  };
  bindReview('[data-approve-join]', 'approve');
  bindReview('[data-reject-join]', 'reject');
  if (window.lucide) lucide.createIcons();
}

function renderMembersModal() {
  renderJoinRequestsPanel();
  const container = document.getElementById('membersListModal');
  if (!state.members.length) {
    container.innerHTML = `<p class="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-xl border border-slate-100">Chưa có thành viên nào. Hãy thêm bạn cùng phòng bên dưới hoặc mời qua link/QR.</p>`;
  } else {
    container.innerHTML = state.members.map(m => {
      const isMe = isMemberCurrentUser(m);
      const canRemove = !isMe && !isMemberRoomOwner(m) && state.members.length > 1 && (typeof canCurrentUserApproveMembers === 'function' && canCurrentUserApproveMembers());
      if (editingMemberId === m.id && isMe) {
        const currentGmail = ((currentUser && currentUser.email) || m.email || '').trim().toLowerCase();
        return `
          <form data-edit-member-form="${escapeHtml(m.id)}" data-gmail-now="${escapeHtml(currentGmail)}" novalidate class="p-3.5 rounded-xl bg-brand-50/70 border border-brand-200 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <p class="text-[11px] font-bold text-brand-800">Chỉnh sửa thông tin tài khoản của bạn</p>
              <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Cần xác thực Gmail</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input name="name" required type="text" value="${escapeHtml(m.name)}" placeholder="Họ và tên" class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
              <input name="phone" type="tel" required value="${escapeHtml(m.phone || '')}" placeholder="Số điện thoại (bắt buộc)" class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <input name="email" type="email" required value="${escapeHtml(currentGmail)}" placeholder="Gmail của bạn (bắt buộc để nhận mã OTP)" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
            <div class="p-2.5 rounded-xl bg-white border border-brand-200/80 space-y-2">
              <p class="text-[11px] text-slate-600 leading-relaxed">
                ${currentGmail
                  ? `Mã OTP 6 số sẽ gửi về Gmail hiện tại của bạn: <strong class="text-slate-900">${escapeHtml(currentGmail)}</strong>`
                  : 'Tài khoản chưa có Gmail — hãy nhập Gmail của bạn ở trên rồi bấm <strong>Gửi mã OTP</strong> để xác thực.'}
              </p>
              <div class="flex gap-2">
                <input name="otpCode" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="Nhập mã OTP 6 số từ Gmail" class="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-500" />
                <button type="button" data-send-edit-otp="${escapeHtml(m.id)}" class="shrink-0 px-3 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-brand-700 text-[11px] font-semibold hover:bg-brand-100 transition">Gửi mã OTP</button>
              </div>
            </div>
            <div data-new-email-box class="hidden p-2.5 rounded-xl bg-white border border-brand-200/80 space-y-2">
              <p class="text-[11px] text-slate-600 leading-relaxed">
                Bạn đang đổi Gmail nên cần thêm một mã nữa, gửi tới Gmail mới: <strong data-new-email-text class="text-slate-900 break-all"></strong>
              </p>
              <div class="flex flex-wrap gap-2">
                <input name="newEmailOtp" type="text" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="Nhập mã 6 số" class="flex-1 min-w-[150px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-500" />
                <button type="button" data-send-new-email-otp class="shrink-0 px-3 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-brand-700 text-[11px] font-semibold hover:bg-brand-100 transition">Gửi mã tới Gmail mới</button>
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-1">
              <button type="button" data-cancel-edit-member class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50">Hủy</button>
              <button type="submit" class="btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold">Xác thực & Lưu</button>
            </div>
          </form>
        `;
      }
      return `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <div class="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
              ${m.qrImage
                ? `<img src="${sanitizeSafeImageSrc(m.qrImage)}" alt="QR" class="w-full h-full object-cover" />`
                : `<span class="avatar-badge w-9 h-9 text-xs">${escapeHtml(getInitials(m.name))}</span>`}
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <p class="text-xs font-bold text-slate-900 break-words leading-snug" title="${escapeHtml(m.name)}">${escapeHtml(m.name)}</p>
                ${isMemberRoomOwner(m) ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">Chủ phòng</span>' : ''}
                ${!isMemberRoomOwner(m) && typeof isMemberRoomDeputy === 'function' && isMemberRoomDeputy(m) ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 shrink-0">Phó phòng</span>' : ''}
                ${isMe ? '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-brand-50 text-brand-700 shrink-0">Bạn</span>' : ''}
              </div>
              <p class="text-[11px] text-slate-500 break-all leading-snug" title="${escapeHtml((m.phone || '') + (m.email ? ' • ' + m.email : ''))}">${escapeHtml(m.phone || 'Chưa có SĐT')}${m.email ? ` • ${escapeHtml(m.email)}` : ''}</p>
              ${isMe ? `<div class="flex flex-wrap gap-3"><button data-upload-qr="${escapeHtml(m.id)}" class="text-[11px] font-semibold text-brand-700 hover:underline mt-0.5 py-0.5">${m.qrImage ? 'Đổi ảnh QR nhận tiền' : '+ Tải ảnh QR nhận tiền'}</button>${m.qrImage ? `<button data-clear-qr="${escapeHtml(m.id)}" class="text-[11px] font-semibold text-rose-600 hover:underline mt-0.5 py-0.5">Xóa ảnh QR</button>` : ''}</div>` : ''}
            </div>
          </div>
          <div class="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/70">
            ${isCurrentUserRoomOwner() && !isMemberRoomOwner(m) ? `<button data-set-deputy="${escapeHtml(m.id)}" class="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-sky-700 hover:bg-sky-50 transition" title="${typeof isMemberRoomDeputy === 'function' && isMemberRoomDeputy(m) ? 'Gỡ chức Phó phòng' : 'Chọn làm Phó phòng'}">${typeof isMemberRoomDeputy === 'function' && isMemberRoomDeputy(m) ? 'Gỡ Phó phòng' : 'Phó phòng'}</button>` : ''}
            ${isCurrentUserRoomOwner() && !isMemberRoomOwner(m) ? `<button data-set-owner="${escapeHtml(m.id)}" class="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-amber-700 hover:bg-amber-50 transition" title="Chuyển nhượng quyền Chủ phòng">Nhượng quyền</button>` : ''}
            ${isMe ? `<button data-edit-member="${escapeHtml(m.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-brand-700 hover:bg-brand-50 transition">Sửa</button>` : ''}
            ${canRemove
              ? `<button data-remove-member="${escapeHtml(m.id)}" class="rmh-touch-danger px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition">Xóa</button>`
              : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  container.querySelectorAll('[data-set-owner]').forEach(btn => {
    btn.onclick = () => {
      if (!isCurrentUserRoomOwner()) {
        showToast('Chỉ Chủ phòng mới có quyền chuyển nhượng chức Chủ phòng.', 'error');
        return;
      }
      const mid = btn.dataset.setOwner;
      const target = state.members.find(x => x.id === mid);
      if (!target || isMemberRoomOwner(target)) return;
      if (!target.userId) {
        showToast(`${target.name} chưa có tài khoản trong phòng nên chưa nhận quyền Chủ phòng được.`, 'error');
        return;
      }
      openRoleConfirmModal({
        type: 'owner',
        target,
        onConfirm: () => {
          if (!state.members.some(m => m.id === target.id)) {
            showToast(`${target.name} không còn trong phòng nên không chuyển quyền được.`, 'error');
            renderMembersModal();
            return;
          }
          state.ownerMemberId = target.id;
          if (typeof stampRoomMeta === 'function') stampRoomMeta('ownerMemberId');
          if (state.deputyMemberId === target.id) {
            state.deputyMemberId = '';
            if (typeof stampRoomMeta === 'function') stampRoomMeta('deputyMemberId');
          }
          if (!state.feedbackAdmin) state.feedbackAdmin = { ownerPhone: '', ownerEmail: '', webhookUrl: '', pinHash: '' };
          state.feedbackAdmin.pinHash = ''; // mã PIN là của chủ cũ, chủ mới tự đặt mã của mình
          if (target.phone) state.feedbackAdmin.ownerPhone = normalizePhone(target.phone);
          if (target.email) state.feedbackAdmin.ownerEmail = target.email;
          logHistory(`Đã chuyển quyền Chủ phòng cho ${target.name}.`);
          saveState();
          renderMembersModal();
          renderAll();
          showToast(`Đã chuyển nhượng quyền Chủ phòng cho ${target.name}!`, 'success');
        }
      });
    };
  });

  container.querySelectorAll('[data-set-deputy]').forEach(btn => {
    btn.onclick = () => {
      if (!isCurrentUserRoomOwner()) {
        showToast('Chỉ Chủ phòng mới có quyền bổ nhiệm Phó phòng.', 'error');
        return;
      }
      const mid = btn.dataset.setDeputy;
      const target = state.members.find(x => x.id === mid);
      if (!target || isMemberRoomOwner(target)) return;
      const isRemoving = state.deputyMemberId === target.id;
      const currentDeputy = !isRemoving && state.deputyMemberId
        ? state.members.find(x => x.id === state.deputyMemberId)
        : null;
      openRoleConfirmModal({
        type: isRemoving ? 'deputy_remove' : 'deputy_assign',
        target,
        currentDeputyName: currentDeputy ? currentDeputy.name : '',
        onConfirm: () => {
          if (isRemoving) {
            state.deputyMemberId = '';
            if (typeof stampRoomMeta === 'function') stampRoomMeta('deputyMemberId');
            logHistory(`Chủ phòng đã gỡ chức Phó phòng của ${target.name}.`);
            saveState();
            renderMembersModal();
            renderAll();
            showToast(`Đã gỡ chức Phó phòng của ${target.name}.`, 'dark');
          } else {
            state.deputyMemberId = target.id;
            if (typeof stampRoomMeta === 'function') stampRoomMeta('deputyMemberId');
            logHistory(`Chủ phòng đã bổ nhiệm ${target.name} làm Phó phòng.`);
            saveState();
            renderMembersModal();
            renderAll();
            showToast(`Đã chọn ${target.name} làm Phó phòng!`, 'success');
          }
        }
      });
    };
  });

  container.querySelectorAll('[data-edit-member]').forEach(btn => {
    btn.onclick = () => {
      const target = state.members.find(x => x.id === btn.dataset.editMember);
      if (!target || !isMemberCurrentUser(target)) {
        showToast('Chỉ chủ tài khoản mới có quyền chỉnh sửa thông tin của chính mình.', 'error');
        return;
      }
      editingMemberId = target.id;
      renderMembersModal();
    };
  });

  container.querySelectorAll('[data-cancel-edit-member]').forEach(btn => {
    btn.onclick = () => {
      editingMemberId = null;
      renderMembersModal();
    };
  });

  container.querySelectorAll('[data-send-edit-otp]').forEach(btn => {
    btn.onclick = async () => {
      const mid = btn.dataset.sendEditOtp;
      const m = state.members.find(x => x.id === mid);
      if (!m || !isMemberCurrentUser(m)) {
        showToast('Bạn chỉ có thể gửi mã xác thực cho tài khoản của chính mình.', 'error');
        return;
      }
      const form = btn.closest('form');
      const existingEmail = ((currentUser && currentUser.email) || m.email || '').trim().toLowerCase();
      const typedEmail = form && form.elements.email ? form.elements.email.value.trim().toLowerCase() : '';
      const targetEmail = existingEmail || typedEmail;
      if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(targetEmail)) {
        showToast('Vui lòng nhập đúng địa chỉ Gmail để nhận mã xác thực 6 số.', 'error');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Đang gửi...';
      const resp = await callEmailOtpApi({
        event: 'send_email_otp',
        email: targetEmail,
        name: m.name || (currentUser && currentUser.name) || 'bạn',
        requireAuth: true,
        sessionToken: (currentUser && currentUser.sessionToken) || '',
        purpose: 'Xác thực chỉnh sửa thông tin tài khoản RoomMate Hub'
      });
      btn.disabled = false;
      btn.textContent = 'Gửi lại mã';
      if (resp && resp.ok) {
        if (form) form.dataset.otpTargetEmail = targetEmail;
        showToast(`Đã gửi mã OTP 6 số tới ${targetEmail}. Vui lòng kiểm tra Gmail!`, 'success');
      } else {
        showToast((resp && resp.error) || 'Không gửi được mã OTP qua Gmail.', 'error');
      }
    };
  });

  container.querySelectorAll('[data-edit-member-form]').forEach(form => {
    // Đổi sang Gmail khác thì phải xác minh cả Gmail mới (máy chủ cũng kiểm tra lại).
    // askNewEmail: máy chủ báo Gmail của tài khoản khác với Gmail đang hiện trên máy này.
    const needsNewEmailCode = () => {
      const typed = form.elements.email.value.trim().toLowerCase();
      const now = form.dataset.gmailNow;
      return !!typed && ((!!now && typed !== now) || form.dataset.askNewEmail === '1');
    };
    const updateNewEmailBox = () => {
      form.querySelector('[data-new-email-box]').classList.toggle('hidden', !needsNewEmailCode());
      form.querySelector('[data-new-email-text]').textContent = form.elements.email.value.trim();
    };
    form.elements.email.oninput = updateNewEmailBox;
    const sendNewBtn = form.querySelector('[data-send-new-email-otp]');
    sendNewBtn.onclick = async () => {
      const check = inspectEmailAddress(form.elements.email.value.trim());
      if (!check.valid) {
        showToast(check.suggestion ? `${check.message} Ý bạn là ${check.suggestion}?` : check.message, 'error');
        return;
      }
      sendNewBtn.disabled = true;
      sendNewBtn.textContent = 'Đang gửi...';
      const resp = await callEmailOtpApi({
        event: 'send_email_otp',
        email: check.normalized,
        requireAuth: true,
        sessionToken: (currentUser && currentUser.sessionToken) || '',
        purpose: 'Xác thực chỉnh sửa thông tin tài khoản RoomMate Hub'
      });
      sendNewBtn.disabled = false;
      sendNewBtn.textContent = 'Gửi lại mã';
      if (resp.ok) showToast(`Đã gửi mã 6 số tới Gmail mới ${check.normalized}. Hãy mở hộp thư đó để lấy mã!`, 'success');
      else showToast(resp.error || 'Không gửi được mã tới Gmail mới.', 'error');
    };

    form.onsubmit = async (e) => {
      e.preventDefault();
      const mid = form.dataset.editMemberForm;
      const m = state.members.find(x => x.id === mid);
      if (!m) return;
      const isMe = isMemberCurrentUser(m);
      if (!isMe) {
        showToast('Chỉ chủ tài khoản mới được phép chỉnh sửa thông tin này.', 'error');
        return;
      }
      const oldPhone = normalizePhone(m.phone);
      const oldEmail = (m.email || '').trim().toLowerCase();
      const newName = form.elements.name.value.trim();
      const newPhoneRaw = form.elements.phone.value.trim();
      const newEmail = form.elements.email.value.trim();

      if (!newName) {
        showToast('Vui lòng nhập họ và tên thành viên.', 'error');
        return;
      }
      if (isMe && !newPhoneRaw) {
        showToast('Không thể để trống số điện thoại của tài khoản đang đăng nhập.', 'error');
        return;
      }
      const otherMembers = state.members.filter(x => x.id !== mid);
      let newPhone = '';
      if (newPhoneRaw) {
        const phoneCheck = inspectVietnamPhone(newPhoneRaw, {
          existingPhones: otherMembers.map(x => x.phone).filter(Boolean),
          duplicateMessage: 'Số điện thoại này đã tồn tại ở một thành viên khác trong phòng.'
        });
        if (!phoneCheck.valid) {
          showToast(phoneCheck.message || 'Số điện thoại không hợp lệ.', 'error');
          return;
        }
        newPhone = phoneCheck.normalized;
      }
      let normalizedNewEmail = '';
      if (newEmail) {
        const emailCheck = inspectEmailAddress(newEmail, {
          existingEmails: otherMembers.map(x => x.email).filter(Boolean),
          duplicateMessage: 'Email này đã được dùng cho thành viên khác trong phòng.'
        });
        if (!emailCheck.valid) {
          showToast(emailCheck.suggestion ? `${emailCheck.message} Ý bạn là ${emailCheck.suggestion}?` : emailCheck.message, 'error');
          return;
        }
        normalizedNewEmail = emailCheck.normalized;
      }

      const otpCode = form.elements.otpCode ? form.elements.otpCode.value.trim() : '';
      const otpTargetEmail = form.dataset.otpTargetEmail || oldEmail || normalizedNewEmail;
      if (!otpTargetEmail) {
        showToast('Tài khoản cần có Gmail để nhận mã OTP xác thực trước khi lưu.', 'error');
        return;
      }
      if (!/^\d{6}$/.test(otpCode)) {
        showToast('Vui lòng bấm "Gửi mã OTP" và nhập đủ 6 chữ số gửi về Gmail.', 'error');
        if (form.elements.otpCode) form.elements.otpCode.focus();
        return;
      }
      // Mã của Gmail mới chỉ cần đúng một lần: nếu mã của Gmail cũ sai thì lần bấm sau không phải nhập lại
      const askNewCode = needsNewEmailCode();
      const newEmailCode = form.elements.newEmailOtp.value.replace(/\s/g, '');
      let emailProof = askNewCode && form.dataset.proofEmail === normalizedNewEmail ? (form.dataset.emailProof || '') : '';
      if (askNewCode && !emailProof && !/^\d{6}$/.test(newEmailCode)) {
        showToast('Bạn đang đổi Gmail: hãy bấm "Gửi mã tới Gmail mới" rồi nhập mã 6 số nhận được ở Gmail mới.', 'error');
        form.elements.newEmailOtp.focus();
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      const origBtn = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Đang xác thực...'; }
      let cloudUpd = null;
      try {
        if (askNewCode && !emailProof) {
          const checked = await callEmailOtpApi({ event: 'verify_email_otp', email: normalizedNewEmail, code: newEmailCode });
          if (!checked.ok || !checked.verified) {
            showToast(`Mã của Gmail mới: ${checked.error || 'không đúng hoặc đã hết hạn.'}`, 'error');
            return;
          }
          emailProof = checked.emailProof || '';
          form.dataset.proofEmail = normalizedNewEmail;
          form.dataset.emailProof = emailProof;
        }
        cloudUpd = await callCloudAuthApi({
          event: 'update_user_profile',
          userId: (currentUser && currentUser.id) || m.userId || '',
          oldPhone: oldPhone,
          name: newName,
          phone: newPhone,
          email: normalizedNewEmail,
          otpEmail: otpTargetEmail,
          otpCode: otpCode,
          emailProof
        });
        if (!cloudUpd || !cloudUpd.ok) {
          if (cloudUpd && cloudUpd.code === 'new_email_not_verified') {
            form.dataset.askNewEmail = '1';
            form.dataset.emailProof = '';
            updateNewEmailBox();
          }
          showToast((cloudUpd && cloudUpd.error) || 'Mã OTP không đúng hoặc không thể xác thực.', 'error');
          return;
        }
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origBtn || 'Xác thực & Lưu'; }
      }

      if (isMe && currentUser) {
        if (newPhone !== oldPhone) {
          // Máy chủ đã kiểm tra trùng số và đổi xong. Tài khoản khác mang số này trên máy chỉ là bản ghi cũ còn sót.
          accounts = accounts.filter(a => a.id === currentUser.id || normalizePhone(a.phone) !== newPhone);
        }
        m.userId = currentUser.id || m.userId || '';
        currentUser.name = newName;
        currentUser.phone = newPhone;
        currentUser.email = normalizedNewEmail;
        if (cloudUpd.sessionToken) currentUser.sessionToken = cloudUpd.sessionToken;
        saveSession(currentUser);
        const acc = accounts.find(a => (currentUser.id && a.id === currentUser.id) || normalizePhone(a.phone) === oldPhone);
        if (acc) {
          acc.name = newName;
          acc.phone = newPhone;
          acc.email = normalizedNewEmail;
        }
        saveAccounts(accounts);
        if (state.feedbackAdmin) {
          if (!state.feedbackAdmin.ownerPhone || normalizePhone(state.feedbackAdmin.ownerPhone) === oldPhone) {
            state.feedbackAdmin.ownerPhone = newPhone;
          }
          if (oldEmail && (state.feedbackAdmin.ownerEmail || '').trim().toLowerCase() === oldEmail) {
            state.feedbackAdmin.ownerEmail = normalizedNewEmail;
          }
        }
      }

      m.name = newName;
      m.phone = newPhone;
      m.email = normalizedNewEmail;
      if (typeof markRoomDirty === 'function') markRoomDirty('memberNames', m.id);
      (state.quickNotes || []).forEach(n => {
        if (n.buyerId === mid) n.buyerName = newName;
      });

      editingMemberId = null;
      logHistory(`Đã cập nhật thông tin thành viên: ${newName}.`);
      saveState();
      renderMembersModal();
      renderAll();
      showToast(`Đã cập nhật thông tin "${newName}"!`, 'success');
    };
  });

  container.querySelectorAll('[data-upload-qr]').forEach(btn => {
    btn.onclick = () => {
      const target = state.members.find(x => x.id === btn.dataset.uploadQr);
      if (!target || !isMemberCurrentUser(target)) {
        showToast('Chỉ chủ tài khoản mới có thể đổi ảnh QR nhận tiền của chính mình.', 'error');
        return;
      }
      pendingQrMemberId = btn.dataset.uploadQr;
      window.__reopenPayQr = null;
      document.getElementById('qrFileInput').click();
    };
  });

  container.querySelectorAll('[data-clear-qr]').forEach(btn => {
    btn.onclick = () => clearMyQrImage(btn.dataset.clearQr);
  });

  container.querySelectorAll('[data-remove-member]').forEach(btn => {
    btn.onclick = () => {
      const mid = btn.dataset.removeMember;
      const removed = state.members.find(x => x.id === mid);
      if (!removed) return;

      if (typeof canCurrentUserApproveMembers === 'function' && !canCurrentUserApproveMembers()) {
        showToast('Chỉ Chủ phòng hoặc Phó phòng mới có quyền xóa thành viên khỏi phòng.', 'error');
        return;
      }
      if (isMemberRoomOwner(removed)) {
        showToast('Không thể xóa Chủ phòng khỏi danh sách.', 'error');
        return;
      }
      if (isMemberCurrentUser(removed)) {
        showToast('Không thể tự xóa tài khoản của chính bạn khỏi phòng.', 'error');
        return;
      }
      if (state.members.length <= 1) {
        showToast('Phòng cần giữ ít nhất 1 thành viên.', 'error');
        return;
      }
      if (memberHasUnsettledExpenses(mid)) {
        showToast(`Không thể xóa ${removed.name} vì còn khoản chi chưa tất toán. Hãy đánh dấu đã đóng hoặc xóa khoản chi trước.`, 'error');
        return;
      }
      if (!window.confirm(`Bạn có chắc muốn xóa thành viên "${removed.name}" khỏi phòng?`)) return;

      if (typeof trackDeletedRoomItem === 'function') trackDeletedRoomItem(mid);
      state.members = state.members.filter(x => x.id !== mid);
      if (state.deputyMemberId === mid) state.deputyMemberId = '';
      if (typeof syncScheduleAfterChange === 'function') syncScheduleAfterChange();
      logHistory(`Đã xóa thành viên ${removed.name} khỏi phòng.`);
      saveState();
      renderMembersModal();
      renderAll();
      showToast(`Đã xóa ${removed.name}.`, 'dark');
    };
  });

  if (window.lucide) lucide.createIcons();
}

async function clearMyQrImage(memberId) {
  const m = state.members.find(x => x.id === memberId);
  if (!m || !isMemberCurrentUser(m)) {
    showToast('Chỉ chủ tài khoản mới có thể xóa ảnh QR của chính mình.', 'error');
    return;
  }
  if (!m.qrImage || !window.confirm('Xóa ảnh QR nhận tiền của bạn? Cả phòng sẽ không còn thấy ảnh này.')) return;
  const prevQr = m.qrImage;
  m.qrImage = '';
  markRoomDirty('memberQrs', m.id);
  if (!saveState()) {
    m.qrImage = prevQr;
    return;
  }
  logHistory(`Đã xóa ảnh QR nhận tiền của ${m.name}.`);
  saveState();
  renderMembersModal();
  renderAll();
  if (!getActiveAppsScriptUrl()) {
    showToast('Đã xóa ảnh QR trên máy này.', 'success');
    return;
  }
  showToast('Đã xóa ảnh QR trên máy này, đang báo cho cả phòng...', 'dark');
  const lastToast = window.__toastTimer;
  const roomCode = state.roomCode;
  if (await flushPendingBeforeLeave(15000)) {
    // Hỏi lại cho chắc: Code.gs bản v60 trở về trước không cho xóa ảnh QR
    const check = await fetchRoomFromCloud(roomCode, 0, { returnMeta: true });
    const saved = check.ok && check.room && (check.room.members || []).find(x => x && x.id === memberId);
    if (saved && saved.qrImage) {
      showToast('Máy chủ chưa xóa được ảnh QR. Hãy nhờ người quản lý web cập nhật Code.gs bản mới.', 'error');
    } else {
      showToast('Đã xóa ảnh QR của bạn. Cả phòng không còn thấy ảnh này.', 'success');
    }
  } else if (window.__toastTimer === lastToast) { // máy chủ báo lỗi riêng thì giữ nguyên thông báo đó
    showToast('Ảnh QR mới xóa trên máy này, chưa báo được cho cả phòng. Web sẽ tự gửi lại khi có mạng.', 'error');
  }
}

function blockTaskEditIfMember() {
  if (canCurrentUserApproveMembers()) return false;
  showToast('Chỉ Chủ phòng hoặc Phó phòng mới sửa được danh sách việc trực.', 'error');
  return true;
}

function renderTasksModal() {
  const orderedDays = [1, 2, 3, 4, 5, 6, 0];
  document.getElementById('tasksListModal').innerHTML = state.tasks.map(t => {
    const days = Array.isArray(t.daysOfWeek) ? t.daysOfWeek : [0, 1, 2, 3, 4, 5, 6];
    return `
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-900 truncate">${escapeHtml(t.name)}</p>
            <p class="text-[11px] text-slate-500">Độ nặng: ${t.weight >= 3 ? 'Nặng' : t.weight === 2 ? 'Trung bình' : 'Nhẹ'}</p>
          </div>
          ${state.tasks.length > 1 ? `<button type="button" data-remove-task="${escapeHtml(t.id)}" class="rmh-touch-danger px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 shrink-0 transition">Xóa</button>` : ''}
        </div>
        <div class="flex flex-wrap items-center gap-1">
          ${orderedDays.map(d => {
            const active = days.includes(d);
            return `<button type="button" data-task-day="${escapeHtml(t.id)}|${d}" class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              active ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }">${DAY_LABELS[d]}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('[data-task-day]').forEach(btn => {
    btn.onclick = () => {
      if (blockTaskEditIfMember()) return;
      const [tid, dayStr] = btn.dataset.taskDay.split('|');
      const d = Number(dayStr);
      const task = state.tasks.find(t => t.id === tid);
      if (!task) return;
      const cur = Array.isArray(task.daysOfWeek) ? [...task.daysOfWeek] : [0, 1, 2, 3, 4, 5, 6];
      if (cur.includes(d)) {
        if (cur.length <= 1) {
          showToast('Mỗi công việc cần được chọn ít nhất 1 thứ trong tuần.', 'error');
          return;
        }
        task.daysOfWeek = cur.filter(x => x !== d);
      } else {
        task.daysOfWeek = [...cur, d];
      }
      if (typeof markRoomDirty === 'function') markRoomDirty('taskIds', task.id);
      if (typeof syncScheduleAfterChange === 'function') syncScheduleAfterChange();
      saveState();
      renderTasksModal();
      renderAll();
    };
  });

  document.querySelectorAll('[data-remove-task]').forEach(btn => {
    btn.onclick = () => {
      if (blockTaskEditIfMember()) return;
      const task = state.tasks.find(t => t.id === btn.dataset.removeTask);
      if (!task) return;
      if (!window.confirm(`Xóa công việc trực nhật "${task.name}"? (Các ngày đã hoàn thành vẫn được giữ nguyên)`)) return;
      if (typeof trackDeletedRoomItem === 'function') trackDeletedRoomItem(task.id);
      state.tasks = state.tasks.filter(t => t.id !== btn.dataset.removeTask);
      if (typeof syncScheduleAfterChange === 'function') syncScheduleAfterChange();
      saveState();
      renderTasksModal();
      renderAll();
      showToast(`Đã xóa việc "${task.name}".`, 'dark');
    };
  });
}

// Giá trị lúc mở hộp Cài đặt, để khi lưu biết mục nào thật sự được sửa
let settingsAtOpen = null;
function readRoomSettings() {
  return {
    roomName: state.roomName,
    monthlyBudget: Number(state.monthlyBudget),
    paymentDueDay: Number(state.paymentDueDay || 5),
    requireJoinApproval: state.requireJoinApproval !== false
  };
}

// Hộp Cài đặt đang mở mà máy khác vừa đổi: cập nhật các ô người dùng chưa đụng tới, giữ nguyên ô đang sửa
function refreshSettingsModal() {
  const now = readRoomSettings();
  [['setRoomName', 'roomName'], ['setBudget', 'monthlyBudget'], ['setPaymentDueDay', 'paymentDueDay']].forEach(([id, field]) => {
    const el = document.getElementById(id);
    if (!el || el === document.activeElement || el.value !== String(settingsAtOpen[field])) return;
    el.value = now[field];
    settingsAtOpen[field] = now[field];
  });
  const approvalEl = document.getElementById('setRequireJoinApproval');
  if (approvalEl && approvalEl.checked === settingsAtOpen.requireJoinApproval) {
    approvalEl.checked = now.requireJoinApproval;
    settingsAtOpen.requireJoinApproval = now.requireJoinApproval;
  }
  applySettingsPermissions();
}

function refreshOpenModals() {
  const isOpen = id => {
    const el = document.getElementById(id);
    return !!el && el.classList.contains('flex') && !el.classList.contains('modal-closing');
  };
  if (isOpen('membersModal')) {
    if (editingMemberId && !state.members.some(m => m.id === editingMemberId)) editingMemberId = null;
    const isReviewing = !!document.querySelector('#joinRequestsSection button:disabled'); // đang chờ máy chủ duyệt người xin vào
    if (!isReviewing) {
      if (editingMemberId) renderJoinRequestsPanel(); // đang sửa thông tin của mình: không đụng vào ô đang gõ
      else renderMembersModal();
    }
  }
  if (isOpen('tasksModal')) renderTasksModal();
  if (isOpen('settingsModal') && settingsAtOpen) refreshSettingsModal();
}

function openSettingsModal() {
  settingsAtOpen = readRoomSettings();
  document.getElementById('setRoomName').value = state.roomName;
  document.getElementById('setBudget').value = state.monthlyBudget;
  const dueEl = document.getElementById('setPaymentDueDay');
  if (dueEl) dueEl.value = state.paymentDueDay || 5;
  const reqAppEl = document.getElementById('setRequireJoinApproval');
  if (reqAppEl) reqAppEl.checked = state.requireJoinApproval !== false;
  applySettingsPermissions();
  syncThemeControls();
  openModal('settingsModal');
}

// Ô nào được sửa, nút nào được thấy trong hộp Cài đặt theo chức vụ hiện tại
function applySettingsPermissions() {
  const reqAppEl = document.getElementById('setRequireJoinApproval');
  const reqWrap = document.getElementById('setRequireJoinApprovalWrap');
  if (reqAppEl) {
    const canManage = typeof canCurrentUserApproveMembers === 'function' && canCurrentUserApproveMembers();
    reqAppEl.disabled = !canManage;
    if (reqWrap) reqWrap.classList.toggle('opacity-60', !canManage);
  }
  const canEditRoomSettings = (typeof canCurrentUserApproveMembers === 'function') ? canCurrentUserApproveMembers() : isCurrentUserRoomOwner();
  ['setRoomName', 'setBudget', 'setPaymentDueDay'].forEach(fid => {
    const el = document.getElementById(fid);
    if (el) el.disabled = !canEditRoomSettings;
  });
  const saveSetBtn = document.querySelector('#settingsForm button[type="submit"]');
  if (saveSetBtn) saveSetBtn.classList.toggle('hidden', !canEditRoomSettings);
  const resetBtn = document.getElementById('resetDataBtn');
  if (resetBtn) resetBtn.classList.toggle('hidden', !isCurrentUserRoomOwner());
}

function initModalEvents() {
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.onclick = () => {
      if (btn.dataset.close === 'roleConfirmModal') {
        pendingRoleConfirmAction = null;
      } else {
        editingMemberId = null;
      }
      closeModal(btn.dataset.close);
    };
  });
  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) {
        if (bd.id === 'roleConfirmModal') {
          pendingRoleConfirmAction = null;
        } else {
          editingMemberId = null;
        }
        closeModal(bd.id);
      }
    });
  });

  document.getElementById('quickAddExpenseBtn').onclick = openExpenseModal;
  document.getElementById('addExpenseBtnTab').onclick = openExpenseModal;
  document.getElementById('openMembersBtnDesktop').onclick = () => { editingMemberId = null; renderMembersModal(); openModal('membersModal'); };
  document.getElementById('openMembersBtnMobile').onclick = () => { editingMemberId = null; renderMembersModal(); openModal('membersModal'); };
  document.getElementById('openInviteBtnDesktop').onclick = openInviteModal;
  const inviteMobileBtn = document.getElementById('openInviteBtnMobile');
  if (inviteMobileBtn) inviteMobileBtn.onclick = openInviteModal;
  const inviteInMembersBtn = document.getElementById('openInviteBtnInMembers');
  if (inviteInMembersBtn) {
    inviteInMembersBtn.onclick = () => {
      closeModal('membersModal');
      openInviteModal();
    };
  }
  document.getElementById('manageTasksBtn').onclick = () => { renderTasksModal(); openModal('tasksModal'); };
  document.getElementById('openSettingsBtn').onclick = openSettingsModal;

  document.getElementById('copyInviteLinkBtn').onclick = () =>
    copyText(document.getElementById('inviteLinkInput').value, 'Đã sao chép link mời tham gia phòng!');

  // Khóa cả hai nút trong lúc gửi để bấm đúp không gửi 2 yêu cầu
  const joinButtons = ['joinWithCurrentAccountBtn', 'joinByCodeBtn'].map(id => document.getElementById(id));
  const sendJoinRequest = async (code) => {
    joinButtons.forEach(b => { b.disabled = true; });
    try {
      return await joinCurrentUserToRoom(code, true);
    } finally {
      joinButtons.forEach(b => { b.disabled = false; });
    }
  };

  document.getElementById('joinWithCurrentAccountBtn').onclick = () => {
    sendJoinRequest(state.roomCode).then(ok => {
      if (ok) closeModal('inviteModal');
    });
  };

  document.getElementById('joinByCodeBtn').onclick = () => {
    const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
    if (!code) {
      showToast('Vui lòng nhập mã phòng.', 'error');
      return;
    }
    sendJoinRequest(code).then(ok => {
      if (!ok) return;
      document.getElementById('joinCodeInput').value = '';
      closeModal('inviteModal');
    });
  };

  // Nén & giới hạn dung lượng ảnh QR tự động trước khi lưu localStorage
  document.getElementById('qrFileInput').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !pendingQrMemberId) return;
    const m = state.members.find(x => x.id === pendingQrMemberId);
    if (!m || !isMemberCurrentUser(m)) {
      if (m) showToast('Chỉ chủ tài khoản mới có thể đổi ảnh QR của chính mình.', 'error');
      e.target.value = '';
      return;
    }
    try {
      const compressed = typeof compressImageFile === 'function'
        ? await compressImageFile(file, { maxDim: 480, maxOutputKB: 95, maxInputMB: 12 })
        : null;
      if (!compressed) throw new Error('Không thể xử lý ảnh QR.');
      const prevQr = m.qrImage || '';
      m.qrImage = compressed;
      if (typeof markRoomDirty === 'function') markRoomDirty('memberQrs', m.id);
      if (!saveState()) {
        m.qrImage = prevQr;
        e.target.value = '';
        return;
      }
      logHistory(`Đã cập nhật ảnh QR nhận tiền cho ${m.name}.`);
      saveState();
      renderMembersModal();
      renderAll();
      if (window.__reopenPayQr) {
        openPayQrModal(window.__reopenPayQr.expId, window.__reopenPayQr.debtorId);
        window.__reopenPayQr = null;
      }
      if (!getActiveAppsScriptUrl()) {
        showToast('Đã lưu ảnh QR trên máy này.', 'success');
        return;
      }
      showToast('Đã lưu ảnh QR trên máy này, đang gửi cho cả phòng...', 'dark');
      const lastToast = window.__toastTimer;
      const roomCode = state.roomCode;
      const sent = await flushPendingBeforeLeave(15000);
      if (sent) {
        // Hỏi lại cho chắc: Code.gs bản v56 trở về trước, khi lưu bằng Google Sheets, nhận ảnh QR rồi bỏ mất
        const check = await fetchRoomFromCloud(roomCode, 0, { returnMeta: true });
        const saved = check.ok && check.room && (check.room.members || []).find(x => x && x.id === m.id);
        if (saved && !saved.qrImage) {
          showToast('Máy chủ chưa giữ được ảnh QR nên bạn cùng phòng chưa thấy ảnh. Hãy nhờ người quản lý web cập nhật Code.gs bản mới.', 'error');
        } else {
          showToast(`Đã gửi ảnh QR của ${m.name}. Cả phòng sẽ thấy ảnh này khi chuyển tiền.`, 'success');
        }
      } else if (window.__toastTimer === lastToast) { // máy chủ báo lỗi riêng thì giữ nguyên thông báo đó
        showToast('Ảnh QR mới lưu trên máy này, chưa gửi được cho cả phòng. Web sẽ tự gửi lại khi có mạng.', 'error');
      }
    } catch (err) {
      showToast(err && err.message ? err.message : 'Không thể đọc ảnh QR. Hãy chọn ảnh nhỏ hơn.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  document.getElementById('expenseForm').onsubmit = (e) => {
    e.preventDefault();
    const title = document.getElementById('expTitle').value.trim();
    const amount = parseMoneyInput(document.getElementById('expAmount').value);
    const category = document.getElementById('expCategory').value;
    const date = document.getElementById('expDate').value || isoDate(0);
    const payerId = document.getElementById('expPayer').value;
    const participants = Array.from(document.querySelectorAll('.exp-part-chk:checked')).map(c => c.value);

    if (!title) {
      showToast('Vui lòng nhập tên khoản chi.', 'error');
      return;
    }
    if (!isValidMoneyAmount(amount)) {
      showToast(`Số tiền phải từ 1đ đến ${fmtVND(MAX_AMOUNT_VND)} (tối đa 1 tỷ VNĐ).`, 'error');
      return;
    }
    if (!participants.length) {
      showToast('Vui lòng chọn ít nhất 1 người chia tiền.', 'error');
      return;
    }
    const splitRes = computeExpenseModalShares();
    if (splitRes.mode === 'owner_fund' && !splitRes.valid) {
      showToast('Tổng hệ số phần phải lớn hơn 0.', 'error');
      return;
    }
    if (splitRes.mode === 'custom' && !splitRes.valid) {
      showToast(`Tổng số tiền chia (${fmtVND(splitRes.sum)}) chưa khớp với tổng khoản chi (${fmtVND(amount)}).`, 'error');
      return;
    }
    const autoPaidEl = document.getElementById('expPayerAutoPaid');
    const autoPaidPayer = autoPaidEl ? !!autoPaidEl.checked : true;
    const paidMap = {};
    participants.forEach(pid => { paidMap[pid] = autoPaidPayer && (pid === payerId); });
    const creatorMember = (typeof isMemberCurrentUser === 'function')
      ? state.members.find(m => isMemberCurrentUser(m))
      : null;
    const newExp = {
      id: generateUid('e'),
      title,
      amount,
      category,
      date,
      payerId,
      createdBy: creatorMember ? creatorMember.id : ((currentUser && currentUser.id) || ''),
      participants,
      paidMap,
      paymentProofs: {},
      splitMode: splitRes.mode,
      customShares: splitRes.shares,
      splitWeights: splitRes.mode === 'owner_fund' ? splitRes.weights : null
    };
    state.expenses.unshift(newExp);
    logHistory(`Thêm khoản chi "${title}" (${fmtVND(amount)}), ${getMember(payerId).name} ứng trước.`);
    if (!saveState()) {
      state.expenses.shift();
      return;
    }
    e.target.reset();
    closeModal('expenseModal');
    renderAll();
    const expMonth = String(date || '').slice(0, 7);
    const mf = document.getElementById('fundMonthFilter');
    let savedMsg = 'Đã lưu khoản chi mới!';
    if (mf && expMonth && mf.value !== 'all' && mf.value !== expMonth) {
      if (Array.from(mf.options || []).some(o => o.value === expMonth)) {
        mf.value = expMonth;
        if (typeof renderFund === 'function') renderFund();
      }
      savedMsg = `Đã lưu khoản chi vào tháng ${Number(expMonth.slice(5))}/${expMonth.slice(0, 4)}!`;
    }
    showToast(savedMsg, 'success');
    if (typeof triggerPop === 'function') triggerPop(document.getElementById('kpiCards'));
  };

  const newMemberPhoneEl = document.getElementById('newMemberPhone');
  const newMemberEmailEl = document.getElementById('newMemberEmail');
  const memberSendOtpBtn = document.getElementById('memberSendEmailOtpBtn');
  const memberOtpRow = document.getElementById('memberEmailOtpRow');
  const memberOtpInput = document.getElementById('memberEmailOtpInput');
  const memberConfirmOtpBtn = document.getElementById('memberConfirmEmailOtpBtn');

  const updateNewMemberPhoneLive = () => {
    if (!newMemberPhoneEl) return;
    const res = inspectVietnamPhone(newMemberPhoneEl.value, {
      existingPhones: state.members.map(m => m.phone).filter(Boolean),
      duplicateMessage: 'Số điện thoại này đã có trong phòng.'
    });
    const zaloLink = res.valid
      ? `<a href="https://zalo.me/${escapeHtml(res.normalized)}" target="_blank" rel="noopener" class="underline font-semibold text-brand-700">Kiểm tra Zalo</a>`
      : '';
    renderFieldFeedback('newMemberPhoneFeedback', res, {
      baseClass: 'mt-1 text-[11px] min-h-[14px]',
      okText: res.carrier ? `Đầu số ${res.carrier} hợp lệ.` : 'Số điện thoại hợp lệ.',
      extraHtml: zaloLink
    });
  };

  const updateNewMemberEmailLive = () => {
    if (!newMemberEmailEl) return;
    const res = inspectEmailAddress(newMemberEmailEl.value, {
      existingEmails: state.members.map(m => m.email).filter(Boolean),
      duplicateMessage: 'Email này đã có trong phòng.'
    });
    if (verifiedNewMemberEmail && verifiedNewMemberEmail !== res.normalized) {
      verifiedNewMemberEmail = '';
    }
    const isVerified = res.valid && verifiedNewMemberEmail && verifiedNewMemberEmail === res.normalized;
    const hasAppsScript = typeof getActiveAppsScriptUrl === 'function' && !!getActiveAppsScriptUrl();
    if (memberSendOtpBtn) {
      memberSendOtpBtn.classList.toggle('hidden', !res.valid || isVerified || !hasAppsScript);
    }
    if (isVerified && memberOtpRow) memberOtpRow.classList.add('hidden');
    renderFieldFeedback('newMemberEmailFeedback', res, {
      baseClass: 'mt-1 text-[11px] min-h-[14px]',
      okText: isVerified ? 'Đã xác minh Gmail thành viên!' : res.message,
      onApplySuggestion: (fixed) => {
        newMemberEmailEl.value = fixed;
        updateNewMemberEmailLive();
      }
    });
  };

  if (newMemberPhoneEl) newMemberPhoneEl.oninput = updateNewMemberPhoneLive;
  if (newMemberEmailEl) newMemberEmailEl.oninput = updateNewMemberEmailLive;

  if (memberSendOtpBtn) {
    memberSendOtpBtn.onclick = async () => {
      const email = newMemberEmailEl.value.trim().toLowerCase();
      const name = (document.getElementById('newMemberName')?.value || '').trim() || 'bạn cùng phòng';
      memberSendOtpBtn.disabled = true;
      memberSendOtpBtn.textContent = 'Đang gửi...';
      const resp = await callEmailOtpApi({ event: 'send_email_otp', email, name, sessionToken: (currentUser && currentUser.sessionToken) || '', purpose: `Xác nhận thành viên phòng ${state.roomName}` });
      memberSendOtpBtn.disabled = false;
      memberSendOtpBtn.textContent = 'Gửi lại';
      if (resp.ok) {
        memberOtpRow.classList.remove('hidden');
        memberOtpInput.focus();
        showToast(`Đã gửi mã 6 số tới ${email}. Hỏi thành viên đọc mã để xác minh!`, 'success');
      } else {
        showToast(resp.error || 'Không gửi được mã xác minh Gmail.', 'error');
      }
    };
  }

  if (memberConfirmOtpBtn) {
    memberConfirmOtpBtn.onclick = async () => {
      const email = newMemberEmailEl.value.trim().toLowerCase();
      const code = (memberOtpInput.value || '').trim();
      if (!/^\d{6}$/.test(code)) {
        showToast('Vui lòng nhập đủ 6 chữ số OTP.', 'error');
        return;
      }
      memberConfirmOtpBtn.disabled = true;
      memberConfirmOtpBtn.textContent = 'Kiểm tra...';
      const resp = await callEmailOtpApi({ event: 'verify_email_otp', email, code });
      memberConfirmOtpBtn.disabled = false;
      memberConfirmOtpBtn.textContent = 'Xác nhận';
      if (resp.ok && resp.verified) {
        verifiedNewMemberEmail = email;
        memberOtpRow.classList.add('hidden');
        memberOtpInput.value = '';
        updateNewMemberEmailLive();
        showToast('Đã xác minh Gmail thành viên!', 'success');
      } else {
        showToast(resp.error || 'Mã OTP không đúng hoặc đã hết hạn.', 'error');
      }
    };
  }

  document.getElementById('addMemberForm').onsubmit = (e) => {
    e.preventDefault();
    if (!canCurrentUserApproveMembers()) {
      showToast('Chỉ Chủ phòng hoặc Phó phòng mới thêm được thành viên. Bạn hãy gửi mã phòng để bạn mới tự xin vào nhé.', 'error');
      return;
    }
    const name = document.getElementById('newMemberName').value.trim();
    const phoneRaw = document.getElementById('newMemberPhone').value.trim();
    const emailRaw = document.getElementById('newMemberEmail').value.trim();
    if (!name) {
      showToast('Vui lòng nhập tên thành viên.', 'error');
      return;
    }
    let phone = '';
    if (phoneRaw) {
      const phoneCheck = inspectVietnamPhone(phoneRaw, {
        existingPhones: state.members.map(m => m.phone).filter(Boolean),
        duplicateMessage: 'Số điện thoại này đã có trong phòng.'
      });
      updateNewMemberPhoneLive();
      if (!phoneCheck.valid) {
        showToast(phoneCheck.message || 'Số điện thoại không hợp lệ.', 'error');
        newMemberPhoneEl.focus();
        return;
      }
      phone = phoneCheck.normalized;
    }
    let email = '';
    if (emailRaw) {
      const emailCheck = inspectEmailAddress(emailRaw, {
        existingEmails: state.members.map(m => m.email).filter(Boolean),
        duplicateMessage: 'Email này đã có trong phòng.'
      });
      updateNewMemberEmailLive();
      if (!emailCheck.valid) {
        showToast(emailCheck.suggestion ? `${emailCheck.message} Ý bạn là ${emailCheck.suggestion}?` : emailCheck.message, 'error');
        newMemberEmailEl.focus();
        return;
      }
      email = emailCheck.normalized;
    }
    const emailVerified = !!(email && verifiedNewMemberEmail === email);
    state.members.push({ id: generateUid('m'), name, phone, email, emailVerified, busyDays: [], qrImage: '' });
    if (typeof syncScheduleAfterChange === 'function') syncScheduleAfterChange();
    logHistory(`Thêm thành viên mới: ${name}.`);
    if (!saveState()) {
      state.members.pop();
      return;
    }
    verifiedNewMemberEmail = '';
    e.target.reset();
    updateNewMemberPhoneLive();
    updateNewMemberEmailLive();
    renderMembersModal();
    renderAll();
    showToast(`Đã thêm ${name}!`, 'success');
  };

  document.getElementById('addTaskForm').onsubmit = (e) => {
    e.preventDefault();
    if (blockTaskEditIfMember()) return;
    const name = document.getElementById('newTaskName').value.trim();
    const weight = Number(document.getElementById('newTaskWeight').value);
    const daysOfWeek = Array.from(document.querySelectorAll('.new-task-day-chk:checked')).map(c => Number(c.value));
    if (!name) {
      showToast('Vui lòng nhập tên công việc.', 'error');
      return;
    }
    if (!daysOfWeek.length) {
      showToast('Vui lòng chọn ít nhất 1 thứ trong tuần cho công việc này.', 'error');
      return;
    }
    state.tasks.push({ id: generateUid('t'), name, weight, daysOfWeek });
    if (typeof syncScheduleAfterChange === 'function') syncScheduleAfterChange();
    if (!saveState()) {
      state.tasks.pop();
      return;
    }
    document.getElementById('newTaskName').value = '';
    renderTasksModal();
    renderAll();
    showToast(`Đã thêm việc "${name}" theo các thứ đã chọn!`, 'success');
  };

  document.getElementById('settingsForm').onsubmit = (e) => {
    e.preventDefault();
    const canManageRoom = (typeof canCurrentUserApproveMembers === 'function')
      ? canCurrentUserApproveMembers()
      : isCurrentUserRoomOwner();
    if (!canManageRoom) {
      showToast('Chỉ Chủ phòng hoặc Phó phòng mới có quyền thay đổi cài đặt phòng.', 'error');
      return;
    }
    const nextRoomName = (document.getElementById('setRoomName').value || '').trim();
    if (!nextRoomName) {
      showToast('Vui lòng nhập tên phòng (không được để trống).', 'error');
      return;
    }
    const budgetRaw = parseMoneyInput(document.getElementById('setBudget').value);
    if (!Number.isFinite(budgetRaw) || budgetRaw < 10000 || budgetRaw > MAX_AMOUNT_VND) {
      showToast(`Ngân sách tháng phải từ 10.000đ đến ${fmtVND(MAX_AMOUNT_VND)}.`, 'error');
      return;
    }
    const next = { roomName: nextRoomName, monthlyBudget: budgetRaw };
    const dueEl = document.getElementById('setPaymentDueDay');
    if (dueEl) next.paymentDueDay = Math.max(1, Math.min(28, Math.round(Number(dueEl.value) || 5)));
    const reqAppEl = document.getElementById('setRequireJoinApproval');
    if (reqAppEl && typeof canCurrentUserApproveMembers === 'function' && canCurrentUserApproveMembers()) {
      next.requireJoinApproval = !!reqAppEl.checked;
    }
    const before = settingsAtOpen || readRoomSettings();
    Object.keys(next).forEach(field => {
      if (next[field] === before[field]) return;
      state[field] = next[field];
      if (typeof stampRoomMeta === 'function') stampRoomMeta(field);
    });
    if (!saveState()) return;
    closeModal('settingsModal');
    renderAll();
    showToast('Đã lưu cài đặt!', 'success');
  };

  document.getElementById('resetDataBtn').onclick = async () => {
    const resetBtn = document.getElementById('resetDataBtn');
    if (resetBtn.disabled) return;
    if (!isCurrentUserRoomOwner()) {
      showToast('Chỉ Chủ phòng mới có quyền xóa toàn bộ dữ liệu phòng.', 'error');
      return;
    }
    if (!window.confirm('CẢNH BÁO: Thao tác này sẽ xóa toàn bộ khoản chi, lịch trực, ghi chú, tin chat VÀ xóa các thành viên khác khỏi phòng để tạo lại phòng trống. Bạn có chắc muốn tiếp tục?')) return;
    if (getActiveAppsScriptUrl()) {
      resetBtn.disabled = true;
      showToast('Đang đặt lại phòng trên máy chủ...', 'dark');
      let res;
      try {
        res = await resetRoomOnCloud();
      } finally {
        resetBtn.disabled = false;
      }
      if (!res.ok) {
        if (res.left) return; // đã đăng xuất hoặc chuyển phòng trong lúc chờ
        if (res.code === 'not_member') {
          leaveRemovedRoom(res);
          return;
        }
        showToast(
          res.unsent
            ? 'Chưa đặt lại phòng, dữ liệu vẫn còn nguyên: trên máy còn thay đổi chưa gửi được. Hãy kiểm tra mạng rồi bấm lại.'
            : res.offline || res.badReply
              ? `${res.error} Chưa rõ phòng đã đặt lại xong chưa: đợi khoảng nửa phút, nếu dữ liệu cũ vẫn còn thì bấm lại.`
              : `Chưa đặt lại phòng, dữ liệu vẫn còn nguyên. ${res.error || ''}`.trim(),
          'error'
        );
        pullRoomFromCloudIfNewer(true);
        return;
      }
    } else {
      state = buildEmptyRoom();
      saveState();
    }
    if (typeof resetAIChatBox === 'function') resetAIChatBox();
    applyTheme();
    closeModal('settingsModal');
    renderAll();
    setTab('dashboard');
    showToast('Đã đặt lại dữ liệu phòng trống.', 'dark');
  };
}
