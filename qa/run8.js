/* The headline and the money beside it must measure the same holding.
   With sats leading, that is the Bitcoin stack alone. */
const { chromium, fresh, t, results } = require('./harness');

const BTC = 0.24367072, XMR = 1.168764, BPX = 56535, XPX = 307;
const SEED = { v:4, cur:'gbp', theme:'light', satsLead:true, holdings:[
  { id:'b1', asset:'BTC', type:'manual', label:'Cold',  amount:BTC },
  { id:'x1', asset:'XMR', type:'manual', label:'Monero', amount:XMR }
]};
const num = s => parseFloat(String(s).replace(/[^0-9.]/g,''));

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});

console.log('\n[8] sats headline and money aside agree');
{
  const {ctx,page,errs} = await fresh(browser, SEED);
  t('boots clean with both coins', errs.length===0, errs.join(' | '));

  const head = await page.textContent('#fiat');
  t('headline is the sat count', num(head)===24367072, head);

  const line = await page.textContent('#stackLine');
  const worth = num((line.match(/worth\s*£([\d,.]+)/)||[])[1]||'0');
  t('worth is Bitcoin only', Math.abs(worth - BTC*BPX) < 0.02,
    worth+' vs '+(BTC*BPX).toFixed(2));
  t('worth excludes the Monero', Math.abs(worth - (BTC*BPX + XMR*XPX)) > 1,
    'still counting ɱ '+(XMR*XPX).toFixed(2));

  // 2.1% is Bitcoin's 24h move in the mock; Monero's is -0.8%
  const chg = await page.textContent('#chg');
  t('change is Bitcoin’s move, not a blend', /2\.10%/.test(chg), chg);

  const coins = await page.textContent('.coinline');
  t('the Monero is still shown as a holding', coins.includes('1.168764'), coins);
  await ctx.close();
}

console.log('\n[8b] Total held still counts everything');
{
  const {ctx,page} = await fresh(browser, Object.assign({}, SEED, {satsLead:false}));
  const head = await page.textContent('#fiat');
  t('headline is the whole portfolio',
    Math.abs(num(head) - (BTC*BPX + XMR*XPX)) < 1, head);
  await ctx.close();
}

await browser.close();
const bad = results.filter(r=>!r.pass);
console.log(bad.length ? '\n'+bad.length+' FAILED' : '\nall '+results.length+' passed');
process.exit(bad.length?1:0);
})();
