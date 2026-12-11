/* Nothing you type may leave the device. Every request the app makes is
   recorded whole — url, headers, body — and searched for canaries that only
   this ledger could produce. */
const { chromium, t, results, routes } = require('./harness');

const CANARIES = {
  label:   'ZQXCANARYLABEL',
  cash:    'OXCANARYCASH',
  own:     'WQCANARYUNIT',
  note:    'VKCANARYNOTE',
  btcAmt:  '0.13371337',
  xmrAmt:  '7.654321',
  cashAmt: '98765.43',
  target:  '4242424'
};
const SEED = { v:4, cur:'gbp', theme:'light', unit:'btc', notes:true,
  target:{ sats:4242424 },
  custom:{ name:CANARIES.own, cur:'gbp', amount:5 },
  spend:{ cur:'gbp', amount:1234 },
  stack:{ marks:[{ at:'2026-11-21', due:'2026-11-21', sats:13371337 }] },
  holdings:[
    { id:'b1', asset:'BTC', type:'manual', label:CANARIES.label, amount:0.13371337,
      note:CANARIES.note },
    { id:'x1', asset:'XMR', type:'manual', label:'Monero', amount:7.654321 },
    { id:'c1', asset:'CASH', type:'cash', label:CANARIES.cash, cur:'gbp', amount:98765.43 },
    { id:'d1', asset:'BTC', type:'dca', label:'Weekly', amount:0,
      schedules:[{ id:'s1', every:'week', amount:25, cur:'gbp', from:'2026-01-07' }] }
  ]};

const ALLOWED = new Set(['localhost:8731', 'api.coingecko.com']);

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});
const ctx = await browser.newContext();
const seen = [];
const marketsSeen = () => seen.filter(r => r.url.includes('coins/markets'));

/* the mocks first, then the recorder on top: Playwright runs the last
   handler registered, so this one sees every request before they do */
await routes(ctx);
await ctx.route('**/*', async route => {
  const r = route.request();
  seen.push({ url:r.url(), method:r.method(), body:r.postData() || '',
    headers:JSON.stringify(r.headers()) });
  await route.fallback();
});

const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push('pageerror: '+e.message));
await page.addInitScript(s => { try{ localStorage.setItem('assay:v1', s); }catch(e){} },
  JSON.stringify(SEED));
await page.goto('http://localhost:8731/index.html', {waitUntil:'networkidle'});
await page.waitForTimeout(400);

console.log('\n[23] nothing typed leaves the device');

/* walk the app: every unit, every period, the settings screens, diagnostics */
for(const u of ['', 'btc', 'btcsign', 'sats', 'xau', 'xag', 'custom']){
  await page.evaluate(x => setUnit(x || state.cur), u);
  await page.waitForTimeout(120);
}
for(const scr of ['add','stack','cur','spend','own','look','priv','data','diag','about']){
  await page.evaluate(s => goto(s), scr);
  await page.waitForTimeout(140);
}
await page.evaluate(() => runDiagnostics()).catch(()=>{});
await page.waitForTimeout(400);
await page.evaluate(() => { state.black = true; render(); });
await page.waitForTimeout(200);
await page.evaluate(() => { state.black = false; render(); refreshPrices && refreshPrices(); })
  .catch(()=>{});
await page.waitForTimeout(600);

/* phase one is over: everything above happened with the card on 24h */
t('on 24h, nothing that names your currency is sent', marketsSeen().length === 0,
  marketsSeen().map(r => r.url).join(' | '));

/* phase two: ask for a week, a month, a year */
for(let i = 0; i < 4; i++){
  await page.evaluate(() => cyclePeriod());
  await page.waitForTimeout(400);
}
t('asking for a longer period does send it', marketsSeen().length > 0, String(marketsSeen().length));

t('the app ran without errors', errs.length===0, errs.join(' | '));
t('it did make requests', seen.length > 0, String(seen.length));

const offHost = seen.filter(r => !ALLOWED.has(new URL(r.url).host));
t('every request goes to the app or CoinGecko, nowhere else',
  offHost.length === 0, offHost.map(r => r.url).join(' | '));

const posts = seen.filter(r => r.method !== 'GET');
t('nothing is ever posted', posts.length === 0,
  posts.map(r => r.method+' '+r.url).join(' | '));

const hay = seen.map(r => r.url+' '+r.body+' '+r.headers).join('\n');
for(const [what, v] of Object.entries(CANARIES)){
  t('no '+what+' in any request', hay.indexOf(v) === -1,
    (seen.find(r => (r.url+r.body+r.headers).indexOf(v) > -1)||{}).url);
}

/* the price call must be the same request for everyone */
const price = seen.filter(r => r.url.includes('simple/price')).map(r => r.url);
t('the price call carries no figure of yours',
  price.every(u => !/0\.13|7\.65|98765|4242424/.test(u)), price[0]);
t('and asks for every currency, not the one you chose',
  price.every(u => u.includes('gbp') && u.includes('jpy') && u.includes('ngn')), price[0]);

/* storage: only the app's own key */
const keys = await page.evaluate(() => Object.keys(localStorage));
t('localStorage holds only the app key',
  keys.every(k => k === 'assay:v1' || k.indexOf('assay:v1:') === 0), keys.join(','));
const cookies = await ctx.cookies();
t('no cookies are set', cookies.length === 0, JSON.stringify(cookies));

/* the cache must hold the app, never an answer about your holdings */
const cached = await page.evaluate(async () => {
  if(!window.caches) return [];
  const out = [];
  for(const n of await caches.keys()){
    const c = await caches.open(n);
    for(const r of await c.keys()) out.push(r.url);
  }
  return out;
});
t('the offline cache holds only same-origin files',
  cached.every(u => new URL(u).host === 'localhost:8731'), cached.join(' | '));

/* what the page itself declares */
const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', m => m.content)
  .catch(() => '');
t('connect-src names one host', /connect-src 'self' https:\/\/api\.coingecko\.com/.test(csp), csp);
t('default-src is none', /default-src 'none'/.test(csp), csp);
t('form-action is none', /form-action 'none'/.test(csp), csp);
const ref = await page.$eval('meta[name="referrer"]', m => m.content).catch(() => '');
t('the referrer is never sent', ref === 'no-referrer', ref);
const ext = await page.$$eval('a[href^="http"]', as => as.map(a => a.href));
t('no off-site link on the main screen', ext.length === 0, ext.join(' | '));

/* the only request that can name a currency is not sent until you ask
   for a period the spot call cannot answer */
t('and even then it is only the currency, never a figure',
  marketsSeen().every(u => /vs_currency=[a-z]{3}&ids=bitcoin,monero/.test(u.url)),
  marketsSeen().map(r => r.url)[0]);

console.log('\nrequests made: '+[...new Set(seen.map(r => new URL(r.url).host))].join(', '));

await ctx.close(); await browser.close();
const bad = results.filter(r => !r.pass);
console.log('\n'+(results.length-bad.length)+'/'+results.length+' passed');
process.exit(bad.length ? 1 : 0);
})();
