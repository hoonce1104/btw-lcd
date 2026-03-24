/**
 * csv-parser.js - 빗썸/바이낸스 거래 CSV 파싱 (SheetJS 활용)
 * SheetJS는 index.html에서 CDN으로 로드됨 (window.XLSX)
 */
(function() {

/**
 * 빗썸 CSV 컬럼 예시:
 * 거래일시, 마켓, 거래종류, 거래수량, 거래단가(KRW), 수수료, 수수료화폐, 거래후잔고
 * 거래종류: 매수 / 매도
 */
function parseBithumb(rows) {
  var results = [];
  if (!rows || rows.length < 2) return results;

  // 헤더 행 찾기 (인덱스 0 또는 1)
  var headerRow = rows[0];
  var dataStart = 1;

  // 컬럼 인덱스 동적 탐색
  var colMap = {};
  for (var i = 0; i < headerRow.length; i++) {
    var h = String(headerRow[i] || '').trim();
    if (h.indexOf('거래일') >= 0)   colMap.date     = i;
    if (h.indexOf('마켓') >= 0)     colMap.market   = i;
    if (h.indexOf('거래종류') >= 0) colMap.type     = i;
    if (h.indexOf('거래수량') >= 0) colMap.qty      = i;
    if (h.indexOf('거래단가') >= 0) colMap.price    = i;
  }

  for (var r = dataStart; r < rows.length; r++) {
    var row = rows[r];
    if (!row || !row[colMap.type]) continue;

    var typeStr = String(row[colMap.type] || '').trim();
    var type    = typeStr === '매수' ? 'buy' : typeStr === '매도' ? 'sell' : null;
    if (!type) continue;

    var market  = String(row[colMap.market] || '').replace(/\/KRW|_KRW/gi, '').trim().toUpperCase();
    var coin    = market.split('/')[0].split('_')[0] || '';
    if (!['BTC','ETH','USDT'].includes(coin)) continue;

    var price   = parseFloat(String(row[colMap.price] || '').replace(/,/g, '')) || 0;
    var qty     = parseFloat(String(row[colMap.qty]   || '').replace(/,/g, '')) || 0;
    var date    = String(row[colMap.date] || '').split(' ')[0] || '';

    if (!price || !qty) continue;
    results.push({ coin: coin, exchange: 'bithumb', type: type, price: price, quantity: qty, date: date });
  }
  return results;
}

/**
 * 바이낸스 CSV 컬럼 예시:
 * Date(UTC), Pair, Side, Price, Executed, Amount, Fee
 * Side: BUY / SELL
 */
function parseBinance(rows) {
  var results = [];
  if (!rows || rows.length < 2) return results;

  var headerRow = rows[0];
  var colMap    = {};
  for (var i = 0; i < headerRow.length; i++) {
    var h = String(headerRow[i] || '').trim().toLowerCase();
    if (h.indexOf('date') >= 0 || h.indexOf('time') >= 0) colMap.date     = i;
    if (h === 'pair' || h.indexOf('pair') >= 0)           colMap.pair     = i;
    if (h === 'side' || h.indexOf('side') >= 0)           colMap.type     = i;
    if (h === 'price')                                     colMap.price    = i;
    if (h === 'executed' || h.indexOf('execut') >= 0)     colMap.qty      = i;
  }

  for (var r = 1; r < rows.length; r++) {
    var row = rows[r];
    if (!row || !row[colMap.type]) continue;

    var typeStr = String(row[colMap.type] || '').trim().toUpperCase();
    var type    = typeStr === 'BUY' ? 'buy' : typeStr === 'SELL' ? 'sell' : null;
    if (!type) continue;

    var pair    = String(row[colMap.pair] || '').toUpperCase();
    var coin    = pair.replace(/USDT$|BTC$|BNB$|ETH$|BUSD$/, '');
    // ETH나 BTC 자체 거래인 경우
    if (pair === 'ETHUSDT') coin = 'ETH';
    if (pair === 'BTCUSDT') coin = 'BTC';
    if (!['BTC','ETH','USDT'].includes(coin)) continue;

    var priceStr = String(row[colMap.price] || '').replace(/,/g, '');
    var qtyStr   = String(row[colMap.qty]   || '').replace(/,/g, '').replace(/[A-Z]+$/i, '');
    var price    = parseFloat(priceStr) || 0;
    var qty      = parseFloat(qtyStr)   || 0;
    var date     = String(row[colMap.date] || '').split(' ')[0] || '';

    if (!price || !qty) continue;
    results.push({ coin: coin, exchange: 'binance', type: type, price: price, quantity: qty, date: date });
  }
  return results;
}

/**
 * 파일 업로드 처리 (File 객체 → trades 배열)
 * exchange: 'bithumb' | 'binance'
 */
function parseFile(file, exchange, callback) {
  if (!window.XLSX) {
    callback(null, 'SheetJS 라이브러리를 로드할 수 없습니다.');
    return;
  }

  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data  = new Uint8Array(e.target.result);
      var wb    = window.XLSX.read(data, { type: 'array' });
      var ws    = wb.Sheets[wb.SheetNames[0]];
      var rows  = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

      var trades = exchange === 'bithumb' ? parseBithumb(rows) : parseBinance(rows);
      callback(trades, null);
    } catch (err) {
      callback(null, 'CSV 파싱 오류: ' + err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}

window.CsvParser = { parseFile: parseFile, parseBithumb: parseBithumb, parseBinance: parseBinance };

})();
