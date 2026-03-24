/**
 * calendar.js - 이번달 달력 (일정 도트 포함)
 */
(function() {

var MN = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
var DN = ['일','월','화','수','목','금','토'];

function CalendarComponent(container) {
  this.container = container;
  this.render();
}

CalendarComponent.prototype.render = function() {
  var now      = new Date();
  var year     = now.getFullYear();
  var month    = now.getMonth();
  var today    = now.getDate();
  var firstDay = new Date(year, month, 1).getDay();
  var lastDate = new Date(year, month + 1, 0).getDate();

  // 일정 도트 데이터
  var dots = {};
  if (window.Schedule) {
    dots = window.Schedule.getMonth(year, month);
  }

  var html = '<div class="calendar">' +
    '<div class="calendar-header">' + year + '년 ' + MN[month] + '</div>' +
    '<div class="calendar-grid">';

  for (var i = 0; i < 7; i++)
    html += '<div class="cal-day-name' + (i===0?' sun':i===6?' sat':'') + '">' + DN[i] + '</div>';

  for (var i = 0; i < firstDay; i++)
    html += '<div class="cal-cell empty"></div>';

  for (var d = 1; d <= lastDate; d++) {
    var dow = (firstDay + d - 1) % 7;
    var cls = 'cal-cell' + (d===today?' today':'') + (dow===0?' sun':'') + (dow===6?' sat':'');
    var evts = dots[d] || [];
    var evtHtml = '';
    if (evts.length) {
      evtHtml = '<div class="cal-events">';
      evts.slice(0, 2).forEach(function(t) {
        evtHtml += '<span class="cal-event">' + t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</span>';
      });
      evtHtml += '</div>';
    }
    html += '<div class="' + cls + '" data-day="' + d + '">' + d + evtHtml + '</div>';
  }

  html += '</div></div>';
  this.container.innerHTML = html;
};

CalendarComponent.prototype.refresh = function() { this.render(); };

window.CalendarComponent = CalendarComponent;
})();
