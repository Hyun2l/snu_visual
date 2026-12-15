# Decisions — 막차 대합실 '내 막차' 띠: 막차가 떠나는 승강장 (Pixelcore loop)

- **Deliverable:** loop — 8 s, seamless, a strip at the top of the '내 막차' panel behind the big LED time.
  Shipped as `img/lasttrain.mp4` + `.png`, shown at 2× (332×120).
- **Budget:** 45 min.
- **Frame:** 166×60. Smallest thing that must read: a train window (3×4 px). Side view across the tracks, camera locked.
- **Input:** words (내 막차를 Pixelcore로 다듬기). Subject: the 2호선 last train at 낙성대 after midnight.
- **Planes:** one play plane: the far wall (tiles, green line stripe) behind the track; the train in front of the wall;
  the near platform edge with its yellow line at the bottom. Darkest: the track pit; lightest: the lit train windows.
- **Shapes:** far wall · green stripe · track bed + two rails · train: long silver body, green stripe, lit windows,
  doors, a rounded cab at its head · platform edge + yellow line · two ceiling lamps out of frame (lights only).
- **Forms:** wall face-on; train body a horizontal cylinder (light on top, shade under); rails a lit lip.
- **Materials:** wall tiles · steel body (gloss .6) · glass windows emissive · stone platform.
- **Light:** two soft warm lamps above the platform; the train's windows are real lights that move with it.
- **Motion:** 0–1.5 s the train stands; 1.5–4.5 s it pulls away to the right (eased, whole px); 4.5–6 s empty;
  6–8 s the next one glides in from the left and stops where it stood at 0 → the loop closes. Window light follows.
- **Palette:** < 256. **Anchor:** warm-interior-lamplight. **Out of scope:** people, text.
