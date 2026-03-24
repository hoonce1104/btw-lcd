/**
 * klines.js - 바이낸스 캔들 데이터 + TradingView Lightweight Charts
 */
(function() {

var SYMBOL = { BTC: 'BTCUSDT', ETH: 'ETHUSDT', USDT: 'USDCUSDT' };

var TF_LIST = [
  { key:'5m',  api:'5m',  limit:200, label:'5분'  },
  { key:'15m', api:'15m', limit:200, label:'15분' },
  { key:'30m', api:'30m', limit:200, label:'30분' },
  { key:'1h',  api:'1h',  limit:200, label:'1H'   },
  { key:'4h',  api:'4h',  limit:200, label:'4H'   },
  { key:'12h', api:'12h', limit:200, label:'12H'  },
  { key:'1d',  api:'1d',  limit:120, label:'1D'   },
  { key:'1w',  api:'1w',  limit:52,  label:'1W'   },
  { key:'1M',  api:'1M',  limit:24,  label:'1M'   },
  { key:'1y',  api:'1w',  limit:53,  label:'1Y'   },
];

function KlinesChart(container) {
  this.container = container;
  this.coin      = 'BTC';
  this.tf        = '1h';
  this._chart    = null;
  this._series   = null;
  this._busy     = false;
}

KlinesChart.prototype._init = function() {
  if (this._chart) return;
  if (typeof LightweightCharts === 'undefined') return;

  var lc = LightweightCharts;
  this._chart = lc.createChart(this.container, {
    width:  this.container.clientWidth  || 320,
    height: this.container.clientHeight || 280,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#8a9ab5' },
    grid:   { vertLines: { color: 'rgba(255,255,255,0.05)' }, horzLines: { color: 'rgba(255,255,255,0.05)' } },
    crosshair: { mode: 1 },
    rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
    timeScale: { borderColor: 'rgba(255,255,255,0.08)', timeVisible: true, secondsVisible: false },
    handleScroll: true,
    handleScale: true,
  });

  this._series = this._chart.addCandlestickSeries({
    upColor:        '#00c896',
    downColor:      '#ff4d4d',
    borderUpColor:  '#00c896',
    borderDownColor:'#ff4d4d',
    wickUpColor:    '#00c896',
    wickDownColor:  '#ff4d4d',
  });
};

KlinesChart.prototype.resize = function() {
  if (!this._chart) return;
  this._chart.applyOptions({
    width:  this.container.clientWidth,
    height: this.container.clientHeight,
  });
};

KlinesChart.prototype.load = function(coin, tfKey) {
  this.coin = coin  || this.coin;
  this.tf   = tfKey || this.tf;
  if (!this._chart) this._init();
  if (!this._chart) return;
  if (this._busy) return;

  var cfg   = TF_LIST.find(function(t) { return t.key === tfKey; }) || TF_LIST[3];
  var sym   = SYMBOL[this.coin] || 'BTCUSDT';
  var url   = 'https://api.binance.com/api/v3/klines?symbol=' + sym +
              '&interval=' + cfg.api + '&limit=' + cfg.limit;

  var loadEl = this.container.querySelector('.cdt-loading');
  if (loadEl) loadEl.style.display = 'flex';

  this._busy = true;
  var self   = this;

  fetch(url)
    .then(function(r) { return r.json(); })
    .then(function(data) {
      self._busy = false;
      if (loadEl) loadEl.style.display = 'none';
      if (!Array.isArray(data) || !data.length) return;

      var candles = data.map(function(k) {
        return {
          time:  Math.floor(k[0] / 1000),
          open:  parseFloat(k[1]),
          high:  parseFloat(k[2]),
          low:   parseFloat(k[3]),
          close: parseFloat(k[4]),
        };
      });

      self._series.setData(candles);
      self._chart.timeScale().fitContent();
    })
    .catch(function(err) {
      self._busy = false;
      if (loadEl) loadEl.style.display = 'none';
      console.warn('klines fetch error:', err);
    });
};

KlinesChart.prototype.destroy = function() {
  if (this._chart) { this._chart.remove(); this._chart = null; this._series = null; }
};

window.KlinesChart = KlinesChart;
window.KLINES_TF_LIST = TF_LIST;

})();
