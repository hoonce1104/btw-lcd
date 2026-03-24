/**
 * storage.js - localStorage 추상화
 */
(function() {

var KEYS = {
  TRADES:    'btc_v2_trades',
  CASHFLOWS: 'btc_v2_cashflows',
  SETTINGS:  'btc_v2_settings',
};

function save(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); return true; }
  catch(e) { console.error('[Storage]', e); return false; }
}

function load(key, def) {
  try {
    var raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : (def !== undefined ? def : null);
  } catch(e) { return def !== undefined ? def : null; }
}

window.Storage = {
  KEYS: KEYS,
  saveTrades:     function(t)  { return save(KEYS.TRADES, t); },
  loadTrades:     function()   { return load(KEYS.TRADES, []); },
  saveCashflows:  function(cf) { return save(KEYS.CASHFLOWS, cf); },
  loadCashflows:  function()   { return load(KEYS.CASHFLOWS, []); },
  saveSettings:   function(s)  { return save(KEYS.SETTINGS, s); },
  loadSettings:   function()   { return load(KEYS.SETTINGS, {}); },
  clearAll: function() {
    localStorage.removeItem(KEYS.TRADES);
    localStorage.removeItem(KEYS.CASHFLOWS);
    localStorage.removeItem(KEYS.SETTINGS);
  },
};

})();
