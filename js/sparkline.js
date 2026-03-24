/**
 * sparkline.js - SVG 미니 스파크라인
 */
(function() {

function SparklineComponent(container) {
  this.container = container;
  this.__uid = Math.random().toString(36).slice(2,7);
  var ns = 'http://www.w3.org/2000/svg';
  this.svg = document.createElementNS(ns,'svg');
  this.svg.setAttribute('viewBox','0 0 80 32');
  this.svg.setAttribute('preserveAspectRatio','none');
  this.svg.style.width='100%'; this.svg.style.height='100%';
  this.container.appendChild(this.svg);
}
SparklineComponent.prototype.update = function(prices) {
  if (!prices||prices.length<2) return;
  var w=80,h=32,pad=2;
  var min=Math.min.apply(null,prices), max=Math.max.apply(null,prices), range=max-min||1;
  var rising = prices[prices.length-1]>=prices[0];
  var color  = rising?'#00c896':'#ff4d4d';
  var uid    = this.__uid;
  var pts = prices.map(function(p,i){
    return ((pad+(i/(prices.length-1))*(w-pad*2)).toFixed(1))+','+(( h-pad-((p-min)/range)*(h-pad*2)).toFixed(1));
  });
  var area = pad+','+h+' '+pts.join(' ')+' '+(w-pad)+','+h;
  this.svg.innerHTML =
    '<defs><linearGradient id="sg'+uid+'" x1="0" y1="0" x2="0" y2="1">'+
    '<stop offset="0%" stop-color="'+color+'" stop-opacity="0.3"/>'+
    '<stop offset="100%" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs>'+
    '<polygon points="'+area+'" fill="url(#sg'+uid+')"/>'+
    '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
};

window.SparklineComponent = SparklineComponent;
})();
