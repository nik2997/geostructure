# Stereonet 3D

Structural geology in 3D, right in the browser: pit wall mapping, boreholes and stereonets in one view.

**Open the app:** https://geostructure.app

Mirror for networks where GitHub is blocked: https://ru.geostructure.app

![Stereonet 3D](og.png)

## What it does

- Loads pit surfaces (DXF), mapping points (Excel / CSV), borehole structural data (.dips8) and orthophotos
- Select points in 3D and see them on the stereonet at once — and the other way round
- Density contours (smoothed, Fisher, Schmidt), joint sets, Terzaghi correction
- Kinematic analysis: planar sliding, wedge and toppling, with hazard highlighting on the terrain
- Z / depth window with playback and GIF / video export
- Two diagrams side by side with a shared density scale, item comparison
- Export to PNG, Excel and .dips8; a project is saved as a single HTML file that opens offline
- Russian and English interface

Everything runs locally in your browser: your data is never uploaded. The only network request the app makes is the optional feedback form, and it sends only what you write and attach.

## Repository

```
src/index.html   page markup with {{CSS}} and {{JS}} placeholders
src/css/         styles, in load order
src/js/          application modules, in load order
build.mjs        joins src/ into index.html
index.html       the built app served at geostructure.app
feedback-worker/ Cloudflare Worker behind the feedback form
.github/         workflow that copies the site to the ru.geostructure.app mirror (Yandex Object Storage)
```

Build (Node 18+, no dependencies):

```
node build.mjs
```

## Credits

Built by [Nikita Merkulov](https://www.linkedin.com/in/nikita-merkulov-4637103b0).

The interface font is a modified [Comic Relief](https://github.com/loudifier/Comic-Relief), © 2013 The Comic Relief Project Authors, licensed under the [SIL Open Font License 1.1](https://openfontlicense.org).

---

**Stereonet 3D** — структурная геология в 3D прямо в браузере: картирование бортов карьера, скважины и стереограммы в одном окне. Данные не покидают ваш компьютер — приложение работает локально.
