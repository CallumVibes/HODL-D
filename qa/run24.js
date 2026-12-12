/* A device that cannot save must still redraw. Every caller does
   `await save(); render();`, so a throwing write used to take the redraw
   with it: the picker moved, the figure did not, and nothing said why. */
const { chromium, fresh, t, results } = require('./harness');

const SEED = { v:4, cur:'gbp', theme:'light', unit:'sats',
  holdings:[{ id:'a', asset:'BTC', type:'manual', label:'Cold', amount:0.115 }] };

const fill = page => page.evaluate(() => {
  const real = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (k, v) => {
    if(k === 'assay:v1'){ const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; }
    return real(k, v);
  };
});

(async () => {
const browser = await chromium.launch({args:['--no-sandbox']});

console.log('\n[24] a full device still works, and says it is full');
{
  const {ctx,page,errs} = await fresh(browser, SEED);
  await page.waitForTimeout(300);
  await fill(page);

  await page.selectOption('#cur','btc');
  await page.waitForTimeout(400);
  t('the unit still changes the total', /0\.115\s*BTC/.test(await page.textContent('#fiat')),
    await page.textContent('#fiat'));
  t('nothing was thrown at the page', errs.length === 0, errs.join(' | '));
  t('it says saving has stopped', /out of room/.test(await page.textContent('#saveFlag')),
    await page.textContent('#saveFlag'));

  await page.selectOption('#cur','btcsign');
  await page.waitForTimeout(400);
  t('and keeps working after that', /₿11,500,000/.test(await page.textContent('#fiat')),
    await page.textContent('#fiat'));

  await page.evaluate(() => goto('diag'));
  await page.waitForTimeout(700);
  const diag = await page.textContent('#screen');
  t('diagnostics names the failure', /QuotaExceededError/.test(diag));
  t('diagnostics shows what it is priced in', /Priced in/.test(diag));
  await ctx.close();
}

console.log('\n[24b] a device that can save says nothing');
{
  const {ctx,page,errs} = await fresh(browser, SEED);
  await page.waitForTimeout(300);
  await page.selectOption('#cur','btc');
  await page.waitForTimeout(400);
  t('the flag stays out of the way',
    (await page.getAttribute('#saveFlag','class')).includes('hidden'),
    await page.getAttribute('#saveFlag','class'));
  t('the unit is written down',
    JSON.parse(await page.evaluate(() => localStorage.getItem('assay:v1'))).unit === 'btc');
  await page.evaluate(() => goto('diag'));
  await page.waitForTimeout(700);
  t('diagnostics says saving works', /working/.test(await page.textContent('#screen')));
  t('no errors', errs.length === 0, errs.join(' | '));
  await ctx.close();
}

await browser.close();
const bad = results.filter(r => !r.pass);
console.log('\n'+(results.length-bad.length)+'/'+results.length+' passed');
process.exit(bad.length ? 1 : 0);
})();
