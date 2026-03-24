/**
 * portfolio.js - 포트폴리오 계산 (CSV 파싱 결과 기반)
 */
(function() {

function PortfolioCalculator(trades, cashflows) {
  this.trades    = trades    || [];
  this.cashflows = cashflows || [];
}

PortfolioCalculator.prototype.update = function(trades, cashflows) {
  this.trades = trades || []; this.cashflows = cashflows || [];
};

// 코인/거래소별 포지션: { coin: { exchange: { qty, totalCost, avgPrice } } }
PortfolioCalculator.prototype.calcPositions = function() {
  var pos = {};
  for (var i = 0; i < this.trades.length; i++) {
    var t = this.trades[i];
    if (!pos[t.coin]) pos[t.coin] = {};
    if (!pos[t.coin][t.exchange]) pos[t.coin][t.exchange] = { qty:0, totalCost:0, avgPrice:0 };
    var p = pos[t.coin][t.exchange];
    if (t.type === 'buy') {
      p.totalCost += t.price * t.quantity;
      p.qty       += t.quantity;
    } else if (t.type === 'sell' && p.qty > 0) {
      var sellQty = Math.min(t.quantity, p.qty);
      p.totalCost -= p.totalCost * (sellQty / p.qty);
      p.qty       -= sellQty;
    }
    p.avgPrice = p.qty > 0 ? p.totalCost / p.qty : 0;
  }
  return pos;
};

PortfolioCalculator.prototype.calcPnl = function(currentPrices) {
  var pos = this.calcPositions();
  var result = {};
  Object.keys(pos).forEach(function(coin) {
    result[coin] = {};
    Object.keys(pos[coin]).forEach(function(exchange) {
      var p   = pos[coin][exchange];
      var krw = (currentPrices[coin] && currentPrices[coin].krw) || 0;
      var usd = (currentPrices[coin] && currentPrices[coin].usd) || 0;
      result[coin][exchange] = {
        qty:          p.qty,
        avgPrice:     p.avgPrice,
        currentKrw:   krw,
        currentUsd:   usd,
        pnlPct:       p.avgPrice > 0 ? parseFloat((((krw - p.avgPrice) / p.avgPrice) * 100).toFixed(2)) : 0,
        pnlKrw:       Math.round((krw - p.avgPrice) * p.qty),
        valueKrw:     Math.round(krw * p.qty),
      };
    });
  });
  return result;
};

PortfolioCalculator.prototype.calcCashBalance = function() {
  return this.cashflows.reduce(function(s, cf) { return cf.type === 'deposit' ? s + cf.amount : s - cf.amount; }, 0);
};

PortfolioCalculator.prototype.calcTotalAsset = function(currentPrices) {
  var pnl = this.calcPnl(currentPrices);
  var total = this.calcCashBalance();
  Object.keys(pnl).forEach(function(coin) {
    Object.keys(pnl[coin]).forEach(function(ex) { total += pnl[coin][ex].valueKrw; });
  });
  return Math.round(total);
};

PortfolioCalculator.prototype.calcExchangeSummary = function(currentPrices) {
  var pnl  = this.calcPnl(currentPrices);
  var summary = {};
  Object.keys(pnl).forEach(function(coin) {
    Object.keys(pnl[coin]).forEach(function(ex) {
      if (!summary[ex]) summary[ex] = { totalKrw:0, coins:{} };
      summary[ex].coins[coin] = pnl[coin][ex];
      summary[ex].totalKrw  += pnl[coin][ex].valueKrw;
    });
  });
  return summary;
};

window.PortfolioCalculator = PortfolioCalculator;

})();
