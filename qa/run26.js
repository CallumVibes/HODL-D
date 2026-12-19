/* Each day's spot is kept, so the periods are answered from the device and
   the one request that names a currency stops being made. */
const { chromium, fresh, t, results, routes } = require('./harness');

const iso = n => new Date(Date.now() - n*86400000).toISOString().slice(0,10);
/* a kept day holds both assets in every currency the spot call returns */
const snap = (btc, xmr) => ({ btc:{gbp:btc, usd:btc*1.27, eur:btc*1.17},
                              xmr:{gbp:xmr, usd:xmr*1.27, eur:xmr*1.17} });

const SEED = extra => Object.assign({ v:4, cur:'gbp', theme:'light',
  holdings:[{ id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:0.5 }] }, extra);

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});

console.log('\n[26] today is kept');
{
  const {ctx,page,errs} = await fresh(browser, SEED({}));
  await page.waitForTimeout(600);
  const got = await page.evaluate(() => {
    const d = Object.keys(state.snaps || {});
    return { days:d, btc:state.snaps[d[0]] && state.snaps[d[0]].btc.gbp,
             xmr:state.snaps[d[0]] && state.snaps[d[0]].xmr.gbp };
  });
  t('one day is on record', got.days.length === 1, JSON.stringify(got.days));
  t('and it is today', got.days[0] === new Date().toISOString().slice(0,10), got.days[0]);
  t('with the bitcoin price in it', got.btc > 0, String(got.btc));
  t('and the monero price', got.xmr > 0, String(got.xmr));
  t('it is written to disk',
    (await page.evaluate(() => {
      try{ return Object.keys(JSON.parse(localStorage.getItem('assay:v1')).snaps).length; }
      catch(e){ return 0; }
    })) === 1);
  t('no errors', errs.length===0, errs.join(' | '));
  await ctx.close();
}

console.log('\n[26b] a week of them answers 7d without asking anyone');
{
  const ctx = await browser.newContext();
  await routes(ctx);
  const asked = [];
  await ctx.route('**/*', async r => {
    if(r.request().url().includes('coins/markets')) asked.push(r.request().url());
    await r.fallback();
  });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  const snaps = {};
  for(let d = 1; d <= 40; d++) snaps[iso(d)] = snap(30000, 150);
  await page.addInitScript(s => { try{ localStorage.setItem('assay:v1', s); }catch(e){} },
    JSON.stringify(SEED({ snaps, period:'7d' })));
  await page.goto('http://localhost:8731/index.html', {waitUntil:'networkidle'});
  await page.waitForTimeout(900);

  const pct = await page.evaluate(() => assetChange('BTC','gbp','7d'));
  const spot = await page.evaluate(() => state.prices.btc.gbp);
  t('7d is worked out on the device', pct != null, String(pct));
  t('and it is the right sum', Math.abs(pct - (spot-30000)/30000*100) < 0.01,
    pct+' vs '+((spot-30000)/30000*100));
  t('30d too', (await page.evaluate(() => assetChange('BTC','gbp','30d'))) != null);
  t('nothing was asked of CoinGecko', asked.length === 0, asked.join(' | '));
  t('no errors', errs.length===0, errs.join(' | '));

  /* a year is beyond what is kept, so the network still answers that one */
  await page.evaluate(() => { state.period = '1y'; });
  await page.evaluate(() => fetchChanges('gbp'));
  await page.waitForTimeout(500);
  t('a year still asks, until there is a year of days', asked.length === 1,
    String(asked.length));
  await ctx.close();
}

console.log('\n[26d] a quarter, which only the kept days can answer');
{
  const ctx = await browser.newContext();
  await routes(ctx);
  const asked = [];
  await ctx.route('**/*', async r => {
    if(r.request().url().includes('coins/markets')) asked.push(r.request().url());
    await r.fallback();
  });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  const snaps = {};
  for(let d = 1; d <= 120; d++) snaps[iso(d)] = snap(20000, 100);
  await page.addInitScript(s => { try{ localStorage.setItem('assay:v1', s); }catch(e){} },
    JSON.stringify(SEED({ snaps, period:'90d' })));
  await page.goto('http://localhost:8731/index.html', {waitUntil:'networkidle'});
  await page.waitForTimeout(900);

  t('90d is in the cycle', (await page.evaluate(() => PERIODS)).includes('90d'),
    (await page.evaluate(() => PERIODS)).join(','));
  const pct = await page.evaluate(() => assetChange('BTC','gbp','90d'));
  const spot = await page.evaluate(() => state.prices.btc.gbp);
  t('it is worked out on the device', pct != null, String(pct));
  t('and it is the right sum', Math.abs(pct - (spot-20000)/20000*100) < 0.01, String(pct));
  t('nothing is asked of CoinGecko, which has no 90d anyway',
    asked.length === 0, asked.join(' | '));
  t('the button says 90d', /90D/i.test(await page.textContent('#periodBtn')),
    await page.textContent('#periodBtn'));
  const ring = [];
  for(let i = 0; i < 5; i++){
    await page.evaluate(() => cyclePeriod());
    await page.waitForTimeout(200);
    ring.push(await page.evaluate(() => state.period));
  }
  t('with the days kept, 90d takes its place in the cycle',
    ring.indexOf('90d') > -1, ring.join(' '));
  t('no errors', errs.length===0, errs.join(' | '));
  await ctx.close();
}

console.log('\n[26e] without the days, a quarter asks nobody and says so');
{
  const ctx = await browser.newContext();
  await routes(ctx);
  const asked = [];
  await ctx.route('**/*', async r => {
    if(r.request().url().includes('coins/markets')) asked.push(r.request().url());
    await r.fallback();
  });
  const page = await ctx.newPage();
  await page.addInitScript(s => { try{ localStorage.setItem('assay:v1', s); }catch(e){} },
    JSON.stringify(SEED({ period:'90d' })));
  await page.goto('http://localhost:8731/index.html', {waitUntil:'networkidle'});
  await page.waitForTimeout(900);
  await page.evaluate(() => fetchChanges('gbp'));
  await page.waitForTimeout(400);
  t('it does not ask for what cannot be asked', asked.length === 0, asked.join(' | '));
  t('and the card does not sit on a period it cannot answer',
    (await page.evaluate(() => state.period)) === '24h',
    await page.evaluate(() => state.period));
  const seen = [];
  for(let i = 0; i < 5; i++){
    await page.evaluate(() => cyclePeriod());
    await page.waitForTimeout(200);
    seen.push(await page.evaluate(() => state.period));
  }
  t('90d is not offered until there are ninety days', seen.indexOf('90d') === -1,
    seen.join(' '));
  t('and the others still are', seen.indexOf('7d') > -1 && seen.indexOf('1y') > -1,
    seen.join(' '));
  await ctx.close();
}

console.log('\n[26c] what is kept stays small');
{
  const {ctx,page} = await fresh(browser, SEED({}));
  await page.waitForTimeout(400);
  const kept = await page.evaluate(() => {
    /* shaped like a real day: every currency the spot call returns */
    const full = base => { const o = {}; SNAP_KEYS.forEach((c,i) => o[c] = base*(1+i/50)); return o; };
    const s = {};
    for(let d = 1; d <= 500; d++){
      const day = new Date(Date.now() - d*86400000).toISOString().slice(0,10);
      s[day] = { btc:full(30000.12), xmr:full(150.34) };
    }
    state.snaps = s;
    pruneSnaps();
    const days = Object.keys(state.snaps).sort();
    return { n:days.length, oldest:days[0], newest:days[days.length-1] };
  });
  t('five hundred days prune to a manageable few', kept.n > 100 && kept.n < 125,
    JSON.stringify(kept));
  t('the oldest kept is inside fourteen months', kept.oldest >= iso(430), kept.oldest);
  t('and yesterday is still there', kept.newest === iso(1), kept.newest);
  const size = await page.evaluate(() => JSON.stringify(state.snaps).length);
  t('and a full year of them still weighs little', size < 150000, size+' bytes');
  await ctx.close();
}

await browser.close();
const bad = results.filter(r => !r.pass);
console.log('\n'+(results.length-bad.length)+'/'+results.length+' passed');
process.exit(bad.length ? 1 : 0);
})();
