/* A backup is the only copy there is. Save one, restore it, and the ledger
   must come back whole -- plain and encrypted, on a device with holdings
   and on an empty one. */
const { chromium, fresh, t, results } = require('./harness');
const fs = require('fs');

const SEED = { v:4, cur:'gbp', theme:'dark', unit:'btcsign', notes:true,
  spend:{ cur:'gbp', amount:1800 },
  stack:{ marks:[{ at:'2026-11-21', due:'2026-11-21', sats:11596583 }] },
  holdings:[
    { id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:0.11596583 },
    { id:'x1', asset:'XMR', type:'manual', label:'Monero', amount:1.168764 },
    { id:'c1', asset:'CASH', type:'cash', label:'Savings', cur:'gbp', amount:2500 }
  ]};

const open = async page => {
  await page.evaluate(() => goto('data'));
  await page.waitForTimeout(200);
};

async function saveBackup(page, pass){
  await open(page);
  const wait = page.waitForEvent('download', {timeout:15000});
  await page.click('#exportBtn');
  await page.waitForTimeout(250);
  if(pass){
    await page.fill('#encPass', pass);
    await page.fill('#encPass2', pass);
    await page.click('#encGo');
  }
  const dl = await wait;
  const path = await dl.path();
  return fs.readFileSync(path, 'utf8');
}

async function restore(page, text, pass){
  await open(page);
  await page.setInputFiles('#importFile', {
    name:'hodld-backup.json', mimeType:'application/json', buffer:Buffer.from(text) });
  await page.waitForTimeout(400);
  if(pass){
    await page.fill('#decPass', pass);
    await page.click('#decGo');
    await page.waitForTimeout(600);
  }
  await page.waitForTimeout(400);
}

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});

for(const pass of ['correct horse battery']){
  const kind = pass ? 'encrypted' : 'plain';
  console.log('\n[25] round trip, '+kind);
  let text;
  {
    const {ctx,page,errs} = await fresh(browser, SEED);
    await page.waitForTimeout(400);
    try{ text = await saveBackup(page, pass); }
    catch(e){ t('a backup file is produced', false, e.message.split('\n')[0]); }
    t('a backup file is produced', !!text, text ? '' : 'no download');
    t('saving it threw nothing', errs.length===0, errs.join(' | '));
    await ctx.close();
  }
  if(!text) continue;

  /* onto an empty device */
  {
    const {ctx,page,errs} = await fresh(browser, { v:4, cur:'gbp', theme:'light', holdings:[] });
    await page.waitForTimeout(400);
    page.on('dialog', d => d.accept());
    await restore(page, text, pass);
    const got = await page.evaluate(() => ({
      n: state.holdings.length,
      btc: (state.holdings.find(h => h.id === 'b1')||{}).amount,
      marks: (state.stack && state.stack.marks || []).length,
      cur: state.cur
    }));
    t('every holding comes back', got.n === 3, JSON.stringify(got));
    t('the amounts come back', got.btc === 0.11596583, String(got.btc));
    t('the marks come back', got.marks === 1, String(got.marks));
    t('the currency comes back', got.cur === 'gbp', got.cur);
    t('it says what it restored', /Restored 3 holding/.test(await page.textContent('#keepMsg')),
      await page.textContent('#keepMsg'));
    t('nothing threw', errs.length===0, errs.join(' | '));
    const stored = await page.evaluate(() => {
      try{ return JSON.parse(localStorage.getItem('assay:v1')).holdings.length; }catch(e){ return -1; }
    });
    t('and it is written to disk', stored === 3, String(stored));
    await ctx.close();
  }

  /* over a device that already has holdings */
  {
    const {ctx,page,errs} = await fresh(browser, { v:4, cur:'gbp', theme:'light',
      holdings:[{ id:'z', asset:'BTC', type:'manual', label:'Old', amount:9 }] });
    await page.waitForTimeout(400);
    page.on('dialog', d => d.accept());
    await restore(page, text, pass);
    t('the old ledger is replaced',
      (await page.evaluate(() => state.holdings.length)) === 3);
    t('nothing threw', errs.length===0, errs.join(' | '));
    await ctx.close();
  }
}

console.log('\n[25c] the picker offers every file, and paste is a way in');
{
  const {ctx,page} = await fresh(browser, SEED);
  await page.waitForTimeout(400);
  await open(page);
  t('the file input filters nothing out',
    (await page.getAttribute('#importFile','accept')) === null,
    String(await page.getAttribute('#importFile','accept')));
  const text = await saveBackup(page, 'a good long passphrase');
  await ctx.close();

  const b = await fresh(browser, { v:4, cur:'gbp', theme:'light', holdings:[] });
  b.page.on('dialog', d => d.accept());
  await open(b.page);
  await b.page.click('#pasteBtn');
  await b.page.fill('#pasteText', text);
  await b.page.click('#pasteGo');
  await b.page.waitForTimeout(500);
  await b.page.fill('#decPass', 'a good long passphrase');
  await b.page.click('#decGo');
  await b.page.waitForTimeout(800);
  t('a pasted backup restores the ledger',
    (await b.page.evaluate(() => state.holdings.length)) === 3,
    String(await b.page.evaluate(() => state.holdings.length)));
  await b.ctx.close();

  const c = await fresh(browser, { v:4, cur:'gbp', theme:'light', holdings:[] });
  await open(c.page);
  await c.page.click('#pasteBtn');
  await c.page.fill('#pasteText', 'not a backup at all');
  await c.page.click('#pasteGo');
  await c.page.waitForTimeout(300);
  t('rubbish says so and changes nothing',
    /not a HODL/.test(await c.page.textContent('#keepMsg')) &&
    (await c.page.evaluate(() => state.holdings.length)) === 0,
    await c.page.textContent('#keepMsg'));
  await c.ctx.close();
}

console.log('\n[25b] a wrong passphrase says so and changes nothing');
{
  const {ctx,page} = await fresh(browser, SEED);
  await page.waitForTimeout(400);
  const text = await saveBackup(page, 'the right one');
  await ctx.close();
  const b = await fresh(browser, { v:4, cur:'gbp', theme:'light', holdings:[] });
  b.page.on('dialog', d => d.accept());
  await restore(b.page, text, 'the wrong one');
  t('the ledger is untouched', (await b.page.evaluate(() => state.holdings.length)) === 0);
  t('and it says why', /did not open it/.test(await b.page.textContent('#keepMsg')),
    await b.page.textContent('#keepMsg'));
  await b.ctx.close();
}

await browser.close();
const bad = results.filter(r => !r.pass);
console.log('\n'+(results.length-bad.length)+'/'+results.length+' passed');
process.exit(bad.length ? 1 : 0);
})();
