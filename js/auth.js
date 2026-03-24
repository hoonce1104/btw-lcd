/**
 * auth.js - JWT 서버 인증 v9.0
 *
 * 변경 내용 (v8 → v9):
 *  - PIN 기반 로컬 인증 → 서버 username/password 인증으로 교체
 *  - JWT 토큰을 localStorage에 저장 (api.js의 TOKEN_KEY 사용)
 *  - isLoggedIn(): JWT 존재 여부로 판단
 *  - loginWithServer(): 서버 POST /auth/login 호출 후 토큰 저장
 *  - registerWithServer(): 서버 POST /auth/register 호출 후 토큰 저장
 *  - 세션 자동 잠금(10분 무활동) 로직은 기존과 동일하게 유지
 *  - WebAuthn Passkey는 기존 코드 그대로 유지
 *
 * 의존성: api.js (window.API)
 */
(function() {

var SESSION_TIMEOUT = 10 * 60 * 1000; // 10분 무활동 시 자동 잠금
var PASSKEY_KEY     = 'btc_v8_passkey_registered';

var _timer = null;

window.Auth = {

  // 현재 로그인 사용자 정보 (role 포함) — 로그인/auth/me 시 설정
  currentUser: null,

  // ── 로그인 상태 확인 ──────────────────────────────────────────────────────
  // JWT 토큰이 localStorage에 있으면 로그인 상태로 간주
  isLoggedIn: function() {
    return !!(window.API && window.API.getToken());
  },

  // ── 관리자 여부 확인 ──────────────────────────────────────────────────────
  // currentUser.role === 'admin' 일 때만 true
  isAdmin: function() {
    return !!(this.currentUser && this.currentUser.role === 'admin');
  },

  // ── 서버 로그인 (Promise 반환) ────────────────────────────────────────────
  // app.js의 로그인 폼 submit 핸들러에서 호출
  loginWithServer: function(username, password) {
    return window.API.Auth.login(username, password)
      .then(function(data) {
        // 서버 응답에서 JWT 추출 (응답 구조에 따라 필드명 우선순위 처리)
        var token = data.token || data.accessToken || data.jwt;
        if (!token) return Promise.reject(new Error('서버에서 토큰을 받지 못했습니다.'));
        window.API.setToken(token);
        window.Auth._startSession();
        return { ok: true, user: data.user || data };
      })
      .catch(function(err) {
        return { ok: false, error: err.message };
      });
  },

  // ── 서버 회원가입 (Promise 반환) ──────────────────────────────────────────
  // app.js의 회원가입 폼 submit 핸들러에서 호출
  registerWithServer: function(username, password, inviteCode) {
    return window.API.Auth.register(username, password, inviteCode)
      .then(function(data) {
        var token = data.token || data.accessToken || data.jwt;
        if (!token) return Promise.reject(new Error('서버에서 토큰을 받지 못했습니다.'));
        window.API.setToken(token);
        window.Auth._startSession();
        return { ok: true, user: data.user || data };
      })
      .catch(function(err) {
        return { ok: false, error: err.message };
      });
  },

  // ── 로그아웃 ──────────────────────────────────────────────────────────────
  logout: function() {
    if (window.API) window.API.clearToken();
    this.currentUser = null; // role 정보도 초기화
    this._clearTimer();
  },

  // ── 세션 잠금 (자동 잠금 or 401 응답 시 호출) ────────────────────────────
  lockSession: function() {
    this.logout();
    if (window._onSessionLock) window._onSessionLock();
  },

  // ── 활동 감지 → 타이머 리셋 ──────────────────────────────────────────────
  resetTimer: function() {
    if (!this.isLoggedIn()) return;
    this._clearTimer();
    _timer = setTimeout(function() {
      window.Auth.lockSession();
    }, SESSION_TIMEOUT);
  },

  _startSession: function() {
    this.resetTimer();
  },

  _clearTimer: function() {
    if (_timer) { clearTimeout(_timer); _timer = null; }
  },

  // ── WebAuthn Passkey (기존 v8 코드 그대로 유지) ───────────────────────────
  hasPasskey: function() {
    return !!localStorage.getItem(PASSKEY_KEY);
  },

  registerPasskey: async function() {
    if (!window.PublicKeyCredential) return { ok: false, error: '미지원 기기' };
    try {
      var challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      var cred = await navigator.credentials.create({
        publicKey: {
          challenge: challenge,
          rp: { name: 'BTC Dashboard', id: location.hostname || 'localhost' },
          user: { id: new Uint8Array([1]), name: 'trader', displayName: 'Trader' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
          timeout: 60000,
        }
      });
      var credId = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
      localStorage.setItem(PASSKEY_KEY, credId);
      return { ok: true };
    } catch(e) {
      return { ok: false, error: e.message };
    }
  },

  authenticatePasskey: async function() {
    if (!window.PublicKeyCredential) return { ok: false, error: '미지원 기기' };
    var credIdStr = localStorage.getItem(PASSKEY_KEY);
    if (!credIdStr) return { ok: false, error: '등록된 패스키 없음' };
    try {
      var challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      var credId = Uint8Array.from(atob(credIdStr), function(c) { return c.charCodeAt(0); });
      await navigator.credentials.get({
        publicKey: {
          challenge: challenge,
          rpId: location.hostname || 'localhost',
          allowCredentials: [{ type: 'public-key', id: credId }],
          userVerification: 'required',
          timeout: 60000,
        }
      });
      window.Auth._startSession();
      return { ok: true };
    } catch(e) {
      return { ok: false, error: e.message };
    }
  },
};

})();
