/**
 * swipe.js - 터치 스와이프 제스처 감지
 */
(function() {

function SwipeDetector(element, options) {
  options = options || {};
  this.element    = element;
  this.threshold  = options.threshold  || 80;   // 최소 수평 이동 px
  this.maxVertical = options.maxVertical || 100; // 수직 허용 최대 px
  this.onSwipeLeft  = options.onSwipeLeft  || null;
  this.onSwipeRight = options.onSwipeRight || null;
  this.onSwipeAny   = options.onSwipeAny   || null;
  this._startX = 0;
  this._startY = 0;
  this._tracking = false;
  this._currentX = 0;
  this._onProgress = options.onProgress || null; // 스와이프 진행 콜백
  this._bind();
}

SwipeDetector.prototype._bind = function() {
  var self = this;

  this.element.addEventListener('touchstart', function(e) {
    var t = e.touches[0];
    self._startX   = t.clientX;
    self._startY   = t.clientY;
    self._tracking = true;
    self._currentX = 0;
  }, { passive: true });

  this.element.addEventListener('touchmove', function(e) {
    if (!self._tracking) return;
    var t = e.touches[0];
    var dx = t.clientX - self._startX;
    var dy = t.clientY - self._startY;
    if (Math.abs(dx) > Math.abs(dy) * 1.2) {
      self._currentX = dx;
      if (self._onProgress) self._onProgress(dx);
    }
  }, { passive: true });

  this.element.addEventListener('touchend', function(e) {
    if (!self._tracking) return;
    self._tracking = false;
    var t = e.changedTouches[0];
    var dx = t.clientX - self._startX;
    var dy = t.clientY - self._startY;
    if (self._onProgress) self._onProgress(0); // reset visual

    if (Math.abs(dy) < self.maxVertical && Math.abs(dx) >= self.threshold) {
      if (dx > 0 && self.onSwipeRight) self.onSwipeRight();
      if (dx < 0 && self.onSwipeLeft)  self.onSwipeLeft();
      if (self.onSwipeAny) self.onSwipeAny(dx > 0 ? 'right' : 'left');
    }
    self._currentX = 0;
  }, { passive: true });
};

SwipeDetector.prototype.destroy = function() {
  // 간단한 구현 - 리스너 제거 필요 시 extend
};

window.SwipeDetector = SwipeDetector;

})();
