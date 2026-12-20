<p align="center"><img src="icon.svg" width="96" alt=""></p>
<h1 align="center">Holdfast</h1>
<p align="center"><b>Hold the centre against endless waves.</b><br>
A wave-survival game for phone or desktop, in a single HTML file. No install, no ads, no sign-in.</p>
<p align="center"><a href="https://jakoreilly.github.io/holdfast/"><b>▶ Play it now</b></a></p>
<p align="center">
  <img src="docs/menu.png" width="240" alt="Loadout menu">
  <img src="docs/play.png" width="240" alt="Endless Ammo on wave 15">
  <img src="docs/necro.png" width="240" alt="A Necromancer horde on wave 14">
  <img src="docs/tree.png" width="240" alt="The Tech Tree between waves">
</p>

## How to play

Drag anywhere to move; on a keyboard use WASD or the arrow keys. Attacks fire on their own. Tap the round button (or press Space) for your loadout's ability, and Esc pauses.

Clear a wave and you pick an upgrade. Every fifth wave brings a boss, and beating it earns a ★ boss reward, which can be taken once per run. From wave 20 the bosses come in pairs.

## Loadouts

| | Loadout | Plays like | Ability |
|---|---|---|---|
| 🔫 | **Endless Ammo** | Auto-fires at the nearest enemy. Stack barrels, piercing and ricochet. | Bullet Storm |
| 🗡️ | **Magic Sword** | Close range and brutal. Wide arcs, lifesteal, sword waves. | Blade Dash |
| 🛠️ | **Tech Tree** | Starts weak and spends scrap on drones, sentries, shields and mines. | Overclock |
| ⚡ | **Super Powers** | Chain lightning, a fire aura, telekinesis and healing. | Time Freeze |
| 💀 | **Necromancer** | Fallen enemies rise as ghosts that fight for you and draw enemies off you. Grow the horde. | Grave Call |

## Scoring

- Kills score more while a combo is running, and kills made with your ability score double.
- An untouched wave pays a large bonus.
- **Fresh Strategy:** the first time you try an exact mix of upgrades with a loadout, the run earns 15% extra, so it pays to experiment.
- High scores stay in your browser, with the top 50 kept for each loadout.

## Enemies

| From wave | Enemy | What it does |
|---|---|---|
| 1 | Grunt | Walks at you. |
| 2 | Runner | Small and fast. |
| 3 | Brute | Slow, tough and hits hard. |
| 4 | Spitter | Keeps its distance and shoots. |
| 6 | Splitter | Breaks into two fast shards when killed. |
| 7 | Bomber | Stops beside you and blows up. Kill it first and the blast hits the enemies around it instead. |
| 9 | Healer | Hangs back and heals the enemies near it. Kill it first. |
| 5, 10, 15… | Boss | Fires rings of shots. Two at a time from wave 20. |

Each new enemy is named on screen the first time you meet it.

## Sound and vibration

The 🔊 button at the top cycles sound and vibration, vibration only, and silent. Your choice is remembered. All sounds are generated in the browser, so there is nothing extra to download.

## Endless mode

Enemies keep getting tougher, and from wave 10 their health compounds every wave. Once a loadout's own upgrades run low, **Overdrive** (×1.15 to all damage, stackable forever) appears on the upgrade screen. On the Tech Tree it opens at wave 25. With it, a good build can keep going indefinitely.

## Install and play offline

Open the game in your phone's browser and choose **Add to Home screen**. It runs full-screen and keeps working without a connection.

## Development

The whole game is `index.html`: plain JavaScript and a canvas, with no build step and no runtime dependencies.

```sh
npm install                 # Playwright, for the smoke test only
npx playwright install chromium
npm run serve               # http://127.0.0.1:8080
npm test                    # headless bot plays every loadout; fails on any page error
```

`?auto=gun` (or `sword`, `tech`, `powers`, `necro`) starts a run straight away, which is handy when testing.

## License

[MIT](LICENSE)
