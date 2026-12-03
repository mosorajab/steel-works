# Steel Works

Steel Works is an interactive showcase for four matte raw sheet-steel concepts. GitHub Pages serves the root of `main`. There is no build step. To preview locally, run `python3 -m http.server` from this directory and open the local address in a browser.

The geometry for the tray, incense holder, magazine holder and wall planner lives in `models.js`. The collection loads the Three.js viewer as it approaches the viewport and uses WebP renders from the same geometry for its initial and WebGL fallback views. Three.js 0.183.2 is distributed under the included MIT license.

The hero still life was generated with OpenAI's built-in image tool. The brief called for a rectangular matte mill-finish steel tray with 45° corner relief cuts and four single upturned flanges, shown with brass keys on a walnut table and olive backdrop.
