# Miriview

**Sit in the seat before you book it.**
A 3D ticketing demo for nine Korean ballparks and six music festivals, modeled and built with AI.

**[Open the live demo](https://miriview.pages.dev)** · [How it works](#how-it-works) · [How AI built it](#how-ai-built-it) · [Run it yourself](#run-it-yourself)

![Flying from the whole ballpark to a section, then into a single seat](docs/media/flow.webp)

A seat map tells you the price and the row number. It does not tell you that the foul pole will cut your view of home plate in half, or how small the batter looks from the upper deck. You find that out after you have paid and sat down.

Miriview (미리뷰, from the Korean *miri*, "in advance") moves that moment to before the purchase. Pick a ballpark, pick a section, tap a seat, and the camera flies there and sits down at eye level. Look around, slide to the next seat over, put two seats side by side, and book the one you like.

No view here is a stored picture. The nine ballparks have **186,595 seats** across 758 sections, and each seat has its own view, drawn live in the browser from where it stands. Festivals are sold by area rather than by numbered seat, so there you see the view from each area. Every 3D model the ballparks load, from the folding chairs to the players, fits in 825 KB.

> Bookings are simulated. No payment is taken and no ticket is issued.

## Try these seats

| | |
|---|---|
| [![Upper deck behind home plate](docs/media/seat-upper.jpg)](https://miriview.pages.dev/#/v/jamsil/317/6-9) | [![Field level behind the plate](docs/media/seat-plate.jpg)](https://miriview.pages.dev/#/v/jamsil/110/5-5) |
| [Jamsil 317, row 6: upper deck behind home](https://miriview.pages.dev/#/v/jamsil/317/6-9) | [Jamsil 110, row 5: right behind the plate, through the net](https://miriview.pages.dev/#/v/jamsil/110/5-5) |
| [![First-base side, near the foul pole](docs/media/seat-pole.jpg)](https://miriview.pages.dev/#/v/jamsil/101/5-16) | [![Choosing a seat inside a section](docs/media/section.jpg)](https://miriview.pages.dev/#/v/jamsil/317) |
| [Jamsil 101, row 5: far end of the first-base side](https://miriview.pages.dev/#/v/jamsil/101/5-16) | [Picking a seat: cyan ones are still open](https://miriview.pages.dev/#/v/jamsil/317) |
| [![Gocheok Sky Dome](docs/media/gocheok.jpg)](https://miriview.pages.dev/#/v/gocheok) | [![Pentaport Rock Festival](docs/media/festival.jpg)](https://miriview.pages.dev/#/v/pentaport) |
| [Gocheok Sky Dome, with the roof opened up](https://miriview.pages.dev/#/v/gocheok) | [Incheon Pentaport Rock Festival at night](https://miriview.pages.dev/#/v/pentaport) |
| [![Two seats side by side](docs/media/compare.jpg)](https://miriview.pages.dev/#/v/jamsil/317/6-9) | [![The same seat by day and by night](docs/media/day-night.jpg)](https://miriview.pages.dev/#/v/jamsil/120/5-14) |
| Two seats side by side: sections 120 and 317 | The same seat in section 120, by day and by night |

The interface is in Korean. At a ballpark the path is always the same: whole venue → section → seat → book. At a festival you choose a ticket and a date instead of a seat.

## How it works

Each venue starts as a small data file: outfield distances, tiers, section numbers, prices, tower positions. A plain JavaScript model turns that into every row and seat, with a position and a facing direction. It knows nothing about 3D, so the same model feeds the scene, the tests, and a flat 2D fallback for browsers without WebGL.

```mermaid
flowchart LR
    D["Venue data<br/>distances, tiers, prices"] --> M["Seat model<br/>758 sections, 186,595 seats"]
    M --> S["three.js scene<br/>stands, roof, lights, field"]
    M --> F["2D fallback<br/>no WebGL needed"]
    M --> T["415 tests"]
    S --> V["Your seat's view"]
    V --> B["Simulated booking"]
    F --> B
```

Getting from "a 3D stadium" to "a place you could sit in" came down to a few decisions, and some of them were reversals.

**Light direction came before detail.** Night games are lit by a handful of towers, so every surface should agree on where the light comes from. The roof and upper deck hide those towers from parts of the stands. That shadow is computed once while the scene is built, one sample every two metres in about 50 ms, and the chairs, aisles, concrete and grass all read the same result.

**We expected to need baked lighting, and measured that we didn't.** The Jamsil scene was exported to Blender and rendered with a path tracer as ground truth. Bounced light turned out to be 1.2% of the picture in the whole-park view, 4.2% in a section and 6.1% from a seat. What was wrong was the direct light on the opposite stand. Fixing a few constants did more than a lightmap would have.

**One stage, two seats.** Comparing seats does not open a second 3D scene. The same stage draws each seat's view in turn into its own picture, so both are drawn under the same light.

**The menus are glass, and the glass is part of the scene.** The page does not blur what is behind a menu; the 3D stage does. The last shader pass softens and bends the picture only where a panel sits, so it looks the same in Chromium and in WebKit, the engine behind Safari. Panels are distance fields that can melt into each other: open a comparison and one panel stretches and splits in two. The text stays ordinary HTML, and the glass limits its own brightness so the text keeps a contrast of at least 4.5 to 1.

**Wet ground shows the stage twice.** At S2O, a water festival, the ground in front of the stage is wet, and Jarasum sits on a river island. Those scenes are drawn once more, mirrored, at about a third of the resolution, and the water reads that picture back through its ripples. It costs about a quarter of a millisecond a frame, so it runs only where there is water to see.

![Standing behind the sound desk at S2O, with the stage lights reflected on the wet ground](docs/media/s2o.jpg)

**Day loads on demand.** A 2 p.m. game opens in daylight, and games at 5 p.m. or later open under the lights. You can switch either way. The daylight scene is a separate file, fetched the first time it is needed. Gocheok, which is a dome, and the festivals have no switch.

**The crowd came out.** Early versions filled the stands with thousands of spectators. At that size they read as pegs, and they hid the thing people came to see. Empty seats look calmer and make the available ones obvious.

**A still picture deserves more work than a moving one.** A quarter of a second after the camera stops, ten frames with sub-pixel offsets are averaged into one clean image. Then the ballpark's render loop switches off, so an idle page costs almost nothing.

**The stutter was shaders, not triangles.** On a first visit the page used to freeze for 2.4 to 2.9 seconds. Building shaders during the loading screen, splitting the first upload into small pieces and removing duplicate materials brought that to 0.3 to 0.5 seconds on the development Mac.

## How AI built it

One person set the direction in plain Korean: what to build, what looked wrong, what mattered more. AI agents (Claude, running in Claude Code) wrote the code, modeled the parts, took the screenshots and argued about the lighting.

```mermaid
flowchart TD
    P["Person<br/>direction and taste"] --> L["Lead agent<br/>plan, split, merge"]
    L --> A["Builder agents<br/>separate git worktrees"]
    A --> R["Tests, then an adversarial<br/>code review by other agents"]
    R --> J["Blind judges<br/>fresh agents, names hidden"]
    J -->|"what cost the most points"| L
    R --> D["Deploy"]
```

- **Hard objects** such as chairs, railings and light towers were modeled as code with [sculta](https://github.com/wrong-nebula/sculta), a modeling engine made for AI agents, and checked against photographs. The photographs are not in this repository.
- **Players** start from CC0 body data and were posed and dressed by Blender scripts.
- **Everything else**, from the roof trusses to the festival lasers, is generated in the browser by JavaScript.
- **Nobody grades their own work.** Screenshots go to agents that have never seen the project, shuffled with the names hidden and with real night-game photographs as the 100-point mark. Their scores are often lower than the builders hoped, which is why the step exists.
- **Not everything built gets in.** Twenty-three pieces of stage gear were modeled, wired in and measured, then left out: compared from ten places a visitor can stand, the difference was not visible.
- **Speed is measured in pairs.** Old and new builds run alternately and the median difference decides. A change that slows a frame by more than 1 ms goes back.

It is not a photograph yet. The stands beyond the infield and the area around most ballparks are still being worked on, and progress is logged in the [version history](#version-history).

## Run it yourself

```sh
npm install
npm run dev            # development server
npm test               # 415 checks, no browser needed
npm run build          # dist/
npm run build:single   # dist-single/index.html, one file that opens without a server
```

Any seat has a direct address: `#/v/<venue>/<section>/<row>-<seat>`, for example `#/v/jamsil/317/6-9`. Add `?2d=1` before the `#` to see the 2D fallback. `stage-dev.html` opens the 3D scene without the interface.

```
src/data/      venue data: ballparks.js, festivals.js
src/model/     sections and seats, no 3D
src/three/     the 3D stage and scenes, plus two packed model files
src/ui/        screens (React), loading screen, 2D fallback
src/actions.js address and clicks → state
src/link.js    state → stage
test/          node --test
```

Built with [three.js](https://threejs.org), [React](https://react.dev), [Astryx](https://www.npmjs.com/package/@astryxdesign/core) components, [Lucide](https://lucide.dev) icons and [Vite](https://vite.dev). It has been tested in desktop Chromium, in WebKit (the engine behind Safari) and at phone sizes, but not yet on physical phones. Code comments and commit messages are in Korean.

## Data and credits

- **Unofficial.** Miriview is a personal demo with no connection to the KBO, its clubs, the venues or the festivals. Names are used only to say which place is shown. The advertisements in the ballparks are for made-up companies.
- **Prices** were copied from official 2026 price lists, with sources noted in the data files. Prices marked 예상 are estimates. Availability is invented.
- **Section numbers** follow the direction and style of each club's seating chart. Section, row and seat counts are computed from the venue's shape and can differ from the real ones.
- **Surroundings of Jamsil** come from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors. The derived data in `src/three/jamsil-around.js` is available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
- **Surface textures** are based on CC0 materials from [Poly Haven](https://polyhaven.com) (granular_concrete, concrete_floor_02, worn_mossy_plasterwall, dirty_concrete) and [ambientCG](https://ambientcg.com) (Plastic004, Plastic014B, Plastic018B).
- **Player bodies** are based on CC0 data from [MakeHuman](https://static.makehumancommunity.org) and MPFB.
- **Fonts**: Miri Sans (a renamed subset of Pretendard with only the characters this app shows), Barlow Condensed, and Inter for the seat numbers, all under the SIL Open Font License.
- **Interface**: Astryx components (MIT) and Lucide icons (ISC).

## License

The code and the models made for this project are released under the [MIT License](LICENSE). The OpenStreetMap data, textures, body data and fonts listed above keep their own licenses, and the names of clubs, venues and festivals belong to their owners.

## Version history

| Version | Date | Summary |
|---|---|---|
| v0.3.6 | 2026-12-31 | Chairs look used: faint scratches, sun-faded rims, small differences in how each one sits, and a contact shadow on the floor. The infield dirt is packed where people stand and run, and the grass varies across the field. Floodlight glare no longer washes out the night sky in the open-air parks other than Jamsil, and open seats in the section view are shaded like the chairs around them |
| v0.3.5 | 2026-12-31 | Players, umpires and coaches wear loose uniforms with folds, shade their own bodies, and cast a separate shadow from each light tower. The dugouts and the bullpen fence at Jamsil are now deep navy with padded walls, a roof lip and seams, instead of plain gray boxes. On high-density displays the picture sharpens to every pixel once you stop moving |
| v0.3.4 | 2026-12-31 | Night from the seats looks more like a photograph: a darker sky and skyline, softer halos around the light towers, and seats right in front of you that no longer sink into black. Chairs vary in color and wear, and the lower deck seen from upstairs is made of real chairs instead of flat tiles |
| v0.3.3 | 2026-12-31 | Grass and infield dirt repainted after photographs of real night games, with brighter light on the field from the seats. Flying between the whole ballpark and a section no longer flips the picture upside down for a moment, and changing your mind halfway through a flight continues smoothly |
| v0.3.2 | 2026-12-30 | The camera takes its time: flying from a section into a seat now lasts two seconds instead of 0.8, because the view swings almost all the way around on the way in. The peak turning speed is about a quarter of what it was, and the light, chairs and shadows keep pace with the camera |
| v0.3.1 | 2026-12-29 | The menus are now glass drawn by the 3D stage itself, and one panel splits in two when you compare seats. The stage lights reflect on the wet ground at S2O and on the river at Jarasum, stage trusses look like bare metal, switching between day and night is a true cross-fade, and the packed 3D models download at about a third of their size |
| v0.3.0 | 2026-12-28 | A new interface built with React and Astryx components, two seats compared side by side, and a day and night switch: afternoon games now open in daylight |
| v0.2.19 | 2026-12-28 | The code is now open source under the MIT License |
| v0.2.18 | 2026-12-24 | On a phone held upright, home plate is now in view from every seat (it used to be off screen for about three quarters of the infield), and the view re-aims when the phone is turned or folded. The other eight ballparks sit in their own neighbourhood of avenues, car parks and woods |
| v0.2.17 | 2026-12-24 | The other eight ballparks catch up with Jamsil from the seat: railings, dugouts, scoreboard frames and roof beams, plus players, umpires and coaches in the colours of the day's two teams. Seats beside the foul poles are fully in frame, and long seat names no longer run into the buttons on narrow windows |
| v0.2.16 | 2026-12-24 | Home plate stays in view from the back rows under the roof in all nine ballparks (it used to slip behind the seat info, or off the screen, in six of them) |
| v0.2.15 | 2026-12-24 | First visit opens about 30% faster (4.8s to 3.4s on desktop, 3.4s to 2.5s at phone size, shaders compiled from scratch), empty seats fold up and weather one by one, a skyline where no two buildings repeat, players whose feet and shadows meet the ground |
| v0.2.14 | 2026-12-24 | Lit air and glow around the light towers, a living neighborhood around the ballpark, repainted roof and stands, section camera that steers clear of the foul pole, shaded folds and rims on the seats in front, stadium name and price text kept readable over the lights |
| v0.2.13 | 2026-12-24 | Repository opened to the public with an English README |
| v0.2.12 | 2026-12-24 | Crowd removed and chairs remodeled, boxy shapes rounded off, shadows from all six light towers, light gathered on the chosen section, seat-view brightness matched to a path-traced reference, 11 duplicate shaders removed |
| v0.2.11 | 2026-12-23 | Eleven people on the field at Jamsil, seat-view lighting matched to night-game photographs, outfield stands rising toward the foul poles |
| v0.2.10 | 2026-12-22 | New section-view framing, Jamsil roof edge, banners and skyline, light towers with lattice legs |
| v0.2.9 | 2026-12-22 | Real streets and parking around Jamsil from OpenStreetMap, working scoreboard layout, 2026 season schedule, ten-frame averaging for still views |
| v0.2.8 | 2026-12-22 | Jamsil rebuilt after the real stadium: towers, facade, roof underside, stairs and gates |
| v0.2.7 | 2026-12-22 | Modeled chairs with armrests and cup holders, first-visit freeze cut to 0.3 to 0.5 seconds, rendering stops when idle |
| v0.2.6 | 2026-12-22 | Smoother flights and venue changes, scene built in small steps |
| v0.2.5 | 2026-12-22 | Seat-view colors and light taken from night-game photographs |
| v0.2.4 | 2026-12-22 | Section numbers follow each club's seating chart |
| v0.2.3 | 2026-12-22 | Gocheok looks like a dome, with light falling from its ceiling |
| v0.2.2 | 2026-12-21 | A different facade for every ballpark, light that fades with distance |
| v0.2.1 | 2026-12-21 | Live-broadcast screens at Pentaport, public demo address |
| v0.2.0 | 2026-12-16 | Two EDM festivals, seats lit from the direction of the towers |
| v0.1.0 | 2026-12-15 | Nine ballparks, festival stages, section and seat views, simulated booking |
