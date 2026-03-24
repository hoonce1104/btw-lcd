/**
 * app.js - 메인 앱 컨트롤러 v3
 * 5-screen 라우팅: clock / login / dashboard / chart / schedule
 */
(function() {

// ── 상태 ─────────────────────────────────────────────────────────────────
var state = {
  currentScreen: 'clock',
  prevScreen:    'clock',
  currentPrices: {
    BTC:  { usd:0, krw:0, change24h:0, history:[] },
    ETH:  { usd:0, krw:0, change24h:0, history:[] },
    USDT: { usd:1, krw:0, change24h:0, history:[] },
    WLFI: { usd:0, krw:0, change24h:0, history:[] },
  },
  trades: [], cashflows: [],
  portfolio: null,
  chartHistories:  { BTC:[], ETH:[], USDT:[], WLFI:[] },
  chartTimestamps: { BTC:[], ETH:[], USDT:[], WLFI:[] },
  currentCoin:    'BTC',
  dashTf:         '5m',
  chartDetailCoin:'BTC',
  chartDetailTf:  '1h',
  schedYear:   new Date().getFullYear(),
  schedMonth:  new Date().getMonth(),
  schedSelDay: null,
  dataMode:    'manual',   // 'manual' | 'csv'
  chartFrom:   'clock',   // 'clock' | 'dashboard' (chart 화면 복귀 대상)
};

var pinBuffer = '';
var _editingTradeId = null;
var clockComp, calComp, dashKlinesChart, klinesChart;
var sparklines    = {};
var QTY_KEY = 'btc_v4_quantities';
var swipeDash     = null;
var swipeChart    = null;
var swipeSched    = null;

// ── 공용 상수 ─────────────────────────────────────────────────────────────
var MN = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
var DN = ['일','월','화','수','목','금','토'];

// ── 공용 헬퍼 ─────────────────────────────────────────────────────────────
// click + touchstart 동시 등록 (모바일 터치 지연 방지)
function addTouchClick(el, fn) {
  if (!el) return;
  el.addEventListener('click', function(e) { e.stopPropagation(); fn(e); });
  el.addEventListener('touchstart', function(e) {
    e.stopPropagation(); e.preventDefault(); fn(e);
  }, { passive: false });
}

// 변화율 요소 업데이트 (cdt-change 계열)
function applyChangeEl(el, pct) {
  if (!el) return;
  var up = pct >= 0;
  el.textContent = (up ? '+' : '') + pct.toFixed(2) + '%';
  el.className   = 'cdt-change ' + (up ? 'up' : 'down');
}

// ── 야간 모드 ─────────────────────────────────────────────────────────────
function applyNightMode() {
  var h = new Date().getHours();
  document.body.classList.toggle('night-mode', h >= 20 || h < 7);
}

// ── 화면 전환 (슬라이드 or 페이드) ─────────────────────────────────────────
function showScreen(name, slide) {
  // slide: 'left' | 'right' | undefined(fade)
  var prev   = state.currentScreen;
  var prevEl = document.getElementById('screen-' + prev);
  var nextEl = document.getElementById('screen-' + name);
  if (!nextEl) return;

  state.prevScreen    = prev;
  state.currentScreen = name;

  var bb = document.getElementById('btn-back');

  if (slide && prevEl && prev !== name) {
    // 수평 슬라이드 전환
    var inFrom  = slide === 'left'  ? '100%' : '-100%';
    var outTo   = slide === 'left'  ? '-30%' :  '100%';

    nextEl.style.cssText = 'transform:translateX('+inFrom+');opacity:1;transition:none;';
    nextEl.classList.add('active');

    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        var dur = '0.38s cubic-bezier(0.4,0,0.2,1)';
        prevEl.style.transition = 'transform '+dur+',opacity '+dur;
        nextEl.style.transition = 'transform '+dur;
        prevEl.style.transform  = 'translateX('+outTo+')';
        prevEl.style.opacity    = '0.2';
        nextEl.style.transform  = 'translateX(0)';

        setTimeout(function() {
          prevEl.classList.remove('active');
          prevEl.style.cssText = '';
          nextEl.style.transition = '';
          afterShow(name, bb);
        }, 390);
      });
    });
  } else {
    // 페이드 전환
    document.querySelectorAll('.screen').forEach(function(s) {
      s.classList.remove('active');
      s.style.cssText = '';
    });
    nextEl.classList.add('active');
    afterShow(name, bb);
  }
}

function afterShow(name, bb) {
  // global back button only for dashboard (chart/schedule have their own header buttons)
  if (bb) bb.classList.toggle('hidden', name !== 'dashboard');
  if (name === 'dashboard') renderDashboard();
  if (name === 'login') {
    // 서버 인증 방식: PIN 초기화 대신 폼 초기화
    var errEl = document.getElementById('auth-error');
    if (errEl) errEl.textContent = '';
    // readonly 해제 — 앱 시작 시 iOS Face ID 자동 실행 방지용으로 readonly 설정된 것을 풀기
    var unEl;
    if ((unEl = document.getElementById('auth-username'))) unEl.removeAttribute('readonly');
    if ((unEl = document.getElementById('auth-password'))) unEl.removeAttribute('readonly');
    // Face ID 버튼: passkey 등록 여부에 따라 표시
    var faceBtn = document.getElementById('btn-faceid');
    if (faceBtn) faceBtn.classList.toggle('hidden', !window.Auth.hasPasskey());
  }
  if (name === 'schedule') {
    // 서버에서 현재 월 일정 동기화 후 렌더링 (미로그인 시 바로 렌더링)
    if (window.Schedule && window.Schedule.syncMonth) {
      window.Schedule.syncMonth(state.schedYear, state.schedMonth, function() {
        renderScheduleCal();
        renderScheduleList();
      });
    } else {
      renderScheduleCal();
      renderScheduleList();
    }
  }
  if (name === 'clock' && clockComp) clockComp.refreshSchedule();
}

// ── 시계 화면 ─────────────────────────────────────────────────────────────
function initClockScreen() {
  var clockEl = document.getElementById('clock-container');
  var calEl   = document.getElementById('calendar-container');

  if (clockEl) {
    clockComp = new window.ClockComponent(clockEl);
    clockComp.start();
    addTouchClick(clockEl, onClockTap);
  }

  if (calEl) {
    calComp = new window.CalendarComponent(calEl);
    addTouchClick(calEl, function() { showScreen('schedule'); });
  }

  // 코인 카드 → 상세 차트
  ['BTC','ETH','USDT'].forEach(function(coin) {
    var card = document.querySelector('[data-price-card="'+coin+'"]');
    addTouchClick(card, function() { showChartScreen(coin); });
  });

  // 스파크라인
  ['BTC','ETH','USDT'].forEach(function(coin) {
    var el = document.querySelector('[data-price-card="'+coin+'"] .coin-sparkline');
    if (el) sparklines[coin] = new window.SparklineComponent(el);
  });

  // 자정 달력 갱신
  var now = new Date();
  var toMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1) - now;
  setTimeout(function() {
    if (calComp) calComp.refresh();
    setInterval(function() { if (calComp) calComp.refresh(); }, 86400000);
  }, toMidnight);
}

function onClockTap() {
  if (window.Auth.isLoggedIn()) {
    showScreen('dashboard', 'left');
  } else {
    showScreen('login');
  }
}

// ── 로그인 화면 (서버 인증 방식 v9) ─────────────────────────────────────────
// PIN 방식 제거 → username / password / 초대코드 폼 방식으로 교체

function initLoginScreen() {
  // 닫기 버튼 → 시계 화면으로 복귀
  var closeBtn = document.getElementById('login-close');
  if (closeBtn) closeBtn.addEventListener('click', function() { showScreen('clock'); });

  // ── 탭 전환 (로그인 ↔ 회원가입) ───────────────────────────────────────
  var tabLogin    = document.getElementById('tab-login');
  var tabRegister = document.getElementById('tab-register');
  var loginForm   = document.getElementById('login-form');
  var regForm     = document.getElementById('register-form');
  var errEl       = document.getElementById('auth-error');

  function switchTab(mode) {
    // mode: 'login' | 'register'
    var isLogin = (mode === 'login');
    if (tabLogin)    tabLogin.classList.toggle('active', isLogin);
    if (tabRegister) tabRegister.classList.toggle('active', !isLogin);
    if (loginForm)   loginForm.classList.toggle('hidden', !isLogin);
    if (regForm)     regForm.classList.toggle('hidden', isLogin);
    if (errEl)       errEl.textContent = '';
  }

  if (tabLogin)    tabLogin.addEventListener('click',    function() { switchTab('login'); });
  if (tabRegister) tabRegister.addEventListener('click', function() { switchTab('register'); });

  // ── 로그인 제출 ────────────────────────────────────────────────────────
  var btnLoginSubmit = document.getElementById('btn-login-submit');
  if (btnLoginSubmit) {
    btnLoginSubmit.addEventListener('click', function() {
      var username = (document.getElementById('auth-username') || {}).value || '';
      var password = (document.getElementById('auth-password') || {}).value || '';
      if (!username.trim() || !password) {
        if (errEl) errEl.textContent = '아이디와 비밀번호를 입력하세요.';
        return;
      }
      // 버튼 비활성화 (중복 클릭 방지)
      btnLoginSubmit.disabled = true;
      btnLoginSubmit.textContent = '로그인 중...';
      if (errEl) errEl.textContent = '';

      window.Auth.loginWithServer(username.trim(), password)
        .then(function(result) {
          btnLoginSubmit.disabled = false;
          btnLoginSubmit.textContent = '로그인';
          if (result.ok) {
            // role 정보 저장 (admin 여부 판별에 사용)
            window.Auth.currentUser = result.user || null;
            // 로그인 성공 → 대시보드로 이동
            showScreen('dashboard', 'left');
          } else {
            if (errEl) errEl.textContent = result.error || '로그인에 실패했습니다.';
            // 카드 흔들기 애니메이션
            var card = document.querySelector('.login-card');
            if (card) {
              card.classList.add('shake');
              setTimeout(function() { card.classList.remove('shake'); }, 400);
            }
          }
        });
    });
  }

  // Enter 키로 로그인 제출
  document.addEventListener('keydown', function(e) {
    if (state.currentScreen !== 'login') return;
    if (e.key === 'Enter') {
      var loginF = document.getElementById('login-form');
      var regF   = document.getElementById('register-form');
      if (loginF && !loginF.classList.contains('hidden')) {
        var btn = document.getElementById('btn-login-submit');
        if (btn && !btn.disabled) btn.click();
      } else if (regF && !regF.classList.contains('hidden')) {
        var btn2 = document.getElementById('btn-register-submit');
        if (btn2 && !btn2.disabled) btn2.click();
      }
    }
  });

  // ── 회원가입 제출 ──────────────────────────────────────────────────────
  var btnRegSubmit = document.getElementById('btn-register-submit');
  if (btnRegSubmit) {
    btnRegSubmit.addEventListener('click', function() {
      var username   = (document.getElementById('reg-username') || {}).value || '';
      var password   = (document.getElementById('reg-password') || {}).value || '';
      var inviteCode = (document.getElementById('reg-invite')   || {}).value || '';
      if (!username.trim() || !password || !inviteCode.trim()) {
        if (errEl) errEl.textContent = '아이디, 비밀번호, 초대 코드를 모두 입력하세요.';
        return;
      }
      btnRegSubmit.disabled = true;
      btnRegSubmit.textContent = '가입 중...';
      if (errEl) errEl.textContent = '';

      window.Auth.registerWithServer(username.trim(), password, inviteCode.trim())
        .then(function(result) {
          btnRegSubmit.disabled = false;
          btnRegSubmit.textContent = '회원가입';
          if (result.ok) {
            window.Auth.currentUser = result.user || null;
            showToast('회원가입 완료! 환영합니다.');
            showScreen('dashboard', 'left');
          } else {
            if (errEl) errEl.textContent = result.error || '회원가입에 실패했습니다.';
          }
        });
    });
  }

  // ── Face ID / 생체인증 버튼 ────────────────────────────────────────────
  var faceBtn = document.getElementById('btn-faceid');
  if (faceBtn) {
    faceBtn.addEventListener('click', function() {
      if (!window.Auth.hasPasskey()) {
        showToast('Face ID를 등록하려면 먼저 로그인하세요', 'error');
        return;
      }
      window.Auth.authenticatePasskey().then(function(r) {
        if (r.ok) {
          showScreen('dashboard', 'left');
        } else {
          showToast('생체인증 실패: ' + r.error, 'error');
        }
      });
    });
  }
}

// ── 대시보드 화면 ─────────────────────────────────────────────────────────
function initDashboardScreen() {
  // 코인 탭
  document.querySelectorAll('.coin-tab').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.coin-tab').forEach(function(b) { b.classList.remove('active'); });
      btn.classList.add('active');
      state.currentCoin = btn.dataset.coin;
      updateChart();
    });
  });

  // 대시보드 TF 버튼
  document.querySelectorAll('.dash-tf-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.dash-tf-btn').forEach(function(b) { b.classList.remove('active'); });
      btn.classList.add('active');
      state.dashTf = btn.dataset.tf;
      updateChart();
    });
  });

  initCsvUpload();
  initCashflowForm();
  initManualEntryForm();

  // ── 데이터 모드 탭 ─────────────────────────────────────────────────────
  document.querySelectorAll('.data-tab-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.data-tab-btn').forEach(function(b) { b.classList.remove('active'); });
      btn.classList.add('active');
      switchDataMode(btn.dataset.mode);
    });
  });
  switchDataMode(state.dataMode); // 초기 상태 적용

  // ── 도넛 아코디언 토글 ─────────────────────────────────────────────────
  var donutToggle = document.getElementById('donut-toggle');
  var donutBody   = document.getElementById('donut-body');
  if (donutToggle && donutBody) {
    var _donutCollapsed = localStorage.getItem('btc_v8_donut_collapsed') === '1';
    function _applyDonutState() {
      donutBody.classList.toggle('collapsed', _donutCollapsed);
      donutToggle.classList.toggle('collapsed', _donutCollapsed);
      donutToggle.textContent = _donutCollapsed ? '▶' : '▼';
    }
    _applyDonutState();
    donutToggle.addEventListener('click', function() {
      _donutCollapsed = !_donutCollapsed;
      localStorage.setItem('btc_v8_donut_collapsed', _donutCollapsed ? '1' : '0');
      _applyDonutState();
      if (!_donutCollapsed) renderDonutCharts(); // 펼칠 때 차트 재렌더
    });
  }

  // ── 대시보드 코인 가격 카드 → 캔들 차트 전환 ────────────────────────
  document.querySelectorAll('[data-cpc]').forEach(function(card) {
    addTouchClick(card, function() {
      state.chartFrom = 'dashboard';
      showChartScreen(card.dataset.cpc);
    });
  });

  // 스와이프 → 시계 화면 (슬라이드)
  var dashEl = document.getElementById('screen-dashboard');
  if (dashEl) {
    swipeDash = new window.SwipeDetector(dashEl, {
      threshold: 80, maxVertical: 100,
      onSwipeAny: function(dir) {
        showScreen('clock', 'right');
      },
      onProgress: function(dx) {
        if (Math.abs(dx) > 10) {
          dashEl.style.transform = 'translateX(' + Math.round(dx * 0.25) + 'px)';
        } else {
          dashEl.style.transform = '';
        }
      },
    });
  }

  var bb = document.getElementById('btn-back');
  if (bb) bb.addEventListener('click', function() { showScreen('clock', 'right'); });

  window.addEventListener('resize', function() {
    if (dashKlinesChart) dashKlinesChart.resize();
    if (klinesChart && state.currentScreen === 'chart') klinesChart.resize();
  });
}

// ── 상세 차트 화면 ────────────────────────────────────────────────────────
function initChartScreen() {
  // 타임프레임 버튼 생성
  var tfBar = document.getElementById('cdt-tf-bar');
  if (tfBar && window.KLINES_TF_LIST) {
    window.KLINES_TF_LIST.forEach(function(tf) {
      var btn = document.createElement('button');
      btn.className = 'cdt-tf-btn' + (tf.key === state.chartDetailTf ? ' active' : '');
      btn.dataset.tf = tf.key;
      btn.textContent = tf.label;
      btn.addEventListener('click', function() {
        document.querySelectorAll('.cdt-tf-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        state.chartDetailTf = tf.key;
        if (klinesChart) klinesChart.load(state.chartDetailCoin, tf.key);
      });
      tfBar.appendChild(btn);
    });
  }

  // 뒤로 버튼 (출발지에 따라 복귀 화면 결정)
  var backBtn = document.getElementById('cdt-back');
  if (backBtn) backBtn.addEventListener('click', function() {
    showScreen(state.chartFrom === 'dashboard' ? 'dashboard' : 'clock', 'right');
  });

  // 스와이프 뒤로가기
  var chartEl = document.getElementById('screen-chart');
  if (chartEl) {
    swipeChart = new window.SwipeDetector(chartEl, {
      threshold: 80, maxVertical: 100,
      onSwipeAny: function() {
        showScreen(state.chartFrom === 'dashboard' ? 'dashboard' : 'clock', 'right');
      },
    });
  }
}

function showChartScreen(coin) {
  var coinChanged = (state.chartDetailCoin !== coin);
  state.chartDetailCoin = coin;

  // 코인 변경 시 이전 차트 제거 (가격 스케일 리셋)
  if (klinesChart && coinChanged) {
    klinesChart.destroy();
    klinesChart = null;
  }

  // 헤더 업데이트
  var nameEl  = document.getElementById('cdt-coin-name');
  var priceEl = document.getElementById('cdt-coin-price');
  var chgEl   = document.getElementById('cdt-change');
  if (nameEl)  nameEl.textContent = coin;
  var p = state.currentPrices[coin];
  if (priceEl && p.usd > 0) priceEl.textContent = '$' + fmtN(p.usd, coin==='USDT'?4:2);
  applyChangeEl(chgEl, p.change24h);

  showScreen('chart');

  // KlinesChart 초기화 (레이아웃 확정 후 실행)
  setTimeout(function() {
    var container = document.getElementById('cdt-chart');
    if (!container) return;
    if (!klinesChart) {
      klinesChart = new window.KlinesChart(container);
    }
    klinesChart.resize();
    klinesChart.load(coin, state.chartDetailTf);
  }, 80);
}

// ── 일정 화면 ─────────────────────────────────────────────────────────────
function initScheduleScreen() {
  var backBtn = document.getElementById('sch-back');
  if (backBtn) backBtn.addEventListener('click', function() { showScreen('clock'); });

  var addBtn = document.getElementById('sch-add');
  var input  = document.getElementById('sch-input');
  if (addBtn && input) {
    function doAdd() {
      var text = input.value.trim();
      if (!text || state.schedSelDay === null) {
        showToast('날짜를 선택하고 내용을 입력하세요', 'error');
        return;
      }
      var dateStr = buildDateStr(state.schedYear, state.schedMonth, state.schedSelDay);
      window.Schedule.add(dateStr, text);
      input.value = '';
      renderScheduleList();
      renderScheduleCal();
      if (calComp) calComp.refresh(); // 메인 달력 도트 갱신
      if (clockComp) clockComp.refreshSchedule();
    }
    addBtn.addEventListener('click', doAdd);
    input.addEventListener('keydown', function(e) {
      if (e.isComposing || e.keyCode === 229) return; // 한글 IME 조합 중 Enter 무시
      if (e.key === 'Enter') doAdd();
    });
  }

  // 스와이프 뒤로가기
  var schedEl = document.getElementById('screen-schedule');
  if (schedEl) {
    swipeSched = new window.SwipeDetector(schedEl, {
      threshold: 80, maxVertical: 100,
      onSwipeAny: function() { showScreen('clock'); },
    });
  }

  renderScheduleCal();
}

function buildDateStr(y, m, d) {
  return y + '-' + ('0'+(m+1)).slice(-2) + '-' + ('0'+d).slice(-2);
}

function renderScheduleCal() {
  var wrap = document.getElementById('sch-cal-wrap');
  if (!wrap) return;

  var y   = state.schedYear;
  var m   = state.schedMonth;
  var now = new Date();
  var todayY = now.getFullYear(), todayM = now.getMonth(), todayD = now.getDate();

  var firstDay = new Date(y, m, 1).getDay();
  var lastDate = new Date(y, m+1, 0).getDate();

  var dots = window.Schedule ? window.Schedule.getMonth(y, m) : {};

  var html = '<div class="sch-calendar">' +
    '<div class="sch-cal-header">' +
      '<button class="sch-cal-nav" id="sch-prev">‹</button>' +
      '<span class="sch-cal-title">' + y + '년 ' + MN[m] + '</span>' +
      '<button class="sch-cal-nav" id="sch-next">›</button>' +
    '</div>' +
    '<div class="sch-cal-grid">';

  for (var i = 0; i < 7; i++)
    html += '<div class="sch-day-name' + (i===0?' sun':i===6?' sat':'') + '">' + DN[i] + '</div>';

  for (var i = 0; i < firstDay; i++)
    html += '<div class="sch-cell empty"></div>';

  for (var d = 1; d <= lastDate; d++) {
    var dow   = (firstDay + d - 1) % 7;
    var isToday = (d===todayD && m===todayM && y===todayY);
    var isSel   = (d===state.schedSelDay);
    var cls = 'sch-cell' +
      (dow===0?' sun':'') + (dow===6?' sat':'') +
      (isToday?' today':'') + (isSel?' selected':'');
    var evts = dots[d] || [];
    var evtHtml = '';
    if (evts.length) {
      evtHtml = '<div class="sch-events">';
      evts.slice(0, 2).forEach(function(t) { evtHtml += '<span class="sch-event">' + escHtml(t) + '</span>'; });
      evtHtml += '</div>';
    }
    html += '<div class="' + cls + '" data-day="' + d + '">' + d + evtHtml + '</div>';
  }

  html += '</div></div>';
  wrap.innerHTML = html;

  // 이전/다음 달
  document.getElementById('sch-prev').addEventListener('click', function() {
    state.schedMonth--;
    if (state.schedMonth < 0) { state.schedMonth = 11; state.schedYear--; }
    state.schedSelDay = null;
    renderScheduleCal();
    renderScheduleList();
  });
  document.getElementById('sch-next').addEventListener('click', function() {
    state.schedMonth++;
    if (state.schedMonth > 11) { state.schedMonth = 0; state.schedYear++; }
    state.schedSelDay = null;
    renderScheduleCal();
    renderScheduleList();
  });

  // 날짜 선택
  wrap.querySelectorAll('.sch-cell:not(.empty)').forEach(function(cell) {
    cell.addEventListener('click', function() {
      state.schedSelDay = parseInt(cell.dataset.day, 10);
      renderScheduleCal();
      renderScheduleList();
    });
  });
}

function renderScheduleList() {
  var listEl = document.getElementById('sch-list');
  var dateEl = document.getElementById('sch-selected-date');
  if (!listEl) return;

  if (state.schedSelDay === null) {
    if (dateEl) dateEl.textContent = '날짜를 선택하세요';
    listEl.innerHTML = '<div class="sch-empty">날짜를 선택하면 일정을 확인·추가할 수 있어요</div>';
    return;
  }

  var dateStr  = buildDateStr(state.schedYear, state.schedMonth, state.schedSelDay);
  if (dateEl)
    dateEl.textContent = state.schedYear + '년 ' + MN[state.schedMonth] + ' ' + state.schedSelDay + '일';

  var items = window.Schedule.getDay(dateStr);
  if (!items.length) {
    listEl.innerHTML = '<div class="sch-empty">등록된 일정이 없어요</div>';
    return;
  }

  listEl.innerHTML = items.map(function(text, i) {
    return '<div class="sch-item">' +
      '<span class="sch-item-text">' + escHtml(text) + '</span>' +
      '<button class="sch-item-del" data-idx="' + i + '">×</button>' +
    '</div>';
  }).join('');

  listEl.querySelectorAll('.sch-item-del').forEach(function(btn) {
    btn.addEventListener('click', function() {
      window.Schedule.remove(dateStr, parseInt(btn.dataset.idx, 10));
      renderScheduleList();
      renderScheduleCal();
      if (calComp) calComp.refresh();
      if (clockComp) clockComp.refreshSchedule();
    });
  });
}

function escHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── CSV 업로드 ────────────────────────────────────────────────────────────
function initCsvUpload() {
  setupUploadBtn('btn-upload-bithumb', 'input-csv-bithumb', 'bithumb');
  setupUploadBtn('btn-upload-binance', 'input-csv-binance', 'binance');
}

function setupUploadBtn(btnId, inputId, exchange) {
  var btn   = document.getElementById(btnId);
  var input = document.getElementById(inputId);
  if (!btn || !input) return;

  btn.addEventListener('click', function() { input.click(); });
  input.addEventListener('change', function() {
    var file = input.files[0];
    if (!file) return;
    window.CsvParser.parseFile(file, exchange, function(trades, err) {
      if (err) { showToast(err, 'error'); return; }
      if (!trades || !trades.length) { showToast('거래 데이터 없음', 'error'); return; }

      var existing = window.Storage.loadTrades();
      var merged   = existing.slice();
      var newCount = 0;
      trades.forEach(function(t) {
        var dup = merged.some(function(e) {
          return e.exchange===t.exchange && e.date===t.date &&
                 e.coin===t.coin && e.type===t.type &&
                 e.price===t.price && e.quantity===t.quantity;
        });
        if (!dup) { t.id = Date.now() + Math.random(); merged.push(t); newCount++; }
      });
      window.Storage.saveTrades(merged);
      state.trades = merged;
      if (state.portfolio) state.portfolio.update(state.trades, state.cashflows);

      var coins = {};
      trades.forEach(function(t) { if (!coins[t.coin]) coins[t.coin]=0; coins[t.coin]++; });
      var summary = Object.keys(coins).map(function(c) { return c+' '+coins[c]+'건'; }).join(', ');
      showToast((exchange==='bithumb'?'빗썸':'바이낸스')+' 파싱: '+summary);
      updateUploadSummary();
      updateDashboardPrices();
    });
    input.value = '';
  });
}

function updateUploadSummary() {
  var el = document.getElementById('upload-summary');
  if (!el) return;
  var trades = window.Storage.loadTrades();
  if (!trades.length) { el.textContent = '업로드된 거래 내역 없음'; return; }
  var coins = {};
  trades.forEach(function(t) {
    if (!coins[t.coin]) coins[t.coin] = {};
    if (!coins[t.coin][t.exchange]) coins[t.coin][t.exchange] = 0;
    coins[t.coin][t.exchange]++;
  });
  var lines = [];
  Object.keys(coins).forEach(function(coin) {
    Object.keys(coins[coin]).forEach(function(ex) {
      lines.push(coin + ' [' + ex + ']: ' + coins[coin][ex] + '건');
    });
  });
  el.textContent = '적재된 거래: ' + lines.join(' · ');
}

// ── 현금 입출금 ──────────────────────────────────────────────────────────
function initCashflowForm() {
  var cfType = 'deposit';
  document.querySelectorAll('.cf-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.cf-btn').forEach(function(b) { b.classList.remove('active'); });
      btn.classList.add('active');
      cfType = btn.dataset.cf;
    });
  });

  var today  = new Date().toISOString().split('T')[0];
  var dateEl = document.getElementById('cf-date');
  if (dateEl) dateEl.value = today;

  var saveBtn = document.getElementById('cf-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', function() {
      var amount = parseFloat((document.getElementById('cf-amount')||{}).value || 0);
      var date   = (document.getElementById('cf-date')||{}).value || today;
      if (!amount || !date) { showToast('금액과 날짜를 입력하세요', 'error'); return; }

      var flows = window.Storage.loadCashflows();
      flows.push({ id:Date.now(), type:cfType, amount:amount, date:date });
      window.Storage.saveCashflows(flows);
      state.cashflows = flows;
      if (state.portfolio) state.portfolio.update(state.trades, state.cashflows);

      showToast((cfType==='deposit'?'입금':'출금')+' ₩'+amount.toLocaleString()+' 저장!');
      document.getElementById('cf-amount').value = '';
      updateDashboardPrices();
    });
  }
}

// ── 가격 업데이트 ─────────────────────────────────────────────────────────
function handlePriceUpdate(e) {
  var d = e.detail;
  state.currentPrices[d.coin] = { usd:d.usd, krw:d.krw, change24h:d.change24h, history:d.history };

  updatePriceCard(d.coin, d);

  if (d.krw > 0) {
    state.chartHistories[d.coin].push(d.krw);
    state.chartTimestamps[d.coin].push(Date.now());
    if (state.chartHistories[d.coin].length > 60) {
      state.chartHistories[d.coin].shift();
      state.chartTimestamps[d.coin].shift();
    }
  }

  // 상세 차트 헤더 실시간 갱신
  if (state.currentScreen === 'chart' && d.coin === state.chartDetailCoin) {
    var priceEl = document.getElementById('cdt-coin-price');
    var chgEl   = document.getElementById('cdt-change');
    if (priceEl && d.usd > 0) priceEl.textContent = '$' + fmtN(d.usd, d.coin==='USDT'?4:2);
    applyChangeEl(chgEl, d.change24h);
  }

  if (state.currentScreen === 'dashboard') {
    updateDashboardPrices();
  }
}

function updatePriceCard(coin, d) {
  var card = document.querySelector('[data-price-card="'+coin+'"]');
  if (!card) return;
  var usdEl    = card.querySelector('.coin-usd');
  var krwEl    = card.querySelector('.coin-krw');
  var changeEl = card.querySelector('.coin-change');
  if (usdEl && d.usd > 0) usdEl.textContent = '$' + fmtN(d.usd, coin==='USDT'?4:2);
  if (krwEl && d.krw > 0) krwEl.textContent = '₩' + Math.round(d.krw).toLocaleString();
  if (changeEl) {
    var up = d.change24h >= 0;
    changeEl.textContent = (up?'+':'') + d.change24h.toFixed(2) + '%';
    changeEl.className   = 'coin-change' + (up?'':' down');
  }
  if (sparklines[coin] && d.history && d.history.length >= 2) sparklines[coin].update(d.history);
}

function fmtN(n, dec) {
  if (n >= 1e6) return (n/1e6).toFixed(2) + 'M';
  if (n >= 1e3) return n.toLocaleString('en-US', { maximumFractionDigits: dec||2 });
  return n.toFixed(dec||2);
}

// ── 대시보드 렌더링 ───────────────────────────────────────────────────────
function renderDashboard() {
  // 서버에서 거래 내역 동기화 후 렌더링 (로그인 상태일 때)
  // 미로그인 또는 서버 오류 시에도 로컬 데이터로 렌더링
  if (window.ManualPortfolio && window.ManualPortfolio.syncTradesFromServer) {
    window.ManualPortfolio.syncTradesFromServer(function() {
      _doRenderDashboard();
    });
  } else {
    _doRenderDashboard();
  }
}

function _doRenderDashboard() {
  state.trades    = window.Storage.loadTrades();
  state.cashflows = window.Storage.loadCashflows();
  state.portfolio = new window.PortfolioCalculator(state.trades, state.cashflows);
  updateDashboardPrices();
  updateChart();
  updateUploadSummary();
  renderDonutCharts();
  renderManualPositions();
  renderTradeLog();
  switchDataMode(state.dataMode);
  var dashEl = document.getElementById('screen-dashboard');
  if (dashEl) dashEl.style.transform = '';
}

function updateDashboardPrices() {
  var rate = (window.Prices && window.Prices.getRate()) || 1380;

  // 총자산 배너: ManualPortfolio 기반
  if (window.ManualPortfolio) {
    var grand = window.ManualPortfolio.calcGrandTotal(state.currentPrices, rate);
    var krwMainEl = document.getElementById('banner-krw-main');
    var usdSubEl  = document.getElementById('banner-usd-sub');
    var pnlEl     = document.getElementById('banner-pnl-pct');
    if (krwMainEl) krwMainEl.textContent = '₩' + grand.totalKrw.toLocaleString();
    if (usdSubEl)  usdSubEl.textContent  = '$' + grand.totalUsd.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
    if (pnlEl) {
      var pnl = grand.pnlPct;
      pnlEl.textContent = (pnl >= 0 ? '+' : '') + pnl.toFixed(2) + '%';
      pnlEl.className = 'banner-pnl ' + (pnl > 0 ? 'up' : pnl < 0 ? 'down' : 'neutral');
    }
    var pnlAmtEl = document.getElementById('banner-pnl-amt');
    if (pnlAmtEl && grand.pnlKrw !== undefined) {
      var sign = grand.pnlKrw >= 0 ? '+' : '';
      pnlAmtEl.textContent = sign + '₩' + Math.abs(grand.pnlKrw).toLocaleString();
      pnlAmtEl.className = 'banner-pnl-amt ' + (grand.pnlKrw > 0 ? 'up' : grand.pnlKrw < 0 ? 'down' : '');
    }
    // 거래소별 요약 mini-card 갱신
    updateExchangeSummaryCards();
  }

  updateCoinPriceCards();
  renderExchangeSection();
  renderPortfolioSection();
}

function updateChart() {
  var chartEl = document.getElementById('chart-container');
  if (!chartEl) return;
  if (!dashKlinesChart) {
    dashKlinesChart = new window.KlinesChart(chartEl);
  }
  var tf = state.dashTf || '5m';
  dashKlinesChart.load(state.currentCoin, tf);
}

// ── 거래소 요약 mini-card 갱신 ────────────────────────────────────────────
function updateExchangeSummaryCards() {
  if (!window.ManualPortfolio) return;
  var rate    = (window.Prices && window.Prices.getRate()) || 1380;
  var summary = window.ManualPortfolio.calcExchangeSummary(state.currentPrices, rate);

  // 빗썸 mini-card
  var exsBithumbKrw = document.getElementById('exs-bithumb-krw');
  var exsBithumbPnl = document.getElementById('exs-bithumb-pnl');
  var bData = summary.bithumb || { totalKrw:0, pnlPct:0, pnlNative:0 };
  if (exsBithumbKrw) exsBithumbKrw.textContent = '₩' + bData.totalKrw.toLocaleString();
  if (exsBithumbPnl) {
    var bSign = bData.pnlPct >= 0 ? '+' : '';
    var bAmt  = bData.pnlNative || 0;
    exsBithumbPnl.textContent = bSign + bData.pnlPct.toFixed(2) + '% | ' + (bAmt >= 0 ? '+' : '') + '₩' + Math.abs(Math.round(bAmt)).toLocaleString();
    exsBithumbPnl.className = 'exs-pnl ' + (bData.pnlPct > 0 ? 'up' : bData.pnlPct < 0 ? 'down' : 'neutral');
  }

  // 바이낸스 mini-card
  var exsBinanceUsd = document.getElementById('exs-binance-usd');
  var exsBinancePnl = document.getElementById('exs-binance-pnl');
  var nData = summary.binance || { totalUsd:0, pnlPct:0, pnlNative:0 };
  if (exsBinanceUsd) exsBinanceUsd.textContent = '$' + nData.totalUsd.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
  if (exsBinancePnl) {
    var nSign = nData.pnlPct >= 0 ? '+' : '';
    var nAmt  = nData.pnlNative || 0;
    exsBinancePnl.textContent = nSign + nData.pnlPct.toFixed(2) + '% | ' + (nAmt >= 0 ? '+' : '') + '$' + Math.abs(nAmt).toLocaleString('en-US', { maximumFractionDigits:2 });
    exsBinancePnl.className = 'exs-pnl ' + (nData.pnlPct > 0 ? 'up' : nData.pnlPct < 0 ? 'down' : 'neutral');
  }
}

// ── 코인 가격 카드 갱신 ───────────────────────────────────────────────────
function updateCoinPriceCards() {
  ['BTC','ETH','USDT','WLFI'].forEach(function(coin) {
    var p   = state.currentPrices[coin];
    var key = coin.toLowerCase();
    var usdEl = document.getElementById('cpc-' + key + '-usd');
    var krwEl = document.getElementById('cpc-' + key + '-krw');
    var card  = document.querySelector('[data-cpc="' + coin + '"]');
    if (usdEl && p && p.usd > 0) usdEl.textContent = '$' + fmtN(p.usd, coin === 'USDT' ? 4 : (coin === 'WLFI' ? 4 : 2));
    if (krwEl && p && p.krw > 0) krwEl.textContent = '₩' + Math.round(p.krw).toLocaleString();
    // 등락 색상 적용 (한국 표준: 상승=빨강, 하락=파랑)
    if (card && p) {
      card.classList.remove('up', 'down', 'neutral');
      if (p.change24h > 0) card.classList.add('up');
      else if (p.change24h < 0) card.classList.add('down');
      else card.classList.add('neutral');
    }
  });
}

// ── 보유 수량 직접 입력 ───────────────────────────────────────────────────
function loadQty() {
  try { return JSON.parse(localStorage.getItem(QTY_KEY) || '{}'); } catch(e) { return {}; }
}
function saveQty(q) { localStorage.setItem(QTY_KEY, JSON.stringify(q)); }

function calcQtyTotal() {
  var qty  = loadQty();
  var total = 0;
  ['BTC','ETH','USDT'].forEach(function(coin) {
    var q = parseFloat(qty[coin] || 0);
    var p = state.currentPrices[coin];
    if (q > 0 && p && p.krw > 0) total += q * p.krw;
  });
  return Math.round(total);
}

function updateQtyValues() {
  var qty = loadQty();
  ['BTC','ETH','USDT'].forEach(function(coin) {
    var key  = coin.toLowerCase();
    var valEl = document.getElementById('qty-' + key + '-val');
    if (!valEl) return;
    var q = parseFloat(qty[coin] || 0);
    var p = state.currentPrices[coin];
    var v = (q > 0 && p && p.krw > 0) ? Math.round(q * p.krw) : 0;
    valEl.textContent = '₩' + v.toLocaleString();
  });
}

function initQtyInputs() {
  var qty = loadQty();
  ['BTC','ETH','USDT'].forEach(function(coin) {
    var key   = coin.toLowerCase();
    var input = document.getElementById('qty-' + key);
    if (!input) return;
    if (qty[coin]) input.value = qty[coin];
    input.addEventListener('input', function() {
      var q    = parseFloat(input.value) || 0;
      var data = loadQty();
      if (q > 0) data[coin] = q; else delete data[coin];
      saveQty(data);
      updateQtyValues();
      updateDashboardPrices();
    });
  });
}

function renderPortfolioSection() {
  var el = document.getElementById('portfolio-items');
  if (!el || !state.portfolio) return;
  var pnl  = state.portfolio.calcPnl(state.currentPrices);
  var html = '';
  ['BTC','ETH','USDT'].forEach(function(coin) {
    var exs = pnl[coin] || {};
    Object.keys(exs).forEach(function(ex) {
      var d = exs[ex];
      if (d.qty <= 0) return;
      var cls  = d.pnlPct >= 0 ? 'up' : 'down';
      var sign = d.pnlPct >= 0 ? '+' : '';
      html += '<div class="portfolio-item">' +
        '<div class="pi-header">' +
          '<span class="pi-coin">'+coin+' <small style="color:var(--text-3);font-size:10px">'+ex+'</small></span>' +
          '<span class="pi-pnl-pct '+cls+'">'+sign+d.pnlPct+'%</span>' +
        '</div>' +
        '<div class="pi-details">' +
          '<span style="color:var(--text-3)">보유량</span><span class="pi-detail-val">'+d.qty.toFixed(8)+'</span>' +
          '<span style="color:var(--text-3)">평균단가</span><span class="pi-detail-val">₩'+Math.round(d.avgPrice).toLocaleString()+'</span>' +
          '<span style="color:var(--text-3)">현재가</span><span class="pi-detail-val">₩'+Math.round(d.currentKrw).toLocaleString()+'</span>' +
          '<span style="color:var(--text-3)">평가금액</span><span class="pi-detail-val">₩'+d.valueKrw.toLocaleString()+'</span>' +
        '</div></div>';
    });
  });
  el.innerHTML = html || '<p style="color:var(--text-3);font-size:12px;padding:10px 0">보유 자산 없음 (CSV 업로드 필요)</p>';
}

function renderExchangeSection() {
  if (!window.ManualPortfolio) return;
  var rate    = (window.Prices && window.Prices.getRate()) || 1380;
  var summary = window.ManualPortfolio.calcExchangeSummary(state.currentPrices, rate);

  ['bithumb','binance'].forEach(function(ex) {
    var data  = summary[ex] || { totalUsd:0, totalKrw:0, pnlPct:0, coins:{} };
    var usdEl = document.getElementById('ex-' + ex + '-usd');
    var krwEl = document.getElementById('ex-' + ex + '-krw');
    var pnlEl = document.getElementById('ex-' + ex + '-pnl');
    if (usdEl) usdEl.textContent = '$' + data.totalUsd.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
    if (krwEl) krwEl.textContent = '₩' + data.totalKrw.toLocaleString();
    if (pnlEl) {
      var pnl = data.pnlPct;
      var pnlAmt = data.pnlNative || 0;
      var unit   = ex === 'bithumb' ? '₩' : '$';
      var sign   = pnl >= 0 ? '+' : '';
      pnlEl.textContent = sign + pnl.toFixed(2) + '% | ' + (pnlAmt >= 0 ? '+' : '') + unit + Math.abs(pnlAmt).toLocaleString('en-US', { maximumFractionDigits: ex === 'bithumb' ? 0 : 2 });
      pnlEl.className = 'ex-pnl ' + (pnl > 0 ? 'up' : pnl < 0 ? 'down' : 'neutral');
    }
  });
}

// ── 수동 매수 입력 폼 ─────────────────────────────────────────────────────
function initManualEntryForm() {
  var exSel    = document.getElementById('me-exchange');
  var coinSel  = document.getElementById('me-coin');
  var priceInp = document.getElementById('me-avg-price');
  var qtyInp   = document.getElementById('me-qty');
  var totalInp = document.getElementById('me-total-cost');
  var submitBtn= document.getElementById('me-submit');
  var avgLabel   = document.getElementById('me-price-label');
  var totalLabel = document.getElementById('me-total-label');

  if (!exSel || !submitBtn) return;

  var typeSel = document.getElementById('me-type');

  // 거래소/타입 변경 → 레이블 전환
  function updateLabel() {
    var unit     = exSel.value === 'bithumb' ? 'KRW' : 'USD';
    var typeWord = (typeSel && typeSel.value === 'sell') ? '매도가' : '평단가';
    if (avgLabel)   avgLabel.textContent   = typeWord + ' (' + unit + ')';
    if (totalLabel) totalLabel.textContent = '총 금액 (' + unit + ')';
  }
  exSel.addEventListener('change', updateLabel);
  if (typeSel) typeSel.addEventListener('change', updateLabel);
  updateLabel();

  // 자동 계산
  function calcTotal() {
    var p = parseFloat(priceInp && priceInp.value) || 0;
    var q = parseFloat(qtyInp  && qtyInp.value)   || 0;
    if (totalInp) totalInp.value = (p > 0 && q > 0) ? parseFloat((p * q).toFixed(8)) : '';
  }
  if (priceInp) priceInp.addEventListener('input', calcTotal);
  if (qtyInp)   qtyInp.addEventListener('input',   calcTotal);

  // 제출
  submitBtn.addEventListener('click', function() {
    var tradeType = typeSel ? typeSel.value : 'buy';
    var ex    = exSel.value;
    var coin  = coinSel ? coinSel.value : 'BTC';
    var price = parseFloat(priceInp && priceInp.value) || 0;
    var qty   = parseFloat(qtyInp   && qtyInp.value)   || 0;
    if (!ex || !coin || !(price > 0) || !(qty > 0)) {
      showToast('거래소·코인·평단가·수량을 모두 입력하세요', 'error');
      return;
    }

    if (_editingTradeId) {
      // 수정 모드
      window.ManualPortfolio.updateTrade(_editingTradeId, { type: tradeType, exchange: ex, coin: coin, price: price, qty: qty });
      _editingTradeId = null;
      if (submitBtn) submitBtn.textContent = '기록 추가';
      showToast('거래 내역 수정 완료!');
    } else {
      // 신규 추가: 개별 거래 로그 + DCA 집계
      window.ManualPortfolio.addTrade({ type: tradeType, exchange: ex, coin: coin, price: price, qty: qty });
      if (tradeType === 'buy') {
        window.ManualPortfolio.addEntry(ex, coin, price, qty);
      }
      showToast((ex === 'bithumb' ? '빗썸' : '바이낸스') + ' ' + coin + ' ' + (tradeType === 'buy' ? '매수' : '매도') + ' 기록 추가!');
    }

    if (priceInp) priceInp.value = '';
    if (qtyInp)   qtyInp.value   = '';
    if (totalInp) totalInp.value  = '';
    updateDashboardPrices();
    renderDonutCharts();
    renderManualPositions();
    renderTradeLog();
  });

  renderManualPositions();
}

// ── 데이터 모드 탭 전환 ───────────────────────────────────────────────────
function switchDataMode(mode) {
  state.dataMode = mode;
  var manualEl = document.getElementById('manual-entry-section');
  var csvEl    = document.getElementById('csv-section');
  if (mode === 'manual') {
    if (manualEl) manualEl.classList.remove('hidden');
    if (csvEl)    csvEl.classList.add('hidden');
  } else {
    if (manualEl) manualEl.classList.add('hidden');
    if (csvEl)    csvEl.classList.remove('hidden');
  }
  // 탭 버튼 상태 동기화
  document.querySelectorAll('.data-tab-btn').forEach(function(b) {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
}

// ── 거래 일지 렌더링 ──────────────────────────────────────────────────────
function renderTradeLog() {
  var listEl    = document.getElementById('trade-log-list');
  var summaryEl = document.getElementById('trade-log-summary');
  if (!listEl || !window.ManualPortfolio) return;

  var trades = window.ManualPortfolio.getTradeLog();

  // 합산 요약 (거래소+코인별)
  var posMap = {};
  trades.forEach(function(t) {
    var key = t.exchange + ':' + t.coin;
    if (!posMap[key]) posMap[key] = { exchange: t.exchange, coin: t.coin };
    var pos = window.ManualPortfolio.calcPositionFromLog(t.exchange, t.coin);
    posMap[key].qty      = pos.qty;
    posMap[key].avgPrice = pos.avgPrice;
  });
  var summaryHtml = Object.values(posMap).map(function(p) {
    var exLabel = p.exchange === 'bithumb' ? '빗썸' : '바이낸스';
    var unit    = p.exchange === 'bithumb' ? '₩' : '$';
    return '<span style="margin-right:12px">' + exLabel + ' ' + p.coin +
      ': ' + p.qty.toFixed(8) + ' @ ' + unit + p.avgPrice.toLocaleString('en-US', {maximumFractionDigits:4}) + '</span>';
  }).join('');
  if (summaryEl) summaryEl.innerHTML = summaryHtml || '<span style="color:var(--text-3)">기록 없음</span>';

  // 개별 내역 리스트
  if (!trades.length) {
    listEl.innerHTML = '<p style="color:var(--text-3);font-size:11px;padding:8px 0">거래 내역 없음</p>';
    return;
  }

  var html = trades.slice().reverse().map(function(t) {
    var exLabel  = t.exchange === 'bithumb' ? '빗썸' : '바낸스';
    var unit     = t.exchange === 'bithumb' ? '₩' : '$';
    var typeClass = t.type === 'buy' ? 'tl-type-buy' : 'tl-type-sell';
    var typeLabel = t.type === 'buy' ? '매수▲' : '매도▼';
    return '<div class="tl-item" data-id="' + t.id + '">' +
      '<span class="' + typeClass + '">' + typeLabel + '</span>' +
      '<span>' + exLabel + '</span>' +
      '<span>' + t.coin + '</span>' +
      '<span>' + unit + t.price.toLocaleString('en-US', {maximumFractionDigits:4}) + '</span>' +
      '<span>' + t.qty.toFixed(6) + '</span>' +
      '<span>' + unit + t.total.toLocaleString('en-US', {maximumFractionDigits:2}) + '</span>' +
      '<button class="tl-edit-btn" data-id="' + t.id + '">수정</button>' +
      '<button class="tl-del-btn"  data-id="' + t.id + '">삭제</button>' +
      '</div>';
  }).join('');
  listEl.innerHTML = html;

  // 삭제 버튼
  listEl.querySelectorAll('.tl-del-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      window.ManualPortfolio.removeTrade(btn.dataset.id);
      renderTradeLog();
      renderManualPositions();
      updateDashboardPrices();
      renderDonutCharts();
    });
  });

  // 수정 버튼: 해당 거래를 폼으로 불러옴
  listEl.querySelectorAll('.tl-edit-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var trade = window.ManualPortfolio.getTradeLog().find(function(t) { return t.id === btn.dataset.id; });
      if (!trade) return;
      _editingTradeId = trade.id;
      var typeEl = document.getElementById('me-type');
      var exEl   = document.getElementById('me-exchange');
      var coinEl = document.getElementById('me-coin');
      var priceEl= document.getElementById('me-avg-price');
      var qtyEl  = document.getElementById('me-qty');
      var totalEl= document.getElementById('me-total-cost');
      var submitEl= document.getElementById('me-submit');
      if (typeEl)   typeEl.value  = trade.type;
      if (exEl)     exEl.value    = trade.exchange;
      if (coinEl)   coinEl.value  = trade.coin;
      if (priceEl)  priceEl.value = trade.price;
      if (qtyEl)    qtyEl.value   = trade.qty;
      if (totalEl)  totalEl.value = trade.total;
      if (submitEl) submitEl.textContent = '수정 저장';
      // scroll into view
      var formEl = document.querySelector('.me-form');
      if (formEl) formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function renderManualPositions() {
  var listEl = document.getElementById('me-positions-list');
  if (!listEl || !window.ManualPortfolio) return;
  var all  = window.ManualPortfolio.getAll();
  var html = '';
  ['bithumb','binance'].forEach(function(ex) {
    var positions = all[ex] || {};
    Object.keys(positions).forEach(function(coin) {
      var pos  = positions[coin];
      var exLabel = ex === 'bithumb' ? '빗썸' : '바이낸스';
      var unit    = ex === 'bithumb' ? '₩' : '$';
      html += '<div class="me-pos-item">' +
        '<span class="me-pos-label">' + exLabel + ' ' + coin + '</span>' +
        '<span class="me-pos-detail">평단 ' + unit + pos.avgPrice.toLocaleString('en-US', {maximumFractionDigits:4}) +
          ' · ' + pos.qty.toFixed(8) + ' ' + coin + '</span>' +
        '<button class="me-pos-del" data-ex="' + ex + '" data-coin="' + coin + '">×</button>' +
        '</div>';
    });
  });
  listEl.innerHTML = html || '<p style="color:var(--text-3);font-size:12px;padding:8px 0">기록 없음</p>';

  listEl.querySelectorAll('.me-pos-del').forEach(function(btn) {
    btn.addEventListener('click', function() {
      window.ManualPortfolio.removeEntry(btn.dataset.ex, btn.dataset.coin);
      renderManualPositions();
      updateDashboardPrices();
      renderDonutCharts();
    });
  });
}

// ── 도넛 차트 (Chart.js) ──────────────────────────────────────────────────
var _donutCharts = {};
var COIN_COLORS = { BTC:'#F7931A', ETH:'#627EEA', USDT:'#26A17B', WLFI:'#A855F7' };

function renderDonutCharts() {
  if (!window.ManualPortfolio || typeof Chart === 'undefined') return;
  var rate    = (window.Prices && window.Prices.getRate()) || 1380;
  var summary = window.ManualPortfolio.calcExchangeSummary(state.currentPrices, rate);

  var allCoins = {};
  ['bithumb','binance'].forEach(function(ex) {
    var coins = (summary[ex] || {}).coins || {};
    Object.keys(coins).forEach(function(coin) {
      allCoins[coin] = (allCoins[coin] || 0) + (coins[coin].valueKrw || 0);
    });
  });

  renderOneDonut('chart-all',      allCoins,                          '전체');
  renderOneDonut('chart-bithumb',  (summary.bithumb || {}).coins || {}, '빗썸');
  renderOneDonut('chart-binance',  (summary.binance || {}).coins || {}, '바이낸스');
}

function renderOneDonut(canvasId, coinsData, label) {
  var canvas = document.getElementById(canvasId);
  if (!canvas) return;

  // coinsData가 {coin: {valueKrw}} 또는 {coin: number} 형태 모두 지원
  var labels = [], values = [], colors = [];
  Object.keys(coinsData).forEach(function(coin) {
    var val = typeof coinsData[coin] === 'object'
      ? (coinsData[coin].valueKrw || 0)
      : coinsData[coin];
    if (val > 0) {
      labels.push(coin);
      values.push(val);
      colors.push(COIN_COLORS[coin] || '#888');
    }
  });

  // 기존 차트 제거
  if (_donutCharts[canvasId]) {
    _donutCharts[canvasId].destroy();
    _donutCharts[canvasId] = null;
  }

  if (!values.length) {
    // 데이터 없음 텍스트 오버레이
    var ctx0 = canvas.getContext('2d');
    ctx0.clearRect(0, 0, canvas.width, canvas.height);
    ctx0.fillStyle = 'var(--text-3, #666)';
    ctx0.font = '12px sans-serif';
    ctx0.textAlign = 'center';
    ctx0.fillText('포지션 없음', canvas.width / 2, canvas.height / 2);
    return;
  }

  _donutCharts[canvasId] = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 1, borderColor: 'rgba(0,0,0,0.3)' }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '62%',
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: '#ccc', font: { size: 10 }, boxWidth: 10 } },
        tooltip: {
          callbacks: {
            label: function(ctx) {
              var v = ctx.parsed;
              return ctx.label + ': ₩' + Math.round(v).toLocaleString();
            }
          }
        }
      }
    }
  });
}

// ── 토스트 ────────────────────────────────────────────────────────────────
function showToast(msg, type) {
  var toast = document.createElement('div');
  toast.className  = 'toast' + (type==='error' ? ' toast-error' : '');
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(function() { toast.classList.add('show'); }, 10);
  setTimeout(function() {
    toast.classList.remove('show');
    setTimeout(function() { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 300);
  }, 2800);
}
window._showToast = showToast;

// ── 설정 모달 (백업/복구/초기화/로그아웃/초대코드) ──────────────────────
function initSettingsModal() {
  var modal         = document.getElementById('settings-modal');
  var btnSettings   = document.getElementById('btn-settings');
  var btnClose      = document.getElementById('settings-close');
  var btnBackup     = document.getElementById('btn-backup');
  var inpRestore    = document.getElementById('inp-restore');
  var btnReset      = document.getElementById('btn-reset-all');
  var btnLogout     = document.getElementById('btn-logout');
  var inviteSection = document.getElementById('invite-section');
  if (!modal) return;

  function openSettings() {
    modal.classList.remove('hidden');
    // admin이면 초대코드 섹션 표시 + 목록 로드
    if (inviteSection) {
      var isAdm = window.Auth.isAdmin();
      inviteSection.classList.toggle('hidden', !isAdm);
      if (isAdm) loadInviteList();
    }
  }
  function closeSettings() { modal.classList.add('hidden'); }

  if (btnSettings) btnSettings.addEventListener('click', openSettings);
  if (btnClose) btnClose.addEventListener('click', closeSettings);
  modal.addEventListener('click', function(e) { if (e.target === modal) closeSettings(); });

  // 로그아웃 버튼 → JWT + currentUser 삭제 후 시계 화면으로 이동
  if (btnLogout) btnLogout.addEventListener('click', function() {
    closeSettings();
    window.Auth.logout();
    showScreen('clock', 'right');
    showToast('로그아웃 되었습니다.');
  });

  // ── 초대코드 생성 버튼 ────────────────────────────────────────────────
  var btnCreateInvite = document.getElementById('btn-create-invite');
  if (btnCreateInvite) {
    btnCreateInvite.addEventListener('click', function() {
      var expiresVal = (document.getElementById('invite-expires') || {}).value || '';
      btnCreateInvite.disabled = true;
      window.API.Invites.create(expiresVal || null)
        .then(function(invite) {
          btnCreateInvite.disabled = false;
          showToast('초대코드 생성: ' + invite.code);
          loadInviteList();
        })
        .catch(function(err) {
          btnCreateInvite.disabled = false;
          showToast('생성 실패: ' + err.message, 'error');
        });
    });
  }

  // 백업: localStorage → JSON 파일 다운로드
  if (btnBackup) btnBackup.addEventListener('click', function() {
    var data = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      try { data[k] = JSON.parse(localStorage.getItem(k)); } catch(e) { data[k] = localStorage.getItem(k); }
    }
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement('a');
    a.href   = url;
    a.download = 'btc-dashboard-backup-' + new Date().toISOString().slice(0,10) + '.json';
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    showToast('백업 완료!');
  });

  // 복구: JSON 파일 업로드 → localStorage 복원
  if (inpRestore) inpRestore.addEventListener('change', function(e) {
    var file = e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function(ev) {
      try {
        var data = JSON.parse(ev.target.result);
        Object.keys(data).forEach(function(k) {
          localStorage.setItem(k, typeof data[k] === 'string' ? data[k] : JSON.stringify(data[k]));
        });
        showToast('복구 완료! 새로고침 합니다...');
        setTimeout(function() { location.reload(); }, 1500);
      } catch(err) { showToast('복구 실패: 올바른 JSON 파일인지 확인하세요', 'error'); }
    };
    reader.readAsText(file);
    inpRestore.value = '';
  });

  // 완전 초기화
  if (btnReset) btnReset.addEventListener('click', function() {
    if (confirm('모든 데이터(매매일지, 일정, PIN 등)가 삭제됩니다.\n정말 초기화하시겠습니까?')) {
      localStorage.clear();
      sessionStorage.clear();
      showToast('초기화 완료! 새로고침 합니다...');
      setTimeout(function() { location.reload(); }, 1500);
    }
  });
}

// ── 초대코드 목록 로드/렌더링 (관리자 전용) ──────────────────────────────
function loadInviteList() {
  var listEl = document.getElementById('invite-list');
  if (!listEl) return;
  listEl.innerHTML = '<p class="invite-loading">불러오는 중...</p>';

  window.API.Invites.list()
    .then(function(invites) {
      if (!invites || !invites.length) {
        listEl.innerHTML = '<p class="invite-empty">생성된 초대코드 없음</p>';
        return;
      }

      var now = Date.now();
      var html = invites.map(function(inv) {
        var isUsed    = !!inv.used_at;
        var isExpired = !isUsed && inv.expires_at &&
                        new Date(inv.expires_at).getTime() < now;
        var statusCls = isUsed ? 'invite-used' : (isExpired ? 'invite-expired' : 'invite-active');
        var statusTxt = isUsed
          ? ('사용됨' + (inv.used_by_username ? ' (' + escHtml(inv.used_by_username) + ')' : ''))
          : (isExpired ? '만료됨' : '미사용');
        var expTxt = inv.expires_at
          ? ('만료: ' + String(inv.expires_at).slice(0, 10))
          : '만료: 무제한';
        // 미사용/사용된 코드 모두 삭제 버튼 표시
        var delBtn = '<button class="invite-del-btn" data-id="' + inv.id + '"' +
          (isUsed ? ' style="opacity:0.55"' : '') + '>삭제</button>';
        return '<div class="invite-item">' +
          '<div class="invite-code-row">' +
            '<span class="invite-code">' + escHtml(inv.code) + '</span>' +
            '<button class="invite-copy-btn" data-code="' + escHtml(inv.code) + '">복사</button>' +
            delBtn +
          '</div>' +
          '<div class="invite-meta">' +
            '<span class="invite-status ' + statusCls + '">' + statusTxt + '</span>' +
            '<span class="invite-exp">' + expTxt + '</span>' +
          '</div>' +
        '</div>';
      }).join('');
      listEl.innerHTML = html;

      // 복사 버튼
      listEl.querySelectorAll('.invite-copy-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var code = btn.dataset.code;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(code)
              .then(function() { showToast('복사됨: ' + code); })
              .catch(function() { _fallbackCopy(code); });
          } else {
            _fallbackCopy(code);
          }
        });
      });

      // 삭제 버튼
      listEl.querySelectorAll('.invite-del-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          if (!confirm('이 초대코드를 삭제하시겠습니까?')) return;
          window.API.Invites.remove(btn.dataset.id)
            .then(function() { showToast('삭제 완료'); loadInviteList(); })
            .catch(function(err) { showToast('삭제 실패: ' + err.message, 'error'); });
        });
      });
    })
    .catch(function(err) {
      listEl.innerHTML = '<p class="invite-empty" style="color:#FF4444">로드 실패: ' + escHtml(err.message) + '</p>';
    });
}

// clipboard API 미지원 폴백 복사
function _fallbackCopy(text) {
  var ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showToast('복사됨: ' + text); }
  catch(e) { showToast('복사 실패', 'error'); }
  document.body.removeChild(ta);
}

// ── 부팅 ─────────────────────────────────────────────────────────────────
function boot() {
  applyNightMode();
  setInterval(applyNightMode, 60000);

  initClockScreen();
  initLoginScreen();
  initDashboardScreen();
  initChartScreen();
  initScheduleScreen();

  showScreen('clock');

  window.addEventListener('priceUpdate', handlePriceUpdate);
  window.Prices.start();

  // ── 세션 자동 잠금 ──────────────────────────────────────────────────────
  // 잠금 콜백: clock 화면으로 복귀
  window._onSessionLock = function() {
    showScreen('clock', 'right');
    showToast('자동 잠금 — 다시 로그인하세요');
  };

  // 백그라운드 전환 시 즉시 잠금
  document.addEventListener('visibilitychange', function() {
    if (document.hidden && window.Auth.isLoggedIn()) {
      window.Auth.lockSession();
    }
  });

  initSettingsModal();

  // 페이지 새로고침 후 JWT가 있으면 /auth/me 호출로 currentUser(role) 복원
  // → 설정 모달을 열 때 admin 여부를 정확히 판별하기 위해 필요
  if (window.Auth.isLoggedIn()) {
    window.API.Auth.me()
      .then(function(data) {
        window.Auth.currentUser = data.user || data;
      })
      .catch(function() {
        // 토큰 만료/무효 → 로그아웃 처리
        window.Auth.logout();
      });
  }

  // 활동 이벤트 → 타이머 리셋
  ['touchstart','touchmove','click','keydown','scroll'].forEach(function(evt) {
    document.addEventListener(evt, function() {
      if (window.Auth.isLoggedIn()) window.Auth.resetTimer();
    }, { passive: true, capture: true });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

})();
