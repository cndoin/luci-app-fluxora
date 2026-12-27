const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const base = __dirname;
const coreSource=fs.readFileSync(path.join(base,'root/www/luci-static/resources/wan-traffic/core.js'),'utf8');
const core=new Function('baseclass',coreSource)({extend:x=>x});
const fixtures=[{date:'2026-09-10',rx:100,tx:10},{date:'2026-09-11',rx:200,tx:20},{date:'2026-10-03',rx:300,tx:30},{date:'2026-10-04',rx:400,tx:40},{date:'2026-10-10',rx:500,tx:50},{date:'2026-10-11',rx:9999,tx:9999}];
const sums=core.summarize(fixtures,'2026-10-10',1);
assert.deepEqual(sums.today,{rx:500,tx:50});
assert.deepEqual(sums.week,{rx:900,tx:90});
assert.deepEqual(sums.month,{rx:1400,tx:140});
assert.deepEqual(sums.total,{rx:1500,tx:150});
assert.equal(core.shift('2026-01-01',-1),'2025-12-31');
assert.equal(core.shift('2024-03-01',-1),'2024-02-29');
assert.equal(core.cycle('2026-01-01',15),'2025-12-15');
const series=core.series(fixtures,'2026-10-10',7);
assert.equal(series.length,7);assert.equal(series[0].date,'2026-10-04');assert.equal(series[1].recorded,false);
assert.equal(series[6].rx,500);
const css=fs.readFileSync(path.join(base,'root/www/luci-static/resources/wan-traffic/dashboard.css'),'utf8');
const source=fs.readFileSync(path.join(base,'root/www/luci-static/resources/view/wan-traffic/dashboard.js'),'utf8');
const i18nSource=fs.readFileSync(path.join(base,'root/www/luci-static/resources/wan-traffic/i18n.js'),'utf8');
const translations=new Function('baseclass',i18nSource)({extend:x=>x});
assert.equal(translations.language('auto','zh_cn','en'),'zh-CN');
assert.equal(translations.language('ja','en','en'),'ja');
for(const match of source.matchAll(/tr\(('(?:\\.|[^'\\])*')\)/g)){
 const key=new Function('return '+match[1])();
 assert.notEqual(translations.t('en',key),key,'Missing English translation: '+key);
}
const data={date:'2026-10-10',time:'15:30:00',live:{device:'eth0',timestamp:Date.now()/1000,rx_rate:12582912,tx_rate:524288},devices:['eth0','eth1','eth2','eth3','br-lan','utun'],days:[],hours:[],rates:[]};
for(let i=89;i>=0;i--){data.days.push({date:core.shift(data.date,-i),rx:Math.round((2+Math.sin(i*.6)*1.5+(i%6)*.7)*1073741824),tx:Math.round((.15+(i%4)*.12)*1073741824)});}
for(let d=0;d<7;d++)for(let h=0;h<24;h++){if(d===0 && h>15)continue;data.hours.push({epoch:data.live.timestamp-d*86400-(23-h)*3600,hour:core.shift(data.date,-d)+'T'+String(h).padStart(2,'0'),rx:Math.round((.15+Math.sin(h*.25)**2*.5)*1073741824),tx:Math.round(.07*1073741824),seconds:3500,peak_rx:15800000,peak_tx:2100000,rx_packets:90000,tx_packets:55000,errors:0,drops:h%7===0?1:0});}
for(let i=179;i>=0;i--)data.rates.push({timestamp:data.live.timestamp-i*5,rx:Math.round((2+Math.sin(i*.15)+Math.sin(i*.4)*.5)*4194304),tx:Math.round((1+Math.sin(i*.2)*.4)*524288)});
data.now=data.live.timestamp;
const analytics=core.analyze(data,1,100*1073741824,'both');
assert.equal(analytics.forecastDays,7);assert(analytics.forecast>analytics.used);assert.equal(analytics.bins.length,24);assert(analytics.p95>0);
assert.equal(core.analyze({date:'2026-10-10',days:[],live:{}},1,0,'both').forecast,null);
assert.equal(core.analyze({date:'2026-01-01',days:[],live:{}},15,0,'both').end,'2026-01-15');
assert.equal(core.volume({rx:50,tx:10},'download'),50);assert.equal(core.volume({rx:50,tx:10},'upload'),10);
assert.equal(core.speed(125000,'bits'),'1.00 Mbps');
// An old live timestamp cannot hold the rolling window open indefinitely.
const sampleNow=1800000000;
const windowData={date:'2026-10-10',time:'12:00:00',now:sampleNow,live:{timestamp:sampleNow-3600},days:[],hours:[],rates:Array.from({length:20},(_,i)=>({timestamp:sampleNow-3600-i*5,rx:100,tx:50}))};
assert.equal(core.analyze(windowData,1,0,'both').p95,null);
assert.equal(core.recentRates(windowData).length,0);
windowData.rates=[{timestamp:sampleNow-901,rx:1000000,tx:0},{timestamp:sampleNow-900,rx:100,tx:50},...Array.from({length:19},(_,i)=>({timestamp:sampleNow-i*5,rx:100,tx:50})),{timestamp:sampleNow+1,rx:1000000,tx:0}];
assert.equal(core.recentRates(windowData).length,20);
assert.equal(core.analyze(windowData,1,0,'both').p95,150);
windowData.now=sampleNow+1;
assert.equal(core.recentRates(windowData).length,20); // lower-bound sample expires, future one enters.
windowData.now=sampleNow+901;
assert.equal(core.recentRates(windowData).length,1);
assert.equal(core.analyze(windowData,1,0,'both').p95,null);
assert.equal(core.responseTime({now:sampleNow}),sampleNow);
assert(Math.abs(core.responseTime({})-Date.now()/1000)<1); // backwards-compatible response without now.
if(process.argv.includes('--core-only')){console.log('PASS: core date, quota, rate-window and translation checks');process.exit(0);}

const harness=`
function E(tag,attrs,children){var el=document.createElement(tag);Object.keys(attrs||{}).forEach(function(k){var v=attrs[k];if(typeof v==='function')el.addEventListener(k,v);else if(k==='disabled')el.disabled=!!v;else el.setAttribute(k,v);});if(children!==undefined){(Array.isArray(children)?children:[children]).forEach(function(c){el.appendChild(typeof c==='string'?document.createTextNode(c):c);});}return el;}
var config={device:'eth0',interface:'wan',reset_day:'1',save_interval:'60',allow_virtual:'0',quota_gib:'200',quota_mode:'both',download_mbps:'1000',upload_mbps:'100',speed_unit:'bytes'};
var uci={load:function(){return Promise.resolve();},get:function(a,b,k){return config[k];}};
config.web_enabled=new URLSearchParams(location.search).get('web')||'0';config.refresh_interval='5';config.motion='soft';config.language=new URLSearchParams(location.search).get('lang')||'zh-CN';
var metrics={calls:0,active:0,maxActive:0,commands:[],slots:new Set(),interval:0,delay:0,fail:false};
var fs={exec:function(path,args){metrics.calls++;metrics.active++;metrics.maxActive=Math.max(metrics.maxActive,metrics.active);metrics.commands.push(args[0]);return new Promise(function(resolve,reject){setTimeout(function(){metrics.active--;if(metrics.fail){reject(new Error('模拟请求失败'));return;}var result=path==='/usr/libexec/wan-traffic-web'?{enabled:true,address:'192.168.100.1',port:8810}:args[0]==='live'?{date:DATA.date,time:DATA.time,now:DATA.now,live:DATA.live,today:DATA.days.find(function(d){return d.date===DATA.date;}),current_hour:DATA.hours.slice(-1),rates:DATA.rates}:DATA;resolve({code:0,stdout:JSON.stringify(result)});},metrics.delay);});}};
var poll={add:function(fn,n){window.refresh=fn;metrics.slots.add(fn);metrics.interval=n;},remove:function(fn){metrics.slots.delete(fn);}};
window.forceRefresh=function(){document.querySelector('.wt-refresh-button').click();};
var view={extend:function(x){return x;}};
var L={resource:function(){return 'data:text/css;charset=utf-8,'+encodeURIComponent(CSS);}};
var options=[];
var form={NamedSection:function(){},Value:'Value',ListValue:'ListValue',Flag:'Flag',Map:function(){this.section=function(){return {option:function(type,key,label){var o={type:type,key:key,label:label,values:[],value:function(v,l){this.values.push([v,l]);},depends:function(){}};options.push(o);return o;}};};this.render=function(){var panel=E('div',{},[E('h3',{},'手动配置（预览）')]);options.forEach(function(o){var input=E(o.values.length?'select':'input',{'aria-label':o.label});if(o.values.length)o.values.forEach(function(v){input.appendChild(E('option',{value:v[0]},v[1]));});input.value=config[o.key]||'';panel.appendChild(E('label',{'style':'display:grid;grid-template-columns:240px 1fr;gap:20px;padding:12px 0'},[E('span',{},o.label),input]));});return Promise.resolve(panel);};}};
var core=new Function('baseclass',CORE)({extend:function(x){return x;}});
var i18n=new Function('baseclass',I18N)({extend:function(x){return x;}});
var app=new Function('view','fs','uci','form','poll','core','i18n','L','E',SOURCE)(view,fs,uci,form,poll,core,i18n,L,E);
app.load().then(function(r){return app.render(r);}).then(function(node){document.getElementById('app').appendChild(node);window.ready=true;});
`;
const html='<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fluxora · UI preview</title><style>body{margin:0;padding:28px;background:#fff}#demo{font:12px system-ui;color:#71717a;margin:0 auto 24px;max-width:1400px}select,input{padding:8px;border:1px solid #ddd;border-radius:6px} @media(prefers-color-scheme:dark){body{background:#18181b;color:#fafafa}}@media(max-width:600px){body{padding:14px}}</style><div id="demo">FLUXORA · Simulated data / 模拟数据 / サンプルデータ</div><main id="app"></main><script>var DATA='+JSON.stringify(data)+';var CSS='+JSON.stringify(css)+';var CORE='+JSON.stringify(coreSource)+';var I18N='+JSON.stringify(i18nSource)+';var SOURCE='+JSON.stringify(source)+';'+harness+'</script></html>';
fs.mkdirSync(path.join(base,'preview'),{recursive:true});
fs.writeFileSync(path.join(base,'preview/index.html'),html);
(async()=>{
 const playwright=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const {chromium}=playwright;
 let browser;try{browser=await chromium.launch({headless:true});}catch(e){browser=await chromium.launch({headless:true,channel:'msedge'});}
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1100},colorScheme:'light'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('file:///'+path.join(base,'preview/index.html').replace(/\\/g,'/'));await page.waitForFunction(()=>window.ready && document.querySelector('.wt-daily svg'));
  assert.equal(await page.locator('.wt-card').count(),4);
  assert.match(await page.locator('.wt-card').nth(1).innerText(),/近 7 天流量/);
  assert.equal(await page.locator('.wt-daily svg rect').count(),30);
  await page.getByRole('button',{name:'近 7 天',exact:true}).click();
  assert.equal(await page.locator('.wt-daily svg rect').count(),7);
  await page.getByRole('button',{name:'近 30 天',exact:true}).click();
  await page.getByRole('button',{name:'下一页',exact:true}).click();assert.match(await page.locator('.wt-pagination').innerText(),/第 2/);
  await page.getByRole('button',{name:'历史账期',exact:true}).click();assert.match(await page.locator('.wt-table thead').innerText(),/账期开始/);
  await page.getByRole('button',{name:'每日记录',exact:true}).click();
  assert.equal(await page.locator('.wt-heatmap .wt-heat-cell').count(),91);
  await page.locator('.wt-heatmap button').first().click();assert.match(await page.locator('.wt-calendar-selected').innerText(),/2026-07-12/);
  assert.equal(await page.locator('.wt-hour-col').count(),24);
  assert.equal(await page.locator('.wt-rank-row').count(),5);
  assert.equal(await page.locator('.wt-realtime svg rect').count(),180);
  assert.match(await page.locator('.wt-budget').innerText(),/账期末预计/);
  await page.getByRole('button',{name:'年度',exact:true}).click();assert.equal(await page.locator('.wt-table tbody tr').count(),1);
  await page.getByRole('button',{name:'每日记录',exact:true}).click();
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出 CSV',exact:true}).click();assert.match((await download).suggestedFilename(),/wan-traffic/);
  await page.screenshot({path:path.join(base,'preview/desktop.png'),fullPage:true});
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(base,'preview/desktop-top.png')});
  await page.getByRole('button',{name:'手动配置',exact:true}).click();assert.equal(await page.locator('.wt-settings').isVisible(),true);
  await page.getByRole('button',{name:'收起配置',exact:true}).click();
  await page.getByLabel('页面刷新间隔',{exact:true}).selectOption('15');
  assert.deepEqual(await page.evaluate(()=>[metrics.interval,metrics.slots.size]),[15,1]);
  await page.getByLabel('页面刷新间隔',{exact:true}).selectOption('0');
  assert.equal(await page.evaluate(()=>metrics.slots.size),0);
  await page.getByLabel('页面刷新间隔',{exact:true}).selectOption('5');
  const cdp=await page.context().newCDPSession(page);await cdp.send('HeapProfiler.collectGarbage');
  const heapBefore=(await cdp.send('Runtime.getHeapUsage')).usedSize;
  const stress=await page.evaluate(async()=>{
   var svg=document.querySelector('.wt-realtime svg'),card=document.querySelector('.wt-card'),nodes=document.querySelectorAll('*').length;
   for(var i=0;i<250;i++){DATA.live.timestamp+=.001;DATA.now=DATA.live.timestamp;DATA.live.rx_rate=1000000+i*100;DATA.days[DATA.days.length-1].rx+=4194304;DATA.rates.shift();DATA.rates.push({timestamp:DATA.live.timestamp,rx:DATA.live.rx_rate,tx:DATA.live.tx_rate});await window.refresh();}
   return {sameSvg:svg===document.querySelector('.wt-realtime svg'),sameCard:card===document.querySelector('.wt-card'),nodesBefore:nodes,nodesAfter:document.querySelectorAll('*').length,maxActive:metrics.maxActive,live:metrics.commands.filter(x=>x==='live').length};
  });
  assert.equal(stress.sameSvg,true);assert.equal(stress.sameCard,true);assert.equal(stress.nodesAfter,stress.nodesBefore);assert.equal(stress.maxActive,1);assert(stress.live>=250);
  await page.waitForTimeout(400);await cdp.send('HeapProfiler.collectGarbage');
  stress.heapBefore=heapBefore;stress.heapAfter=(await cdp.send('Runtime.getHeapUsage')).usedSize;
  assert(stress.heapAfter-heapBefore<2*1024*1024,JSON.stringify(stress));
  const aging=await page.evaluate(async()=>{
   var originalNow=DATA.now,originalRates=DATA.rates.slice();
   try{
    var last=DATA.live.timestamp;
    DATA.rates=[...Array.from({length:20},(_,i)=>({timestamp:last-95+i*5,rx:100,tx:50})),{timestamp:last+1200,rx:999999,tx:0}];
    DATA.now=last+30;await window.refresh();
    var stale=document.querySelector('.wt-realtime svg').querySelectorAll('rect').length;
    var inactive=!document.querySelector('.wt-status').classList.contains('wt-online');
    var inactiveDetails=Array.from(document.querySelectorAll('.wt-details strong')).slice(0,2).map(n=>n.textContent);
    var inactiveUtil=Array.from(document.querySelectorAll('.wt-util-title strong')).map(n=>n.textContent);
    var neutral=!document.querySelector('.wt-live-pill').classList.contains('wt-live-active');
    DATA.now=last+901;await window.refresh();
    var expired=!document.querySelector('.wt-realtime svg');
    return {stale:stale,inactive:inactive,expired:expired,inactiveDetails:inactiveDetails,inactiveUtil:inactiveUtil,neutral:neutral,p95Waiting:document.querySelector('.wt-realtime').textContent.includes('等待 20 个样本')};
   }finally{DATA.now=originalNow;DATA.rates=originalRates;await window.refresh();}
  });
  assert.deepEqual(aging,{stale:20,inactive:true,expired:true,inactiveDetails:['—','—'],inactiveUtil:['—','—'],neutral:true,p95Waiting:true});

  fs.mkdirSync(path.join(base,'test-cache'),{recursive:true});fs.writeFileSync(path.join(base,'test-cache/ui-stress.json'),JSON.stringify(stress,null,2));
  await page.evaluate(async()=>{metrics.delay=150;await Promise.all(Array.from({length:20},()=>window.refresh()));metrics.delay=0;});
  assert.equal(await page.evaluate(()=>metrics.maxActive),1);
  const lastCard=await page.locator('.wt-card').first().innerText();
  await page.evaluate(async()=>{metrics.fail=true;await window.refresh();metrics.fail=false;});
  assert.match(await page.locator('.wt-status').innerText(),/读取失败/);
  assert.equal(await page.locator('.wt-live-pill').innerText(),'等待采样');
  assert.equal(await page.locator('.wt-live-active').count(),0);
  assert.deepEqual((await page.locator('.wt-details strong').allTextContents()).slice(0,2),['—','—']);
  assert.deepEqual(await page.locator('.wt-util-title strong').allTextContents(),['—','—']);
  assert.equal(await page.locator('.wt-card').first().innerText(),lastCard);
  assert.equal(await page.locator('.wt-realtime svg').count(),1);
  assert.equal(await page.locator('.wt-card').count(),4);
  // Recovery must repaint even when the response repeats the last sample.
  await page.evaluate(()=>window.refresh());
  assert.equal(await page.locator('.wt-live-pill').innerText(),'LIVE');
  assert.equal(await page.locator('.wt-live-active').count(),1);
  assert.notEqual(await page.locator('.wt-details strong').first().innerText(),'—');
  const slowRead=await page.evaluate(async()=>{
   const timer=window.setTimeout;window.setTimeout=(fn,ms,...args)=>timer(fn,ms===12000?10:ms,...args);
   metrics.delay=200;
   try{
    const pending=window.refresh();
    await new Promise(resolve=>timer(resolve,50));
    const waiting=document.querySelector('.wt-live-pill').textContent;
    const online=document.querySelector('.wt-status').classList.contains('wt-online');
    const speed=document.querySelector('.wt-details strong').textContent;
    await pending;
    return {waiting:waiting,online:online,speed:speed,recovered:document.querySelector('.wt-live-pill').textContent};
   }finally{metrics.delay=0;window.setTimeout=timer;}
  });
  assert.deepEqual(slowRead,{waiting:'等待采样',online:false,speed:'—',recovered:'LIVE'});
  const measuredZero=await page.evaluate(async()=>{
   const original=Object.assign({},DATA.live),now=DATA.now;
   try{
    DATA.live.rx_rate=0;DATA.live.tx_rate=0;DATA.live.timestamp+=1;DATA.now=DATA.live.timestamp;await window.refresh();
    return {badge:document.querySelector('.wt-live-pill').textContent,rates:Array.from(document.querySelectorAll('.wt-details strong')).slice(0,2).map(n=>n.textContent),util:Array.from(document.querySelectorAll('.wt-util-title strong')).map(n=>n.textContent)};
   }finally{DATA.live=original;DATA.now=now;await window.refresh();}
  });
  assert.deepEqual(measuredZero,{badge:'LIVE',rates:['0 B/s','0 B/s'],util:['0.0%','0.0%']});
  const hidden=await page.evaluate(async()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));var before=metrics.calls;await window.refresh();var paused=metrics.slots.size===0 && metrics.calls===before;
   Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,30));return [paused,metrics.slots.size];
  });assert.deepEqual(hidden,[true,1]);
  await page.evaluate(async()=>{config.motion='off';await window.refresh();});assert.equal(await page.locator('.wt-root').getAttribute('data-motion'),'off');
  await page.evaluate(async()=>{config.motion='soft';await window.refresh();});
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>window.refresh());
  await page.getByRole('button',{name:'近 7 天',exact:true}).click();
  await page.getByRole('button',{name:'近 30 天',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.screenshot({path:path.join(base,'preview/mobile.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:1100});await page.emulateMedia({colorScheme:'dark'});
  await page.evaluate(()=>window.refresh());
  await page.getByRole('button',{name:'近 7 天',exact:true}).click();
  await page.getByRole('button',{name:'近 30 天',exact:true}).click();
  await page.screenshot({path:path.join(base,'preview/dark.png'),fullPage:true});
  await page.evaluate(()=>{DATA.days=[];DATA.hours=[];DATA.rates=[];DATA.live={};config.quota_gib='0';window.forceRefresh();});
  await page.waitForFunction(()=>!document.querySelector('.wt-refresh-button').disabled);
  assert.equal(await page.locator('.wt-card').count(),4);
  assert.match(await page.locator('.wt-budget').innerText(),/等待更多数据/);
  assert.match(await page.locator('.wt-realtime').innerText(),/等待采集/);
  assert.equal(await page.locator('.wt-heatmap .level--1').count(),91);
  await page.evaluate(()=>document.getElementById('app').remove());
  await page.waitForFunction(()=>metrics.slots.size===0);
  assert.deepEqual(errors,[]);
  const assetDir=path.join(base,'docs/assets');fs.mkdirSync(assetDir,{recursive:true});
  const english=await browser.newPage({viewport:{width:1440,height:1100},colorScheme:'light'});
  english.on('pageerror',e=>errors.push(e.message));
  await english.goto('file:///'+path.join(base,'preview/index.html').replace(/\\/g,'/')+'?lang=en');
  await english.waitForFunction(()=>document.querySelector('.wt-daily svg'));
  assert.match(await english.locator('.wt-root').innerText(),/Every byte, beautifully understood/);
  assert(!/[\u4e00-\u9fff]/.test(await english.locator('.wt-root').innerText()),'English view contains untranslated text');
  await english.waitForTimeout(600);
  await english.screenshot({path:path.join(assetDir,'overview.png')});
  await english.locator('.wt-realtime').screenshot({path:path.join(assetDir,'live-pulse.png')});
  await english.locator('.wt-grid-two').nth(1).screenshot({path:path.join(assetDir,'patterns.png')});
  await english.emulateMedia({colorScheme:'dark'});await english.evaluate(()=>window.scrollTo(0,0));
  await english.screenshot({path:path.join(assetDir,'overview-dark.png')});
  await english.emulateMedia({colorScheme:'light'});await english.setViewportSize({width:390,height:1000});
  await english.evaluate(()=>window.refresh());await english.evaluate(()=>window.scrollTo(0,0));
  assert.equal(await english.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await english.screenshot({path:path.join(assetDir,'mobile.png')});
  await english.setViewportSize({width:1440,height:1100});
  await english.goto('file:///'+path.join(base,'preview/index.html').replace(/\\/g,'/')+'?lang=ja');
  await english.waitForFunction(()=>document.querySelector('.wt-daily svg'));
  assert.match(await english.locator('.wt-root').innerText(),/すべての通信量/);
  await english.waitForTimeout(600);await english.screenshot({path:path.join(assetDir,'overview-ja.png')});
  await english.goto('file:///'+path.join(base,'preview/index.html').replace(/\\/g,'/')+'?lang=en&web=1');
  await english.waitForFunction(()=>document.querySelector('.wt-daily svg'));
  assert.equal(await english.getByRole('link',{name:'Open standalone dashboard',exact:true}).getAttribute('href'),'http://192.168.100.1:8810/');
  await english.getByRole('button',{name:'Settings',exact:true}).click();assert.equal(await english.locator('.wt-settings').isVisible(),true);
  await english.getByRole('button',{name:'Hide settings',exact:true}).click();assert.equal(await english.getByRole('link',{name:'Open standalone dashboard',exact:true}).count(),1);
  assert.deepEqual(errors,[]);await english.close();
  console.log('STRESS:',JSON.stringify(stress));
  console.log('PASS: date boundaries, forecasting, quota basis, percentiles, charts, heatmap, hourly bars, ranking, yearly grouping, CSV download, settings, empty state, mobile width and browser render');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
