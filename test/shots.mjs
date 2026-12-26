// Screenshots of the main screens and a staged fight in each arena. Usage: node test/shots.mjs <out folder>
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { serve } from './serve.mjs';

const out = process.argv[2] || 'test-results';
mkdirSync(out, { recursive: true });
const server = await serve(), url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();

// Play a few seconds of wave w with a mid-run build, then hold the picture still.
const BUILD = {
  gun: 'G.s.shots=3;G.s.splash=45', sword: 'G.s.reach=112;G.s.arc=3.7', powers: 'G.s.aura=20;G.s.jumps=6', necro: 'G.s.maxMin=9;G.s.raise=.9',
  tech: 'G.s.drones=3;G.s.sentries=3;G.s.shield=1;G.s.mines=1;G.s.rockets=true;G.shieldUp=true;placeSentries()',
};
const fight = (k, w, secs) => `newGame('${k}');G.wave=${w - 1};G.next=null;startWave();G.s.mult=${1 + w * .5};${BUILD[k]};
  for(let i=0;i<${secs * 60}&&G.state==='play';i++){G.p.hp=G.s.maxHp*.7;joy={id:0,ox:200,oy:700,x:200+45*Math.cos(i/60),y:700+45*Math.sin(i/60)};update(1/60)}
  G.combo=Math.max(G.combo,24);G.comboT=2;hud();G.paused=true;draw()`;
const shots = {
  menu: `renderMenu()`, guide: `renderGuide()`, settings: `renderSettings(renderMenu)`, pause: `newGame('gun');togglePause()`,
  pick: `newGame('gun');G.wave=7;G.score=8420;G.next='swarm';UP.gun[0].a(G.s);G.picks={twin:1,hot:2};G.state='between';openPick(['twin','hot','trigger'])`,
  legend: `newGame('necro');G.wave=5;G.state='between';openLegend()`,
  road: `newGame('gun');G.wave=8;G.picks={twin:2,Rroot:1,Msiege:1};G.state='between';openRoad(['quiet:','hunt:relic','keg:card'])`,
  relic: `newGame('sword');G.wave=9;G.picks={long:2,wide:1};G.state='between';openRelic(['Rglass','Rcrown','Rroot'])`,
  mastery: `newGame('powers');G.wave=7;G.picks={chain:2};G.state='between';openMastery()`,
  oaths: `save.st.best.gun=14;save.oaths=['frail','swift'];renderOaths()`, menu2: `save.st.best.gun=14;save.oaths=['frail','swift'];save.embers=134;newGame('gun');G.wave=6;G.state='between';openPick();G=null;renderMenu()`,
  tree: `newGame('tech');G.wave=6;G.scrap=40;G.picks={p2:1,d1:1};G.state='between';openTree();document.querySelector('[data-n=d2]').click()`,
  over: `newGame('sword');G.wave=12;G.score=23110;G.kills=311;G.best=64;G.untouched=3;G.picks={long:3,wide:2,leech:1};gameOver()`,
  'play-siege': fight('gun', 30, 9).replace('G.s.mult=16', 'G.s.mult=3'), siege: `menuK='sword';save.siege={sword:2,gun:1};save.rank={sword:1};renderSiege()`, backup: `renderBackup(renderMenu)`,
  won: `newGame('sword');G.wave=30;G.won=true;G.score=184220;G.kills=1310;G.best=140;G.untouched=6;G.closeN=22;G.picks={long:3,wide:2,leech:1,Fcycl:1};G.state='between';openWon()`,
  'play-gun': fight('gun', 9, 9), 'play-hunt': fight('gun', 9, 4).replace('G.next=null', "G.next='hunt';G.reward='relic'").replace('G.s.mult=5.5', 'G.s.mult=1'), 'play-boss': fight('gun', 5, 6).replace('G.s.mult=3.5', 'G.s.mult=.5'), 'play-ram': fight('sword', 10, 5.4).replace('G.s.mult=6', 'G.s.mult=1'), 'play-sword': fight('sword', 13, 8),
  'play-tech': fight('tech', 10, 7), 'play-powers': fight('powers', 18, 7), 'play-necro': fight('necro', 24, 8),
};
await Promise.all(Object.entries(shots).map(async ([name, js]) => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log(name, 'ERROR', e.message));
  await p.goto(url);
  await p.evaluate(js);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
}));
await browser.close();
server.close();
