# jassk0.github.io

My site. One strand of orange printer filament writes my name, runs past the things I make, and gets printed into Toronto. The light and the backdrops come from my own photographs.

No build step: edit and refresh. To run it locally, use `python -m http.server` and open http://localhost:8000.

- `index.html`: all the words
- `main.js`: the strand, the scroll chapters and the light
- `strand.js`: the filament itself, rewritten in place every frame
- `models.js`: every object, built in code
- `data.js`: average bankrolls from my [BlackJack-Analytics](https://github.com/JassK0/BlackJack-Analytics) engine
- `photos/` and `light/`: my photos, and the defocused copies used as backdrops and reflections

To add a photo, put it in `photos/`, a blurred copy in `light/`, and a line in `PHOTOS` in `main.js`.

Uses [Three.js](https://threejs.org) (MIT) and the Familjen Grotesk typeface (OFL).
