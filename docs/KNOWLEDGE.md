# Project knowledge

What someone needs to know before changing this site. The [README](../README.md) has the game list, code layouts and deploy setup; Ascent's design is in [ascent/DESIGN.md](../ascent/DESIGN.md). Decisions are in [adr/](adr/README.md).

## Architecture

- A static, multi-page Vite site. Each game has its own page (`<game>/index.html`) and usually its own code folder (`src/<game>/`), with no UI framework.
- `index.html` is the hub. `kids/index.html` is the toddlers' picker; its games share helpers in `src/kids/`.
- `public/api/` holds the only server code, in PHP: `sync.php` (family sync for the kids' games) and `duel.php` (online duels).
- Flyover loads CesiumJS from `/cesium/`, which `vite.config.ts` serves in development and copies into the build.

## Conventions

- Keep game rules apart from drawing. Simulations such as `sim.ts`, `engine.ts` and `aircraft.ts` have no DOM, so tests can run them headless.
- Tests sit beside the code as `*.test.ts` and run with Vitest.
- Browser storage keys start with the game's name, such as `ascent.save`. Renaming a key or changing a save's shape can lose players' progress, so handle old saves.
- Games should work on phones as well as computers.

## Adding a game

1. Create `<game>/index.html` and `src/<game>/`.
2. Add the page to `build.rollupOptions.input` in `vite.config.ts`; otherwise it works in development but is missing from the live site.
3. Link it from `index.html`, or from `kids/index.html` for a toddler game.
4. Add tests for the rules and a row to the README's table.

## Publishing

- **eng-org work stays on the owner's computer.** The owner does not want GitHub used: no pushes, pull requests or workflow runs. Finished items are merged into the local `main`.
- The existing `deploy.yml` publishes the site whenever `main` is pushed to GitHub, so a push would put all local work live.
- No other publishing method is set up yet, so `eng deploy` stops with a message.

## Gotchas

- The repository is public. Keep keys and personal details out of code, docs and pull requests.
- `.env` and `public/api/data/` are ignored by git and must stay that way.
- To use `/api` in development, run `php -S 127.0.0.1:8099 -t public`; Vite passes requests to it.
