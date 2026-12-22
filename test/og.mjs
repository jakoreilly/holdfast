// Rebuilds og.jpg, the 1200x630 picture shown when someone shares the link. The game draws the scene itself,
// so it always matches the current look. Usage: node test/og.mjs [out.jpg]
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const server = await serve(), browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto(`http://127.0.0.1:${server.address().port}/`);
await p.evaluate(() => {
  ZOOM = 1.75; resize(); // about 686 x 360 game units, so the figures still read in a small preview
  newGame('gun'); G.wave = 9; G.next = null; startWave(); G.toSpawn = 0; G.en = []; G.s.shots = 3;
  const add = (t, x, y) => { spawnEnemy(t, { x, y }); G.en[G.en.length - 1].elite = false; };
  Object.assign(G.p, { x: 500, y: 205 });
  add('boss', 612, 92); add('brute', 640, 235); add('splitter', 560, 318); add('bomber', 655, 318); add('spitter', 470, 45);
  add('grunt', 410, 110); add('grunt', 430, 320); add('runner', 545, 28); add('healer', 660, 165); add('runner', 385, 60);
  for (let i = 0; i < 14; i++) update(1 / 60);
  G.txt = []; G.shake = 0; G.paused = true; draw();

  document.querySelectorAll('body > :not(#c):not(script)').forEach(e => e.style.display = 'none');
  const o = document.createElement('div');
  o.style.cssText = 'position:fixed;inset:0;padding:0 0 0 72px;display:flex;flex-direction:column;justify-content:center;background:linear-gradient(90deg,rgba(8,10,16,.94) 0,rgba(8,10,16,.86) 38%,transparent 62%)';
  o.innerHTML = '<h1 style="font-size:92px;letter-spacing:.08em;text-align:left;margin:0">HOLDFAST</h1>' +
    '<p style="font-size:33px;line-height:1.35;margin:18px 0 34px;color:#eef2f8">Hold the centre.<br>Outlast the waves.</p><div id="ogH" style="display:flex;gap:12px"></div>' +
    '<p style="font-size:27px;font-weight:800;margin:34px 0 0;color:#ffd166">Play free in your browser</p>';
  document.body.append(o);
  for (const k of ORDER) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 92; c.style.cssText = `border:2px solid ${LO[k].color};border-radius:18px;background:#161c27`;
    g.translate(45, 48); g.scale(1.65, 1.65); drawHero(g, k, 14, { aim: -.5, t: 0, recoil: 0 });
    document.getElementById('ogH').append(c);
  }
});
await p.waitForTimeout(300);
await p.screenshot({ path: process.argv[2] || 'og.jpg', type: 'jpeg', quality: 88 });
await browser.close();
server.close();
if (errors.length) { console.error(errors[0]); process.exit(1); }
