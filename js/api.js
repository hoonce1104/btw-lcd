/**
 * api.js - 백엔드 API 통신 공통 모듈 v1.1
 * BASE: https://bulsae.synology.me:3443/api
 *
 * v1.1 변경:
 *  - 에러 파싱: data.error || data.message 순서로 처리 (서버는 { error } 형식 사용)
 *  - DELETE 204 No Content 응답 처리 (빈 바디 파싱 시도 제거)
 */
(function() {

var BASE_URL  = 'https://bulsae.synology.me:3443/api'; // 백엔드 API 기본 URL
var TOKEN_KEY = 'btc_jwt_token';                         // localStorage JWT 저장 키

// ── 토큰 관리 ──────────────────────────────────────────────────────────────
function getToken()   { return localStorage.getItem(TOKEN_KEY); }
function setToken(t)  { localStorage.setItem(TOKEN_KEY, t); }
function clearToken() { localStorage.removeItem(TOKEN_KEY); }

/**
 * 공통 fetch 래퍼
 * @param {string} method - 'GET' | 'POST' | 'PUT' | 'DELETE'
 * @param {string} path   - '/auth/login' 등 API 경로
 * @param {object} [body] - JSON 요청 본문 (선택)
 * @returns {Promise<any>} 서버 JSON 응답
 */
function request(method, path, body) {
  var headers = { 'Content-Type': 'application/json' };

  // 저장된 JWT가 있으면 Authorization 헤더에 첨부
  var token = getToken();
  if (token) headers['Authorization'] = 'Bearer ' + token;

  var opts = { method: method, headers: headers };
  if (body !== undefined) opts.body = JSON.stringify(body);

  return fetch(BASE_URL + path, opts)
    .then(function(res) {
      // 401: 토큰 만료 또는 미인증 → 자동 로그아웃
      if (res.status === 401) {
        clearToken();
        if (window._onSessionLock) window._onSessionLock();
        return Promise.reject(new Error('인증이 만료되었습니다. 다시 로그인하세요.'));
      }

      // 204 No Content (DELETE 성공 등): 빈 바디이므로 파싱 없이 성공 반환
      if (res.status === 204) {
        return {};
      }

      // 응답 본문 파싱
      return res.text().then(function(text) {
        var data;
        try { data = text ? JSON.parse(text) : {}; } catch(e) { data = { error: text }; }
        // 서버 오류: { error } 우선, { message } 차선
        if (!res.ok) return Promise.reject(new Error(data.error || data.message || '서버 오류 (' + res.status + ')'));
        return data;
      });
    })
    .catch(function(err) {
      // 네트워크 단절 (서버 다운, CORS 등)
      if (err instanceof TypeError) {
        return Promise.reject(new Error('서버에 연결할 수 없습니다. 네트워크를 확인하세요.'));
      }
      return Promise.reject(err);
    });
}

// ── 인증 API (/auth) ───────────────────────────────────────────────────────
var Auth = {
  /**
   * POST /auth/login — { username, password }
   * @returns {Promise<{ token, user }>}
   */
  login: function(username, password) {
    return request('POST', '/auth/login', { username: username, password: password });
  },

  /**
   * POST /auth/register — { username, password, inviteCode }
   * @returns {Promise<{ token, user }>}
   */
  register: function(username, password, inviteCode) {
    return request('POST', '/auth/register', {
      username:   username,
      password:   password,
      inviteCode: inviteCode,
    });
  },

  /**
   * GET /auth/me — 현재 로그인 사용자 정보 확인
   */
  me: function() {
    return request('GET', '/auth/me');
  },
};

// ── 거래 내역 API (/trades) ────────────────────────────────────────────────
// 서버 검증 스키마: { date(YYYY-MM-DD), coin, type('buy'|'sell'), amount(>0), price(>0) }
// 추가 허용 필드: fee, note (검증기에서 무시)
var Trades = {
  /** GET /trades — 전체 거래 목록 조회 */
  getAll: function() {
    return request('GET', '/trades');
  },

  /**
   * POST /trades — 새 거래 추가
   * payload는 manual-portfolio.js에서 서버 스키마에 맞게 변환 후 전달
   * @param {{ date, coin, type, amount, price, exchange? }} trade
   */
  create: function(trade) {
    return request('POST', '/trades', trade);
  },

  /**
   * PUT /trades/:id — 거래 수정
   * @param {number|string} id - 서버 거래 ID
   * @param {{ date, coin, type, amount, price, exchange? }} trade
   */
  update: function(id, trade) {
    return request('PUT', '/trades/' + id, trade);
  },

  /**
   * DELETE /trades/:id — 거래 삭제 (204 No Content 응답)
   * @param {number|string} id - 서버 거래 ID
   */
  remove: function(id) {
    return request('DELETE', '/trades/' + id);
  },
};

// ── 캘린더(일정) API (/calendar) ───────────────────────────────────────────
// 서버 검증 스키마: { date(YYYY-MM-DD), title }
// 주의: 서버에 PUT(수정) 엔드포인트 없음 — GET, POST, DELETE만 존재
var Calendar = {
  /**
   * GET /calendar?month=YYYY-MM — 해당 월 일정 조회
   * @param {string} yearMonth - 예: '2026-03'
   */
  getMonth: function(yearMonth) {
    return request('GET', '/calendar?month=' + yearMonth);
  },

  /**
   * POST /calendar — 새 일정 추가
   * @param {{ date: 'YYYY-MM-DD', title: string }} item
   */
  create: function(item) {
    return request('POST', '/calendar', item);
  },

  /**
   * DELETE /calendar/:id — 일정 삭제 (204 No Content 응답)
   * @param {number|string} id
   */
  remove: function(id) {
    return request('DELETE', '/calendar/' + id);
  },
};

// ── 초대코드 API (/invites) ────────────────────────────────────────────────
// 모든 엔드포인트는 관리자(admin) 인증 필요
var Invites = {
  /**
   * GET /invites — 전체 초대코드 목록 (관리자 전용)
   * @returns {Promise<Array<{ id, code, created_by, used_by, expires_at, used_at,
   *                           created_by_username, used_by_username }>>}
   */
  list: function() {
    return request('GET', '/invites');
  },

  /**
   * POST /invites — 초대코드 생성 (관리자 전용)
   * @param {string|null} expiresAt - 'YYYY-MM-DD' 또는 null(무제한)
   * @returns {Promise<{ id, code, expires_at, ... }>}
   */
  create: function(expiresAt) {
    return request('POST', '/invites', expiresAt ? { expires_at: expiresAt } : {});
  },

  /**
   * DELETE /invites/:id — 미사용 초대코드 삭제 (204 응답)
   * @param {number|string} id
   */
  remove: function(id) {
    return request('DELETE', '/invites/' + id);
  },
};

// ── 전역 노출 ──────────────────────────────────────────────────────────────
window.API = {
  getToken:  getToken,
  setToken:  setToken,
  clearToken: clearToken,
  Auth:     Auth,
  Trades:   Trades,
  Calendar: Calendar,
  Invites:  Invites,
};

})();
