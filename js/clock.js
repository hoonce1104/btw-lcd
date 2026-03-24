/**
 * clock.js - 사이버펑크 네온 디지털 시계
 */
(function() {

var DAYS   = ['일','월','화','수','목','금','토'];
var MONTHS = ['01','02','03','04','05','06','07','08','09','10','11','12'];

// 대한민국 공휴일 판정
function isHoliday(date) {
  var y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  // 양력 고정 공휴일
  var solar = [[1,1],[3,1],[5,5],[6,6],[8,15],[10,3],[10,9],[12,25]];
  if (solar.some(function(h) { return h[0] === m && h[1] === d; })) return true;
  // 음력 공휴일 연도별 양력 날짜 (설날/추석/부처님오신날)
  var lunar = {
    2025: [[1,28],[1,29],[1,30],[5,5],[10,5],[10,6],[10,7]],
    2026: [[2,16],[2,17],[2,18],[5,24],[10,1],[10,2],[10,3]],
    2027: [[2,6],[2,7],[2,8],[5,13],[9,20],[9,21],[9,22]],
    2028: [[1,26],[1,27],[1,28],[5,2],[10,9],[10,10],[10,11]],
  };
  return !!(lunar[y] && lunar[y].some(function(h) { return h[0] === m && h[1] === d; }));
}

function ClockComponent(container) {
  this.container = container;
  this.timer     = null;
  this._render();
}

ClockComponent.prototype._render = function() {
  // 비-Apple 기기 감지 (Fredoka 폴백용)
  if (!/Mac|iPhone|iPad|iPod/.test(navigator.platform)) {
    document.body.classList.add('non-apple');
  }
  this.container.innerHTML =
    '<div class="clock-display">' +
      '<div class="clock-ampm" id="clock-ampm">오후</div>' +
      '<div class="clock-time-wrap" id="clock-time-wrap">' +
        '<div class="time-row">' +
          '<span class="tnum" id="cd0">1</span>' +
          '<span class="tnum" id="cd1">2</span>' +
          '<span class="tnum" id="cd-colon">:</span>' +
          '<span class="tnum" id="cd2">0</span>' +
          '<span class="tnum" id="cd3">0</span>' +
        '</div>' +
      '</div>' +
      '<div class="clock-sec-wrap">' +
        '<span class="clock-sec" id="clock-sec">00초</span>' +
      '</div>' +
      '<div class="clock-date" id="clock-date"></div>' +
      '<div class="clock-divider"></div>' +
      '<div id="today-schedule" class="today-schedule"></div>' +
    '</div>';
};

ClockComponent.prototype.start = function() {
  this._update();
  this.refreshSchedule();
  var self = this;
  this.timer = setInterval(function() { self._update(); }, 1000);

  // 더블탭/더블클릭 → Fullscreen API 토글
  var clockTimeEl = document.getElementById('clock-time-wrap');
  if (clockTimeEl) {
    var _lastTap = 0;
    function toggleFullscreen() {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        var el = document.documentElement;
        if (el.requestFullscreen) el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      } else {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    }
    clockTimeEl.addEventListener('dblclick', toggleFullscreen);
    clockTimeEl.addEventListener('touchend', function(e) {
      var now = Date.now();
      if (now - _lastTap < 350) { e.preventDefault(); toggleFullscreen(); }
      _lastTap = now;
    }, { passive: false });
  }
};

ClockComponent.prototype.refreshSchedule = function() {
  var el = document.getElementById('today-schedule');
  if (!el) return;
  if (!window.Schedule) return;
  var now = new Date();
  var dateStr = now.getFullYear() + '-' +
    ('0' + (now.getMonth() + 1)).slice(-2) + '-' +
    ('0' + now.getDate()).slice(-2);
  var items = window.Schedule.getDay(dateStr);
  if (!items || !items.length) { el.innerHTML = ''; return; }
  var html = '<div class="ts-label">오늘의 일정</div><ul class="ts-list">';
  items.forEach(function(item) {
    html += '<li class="ts-item">' + item.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</li>';
  });
  html += '</ul>';
  el.innerHTML = html;
};

ClockComponent.prototype.stop = function() {
  if (this.timer) clearInterval(this.timer);
};

ClockComponent.prototype._update = function() {
  var now  = new Date();
  var h24  = now.getHours();
  var h12  = h24 % 12 || 12;
  var m    = ('0' + now.getMinutes()).slice(-2);
  var s    = ('0' + now.getSeconds()).slice(-2);
  var ampm = h24 < 12 ? '오전' : '오후';
  var hStr = ('0' + h12).slice(-2);
  var el;

  if ((el = document.getElementById('clock-ampm'))) el.textContent = ampm;

  // 개별 digit 업데이트
  var cd0 = document.getElementById('cd0');
  if (cd0) { cd0.textContent = hStr[0]; cd0.style.display = hStr[0] === '0' ? 'none' : ''; }
  if ((el = document.getElementById('cd1')))      el.textContent = hStr[1];
  if ((el = document.getElementById('cd-colon'))) el.style.opacity = now.getSeconds() % 2 === 0 ? '1' : '0.25';
  if ((el = document.getElementById('cd2')))      el.textContent = m[0];
  if ((el = document.getElementById('cd3')))      el.textContent = m[1];

  if ((el = document.getElementById('clock-sec'))) el.textContent = s + '초';
  if ((el = document.getElementById('clock-date'))) {
    var yr   = now.getFullYear();
    var mo   = MONTHS[now.getMonth()];
    var dd   = ('0' + now.getDate()).slice(-2);
    var dow  = now.getDay();
    var day  = DAYS[dow] + '요일';
    var isRed = dow === 0 || dow === 6 || isHoliday(now);
    var dayStyle = isRed ? 'color:#ff5555' : '';
    el.innerHTML = yr + '년 ' + mo + '월 ' + dd + '일 ' +
      '<span class="clock-dayname"' + (dayStyle ? ' style="' + dayStyle + '"' : '') + '>' + day + '</span>';
  }
};

window.ClockComponent = ClockComponent;
})();
