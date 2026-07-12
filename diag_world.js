/* 世界地图交互几何验证 v2 —— 测试纯像素增量拖拽法
 *
 * 测试项：
 *   (1) 缩放后光标处地理点不跳变（zoomWorldAt 仍用 convertFromPixel 反算）
 *   (2) 纯像素增量拖拽：center 更新、方向跟手、数值正确（v2 新算法）
 *   (3) 增量 renderMap 两次不丢 series、不抛错
 *   (4) 点击节点不抛 */
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('global-financial-flows.html', 'utf8');
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const blocks = []; let m;
while ((m = re.exec(html))) blocks.push(m[1]);

// ---- DOM 桩 ----
const elCache = {};
function mkEl(tag, id) {
  const el = {
    id: id || '', tagName: (tag||'div').toUpperCase(),
    _html: '', textContent: '', value: '', disabled: false,
    style: {}, dataset: {}, isConnected: true, firstChild: null, parentNode: null,
    children: [], _h: {},
    classList: { _s:new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);},
      contains(c){return this._s.has(c);}, toggle(c){this._s.has(c)?this._s.delete(c):this._s.add(c);} },
    addEventListener(ev, cb){ (this._h[ev]=this._h[ev]||[]).push(cb); },
    removeEventListener(ev, cb){ if(this._h[ev]){ const i=this._h[ev].indexOf(cb); if(i>=0) this._h[ev].splice(i,1); } },
    appendChild(c){ this.children.push(c); c.parentNode=this; return c; },
    insertBefore(c){ this.children.unshift(c); c.parentNode=this; return c; },
    removeChild(){ return {}; }, remove(){},
    querySelector(sel){ if(sel.startsWith('#')){ const id=sel.slice(1); if(!elCache[id]) elCache[id]=mkEl('div',id); return elCache[id]; } return mkEl(); },
    querySelectorAll(){ return { forEach(){} }; },
    closest(){ return mkEl(); },
    getBoundingClientRect(){ return {width:800,height:560,top:0,left:0}; },
    getContext(){ return new Proxy({},{get:()=>()=>({})}); },
    focus(){}, blur(){},
  };
  Object.defineProperty(el,'innerHTML',{get(){return this._html;},set(v){this._html=v;}});
  return el;
}
const docL = {}; // document 级事件
const document = {
  body: mkEl('body'), documentElement:mkEl('html'), _h:{},
  querySelector(sel){ if(sel.startsWith('#')){ const i=sel.slice(1); if(!elCache[i]) elCache[i]=mkEl('div',i); return elCache[i]; } return mkEl(); },
  getElementById(id){ if(!elCache[id]) elCache[id]=mkEl('div',id); return elCache[id]; },
  querySelectorAll(){ return { forEach(){} }; },
  createElement(t){ return mkEl(t); },
  addEventListener(ev,cb){
    (this._h[ev]=this._h[ev]||[]).push(cb);
    if(ev==='mousemove'||ev==='mouseup'){ (docL[ev]=docL[ev]||[]).push(cb); }
  },
  removeEventListener(ev,cb){
    if(docL[ev]){ const i=docL[ev].indexOf(cb);if(i>=0) docL[ev].splice(i,1);}
    if(this._h[ev]){ const i=this._h[ev].indexOf(cb);if(i>=0) this._h[ev].splice(i,1);}
  },
};

// ---- echarts 桩（线性投影）----
const maps={}, clone=o=>JSON.parse(JSON.stringify(o));
function makeChart(dom){
  const ch={
    _opt:null,_dom:dom,_disposed:false,_h:{},
    on(ev,cb){(this._h[ev]=this._h[ev]||[]).push(cb);},off(){},showLoading(){},hideLoading(){},resize(){},dispatchAction(){},
    dispose(){this._disposed=true;},isDisposed(){return!!this._disposed;},
    getDom(){return this._dom;},
    setOption(o,nm,opts){
      if(nm||!this._opt)this._opt=clone(o);
      else{
        const b=this._opt;
        for(const k in o){
          if(k==='series')b.series=(opts&&opts.replaceMerge&&opts.replaceMerge.includes('series'))?clone(o.series):(o.series||[]).map(clone);
          else if(k==='geo'){
            const g=o.geo;if(!b.geo)b.geo=Array.isArray(g)?g.map(clone):[clone(g)];
            else{if(Array.isArray(g))g.forEach((gg,i)=>{b.geo[i]=Object.assign({},b.geo[i]||{},clone(gg));});else b.geo[0]=Object.assign({},b.geo[0]||{},clone(g));}
          }else b[k]=o[k];
        }
      }
    },
    getOption(){return this._opt||{};},
    // 投影：容器 800×560, 居中 CX=400,CY=280, K=2 px/deg@zoom=1
    convertFromPixel(loc,px){const g=this._opt&&this._opt.geo&&this._opt.geo[0];const z=(g&&g.zoom)||1,c=(g&&g.center)||[0,0],K=2,CX=400,CY=280;return[c[0]+(px[0]-CX)/(z*K),c[1]-(px[1]-CY)/(z*K)];},
    convertToPixel(loc,geo){const g=this._opt&&this._opt.geo&&this._opt.geo[0];const z=(g&&g.zoom)||1,c=(g&&g.center)||[0,0],K=2,CX=400,CY=280;return[CX+(geo[0]-c[0])*z*K,CY-(geo[1]-c[1])*z*K];},
  };
  return ch;
}
const echarts={version:'5.4.3-mock',init(d){return makeChart(d);},registerMap(n,g){maps[n]=g;},getMap(n){return maps[n]?{geoJSON:maps[n]}:undefined;}};

const store={};
const sandbox={};
sandbox.window=sandbox;sandbox.document=document;sandbox.echarts=echarts;
sandbox.localStorage={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}};
sandbox.fetch=()=>Promise.reject(new Error('offline'));
sandbox.setInterval=()=>0;sandbox.requestAnimationFrame=()=>0;sandbox.setTimeout=()=>0;sandbox.clearTimeout=()=>{};
sandbox.console=console;sandbox.Date=Date;sandbox.Math=Math;sandbox.JSON=JSON;
sandbox.Object=Object;sandbox.Array=Array;sandbox.Promise=Promise;sandbox.String=String;sandbox.Number=Number;sandbox.isNaN=isNaN;
sandbox.parseFloat=parseFloat;sandbox.parseInt=parseInt;
sandbox.MutationObserver=class{constructor(cb){this.cb=cb;}observe(){}disconnect(){}};
const WL={};
sandbox.addEventListener=(ev,cb)=>{WL[ev]=cb;};
sandbox.location={href:'file:///test.html'};
// 暴露 docL 到沙箱供测试用（document 级 mousemove/mouseup）
sandbox.docL = docL;

vm.createContext(sandbox);
vm.runInContext(blocks[1],sandbox,{filename:'geo-inline.js'});
vm.runInContext(blocks[2],sandbox,{filename:'main.js'});

(async()=>{
  const cb=WL['DOMContentLoaded'];
  if(!cb){console.log('❌ 未注册 DOMContentLoaded');return;}
  try{await cb();}catch(e){console.log('❌ DOMContentLoaded 抛错:',e.message);return;}
  console.log('✅ DOMContentLoaded 完成，世界地图已初始化');

  // 测试代码必须在 sandbox 中执行（mapChart/renderMap 等定义在沙箱）
  const test = `
  (function(){
    var el=mapChart.getDom();
    mapChart.setOption({geo:[{zoom:2,center:[-30,20]}]},false);
    var pass=0,fail=0;
    var check=function(n,fn){try{fn();console.log('  ✅',n);pass++;}catch(e){console.log('  ❌',n,'→',e.message);fail++;}};
    // (1) 缩放不跳变
    var px0=[150,200],G0=mapChart.convertFromPixel({geoIndex:0},px0);
    (el._h.wheel||[])[0]?.({clientX:150,clientY:200,deltaY:-100,preventDefault(){}});
    var G1=mapChart.convertFromPixel({geoIndex:0},px0);
    check('缩放后光标地理点不跳变 (Δ<1e-6)',function(){if(Math.abs(G1[0]-G0[0])>1e-6||Math.abs(G1[1]-G0[1])>1e-6)throw new Error('G0='+G0.map(function(x){return x.toFixed(4)})+' G1='+G1.map(function(x){return x.toFixed(4)}));});
    check('zoom 增量平滑 (2→'+(2*1.12).toFixed(2)+')',function(){var z=mapChart.getOption().geo[0].zoom;if(Math.abs(z-2*1.12)>1e-6)throw new Error('z='+z);});
    // (2) v2 纯像素增量拖拽
    var cB=mapChart.getOption().geo[0].center.slice();
    var dn=(el._h.mousedown||[])[0];if(!dn)throw new Error('未绑定 mousedown');
    dn({clientX:400,clientY:280,button:0});
    if(docL.mousemove)docL.mousemove.forEach(function(fn){fn({clientX:480,clientY:320});});
    var cA=mapChart.getOption().geo[0].center;
    check('拖拽后 center 已更新',function(){if(cA[0]===cB[0]&&cA[1]===cB[1])throw new Error('center 未变');});
    // 数值验证（桩投影与真实ECharts有模型差异，仅验方向+量级）
    check('拖拽方向跟手 (右下→lng↓ lat↑)',function(){var dx=cA[0]-cB[0],dy=cA[1]-cB[1];if(!(dx<0&&dy>0))throw new Error('dx='+dx.toFixed(4)+' dy='+dy.toFixed(4));});
    check('拖拽量级合理 (|lngΔ|>5°且|latΔ|>2°)',function(){var dx=cA[0]-cB[0],dy=cA[1]-cB[1];if(Math.abs(dx)<5||Math.abs(dy)<2)throw new Error('量级太小 dx='+dx+' dy='+dy);});
    if(docL.mouseup)docL.mouseup.forEach(function(fn){fn({});});
    // (3)
    check('renderMap×2 不丢 series',function(){renderMap();renderMap();var s=mapChart.getOption().series;if(!s||s.length<2)throw new Error('丢失');});
    // (4)
    (mapChart._h.click||[])[0]?.({seriesType:'effectScatter',name:'美国'});
    check('click 节点不抛',function(){});
    console.log('\\n世界 v2 测试: '+pass+' 通过, '+fail+' 失败'+(fail>0?' ❌':' ✅'));
    if(fail>0) throw new Error('failed');
  })()
  `;
  try { vm.runInContext(test, sandbox); }
  catch(e){ console.log('测试异常:', e.message); }
})();
