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
      if (['legend', 'relic', 'mastery', 'road'].includes(G.state)) { const b = document.querySelectorAll('#pick [data-l]'); b[Math.floor(Math.random() * b.length)].click(); continue; }
      if (G.state === 'play') {
        if (G.abilT <= 0) useAbility();
        if (Math.random() < .01) sidestep();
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
      G.wave = w - 1; G.next = [null, 'swarm', 'iron', 'volley', 'blitz', 'keg', 'gold', 'night', 'hunt'][w % 9]; startWave(); G.s.mult = 1 + w * w / 3;
      if (G.twist) twists.add(G.twist);
      for (let i = 0; i < 60 * 25 && G.state === 'play'; i++) {
        G.p.hp = G.s.maxHp; if (G.abilT <= 0) useAbility(); if (i % 200 === 0) sidestep();
        joy = { id: 0, ox: 0, oy: 0, x: 60 * Math.cos(i / 50), y: 60 * Math.sin(i / 50) };
        for (const e of G.en) if (e.type === 'boss') bosses.add(e.bk);
        update(1 / 60); if (i % 40 === 0) { draw(); hud(); }
      }
      if (G.state === 'between') afterWave();
      while (['legend', 'relic', 'mastery', 'road'].includes(G.state)) document.querySelector('#pick [data-l]:last-of-type').click();
    }
    joy = null;
    return { wave: G.wave, bosses: bosses.size, twists: twists.size, drops, nan: [G.score, G.p.x, G.p.y, G.p.hp].some(v => !Number.isFinite(v)) };
  }, k);
  console.log(`deep   ${k.padEnd(6)} ${JSON.stringify(r)}`);
  if (r.wave !== 26 || r.bosses !== 5 || r.twists !== 8 || !r.drops || r.nan) failures.push(`deep ${k}: ${JSON.stringify(r)}`);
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
    renderSettings(renderMenu); check('settings'); renderGuide(); check('guide'); renderBoard('all'); check('board'); renderDaily(); check('daily'); renderForge(); check('forge'); renderForge('medals'); check('forge'); renderOaths(); check('oaths'); save.st.best.gun = 12; renderOaths(); check('oaths'); renderMenu(); check('menu');
    newGame('tech'); check('tree'); G.scrap = 500; openTree(); if (!buyNode('d1') || buyNode('d3')) bad.push('buying'); openTree(); check('tree');
    document.getElementById('goWave').click(); togglePause(); check('pause'); togglePause();
    G.wave = 5; openLegend(); check('pick'); G.wave = 8; for (const f of [openRoad, openRelic, openMastery]) { f(); check('pick'); } gameOver(); check('over'); return bad;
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
        G.en = []; G.toSpawn = 0; waveClear(); seen.push(G.next); afterWave(); while (G.state !== 'pick') { seen.push(G.state, [...document.querySelectorAll('#pick .t span:first-child')].map(x => x.textContent).join()); document.querySelector('#pick [data-l]').click(); } seen.push([...document.querySelectorAll('#pick .t span:first-child')].map(x => x.textContent).join()); document.querySelector('#pick [data-i]').click();
      }
      return JSON.stringify(seen);
    };
    out.same = play(0) === play(7);
    save.run = { v: 1, k: 'gun', wave: 3 }; G.wave = 7; G.score = 500; gameOver();
    out.kept = save.run.wave === 3 && !save.runD && save.daily[day].score === 500 && save.scores.length === 0;
    newDaily(); G.wave = 3; G.score = 100; gameOver(); out.best = save.daily[day].score === 500 && save.daily[day].tries === 2;
    save.forge = { heart: 5 }; save.st.best.gun = 20; save.oaths = ['frail', 'still']; newDaily(); out.fair = G.s.maxHp === 100 && !G.oaths.length;
    out.rules = Array.from({ length: 300 }, (_, i) => dailyOf('d' + i)).every(d => RULES[d.rule] && !(d.k === 'tech' && RULES[d.rule].cards));
    return out;
  });
  console.log(`daily  ${JSON.stringify(r)}`);
  for (const k in r) if (r[k] !== true) failures.push(`daily: ${k}`);
  if (errors.length) failures.push(`daily: page error: ${errors[0]}`);
  await ctx.close();
}

// Sidestep, relics, masteries, champions, roads and oaths.
{
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(() => {
    const out = {}, step = n => { for (let i = 0; i < n; i++) update(1 / 60); };
    const fresh = (k, w) => { newGame(k); if (G.state !== 'play') startWave(); G.wave = w || 12; G.toSpawn = 1; G.spawnT = 1e9; G.en = []; G.hazT = 1e9; G.introQ = []; G.atkT = 1e9; };
    const at = (t, x, y) => { spawnEnemy(t, { x, y }); const e = G.en[G.en.length - 1]; e.elite = false; e.max = e.hp = ET[t].hp * hpScale(G.wave); e.spd = 0; return e; };
    // a sidestep moves you, takes no damage, counts one close call and gives the ability a push
    fresh('gun'); G.p.x = 100; G.p.fx = 1; G.p.fy = 0; G.p.moving = true; G.abilT = 10; at('brute', 140, G.p.y); const hp = G.p.hp, x0 = G.p.x;
    sidestep(); sidestep(); step(8); out.step = G.p.x > x0 + 80 && G.p.hp === hp && G.closeN === 1 && G.abilT < 8; step(60); out.stepOver = !G.roll && G.stepT > 2;
    G.en = []; at('brute', G.p.x, G.p.y); G.p.inv = 0; step(1); out.hurtAgain = G.p.hp < hp;
    // every relic and mastery can be taken, shows its words, and survives a save
    out.taken = true;
    for (const k of ORDER) for (const u of RELICS.concat(MASTERY[k])) { fresh(k); u.a(G.s); if (JSON.stringify(G.s) !== JSON.stringify(JSON.parse(JSON.stringify(G.s))) || !NAMES[u.id] || typeof delta(u) !== 'string') out.taken = false; useAbility(); at('grunt', 100, 100); step(300); }
    // relic damage maths, critical hits off
    const rand = Math.random; Math.random = () => .99;
    fresh('gun'); const e = at('brute', 100, 100), hit = () => { e.hp = e.max; hurt(e, 1, 'gun'); return +(e.max - e.hp).toFixed(3); };
    const plain = hit(); G.s.rTooth = true; const tooth = hit(); G.s.rTooth = false; G.s.rRoot = true; G.still = 1; const root = hit(); G.s.rRoot = false; G.s.rChain = true; G.combo = 200; const chain = hit(); G.s.rChain = false; G.s.rCandle = true; G.p.hp = 10; const candle = hit();
    G.s.rCandle = false; const w = at('grunt', 120, 100); w.champ = 'warding'; G.ward = w; const ward = hit();
    out.maths = JSON.stringify([plain, tooth, root, chain, candle, ward]) === '[1,1.4,1.35,1.3,1.5,0.5]';
    fresh('powers'); G.s.rEmber = true; const near = at('brute', G.p.x + 100, G.p.y); damagePlayer(5, 'x'); out.ember = Math.abs(near.hp / near.max - .75) < .01;
    Math.random = rand;
    fresh('powers'); G.s.mShat = true; const sh = at('brute', 100, 100); G.freeze = .01; step(1); out.shatter = sh.hp < sh.max;
    fresh('gun'); G.s.mNova = true; useAbility(); const n1 = G.bul.length; step(10); G.bul = []; G.abilActive = 0; step(20); const n2 = G.bul.length; out.nova = n1 === 24 && n2 === 24;
    fresh('necro'); G.s.mHost = true; useAbility(); out.host = G.min.length === 6;
    // the four champions, and what a hunt leaves behind
    const seen = new Set(); for (let i = 0; i < 80; i++) { newGame('gun'); G.wave = 8; G.next = 'hunt'; startWave(); seen.add(G.en[0].champ); if (G.en.length !== 1) out.champOne = false; }
    out.champs = seen.size === 4;
    fresh('gun'); const c = at('grunt', 200, 200); Object.assign(c, { champ: 'bursting', q: 4 }); c.hp = c.max * .7; step(1); const shots = G.eb.length; step(1); out.burst = shots === 10 && G.eb.length === 10;
    c.champ = 'calling'; c.in = true; c.callT = 0; step(1); out.call = G.en.filter(x => x.type === 'shard').length === 2;
    // roads: the choice comes twice in five waves, sets the next wave, and pays only when that wave is cleared
    out.when = [...Array(20).keys()].filter(roadWave).join() === '4,7,9,12,14,17,19';
    newGame('gun'); G.wave = 3; G.state = 'play'; waveClear(); out.noTwist = G.next === null; afterWave(); out.road = G.state === 'road' && save.run.stage === 'road';
    const pick = [...document.querySelectorAll('#pick [data-l]')][1]; pick.click(); out.next = G.state === 'pick' && !!TWISTS[G.next] && G.reward === 'relic' && !G.due;
    document.querySelector('#pick [data-i]').click(); out.onWave = G.wave === 4 && !!G.twist; G.en = []; waveClear(); afterWave(); out.relic = G.state === 'relic' && G.roadN === 1;
    return out;
  });
  // closing the game on the relic screen brings the same three relics back
  const offer = () => p.evaluate(() => [...document.querySelectorAll('#pick .t span:first-child')].map(x => x.textContent).sort().join());
  const a = await offer(); await p.reload(); await p.evaluate(() => document.getElementById('mCont').click()); r.kept = a === await offer() && a.split(',').length === 3;
  Object.assign(r, await p.evaluate(() => {
    const out = {}; document.querySelector('#pick [data-l]').click(); out.held = RELICS.filter(u => G.picks[u.id]).length === 1 && !G.due && G.state === 'pick';
    G.extra = 1; openPick(); document.querySelector('#pick [data-i]').click(); out.two = G.state === 'pick'; document.querySelector('#pick [data-i]').click(); out.twoDone = G.state === 'play';
    G.wave = 7; G.en = []; waveClear(); afterWave(); out.mastery = G.state === 'mastery'; document.querySelector('#pick [data-l]').click(); out.once = G.state === 'pick' || G.state === 'road';
    // oaths: closed until wave 10 has been reached, then they bite and they pay
    G = null; save.run = null; save.st.best = {}; save.oaths = ['frail', 'still', 'cold']; newGame('gun'); out.closed = !G.oaths.length;
    save.st.best = { gun: 12 }; newGame('gun'); sidestep(); G.seal = .5; G.p.x = W / 2; G.p.y = H / 2; G.en = []; for (let i = 0; i < 4; i++) spawnEnemy('brute', { x: 20, y: 20 }); update(1 / 60);
    out.oaths = G.s.maxHp === 67 && !G.roll && G.seal === .5 && getComputedStyle(document.getElementById('step')).display === 'none';
    save.sigs.gun = ['none']; G.score = 1000; gameOver(); out.pays = save.scores[0].score === 1450 && save.scores[0].oaths === 3;
    return out;
  }));
  console.log(`new    ${JSON.stringify(r)}`);
  for (const k in r) if (r[k] !== true) failures.push(`new systems: ${k}`);
  if (errors.length) failures.push(`new systems: page error: ${errors[0]}`);
  await ctx.close();
}

// The siege: the Besieger's three phases and armour, the win, crowns and ranks, and the run carrying on afterwards.
{
  const { p, ctx, errors } = await page();
  const r = await p.evaluate(() => {
    const out = {}, step = n => { for (let i = 0; i < n; i++) update(1 / 60); };
    const siege = (k, rank) => { save.siege[k] = rank; save.rank[k] = rank; newGame(k); if (G.state !== 'play') startWave(); G.wave = 29; G.next = null; startWave(); G.p.hp = G.s.maxHp = 1e9; G.atkT = 1e9; G.introQ = []; return G.en.find(e => e.bk === FINAL); };
    const b = siege('gun', 0); out.alone = G.en.length === 1 && b.ph === 0;
    step(1); hurt(b, 1e12, 'gun'); out.armour = b.hp > b.max * .9 && b.ph === 0;
    const strike = () => { b.fade = 0; b.plate = b.max; hurt(b, 1e12, 'gun'); };
    strike(); out.gate = b.ph === 1 && Math.abs(b.hp / b.max - 2 / 3) < .001 && b.fade > 0; const held = b.hp; hurt(b, 1e12, 'gun'); out.guard = b.hp === held;
    // each phase uses every move it has, and draws without error
    const used = [new Set(), new Set(), new Set()];
    for (const ph of [0, 1, 2]) { b.ph = ph; b.fade = 0; b.in = true; for (let i = 0; i < 60 * 25; i++) { G.p.inv = 1; const eb = G.eb.length; update(1 / 60); if (b.charge > 0) used[ph].add('ram'); if (b.beam > 0) used[ph].add('beam'); if (b.spir > 0) used[ph].add('spiral'); if (G.eb.length > eb + 5) used[ph].add('shots'); if (i % 60 === 0) { draw(); hud(); } } }
    out.moves = used[0].has('ram') && used[0].has('shots') && used[1].has('beam') && used[2].has('ram') && used[2].has('spiral') && used[2].has('beam');
    b.ph = 1; b.hp = b.max * .4; strike(); out.last = b.ph === 2; for (let i = 0; i < 5; i++) spawnEnemy('brute'); G.toSpawn = 50; strike(); step(1);
    out.won = G.won && G.state === 'between' && !G.en.length && save.siege.gun === 1 && G.p.hp > 0;
    afterWave(); out.screen = G.state === 'won' && save.run.stage === 'won';
    return out;
  });
  await p.reload();
  Object.assign(r, await p.evaluate(() => {
    const out = {}; document.getElementById('mCont').click(); out.kept = G.state === 'won' && G.won;
    document.getElementById('wGo').click(); out.goOn = G.state === 'legend'; G.wave = 34; startWave(); out.pair = G.wave === 35 && G.en.length === 2 && G.en.every(e => e.bk < CYCLE); G.p.hp = 0; gameOver(); out.late = /won the siege, then fell on wave 35/.test(document.getElementById('over').textContent);
    // finishing there scores the run as a win; a chosen rank bites and pays; a rank not yet open cannot be used
    save.sigs.gun = ['none']; newGame('gun'); G.wave = 30; G.won = true; G.score = 1000; G.state = 'between'; afterWave(); document.getElementById('wEnd').click(); out.finish = save.scores.some(s => s.won && s.wave === 30 && s.score === 1000);
    save.siege.gun = 1; save.rank.gun = 5; newGame('gun'); out.shut = G.rank === 1;
    const hp = hpScale(5); G.rank = 0; out.harder = Math.abs(hp / hpScale(5) - 1.25) < .001; G.rank = 2; G.wave = 4; G.score = 1000; G.state = 'play'; gameOver(); out.pays = save.scores.some(s => s.rank === 2 && s.score === 1300);
    save.siege.gun = 5; save.rank.gun = 5; newGame('gun'); G.wave = 29; startWave(); out.brings = G.en.length === 2;
    today = () => { for (let i = 1; ; i++) { const s = dayStr(new Date(2027, 0, i)); if (dailyOf(s).k === 'gun') return s; } };
    const c = save.siege.gun; newDaily(); out.dailyRank = G.rank === 0; G.wave = 29; startWave(); G.en[0].ph = 2; G.en[0].plate = 1e12; hurt(G.en[0], 1e12, 'gun'); update(1 / 60); afterWave(); document.getElementById('wEnd').click(); out.daily = save.daily[today()].won && save.siege.gun === c;
    const wide = id => { const el = document.getElementById(id); return !el.classList.contains('on') || el.scrollWidth > el.clientWidth; };
    renderSiege(); out.fits = !wide('siege'); newGame('sword'); G.wave = 30; G.won = true; G.state = 'between'; openWon(); out.fits2 = !wide('pick');
    return out;
  }));
  console.log(`siege  ${JSON.stringify(r)}`);
  for (const k in r) if (r[k] !== true) failures.push(`siege: ${k}`);
  if (errors.length) failures.push(`siege: page error: ${errors[0]}`);
  await ctx.close();
}

// A backup code brings everything back in an empty browser, and a damaged or doctored one changes nothing.
{
  const { p, ctx, errors } = await page();
  const a = await p.evaluate(async () => {
    save.scores = Array.from({ length: 60 }, (_, i) => ({ id: i, name: 'Zoë', k: ORDER[i % 5], score: 1000 + i, wave: 9, build: 'Twin Barrels ×2, ⚗️ Gatling', kills: 5, oaths: 1, won: i > 50, rank: 1, date: '2026-12-26' }));
    Object.assign(save, { embers: 321, siege: { gun: 3 }, rank: { gun: 2 }, forge: { heart: 2 }, medals: { boss: 1 }, name: 'Zoë', sigs: { gun: ['twin+hot'] }, daily: { '2026-12-26': { k: 'gun', rule: 1, score: 5, wave: 3, tries: 1, won: true } } });
    save.st.best = { gun: 41 }; persist(); return { code: await packSave(), same: JSON.stringify(cleanSave(save)) };
  });
  const two = await page();
  const load = async t => { await two.p.evaluate(() => renderBackup(renderMenu)); await two.p.fill('#bkIn', t); await two.p.click('#bkLoad'); await two.p.waitForFunction(() => document.getElementById('bkMsg').style.display === 'block'); return two.p.textContent('#bkMsg'); };
  const r = { short: /missing or changed/.test(await load(a.code.slice(0, 60) + a.code.slice(70))), junk: /not a Holdfast/.test(await load('hello')), untouched: await two.p.evaluate(() => save.scores.length === 0 && document.getElementById('bkLoad').textContent === 'Check the code') };
  r.told = /60 scores, 321 embers, 1 medals and 3 crowns/.test(await load(a.code.replace(/(.{50})/g, '$1\n')));
  r.fits = await two.p.evaluate(() => { const el = document.getElementById('backup'); return el.scrollWidth <= el.clientWidth; });
  await Promise.all([two.p.waitForNavigation(), two.p.click('#bkLoad')]);
  r.back = await two.p.evaluate(() => JSON.stringify(cleanSave(save))) === a.same;
  // hostile fields come out as plain numbers and known names only
  r.clean = await two.p.evaluate(() => { const c = cleanSave({ scores: [{ k: 'gun', score: '<img>', wave: '<b>', name: 7 }, { k: 'nope' }, null], daily: { x: { k: 'gun', rule: 0 }, '2026-01-01': { k: 'zzz', rule: 0 } }, forge: { heart: 999, evil: 1 }, siege: 'x', set: null, sigs: { gun: [1] } }); return c.scores.length === 1 && c.scores[0].score === 0 && c.scores[0].wave === 0 && !Object.keys(c.daily).length && c.forge.heart === 5 && !c.forge.evil && !JSON.stringify(c).includes('<'); });
  console.log(`backup ${JSON.stringify(r)}`);
  for (const k in r) if (r[k] !== true) failures.push(`backup: ${k}`);
  for (const e of errors.concat(two.errors)) failures.push(`backup: page error: ${e}`);
  await ctx.close(); await two.ctx.close();
}

// The sidestep button works with a second thumb while the first one steers, and sits clear of the ability button.
{
  const { p, ctx, errors } = await page();
  await p.evaluate(() => newGame('gun'));
  const s = await p.locator('#step').boundingBox(), a = await p.locator('#abil').boundingBox();
  await p.evaluate(() => { document.getElementById('c').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 100, clientY: 700, bubbles: true })); });
  await p.touchscreen.tap(s.x + s.width / 2, s.y + s.height / 2);
  const ok = await p.evaluate(() => G.stepT > 0 && !!joy && joy.id === 7);
  if (!ok || s.y + s.height > a.y || s.width < 44) failures.push(`step button: ${JSON.stringify({ ok, s, a })}`);
  if (errors.length) failures.push(`step button: page error: ${errors[0]}`);
  console.log(`button ${JSON.stringify({ ok })}`);
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exit(1); }
console.log('PASS');
