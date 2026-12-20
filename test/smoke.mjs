// Smoke test: load the game in headless Chromium, let a simple bot play every loadout for a few
// minutes of game time, and fail on any page error or a run that never gets past wave 1.
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const server = await serve();
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const failures = [];

async function page() {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(url);
  return { p, ctx, errors };
}

for (const k of ['gun', 'sword', 'tech', 'powers', 'necro']) {
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(k => {
    newGame(k);
    let t = 0;
    for (let i = 0; i < 60 * 60 * 4 && G.state !== 'over'; i++) {
      if (G.state === 'tree') {
        for (let g = 0; g < 50; g++) {
          const b = [...document.querySelectorAll('#tree [data-n]:not([disabled])')];
          if (!b.length) break;
          b[Math.floor(Math.random() * b.length)].click();
        }
        document.getElementById('goWave').click();
      }
      if (G.state === 'pick') document.querySelector('#pick [data-i]').click();
      if (G.state === 'between') { afterWave(); continue; }
      if (G.state === 'legend') { document.querySelector('#pick [data-l]').click(); continue; }
      if (G.state === 'play') {
        if (G.abilT <= 0) useAbility();
        update(1 / 60); t += 1 / 60;
      }
    }
    return { wave: G.wave, state: G.state, mins: +(t / 60).toFixed(1) };
  }, k);
  console.log(`${k.padEnd(6)} wave ${r.wave} after ${r.mins} min (${r.state})`);
  if (errors.length) failures.push(`${k}: page error: ${errors[0]}`);
  if (r.wave < 2) failures.push(`${k}: never got past wave 1`);
  await ctx.close();
}

// The board keeps each loadout's own top 50, so a low-scoring loadout is never pushed off.
{
  const { p, ctx, errors } = await page();
  const kept = await p.evaluate(() => {
    save.scores = Array.from({ length: 150 }, (_, i) => ({ id: i, name: 'x', k: 'gun', score: 1e6 + i, wave: 40, build: '', kills: 0, date: '' }));
    newGame('powers'); G.score = 10; gameOver();
    return { powers: save.scores.filter(s => s.k === 'powers').length, gun: save.scores.filter(s => s.k === 'gun').length };
  });
  console.log(`board  kept ${kept.powers} powers and ${kept.gun} gun scores`);
  if (kept.powers !== 1 || kept.gun !== 50) failures.push(`board trim: ${JSON.stringify(kept)}`);
  if (errors.length) failures.push(`board: page error: ${errors[0]}`);
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exit(1); }
console.log('PASS');
