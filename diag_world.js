/* 世界地图交互几何验证：用线性投影桩真实模拟 ECharts 的 geo 坐标转换，
 * 验证 (1) 以光标为中心缩放后光标处地理点不跳变 (2) 拖拽中心平滑跟随且方向跟手
 * (3) 增量渲染( replaceMerge series )两次不丢失 series、不抛错。 */
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('global-financial-flows.html', 'utf8');
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const blocks = []; let m;
while ((m = re.exec(html))) blocks.push(m[1]);

// ---- DOM 桩（按 id 缓存 + 稳定事件存储）----
const elCache = {};
function mkEl(tag, id) {
  const el = {
    id: id || '', tagName: (tag || 'div').toUpperCase(),
    _html: '', textContent: '', value: '', disabled: false,
    style: {}, dataset: {}, isConnected: true, firstChild: null, parentNode: null,
    children: [], _h: {},
    classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);}, toggle(c){this._s.has(c)?this._s.delete(c):this._s.add(c);} },
    addEventListener(ev, cb){ (this._h[ev]=this._h[ev]||[]).push(cb); },
    removeEventListener(){},
    appendChild(c){ this.children.push(c); c.parentNode=this; return c; },
    insertBefore(c){ this.children.unshift(c); c.parentNode=this; return c; },
    removeChild(c){ return c; }, remove(){},
    querySelector(){ return mkEl('div'); }, querySelectorAll(){ const a=[]; a.forEach=Array.prototype.forEach; return a; },
    closest(){ return mkEl('div'); },
    getBoundingClientRect(){ return {width:560,height:560,top:0,left:0}; },
    getContext(){ return new Proxy({}, { get(){ return ()=>({}); } }); },
    focus(){}, blur(){},
  };
  Object.defineProperty(el, 'innerHTML', { get(){return this._html;}, set(v){this._html=v;} });
  return el;
}
const document = {
  body: mkEl('body'), documentElement: mkEl('html'), _h: {},
  querySelector(sel){ if(sel.startsWith('#')){ const id=sel.slice(1); if(!elCache[id]) elCache[id]=mkEl('div',id); return elCache[id]; } return mkEl('div'); },
  getElementById(id){ if(!elCache[id]) elCache[id]=mkEl('div',id); return elCache[id]; },
  querySelectorAll(){ const a=[]; a.forEach=Array.prototype.forEach; return a; },
  createElement(t){ return mkEl(t); },
  addEventListener(ev, cb){ (this._h[ev]=this._h[ev]||[]).push(cb); },
  removeEventListener(ev, cb){ if(this._h[ev]){ const i=this._h[ev].indexOf(cb); if(i>=0) this._h[ev].splice(i,1); } },
};

// ---- echarts 桩（线性投影 + 增量 geo 合并 + 记录 series）----
const maps = {};
const clone = o => JSON.parse(JSON.stringify(o));
function makeChart(dom){
  const ch = {
    _opt: null, _dom: dom, _disposed:false, _h:{},
    on(ev, cb){ (this._h[ev]=this._h[ev]||[]).push(cb); }, off(){}, showLoading(){}, hideLoading(){}, resize(){}, dispatchAction(){},
    dispose(){ this._disposed=true; }, isDisposed(){ return !!this._disposed; },
    getDom(){ return this._dom; },
    setOption(o, notMerge, opts){
      if(notMerge || !this._opt){ this._opt = clone(o); }
      else {
        const base=this._opt;
        for(const k in o){
          if(k==='series'){ base.series = (opts && opts.replaceMerge && opts.replaceMerge.includes('series')) ? clone(o.series) : (o.series||[]).map(clone); }
          else if(k==='geo'){ const g=o.geo; if(!base.geo) base.geo = Array.isArray(g)? g.map(clone) : [clone(g)]; else { if(Array.isArray(g)){ g.forEach((gg,i)=>{ base.geo[i]=Object.assign({}, base.geo[i]||{}, clone(gg)); }); } else { base.geo[0]=Object.assign({}, base.geo[0]||{}, clone(g)); } } }
          else base[k]=o[k];
        }
      }
    },
    getOption(){ return this._opt||{}; },
    // 线性投影：像素 = 280 + (geo-center)*zoom*K, 纬度反转(北在上)
    convertFromPixel(loc, px){ const g=this._opt&&this._opt.geo&&this._opt.geo[0]; const zoom=(g&&g.zoom)||1, c=(g&&g.center)||[0,0]; const K=2; return [ c[0]+(px[0]-280)/(zoom*K), c[1]-(px[1]-280)/(zoom*K) ]; },
    convertToPixel(loc, geo){ const g=this._opt&&this._opt.geo&&this._opt.geo[0]; const zoom=(g&&g.zoom)||1, c=(g&&g.center)||[0,0]; const K=2; return [ 280+(geo[0]-c[0])*zoom*K, 280-(geo[1]-c[1])*zoom*K ]; },
  };
  return ch;
}
const echarts = {
  version:'5.4.3-mock',
  init(dom){ return makeChart(dom); },
  registerMap(name, geo){ maps[name]=geo; },
  getMap(name){ return maps[name] ? { geoJSON: maps[name] } : undefined; },
};

const store = {};
const sandbox = {};
sandbox.window = sandbox; sandbox.document = document; sandbox.echarts = echarts;
sandbox.localStorage = { getItem:k=>k in store?store[k]:null, setItem:(k,v)=>{store[k]=String(v);}, removeItem:k=>{delete store[k];} };
sandbox.fetch = () => Promise.reject(new Error('offline-mock'));
sandbox.setInterval=()=>0; sandbox.requestAnimationFrame=()=>0; sandbox.setTimeout=()=>0; sandbox.clearTimeout=()=>{};
sandbox.console=console; sandbox.Date=Date; sandbox.Math=Math; sandbox.JSON=JSON;
sandbox.Object=Object; sandbox.Array=Array; sandbox.Promise=Promise; sandbox.String=String; sandbox.Number=Number; sandbox.isNaN=isNaN;
sandbox.parseFloat=parseFloat; sandbox.parseInt=parseInt;
sandbox.MutationObserver=class{ constructor(cb){this.cb=cb;} observe(){} disconnect(){} };
const winListeners={};
sandbox.addEventListener=(ev,cb)=>{ winListeners[ev]=cb; };
sandbox.location={ href:'file:///test.html' };

vm.createContext(sandbox);
vm.runInContext(blocks[1], sandbox, { filename:'geo-inline.js' });
vm.runInContext(blocks[2], sandbox, { filename:'main.js' });

(async () => {
  const cb = winListeners['DOMContentLoaded'];
  if(!cb){ console.log('❌ 未注册 DOMContentLoaded'); return; }
  try { await cb(); } catch(e){ console.log('❌ DOMContentLoaded 抛错:', e.message); return; }
  console.log('✅ DOMContentLoaded 完成，世界地图已初始化');

  const testCode = `
  (function(){
    let pass=0, fail=0;
    const check=(n,fn)=>{ try{ fn(); console.log('  ✅',n); pass++; }catch(e){ console.log('  ❌',n,'→',e.message); fail++; } };
    const el = mapChart.getDom();
    // 设初始缩放/平移
    mapChart.setOption({geo:[{zoom:2,center:[-30,20]}]}, false);
    // (1) 以光标为中心缩放：缩放后光标处地理点应不跳变
    const px0=[150,200];
    const G0 = mapChart.convertFromPixel({geoIndex:0}, px0);
    const wh = (el._h.wheel||[])[0]; if(!wh) throw new Error('未绑定 wheel');
    wh({clientX:150, clientY:200, deltaY:-100, preventDefault(){}});  // 放大 1.12x
    const G1 = mapChart.convertFromPixel({geoIndex:0}, px0);
    check('缩放后光标地理点不跳变 (Δ<1e-6)', ()=>{ if(Math.abs(G1[0]-G0[0])>1e-6 || Math.abs(G1[1]-G0[1])>1e-6) throw new Error('G0='+G0.map(x=>x.toFixed(3))+' G1='+G1.map(x=>x.toFixed(3))); });
    const z = mapChart.getOption().geo[0].zoom;
    check('缩放增量平滑 (zoom=2→'+(2*1.12).toFixed(2)+')', ()=>{ if(Math.abs(z-2*1.12)>1e-6) throw new Error('zoom='+z); });
    // (2) 拖拽：中心平滑跟随且方向跟手
    const cBefore = mapChart.getOption().geo[0].center.slice();
    const dn = (el._h.mousedown||[])[0]; if(!dn) throw new Error('未绑定 mousedown');
    dn({clientX:280, clientY:280});
    (document._h.mousemove||[]).forEach(fn=>fn({clientX:330, clientY:310})); // 向右下拖
    const cAfter = mapChart.getOption().geo[0].center;
    check('拖拽后 center 已更新', ()=>{ if(cAfter[0]===cBefore[0]&&cAfter[1]===cBefore[1]) throw new Error('center 未变'); });
    check('拖拽方向跟手 (右下拖→中心左上移 lng↓ lat↑)', ()=>{ const dx=cAfter[0]-cBefore[0], dy=cAfter[1]-cBefore[1]; if(!(dx<0 && dy>0)) throw new Error('dx='+dx.toFixed(2)+' dy='+dy.toFixed(2)); });
    (document._h.mouseup||[]).forEach(fn=>fn({}));
    // (3) 增量渲染两次不丢 series
    check('renderMap 增量两次不抛/不丢 series', ()=>{ renderMap(); renderMap(); const s=mapChart.getOption().series; if(!s||s.length<2) throw new Error('series 丢失'); });
    // (4) 点击节点不抛
    const cl = (mapChart._h.click||[])[0]; if(!cl) throw new Error('未绑定 click');
    check('世界 click 节点 → onMapClick 不抛', ()=>{ cl({seriesType:'effectScatter', name:'美国'}); });
    console.log('\\n世界几何测试结论: '+pass+' 通过, '+fail+' 失败'+(fail>0?' ❌':' ✅'));
    if(fail>0) throw new Error('world geometry failed');
  })();
  `;
  try { vm.runInContext(testCode, sandbox); }
  catch(e){ console.log('测试异常:', e.message); }
})();
