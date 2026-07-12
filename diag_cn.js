/* 中国地图专项诊断：用真实内联 echarts + 真实内联 GeoJSON 跑 cnInit 全链路，
 * 捕获每一个可能抛错的环节，精确定位"地图缺失"根因。 */
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('global-financial-flows.html', 'utf8');
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const blocks = []; let m;
while ((m = re.exec(html))) blocks.push(m[1]);
console.log(`脚本块: ${blocks.length} 个`);
console.log(`Block0 (echarts): ${blocks[0].length.toLocaleString()} chars`);
console.log(`Block1 (geo): ${blocks[1].length.toLocaleString()} chars`);
console.log(`Block2 (main): ${blocks[2].length.toLocaleString()} chars`);

// ---- 完整 DOM 桩（含 #cnMap 容器） ----
const elCache = {};
function mkEl(tag, id) {
  const el = {
    id: id||'', tagName: (tag||'div').toUpperCase(),
    _html:'', textContent:'', value:'', disabled:false,
    style:{}, dataset:{}, isConnected:true,
    children:[], _h:{},
    classList:{ _s:new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);}, toggle(c){this._s.has(c)?this._s.delete(c):this._s.add(c);} },
    addEventListener(ev,cb){ (this._h[ev]=this._h[ev]||[]).push(cb); },
    removeEventListener(ev,cb){ if(this._h[ev]){ const i=this._h[ev].indexOf(cb); if(i>=0) this._h[ev].splice(i,1); } },
    appendChild(c){ this.children.push(c); c.parentNode=this; return c; },
    insertBefore(c){ this.children.unshift(c); c.parentNode=this; return c; },
    removeChild(c){ return c; }, remove(){},
    querySelector(sel){ 
      if(sel==='#cnMap' || sel==='#cnSearch' || sel==='#cnSuggest' || sel==='#cnBack' || 
         sel==='#cnKpiGdp' || sel==='#cnKpiDep' || sel==='#cnSideTitle' || sel==='#cnSidePh' ||
         sel==='#cnSideBody' || sel==='#cnCrumb' || sel==='#cnColorLegend' || sel==='#cnMetricSeg' ||
         sel==='#cnLegend' || sel==='#fx' || sel==='#sankey' || sel==='#map'){
        const sid=(sel.match(/^#(.+)/)||[])[1];
        if(!elCache[sid]) elCache[sid]=mkEl('div',sid);
        return elCache[sid];
      }
      // querySelectorAll fallback
      if(sel.startsWith('#')){ const sid=sel.slice(1); if(elCache[sid]) return elCache[sid]; }
      return mkEl('div');
    },
    querySelectorAll(sel){
      const a=[];
      if(sel==='#cnMetricSeg button' && elCache['cnMetricSeg']){
        ['gdp','deposit','fin'].forEach(k=>{ const b=mkEl('button'); b.dataset={m:k}; b.classList={_s:new Set(),has(){return false;}}; if(k==='gdp') b.classList._s.add('active'); a.push(b); });
      }
      else if(sel.includes('.search') && elCache['cnSuggest']) a.push(elCache['cnSuggest']);
      a.forEach=Array.prototype.forEach;
      return a;
    },
    closest(){ return mkEl('div'); },
    getBoundingClientRect(){ return {width:800,height:560,top:100,left:50}; },
    getContext(){ return new Proxy({}, { get(){ return ()=>{}; } }); },
    focus(){}, blur(){},
  };
  Object.defineProperty(el, 'innerHTML', { get(){return this._html;}, set(v){this._html=v;} });
  return el;
}

// 预建中国地图 DOM 树结构（模拟真实 HTML）
const body = mkEl('body');
const docEl = mkEl('html');

// 创建 .cn-mapwrap > .panel 结构
const cnSection = mkEl('section');
const cnMapwrap = mkEl('div'); cnMapwrap.className='mapwrap';
const cnPanel = mkEl('div'); cnPanel.className='panel';
const cnMapDiv = mkEl('div','cnMap');  // #cnMap
const cnTools = mkEl('div'); cnTools.className='map-tools';
const cnCrumb = mkEl('div'); cnCrumb.id='cnCrumb'; cnCrumb.textContent='当前层级：<b>全国</b>';
const cnBack = mkEl('button'); cnBack.id='cnBack'; cnBack.style.display='none';
const cnMetricSeg = mkEl('div'); cnMetricSeg.id='cnMetricSeg';
['gdp','deposit','fin'].forEach((m,i)=>{
  const btn=mkEl('button'); btn.dataset={m:m}; if(i===0) btn.classList._s.add('active'); btn.textContent=['GDP 总量','存款余额','金融中心指数'][i]; cnMetricSeg.appendChild(btn);
});
const searchBox = mkEl('div'); searchBox.className='search';
const searchInput = mkEl('input'); searchInput.id='cnSearch'; searchInput.placeholder='搜索省 / 市';
const suggestDiv = mkEl('div'); suggestDiv.id='cnSuggest'; suggestDiv.style.display='none';
searchBox.appendChild(searchInput); searchBox.appendChild(suggestDiv);
cnTools.appendChild(cnCrumb); cnTools.appendChild(cnBack);
const spacer=mkEl('div'); spacer.style.flex=1; cnTools.appendChild(spacer);
cnTools.appendChild(cnMetricSeg); cnTools.appendChild(searchBox);
cnPanel.appendChild(cnTools);
cnPanel.appendChild(cnMapDiv);
const legend=mkEl('div'); legend.id='cnLegend'; cnPanel.appendChild(legend);
const colorLegend=mkEl('div'); colorLegend.id='cnColorLegend'; colorLegend.style.display='none'; cnPanel.appendChild(colorLegend);
cnMapwrap.appendChild(cnPanel);

const infoPanel = mkEl('div'); infoPanel.className='infopanel'; infoPanel.id='cnInfoPanel';
infoPanel.innerHTML='<h3>全国概览</h3><div class="cn-note">点击地图省份查看区域金融画像</div><div id="cnSideBody"></div>';
cnMapwrap.appendChild(infoPanel);
cnSection.appendChild(cnMapwrap);
body.appendChild(cnSection);

// KPI containers
const kpiRow = mkEl('div');
const kpiGdp = mkEl('div'); kpiGdp.id='cnKpiGdp'; kpiGdp.innerHTML='—';
const kpiDep = mkEl('div'); kpiDep.id='cnKpiDep'; kpiDep.innerHTML='—';
kpiRow.appendChild(kpiGdp); kpiRow.appendChild(kpiDep);
body.insertBefore(kpiRow, cnSection);

// 世界地图容器
const worldMapDiv = mkEl('div','map'); 
body.insertBefore(worldMapDiv, cnSection);

// 其他图表容器
body.appendChild(mkEl('div','fx'));
body.appendChild(mkEl('div','sankey'));

const document = {
  body: body, documentElement: docEl, _h:{},
  querySelector(sel){ 
    if(sel.startsWith('#')){ const sid=sel.slice(1); if(!elCache[sid]&&sid==='cnMap') return cnMapDiv; if(elCache[sid]) return elCache[sid]; }
    return mkEl('div'); 
  },
  getElementById(id){
    if(id==='cnMap') return cnMapDiv;
    if(id==='map') return worldMapDiv;
    if(!elCache[id]) elCache[id]=mkEl('div',id);
    return elCache[id];
  },
  querySelectorAll(){ const a=[]; a.forEach=Array.prototype.forEach; return a; },
  createElement(t){ return mkEl(t); },
  addEventListener(ev,cb){ (this._h[ev]=this._h[ev]||[]).push(cb); },
  removeEventListener(ev,cb){ if(this._h[ev]){ const i=this._h[ev].indexOf(cb); if(i>=0) this._h[ev].splice(i,1); } },
};

// ---- 运行环境 ----
const store = {};
const sandbox = {};
sandbox.window = sandbox; sandbox.document = document; 
sandbox.localStorage = { getItem:k=>k in store?store[k]:null, setItem:(k,v)=>{store[k]=String(v);}, removeItem:k=>{delete store[k];} };
sandbox.fetch = () => Promise.reject(new Error('offline-mock'));
sandbox.setInterval=()=>{const id=tid;tid++;return id;}; sandbox.requestAnimationFrame=()=>0; 
let tid=1; sandbox.setTimeout=(fn)=>{const id=tid;tid++;return id;}; sandbox.clearTimeout=()=>{}; sandbox.clearInterval=()=>{};
sandbox.console=console; sandbox.Date=Date; sandbox.Math=Math; sandbox.JSON=JSON;
sandbox.Object=Object; sandbox.Array=Array; sandbox.Promise=Promise; sandbox.String=String;
sandbox.Number=Number; sandbox.isNaN=isNaN; sandbox.parseFloat=parseFloat; sandbox.parseInt=parseInt;
sandbox.MutationObserver=class{ constructor(cb){this.cb=cb;} observe(){} disconnect(){} };
const WL={};
sandbox.addEventListener=(ev,cb)=>{WL[ev]=cb;};
sandbox.location={ href:'file:///test.html' };

vm.createContext(sandbox);

// 执行 Block 0 (echarts library)
try { vm.runInContext(blocks[0], sandbox, { filename:'echarts.js' }); console.log('✅ echarts 加载成功'); } catch(e){ console.error('❌ echarts 加载失败:', e.message); process.exit(1); }

// 执行 Block 1 (Geo data)
try { vm.runInContext(blocks[1], sandbox, { filename:'geo-inline.js' }); 
  console.log('✅ Geo 数据加载成功');
  console.log('  __WORLD_GEO__ type=', typeof sandbox.window.__WORLD_GEO__, 'len=', sandbox.window.__WORLD_GEO__ ? (typeof sandbox.window.__WORLD_GEO__==='string' ? sandbox.window.__WORLD_GEO__.length : Object.keys(sandbox.window.__WORLD_GEO__).length) : 'null');
  console.log('  __CN_GEO__ type=', typeof sandbox.window.__CN_GEO__, 'len=', sandbox.window.__CN_GEO__ ? (typeof sandbox.window.__CN_GEO__==='string' ? sandbox.window.__CN_GEO__.length : Object.keys(sandbox.window.__CN_GEO__).length) : 'null');
} catch(e){ console.error('❌ Geo 数据加载失败:', e.message); process.exit(1); }

// 执行 Block 2 (main app logic)
try { vm.runInContext(blocks[2], sandbox, { filename:'main.js' }); console.log('✅ 主逻辑加载成功'); } catch(e){ console.error('❌ 主逻辑加载失败:', e.message); process.exit(1); }

// ---- 执行 DOMContentLoaded → 触发 initMap + cnInit ----
// Hook console.log to capture MapKeeper / cnInit messages
const origLog = console.log;
const logCapture = [];
console.log = (...args) => { const msg = args.join(' '); logCapture.push(msg); origLog.apply(console, args); };

(async()=>{
  const cb = WL['DOMContentLoaded'];
  if(!cb){ console.log('❌ 未注册 DOMContentLoaded'); return; }
  
  // Wrap cnInit to trace its async execution
  const origCnInit = sandbox.cnInit;
  if(typeof origCnInit === 'function'){
    sandbox.cnInit = function(){
      origLog('📍 [trace] cnInit() 开始执行...');
      const result = origCnInit.apply(this, arguments);
      // Check if result is a Promise (it should be - returns from fetch/then chain)
      if(result && typeof result.then === 'function'){
        result.then(()=>{
          origLog('✅ [trace] cnInit Promise resolved!');
          origLog('   cnLoaded='+sandbox.cnLoaded+', cnChart exists='+(!!sandbox.cnChart));
          if(sandbox.cnChart && !sandbox.cnChart.isDisposed()){
            try{
              const opt = sandbox.cnChart.getOption();
              origLog('   series数量='+(opt?.series?.length||0));
            }catch(e){origLog('   getOption err:'+e.message);}
          }
        }).catch(e=>{
          origLog('❌ [trace] cnInit Promise REJECTED:', e.message);
        });
      }
      return result;
    };
  }
  
  try {
    await cb();
    console.log('✅ DOMContentLoaded 完成');
  } catch(e){
    console.log('❌ DOMContentLoaded 抛错:', e.message);
    // 即使崩溃也打印当前状态
    console.log('\n=== 崩溃后状态快照 ===');
    console.log('cnLoaded:', sandbox.cnLoaded);
    console.log('cnChart 存在:', !!sandbox.cnChart, sandbox.cnChart && !sandbox.cnChart.isDisposed() ? '(未dispose)' : '(null或disposed)');
    console.log('cnLevel:', sandbox.cnLevel);
    
    // 检查 echarts registerMap
    if(sandbox.echarts?.getMap){
      console.log('\necharts.registerMap 注册情况:');
      ['world','cnchina'].forEach(name => {
        const m = sandbox.echarts.getMap(name);
        console.log('  '+':'+m ? ('OK, features='+(m.geoJSON?.features?.length||'?')) : 'MISSING!');
      });
    }
    
    // 打印关键日志
    console.log('\n--- 关键日志（最近20条） ---');
    logCapture.slice(-20).forEach(l=>origLog('  '+l));
    return;
  }

  // 检查关键状态
  console.log('\n=== 中国地图状态检查 ===');
  console.log('cnLoaded:', sandbox.cnLoaded);
  console.log('cnChart 存在:', !!sandbox.cnChart);
  console.log('cnLevel:', sandbox.cnLevel);
  console.log('cnProvFeatures 数量:', Array.isArray(sandbox.cnProvFeatures)?sandbox.cnProvFeatures.length:'N/A');
  console.log('cnAdcodeMap keys:', typeof sandbox.cnAdcodeMap==='object'?Object.keys(sandbox.cnAdcodeMap).length:'N/A');
  
  // 检查 echarts.registerMap 是否注册了 cnchina
  if(sandbox.echarts && sandbox.echarts.getMap){
    const cnReg = sandbox.echarts.getMap('cnchina');
    const wReg = sandbox.echarts.getMap('world');
    console.log('\necharts.getMap("cnchina"):', cnReg ? ('有, features='+(cnReg.geoJSON?.features?.length||'?')) : '无!');
    console.log('echarts.getMap("world"):', wReg ? ('有, features='+(wReg.geoJSON?.features?.length||'?')) : '无!');
  }

  // 尝试手动调 cnRenderMap 看是否抛错
  if(typeof sandbox.cnRenderMap === 'function'){
    try {
      sandbox.cnRenderMap();
      console.log('✅ cnRenderMap() 调用成功，未抛错');
      
      // 检查 cnChart.getOption()
      if(sandbox.cnChart && !sandbox.cnChart.isDisposed()){
        const opt = sandbox.cnChart.getOption();
        console.log('cnChart.getOption(): series数量=', opt?.series?.length);
        if(opt?.series?.[0]){
          console.log('  series[0].type=', opt.series[0].type);
          console.log('  series[0].map=', opt.series[0].map);
          console.log('  series[0].data长度=', opt.series[0].data?.length);
          console.log('  series[0].roam=', opt.series[0].roam);
        }
      }
    } catch(e){
      console.log('❌ cnRenderMap() 抛错:', e.message);
      console.log('Stack:', (e.stack||'').split('\n').slice(0,5).join('\n'));
    }
  }

  console.log('\n=== 测试完成 ===');
})();
