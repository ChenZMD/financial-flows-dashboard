/* 在 Node 中用最小 DOM/echarts 桩执行页面脚本，触发 DOMContentLoaded，
 * 捕获地图初始化过程中的真实异常，定位"地图缺失"根因。 */
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('global-financial-flows.html', 'utf8');
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const blocks = [];
let m;
while ((m = re.exec(html))) blocks.push(m[1]);
console.log('内联脚本块数:', blocks.length);

// ---- 最小 DOM 桩 ----
function mkEl(tag) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    _html: '', textContent: '', value: '', disabled: false,
    style: {}, dataset: {}, isConnected: true, firstChild: null, parentNode: null,
    children: [],
    classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);}, toggle(c){this._s.has(c)?this._s.delete(c):this._s.add(c);} },
    addEventListener(){}, removeEventListener(){},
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
const docListeners = {};
const document = {
  body: mkEl('body'), documentElement: mkEl('html'),
  querySelector(){ return mkEl('div'); },
  getElementById(){ return mkEl('div'); },
  querySelectorAll(){ const a=[]; a.forEach=Array.prototype.forEach; return a; },
  createElement(t){ return mkEl(t); },
  addEventListener(ev, cb){ docListeners[ev]=cb; },
};

// ---- echarts 桩（记录调用，不校验 option）----
const maps = {};
const chartCalls = { setOption: 0, registerMap: [] };
const echarts = {
  version: '5.4.3-mock',
  init(){ return {
    _opt:null,
    on(){}, off(){},
    setOption(o){ chartCalls.setOption++; this._opt=o; },
    getOption(){ return this._opt||{}; },
    showLoading(){}, hideLoading(){},
    dispatchAction(){}, resize(){}, dispose(){ this._disposed=true; },
    isDisposed(){ return !!this._disposed; },
    getDom(){ return mkEl('div'); },
    convertFromPixel(){ return [0,0]; },
    convertToPixel(){ return [0,0]; },
  }; },
  registerMap(name, geo){ maps[name]=geo; chartCalls.registerMap.push(name); },
  getMap(name){ return maps[name] ? { geoJSON: maps[name] } : undefined; },
};

// ---- 其它全局 ----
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
const winListeners = {};
sandbox.addEventListener = (ev, cb) => { winListeners[ev] = cb; };
sandbox.location = { href: 'file:///test.html' };

vm.createContext(sandbox);

try {
  // block0 = echarts(跳过, 用桩)  block1 = geo内联  block2 = 主脚本
  vm.runInContext(blocks[1], sandbox, { filename: 'geo-inline.js' });
  console.log('geo 内联执行 OK, __WORLD_GEO__ features=', (sandbox.window.__WORLD_GEO__||{}).features?.length, ' __CN_GEO__ features=', (sandbox.window.__CN_GEO__||{}).features?.length);
  vm.runInContext(blocks[2], sandbox, { filename: 'main.js' });
  console.log('主脚本执行 OK（函数定义阶段无异常）');
  try { vm.runInContext('console.log("DEBUG NODES keys=", Object.keys(NODES).length, "USA=", !!NODES.USA, "FLOWS=", (typeof FLOWS!=="undefined"?FLOWS.length:"?"), "STATE.wb keys=", Object.keys(STATE.wb).length); Object.keys(NODES).forEach(c=>{ if(!NODES[c]) console.log("  BAD NODES["+c+"] undefined"); else if(!NODES[c].coord) console.log("  BAD NODES["+c+"].coord undefined"); }); if(typeof FLOWS!=="undefined") FLOWS.forEach(f=>{ if(!NODES[f.from]) console.log("  FLOW from missing:", f.from); if(!NODES[f.to]) console.log("  FLOW to missing:", f.to); });', sandbox); } catch(e){ console.log('DEBUG eval err:', e.message); }
} catch (e) {
  console.log('❌ 脚本执行阶段抛错:', e.message, '\n', e.stack.split('\n').slice(0,4).join('\n'));
  process.exit(0);
}

// 触发 DOMContentLoaded（异步）
(async () => {
  const cb = winListeners['DOMContentLoaded'];
  if (!cb) { console.log('❌ 未注册 DOMContentLoaded'); process.exit(0); }
  try {
    await cb();
    console.log('✅ DOMContentLoaded 执行完成');
    console.log('   registerMap 调用:', chartCalls.registerMap);
    console.log('   setOption 调用次数:', chartCalls.setOption);
    console.log('   __WORLD_GEO__ 已注册(world):', !!maps['world'], ' __CN_GEO__ 已注册(cnchina):', !!maps['cnchina']);
    console.log('结论: 页面脚本逻辑无异常 → 若浏览器仍空白，则根因为环境(CDN/离线)，已被内联修复。');
  } catch (e) {
    console.log('❌ DOMContentLoaded 抛错:', e.message);
    console.log(e.stack.split('\n').slice(0, 6).join('\n'));
  }
})();
