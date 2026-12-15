# Decisions — 막차 대합실 도입부: 우주 → 지구 → 한국 → 서울

- **Deliverable:** film — 7.2 s, one shot (a continuous descent), embedded in index.html as an iframe; when it ends it
  posts `px-done` and the old canvas takes over at Seoul (서울 → 낙성대 → app.html). Files: intro-px/{index.html, main.js, engine/, data/}.
- **Budget:** 90 min (film default; the user gave none).
- **Frame:** 480×270, shown ×3 at 1440×900. The smallest thing that must read: the Korean peninsula at the first
  globe beat (R 64 px, Korea ≈ 9 px tall = 3 % of the short side) and Jeju/Tsushima at the Korea beat (≥ 4 px).
  Camera: locked frame; the subject (an orthographic globe) is re-projected per held step (every 2 ticks = 30 fps):
  centre longitude/latitude and radius R follow the timeline.
- **Input:** words only ("한국·중국·일본 같은 진짜 나라가 보이게", "Pixelcore로"). Authority for geography: Natural Earth
  10 m land, rivers, populated places (public domain) + the project's own subway stations (lon/lat) so the last beat's
  lights sit where the map's stations are. Subject: real East Asia at 00:30 KST, night side, from orbit down to Seoul.
- **Planes:** sky (stars, unlit, z 1) · globe (play plane, z .42, occ 0: it lights, it casts nothing). Darkest dark:
  space; lightest light: Seoul's lights (emissive) and the day crescent at the west limb.
- **Shapes:** the globe disc (R 34 → 40 000 px) with the coast as its inner edge; the atmosphere shell (1–2 px beyond
  the limb); city-light clusters; rivers cut into land. Stars: lone px, < 0.4 % of the frame.
- **Forms:** globe = round (sphere normals per px from the orthographic projection; flat when R ≫ frame).
- **Materials:** ocean (navy ramp, shelf one step lighter within ~2 cells of land) · land (olive-grey, two steps by a
  world-anchored noise in lon/lat, ice above 66° N / below 60° S) · city lights (warm ramp, emissive 40–125 by light
  density, hashed per lon/lat cell once a cell is ≥ 2 px so lights cluster and never boil) · atmosphere (blue, lit).
- **Light:** 00:30 KST = 15:30 UTC: the sun stands over ~52° W, 23° S, so the visible hemisphere is night and the
  terminator lies at the west limb. Key: azimuth 180 (from the left), elevation 8, warm white 1.3 → a thin day
  crescent on the left limb at the globe beats. Fill: cold moonlight, ambient ≈ .16 so coast and land read. Lamps:
  the cities themselves are emissive (bloom gives their glow). No haze.
- **Motion:** the camera's lon/lat/R timeline (a film, no loop): 0–1.2 s space, globe R 34 at 100° E slowly turning;
  1.2–3.0 s rotate to 127° E 36° N, R → 150; 3.0–5.4 s Korea, R → 2 600; 5.4–7.2 s Seoul on 낙성대, R → 40 000. Held
  steps every 2 ticks; star field still (it is the sky).
- **Palette:** ramps: space 3 · ocean 10 · land 10 · ice 6 · city 8 · atmosphere 6 · star 3, under 256. Accent: the
  warm city colour, only on lights.
- **Anchor:** none (style property wanted: many small emitters, each a real light → close to cave-village-warm-windows).
- **Regions to check:** korea (the peninsula at the Korea beat: land, coast reads, Seoul brightest) · japan · china
  coast · ocean (calm navy, not black) · limb (day crescent + shell).
- **Out of scope:** country borders and labels (the user removed the captions); clouds; a real night-light satellite
  image (no bitmaps); the 서울 → 낙성대 part stays the existing canvas with the subway map.
