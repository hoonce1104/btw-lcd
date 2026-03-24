/**
 * chart.js - SVG 라인 차트
 */
(function() {

function ChartComponent(container) {
  this.container = container;
  this.pad = { top: 20, right: 20, bottom: 35, left: 70 };
  this.history = [];
  var ns = 'http://www.w3.org/2000/svg';
  this.svg = document.createElementNS(ns, 'svg');
  this.svg.style.width   = '100%';
  this.svg.style.height  = '100%';
  this.svg.style.display = 'block';
  this.container.appendChild(this.svg);
}

ChartComponent.prototype.update = function(prices, timestamps) {
  if (!prices || prices.length < 2) return;
  this.history = prices.map(function(p, i) {
    return { price: p, t: (timestamps && timestamps[i]) || i };
  });
  this._draw();
};

ChartComponent.prototype._draw = function() {
  var rect   = this.container.getBoundingClientRect();
  var W      = rect.width  || 400;
  var H      = rect.height || 200;
  var pd     = this.pad;
  var iW     = W - pd.left - pd.right;
  var iH     = H - pd.top  - pd.bottom;

  var prices = this.history.map(function(h) { return h.price; });
  var min    = Math.min.apply(null, prices);
  var max    = Math.max.apply(null, prices);
  var range  = max - min || 1;
  var rising = prices[prices.length - 1] >= prices[0];
  var color  = rising ? '#00c896' : '#ff4d4d';
  var uid    = 'ch' + Math.random().toString(36).slice(2, 6);
  var self   = this;

  function xS(i) { return pd.left + (i / (self.history.length - 1)) * iW; }
  function yS(p) { return pd.top + iH - ((p - min) / range) * iH; }

  var pts = this.history.map(function(h, i) {
    return xS(i).toFixed(1) + ',' + yS(h.price).toFixed(1);
  });
  var area = pd.left + ',' + (pd.top + iH) + ' ' +
             pts.join(' ') + ' ' +
             (pd.left + iW).toFixed(1) + ',' + (pd.top + iH);

  // 수평 그리드 + Y 레이블
  var grid = '', yLbl = '';
  for (var i = 0; i < 5; i++) {
    var p = min + (range * i) / 4;
    var y = yS(p).toFixed(1);
    grid += '<line x1="' + pd.left + '" y1="' + y +
            '" x2="' + (W - pd.right) + '" y2="' + y +
            '" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>';
    yLbl += '<text x="' + (pd.left - 8) + '" y="' + y +
            '" text-anchor="end" dominant-baseline="middle"' +
            ' font-size="10" fill="rgba(255,255,255,0.45)">' +
            this._fp(p) + '</text>';
  }

  // X 레이블 (처음 / 중간 / 끝)
  var xLbl = '';
  [0, Math.floor(this.history.length / 2), this.history.length - 1].forEach(function(idx) {
    xLbl += '<text x="' + xS(idx).toFixed(1) + '" y="' + (H - 8) +
            '" text-anchor="middle" font-size="10" fill="rgba(255,255,255,0.45)">' +
            self._ft(self.history[idx].t, idx) + '</text>';
  });

  var lastX = xS(this.history.length - 1).toFixed(1);
  var lastY = yS(prices[prices.length - 1]).toFixed(1);

  this.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  this.svg.innerHTML =
    '<defs>' +
      '<linearGradient id="' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%"   stop-color="' + color + '" stop-opacity="0.25"/>' +
        '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/>' +
      '</linearGradient>' +
    '</defs>' +
    grid + yLbl + xLbl +
    '<polygon points="' + area + '" fill="url(#' + uid + ')"/>' +
    '<polyline points="' + pts.join(' ') + '"' +
      ' fill="none" stroke="' + color + '" stroke-width="2"' +
      ' stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="' + lastX + '" cy="' + lastY + '" r="4" fill="' + color + '"/>';
};

ChartComponent.prototype._fp = function(p) {
  if (p >= 1e6) return (p / 1e6).toFixed(1) + 'M';
  if (p >= 1e3) return (p / 1e3).toFixed(0) + 'K';
  return p.toFixed(2);
};

ChartComponent.prototype._ft = function(t, idx) {
  if (typeof t === 'number' && t > 1e9) {
    var d = new Date(t);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  return 'T' + idx;
};

ChartComponent.prototype.resize = function() {
  if (this.history.length) this._draw();
};

window.ChartComponent = ChartComponent;
})();
