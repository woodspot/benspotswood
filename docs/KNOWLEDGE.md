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

## Underfoot: the year

- A new colony lives through a year (`YEAR` in `src/underfoot/data.ts`: 5 + 5 + 4 + 3 days) and its princesses can only fly the following spring. `Colony.cal` is the calendar day, `yearAt()` the season.
- Colonies saved before there were seasons have no `places` in the save. `Colony.load` marks them `classic`: they wake up at the start of summer and may fly in any season.
- Winter is meant to be paid for out of the larders. Gardens drop to a fifth, barns to half, and there are at most `BARNS` barns; loosen any of these and winter stops mattering.
- `link()` and `joined()` treat a cave as part of the nest only if an ant could walk from it to the queen, so the pale nest and lost pockets are not mistaken for home.
- Whatever guards a place ignores passers-by until a rally is called on it. Without that, early scouts die and colonies are lost by day 6.
- Levels won and the passed-on trait are in `localStorage` as `underfoot.ranks` and `underfoot.heir`; stars from before levels existed count as level 1 won.

## Evermark: rules that hold the game together

- `Game.act()` is the only way to change a match. It returns '' or the reason it was refused, and the same decks, seed and list of acts always give the same match. A match in progress is saved as that list, so changing a card or rule can make an old saved match play out differently. After a rule change, raise `RULES` in `meta.ts`: saved matches from older rules are then dropped.
- `CARDS` ids are in saves (`evermark.save`: owned cards and decks). Rename a card's `name` freely, but never its id.
- Two lanes, no blocking, no power cards. Power grows by 1 a turn. Attackers choose their targets inside their lane, Guard units first. The Road (left, lane 0) adds 1 damage against the player; the Mist (right, lane 1) hides new units until their owner's next turn. Each 5 health lost breaks a seal and draws a card, and a Fate card drawn that way may be played for free on either turn.
- A target number is a unit's id when positive, a player from -1 to -9 (`face`), and a lane from -10 down (`laneAt`).
- Never use `Math.random` in the engine: it has its own random numbers.
- A draft's offers and rivals come only from its seed, so changing the card pool changes the rest of a draft in progress, but never the cards already picked.
- After changing a card, have the computer play itself a few thousand times: the five marks should stay between 45% and 55%.

## Gridhaven: things to know before changing it

- `BUILDINGS` is stored in saves by position, so only ever add to the end. `PEAT`, `DEPOT`, `STATION` and the other names under it point at those positions.
- `City.track` is a second layer over the tiles: tram rails (1) sit in roads, railway (2) sits on its own `RAIL` tile or crosses a road. `City.live` says which of it is really running, and the picture only draws trams, trains and ferries where it is.
- `transit()` works out riders for each line (`ride`, 0 to 1 for each plot) and `trafficFlow()` takes them off the roads. A line only helps when it reaches both homes and work.
- Anything that lasts a while goes in `City.spells` (name to end day). Tales in `people.ts` without a `find` only happen as the second half of another tale.
- If nobody answers a tale in time, its last choice happens, so the last choice must be free.

## Lockmere: things to know before changing it

- `works.ts` holds power, water, stores, fires, tunnels and wings. `sim.ts` calls its `everyTick` and `everyHour`.
- Anything new a prison remembers must be listed in `Prison.KEEP`, or it is lost on reload. `moveIn()` gives older saves mains big enough for what is already built.
- `load`, `black` and each room's `dark` come from `power()`. Call it after changing anything that uses or gives power. `Prison.lit` goes up whenever a room goes dark or comes back, and the picture redraws its lamps from that.
- Electric cell doors open in the dark unless the prison has backup batteries.
- `Room.wing` and `Worker.wing` are a wing's id, 0 for none. Wing ids come from `p.next`, so they never clash with day plans 0 and 1.
- `Prison.calmFrom` is the day of the last escape or riot. Two scenarios count from it.
- If nobody answers a story in time, its last choice happens, so the last choice must be free.
- Models listed in `LIVE` in `render.ts` are placed again every frame. All others are placed only when something is built.

## Night Harbor: things to know before changing it

- **Six jobs.** `Game(career, shift, random, job)` takes `police`, `fire`, `tow`, `news` or `air`. The last four implement `Duty` (`duty.ts`) and are reached through `game.duty`; only police has none. Each keeps its own merit, rank and day (`career.rescue`, `career.tow`, `career.news`), and older saves have none of them.
- **Merit shop.** Nothing is ever taken from `merit`, because rank is worked out from it. `career.spent` holds what was used, and `purse()` in `shop.ts` is the difference. Owned things are in `career.owns`, and paint in `career.coats`.
- **Towing.** The car on the hook is not in `traffic.cars`. It lives in `traffic.tow`, and `render.ts` draws it.
- **Filming.** While the news camera rolls, `heli.lock` holds the story and steering circles it.
- **Time steps.** `Game.tick` uses up the whole frame, in equal pieces no longer than `STEP`. Fixed steps with leftover time made everything shake against the camera on screens that do not run at exactly 60. So anything that happens every step must be multiplied by `dt`.
- **How the plane flies.** The stick sets `nose` and `bank`, and `path` (where it is really going) follows later. Climbing costs speed. The camera hangs on the plane itself, and only its angles lag. Pulling back climbs unless `harbor.pull` is `0`.
- **Flying.** One stick goes up, down, left and right (`lift` and `steer`), and `gas` moves the throttle, which stays where it is put. To the model +x is the left side, so a left turn needs `roll` below 0.  In the air job `game.air` is set, and `game.heli` is really its `Plane`, so `me.air` is always true. `land(x, z)` in `isles.ts` is the one height formula: the game, the drawing and the chart all use it, so a hill is never only a picture. The runway at home is only landed on from the north, because of the buildings to the south. After changing an island, run `air.test.ts`, where Otto flies between every pair of airports. The camera sees 8 km only in this job.
- **Buttons on phones.** A phone sends no `click` while another finger is down. All buttons in `#hud` get theirs from `touchstart` (one loop in `main.ts`), so test new ones with a thumb held on the stick.
- **Driving.** `tires.ts` is the realistic model (two axles, one lot of grip shared between turning, braking and pushing). `Traffic.real` turns it on; the game sets it from `harbor.drive`, and it is off while the car drives itself and in tests unless asked for. `Me.gx`, `gy` and `spin` feed the springs in `render.ts`. `skids.ts` draws the marks. Damage is kept in `Career.wear` per vehicle until a garage or the station fixes it.
- **Big nights.** `events.ts` (`game.big`): storm, ship on fire, blackout, the big game. `chance()` decides from the career seed and the day (never day 1, not in the traffic unit or free flight); the shift page can force one (`harbor.big`). Police, fire and tow get four `spots` each (texts in `WORK`); the news gets a story from `cover()`, pilots get extra per landing. Traffic reads `pools` (flooded streets), `dead` (no signals, always ask `works(node)` instead of `node.signal`) and `magnet`. Lights go out in the shader through `uDark`. The ship is out at sea, so its job has `far` (longer hose reach, water from the harbor).
- **Harbor Patrol.** The sixth job, `sea` (`game.sea`). `sea.ts` has the rules (runs, rescues, fires, tows, inspections), `hull.ts` how boats move, `bay.ts` where the water is (`afloat`, `route`, `DOCKS`), and `seaview.ts` the drawing. The player is still `traffic.me`, neither on foot nor in the air: `traffic.helm` moves them in place of `drive()`. The waves live in `swell.ts`, once in TypeScript and once as shader text made from the same numbers, so boats sit on what is drawn. The river is not navigable: the bridges are at road height. Hull ribs for `loft` run from the front (+x) to the back, or the shape comes out inside out. On a big night `sea.join()` hands `events.ts` its own jobs. The Marigold is burning oil, which water spreads, so the cannon switches to foam by itself.
- **A day off.** The seventh choice, `off` (`game.off`, `dayoff.ts`): no calls and no end. The day ends in bed, or from the menu. `Career.off` holds homes, cars, plane, gulls, best times and prizes; everything is bought with merit through `deal()` in `owned.ts`, which only ever raises `career.spent`. The car is still `traffic.me`, with `ride.own` set, and `hullOf` makes its handling from `CARS`. `stunt.ts` has ramps and flight (`Me.y`, `vy`, `tilt`; `Traffic.ramps` and `crates`), `races.ts` the courses and jump spots, and rivals are cars with `doing: 'race'`. Rooms (`rooms.ts`) stand at z = 9000, far from the city: while `traffic.room` is set, the player walks inside its walls and `traffic.here` is the door on the street. `dayview.ts` draws them; room walls are single flat faces, so the camera can look in from outside. The forty gulls are saved by number, so never change how `gulls()` places them.
- **The gang.** `gang.ts`. Police shifts only (not the traffic unit unless it listens in), from 150 merit. `Career.gang` holds what is caught; people, places and clues all follow from its seed (`plan()`). Tags are `gang-rN` (lookouts), `gang-lN` (lieutenants), `gang-yN` and `gang-boss` (the raid); no colon, because `callDone` splits on it. These people have ids of 2000 and up and are not in `game.folk`. A new crew comes five days after the last one ends.
- **Traffic unit.** `unit.ts`, police only, saved as `harbor.unit`. `Game.unit` is set for the shift: no calls (unless `calls`), no cases, more bad drivers, radar while parked, problem streets and goals. Cases on the desk do not age during it. `bare`, `dark` and `strap` on a car are offenses only this unit looks for.
- **Fighters.** `combat.ts` has the rules (`Fight`, `SORTIES`, `ZONES`), `fightview.ts` draws it, `sight.ts` is the sight on the glass. A plane carries weapons if it has `arms` in `hangar.ts`. Results are kept in `best['sq:<id>']` as minus the stars. Fights stay inside two zones over open water; keep new islands out of them.
- **The carrier** is a `Port` with `ship` (`DECK`), not in `PORTS`. The catapult, wires and edge are in `Plane.roll_()`. `aimIn(p)` is where to touch down.
- **Helicopters to fly freely** have `rotor` in `hangar.ts` and use `Plane.hover()`, `settle()` and `cruise()`. `heli.ts` is the other one: the police and news helicopter over the city.
- **Eleven planes.** The jet fire at full power is `burner.ts`, worked out along each line of sight. `hangar.ts` holds the numbers and `planes.ts` the looks (`RIG` says where flaps, propellers and legs hang). Every speed in `plane.ts` is the Kite's, times `C.u`. `wheels` is what the pilot asked for and `gear` is how far down they are. After changing a plane, run `hangar.test.ts`: Otto flies all six between every pair of airports.
- **No limits in the air.** Settings has Realistic (`Plane.real`, the default, kept in `harbor.real`) and Easy. Realistic is lift along the top of the plane plus weight, in `wild()` behind `R`, with no help at any height: never add leveling, gentler controls or runway nudges to it. The camera (`trail`) goes over with the plane and always stays behind the tail. For Easy: by hand and well off the ground, the plane is in `wild()`: the stick sets how fast it rolls and pitches, about its own axes, and only a light touch settles at an angle. Never add a stage where a held stick pauses at an angle (a test checks this). Otto, auto-steer and flight close to the ground ask for angles instead, in `fly`. Near straight up or down `h` and `bank` jump by half a turn while the plane does not, so only the map and sound follow `sight`, and anything new should not assume `h` is smooth.
- **Water.** The tank belongs to `Air`, not to a mission. `Plane.skim` is Otto's help with scooping. `highest()` gives 0 over open sea, not the height of the water.
- **The instrument.** `instrument.ts` draws it, and replaces the plain speed and height in the air job.
- **Crashes and height.** `Plane.crash()` stops the plane dead where it hits. `Scene.wreckage()` and `smolder()` draw the fireball, pieces and smoke, and the plane itself is not drawn. Ceilings are per plane in `hangar.ts`. The view distance, haze and size of the sea all grow with height. `Craft.pace` is the race speed for planes too fast for the courses.
- **Trips.** `trips.ts` has the races, tours, searches, wildfires, air shows and sea taxis. A race course depends on the plane, because faster ones need more room to turn, and must stay inside the edge of the map, where `keep()` turns planes back.
- **Free flight.** `game.air.free` is set, time stands still, and nothing ends the day. Balloons and best times are still saved.
- **Flying tips.** `air.tip.lvl` is 2 for a warning, which stays up, 1 for the job, and 0 for beginners. The last two fade after 7 seconds. Keep the middle of the screen empty.
- **Sharing a career.** `cloud.ts` keeps one saved game in step under a code. If only one side has changed, the newer one wins; if both have, the player is asked. Every push carries `was`, the time stamp it follows, and the server refuses it if another device got there first. Without that, two devices closed in the middle of a shift overwrote each other. A game is never swapped during a shift. Outside a shift, leaving the page must not save again.
- **Fire & Rescue mode.** In fire mode `game.rescue` is set, and police calls, the notebook, the dog and the helicopter are off. Fire & Rescue keeps its own merit, rank and day in `career.rescue`, which older saves do not have.
- **People make no voice sounds.** The mumbling was annoying, so do not bring it back. `speak()` only times the mouth. Dispatch reading calls aloud is off unless it is switched on in the menu.
- A career is one seed. The city never changes; the 520 residents are made again from the seed each shift, and only what changed about them is saved (`pack()` and `unpack()` in `game.ts`). Anything new a resident remembers must go in both.
- Changing the order of random draws in `folk.ts` changes who lives in every saved career. The first six districts, 43 named places and 150 residents come first and use the old dice. Everything newer is laid out afterwards with dice of its own: first `outskirts.ts` (three districts, 21 places, 60 residents), then `boroughs.ts` (seven districts, 51 places, 110 residents). `City.first` and `City.second` say where each began in the list of buildings. Add more the same way: at the end, never in the middle.
- Saves keep trust per district, so `Game` tops up a short list when districts are added.
- The size of the city is `TOWN` in `boroughs.ts`; `inTown()` and `skyline()` answer for planes. The land round it is `MAIN` and `mainland()` in `isles.ts`. Street light is one picture stretched over `FROM`, `FROMZ`, `SPAN` and `SPANZ` in `surfaces.ts`. The sign picture holds 272 names, and branches of a chain share one (`signOf()` in `data.ts`). The map picture is `K`, `X0`, `Z0` and `W` in `ui.ts`.
- **The west.** West Harbor and Meridian are real streets, on the same squares a pilot sees (`coast.ts`: `inSquare`, `streets`, `lots`). `far.ts` turns them into crossings, roads, plots and buildings, after everything older: `City.born`, `bornways`, `third`, `OLD_PLACES` and `OLD_FOLK` say where the old town ends. Changing `lots()` or the order in `far.ts` moves people's homes.
- The west is far too big to loop over. Trees, lamps and parked cars are only made when somebody comes near (`City.wake`, with each square's own dice), so `props` and `parked` grow during a shift. Ask by spot: `small`, `lots`, `yards`, `about`, `over`, `crossings`.
- A shift has a station (`Game.base`, `career.base`, `BASES`). `Game.crowd` is who can turn up on this side of the region: use it, not `folk`, to pick somebody. `folk` is for looking people up by number.
- `farview.ts` draws the western streets for police, fire, tow, news and days off, in pieces of 4 by 4 squares, one new piece a frame. Planes and boats use `coastview.ts` instead. West of x -560 the lamp light is a smaller picture that is drawn again as you go (`litWest`, `uLitAt`).
- `street()`, `curb()` and `clear()` look things up by square (`ways` and `near` in `city.ts`), so a bigger city is no slower. Do not go through every street or building each frame.
- With more than one hospital, garage and dock, use `city.closest(kind, spot)`. `city.place(kind)` is always the one in the old town.
- `boroughs.ts` may only import types from `city.ts`, or the two wait for each other when they load.
- `RIMS` in `outskirts.ts` is all ground outside the blocks, and `YARDS` is where people and cars may go. A new piece of land needs both.
- `Traffic.here` is where the officer is: in the car, on foot, or in the helicopter (`me.air`). In the air `me.foot` is false, so check `me.air` before treating that as driving.
- The dog's trail must never clear the culprit, and it only crosses out people the lasting clues have not already pointed to.
- `pilot.ts` is the steering help. It is separate from the bot, and gets the wheel only while the player is not steering.
- `chauffeur.ts` drives the car by itself (to a place, or in behind a stopped car). `game.ts` owns it as `auto`; `steer()` is the only way in, and any input from the player ends it. It uses `pilot.ts` on straights. If it is wedged in after several tries, it sets the car back in its lane.
- **Manners on the road.** `manners.ts` holds how drivers behave; `traffic.ts` calls it. `bay()` finds clear curb for a driver told to stop (none: they drive on to the next street), `detour()` takes cars round anything that `rests()` (stopped police car, wreck, stop), backing up once if too close, `yields()` settles who goes first at a crossing. Never put a stopping place at a fixed distance from the middle of the road: parked cars stand there.
- **Tight spots.** `squeeze.ts` is what self-driving uses when the normal look ahead sees no room: it tries lines up to 4 m to either side with the real shapes of cars and walls, then backing up. Two cars that block each other take turns holding still (`Chauffeur.pause()`). `auto.test.ts` drives whole trips.
- **Messages.** `timed()` in `main.ts` closes every hint after a reading time and keeps it away for the rest of the shift. Only danger stays up.
- **Rope and ladder.** `rope.ts` is the throw (hold, let go, hold to pull), and `Rescue.guide()` is the ladder's basket. `Walker.up` is how high somebody stands, and `ROOF` in `data.ts` has the roof of every car. The timing bar is only for CPR, cutting and the winch.
- **Same at every pixel.** Values that belong to a whole building, car or tree (`vA`, `vB`, `vS`, `vN0`) are `flat` in `surfaces.ts`, and codes packed into one number are rounded before they are taken apart. Blended values are a hair off on a phone, and the windows then flicker.
- **Steering ahead.** `pilot.ts` steers at a point about a second ahead, so the faster it goes the gentler it turns. A street that ends counts as a wall to brake for. `Traffic.bangs` is emptied by the game every step: a test that counts crashes has to listen to `push` (see `auto.test.ts`).
- **How the ladder stands** is `lean()` in `rescue.ts`. It may point down and be short, because cats in small trees sit lower than the turntable.
- **Choosing a car.** `Game.pin` is the car the player picked (tap or click, Tab, buttons in the target box) and beats the radar until it is gone or 260 m away. Pull over on somebody farther than 45 m sets `Game.after`: the chauffeur catches up and `catchUp()` signals them. The chauffeur waits (`give`) for a driver who is behind it to pass before pulling in. `stops.test.ts` covers all of it.
- A missing person's real spot is `Call.lost`; the red circle is only near it. `spotted()` is what moves the mark onto them.
- `Game.wing` means helicopter patrol: getting back in brings the helicopter, not the car.
- The siren is handled in `civil()` in `traffic.ts`, just before the gap to the car in front. Cars on the street pull right and stop; cars on side streets wait at the line.
- Sound is in four files: `ears.ts` works out what can be heard (no audio, tested), `sound.ts` plays it, `music.ts` is the band, `synth.ts` the instruments. `build()` takes an `OfflineAudioContext` too, so levels can be measured without listening.
- Calls are only made within 660 meters by road. A straight line is misleading because of the river.
- Every case must have exactly one suspect who fits all its clues. `solve()` in `cases.ts` checks this and the tests rely on it. The same goes for the eight people in the Lamplighter mystery.
- A wrong arrest is only found out in the end-of-shift report, and that culprit commits the next case.
- A dialog choice returns the next page of the conversation, or null to end it. Every page needs at least one choice that is not greyed out.
- `bot.ts` drives well enough to run whole shifts in tests. It is clumsy, so its merit is a low estimate of a real player's.
- Lamp light is painted into one map of the whole city (`uLit`) and capped in `lampAt()`. Without the cap, pale walls and sand near several lamps turn white.
- With a hidden browser pane the page draws about once a second. To test there, call `nh.g.tick()` and `nh.scene.draw()` directly.

### Citizen mode (job id `cit`)

- `citizen.ts` is the mode: what the police notice, stops, tickets, the wanted level, arrests, stolen cars. `gigs.ts` holds the jobs. `pursuit.ts` is how a police car drives when it is after the player. The same player cars, homes and clothes are used as on a day off (`OffCareer`), and the rest is in `CitCareer`.
- Patrols are ordinary traffic (`Car.beat`), with their lights off. `enlist` puts one on the chase (`doing: 'hunt'`, `free`), and `dismiss` sends it back. Only `citizen.ts` sets `Traffic.chaser`; without it, police cars behave as in every other job.
- Offenses are written down with `note` all the time, and only count when a patrol car has a clear line of sight within about a second and a half. Nothing counts while the car is driving itself.
- Dollars (`cash`) are separate from merit. `till.cash` in `owned.ts` makes the garage page charge dollars, ten to the merit. Citizen fame is never part of the merit purse.
- An arrest needs a few seconds of standing still next to a police car, or an officer at the door. `citizen.test.ts` has a driver that plays real chases: with a fast car it should sometimes get away and sometimes not. Check that again after changing speeds.
- A road block lies across the street when its heading is the heading of the street.
