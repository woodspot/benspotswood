# Ascent: design doc (working title)

## Status (Dec 2026)
Milestones M1–M5 and much of M6 are built and playable at `/ascent/`:
- **Earth base:** survivors, housing and a Radio Beacon, a Landfill Mine, production chains, power (pedal, wind, solar, batteries, fuel, reactor), day/night, weather, research in three eras, goals, saving.
- **Expeditions:** five ruin zones (the Old Spaceport is hidden until found), gear, risks (injury, lost gear, people trapped, toxic leaks, storms) and lucky finds.
- **Assembly Hall:** a part-stacking designer with live per-stage Δv, TWR and burn times, a mission planner, costs and fuel, and six example designs (Firefly, Lark, Ember, Selene, Ark, Mule). Each engine and tank shows its fuel; missing or mismatched parts turn red as you build, with one-tap fixes. Failed launches explain what to change and can open a suggested design. Metric or US units.
- **Flight:** a real 2D ascent with drag, gravity, Earth's spin, staging, max-Q, engine failures (salvaged engines fail more often), weather risk, an escape tower, and a post-flight report.
- **Space:** an Earth–Moon map, satellites (weather, comms, survey), transfers, lunar orbit, landings at two sites, and returning crews home.
- **Moon:** habitats, lunar industry, the two-week lunar night, micrometeorites, comms links, and the "8 colonists" goal that finishes the era.
- **More launch sites:** convoys found Cape Meridian, Dry Lake and Frostgate, and trucks carry supplies between them.

- **Era 4, cislunar:** launching from Moon colonies (straight to lunar orbit, 1.87 km/s, pads rated by weight so they hold 6× the mass), a Lunar Fab for electronics, space stations in Earth or lunar orbit (Station Core, Hab Ring, Depot Tank), refuelling and offloading at depots, crew moving between ships and stations (and doing research there), heat shields for aerobraking into Earth orbit, reusable Moon tankers that land back on the pad, and four new goals ending in "A cislunar economy". Examples: Outpost, Gateway, Ferry, Tanker.

- **Era 5, interplanetary:** Mars launch windows every ~780 days (open for 40 days, with separate windows out and home), 259-day Hohmann transfers, aerocapture with a heat shield, Mars landing (heat shield + parachute + legs + 0.65 km/s), Arcadia Base with dust storms, weak sun and 24.6 h days, methalox fuel (Osprey engines, methane tanks, a Sabatier Plant), launching from Mars (4.1 km/s), stations in Mars orbit, the trip home, a ☀️ solar-system map, and five goals ending in "Two worlds". Examples: Ares, Pathfinder, Red Hawk.
- **Era 6, deep space:** the Lantern nuclear thermal engine (Isp 900 s, pure liquid hydrogen, not allowed to fire in Earth's air) and hydrogen tanks. Ceres, reached in its own windows: 4.4 km/s out and 3.7 km/s to stop, with no air to aerobrake in. There you can land and launch for 0.38 km/s each way, found Occator Camp (9-hour days, weak sun, no weather) and run Ore Mills that turn rock straight into metal, then fly home. A Jupiter orbiter (6.3 + 1.6 km/s, about 1000 days out) needs an RTG; in orbit with a Science Package it keeps earning research. The ☀️ map now scales out to the belt and Jupiter. Three goals end in "The outer planets". Examples: Prospector, Lodestar, Pebble.
- **Flying in space by hand:** any guided ship can be flown (🕹️ Fly it, after a launch or from the Space map). Real gravity from the Sun, Earth, Moon and planets, time warp, hold modes (prograde, retrograde, out, in, land), staging, parachutes, heat, touchdown, and a predicted path with low/high points and closest approach. A planner lays out burns (transfers to the Moon, Earth and planets, aim fixes, braking into orbit, rounding off, coming down) to fly by hand or by autopilot. Letting go in a low orbit hands the ship back to the rest of the game; elsewhere it keeps coasting in real time. The one-tap transfers still work as before.
- **Easier play:** a drag-and-drop Assembly Hall (drop parts onto the rocket, side by side, or strap boosters on; drag off to remove), a mission autopilot that flies whole trips with a step-by-step checklist, a Relaxed difficulty (the default) and a lifelike Earth on the maps. Heat shields now have a realistic drag area, so Mars's thin air does most of the braking.
- **Sandbox:** every tech, endless resources, instant rockets, pads on Earth, the Moon, Mars and Ceres, optional skipping of windows and transits, and its own save slot.

**Not yet built:** interstellar travel and multiplayer.

> Civilisation has fallen. In the ruins you rebuild just enough industry to do the one thing that matters: leave.

## Pitch
A side-view engineering and colony game. You scavenge a ruined Earth, rebuild industry, and design rockets from parts using real rocket science (delta-v, staging, thrust-to-weight). Then you fly them out to orbit, the Moon and beyond. Each new site you reach becomes a colony with its own economy, and you switch between them freely.

## Design pillars
1. **The design is the gameplay.** Whether a rocket works comes down to the numbers you chose, not twitch skill. When you get it right, it's because you understood it.
2. **Every launch tells a story.** Countdown, max-Q, staging, orbit. Failures are dramatic, explainable and recoverable.
3. **One site becomes many.** Each colony solves the next problem: Earth builds rockets, the Moon makes fuel cheaply, and so on.
4. **Real science, made friendly.** The numbers are real (Tsiolkovsky, a real delta-v map) and always shown with plain-language hints.

## Setting and challenges (no raiders)
Post-collapse Earth: overgrown cities, failing infrastructure, a few survivors. The pressure comes from:
- **Scarcity.** Salvage runs out, so you must move from scavenging to real production.
- **Environment.** Dust storms cut solar power and ground launches. Acid rain corrodes exposed parts. Winters slow the greenhouses.
- **Decay.** Salvaged parts are cheap but unreliable. Building them new costs more but they're trustworthy. This is a key trade-off.
- **Launch windows and weather.** Wait for a clear day and a good transfer window, or gamble.
- **Off Earth:** the lunar night (14 days without solar), micrometeorites, life support, and supply lines.

## Core loop
**Scavenge/produce → research → design → launch → establish → (new resources unlock new designs)**

## Phase 1: Earth (side view)
A horizontal strip of land that you scroll left and right. Ruins sit at the edges.

**Survivors** are your workforce: you assign them to buildings and expeditions.
- **Population cap from housing.** Each Shelter adds +4 to the cap (Bunkhouses later add +8). The top bar shows `Survivors 7 / 12`.
- **Recruiting.** A **Radio Beacon** recruits a survivor for food plus some time, and you can queue several at once. Recruits walk in from the edge of the map. A higher beacon tier means faster recruiting and a chance at specialists.
- **Specialists:** Engineer (faster building and parts work), Scientist (more research), Scavenger (safer, better-paying expeditions), Pilot (crew role later).
- **Upkeep:** each survivor eats food. If food runs out, morale drops and work slows, but nobody dies outright.
- Expeditions can also **rescue survivors** found in the ruins, which is a free recruit if the trip goes well.

**Salvage expeditions (risky)**
- Ruins are zones of increasing distance and danger: Suburbs → Industrial Park → City Core → Old Spaceport (rare rocket parts).
- You send a team of 1–4 with optional gear (crowbars, rope, rad suits, a truck). They're gone for a set time, and a short event log tells the story when they return.
- **Things that can go wrong:** injury (a survivor is out of work for a few days), lost gear, a building collapse that leaves someone trapped (send a rescue team or lose them), a toxic leak, and a dust storm that makes everyone come back early with nothing.
- **Things that can go right:** a cache of electronics, intact engine parts, survivors who join you, and blueprints (free research).
- Risk depends on zone danger, team size, gear, Scavenger specialists and weather. Before you send a team, the screen shows "Danger: High. Bring a rad suit."
- Each zone **depletes** over time, which pushes you outward and eventually into building your own industry.

**Resources and chains**
| Resource | Source | Used for |
|---|---|---|
| Scrap | Salvage expeditions into the ruins | Smelted into metal |
| Metal | Smelter (scrap → metal) | Structure, tanks |
| Electronics | Salvaged at first, then built in a Fab | Probe cores, guidance |
| Kerosene (RP-1) | Refinery (salvaged oil/biomass) | Early engines |
| LOX / LH2 | Electrolysis plant (water + lots of power) | High-efficiency engines |
| Solid fuel | Chem works | Boosters, escape towers |
| Power | Generators → solar → wind | Everything |
| Food | Greenhouse | Survivors |
| Research | Lab | Tech tree |

**Key buildings:** Shelter, Greenhouse, Salvage Yard, Smelter, Refinery, Power, Lab, Workshop (makes parts), **Assembly Hall** (rocket designer), **Launch Pad** (grows in size tiers), Tracking Station (needed for flight control beyond the horizon).

## Rocket design (the heart of the game)
You stack parts vertically on a grid in the Assembly Hall. Each part has mass, cost, build time and reliability. Engines also have thrust and Isp.
- **Parts:** probe core, crew capsule, fuel tanks (by fuel type), engines (several tiers), solid boosters, decouplers, fairings, parachutes, heat shield, escape tower, landing legs, cargo/habitat modules, solar panels.
- **Live readout per stage:** wet and dry mass, thrust-to-weight ratio (TWR), burn time, **Δv = Isp · g₀ · ln(m₀/m_f)**, plus a plain-language verdict ("TWR 0.9: won't lift off").
- **Mission planner:** a delta-v map shows whether the design can reach its target:
  - Surface → low Earth orbit ≈ 9.4 km/s
  - LEO → trans-lunar injection ≈ 3.1 km/s
  - Lunar orbit insertion ≈ 0.8 km/s
  - Lunar landing ≈ 1.7 km/s (return trips need more)
- Designs are saved and reusable. Building one consumes resources and takes time.

## Flight (guided, or flown by hand)
- **Ascent:** a real-ish 2D simulation (gravity, drag, thrust, mass loss). You set a **gravity-turn profile** (start pitching at X km, target orbit altitude). Staging can be automatic or manual, and there's a throttle. Telemetry shows altitude, speed, Q, and a fuel bar for each stage. The view zooms from the rocket out to the whole turning Earth (the close-up Earth is painted pixel by pixel from the same map as the globe), swaps to a full-screen orbit map, and lets the player raise or lower the target orbit while the autopilot climbs.
- **Events:** max-Q stress, engine-out (from reliability rolls), stage separation, and fairing jettison.
- **In space:** a top-down Earth–Moon map. Transfers can be one tap (the game spends the Δv), or flown by hand in `space.ts`: n-body gravity on rails for the worlds, real burns, and a planner.
- **Landing:** a guided descent where you choose the site and the burn starts automatically. If Δv or TWR fall short, it doesn't go well.

## Failure (costly but recoverable)
You lose the rocket and payload. Crew survive if you fitted an escape system or parachutes. Every failure gives you a **post-flight report** naming the cause, e.g. "Stage 2 ran dry at 7.1 km/s, needed 7.8" or "Salvaged engine failed (72% reliability)". It also gives a little research ("lessons learned"), so failure still moves you forward.

## Phase 2: Moon colony
- Land a **habitat module**, then expand with more cargo landings.
- The colony is shown side-on, just like Earth, but with different rules: low gravity, a day/night cycle that needs batteries or a reactor, and life support.
- **Local resources:** regolith (metal, oxygen) and polar ice (water → LOX/LH2).
- **The payoff:** fuel made on the Moon is far cheaper to send onward than fuel lifted from Earth. That sets up the next era.
- **Site switching:** a site bar at the top (Earth / LEO / Moon). Each site runs at the same time in one shared clock.

## Time
Real-time with pause and speed controls: 1×, 5×, 50×, plus a warp of up to ~10,000× during transfers. Warp is blocked while a site has an emergency.

## Tech tree (eras)
1. **Scavenger:** salvage, smelting, sounding rockets (suborbital science)
2. **Orbital:** guidance, kerosene engines, satellites (weather forecasting, comms range)
3. **Lunar:** hydrolox engines, crew capsules, landers, habitats
4. **Cislunar:** lunar launch, aerobraking, space stations, fuel depots
5. **Interplanetary:** Mars transfers, methalox, Mars industry
6. **Deep space:** nuclear rockets, Ceres and asteroid mining, Jupiter
7. *Later:* interstellar

## First playable target: Earth → Moon colony
1. Build an Earth base from scavenging up to a launch pad
2. Launch a suborbital sounding rocket (tutorial launch)
3. Reach orbit with a satellite (unlocks weather forecasting)
4. Launch a crewed orbit
5. Land a probe on the Moon
6. Land a habitat and start a colony, then switch between Earth and the Moon

## Tech approach
- TypeScript + Canvas 2D in this Vite repo, in the folder `ascent/`.
- **The simulation is separate from rendering.** Game state and its tick are deterministic, and rendering only reads them. This keeps physics testable and leaves multiplayer possible later.
- Physics: fixed-timestep integration during ascent and landing. Orbits on rails use analytic Kepler elements.
- Saves go to localStorage as versioned JSON.

## Build milestones
- **M1:** Earth base. Side-view map, survivors, scavenging, production chains, buildings, research, save/load.
- **M2:** Assembly Hall. Part catalogue, stacking UI, live Δv/TWR readout, mission planner.
- **M3:** Ascent flight. 2D launch sim, gravity turn, staging, failures, post-flight report. Sounding rocket, then orbit.
- **M4:** Orbit map. Earth–Moon map on rails, satellites, transfers, time warp.
- **M5:** Moon. Landing, habitat, colony economy, site switching.
- **M6:** Polish. Weather and events, onboarding tutorial, art pass, balance.

## Later / maybe
Space stations with hangars for multiple ships, the moons of Jupiter, interstellar generation ships. **Multiplayer:** a shared solar system where players run separate colonies and trade fuel and parts, or co-op on one civilisation.

## Multiple launch sites
Earth can have several bases, and each is its own side-view site in the site bar. You found a new one by sending an **overland convoy** (survivors plus supplies), and it starts small. Sites come with trade-offs:
| Site | Bonus | Drawback |
|---|---|---|
| Home (temperate inland) | Already built, good salvage | No launch bonuses |
| Equatorial coast | +0.4 km/s from Earth's spin, easiest lunar transfers | Storm season, far from your industry |
| Polar | Best for polar orbits and scanning satellites | Cold (more power, less food) |
| Desert | Clear skies (few weather holds), lots of solar | Little water, so LOX/LH2 is expensive |

You move materials between Earth sites by convoy, which takes time and carries some risk. Later, rockets and depots in orbit join everything together.

## Starting state
3 survivors, 1 Shelter (cap 4), a small scrap pile, a hand generator, and the Suburbs ruins in reach.
