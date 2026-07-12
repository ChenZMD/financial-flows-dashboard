/* 增强交互测试：用更真实的 echarts/DOM 桩，真正绑定并派发中国地图的
 * click / dblclick / wheel / georoam / 指标切换 事件，验证 handler 不会抛错、
 * 且能正确触发视图状态更新。重点排查"交互整体失效"根因。 */
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('global-financial-flows.html', 'utf8');
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const blocks = [];
let m;
while ((m = re.exec(html))) blocks.push(m[1]);
console.log('内联脚本块数:', blocks.length);

// ---- DOM 桩（按 id 缓存稳定元素）----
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
    querySelector(){ return mkEl('div'); },
    querySelectorAll(){ const a=[]; a.forEach=Array.prototype.forEach; return a; },
    closest(){ return mkEl('div'); },
    getBoundingClientRect(){ return {width:560,height:560,top:0,left:0}; },
    getContext(){ return new Proxy({}, { get(){ return ()=>({}); } }); },
    focus(){}, blur(){},
  };
  Object.defineProperty(el, 'innerHTML', { get(){return this._html;}, set(v){this._html=v;} });
  return el;
}
const document = {
  body: mkEl('body'), documentElement: mkEl('html'),
  querySelector(sel){ if(sel.startsWith('#')){ const id=sel.slice(1); if(!elCache[id]) elCache[id]=mkEl('div',id); return elCache[id]; } return mkEl('div'); },
  getElementById(id){ if(!elCache[id]) elCache[id]=mkEl('div',id); return elCache[id]; },
  querySelectorAll(){ const a=[]; a.forEach=Array.prototype.forEach; return a; },
  createElement(t){ return mkEl(t); },
  addEventListener(){},
};

// ---- echarts 桩（真实存储 handler + 模拟 option 合并）----
const maps = {};
const chartCalls = { setOption: 0, registerMap: [] };
function makeChart(dom){
  const ch = {
    _opt: null, _h: {}, _dom: dom, _disposed: false,
    on(ev, cb){ (this._h[ev]=this._h[ev]||[]).push(cb); },
    off(){},
    setOption(o, notMerge){
      chartCalls.setOption++;
      if(notMerge || !this._opt){ this._opt = JSON.parse(JSON.stringify(o)); }
      else {
        const base = this._opt;
        for(const k in o){ if(k==='series'){ base.series = (o.series||[]).map(s=>JSON.parse(JSON.stringify(s))); } else if(k==='geo'){ base.geo = (o.geo||[]).map(s=>JSON.parse(JSON.stringify(s))); } else base[k]=o[k]; }
      }
    },
    getOption(){ return this._opt || {}; },
    showLoading(){}, hideLoading(){},
    dispatchAction(){}, resize(){},
    dispose(){ this._disposed=true; },
    isDisposed(){ return !!this._disposed; },
    getDom(){ return this._dom; },
    convertFromPixel(loc, px){ return [px[0]/10 - 20, px[1]/10 - 20]; }, // 伪地理坐标
    convertToPixel(){ return [0,0]; },
  };
  return ch;
}
const echarts = {
  version: '5.4.3-mock',
  init(dom){ return makeChart(dom); },
  registerMap(name, geo){ maps[name]=geo; chartCalls.registerMap.push(name); },
  getMap(name){ return maps[name] ? { geoJSON: maps[name] } : undefined; },
};

const store = {};
const sandbox = {};
sandbox.window = sandbox;
sandbox.document = document;
sandbox.echarts = echarts;
sandbox.localStorage = { getItem:k=>k in store?store[k]:null, setItem:(k,v)=>{store[k]=String(v);}, removeItem:k=>{delete store[k];} };
sandbox.fetch = () => Promise.reject(new Error('offline-mock'));
sandbox.setInterval = () => 0;
sandbox.requestAnimationFrame = () => 0;
sandbox.setTimeout = () => 0;
sandbox.clearTimeout = () => {};
sandbox.console = console;
sandbox.Date = Date; sandbox.Math = Math; sandbox.JSON = JSON;
sandbox.Object = Object; sandbox.Array = Array; sandbox.Promise = Promise;
sandbox.String = String; sandbox.Number = Number; sandbox.isNaN = isNaN;
sandbox.parseFloat = parseFloat; sandbox.parseInt = parseInt;
sandbox.MutationObserver = class { constructor(cb){this.cb=cb;} observe(){} disconnect(){} };
sandbox.addEventListener = () => {};
sandbox.location = { href: 'file:///test.html' };

vm.createContext(sandbox);
vm.runInContext(blocks[1], sandbox, { filename: 'geo-inline.js' });
vm.runInContext(blocks[2], sandbox, { filename: 'main.js' });

// 触发 DOMContentLoaded
(async () => {
  let pass = 0, fail = 0;
  const check = (name, fn) => {
    try { fn(); console.log('  ✅', name); pass++; }
    catch(e){ console.log('  ❌', name, '→', e.message); fail++; }
  };
  const cb = sandbox.addEventListener; // 上一行已覆盖，实际用 winListeners
  // 重新抓取真正的 DOMContentLoaded（上面 sandbox.addEventListener 是空，需从原 diag 逻辑）
  // 这里直接用：主脚本已注册到 window.addEventListener；本 harness 未捕获，改为直接调用 cnInit 链路
  // 由于 sandbox.addEventListener=()=>{} 吞掉了监听，改为手动触发：
  try {
    // 手动执行初始化链（与 DOMContentLoaded 内一致）
    vm.runInContext('renderSrcTable(); initParticles();', sandbox);
    await vm.runInContext('(async()=>{ fxChart=echarts.init(document.getElementById("fx")); skChart=echarts.init(document.getElementById("sankey")); await initMap(); cnInit(); })()', sandbox);
  } catch(e){ console.log('初始化抛错:', e.message, e.stack.split('\n').slice(0,4).join('\n')); }

  const cnChart = vm.runInContext('cnChart', sandbox);
  const mapChart = vm.runInContext('mapChart', sandbox);
  console.log('cnChart 存在:', !!cnChart, '| handlers:', cnChart? Object.keys(cnChart._h):'-');
  console.log('mapChart 存在:', !!mapChart, '| handlers:', mapChart? Object.keys(mapChart._h):'-');

  console.log('\n— 中国地图交互链路 —');
  if(cnChart){
    check('click 广东省 → 应触发 cnSelect/cnShowProvince', ()=>{
      const h = cnChart._h.click[0];
      h({ name:'广东省' });
      const body = document.getElementById('cnSideBody').innerHTML;
      if(!body || body.length<10) throw new Error('侧栏未更新: '+JSON.stringify(body).slice(0,40));
    });
    check('click 台湾省 → 合规名称不应抛错', ()=>{ cnChart._h.click[0]({ name:'台湾省' }); });
    check('dblclick 广东省 → 应触发 cnDrill(fetch 失败走 catch 不抛)', ()=>{
      const h = cnChart._h.dblclick[0];
      h({ name:'广东省' });
    });
    check('georoam 拖拽 → onCnRoam 读取 getOption 不抛', ()=>{
      const h = cnChart._h.georoam[0];
      h({ componentType:'series' });
    });
    check('wheel 滚轮缩放 → zoomCnAt 不抛 + 写入 zoom', ()=>{
      const el = cnChart.getDom();
      const wh = (el._h.wheel||[])[0];
      if(!wh) throw new Error('未绑定 wheel 监听');
      wh({ clientX:200, clientY:200, deltaY:-100, preventDefault(){} });
      const z = vm.runInContext('cnMAP_STATE.zoom', sandbox);
      if(z==null) throw new Error('cnMAP_STATE.zoom 未更新');
    });
    check('touchmove 双指捏合 → 不抛', ()=>{
      const el = cnChart.getDom();
      const ts = (el._h.touchstart||[]);
      const tm = (el._h.touchmove||[])[0];
      if(!tm) throw new Error('未绑定 touchmove');
      ts[0]({ changedTouches:[{identifier:1,clientX:100,clientY:100},{identifier:2,clientX:200,clientY:200}] });
      tm({ changedTouches:[{identifier:1,clientX:110,clientY:110},{identifier:2,clientX:210,clientY:210}], preventDefault(){} });
      tm({ changedTouches:[{identifier:1,clientX:120,clientY:120},{identifier:2,clientX:230,clientY:230}], preventDefault(){} });
    });
  }
  console.log('\n— 世界地图交互链路 —');
  if(mapChart){
    check('world click 节点 → onMapClick 不抛', ()=>{ mapChart._h.click[0]({ seriesType:'effectScatter', name:'美国' }); });
    check('world georoam → onWorldRoam 不抛', ()=>{ mapChart._h.georoam[0]({ componentType:'geo' }); });
    check('world wheel 缩放 → zoomWorldAt 不抛', ()=>{
      const el = mapChart.getDom();
      const wh = (el._h.wheel||[])[0];
      if(!wh) throw new Error('未绑定 wheel');
      wh({ clientX:150, clientY:150, deltaY:-100, preventDefault(){} });
    });
  }

  console.log(`\n结论: 交互 handler 通过 ${pass} 项, 失败 ${fail} 项`);
  if(fail===0) console.log('✅ 所有交互 handler 均正常触发、无抛错 → 浏览器中交互应可用');
})();
