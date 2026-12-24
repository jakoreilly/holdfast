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

await Promise.all(['gun', 'sword', 'tech', 'powers', 'necro'].map(async k => {
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(k => {
    newGame(k);
    let t = 0;
    for (let i = 0; i < 60 * 60 * 4 && G.state !== 'over'; i++) {
      if (G.state === 'tree') {
        for (let g = 0; g < 50; g++) {
          const b = [...document.querySelectorAll('#tree .node.can')];
          if (!b.length) break;
          b[Math.floor(Math.random() * b.length)].click();
          document.getElementById('buy').click();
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
}));

// Deep waves: a player who cannot die meets every boss, twist, arena and pickup, with frames drawn along the way.
await Promise.all(['gun', 'sword', 'tech', 'powers', 'necro'].map(async k => {
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(k => {
    newGame(k);
    const bosses = new Set(), twists = new Set(), take = takeDrop;
    let drops = 0;
    takeDrop = o => { drops++; take(o); };
    for (let w = 1; w <= 26; w++) {
      G.wave = w - 1; G.next = [null, 'swarm', 'iron', 'volley', 'blitz', 'keg', 'gold', 'night'][w % 8]; startWave(); G.s.mult = 1 + w * w / 3;
      if (G.twist) twists.add(G.twist);
      for (let i = 0; i < 60 * 25 && G.state === 'play'; i++) {
        G.p.hp = G.s.maxHp; if (G.abilT <= 0) useAbility();
        joy = { id: 0, ox: 0, oy: 0, x: 60 * Math.cos(i / 50), y: 60 * Math.sin(i / 50) };
        for (const e of G.en) if (e.type === 'boss') bosses.add(e.bk);
        update(1 / 60); if (i % 40 === 0) { draw(); hud(); }
      }
      if (G.state === 'between') afterWave();
      if (G.state === 'legend') document.querySelector('#pick [data-l]').click();
    }
    joy = null;
    return { wave: G.wave, bosses: bosses.size, twists: twists.size, drops, nan: [G.score, G.p.x, G.p.y, G.p.hp].some(v => !Number.isFinite(v)) };
  }, k);
  console.log(`deep   ${k.padEnd(6)} ${JSON.stringify(r)}`);
  if (r.wave !== 26 || r.bosses !== 5 || r.twists !== 7 || !r.drops || r.nan) failures.push(`deep ${k}: ${JSON.stringify(r)}`);
  if (errors.length) failures.push(`deep ${k}: page error: ${errors[0]}`);
  await ctx.close();
}));

// A saved run survives a reload with the same cards on offer and is gone once the run ends. Old saves still load.
{
  const { p, ctx, errors } = await page();
  const snap = () => p.evaluate(() => JSON.stringify([G.k, G.wave, G.score, G.s, G.picks, G.rerolls, [...document.querySelectorAll('#pick .t span:first-child')].map(x => x.textContent).sort()]));
  await p.evaluate(() => { newGame('gun'); G.wave = 6; G.score = 1234; UP.gun[0].a(G.s); G.picks.twin = 1; G.state = 'between'; openPick(); });
  const before = await snap();
  await p.reload();
  await p.evaluate(() => document.getElementById('mCont').click());
  const same = await snap() === before;
  const r = await p.evaluate(() => {
    document.getElementById('reroll').click(); const rerolls = G.rerolls;
    const dmg = G.s.dmg, hp = G.p.hp, d = delta(UP.gun[2]); delta(UP.gun[7]); const pure = G.s.dmg === dmg && G.p.hp === hp;
    document.querySelector('#pick [data-i]').click(); const playing = G.state === 'play'; gameOver();
    return { rerolls, d, pure, playing, gone: !save.run };
  });
  console.log(`resume ${JSON.stringify({ same, ...r })}`);
  if (!same || r.rerolls !== 1 || r.d !== 'Damage 10 → 13' || !r.pure || !r.playing || !r.gone) failures.push(`resume: ${JSON.stringify({ same, ...r })}`);
  await p.evaluate(() => localStorage.setItem('holdfast.v1', JSON.stringify({ scores: [{ id: 1, name: 'Old', k: 'sword', score: 999, wave: 9, build: 'x', kills: 1, date: '' }], sigs: { sword: ['a'] }, name: 'Old', feel: 1, zoom2: .8 })));
  await p.reload();
  const old = await p.evaluate(() => ({ n: save.scores.length, zoom: ZOOM, feel: FEEL, name: save.name }));
  if (old.n !== 1 || old.zoom !== .8 || old.feel !== 1 || old.name !== 'Old') failures.push(`old save: ${JSON.stringify(old)}`);
  // Every screen opens, and nothing on it is wider than the phone.
  const wide = await p.evaluate(() => {
    const bad = [], check = id => { const el = document.getElementById(id); if (!el.classList.contains('on') || el.scrollWidth > el.clientWidth) bad.push(id); };
    renderSettings(renderMenu); check('settings'); renderGuide(); check('guide'); renderBoard('all'); check('board'); renderDaily(); check('daily'); renderForge(); check('forge'); renderForge('medals'); check('forge'); renderMenu(); check('menu');
    newGame('tech'); check('tree'); G.scrap = 500; openTree(); if (!buyNode('d1') || buyNode('d3')) bad.push('buying'); openTree(); check('tree');
    document.getElementById('goWave').click(); togglePause(); check('pause'); togglePause();
    G.wave = 5; openLegend(); check('pick'); gameOver(); check('over'); return bad;
  });
  if (wide.length) failures.push(`screens: ${wide}`);
  if (errors.length) failures.push(`resume: page error: ${errors[0]}`);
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

// New enemies: a Splitter leaves shards, a shot Bomber blows up on the enemies around it, a Healer heals,
// a Bomber that reaches you detonates, and the sound setting switches without errors.
{
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(() => {
    newGame('gun'); G.wave = 8; G.toSpawn = 0; G.en = [];
    const at = (t, x, y) => { spawnEnemy(t, { x, y }); return G.en[G.en.length - 1]; };
    const sp = at('splitter', 100, 100); hurt(sp, 1e6, 'gun'); update(1 / 60);
    const shards = G.en.filter(e => e.type === 'shard').length;
    G.en = [];
    const bomb = at('bomber', 300, 300), near = at('grunt', 320, 300); hurt(bomb, 1e6, 'gun');
    const nearHurt = near.hp < near.max;
    G.en = [];
    const heal = at('healer', 200, 200), hurtOne = at('brute', 230, 200); hurtOne.hp = hurtOne.max / 2; heal.shootT = 0;
    update(1 / 60); const healed = hurtOne.hp > hurtOne.max / 2;
    // The gun fires on its own and a lucky critical would kill this one before it arrives, so its shots do nothing here.
    G.en = []; G.p.inv = 0; G.s.mult = 0; const hp0 = G.p.hp;
    const b2 = at('bomber', G.p.x + 40, G.p.y); for (let i = 0; i < 120 && !b2.dead; i++) update(1 / 60);
    const blew = b2.dead && G.p.hp < hp0;
    renderSettings(renderMenu);
    for (const j of [1, 2, 0]) document.querySelector(`#settings [data-r="0"][data-j="${j}"]`).click();
    return { shards, nearHurt, healed, blew, feel: FEEL };
  });
  console.log(`enemy  ${JSON.stringify(r)}`);
  if (r.shards !== 2 || !r.nearHurt || !r.healed || !r.blew || r.feel !== 0) failures.push(`enemies: ${JSON.stringify(r)}`);
  if (errors.length) failures.push(`enemies: page error: ${errors[0]}`);
  await ctx.close();
}

// The seal, fusions, the late enemies, hazards, the Forge and the credit for older saves.
{
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(() => {
    const at = (t, x, y) => { spawnEnemy(t, { x, y }); const e = G.en[G.en.length - 1]; if (e.elite) { e.elite = false; } return e; };
    const fresh = k => { newGame(k); G.wave = 12; G.toSpawn = 0; G.en = []; G.s.mult = 0; G.introQ = []; };
    const out = {};
    fresh('gun'); G.s.mult = 1; G.atkT = 99; G.toSpawn = 1; G.spawnT = 99; G.seal = .999; G.p.hp = 50;
    const near = at('brute', W / 2 + 90, H / 2), far = at('brute', 20, 20); far.spd = 0; update(1 / 60);
    out.seal = G.sealN === 1 && near.hp <= near.max * .51 && far.hp === far.max && G.p.hp > 50;
    G.toSpawn = 0; G.en = [near]; const s0 = G.seal; update(1 / 60); out.noFarm = G.seal === s0;
    fresh('gun'); G.s.mult = 1; const b = at('bulwark', 200, 200); b.face = 0;
    const hit = x => { const h = b.hp = b.max; hurt(b, 2, 'gun', x, 200); return h - b.hp; };
    out.shield = Math.abs(hit(300) - .6) < .01 && Math.abs(hit(100) - 2) < .01;
    const ph = at('phantom', 210, 210); ph.fade = 1; hurt(ph, 1e6, 'gun'); out.phantom = !ph.dead && nearest(210, 210, 5) !== ph;
    G.en = [at('grunt', 100, 100)]; G.p.x = 300; G.p.y = 600; G.haz = [{ k: 'vent', x: 100, y: 100, r: 58, warn: .001, life: 0, tick: 0 }]; const hp = G.p.hp; update(1 / 60);
    out.vent = !G.haz.length && G.p.hp === hp && G.dmgBy.arena > 0;
    G.eb = []; G.en = [at('brute', G.p.x, G.p.y)]; G.freeze = 1; G.p.inv = 0; update(1 / 60); out.frozenSafe = G.p.hp === hp;
    fresh('gun'); G.picks = { pierce: 1, bounce: 1 }; G.state = 'between'; openPick();
    out.fusion = document.querySelector('#pick .card.fuse .t span').textContent === 'Shatter Rounds'; document.querySelector('#pick .card.fuse').click();
    out.taken = G.s.splinter === true && G.state === 'play';
    // every fusion's parts exist
    out.parts = ORDER.every(k => (FUSE[k] || []).every(u => u.need.every(n => UP[k].some(x => x.id === n))));
    save.embers = 200; save.forge = {}; renderForge(); document.querySelector('#forge [data-f=heart]').click(); document.querySelector('#forge [data-f=start]').click();
    newGame('gun'); out.forge = save.embers === 128 && G.s.maxHp === 108 && G.state === 'pick';
    renderForge(); document.getElementById('fReset').click(); out.refund = save.embers === 200;
    return out;
  });
  await p.evaluate(() => localStorage.setItem('holdfast.v1', JSON.stringify({ scores: [{ id: 1, name: 'Old', k: 'sword', score: 999, wave: 12, build: 'x', kills: 1, date: '' }], sigs: {} })));
  await p.reload();
  r.credit = await p.evaluate(() => save.embers === 18);
  console.log(`depth  ${JSON.stringify(r)}`);
  for (const k in r) if (r[k] !== true) failures.push(`depth: ${k}`);
  if (errors.length) failures.push(`depth: page error: ${errors[0]}`);
  await ctx.close();
}

// A daily run is the same for everyone: same waves whatever chance does elsewhere, same cards, its own save, its own scores.
{
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(() => {
    const out = {}, K = k => { for (let i = 1; i < 400; i++) { const d = new Date(2027, 0, i), s = dayStr(d); if (dailyOf(s).k === k) return s; } };
    const day = K('gun'); today = () => day;
    const play = burn => {
      newDaily(); const seen = [];
      for (let w = 0; w < 6; w++) {
        for (let i = 0; i < burn; i++) Math.random();
        G.en = []; for (let i = 0; i < 12; i++) { spawnEnemy(pickType()); const e = G.en[G.en.length - 1]; seen.push(e.type, Math.round(e.x), Math.round(e.y), e.elite); if (burn) spawnEnemy('shard', { x: 9, y: 9 }); }
        G.en = []; G.toSpawn = 0; waveClear(); seen.push(G.next); openPick(); seen.push([...document.querySelectorAll('#pick .t span:first-child')].map(x => x.textContent).join()); document.querySelector('#pick [data-i]').click();
      }
      return JSON.stringify(seen);
    };
    out.same = play(0) === play(7);
    save.run = { v: 1, k: 'gun', wave: 3 }; G.wave = 7; G.score = 500; gameOver();
    out.kept = save.run.wave === 3 && !save.runD && save.daily[day].score === 500 && save.scores.length === 0;
    newDaily(); G.wave = 3; G.score = 100; gameOver(); out.best = save.daily[day].score === 500 && save.daily[day].tries === 2;
    save.forge = { heart: 5 }; newDaily(); out.fair = G.s.maxHp === 100;
    out.rules = Array.from({ length: 300 }, (_, i) => dailyOf('d' + i)).every(d => RULES[d.rule] && !(d.k === 'tech' && RULES[d.rule].cards));
    return out;
  });
  console.log(`daily  ${JSON.stringify(r)}`);
  for (const k in r) if (r[k] !== true) failures.push(`daily: ${k}`);
  if (errors.length) failures.push(`daily: page error: ${errors[0]}`);
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exit(1); }
console.log('PASS');
