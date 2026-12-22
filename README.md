# Lepka CAD

**Describe a part. Your AI agent writes it as code. You get a live 3D model and files for your printer.**

**[Open the live demo](https://kazah4359-lgtm.github.io/lepka-cad/)**: nothing to install.

[Русский](#по-русски) · [Telegram](https://t.me/abuz_ai) · [YouTube](https://www.youtube.com/@tropoklad)

> For characters, scenes and animation, see its sister engine, [Lepka 3D](https://github.com/kazah4359-lgtm/lepka3d). Both are independent projects, not made or endorsed by Anthropic.

![Two gears turning in the live viewer, with sliders for their sizes](docs/gears.gif)

## Try it

You need [Node.js](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/kazah4359-lgtm/lepka-cad
cd lepka-cad
npm install
npm run demo
```

Open http://localhost:4173, drag the sliders and press Play.

To design your own part, start [Claude Code](https://claude.com/claude-code) in this folder and say what you want:

```
Make a box for 10 SIM cards with a sliding lid
```

That sentence, given in Russian to a fresh Claude Code session, produced this in under four minutes with no edits by hand. The model is [`examples/sim-box.js`](examples/sim-box.js). Nobody has printed it yet.

![SIM card box with a sliding dovetail lid, in four views](docs/sim-box.png)

The skill in `.claude/skills/build-3d` tells Claude how to use the engine. Any agent that can edit files and run commands can follow the same file.

## What it does

- **Exact solids, not a triangle soup.** Models are built with the Open CASCADE kernel, so STEP files open in other CAD programs as real solids.
- **The agent sees its own work.** Each build draws four views with a built-in renderer that needs no GPU or browser.
- **It checks before you print.** It finds open solids, parts that overlap, parts that collide as they move, parts too big for your printer, and steep overhangs.
- **Live page.** Sliders for every size, moving mechanisms, an exploded view, and a page that reloads when the file is saved. Click a spot to copy a request about it for your agent.
- **Errors an agent can act on.** `line 3: fillet(30) failed: no edge can take this size. Use a smaller one…`
- **3MF, STL and STEP**, from the page or the command line.
- **Runs on your computer.** The engine sends nothing anywhere. Your agent talks to its own provider as usual.

## Commands

```bash
node bin/lepka-cad.mjs build  examples/gears.js --picture out/gears.png --at 0.3
node bin/lepka-cad.mjs export examples/phone-rack.js --set phones=8 --format 3mf,step
node bin/lepka-cad.mjs serve  examples/phone-rack.js
```

`build` exits with code 1 if it finds a problem, so an agent or a CI job can rely on it.

## Limits

- It does not check strength, heat or safety. Look at a part, and test it, before you rely on it.
- It is made for mechanical shapes. For characters and scenes, use [Lepka 3D](https://github.com/kazah4359-lgtm/lepka3d); for fur or film renders, Blender.
- It does not find walls that are too thin. Look at the picture.
- A model file is a program that runs on your computer. Open only those you trust.
- Weapons are out of scope, replicas and props included.

## По-русски

**Описываешь деталь словами, ИИ-агент пишет её кодом, ты получаешь живую 3D-модель и файлы для принтера.**

**[Открыть живое демо](https://kazah4359-lgtm.github.io/lepka-cad/)**, ставить ничего не нужно.

Для персонажей, сцен и анимации есть второй движок, [Lepka 3D](https://github.com/kazah4359-lgtm/lepka3d). Оба проекта независимые, к Anthropic отношения не имеют.

Нужен [Node.js](https://nodejs.org) 22 или новее.

```bash
git clone https://github.com/kazah4359-lgtm/lepka-cad
cd lepka-cad
npm install
npm run demo
```

Открой http://localhost:4173, подвигай ползунки и нажми «Пуск». Чтобы сделать свою деталь, запусти в этой папке [Claude Code](https://claude.com/claude-code) и напиши обычными словами, например: «Сделай коробочку на 10 сим-карт с выдвижной крышкой». Ровно по такой фразе новый сеанс Claude Code меньше чем за четыре минуты сделал [`examples/sim-box.js`](examples/sim-box.js), руками ничего не правили. На принтере её ещё не печатали.

- **Точная геометрия:** STEP открывается в других CAD-программах как настоящее тело.
- **Агент видит, что сделал:** каждая сборка рисует четыре вида, видеокарта не нужна.
- **Проверка до печати:** незамкнутые тела, пересечения деталей, столкновения в движении, размер стола, нависания.
- **Живая страница:** ползунки, движение механизма, разбор на части. Нажми на место в модели и скопируй запрос для агента.
- **Файлы:** 3MF, STL и STEP.

Чего нет: расчёта прочности и проверки тонких стенок. Для персонажей бери [Lepka 3D](https://github.com/kazah4359-lgtm/lepka3d), для шерсти и кино Blender. Модель это программа, которая выполняется на твоём компьютере, поэтому чужие файлы открывай, только если доверяешь автору.

## Licence

[MIT](LICENSE). The geometry kernel is LGPL-2.1: see [THIRD_PARTY.md](THIRD_PARTY.md).
