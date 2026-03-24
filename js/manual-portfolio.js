/**
 * manual-portfolio.js - 수동 매수 기록 관리 v2.1 (LocalStorage + 서버 동기화)
 *
 * v2.1 변경 (스키마 정합성 수정):
 *  - addTrade(): 서버 payload를 검증 스키마에 맞게 변환
 *    { date(YYYY-MM-DD), coin, type, amount(=qty), price, exchange(추가 필드) }
 *    qty → amount, timestamp → date 변환
 *  - updateTrade(): 동일하게 서버 payload 변환
 *  - syncTradesFromServer(): 서버 응답 amount → qty 역변환
 *
 * 서버 검증 스키마 (validators.js 기준):
 *   validateTrade: { date, coin, type, amount, price }
 */
(function() {

// ── DCA 집계 (기존 v5 코드 그대로) ────────────────────────────────────────
var KEY = 'btc_v5_manual_entries';

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch(e) { return {}; }
}
function save(data) { localStorage.setItem(KEY, JSON.stringify(data)); }

/**
 * timestamp(ms) → 'YYYY-MM-DD' 변환 헬퍼
 * 서버 trades 스키마의 date 필드에 사용
 */
function _toDateStr(ts) {
  var d = new Date(ts || Date.now());
  return d.getFullYear() + '-' +
    ('0' + (d.getMonth() + 1)).slice(-2) + '-' +
    ('0' + d.getDate()).slice(-2);
}

/**
 * DCA 물타기 평단가 계산으로 매수 기록 추가
 * @param {string} exchange - 'bithumb' | 'binance'
 * @param {string} coin     - 'BTC' | 'ETH' | 'USDT' | 'WLFI'
 * @param {number} avgPrice - 매수 평단가 (빗썸=KRW, 바이낸스=USD)
 * @param {number} qty      - 수량
 */
function addEntry(exchange, coin, avgPrice, qty) {
  if (!exchange || !coin || !(avgPrice > 0) || !(qty > 0)) return;
  var data = load();
  if (!data[exchange]) data[exchange] = {};
  var ex = data[exchange];
  if (!ex[coin]) {
    ex[coin] = { qty: qty, totalCost: avgPrice * qty, avgPrice: avgPrice };
  } else {
    var newCost = ex[coin].totalCost + avgPrice * qty;
    var newQty  = ex[coin].qty + qty;
    ex[coin].qty       = newQty;
    ex[coin].totalCost = newCost;
    ex[coin].avgPrice  = newQty > 0 ? newCost / newQty : 0;
  }
  save(data);
}

function removeEntry(exchange, coin) {
  var data = load();
  if (data[exchange]) {
    delete data[exchange][coin];
    if (!Object.keys(data[exchange]).length) delete data[exchange];
  }
  save(data);
}

function getAll() { return load(); }

function getExchange(exchange) {
  return load()[exchange] || {};
}

/**
 * 거래소별 자산 현황 계산
 */
function calcExchangeSummary(currentPrices, usdKrwRate) {
  var data = load();
  var rate = usdKrwRate || 1380;
  var result = {};

  ['bithumb', 'binance'].forEach(function(ex) {
    var positions = data[ex] || {};
    var totalUsd = 0, totalKrw = 0, totalCostNative = 0;
    var coinData = {};

    Object.keys(positions).forEach(function(coin) {
      var pos = positions[coin];
      var p   = currentPrices[coin] || { usd: 0, krw: 0 };

      if (ex === 'bithumb') {
        var valueKrw = pos.qty * p.krw;
        var valueUsd = rate > 0 ? valueKrw / rate : 0;
        var pnlPct   = pos.avgPrice > 0 ? (p.krw - pos.avgPrice) / pos.avgPrice * 100 : 0;
        totalKrw     += valueKrw;
        totalUsd     += valueUsd;
        totalCostNative += pos.totalCost;
        coinData[coin] = {
          qty: pos.qty, avgPrice: pos.avgPrice,
          currentKrw: p.krw, currentUsd: p.usd,
          valueKrw: Math.round(valueKrw), valueUsd: parseFloat(valueUsd.toFixed(2)),
          pnlPct: parseFloat(pnlPct.toFixed(2))
        };
      } else {
        var valueUsd2 = pos.qty * p.usd;
        var valueKrw2 = valueUsd2 * rate;
        var pnlPct2   = pos.avgPrice > 0 ? (p.usd - pos.avgPrice) / pos.avgPrice * 100 : 0;
        totalUsd     += valueUsd2;
        totalKrw     += valueKrw2;
        totalCostNative += pos.totalCost;
        coinData[coin] = {
          qty: pos.qty, avgPrice: pos.avgPrice,
          currentKrw: p.krw, currentUsd: p.usd,
          valueKrw: Math.round(valueKrw2), valueUsd: parseFloat(valueUsd2.toFixed(2)),
          pnlPct: parseFloat(pnlPct2.toFixed(2))
        };
      }
    });

    var currentNative = (ex === 'bithumb') ? totalKrw : totalUsd;
    var pnlPct    = totalCostNative > 0 ? (currentNative - totalCostNative) / totalCostNative * 100 : 0;
    var pnlNative = parseFloat((currentNative - totalCostNative).toFixed(ex === 'bithumb' ? 0 : 2));

    result[ex] = {
      totalUsd:  parseFloat(totalUsd.toFixed(2)),
      totalKrw:  Math.round(totalKrw),
      pnlPct:    parseFloat(pnlPct.toFixed(2)),
      pnlNative: pnlNative,
      coins:     coinData
    };
  });

  return result;
}

/**
 * 종합 총자산 계산
 */
function calcGrandTotal(currentPrices, usdKrwRate) {
  var rate    = usdKrwRate || 1380;
  var summary = calcExchangeSummary(currentPrices, rate);
  var data    = load();

  var totalKrw = 0, totalUsd = 0, totalCostKrw = 0;

  ['bithumb', 'binance'].forEach(function(ex) {
    var s = summary[ex] || {};
    totalKrw += s.totalKrw || 0;
    totalUsd += s.totalUsd || 0;

    var positions = data[ex] || {};
    Object.keys(positions).forEach(function(coin) {
      var pos = positions[coin];
      if (ex === 'bithumb') totalCostKrw += pos.totalCost;
      else                  totalCostKrw += pos.totalCost * rate;
    });
  });

  var overallPnlPct = totalCostKrw > 0 ? (totalKrw - totalCostKrw) / totalCostKrw * 100 : 0;
  var pnlKrw = Math.round(totalKrw - totalCostKrw);
  var pnlUsd = rate > 0 ? parseFloat((pnlKrw / rate).toFixed(2)) : 0;

  return {
    totalKrw: Math.round(totalKrw),
    totalUsd: parseFloat(totalUsd.toFixed(2)),
    pnlPct:   parseFloat(overallPnlPct.toFixed(2)),
    pnlKrw:   pnlKrw,
    pnlUsd:   pnlUsd,
  };
}

// ── 개별 거래 일지 v2.1 ────────────────────────────────────────────────────
var TRADE_LOG_KEY = 'btc_v8_trades';

function loadTradeLog() {
  try { return JSON.parse(localStorage.getItem(TRADE_LOG_KEY) || '[]'); } catch(e) { return []; }
}
function saveTradeLog(arr) { localStorage.setItem(TRADE_LOG_KEY, JSON.stringify(arr)); }

/**
 * 거래 추가
 * trade: { type:'buy'|'sell', exchange, coin, price, qty }
 *
 * 서버 payload 변환:
 *   qty       → amount  (서버 스키마 필드명)
 *   timestamp → date    (YYYY-MM-DD)
 *   exchange는 추가 필드로 포함 (서버 검증기가 무시하므로 저장 여부는 서비스에 따름)
 */
function addTrade(trade) {
  if (!trade.exchange || !trade.coin || !(trade.price > 0) || !(trade.qty > 0)) return null;

  var log = loadTradeLog();
  var now = Date.now();
  var entry = {
    id:        now + '_' + Math.random().toString(36).slice(2, 7),
    type:      trade.type || 'buy',
    exchange:  trade.exchange,
    coin:      trade.coin,
    price:     parseFloat(trade.price),
    qty:       parseFloat(trade.qty),
    total:     parseFloat((trade.price * trade.qty).toFixed(8)),
    timestamp: now,
    serverId:  null, // 서버 저장 완료 후 채워짐
  };
  log.push(entry);
  saveTradeLog(log);

  // 서버 POST — 스키마에 맞게 변환: qty→amount, timestamp→date(YYYY-MM-DD)
  if (window.API && window.API.getToken()) {
    window.API.Trades.create({
      date:     _toDateStr(entry.timestamp), // YYYY-MM-DD (필수)
      coin:     entry.coin,                  // 필수
      type:     entry.type,                  // 'buy'|'sell' (필수)
      amount:   entry.qty,                   // qty → amount (필수, qty는 서버 미인식)
      price:    entry.price,                 // 필수
      exchange: entry.exchange,              // 추가 필드 (검증기 외)
    }).then(function(res) {
      // 서버에서 받은 ID를 로컬 항목에 반영
      var current = loadTradeLog().map(function(t) {
        if (t.id === entry.id) t.serverId = res.id;
        return t;
      });
      saveTradeLog(current);
    }).catch(function(err) {
      console.warn('[ManualPortfolio] 서버 거래 추가 실패 (로컬에는 저장됨):', err.message);
    });
  }

  return entry;
}

/**
 * 거래 삭제
 * serverId가 있으면 서버 DELETE /trades/:id 호출
 */
function removeTrade(id) {
  var log   = loadTradeLog();
  var trade = log.find(function(t) { return t.id === id; });

  if (trade && trade.serverId && window.API && window.API.getToken()) {
    window.API.Trades.remove(trade.serverId)
      .catch(function(err) { console.warn('[ManualPortfolio] 서버 거래 삭제 실패:', err.message); });
  }

  saveTradeLog(log.filter(function(t) { return t.id !== id; }));
}

/**
 * 거래 수정
 * serverId가 있으면 서버 PUT /trades/:id 호출 — 동일하게 스키마 변환
 */
function updateTrade(id, data) {
  var log = loadTradeLog().map(function(t) {
    if (t.id !== id) return t;
    var updated = Object.assign({}, t, data);
    updated.total = parseFloat((updated.price * updated.qty).toFixed(8));

    // 서버 PUT — qty→amount, timestamp→date 변환
    if (updated.serverId && window.API && window.API.getToken()) {
      window.API.Trades.update(updated.serverId, {
        date:     _toDateStr(updated.timestamp), // YYYY-MM-DD (필수)
        coin:     updated.coin,
        type:     updated.type,
        amount:   updated.qty,   // qty → amount
        price:    updated.price,
        exchange: updated.exchange,
      }).catch(function(err) { console.warn('[ManualPortfolio] 서버 거래 수정 실패:', err.message); });
    }

    return updated;
  });
  saveTradeLog(log);
}

function getTradeLog() { return loadTradeLog(); }

/**
 * 거래 로그에서 보유수량+평단가 집계 (매수+, 매도-)
 */
function calcPositionFromLog(exchange, coin) {
  var trades = loadTradeLog().filter(function(t) {
    return t.exchange === exchange && t.coin === coin;
  });
  var totalQty = 0, totalCost = 0;
  trades.forEach(function(t) {
    if (t.type === 'buy') {
      totalCost += t.price * t.qty;
      totalQty  += t.qty;
    } else {
      var ratio = totalQty > 0 ? t.qty / totalQty : 0;
      totalCost -= totalCost * ratio;
      totalQty  -= t.qty;
    }
  });
  if (totalQty < 0) totalQty = 0;
  return {
    qty:       parseFloat(totalQty.toFixed(8)),
    avgPrice:  totalQty > 0 ? parseFloat((totalCost / totalQty).toFixed(8)) : 0,
    totalCost: parseFloat(totalCost.toFixed(8)),
  };
}

/**
 * 서버에서 전체 거래 내역을 받아 localStorage 갱신
 * 대시보드 진입 시 app.js에서 호출
 *
 * 서버 응답 필드 역변환:
 *   amount → qty  (서버 스키마 → 프론트 내부 필드명)
 *   date   → timestamp (YYYY-MM-DD → epoch ms)
 *
 * @param {function} callback - 완료 후 콜백
 */
function syncTradesFromServer(callback) {
  if (!window.API || !window.API.getToken()) {
    if (callback) callback();
    return;
  }

  window.API.Trades.getAll()
    .then(function(trades) {
      var log = (trades || []).map(function(t) {
        // date 문자열(YYYY-MM-DD)을 epoch ms로 변환
        var ts = t.date ? new Date(t.date + 'T00:00:00').getTime() : (t.createdAt ? new Date(t.createdAt).getTime() : Date.now());
        return {
          id:        String(t.id) + '_srv',          // 로컬 고유 ID (서버 ID 기반)
          type:      t.type || 'buy',
          exchange:  t.exchange || '',               // 서버에 exchange가 없을 경우 빈 문자열
          coin:      t.coin,
          price:     parseFloat(t.price) || 0,
          qty:       parseFloat(t.amount) || 0,      // amount → qty (역변환)
          total:     parseFloat(t.price * t.amount) || 0,
          timestamp: ts,
          serverId:  t.id,                           // 서버 ID 보존
        };
      });
      saveTradeLog(log);

      // DCA 집계도 서버 데이터 기반으로 재계산
      _rebuildEntriesFromLog(log);

      if (callback) callback(log);
    })
    .catch(function(err) {
      console.warn('[ManualPortfolio] 서버 동기화 실패 (로컬 데이터 사용):', err.message);
      if (callback) callback();
    });
}

/**
 * 거래 로그로부터 DCA 집계(btc_v5_manual_entries) 재계산
 * 서버 동기화 후 호출
 */
function _rebuildEntriesFromLog(log) {
  var data = {};
  (log || []).forEach(function(t) {
    if (t.type !== 'buy') return;
    if (!t.exchange || !t.coin) return; // exchange 없으면 집계 건너뜀
    if (!data[t.exchange]) data[t.exchange] = {};
    var ex   = data[t.exchange];
    var coin = t.coin;
    if (!ex[coin]) {
      ex[coin] = { qty: t.qty, totalCost: t.price * t.qty, avgPrice: t.price };
    } else {
      var newCost = ex[coin].totalCost + t.price * t.qty;
      var newQty  = ex[coin].qty + t.qty;
      ex[coin].qty       = newQty;
      ex[coin].totalCost = newCost;
      ex[coin].avgPrice  = newQty > 0 ? newCost / newQty : 0;
    }
  });
  save(data);
}

// ── 전역 노출 ──────────────────────────────────────────────────────────────
window.ManualPortfolio = {
  // DCA 집계
  addEntry:            addEntry,
  removeEntry:         removeEntry,
  getAll:              getAll,
  getExchange:         getExchange,
  calcExchangeSummary: calcExchangeSummary,
  calcGrandTotal:      calcGrandTotal,
  // 거래 일지
  addTrade:              addTrade,
  removeTrade:           removeTrade,
  updateTrade:           updateTrade,
  getTradeLog:           getTradeLog,
  calcPositionFromLog:   calcPositionFromLog,
  // 서버 동기화
  syncTradesFromServer:  syncTradesFromServer,
};

})();
