# games.benspotswood.com

A small games site. Each game lives in its own folder and is served at `games.benspotswood.com/<game>/`.

| Path | What |
|---|---|
| `index.html`, `src/hub/` | Hub page listing the games |
| `kids/index.html`, `src/kidshub/` | **Kids' Games**: the page toddlers pick a game from (Hoot's Trail, Balloon Pop, Match It!, Barnyard, ABC, Toy Phone). In each game ⬅ goes back (game → its start screen → Kids' Games); ⚙️ asks a grown-up sum, then shows settings (`src/kids/nav.ts`, `gate.ts`) |
| `keepfall/index.html`, `src/keepfall/` | **Keepfall**, a turn-based castle card battle |
| `ascent/index.html`, `src/ascent/` | **Ascent**: a side-view space sim. Rebuild a fallen Earth, design rockets with real rocket science (Δv, staging, TWR), and fly from sounding rockets to a Moon colony, then build space stations, fuel them from the Moon, and go to Mars and back, then on to Ceres and Jupiter on nuclear rockets. Has a free sandbox mode. Design doc: `ascent/DESIGN.md` |
| `flyover/index.html`, `src/flyover/` | **Flyover**: a flight sim over the real Earth (CesiumJS). A six-degrees-of-freedom light-plane flight model, real terrain and runways, live weather. Free satellite map by default; Google's photorealistic 3D world with a Google Maps API key |
| `gridhaven/index.html`, `src/gridhaven/` | **Gridhaven**: a city builder on a tidal delta, drawn as a 3D model town. `data.ts` has every number and the town rules, `sim.ts` the town with no drawing (power, traffic, trams, ferries, railways, visitors), `people.ts` the townsfolk and their decisions, `towns.ts` the scenarios, `grand.ts` the larger buildings, landmarks and vehicles, `render.ts` the 3D picture (`models.ts`, `ground.ts`), `main.ts` the page |
| `src/gfx/` | Shared by the 3D games: camera, light and quality setting (`stage.ts`), model building (`maker.ts`), many copies at once (`flock.ts`), smoke and sparks (`puffs.ts`), lines of light (`beams.ts`), button pictures (`portrait.ts`) |
| `src/kids3d/` | The 3D look of the toddler games: furry animals (`animals.ts`, `fur.ts`), places (`land.ts`, `room.ts`), toys and props (`things.ts`, `farm.ts`, `decor.ts`), and the picture itself (`world.ts`). Each game's `scene.ts` draws 3D things exactly where that game's own buttons are; the buttons keep doing the work. Without 3D (or with `?flat` in the address) the flat look shows |
| `nova/index.html`, `src/nova/` | **Nova Frontier**: a space strategy game. `sim.ts` has the rules with no drawing, `render.ts` the 3D battle (`models.ts`, `space.ts`), `showcase.ts` the title scene, `main.ts` the page |
| `skyarmada/index.html` | **Sky Armada**: the Keepfall rules in the air (`src/keepfall/`); `skies.ts` and `airship.ts` draw the 3D sky and ships |
| `harbor/index.html`, `src/harbor/` | **Night Harbor**: a 3D police patrol and mystery game. `game.ts` is one shift with no drawing, `city.ts` the streets, `outskirts.ts` the three newer districts, `rescue.ts` the Fire & Rescue job (`blaze.ts` how fire spreads, `aid.ts` patients and ranks, `rescueview.ts` flames, water, hoses and the ladder), `tow.ts` the tow truck and `news.ts` the news helicopter, `air.ts` the cargo plane (`plane.ts` how it flies and how Otto the co-pilot lands it, `isles.ts` the islands and airports, `loads.ts` the cargo, `islesview.ts` how it all looks, `chart.ts` its map) (`duty.ts` what every extra job must offer, `trades.ts` their ranks and words, `tradeui.ts` their pages), `shop.ts` spending merit, `saves.ts` sharing a career between devices (`src/gfx/cloud.ts`, over `public/api/sync.php`), `dog.ts` the police dog, `hound.ts` how it moves, `kennel.ts` how it is drawn (credits in `public/harbor/dogs/credits.txt`), `heli.ts` the helicopter, `pilot.ts` the steering help, `chauffeur.ts` the car that drives itself, `ears.ts`, `sound.ts`, `music.ts` and `synth.ts` the sound, `folk.ts` the residents, `traffic.ts` driving, traffic and chases, `stop.ts` traffic stops, `calls.ts` radio calls, `cases.ts` crimes and suspects, `words.ts` what people say, `bot.ts` a stand-in officer for tests, `render.ts` the 3D picture (`models.ts`, `surfaces.ts`), `ui.ts` the notebook, map and report, `main.ts` the page |
| `lockmere/index.html`, `src/lockmere/` | **Lockmere**: a private prison sim, drawn in 3D as a tabletop model. `data.ts` has every number, `sim.ts` the prison with no drawing, `stories.ts` the decisions and events, `works.ts` power, water, stores, fires, tunnels and wings, `company.ts` several prisons at once, `sites.ts` the ready-made prisons and scenarios, `render.ts` the 3D picture (built on `src/gfx/`), `models.ts` the furniture, people and trees, `surfaces.ts` how ground, walls and water are lit, `main.ts` the page |
| `evermark/index.html`, `src/evermark/` | **Evermark**: a two-lane, deck-building card battler against the computer, on a 3D table, with 240 cards and a draft. `cards.ts` has every card, `engine.ts` the rules with no drawing, `ai.ts` the computer player, `decks.ts` deck rules and building, `meta.ts` rivals, Gauntlet, draft, packs and the save, `figures.ts` the sculpted units, `pictures.ts` the card art made from them, `table.ts` the 3D table, `match.ts` the match screen, `main.ts` the menus |
| `underfoot/index.html`, `src/underfoot/` | **Underfoot**: an ant colony sim in 3D (three.js), a slab of meadow with its front cut away. `data.ts` has every number, `sim.ts` the colony with no drawing, `wild.ts` the year's events (places on the meadow, the pale nest, the mole), `moments.ts` the decision cards, `goals.ts` the guided goals, `land.ts` the ground, `view.ts` the 3D picture (`shaders.ts`, `models.ts`, `scenery.ts`, `creatures.ts`), `sound.ts` all sound, `main.ts` the page |
| `trail/index.html`, `src/trail/` | **Hoot's Trail**: a learning trail for ages 2–5. Four worlds of ten stops (letters, first sounds, counting, colours, shapes, big/small, patterns, dot-to-dot); each stop earns a sticker. Every player (twins!) has their own trail |

## Working on it

```
npm install      # once
npm run dev      # local dev server with live reload
npm test         # rules engine + AI tests
npm run build    # production files in dist/
```

## Keepfall code layout

- `types.ts` – game state, card, building and rule types
- `cards.ts` – every card and building, as data, plus upgrades (`archers+`) and the starter deck
- `factions.ts` – factions and shared weather events
- `relics.ts` – campaign relics
- `engine.ts` – the rules: `step(state, action) → newState`. Pure, seeded, no UI.
- `ai.ts` – opponent AI (easy / normal / hard)
- `draft.ts` – card offers and AI drafting
- `campaign.ts` – campaign map, battles, rewards, camps (pure, saveable run state)
- `battle.ts` – the battle screen; `main.ts` – menus, draft and campaign screens; `ui.ts` – shared UI helpers
- `sound.ts` – synthesized sound effects
- `balance.test.ts` – AI-vs-AI games for every faction pairing; prints win rates and card play counts

## Flyover code layout

- `aircraft.ts` – the flight model: a rigid body with stability-derivative aerodynamics (stall, flaps), a propeller, spring-and-damper landing gear with brakes and nose-wheel steering, a tail skid, and crash checks. Pure, SI units
- `math.ts` – vectors and quaternions
- `terrain.ts` – ground heights from the free Terrarium elevation tiles: a Cesium terrain provider and the ground under the wheels
- `weather.ts` – live wind, gusts and temperature from Open-Meteo, or presets
- `places.ts` – famous places, place search (Nominatim) and runways near a place (from `public/flyover/runways.json`)
- `model.ts` – the plane's 3D model, built from boxes in code as a glTF
- `input.ts` – keyboard, gamepad and flight stick, auto-trim; `sound.ts` – engine, wind and stall horn
- `main.ts` – the Cesium globe (free map or Google 3D Tiles), menus, cameras, instruments and the loop
- `aircraft.test.ts` – top speed, stall speed, take-off, landing, tail scrape, turns, wind drift and crashes
- `scripts/flyover-runways.mjs` – rebuilds `public/flyover/runways.json` from OurAirports (public domain)

**Google's 3D world**: set a `GOOGLE_MAPS_KEY` repository secret (a Google Maps Platform key with the Map Tiles API on, restricted to this site's address) and the build uses it; locally, put `VITE_GOOGLE_MAPS_KEY=...` in `.env`. Players can also paste their own key in the game's menu.

## Deploying

Every push to `main` builds the site and uploads `dist/` to Hostinger via `.github/workflows/deploy.yml`. Project conventions are in [docs/KNOWLEDGE.md](docs/KNOWLEDGE.md).

One-time setup:

1. **Hostinger hPanel → Files → FTP Accounts**: use the site's FTP account. Its login starts in `public_html`, and the workflow uploads into `./games/` (the subdomain's folder, `public_html/games`).
2. **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**:
   - `FTP_SERVER` – the **FTP IP** shown in hPanel (no `ftp://`, no port)
   - `FTP_USERNAME` – the FTP account's username
   - `FTP_PASSWORD` – its password
   - `FTP_SERVER_DIR` – *optional*, overrides the upload folder `./games/` (must end in `/`)
3. Push to `main`, or run the workflow manually from the **Actions** tab.

## Ascent code layout

- `data.ts` – resources, buildings, research, rocket parts, ruin zones, weather and sites, as data
- `physics.ts` – rocket physics: stages, the rocket equation, a 2D ascent simulation with drag and gravity turns, orbits, and the delta-v map. Pure, SI units
- `space.ts` – hand-flown spaceflight: the Sun, Earth, Moon and planets on the same paths as the Space map, a ship pulled by all of them (RK4, with exact two-body jumps for quiet orbits), spheres of influence, burns that use the ship's real stages, drag, heat and parachutes, touchdown, the path ahead, and a burn planner (transfers, aim fixes, braking into orbit, rounding off). Pure
- `sim.ts` – the game rules: sites, survivors, production and power, expeditions, research, rockets and launches, ships in space, landings, colonies, launches from the Moon, Mars and Ceres, stations and fuel depots, planet windows and transfers (Mars, Ceres, Jupiter), the sandbox, goals, saving. Pure and seeded
- `render.ts` – canvas drawing: the base in side view, rockets built from their parts, the flight, the Earth–Moon map, landings
- `designs.ts` – the example rockets shown in the Assembly Hall (`examples.test.ts` flies every Earth one to orbit)
- `checks.ts` – what each part needs and what a design is missing (fuel per stage, fairings, steering, misplaced engines), with the part that fixes each problem. Pure
- `units.ts` – metric or US units: converts amounts in text on the way to the screen
- `autopilot.ts` – the mission autopilot: plans a trip (window, transfer, aim fixes, braking or diving into the air, landing) as a checklist and flies it one frame at a time. Pure
- `earth.ts` – a lifelike Earth: continents, deserts, ice and clouds painted on a flat map and wrapped onto a lit, turning globe, or painted close up (with added detail) under a launching rocket
- `main.ts` – menus, panels, the rocket designer, the launch dialog and the game loop; `sound.ts` – synthesized sounds
- `physics.test.ts`, `sim.test.ts` – physics checks, and the whole arc from first smelter to a Moon colony
- `era4.test.ts` – stations, depots, Moon launches, the reusable Moon tanker and aerobraking
- `mars.test.ts` – launch windows, the Mars trip there and back, and the sandbox
- `era6.test.ts` – the nuclear engine, Ceres and Jupiter windows, a Ceres colony and the trip home, the Jupiter orbiter, and the deep-space examples flying at every orbit height
- `space.test.ts`, `fly.test.ts` – orbits hold, planned burns really reach the Moon, Earth and Mars, a hand-flown Moon landing, an Earth splashdown, and ships left coasting
- `checks.test.ts` – designer checks on every example, US unit conversions, the advice and suggested design after a failed launch, and the Relaxed setting
- `autopilot.test.ts` – the autopilot flies whole trips: to the Moon and down, to Mars and down, and home from the Moon to a splashdown
- `playthrough.test.ts` – a scripted player that starts from Day 1 and must reach space, to catch economic soft-locks

