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

console.log('\n[8c] cash priced in sats moves with Bitcoin, not Monero');
{
  /* Mock: Bitcoin +2.1% in GBP, Monero -0.8%. Cash held in GBP buys
     1/1.021 - 1 = -2.06% fewer sats. Monero against Bitcoin is -2.84%,
     a different number \u2014 cash must not borrow it. */
  const {ctx,page,errs} = await fresh(browser, { v:4, cur:'gbp', unit:'sats',
    theme:'light', holdings:[
      { id:'b1', asset:'BTC',  type:'manual', label:'Cold',   amount:BTC },
      { id:'x1', asset:'XMR',  type:'manual', label:'Monero', amount:XMR },
      { id:'c1', asset:'CASH', type:'cash',   label:'Savings', cur:'gbp', amount:300 }
    ]});
  t('boots clean priced in sats', errs.length===0, errs.join(' | '));
  const v = await page.evaluate(() => ({
    cash: assetChange('CASH','sats','24h'),
    xmr:  assetChange('XMR','sats','24h'),
    btc:  assetChange('BTC','sats','24h')
  }));
  t('cash in sats is its own move', Math.abs(v.cash - (1/1.021 - 1)*100) < 0.01, v.cash);
  t('cash is not Monero\u2019s move against Bitcoin', Math.abs(v.cash - v.xmr) > 0.5,
    'cash '+v.cash+' vs xmr '+v.xmr);
  t('Bitcoin is flat in sats', v.btc === 0, v.btc);

  const cashRow = await page.evaluate(() =>
    [...document.querySelectorAll('#ledger .group')]
      .map(g => g.textContent.replace(/\s+/g,' ')).find(x => /Cash/i.test(x)) || '');
  t('the ledger shows that figure', /2\.1%/.test(cashRow), cashRow.slice(0,90));
  await ctx.close();
}

console.log('\n[8d] bitcoin priced in sats shows no percentage');
{
  const {ctx,page,errs} = await fresh(browser, { v:4, cur:'gbp', unit:'sats',
    theme:'light', holdings:[
      { id:'b1', asset:'BTC',  type:'manual', label:'Cold',   amount:BTC },
      { id:'x1', asset:'XMR',  type:'manual', label:'Monero', amount:XMR },
      { id:'c1', asset:'CASH', type:'cash',   label:'Savings', cur:'gbp', amount:300 }
    ]});
  t('boots clean', errs.length===0, errs.join(' | '));
  const chips = await page.evaluate(() =>
    [...document.querySelectorAll('#ledger .group-head')].map(h => {
      const c = h.querySelector('.chip');
      return h.querySelector('h2').textContent + '=' + (c ? c.textContent.trim() : '');
    }));
  const bitcoin = chips.find(x => x.indexOf('Bitcoin=') === 0);
  t('bitcoin has no chip in sats', bitcoin === 'Bitcoin=', bitcoin);
  t('monero keeps its chip', chips.some(x => /^Monero=\S/.test(x)), chips.join(' '));
  t('cash keeps its chip', chips.some(x => /^Cash=\S/.test(x)), chips.join(' '));

  // the whole card is not bitcoin here, so it still carries a figure
  const card = await page.textContent('#chg');
  t('the card still shows a figure', /%/.test(card), card.replace(/\s+/g,' '));
  await ctx.close();
}
{
  // bitcoin alone, priced in bitcoin: the card says why instead of zero
  const {ctx,page} = await fresh(browser, { v:4, cur:'gbp', unit:'sats', theme:'light',
    holdings:[{ id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:BTC }] });
  const card = (await page.textContent('#chg')).replace(/\s+/g,' ');
  t('no dead zero on the card', !/0\.00%/.test(card), card);
  t('it says why', /a coin is a coin in sats/.test(card), card);
  t('the period button survives', await page.isVisible('#periodBtn'));
  await ctx.close();
}
{
  // with sats leading, the card is bitcoin only whatever else is held
  const {ctx,page} = await fresh(browser, { v:4, cur:'gbp', unit:'sats', satsLead:true,
    theme:'light', holdings:[
      { id:'b1', asset:'BTC', type:'manual', label:'Cold',   amount:BTC },
      { id:'x1', asset:'XMR', type:'manual', label:'Monero', amount:XMR }] });
  const card = (await page.textContent('#chg')).replace(/\s+/g,' ');
  t('sats lead in sats says why too', /a coin is a coin in sats/.test(card), card);
  await ctx.close();
}
{
  // priced in pounds, nothing changes
  const {ctx,page} = await fresh(browser, { v:4, cur:'gbp', theme:'light', holdings:[
    { id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:BTC }] });
  const chip = await page.textContent('#ledger .group-head .chip');
  const card = (await page.textContent('#chg')).replace(/\s+/g,' ');
  t('bitcoin keeps its chip in pounds', /2\.1%/.test(chip), chip);
  t('and the card its figure', /2\.10%/.test(card), card);
  await ctx.close();
}

await browser.close();
const bad = results.filter(r=>!r.pass);
console.log(bad.length ? '\n'+bad.length+' FAILED' : '\nall '+results.length+' passed');
process.exit(bad.length?1:0);
})();
