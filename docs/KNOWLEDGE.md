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

- Pushing `main` to GitHub publishes the site: `deploy.yml` builds it and uploads it to Hostinger. It runs no tests.
- No pull requests, checks or approval steps. Changes are tried locally, then published directly.

## Gotchas

- The repository is public. Keep keys and personal details out of code, docs and pull requests.
- `.env` and `public/api/data/` are ignored by git and must stay that way.
- To use `/api` in development, run `php -S 127.0.0.1:8099 -t public`; Vite passes requests to it.

## Toddler games in 3D
- The page is still the game: its elements are what gets touched, and they hold all the rules and timing. `scene.ts` only reads them (`World.follow(selector, key, make, update, gone)`) and draws a 3D thing at the same place behind the page.
- `body.is3d` hides the flat art. It is only set once the 3D picture is ready, so a device that can't draw it, or a file that fails to load, keeps the flat look.
- To give a 3D thing extra information, put it in a `data-` attribute from the game's `main.ts`.
- Quality is saved in `localStorage` as `kids3d.look` and steps down by itself on slow devices.
