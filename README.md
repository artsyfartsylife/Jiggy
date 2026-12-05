# Jiggy

A calm jigsaw puzzle game for iPhone, built as a static web app (PWA) for GitHub Pages.

- Several hundred puzzles, 56 to 192 pieces each, cut at runtime from Unsplash photos (see [CREDITS.md](CREDITS.md)).
- Drag a piece up from the tray. Near its spot it slides in, locks, glows and catches the light; the pieces it joins glow briefly.
- The bulb places one piece, the eye shows the picture, the frame button shows edge pieces only.
- Pinch or double-tap the board to zoom. Progress saves on the phone.

## Develop

```
npm test                 # node --test: piece shapes, snapping, hints, saving
python3 -m http.server   # then open http://localhost:8000
node tools/make-icons.mjs
```

Bump `VERSION` in `sw.js` on every deploy so phones pick up the new build.
