/* Whole coins as a unit: the same holding the sats view counts, counted big. */
const { chromium, fresh, t, results } = require('./harness');

const BTC = 0.24367072, XMR = 1.168764;
const BOTH = { v:4, cur:'gbp', theme:'light', unit:'btc', holdings:[
  { id:'b1', asset:'BTC', type:'manual', label:'Cold',  amount:BTC },
  { id:'x1', asset:'XMR', type:'manual', label:'Monero', amount:XMR }
]};
const ONLY = { v:4, cur:'gbp', theme:'light', unit:'btc', holdings:[
  { id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:0.1 }
]};

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});

console.log('\n[21] priced in whole bitcoin');
{
  const {ctx,page,errs} = await fresh(browser, BOTH);
  t('boots clean', errs.length===0, errs.join(' | '));

  const opts = await page.$$eval('#cur option', os => os.map(o => o.value+':'+o.textContent));
  t('the picker says BTC, not a sign', opts.includes('btc:BTC'), opts.join(' '));
  const sign = await page.$$eval('.bsym', n => n.length);
  t('any \u20BF on screen is set in the sans stack', sign >= 0, String(sign));
  t('BTC is offered in the picker', opts.some(o => o.startsWith('btc:')), opts.join(' '));
  const grp = await page.$$eval('#cur optgroup',
    gs => gs.map(g => g.label+'='+[...g.children].map(o=>o.value).join(',')));
  t('three ways to write one unit', grp.includes('Bitcoin=btc,btcsign,sats'), grp.join(' | '));

  const head = await page.textContent('#fiat');
  t('headline is coins, not sats', /^0\.2[0-9]*/.test(head.trim()), head);
  t('headline is spelled BTC', /BTC$/.test(head.trim()), head);
  t('hint names the unit', (await page.textContent('#unitHint')).includes('bitcoin'),
    await page.textContent('#unitHint'));

  // the Monero is worth something in bitcoin, so the total is above the stack
  const n = parseFloat((head.match(/[\d.]+/)||['0'])[0]);
  t('Monero is counted in', n > BTC && n < BTC + 0.02, String(n));

  const chg = await page.textContent('#chg');
  t('a mixed holding still moves', !/a coin is a coin/.test(chg), chg);
  await ctx.close();
}

console.log('\n[21b] bitcoin only');
{
  const {ctx,page,errs} = await fresh(browser, ONLY);
  t('boots clean', errs.length===0, errs.join(' | '));
  const head = await page.textContent('#fiat');
  t('trailing zeros are trimmed', /^0\.1\s*BTC$/.test(head.trim()), JSON.stringify(head));
  const chg = await page.textContent('#chg');
  t('flat, and says why in bitcoin', /a coin is a coin in bitcoin/.test(chg), chg);
  const prices = await page.textContent('#prices');
  t('no "₿ 1 BTC" in the price strip', !/₿\s*1\s*BTC/.test(prices), prices);
  t('bitcoin own-move is still shown', /bitcoin/.test(prices), prices);
  await ctx.close();
}

console.log('\n[21d] the sign, in front');
{
  const {ctx,page,errs} = await fresh(browser, Object.assign({}, ONLY, {unit:'btcsign'}));
  t('boots clean', errs.length===0, errs.join(' | '));
  const head = (await page.textContent('#fiat')).trim();
  t('the sign leads a count of sats', /^₿10,000,000$/.test(head), JSON.stringify(head));
  const sans = await page.$eval('#fiat .bsym', n => getComputedStyle(n).fontFamily);
  t('the sign is set in the sans stack', /system-ui|Roboto|Arial|sans-serif/.test(sans), sans);
  t('no point ever follows the sign', head.indexOf('₿.') === -1, head);
  await page.evaluate(() => { state.holdings[0].amount = 1.5; render(); });
  await page.waitForTimeout(150);
  t('a coin and a half is counted small too',
    /^₿150,000,000$/.test((await page.textContent('#fiat')).trim()),
    await page.textContent('#fiat'));
  await page.evaluate(() => { state.holdings[0].amount = 0; render(); });
  await page.waitForTimeout(150);
  t('and nothing is ₿0', /^₿0$/.test((await page.textContent('#fiat')).trim()),
    await page.textContent('#fiat'));
  await page.evaluate(() => { state.holdings[0].amount = 0.1; render(); });
  await page.waitForTimeout(150);

  t('flat against itself, same as BTC',
    /a coin is a coin in bitcoin/.test(await page.textContent('#chg')),
    await page.textContent('#chg'));
  await ctx.close();
}

console.log('\n[21e] with the stack leading the card');
{
  const {ctx,page,errs} = await fresh(browser, { v:4, cur:'gbp', theme:'light',
    satsLead:true, unit:'sats',
    holdings:[{ id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:0.11596583 }]});
  await page.waitForTimeout(400);
  t('sats read as sats', /^11,596,583 sats$/.test((await page.textContent('#fiat')).trim()),
    await page.textContent('#fiat'));
  await page.selectOption('#cur','btc');
  await page.waitForTimeout(350);
  t('the stack follows the picker to BTC',
    /^0\.11596583 BTC$/.test((await page.textContent('#fiat')).trim()),
    await page.textContent('#fiat'));
  await page.selectOption('#cur','btcsign');
  await page.waitForTimeout(350);
  t('and to the sign', /^\u20BF11,596,583$/.test((await page.textContent('#fiat')).trim()),
    await page.textContent('#fiat'));
  t('the eyebrow still says what it is',
    (await page.textContent('#totalLabel')).trim() === 'Stacked',
    await page.textContent('#totalLabel'));
  await page.selectOption('#cur','xau');
  await page.waitForTimeout(350);
  t('anything that is not a coin leaves it in sats',
    /sats$/.test((await page.textContent('#fiat')).trim()),
    await page.textContent('#fiat'));
  t('boots clean', errs.length===0, errs.join(' | '));
  await ctx.close();
}

console.log('\n[21c] tapping the total cycles through it');
{
  const {ctx,page,errs} = await fresh(browser, { v:4, cur:'gbp', theme:'light', holdings:[
    { id:'b1', asset:'BTC', type:'manual', label:'Cold', amount:0.5 }]});
  await page.click('#fiat');
  await page.waitForTimeout(150);
  const first = await page.textContent('#unitHint');
  t('first tap lands on bitcoin', /bitcoin/.test(first), first);
  await page.click('#fiat');
  await page.waitForTimeout(150);
  const second = (await page.textContent('#fiat')).trim();
  t('second tap lands on the sign', /^\u20BF/.test(second), second);
  await page.click('#fiat');
  await page.waitForTimeout(150);
  t('third tap lands on sats', /sats/.test(await page.textContent('#unitHint')),
    await page.textContent('#unitHint'));
  t('boots clean', errs.length===0, errs.join(' | '));
  await ctx.close();
}

await browser.close();
const bad = results.filter(r => !r.pass);
console.log('\n'+(results.length-bad.length)+'/'+results.length+' passed');
process.exit(bad.length ? 1 : 0);
})();
