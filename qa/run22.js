/* Clearing the ledger throws away the figures and keeps the setup. */
const { chromium, fresh, t, results } = require('./harness');

const SEED = { v:4, cur:'eur', theme:'dark', unit:'btc',
  spend:{ cur:'eur', amount:1800 },
  custom:{ name:'pints', cur:'eur', amount:5 },
  stack:{ marks:[{ at:'2026-11-21', due:'2026-11-21', sats:11596583 }] },
  holdings:[
    { id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:0.115 },
    { id:'x1', asset:'XMR', type:'manual', label:'Monero', amount:1.17 },
    { id:'c1', asset:'CASH', type:'cash', label:'Savings', cur:'eur', amount:2500 }
  ]};

const open = async page => {
  await page.click('#setBtn').catch(()=>{});
  await page.evaluate(() => goto('data'));
  await page.waitForTimeout(150);
};

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});

console.log('\n[22] clear the ledger');
{
  const {ctx,page,errs} = await fresh(browser, SEED);
  t('boots clean', errs.length===0, errs.join(' | '));
  await open(page);
  t('the option is on the data screen', await page.isVisible('#clearBtn'));

  page.on('dialog', d => d.accept());
  await page.click('#clearBtn');
  await page.waitForTimeout(80);
  t('one tap only arms it',
    (await page.evaluate(() => state.holdings.length)) === 3,
    'holdings went early');
  t('and says so', /eight seconds/.test(await page.textContent('#clearMsg')),
    await page.textContent('#clearMsg'));

  await page.click('#clearBtn');
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => ({
    holdings: state.holdings.length,
    marks: state.stack.marks.length,
    cur: state.cur, unit: state.unit, theme: state.theme,
    spend: state.spend && state.spend.amount,
    custom: state.custom && state.custom.name
  }));
  t('holdings are gone', after.holdings === 0, JSON.stringify(after));
  t('marks are gone', after.marks === 0, JSON.stringify(after));
  t('currency is kept', after.cur === 'eur', after.cur);
  t('the unit is kept', after.unit === 'btc', after.unit);
  t('living costs go too', after.spend == null, String(after.spend));
  t('your own unit is kept', after.custom === 'pints', String(after.custom));
  t('the look is kept', after.theme === 'dark', after.theme);
  t('it says what it did', /are as you left them/.test(
    await page.textContent('#clearMsg')), await page.textContent('#clearMsg'));
  t('the button goes back to its label',
    (await page.textContent('#clearBtn')) === 'Clear the ledger',
    await page.textContent('#clearBtn'));

  await page.evaluate(() => goto('home'));
  await page.waitForTimeout(150);
  t('the ledger reads empty', /Nothing tallied yet/.test(await page.textContent('#ledger')),
    (await page.textContent('#ledger')).slice(0,60));
  t('still no errors', errs.length===0, errs.join(' | '));
  await ctx.close();
}

console.log('\n[22d] MONTHS does not outlive the costs it counts');
{
  const {ctx,page} = await fresh(browser, Object.assign({}, SEED, {unit:'months'}));
  page.on('dialog', d => d.accept());
  await open(page);
  await page.click('#clearBtn'); await page.waitForTimeout(80);
  await page.click('#clearBtn'); await page.waitForTimeout(300);
  const st = await page.evaluate(() => ({ unit:state.unit, spend:state.spend }));
  t('the costs are gone', st.spend == null, JSON.stringify(st));
  t('and the card is off MONTHS', st.unit === '', JSON.stringify(st));
  await ctx.close();
}

console.log('\n[22b] it is written down, and says nothing to do when empty');
{
  const {ctx,page} = await fresh(browser, SEED);
  page.on('dialog', d => d.accept());
  await open(page);
  await page.click('#clearBtn'); await page.waitForTimeout(80);
  await page.click('#clearBtn'); await page.waitForTimeout(250);
  const stored = await page.evaluate(() => {
    try{ return JSON.parse(localStorage.getItem('assay:v1')); }catch(e){ return null; }
  });
  t('the empty ledger is what was saved',
    stored && stored.holdings && stored.holdings.length === 0, JSON.stringify(stored&&stored.holdings));
  t('and what was kept was saved with it', stored && stored.cur === 'eur' &&
    stored.custom && stored.custom.name === 'pints', JSON.stringify(stored&&stored.custom));
  t('and what was cleared stayed cleared', stored && stored.spend == null,
    JSON.stringify(stored&&stored.spend));
  await page.click('#clearBtn'); await page.waitForTimeout(100);
  t('an empty ledger says there is nothing to clear',
    /already empty/.test(await page.textContent('#clearMsg')),
    await page.textContent('#clearMsg'));
  await ctx.close();
}

console.log('\n[22c] a refused dialog changes nothing');
{
  const {ctx,page} = await fresh(browser, SEED);
  page.on('dialog', d => d.dismiss());
  await open(page);
  await page.click('#clearBtn'); await page.waitForTimeout(80);
  await page.click('#clearBtn'); await page.waitForTimeout(250);
  t('the holdings are still there',
    (await page.evaluate(() => state.holdings.length)) === 3);
  t('and it is disarmed again',
    (await page.textContent('#clearBtn')) === 'Clear the ledger',
    await page.textContent('#clearBtn'));
  await ctx.close();
}

await browser.close();
const bad = results.filter(r => !r.pass);
console.log('\n'+(results.length-bad.length)+'/'+results.length+' passed');
process.exit(bad.length ? 1 : 0);
})();
