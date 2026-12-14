# Decisions — 막차 대합실: 낙성대 2호선 승강장, 00:30 (Pixelcore loop)

- **Deliverable:** loop — 8 s, seamless, backdrop of the app's 대합실 '승강장' tab (app.html room screen). Shipped as
  `img/platform.mp4` (+ `img/platform.png` poster). People are NOT in the art: the app draws them on top as sprites
  (they walk, so they cannot be baked), scaled by the floor's perspective.
- **Budget:** 90 min (loop default).
- **Frame:** 448×250 (= the old art's 1024×572 aspect, 1.79). Smallest thing that must read: the far lamps (2 px)
  and a far bench (6 px). Shown at ~2–2.5× in the app box (pixelated). Camera locked; one-point perspective down the
  platform (createRoom), eye at (150, 108).
- **Input:** words ("대합실을 Pixelcore로"), the old AI picture room1.png as a LAYOUT reference only (platform seen
  along its length, track side on the left, wall on the right, warm ceiling lights). Subject: an almost empty Seoul
  subway platform after midnight, warm lamps, screen doors, the last train's LED board.
- **Planes:** one room stage on the play plane (z .31 near → .56 far wall), the tunnel mouth behind it (dark).
  Darkest: the tunnel; lightest: the lamp tubes and the vending machine face.
- **Shapes:** floor (granite tiles, yellow tactile strip along the doors) · left: platform screen doors (glass panes
  in steel frames, a header band) · right: tiled wall with the line-2 green stripe, ad light-boxes · ceiling panels
  with two rows of lamp tubes · 2 columns · 2 benches · vending machine · bin · hanging LED board (text from the app).
- **Forms:** room planes from createRoom (floor pitch 60, walls yaw 55); columns round (cylinder); benches, machine,
  board: flat faces on the floor at their row's z.
- **Materials:** floor: polished stone tiles (gloss .5, reflect .25) · glass: dark teal, reflect .5, receive .5 ·
  tiles: pale green-grey, 1-cell joints · steel frames · lamp tubes emissive 110 · machine front emissive 70.
- **Light:** no sun (underground). Lamps = soft point lights at each tube (warm white 0xffe0b0, intensity .45),
  ambient cold .06. The tunnel has one red signal lamp. Bloom low.
- **Motion:** one lamp tube flickers (held steps, 2 dropouts per loop) · the signal lamp blinks 1 Hz · the
  machine's light breathes in 4 held steps. Loop 8 s; every period divides 8.
- **Palette:** stone 10 · glass 8 · tile 10 · steel 8 · warm lamp 6 · green stripe 4 · red 3 · machine 6, < 256.
- **Anchor:** warm-interior-lamplight (pools of light on large surfaces without rings).
- **Regions:** floor (pools under lamps), doors (glass reads as glass), wall (tiles + stripe), board.
- **Out of scope:** people (drawn by the app), text on the board/signs (the app's HTML overlay).
