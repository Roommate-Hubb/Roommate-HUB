/* ==========================================================================
   motion.js - Bộ máy chuyển động RoomMate Hub v5.2
   Chỉ lo phần nhìn, không đụng dữ liệu. Ba nguyên tắc để không bị khựng:
   1. Chỉ cho chuyển động transform / opacity / scale (card màn hình tự lo, không phải tính lại bố cục).
   2. Đọc kích thước một lượt rồi mới chạy hiệu ứng, không đọc - ghi xen kẽ.
   3. Chạy bằng Web Animations nên không thêm / xóa class: xong là phần tử trở về y như cũ.
   ========================================================================== */

const __motionPrevNumbers = {};
let __confettiRaf = null;

const FX_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const FX_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

function prefersReducedMotion() {
  if (document.body && document.body.classList.contains('reduce-motion')) return true;
  if (typeof state !== 'undefined' && state && state.theme && state.theme.motionEnabled === false) return true;
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function isFinePointerDesktop() {
  return !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Chạy một hiệu ứng ngắn. Trình duyệt cũ không hỗ trợ hoặc người dùng tắt chuyển động
 * thì trả về null, phần tử vẫn hiện bình thường.
 */
function fxAnimate(el, frames, options) {
  if (!el || typeof el.animate !== 'function' || prefersReducedMotion()) return null;
  try {
    return el.animate(frames, Object.assign({ duration: 240, easing: FX_OUT, fill: 'backwards' }, options));
  } catch (e) {
    return null;
  }
}

/**
 * Cho phần tử hiện ra từ trạng thái `from` về đúng dáng vẻ vốn có của nó
 * (mục đang mờ sẵn, ví dụ việc đã xong, thì vẫn mờ như cũ chứ không nháy sáng).
 */
function fxIn(el, from, options) {
  return fxAnimate(el, [Object.assign({ offset: 0 }, from)], options);
}

/**
 * lucide.createIcons() vẽ lại TẤT CẢ biểu tượng trên trang mỗi lần gọi (hơn 170 cái).
 * Đánh dấu biểu tượng đã vẽ để lần sau chỉ vẽ cái mới: đổi tab nhẹ hẳn và biểu tượng không bị giật.
 */
(function drawOnlyNewIcons() {
  if (typeof lucide === 'undefined' || !lucide || typeof lucide.createIcons !== 'function') return;
  const drawIcons = lucide.createIcons;
  try {
    lucide.createIcons = function (options) {
      if (options) return drawIcons.call(lucide, options);
      if (!document.querySelector('[data-lucide]')) return undefined;
      const result = drawIcons.call(lucide);
      document.querySelectorAll('svg[data-lucide]').forEach(svg => svg.removeAttribute('data-lucide'));
      return result;
    };
  } catch (e) { /* giữ nguyên cách vẽ cũ */ }
})();

/* ==========================================================================
   Tự giảm hiệu ứng trên máy yếu: hai lần đổi tab liền nhau mà nhiều khung hình
   bị chậm thì các lần sau chỉ còn mờ dần, bỏ phần hiện lần lượt.
   ========================================================================== */
let __fxLite = false;
let __fxSlowRuns = 0;
let __fxWatchId = 0;

function fxWatchFrames() {
  if (__fxLite || document.hidden) return;
  const watchId = ++__fxWatchId;
  let last = 0;
  let count = 0;
  let slow = 0;
  function step(now) {
    if (watchId !== __fxWatchId) return; // người dùng lướt tab liên tục, chỉ đo lần cuối
    if (last) {
      const gap = now - last;
      if (gap > 400) return; // vừa chuyển sang ứng dụng khác, không tính
      count++;
      if (count > 2 && gap > 40) slow++;
    }
    last = now;
    if (count < 18) {
      requestAnimationFrame(step);
    } else if (slow >= 6) {
      __fxSlowRuns++;
      if (__fxSlowRuns >= 2) __fxLite = true;
    } else {
      __fxSlowRuns = 0;
    }
  }
  requestAnimationFrame(step);
}

/* ==========================================================================
   Số chạy & vòng tròn điểm
   ========================================================================== */

/**
 * Eased numeric count-up for KPI values (exact formatting on every frame)
 */
function animateCountUp(el, targetValue, formatter, key = '', duration = 480) {
  if (!el) return;
  const endVal = Number(targetValue) || 0;
  const startVal = (key && typeof __motionPrevNumbers[key] === 'number') ? __motionPrevNumbers[key] : 0;
  if (key) __motionPrevNumbers[key] = endVal;

  if (prefersReducedMotion() || startVal === endVal || duration <= 0) {
    el.textContent = formatter(endVal);
    return;
  }

  const startTime = performance.now();
  function step(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = easeOutCubic(progress);
    const current = startVal + (endVal - startVal) * eased;
    el.textContent = formatter(current);
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = formatter(endVal);
    }
  }
  requestAnimationFrame(step);
}

/**
 * Animate all numeric KPI targets with [data-count-target] inside any container
 */
function animateCountTargetsIn(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-count-target]').forEach(el => {
    const target = Number(el.dataset.countTarget);
    const formatType = el.dataset.countFormat || 'vnd';
    const key = el.dataset.countKey || '';
    if (formatType === 'score') {
      if (target <= 0) el.textContent = '--';
      else animateCountUp(el, target, (v) => `${Math.round(v)}/100`, key, 500);
    } else if (formatType === 'int') {
      animateCountUp(el, target, (v) => String(Math.round(v)), key, 420);
    } else if (formatType === 'pct') {
      animateCountUp(el, target, (v) => `${Math.round(v)}%`, key, 460);
    } else if (formatType === 'star') {
      animateCountUp(el, target, (v) => `${v.toFixed(1)} / 5 ★`, key, 460);
    } else {
      animateCountUp(el, target, (v) => fmtVND(v), key, 480);
    }
  });
}

function animateDashboardKPIs() {
  animateCountTargetsIn(document.getElementById('kpiCards'));
}

/**
 * Vòng tròn điểm AI: chạy từ 0 khi mới mở tab, còn lúc đồng bộ nền thì chỉ nhích tới điểm mới
 */
function animateAIScoreRing(scoreValue) {
  const circle = document.getElementById('aiScoreRingCircle');
  const numEl = document.getElementById('aiScoreRingValue');
  if (!circle) return;
  const r = Number(circle.getAttribute('r')) || 28;
  const circumference = 2 * Math.PI * r;
  circle.style.strokeDasharray = `${circumference}`;

  const pct = Math.max(0, Math.min(100, Number(scoreValue) || 0));
  const targetOffset = circumference * (1 - pct / 100);
  const numText = pct > 0 ? String(Math.round(pct)) : '--';

  if (prefersReducedMotion()) {
    circle.style.strokeDashoffset = `${targetOffset}`;
    if (numEl) numEl.textContent = numText;
    return;
  }

  const justOpened = __fxPanelId !== 'tab-ai';
  if (justOpened) {
    circle.style.transition = 'none';
    circle.style.strokeDashoffset = `${circumference}`;
    void circle.getBoundingClientRect();
  }
  circle.style.transition = 'stroke-dashoffset 780ms cubic-bezier(0.22, 1, 0.36, 1)';
  circle.style.strokeDashoffset = `${targetOffset}`;

  if (numEl) {
    if (pct <= 0) numEl.textContent = '--';
    else animateCountUp(numEl, pct, (v) => String(Math.round(v)), 'ai_ring_score', 700);
  }
}

/* ==========================================================================
   Viên nền trượt theo mục đang chọn (menu bên trái & menu dưới điện thoại)
   ========================================================================== */
function updateNavSlidingPill() {
  updateDesktopNavPill();
  updateMobileNavPill();
}

function updateDesktopNavPill() {
  const nav = document.getElementById('desktopNav');
  if (!nav) return;
  const activeBtn = nav.querySelector('.nav-btn.nav-active');
  const height = activeBtn ? activeBtn.offsetHeight : 0;
  const top = height ? activeBtn.offsetTop : 0;

  let pill = nav.querySelector('.nav-sliding-pill');
  if (!height) {
    if (pill) pill.style.opacity = '0';
    if (nav.classList.contains('has-sliding-pill')) nav.classList.remove('has-sliding-pill');
    return;
  }
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'nav-sliding-pill';
    pill.setAttribute('aria-hidden', 'true');
  }
  pill.style.height = `${height}px`;
  pill.style.transform = `translateY(${top}px)`;
  pill.style.opacity = '1';
  if (!pill.parentNode) nav.prepend(pill);
  if (!nav.classList.contains('has-sliding-pill')) nav.classList.add('has-sliding-pill');
}

function updateMobileNavPill(slide = true) {
  const box = document.getElementById('mobileNavScroll');
  if (!box) return;
  const btn = box.querySelector('.mnav-btn.mnav-active');
  const width = btn ? btn.offsetWidth : 0;
  let pill = document.getElementById('mobileNavPill');
  if (!width) {
    if (pill) pill.style.opacity = '0';
    delete box.dataset.fxPill;
    return;
  }

  // Đọc hết vị trí trước, kể cả lúc viên nền đang trượt dở
  const left = btn.offsetLeft;
  const top = btn.offsetTop;
  const height = btn.offsetHeight;
  let from = null;
  if (slide && pill && pill.style.opacity === '1') {
    const now = pill.getBoundingClientRect();
    if (now.width) from = { left: now.left - box.getBoundingClientRect().left + box.scrollLeft, width: now.width };
  }

  if (!pill) {
    pill = document.createElement('span');
    pill.id = 'mobileNavPill';
    pill.setAttribute('aria-hidden', 'true');
    pill.style.position = 'absolute';
    box.appendChild(pill);
  }
  if (pill.__slide) pill.__slide.cancel();
  pill.style.left = `${left}px`;
  pill.style.top = `${top}px`;
  pill.style.width = `${width}px`;
  pill.style.height = `${height}px`;
  pill.style.opacity = '1';
  box.dataset.fxPill = '1';

  if (from && Math.abs(from.left - left) > 1) {
    pill.__slide = fxAnimate(pill, [
      { transform: `translate3d(${(from.left - left).toFixed(1)}px, 0, 0) scaleX(${(from.width / width).toFixed(3)})` },
      { transform: 'none' }
    ], { duration: 320 });
  }
}

/* ==========================================================================
   Mở tab: các khối đang nằm trong màn hình hiện lần lượt, trượt nhẹ theo hướng
   của tab mới; mục nằm dưới thì hiện khi cuộn tới.
   ========================================================================== */
let __fxPanelId = '';
let __fxEnterRuns = [];
let __fxEnterTimer = null;
let __fxScrollObserver = null;

const FX_SCROLL_ITEMS = '#expenseList > .card, #choresScheduleList > div, #notesList > div, #feedbackList > div, #activityHistory > div';

function fxCollectBlocks(root, out, depth) {
  for (const el of root.children) {
    if (out.length >= 24) return;
    if (el.classList.contains('hidden')) continue;
    if (depth < 4 && !el.classList.contains('card') && el.querySelector('.card')) fxCollectBlocks(el, out, depth + 1);
    else out.push(el);
  }
}

function fxEnterBlocks(root, dx, dy, atPageTop) {
  if (!root || prefersReducedMotion() || typeof root.animate !== 'function') return;
  __fxEnterRuns.forEach(run => run.cancel());
  __fxEnterRuns = [];

  if (__fxLite) {
    const run = fxIn(root, { opacity: 0 }, { duration: 160 });
    if (run) __fxEnterRuns.push(run);
    return;
  }

  // Đọc một lượt
  const blocks = [];
  fxCollectBlocks(root, blocks, 0);
  const listItems = Array.from(root.querySelectorAll(FX_SCROLL_ITEMS));
  const shift = atPageTop ? (window.scrollY || 0) : 0;
  const fold = window.innerHeight || 800;
  const visible = blocks.filter(el => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top + shift < fold && r.bottom + shift > 0;
  });
  const below = typeof IntersectionObserver === 'undefined' ? [] : listItems.filter(el => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top + shift >= fold;
  });

  // Rồi mới chạy hiệu ứng
  visible.forEach((el, i) => {
    const run = fxIn(el, { opacity: 0, transform: `translate3d(${dx}px, ${dy}px, 0)` }, { duration: 300, delay: Math.min(i, 7) * 32 });
    if (run) __fxEnterRuns.push(run);
  });
  below.forEach(fxShowWhenScrolledTo);
}

function fxShowWhenScrolledTo(el) {
  if (!__fxScrollObserver) {
    __fxScrollObserver = new IntersectionObserver((entries) => {
      let order = 0;
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const item = entry.target;
        __fxScrollObserver.unobserve(item);
        delete item.dataset.fxWait;
        fxIn(item, { opacity: 0, transform: 'translate3d(0, 14px, 0)' }, { duration: 280, delay: Math.min(order++, 4) * 30 });
      });
    });
  }
  el.dataset.fxWait = '1';
  __fxScrollObserver.observe(el);
}

function fxTabOrder(panelId) {
  const btn = document.querySelector(`#mobileNavScroll .mnav-btn[data-tab="${panelId.slice(4)}"]`);
  return btn ? Array.prototype.indexOf.call(btn.parentNode.children, btn) : -1;
}

/** setTab() gọi hàm này sau khi vẽ xong nội dung tab mới */
function runStaggerReveal(panelEl) {
  if (!panelEl) return;
  const prevId = __fxPanelId;
  __fxPanelId = panelEl.id;
  if (prefersReducedMotion()) return;
  try {
    if (__fxScrollObserver) __fxScrollObserver.disconnect();
    document.querySelectorAll('[data-fx-wait]').forEach(el => { delete el.dataset.fxWait; });

    const changed = !!prevId && prevId !== panelEl.id;
    const dir = changed ? Math.sign(fxTabOrder(panelEl.id) - fxTabOrder(prevId)) : 0;
    // Thanh tiến độ chỉ chạy khi mở tab, không chạy lại mỗi lần đồng bộ nền
    clearTimeout(__fxEnterTimer);
    document.querySelectorAll('[data-fx-enter]').forEach(el => { delete el.dataset.fxEnter; });
    panelEl.dataset.fxEnter = '1';
    __fxEnterTimer = setTimeout(() => { delete panelEl.dataset.fxEnter; }, 1000);

    fxEnterBlocks(panelEl, dir * 16, dir ? 6 : 10, true);
    if (changed) {
      ['pageTitle', 'pageSubtitle'].forEach((id, i) => fxIn(document.getElementById(id), { opacity: 0, transform: `translate3d(${dir * 10}px, 0, 0)` }, { duration: 240, delay: i * 40 }));
    }
    fxWatchFrames();
  } catch (e) { /* hiệu ứng lỗi thì thôi, tab vẫn mở bình thường */ }
}

/* ==========================================================================
   Phản hồi thao tác
   ========================================================================== */

/**
 * Animate Auth Form entrance when switching between Login / Register / Forgot
 */
function animateAuthFormEnter(formEl) {
  if (!formEl) return;
  fxIn(document.querySelector('#authScreen h1.auth-brand-title'), { opacity: 0, transform: 'translate3d(-10px, 0, 0)' }, { duration: 320 });
  Array.from(formEl.children).forEach((el, i) => fxIn(el, { opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { duration: 260, delay: Math.min(i, 7) * 35 }));
}

/**
 * Tactile horizontal shake on form validation error
 */
function triggerShake(el) {
  fxAnimate(el, [
    { transform: 'translateX(0)' },
    { transform: 'translateX(-6px)' },
    { transform: 'translateX(6px)' },
    { transform: 'translateX(-4px)' },
    { transform: 'translateX(3px)' },
    { transform: 'translateX(0)' }
  ], { duration: 380, fill: 'none' });
}

/**
 * Brief spring pop feedback on an element
 */
function triggerPop(el) {
  if (!el) return;
  const wide = el.offsetWidth > 240;
  fxAnimate(el, { scale: wide ? ['1', '1.012', '1'] : ['0.86', '1.12', '1'] }, { duration: 320, easing: 'ease-out', fill: 'none' });
}

/**
 * Bấm nút: nút lún nhẹ rồi nảy lại. Bấm sát mép thì bỏ qua để nút không co khỏi đầu ngón tay
 * (nếu co mất thì trình duyệt sẽ không tính là đã bấm).
 */
function attachPressFeedback() {
  const PRESSABLE = 'button, summary, [role="button"], a.btn-primary, a.rounded-lg, a.rounded-xl';
  const SKIP = '#mobileNavSwipeHint, .rmh-theme-switch, #authScreen button[type="submit"], #sendOtpBtn';
  let pressed = null;

  const release = () => {
    if (!pressed) return;
    const { el, run, to } = pressed;
    pressed = null;
    const bounce = () => {
      fxAnimate(el, { scale: [String(to), '1'] }, { duration: 260, easing: FX_SPRING, fill: 'none' });
      run.cancel();
    };
    if (run.playState === 'running') run.onfinish = bounce;
    else bounce();
  };

  document.addEventListener('pointerdown', (e) => {
    release();
    if (e.button || !e.target.closest || prefersReducedMotion()) return;
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.closest(SKIP)) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const shrink = Math.min(0.06, 7 / Math.max(rect.width, rect.height));
    const safeX = rect.width * shrink / 2 + 5;
    const safeY = rect.height * shrink / 2 + 5;
    const nearEdge = e.clientX - rect.left < safeX || rect.right - e.clientX < safeX
      || e.clientY - rect.top < safeY || rect.bottom - e.clientY < safeY;
    if (el.matches('.btn-primary, button.bg-brand-600, button.bg-rose-600, button.bg-emerald-600, button.bg-sky-600')) fxRipple(el, e, rect);
    if (nearEdge) return;
    const to = 1 - shrink;
    const run = fxAnimate(el, { scale: ['1', String(to)] }, { duration: 90, easing: 'ease-out', fill: 'forwards' });
    if (run) pressed = { el, run, to };
  }, { passive: true });

  ['pointerup', 'pointercancel', 'dragend', 'blur'].forEach(type => window.addEventListener(type, release, { passive: true }));

  // Ô tích & nút chọn nảy nhẹ khi đổi trạng thái
  document.addEventListener('change', (e) => {
    const input = e.target;
    if (!input || !input.matches || !input.matches('input[type="checkbox"], input[type="radio"]')) return;
    fxAnimate(input, { scale: ['0.7', '1.18', '1'] }, { duration: 280, easing: 'ease-out', fill: 'none' });
  }, { passive: true });
}

/**
 * Gợn sóng khi bấm nút màu: vẽ bằng ::before có sẵn trong CSS nên không chèn thêm gì vào nút
 */
function fxRipple(btn, e, rect) {
  const size = Math.ceil(Math.hypot(rect.width, rect.height) * 2);
  btn.style.setProperty('--fx-rs', `${size}px`);
  btn.style.setProperty('--fx-rx', `${Math.round(e.clientX - rect.left - size / 2)}px`);
  btn.style.setProperty('--fx-ry', `${Math.round(e.clientY - rect.top - size / 2)}px`);
  fxAnimate(btn, [
    { opacity: 0.3, transform: 'scale(0.05)' },
    { opacity: 0, transform: 'scale(1)' }
  ], { duration: 520, easing: 'ease-out', fill: 'none', pseudoElement: '::before' });
}

/**
 * Chuyển tab con trong Quỹ phòng, đổi chuyến đi, mở mục thu gọn: nội dung mới trượt vào.
 * Nghe ở document nên chạy SAU khi web đã xử lý xong cú bấm.
 */
function attachSectionTransitions() {
  const fundPanel = (btn) => document.getElementById(btn.dataset.fundSub === 'notes' ? 'fundNotesPanel' : 'fundExpensesPanel');
  let fundWillSwitch = false;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('.fund-sub-btn');
    const panel = btn && fundPanel(btn);
    fundWillSwitch = !!panel && panel.classList.contains('hidden');
  }, true);
  document.addEventListener('click', (e) => {
    if (!e.target.closest || prefersReducedMotion()) return;
    const btn = e.target.closest('.fund-sub-btn, [data-select-trip], summary');
    if (!btn) return;
    if (btn.matches('.fund-sub-btn')) {
      if (fundWillSwitch) fxEnterBlocks(fundPanel(btn), btn.dataset.fundSub === 'notes' ? 16 : -16, 0, false);
    } else if (btn.matches('[data-select-trip]')) {
      fxEnterBlocks(document.getElementById('activeTripContainer'), 0, 10, false);
    } else {
      const box = btn.parentElement;
      requestAnimationFrame(() => {
        if (!box || !box.open) return;
        Array.from(box.children).forEach(el => {
          if (el !== btn) fxIn(el, { opacity: 0, transform: 'translate3d(0, -6px, 0)' }, { duration: 220 });
        });
      });
    }
  });
}

/* ==========================================================================
   Mục mới thêm (khoản chi, note, khoản đi chơi, tin nhắn) trượt vào đúng một lần.
   Web vẽ lại cả danh sách mỗi lần đồng bộ nên phải nhớ mã các mục đã có.
   ========================================================================== */
function fxScope() {
  return `${state.roomCode || ''}|${currentUser ? currentUser.id : ''}`;
}

function attachNewItemEffects() {
  if (typeof MutationObserver === 'undefined') return;

  let known = null;
  let knownScope = '';
  const watchLists = new MutationObserver(() => {
    if (!state) return;
    const ids = new Set();
    (state.expenses || []).forEach(x => ids.add(`e:${x.id}`));
    (state.quickNotes || []).forEach(x => ids.add(`n:${x.id}`));
    (state.trips || []).forEach(t => (t.expenses || []).forEach(x => ids.add(`t:${x.id}`)));
    const before = knownScope === fxScope() ? known : null;
    known = ids;
    knownScope = fxScope();
    if (!before || prefersReducedMotion()) return;
    const fresh = Array.from(document.querySelectorAll('[data-fx-key]')).filter(el => ids.has(el.dataset.fxKey) && !before.has(el.dataset.fxKey));
    if (fresh.length > 3) return; // tải cả loạt từ máy chủ thì không cần diễn
    fresh.forEach(el => fxIn(el, { opacity: 0, transform: 'translate3d(0, -14px, 0) scale(0.97)' }, { duration: 380 }));
  });
  ['expenseList', 'notesList', 'activeTripContainer'].forEach(id => {
    const el = document.getElementById(id);
    if (el) watchLists.observe(el, { childList: true });
  });

  let chatKnown = null;
  let chatScope = '';
  const chatBox = document.getElementById('roomChatMessages');
  if (chatBox) {
    new MutationObserver(() => {
      if (!state) return;
      const msgs = state.roomChatMessages || [];
      const before = chatScope === fxScope() ? chatKnown : null;
      chatKnown = new Set(msgs.map(m => m.id));
      chatScope = fxScope();
      if (!before || prefersReducedMotion()) return;
      let fresh = 0;
      while (fresh < msgs.length && !before.has(msgs[msgs.length - 1 - fresh].id)) fresh++;
      if (!fresh || fresh > 3) return;
      Array.from(chatBox.children).filter(row => row.classList.contains('items-start')).slice(-fresh).forEach((row, i) => {
        const mine = row.classList.contains('flex-row-reverse');
        fxIn(row, { opacity: 0, transform: `translate3d(${mine ? 12 : -12}px, 8px, 0) scale(0.96)` }, { duration: 320, delay: i * 60 });
      });
    }).observe(chatBox, { childList: true });
  }

  const aiBox = document.getElementById('aiChatMessages');
  if (aiBox) {
    new MutationObserver((records) => {
      const last = records[records.length - 1];
      const row = last && last.addedNodes.length === 1 ? last.addedNodes[0] : null;
      if (!row || row.nodeType !== 1) return;
      const mine = row.classList.contains('justify-end');
      fxIn(row, { opacity: 0, transform: `translate3d(${mine ? 12 : -12}px, 8px, 0) scale(0.96)` }, { duration: 320 });
    }).observe(aiBox, { childList: true });
  }
}

/**
 * Lightweight HTML5 Canvas Confetti celebration burst (auto-cleans after ~1.1s)
 */
function triggerConfetti(originEl = null) {
  if (prefersReducedMotion()) return;
  const old = document.getElementById('motionConfettiCanvas');
  if (old) old.remove();
  if (__confettiRaf) cancelAnimationFrame(__confettiRaf);

  const canvas = document.createElement('canvas');
  canvas.id = 'motionConfettiCanvas';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  let ox = w * 0.5;
  let oy = h * 0.36;
  if (originEl && typeof originEl.getBoundingClientRect === 'function') {
    const r = originEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      ox = r.left + r.width / 2;
      oy = r.top + r.height / 2;
    }
  }

  const cs = getComputedStyle(document.documentElement);
  const brand600 = cs.getPropertyValue('--brand-600').trim() || '#1d4ed8';
  const brand500 = cs.getPropertyValue('--brand-500').trim() || '#3b82f6';
  const accent = cs.getPropertyValue('--brand-accent').trim() || '#f97316';
  const palette = [brand600, brand500, accent, '#10b981', '#fbbf24', '#ec4899'];

  const count = w < 640 ? 28 : 46;
  const particles = [];
  for (let i = 0; i < count; i++) {
    const angle = (-Math.PI / 2) + (Math.random() - 0.5) * Math.PI * 1.45;
    const speed = 3.8 + Math.random() * 6.8;
    particles.push({
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.0,
      size: 4 + Math.random() * 4.5,
      color: palette[i % palette.length],
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.28,
      shape: i % 3 === 0 ? 'circle' : 'rect'
    });
  }

  const start = performance.now();
  const duration = 1100;

  function draw(now) {
    const elapsed = now - start;
    const progress = elapsed / duration;
    if (progress >= 1) {
      canvas.remove();
      __confettiRaf = null;
      return;
    }
    ctx.clearRect(0, 0, w, h);
    const alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
    ctx.globalAlpha = alpha;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.22;
      p.vx *= 0.985;
      p.rot += p.vrot;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
      }
      ctx.restore();
    }
    __confettiRaf = requestAnimationFrame(draw);
  }
  __confettiRaf = requestAnimationFrame(draw);
}

/**
 * Top Scroll Progress Bar
 */
function attachScrollProgressBar() {
  let bar = document.getElementById('motionScrollProgress');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'motionScrollProgress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.prepend(bar);
  }
  let ticking = false;
  let shown = false;
  // Chỉ đổi class khi thật sự cần: mỗi lần đổi class Tailwind lại quét cả trang, cuộn sẽ bị khựng
  const show = (on) => {
    if (on === shown) return;
    shown = on;
    bar.classList.toggle('visible', on);
  };
  const update = () => {
    ticking = false;
    if (prefersReducedMotion() || document.body.classList.contains('auth-locked')) {
      show(false);
      return;
    }
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (maxScroll < 60 || scrollTop < 8) {
      show(false);
      bar.style.transform = 'scaleX(0)';
      return;
    }
    const pct = Math.min(1, Math.max(0, scrollTop / maxScroll));
    show(true);
    bar.style.transform = `scaleX(${pct.toFixed(4)})`;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  window.addEventListener('resize', update, { passive: true });
}

/**
 * Desktop-only 3D tilt + spotlight sheen on Hero Duty Banner
 */
function attachHeroSpotlight() {
  if (!isFinePointerDesktop()) return;

  document.addEventListener('pointermove', (e) => {
    if (prefersReducedMotion()) return;
    const hero = e.target.closest('.hero-duty-card');
    if (!hero) return;
    const rect = hero.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;   // 0..1
    const ny = (e.clientY - rect.top) / rect.height;   // 0..1
    const rotY = (nx - 0.5) * 6;   // -3deg .. +3deg
    const rotX = (0.5 - ny) * 5;   // -2.5deg .. +2.5deg
    hero.style.setProperty('--mx', `${(nx * 100).toFixed(1)}%`);
    hero.style.setProperty('--my', `${(ny * 100).toFixed(1)}%`);
    hero.style.setProperty('--rx', `${rotX.toFixed(2)}deg`);
    hero.style.setProperty('--ry', `${rotY.toFixed(2)}deg`);
    if (!hero.classList.contains('spotlight-active')) hero.classList.add('spotlight-active');
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    const hero = e.target.closest('.hero-duty-card');
    if (hero && !hero.contains(e.relatedTarget)) {
      hero.classList.remove('spotlight-active');
      hero.style.setProperty('--rx', '0deg');
      hero.style.setProperty('--ry', '0deg');
    }
  }, { passive: true });
}

/**
 * Subtle desktop-only magnetic hover pull on .btn-primary buttons (2.5px max)
 */
function attachMagneticButtons() {
  if (!isFinePointerDesktop()) return;

  document.addEventListener('pointermove', (e) => {
    if (prefersReducedMotion()) return;
    const btn = e.target.closest('.btn-primary');
    if (!btn || btn.disabled || btn.offsetWidth > 260) return;
    const rect = btn.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 5;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 4;
    btn.style.transform = `translate(${dx.toFixed(1)}px, ${(dy - 1).toFixed(1)}px)`;
    btn.dataset.magActive = '1';
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    const btn = e.target.closest('.btn-primary');
    if (btn && btn.dataset.magActive && !btn.contains(e.relatedTarget)) {
      btn.style.transform = '';
      delete btn.dataset.magActive;
    }
  }, { passive: true });
}

function initMotionEvents() {
  [
    attachScrollProgressBar,
    attachPressFeedback,
    attachSectionTransitions,
    attachNewItemEffects,
    attachHeroSpotlight,
    attachMagneticButtons
  ].forEach(attach => {
    try { attach(); } catch (e) { /* thiếu một hiệu ứng thì web vẫn chạy */ }
  });
  const placePills = () => {
    updateDesktopNavPill();
    updateMobileNavPill(false);
  };
  window.addEventListener('resize', placePills, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placePills).catch(() => {});
}
