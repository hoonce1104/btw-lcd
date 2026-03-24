/**
 * prices.js - 시세 폴링 (Binance REST + Upbit REST + CoinGecko WLFI) — WebSocket 없음
 */
(function() {

var HISTORY_SIZE  = 60;
var POLL_INTERVAL = 60000; // 60초 폴링

var state = {
  prices: {
    BTC:  { usd:0, krw:0, change24h:0, history:[] },
    ETH:  { usd:0, krw:0, change24h:0, history:[] },
    USDT: { usd:1, krw:0, change24h:0, history:[] },
    WLFI: { usd:0, krw:0, change24h:0, history:[] },
  },
  usdKrwRate: 1380,
};

function emit(coin, d) {
  window.dispatchEvent(new CustomEvent('priceUpdate', {
    detail: { coin:coin, usd:d.usd, krw:d.krw, change24h:d.change24h, history:d.history.slice() }
  }));
}

function pushHistory(coin, price) {
  var h = state.prices[coin].history;
  h.push(price);
  if (h.length > HISTORY_SIZE) h.shift();
}

async function fetchBinance() {
  try {
    var res  = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbols=%5B%22BTCUSDT%22%2C%22ETHUSDT%22%5D');
    var data = await res.json();
    data.forEach(function(ticker) {
      var coin = ticker.symbol === 'BTCUSDT' ? 'BTC' : ticker.symbol === 'ETHUSDT' ? 'ETH' : null;
      if (!coin) return;
      state.prices[coin].usd       = parseFloat(ticker.lastPrice);
      state.prices[coin].change24h = parseFloat(ticker.priceChangePercent);
      pushHistory(coin, state.prices[coin].usd);
      state.prices[coin].krw = state.prices[coin].usd * state.usdKrwRate;
      emit(coin, state.prices[coin]);
    });
  } catch(e) { console.warn('[Binance REST]', e.message); }
}

async function fetchUpbit() {
  try {
    var res  = await fetch('https://api.upbit.com/v1/ticker?markets=KRW-BTC,KRW-ETH,KRW-USDT');
    var data = await res.json();
    data.forEach(function(item) {
      var coin = item.market.replace('KRW-','');
      if (!state.prices[coin]) return;
      state.prices[coin].krw      = item.trade_price;
      state.prices[coin].change24h = item.signed_change_rate * 100;
      if (coin !== 'BTC' && coin !== 'ETH') pushHistory(coin, item.trade_price);
      if (coin === 'USDT') { state.usdKrwRate = item.trade_price; }
      if (coin === 'BTC' && state.prices.BTC.usd > 0) state.usdKrwRate = item.trade_price / state.prices.BTC.usd;
      emit(coin, state.prices[coin]);
    });
  } catch(e) { console.warn('[Upbit REST]', e.message); }
}

async function fetchWlfi() {
  try {
    var res  = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=world-liberty-financial&vs_currencies=usd&include_24hr_change=true');
    var data = await res.json();
    var wlfi = data['world-liberty-financial'];
    if (!wlfi) return;
    var usd = wlfi.usd || 0;
    var chg = wlfi.usd_24h_change || 0;
    state.prices.WLFI.usd       = usd;
    state.prices.WLFI.change24h = parseFloat(chg.toFixed(2));
    state.prices.WLFI.krw       = usd * state.usdKrwRate;
    pushHistory('WLFI', usd);
    emit('WLFI', state.prices.WLFI);
  } catch(e) { console.warn('[CoinGecko WLFI]', e.message); }
}

async function fetchAll() {
  await Promise.all([fetchBinance(), fetchUpbit(), fetchWlfi()]);
}

window.Prices = {
  start: function() {
    fetchAll();
    setInterval(fetchAll, POLL_INTERVAL);
  },
  get:     function(coin) { return state.prices[coin] || null; },
  getAll:  function() { return state.prices; },
  getRate: function() { return state.usdKrwRate; },
};

})();
