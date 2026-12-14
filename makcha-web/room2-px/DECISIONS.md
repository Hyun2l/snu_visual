# Decisions — 막차 대합실: 낙성대역 지하 대기실, 00:30 (Pixelcore loop)

- **Deliverable:** loop — 8 s, seamless, backdrop of the app's 대합실 '룸' tab. Shipped as `img/lounge.mp4` + `img/lounge.png`.
  People are NOT in the art: the app draws them as sprites scaled by the floor's perspective.
- **Budget:** 60 min.
- **Frame:** 448×250 (aspect of the app box, 1.79). Smallest thing that must read: a far seat (4 px). Camera locked;
  one-point perspective into a wide, low concourse (createRoom), eye at (224, 104), a long lens (focal 1.0·W) so the
  room is wide and shallow, unlike the deep platform tab.
- **Input:** words ("룸도 그려줘"); the old picture room2.png as LAYOUT reference only (seats, a lit kiosk, gates, warm
  lamps). Subject: a station's underground waiting hall after the last trains, half the lights still on.
- **Planes:** one room stage on the play plane. Darkest: the gate passage on the right wall; lightest: the kiosk's
  shop window and the ceiling downlights.
- **Shapes:** floor (large terrazzo tiles) · back wall: lower wood wainscot, upper pale wall, a long dark departure
  board, a convenience kiosk with a lit window and half-down shutter · left wall: three ad light boxes · right wall:
  ticket gates in front of a dark passage, a green exit sign · ceiling with round downlights · 3 rows of orange seats.
- **Forms:** room planes from createRoom; seats as small boxes (top + front faces with their own normals).
- **Materials:** terrazzo (gloss .45, reflect .2) · wood wainscot · painted wall · steel · orange plastic.
- **Light:** no sun. Downlights: soft warm points, wide radius (edges off the walls). Kiosk window: soft warm area
  light on the floor before it. Ad boxes: emissive only. Ambient cold .1.
- **Motion:** the middle ad box changes picture in held steps every 2 s · one downlight flickers twice per loop · the
  exit sign is steady. Loop 8 s; every period divides 8.
- **Palette:** < 256 with mixed ramps for terrazzo, wall and wood under the lamps.
- **Anchor:** warm-interior-lamplight.
- **Out of scope:** people, text.
