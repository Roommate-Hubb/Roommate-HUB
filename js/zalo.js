/* ==========================================================================
   zalo.js - Nhắc việc Zalo / Email, Mẫu thông báo nhóm & Bot Webhook
   ========================================================================== */

function buildIndividualDutyMessage(item) {
  const m = getMember(item.memberId);
  const isToday = item.date === isoDate(0);
  const isTomorrow = item.date === isoDate(1);
  const whenLabel = isToday ? 'hôm nay' : isTomorrow ? 'ngày mai' : `${DAY_FULL[item.dayOfWeek]} (${fmtDateVN(item.date)})`;
  return `Chào ${m.name} ơi! Nhắc nhẹ từ RoomMate Hub: ${whenLabel} đến lượt bạn trực nhật "${item.taskName}" nhé. Xong việc nhớ tick hoàn thành trên Web App nha!`;
}

function getActiveAppsScriptUrl() {
  const fixedUrl = (typeof APPS_SCRIPT_URL !== 'undefined' ? APPS_SCRIPT_URL : '').trim();
  const cfgUrl = (typeof FEEDBACK_OWNER_CONFIG !== 'undefined' && FEEDBACK_OWNER_CONFIG.webhookUrl)
    ? FEEDBACK_OWNER_CONFIG.webhookUrl.trim()
    : '';
  return fixedUrl || cfgUrl;
}

function getActiveAppsScriptSecret() {
  return (typeof APPS_SCRIPT_SECRET !== 'undefined' ? String(APPS_SCRIPT_SECRET || '') : '').trim();
}

// Mỗi lần bấm gửi Email có một mã. Mất câu trả lời thì bấm lại trong 10 phút vẫn dùng đúng mã cũ, máy chủ nhận ra và không gửi thư lần nữa.
const mailRequestIds = new Map();
function getMailRequestKey(payload) {
  if (payload.event !== 'monthly_fund_report' && payload.event !== 'duty_reminder') return '';
  return [payload.event, payload.roomCode, payload.memberEmail, payload.date || payload.month, payload.task].join('|');
}

/**
 * Gửi payload tới Google Apps Script ở chế độ CORS chuẩn (không dùng no-cors)
 * để đọc được HTTP status và phản hồi JSON { ok: true/false } thật từ server.
 */
async function sendWebhookPayload(payload, successMsg) {
  const endpoint = getActiveAppsScriptUrl();
  if (!endpoint) {
    showToast('Chưa gắn URL Google Apps Script trong js/config.js.', 'error');
    return false;
  }
  const secret = getActiveAppsScriptSecret();
  const sessionToken = (typeof currentUser !== 'undefined' && currentUser && currentUser.sessionToken)
    ? String(currentUser.sessionToken)
    : '';
  const bodyObj = { ...payload };
  if (secret) bodyObj.secret = secret;
  if (sessionToken && !bodyObj.sessionToken) bodyObj.sessionToken = sessionToken;
  const mailKey = getMailRequestKey(payload);
  if (mailKey) {
    const last = mailRequestIds.get(mailKey);
    const request = last && Date.now() - last.at < 10 * 60 * 1000 ? last : { id: generateUid('rq'), at: Date.now() };
    mailRequestIds.set(mailKey, request);
    bodyObj.requestId = request.id;
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj)
    });
    if (!res.ok) {
      showToast(`Máy chủ báo lỗi (HTTP ${res.status}) nên chưa rõ đã gửi được chưa. Hãy bấm lại, bấm lại không bị gửi trùng.`, 'error');
      return false;
    }
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!data || typeof data !== 'object') {
      showToast('Máy chủ trả về phản hồi không đọc được nên chưa rõ đã gửi được chưa. Hãy bấm lại, bấm lại không bị gửi trùng. Vẫn bị như vậy thì nhờ người quản lý web kiểm tra quyền triển khai Web App.', 'error');
      return false;
    }
    mailRequestIds.delete(mailKey); // đã có câu trả lời rõ ràng, lần bấm sau là một lần gửi mới
    if (data.ok === false) {
      showToast(data.error || 'Google Apps Script từ chối yêu cầu (sai mã bảo mật hoặc chưa cấu hình).', 'error');
      return false;
    }
    const doneMsg = typeof successMsg === 'function' ? successMsg(data) : successMsg;
    if (doneMsg) showToast(doneMsg, 'success');
    return data;
  } catch (e) {
    showToast('Không nhận được trả lời của máy chủ nên chưa rõ đã gửi được chưa. Hãy kiểm tra mạng rồi bấm lại, bấm lại không bị gửi trùng.', 'error');
    return false;
  }
}

// Đánh dấu "Đã nhắc" theo mã việc, vì `state` có thể vừa được thay bằng bản mới từ máy chủ trong lúc chờ gửi email
function markDutyReminded(items) {
  const ids = new Set((items || []).map(x => String((x && x.id) || '')));
  (state.schedule || []).forEach(s => {
    if (s && ids.has(String(s.id))) s.reminded = true;
  });
}

async function triggerWebhook(item, alreadySynced = false) {
  const m = getMember(item.memberId);
  if (!m.email) {
    showToast(`${m.name} chưa nhập Gmail trong mục Thành viên nên chưa gửi được Email nhắc.`, 'error');
    return false;
  }
  if (!alreadySynced) await ensureSyncedForEmail();
  const ok = await sendWebhookPayload({
    event: 'duty_reminder',
    roomCode: state.roomCode,
    room: state.roomName,
    date: item.date,
    memberName: m.name,
    memberPhone: m.phone,
    memberEmail: m.email || '',
    task: item.taskName,
    message: buildIndividualDutyMessage(item)
  }, `Đã gửi nhắc trực nhật qua Bot cho ${m.name}!`);
  if (ok) {
    markDutyReminded(item._refs || [item]);
    logHistory(`Đã gửi Bot (Webhook) nhắc trực nhật cho ${m.name} (${fmtDateVN(item.date)}).`);
    saveState();
    renderAll();
  }
  return ok;
}

function compressQrDataUrl(dataUrl, maxDim = 320, quality = 0.82) {
  return new Promise(resolve => {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      resolve('');
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let q = quality;
        let out = canvas.toDataURL('image/jpeg', q);
        while (out.length > 46000 && q > 0.42) {
          q -= 0.1;
          out = canvas.toDataURL('image/jpeg', q);
        }
        if (out.length > 46000) {
          const smallW = Math.max(1, Math.round(w * 0.72));
          const smallH = Math.max(1, Math.round(h * 0.72));
          canvas.width = smallW;
          canvas.height = smallH;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, smallW, smallH);
          ctx.drawImage(img, 0, 0, smallW, smallH);
          out = canvas.toDataURL('image/jpeg', 0.65);
        }
        resolve(out.length < 48000 ? out : '');
      } catch (e) {
        resolve(dataUrl.length < 45000 ? dataUrl : '');
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

async function buildGmailBotSyncData() {
  if (typeof ensureChoreScheduleFresh === 'function') ensureChoreScheduleFresh(false);
  const ai = computeAIAnalysis();
  const curM = monthKey(0);
  const dueDay = Number(state.paymentDueDay || 5);

  const qrByMemberId = {};
  const membersQr = [];
  for (const m of state.members) {
    if (m.qrImage) {
      const compactQr = await compressQrDataUrl(m.qrImage);
      qrByMemberId[m.id] = compactQr;
      if (compactQr) {
        membersQr.push({ name: m.name, qrImage: compactQr });
      }
    }
  }

  const scheduleRows = state.schedule.map(s => {
    const m = getMember(s.memberId);
    return {
      date: s.date,
      dayLabel: DAY_FULL[s.dayOfWeek],
      memberName: m.name,
      memberPhone: m.phone,
      memberEmail: m.email || '',
      taskName: s.taskName,
      done: !!s.done
    };
  });

  const membersRows = state.members.map(m => ({
    name: m.name,
    phone: m.phone,
    email: m.email || ''
  }));

  const debts = computeEmailDebtList().map(x => {
    const byPayer = {};
    x.items.forEach(it => {
      const pid = it.payerId || 'owner';
      if (!byPayer[pid]) {
        const payer = getMember(it.payerId);
        byPayer[pid] = {
          payerName: payer.name || 'Người ứng trước',
          amount: 0,
          items: [],
          qrImage: qrByMemberId[payer.id] || ''
        };
      }
      byPayer[pid].amount += Math.round(it.share || 0);
      byPayer[pid].items.push(`${it.title} (${fmtVND(it.share)})`);
    });
    const payees = Object.values(byPayer);
    return {
      memberName: x.member.name,
      memberPhone: x.member.phone,
      memberEmail: x.member.email || '',
      amountOwed: Math.round(x.owes),
      itemCount: x.count,
      payees
    };
  });

  const noteItems = ai.noteReport.entries.map(([buyerName, total]) => ({
    buyerName,
    total: Math.round(total)
  }));
  return { ai, curM, dueDay, scheduleRows, membersRows, membersQr, debts, noteItems };
}

// Máy chủ tính Email từ dữ liệu phòng đã lưu: còn thay đổi chưa gửi được thì dừng lại, tránh nhắc sai số tiền
async function stopIfNotSyncedForEmail() {
  if (await ensureSyncedForEmail()) return false;
  showToast('Thay đổi trên máy này chưa lưu xong lên máy chủ nên chưa thể gửi. Hãy kiểm tra mạng (hoặc đăng nhập lại) rồi bấm lại.', 'error');
  return true;
}

async function syncScheduleToBot() {
  if (await stopIfNotSyncedForEmail()) return false;
  const d = await buildGmailBotSyncData();
  // Vừa tạo lịch trực mới ở bước trên thì gửi nốt để máy chủ có đúng lịch đó
  if (await stopIfNotSyncedForEmail()) return false;
  const ok = await sendWebhookPayload({
    event: 'sync_all',
    roomCode: state.roomCode,
    room: state.roomName,
    month: d.curM,
    paymentDueDay: d.dueDay,
    totalFund: Math.round(d.ai.curFundTotal),
    totalNote: Math.round(d.ai.noteReport.total),
    grandTotal: Math.round(d.ai.curTotal),
    perPersonAvg: Math.round(d.ai.perPersonAvg),
    members: d.membersRows,
    membersQr: d.membersQr,
    schedule: d.scheduleRows,
    debts: d.debts
  }, 'Đã đồng bộ lịch trực, công nợ & mã QR sang Google Sheets cho Bot Email tự động!');
  if (ok) {
    logHistory('Đã đồng bộ lịch trực 7 ngày, hạn đóng tiền, công nợ & mã QR sang Google Sheets.');
    saveState();
    renderStatsHistory();
  }
  return ok;
}

// Trả về false nếu lỗi, hoặc { sent, failed, skippedQuota, ... } là số thư máy chủ đã gửi thật
async function sendMonthlyReportToBot(skipConfirm = false) {
  if (await stopIfNotSyncedForEmail()) return false;
  const d = await buildGmailBotSyncData();
  const debtsWithEmail = d.debts.filter(x => x && x.memberEmail && x.memberEmail.includes('@'));
  const debtsNoEmail = d.debts.filter(x => !x || !x.memberEmail || !x.memberEmail.includes('@'));
  if (!skipConfirm && d.debts.length > 0) {
    if (debtsWithEmail.length === 0) {
      showToast(`Chưa thành viên nợ nào cập nhật Gmail (${debtsNoEmail.map(x => x.memberName).join(', ')}). Hãy nhắc họ nhập Gmail trong mục Thành viên.`, 'error');
      return false;
    }
    const skipNote = debtsNoEmail.length ? ` (bỏ qua ${debtsNoEmail.length} bạn chưa có Gmail: ${debtsNoEmail.map(x => x.memberName).join(', ')})` : '';
    if (!window.confirm(`Xác nhận gửi Email nhắc đóng tiền kèm QR tới ${debtsWithEmail.length} bạn có Gmail${skipNote}?`)) {
      return false;
    }
  }
  // Báo theo số thư máy chủ đã gửi thật. Code.gs bản cũ không trả về số này thì dùng số tính trên máy.
  const sentOf = res => (res && Number.isFinite(res.sent) ? res.sent : debtsWithEmail.length);
  const successMsg = res => {
    const sent = sentOf(res);
    if (!sent) {
      return d.debts.length
        ? 'Đã cập nhật dữ liệu (chưa gửi Email vì các bạn nợ chưa có Gmail).'
        : 'Cả phòng đã đóng đủ hoặc đang chờ duyệt, đã cập nhật dữ liệu!';
    }
    const notes = [];
    if (debtsNoEmail.length) notes.push(`bỏ qua ${debtsNoEmail.length} bạn chưa có Gmail: ${debtsNoEmail.map(x => x.memberName).join(', ')}`);
    if (res.skippedQuota) notes.push(`${res.skippedQuota} bạn chưa gửi được vì hết hạn mức Gmail hôm nay`);
    if (res.skippedLimit) notes.push(`${res.skippedLimit} bạn chưa có tài khoản trong phòng, hôm nay đã hết lượt gửi thư cho nhóm này`);
    if (res.failed) notes.push(`${res.failed} bạn gửi lỗi, hãy kiểm tra lại Gmail`);
    return `Đã gửi Email nhắc đóng tiền kèm QR cho ${sent} bạn!${notes.length ? ` (${notes.join('; ')})` : ''}`;
  };
  const ok = await sendWebhookPayload({
    event: 'monthly_fund_report',
    roomCode: state.roomCode,
    room: state.roomName,
    month: d.curM,
    paymentDueDay: d.dueDay,
    totalFund: Math.round(d.ai.curFundTotal),
    totalNote: Math.round(d.ai.noteReport.total),
    grandTotal: Math.round(d.ai.curTotal),
    perPersonAvg: Math.round(d.ai.perPersonAvg),
    membersQr: d.membersQr,
    debts: d.debts,
    noteItems: d.noteItems
  }, successMsg);
  if (ok && sentOf(ok) > 0) {
    logHistory(`Đã gửi Email nhắc đóng tiền kèm mã QR tháng ${d.curM} (hạn ngày ${d.dueDay}) cho ${sentOf(ok)} bạn.`);
    saveState();
    renderStatsHistory();
  }
  return ok;
}

async function sendTodayDutyToBot(skipConfirm = false) {
  if (typeof ensureChoreScheduleFresh === 'function') ensureChoreScheduleFresh(false);
  const todayIso = isoDate(0);
  const allToday = state.schedule.filter(s => s.date === todayIso);
  let todayItems = allToday.filter(s => !s.done);
  if (!todayItems.length && allToday.length) {
    showToast('Các việc trực nhật hôm nay đều đã hoàn thành rồi!', 'dark');
    return false;
  }
  if (!todayItems.length) {
    const nextUndone = state.schedule.find(s => !s.done);
    if (nextUndone) todayItems = [nextUndone];
  }
  if (!todayItems.length) {
    showToast('Chưa có lịch trực nhật nào chưa xong để gửi nhắc.', 'error');
    return false;
  }
  const grouped = [];
  const byMid = {};
  todayItems.forEach(item => {
    const key = item.memberId || '';
    if (!byMid[key]) {
      byMid[key] = Object.assign({}, item, { taskNames: [item.taskName], _refs: [item] });
      grouped.push(byMid[key]);
    } else {
      if (item.taskName && !byMid[key].taskNames.includes(item.taskName)) {
        byMid[key].taskNames.push(item.taskName);
      }
      byMid[key]._refs.push(item);
    }
  });
  const sendable = grouped.filter(g => {
    const m = getMember(g.memberId);
    return m && m.email;
  });
  if (!sendable.length) {
    const firstM = getMember(grouped[0].memberId);
    showToast(`${firstM.name} chưa nhập Gmail trong mục Thành viên.`, 'error');
    return false;
  }
  if (!skipConfirm) {
    const summary = sendable.map(g => `${getMember(g.memberId).name} (${g.taskNames.join(', ')})`).join('; ');
    if (!window.confirm(`Gửi Email nhắc trực nhật ngày ${fmtDateVN(sendable[0].date)} cho: ${summary}?`)) {
      return false;
    }
  }
  await ensureSyncedForEmail();
  // Trả về tên những người đã gửi được thật, để chatbot báo đúng
  const sentNames = [];
  for (const g of sendable) {
    const name = getMember(g.memberId).name;
    const ok = await triggerWebhook(Object.assign({}, g, { taskName: g.taskNames.join(', ') }), true);
    if (ok) sentNames.push(name);
  }
  return sentNames.length ? sentNames : false;
}

function renderZaloSection() {
  if (typeof ensureChoreScheduleFresh === 'function') ensureChoreScheduleFresh(false);
  const todayIso = isoDate(0);
  const tomorrowIso = isoDate(1);
  const todayItems = state.schedule.filter(s => s.date === todayIso);
  const tomorrowItems = state.schedule.filter(s => s.date === tomorrowIso);
  const upcoming = [...todayItems, ...tomorrowItems].filter(Boolean);

  const remindWrap = document.getElementById('directRemindCards');
  if (!upcoming.length) {
    remindWrap.innerHTML = `<div class="md:col-span-2 p-4 rounded-xl bg-white border border-brand-100 text-xs text-slate-500 text-center">Chưa có lịch trực nhật nào. Hãy thêm thành viên và tạo lịch ở mục <strong>Lịch trực nhật</strong>.</div>`;
  } else {
    remindWrap.innerHTML = upcoming.map(item => {
      const m = getMember(item.memberId);
      const phone = normalizePhone(m.phone);
      const isToday = item.date === todayIso;
      const isTomorrow = item.date === tomorrowIso;
      const badgeLabel = isToday ? 'Hôm nay' : isTomorrow ? 'Ngày mai' : DAY_FULL[item.dayOfWeek];
      const msg = buildIndividualDutyMessage(item);
      const memberEmail = (m.email || '').trim();
      const mailHref = memberEmail
        ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(memberEmail)}&su=${encodeURIComponent(`[RoomMate Hub] Nhắc trực nhật: ${item.taskName}`)}&body=${encodeURIComponent(msg)}`
        : '';

      return `
        <div class="p-3.5 rounded-xl bg-white border border-brand-100 space-y-2.5 shadow-sm">
          <div class="flex items-start justify-between gap-2">
            <div>
              <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${isToday ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}">${badgeLabel}</span>
              <h4 class="text-sm font-bold text-slate-900 mt-1">${escapeHtml(m.name)}</h4>
              <p class="text-xs text-slate-600">${escapeHtml(item.taskName)} • ${fmtDateVN(item.date)}</p>
              <p class="text-[11px] text-slate-400 mt-0.5">${phone ? `Zalo/SĐT: ${escapeHtml(phone)}` : 'Chưa có SĐT'}${memberEmail ? ` • ${escapeHtml(memberEmail)}` : ''}</p>
            </div>
            ${item.reminded ? '<span class="text-[10px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full">Đã nhắc</span>' : ''}
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button data-send-zalo="${escapeHtml(item.id)}" class="flex-1 min-w-[90px] py-2 px-2.5 rounded-lg bg-brand-600 text-white text-[11px] font-semibold hover:bg-brand-700 inline-flex items-center justify-center gap-1"><i data-lucide="send" class="w-3 h-3"></i> Mở Zalo</button>
            ${memberEmail ? `<a href="${mailHref}" target="_blank" rel="noopener" class="py-2 px-2.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50 inline-flex items-center gap-1"><i data-lucide="mail" class="w-3 h-3"></i> Gmail</a>` : `<button data-missing-email="${escapeHtml(item.id)}" class="py-2 px-2.5 rounded-lg border border-slate-200 text-slate-400 text-[11px] font-semibold hover:bg-slate-50 inline-flex items-center gap-1"><i data-lucide="mail" class="w-3 h-3"></i> Gmail</button>`}
            <button data-copy-item="${escapeHtml(item.id)}" class="py-2 px-2.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50">Copy</button>
            ${getActiveAppsScriptUrl() && memberEmail ? `<button data-webhook-item="${escapeHtml(item.id)}" class="py-2 px-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">Gửi Email Bot</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  document.querySelectorAll('[data-send-zalo]').forEach(btn => {
    btn.onclick = () => {
      const item = state.schedule.find(s => s.id === btn.dataset.sendZalo);
      if (!item) return;
      const m = getMember(item.memberId);
      copyText(buildIndividualDutyMessage(item), `Đã copy tin nhắn nhắc ${m.name}!`);
      item.reminded = true;
      saveState();
      const phone = normalizePhone(m.phone);
      if (phone) {
        window.open(`https://zalo.me/${phone}`, '_blank', 'noopener');
      } else {
        showToast(`${m.name} chưa có số điện thoại Zalo. Hãy cập nhật trong mục Thành viên.`, 'error');
      }
      renderZaloSection();
    };
  });

  document.querySelectorAll('[data-missing-email]').forEach(btn => {
    btn.onclick = () => {
      const item = state.schedule.find(s => s.id === btn.dataset.missingEmail);
      const m = item ? getMember(item.memberId) : null;
      showToast(`${m ? m.name : 'Thành viên'} chưa có địa chỉ Gmail. Hãy cập nhật trong mục Thành viên.`, 'error');
    };
  });

  document.querySelectorAll('[data-copy-item]').forEach(btn => {
    btn.onclick = () => {
      const item = state.schedule.find(s => s.id === btn.dataset.copyItem);
      if (item) copyText(buildIndividualDutyMessage(item), 'Đã sao chép lời nhắc!');
    };
  });

  document.querySelectorAll('[data-webhook-item]').forEach(btn => {
    btn.onclick = () => {
      const item = state.schedule.find(s => s.id === btn.dataset.webhookItem);
      if (item) triggerWebhook(item);
    };
  });

  const badge = document.getElementById('botStatusBadge');
  if (badge) {
    if (getActiveAppsScriptUrl()) {
      badge.textContent = 'Đã kết nối Gmail Bot';
      badge.className = 'self-start sm:self-auto text-[11px] font-semibold px-2.5 py-1 rounded-full bg-brand-50 border border-brand-200 text-brand-700 shrink-0';
    } else {
      badge.textContent = 'Chưa gắn URL trong config.js';
      badge.className = 'self-start sm:self-auto text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-600 shrink-0';
    }
  }
  renderZaloPreview();
  if (window.lucide) lucide.createIcons();
}

function renderZaloPreview() {
  const type = document.getElementById('zaloTemplateType').value;
  const tone = document.getElementById('zaloTone').value;
  const ai = computeAIAnalysis();
  const todayItems = state.schedule.filter(s => s.date === isoDate(0));
  const nextItems = state.schedule.filter(s => s.date === isoDate(1));
  const lines = [];

  if (tone === 'friendly') lines.push(`📢 CẬP NHẬT ${state.roomName.toUpperCase()} (${fmtDateVN(isoDate(0))})`);
  else if (tone === 'polite') lines.push(`Thông báo ${state.roomName} ngày ${fmtDateVN(isoDate(0))}`);
  else lines.push(`[${state.roomName}] ${fmtDateVN(isoDate(0))}`);

  if (type === 'all' || type === 'fund') {
    lines.push('', `💰 Quỹ phòng: ${fmtVND(ai.curFundTotal)} | Note chi vặt: ${fmtVND(ai.noteReport.total)} (Tổng: ${fmtVND(ai.curTotal)})`);
    if (ai.unpaidList.length) {
      lines.push('Chưa đóng đủ:');
      ai.unpaidList.forEach(x => lines.push(`- ${x.member.name}: ${fmtVND(x.owes)}`));
    } else {
      lines.push('✅ Đã đóng đủ 100%!');
    }
  }
  if (type === 'all' || type === 'chore') {
    lines.push('');
    const fmtDutyList = arr => arr.map(it => `${getMember(it.memberId).name} (${it.taskName})`).join(', ');
    if (todayItems.length) lines.push(`🧹 Trực nhật hôm nay: ${fmtDutyList(todayItems)}`);
    if (nextItems.length) lines.push(`📅 Ngày mai: ${fmtDutyList(nextItems)}`);
  }
  lines.push('', tone === 'friendly' ? 'Cả nhà check trên RoomMate Hub nhé! ❤️' : 'Mong mọi người phối hợp hoàn thành đúng lịch.');
  document.getElementById('zaloMessagePreview').value = lines.join('\n');
}

function initZaloEvents() {
  document.getElementById('zaloTemplateType').onchange = renderZaloPreview;
  document.getElementById('zaloTone').onchange = renderZaloPreview;
  document.getElementById('regenerateZaloBtn').onclick = () => renderZaloPreview();
  document.getElementById('copyZaloBtn').onclick = () =>
    copyText(document.getElementById('zaloMessagePreview').value, 'Đã sao chép thông báo Zalo!');
  document.getElementById('syncScheduleBotBtn').onclick = () => syncScheduleToBot();
  document.getElementById('sendMonthlyBotBtn').onclick = () => sendMonthlyReportToBot(false);
  const sendTodayDutyBtn = document.getElementById('sendTodayDutyBotBtn');
  if (sendTodayDutyBtn) sendTodayDutyBtn.onclick = () => sendTodayDutyToBot(false);

  document.getElementById('browserNotifyTestBtn').onclick = async () => {
    if (typeof ensureChoreScheduleFresh === 'function') ensureChoreScheduleFresh(false);
    const todayItems = state.schedule.filter(s => s.date === isoDate(0));
    const notifyList = todayItems.length ? todayItems : (state.schedule[0] ? [state.schedule[0]] : []);
    const msg = notifyList.length
      ? notifyList.map(it => `${getMember(it.memberId).name}: ${it.taskName}`).join(' | ')
      : 'Hôm nay đến lượt trực nhật phòng!';
    if (!('Notification' in window)) {
      showToast('Trình duyệt không hỗ trợ thông báo đẩy.', 'error');
      return;
    }
    try {
      let perm = Notification.permission;
      if (perm === 'default') perm = await Notification.requestPermission();
      if (perm === 'granted') {
        new Notification('RoomMate Hub – Nhắc trực nhật', { body: msg });
        showToast('Đã gửi thông báo thử!', 'success');
      } else {
        showToast('Bạn chưa cấp quyền thông báo.', 'error');
      }
    } catch (e) {
      showToast('Không thể kích hoạt thông báo ở chế độ xem này.', 'dark');
    }
  };
}
