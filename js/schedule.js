/**
 * schedule.js - 일정 관리 v2.1 (LocalStorage + 서버 동기화)
 *
 * v2.1 변경 (스키마 정합성 수정):
 *  - add(): 서버 payload { date, title } — text → title 로 변경
 *    (서버 validateCalendarEvent: { date, title } 필수)
 *  - syncMonth(): 서버 응답의 title → localStorage text로 역변환
 *  - remove(): 서버에 PUT(수정) 없음 — DELETE만 존재하므로 그대로 유지
 *
 * 서버 검증 스키마 (validators.js 기준):
 *   validateCalendarEvent: { date(YYYY-MM-DD), title(max 200) }
 *
 * 데이터 구조 (localStorage):
 *  btc_v2_schedules:    { "YYYY-MM-DD": ["text1", "text2", ...] }   (기존 형식 유지)
 *  btc_v2_schedule_ids: { "YYYY-MM-DD": [serverId1, serverId2, ...] } (서버 ID 매핑)
 */
(function() {

var KEY     = 'btc_v2_schedules';
var SRV_KEY = 'btc_v2_schedule_ids'; // 서버 ID 매핑 (삭제 시 사용)

// ── localStorage 로드/저장 ──────────────────────────────────────────────────
function _load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch(e) { return {}; }
}
function _save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}
function _loadSrvIds() {
  try { return JSON.parse(localStorage.getItem(SRV_KEY) || '{}'); } catch(e) { return {}; }
}
function _saveSrvIds(ids) {
  localStorage.setItem(SRV_KEY, JSON.stringify(ids));
}

// ── 일정 추가 ──────────────────────────────────────────────────────────────
/**
 * 일정을 로컬에 추가하고 서버에 POST (로그인 상태일 때)
 * @param {string} dateStr - 'YYYY-MM-DD'
 * @param {string} text    - 일정 내용 (화면 표시용)
 */
function add(dateStr, text) {
  if (!text || !text.trim()) return;

  // 1) 로컬 먼저 저장 (즉시 UI 반영)
  var data = _load();
  if (!data[dateStr]) data[dateStr] = [];
  var newIndex = data[dateStr].length; // 추가될 인덱스 (서버 ID 매핑용)
  data[dateStr].push(text.trim());
  _save(data);

  // 2) 서버 POST: { date, title } — text → title 변환 (서버 스키마)
  if (window.API && window.API.getToken()) {
    window.API.Calendar.create({
      date:  dateStr,      // YYYY-MM-DD (필수)
      title: text.trim(),  // text → title (서버 필드명)
    }).then(function(res) {
      // 서버에서 받은 ID를 인덱스별로 저장
      var ids = _loadSrvIds();
      if (!ids[dateStr]) ids[dateStr] = [];
      ids[dateStr][newIndex] = res.id;
      _saveSrvIds(ids);
    }).catch(function(err) {
      console.warn('[Schedule] 서버 저장 실패 (로컬에는 저장됨):', err.message);
    });
  }
}

// ── 일정 삭제 ──────────────────────────────────────────────────────────────
/**
 * 일정을 로컬에서 삭제하고 서버에 DELETE (서버 ID가 있을 때)
 * 주의: 서버에 PUT(수정) 엔드포인트 없음 — DELETE만 존재
 * @param {string} dateStr - 'YYYY-MM-DD'
 * @param {number} index   - 삭제할 인덱스
 */
function remove(dateStr, index) {
  // 1) 서버 ID 조회 후 DELETE 호출
  var ids      = _loadSrvIds();
  var serverId = ids[dateStr] && ids[dateStr][index];
  if (serverId && window.API && window.API.getToken()) {
    window.API.Calendar.remove(serverId)
      .catch(function(err) {
        console.warn('[Schedule] 서버 삭제 실패:', err.message);
      });
    // 서버 ID 배열에서 해당 인덱스 제거 (이후 인덱스 유지)
    ids[dateStr].splice(index, 1);
    if (!ids[dateStr].length) delete ids[dateStr];
    _saveSrvIds(ids);
  }

  // 2) 로컬 삭제
  var data = _load();
  if (!data[dateStr]) return;
  data[dateStr].splice(index, 1);
  if (!data[dateStr].length) delete data[dateStr];
  _save(data);
}

// ── 조회 (기존 인터페이스 유지 — 렌더링 코드와 호환) ──────────────────────
function getDay(dateStr) {
  return _load()[dateStr] || [];
}

function getMonth(year, month) {
  var data = _load(), result = {};
  Object.keys(data).forEach(function(d) {
    var dt = new Date(d + 'T00:00:00');
    if (dt.getFullYear() === year && dt.getMonth() === month) {
      result[dt.getDate()] = data[d];
    }
  });
  return result;
}

// ── 서버 동기화 ────────────────────────────────────────────────────────────
/**
 * 서버에서 해당 월 일정을 받아 localStorage 갱신
 * 일정 화면 진입 시 app.js에서 호출
 *
 * 서버 응답 역변환:
 *   title → text (로컬 표시용 필드명)
 *
 * @param {number}   year
 * @param {number}   month    - 0-indexed
 * @param {function} callback - 완료 후 콜백 (성공/실패 모두)
 */
function syncMonth(year, month, callback) {
  // 미로그인 상태면 로컬 데이터 그대로 사용
  if (!window.API || !window.API.getToken()) {
    if (callback) callback();
    return;
  }

  var monthStr = year + '-' + ('0' + (month + 1)).slice(-2); // 'YYYY-MM'

  window.API.Calendar.getMonth(monthStr)
    .then(function(items) {
      var data = _load();
      var ids  = _loadSrvIds();

      // 해당 월 데이터만 초기화 (다른 월은 유지)
      Object.keys(data).forEach(function(d) {
        var dt = new Date(d + 'T00:00:00');
        if (dt.getFullYear() === year && dt.getMonth() === month) {
          delete data[d];
          delete ids[d];
        }
      });

      // 서버 데이터 적용: title → text 역변환
      (items || []).forEach(function(item) {
        var dateStr = item.date ? item.date.slice(0, 10) : '';
        if (!dateStr) return;
        if (!data[dateStr]) { data[dateStr] = []; ids[dateStr] = []; }
        // 서버 title → 로컬 text (로컬에는 문자열 배열로 저장)
        data[dateStr].push(item.title || '');
        ids[dateStr].push(item.id);
      });

      _save(data);
      _saveSrvIds(ids);
      if (callback) callback();
    })
    .catch(function(err) {
      console.warn('[Schedule] 서버 동기화 실패 (로컬 데이터 사용):', err.message);
      if (callback) callback();
    });
}

// ── 전역 노출 ──────────────────────────────────────────────────────────────
window.Schedule = {
  add:       add,
  remove:    remove,
  getDay:    getDay,
  getMonth:  getMonth,
  syncMonth: syncMonth,
};

})();
