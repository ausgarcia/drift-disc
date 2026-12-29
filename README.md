<p align="center">
  <img src="public/apple-touch-icon.png" alt="Drift Disc" width="96" />
</p>

<h1 align="center">Drift Disc</h1>

<p align="center">
  Cozy isometric 3D disc golf with curved flight physics, live wind, a 4-zone campaign, and Daily &amp; Practice islands.
</p>

<p align="center">
  <a href="https://ausgarcia.github.io/drift-disc/"><strong>Play Live (Web / PWA)</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/ausgarcia/drift-disc/releases"><strong>Releases (Android APK)</strong></a>
</p>

<p align="center">
  <img src="docs/store/feature-graphic.png" alt="Drift Disc — Isometric 3D disc golf with live wind" width="820" />
</p>

## Google Play Store Showcase

<p align="center">
  <img src="docs/store/phone-1.png" alt="Play Cozy 3D Islands" width="210" />
  <img src="docs/store/phone-2.png" alt="Shape Every Flight" width="210" />
  <img src="docs/store/phone-3.png" alt="Explore 40 Levels" width="210" />
  <img src="docs/store/phone-4.png" alt="Master Every Throw" width="210" />
</p>

### Desktop Gameplay

<p align="center">
  <img src="docs/screenshots/desktop.png" alt="Drift Disc desktop gameplay" width="760" />
</p>

## Features in Release

*No stable release yet — all published builds are currently prereleases.*

## Features in Prerelease (`v0.3.1`)

- **4-Zone Asymmetric Campaign (40 Levels):** Unlockable Fog-of-War world map spanning **Twilight Park**, **Drift Islands**, **Alpine Crags**, and **Golden Valley** with stroke limits, persistent progress, and low-poly biome backgrounds.
- **Level Select Home Flow:** Opens directly to the Campaign Map focused on your next unlocked level, with one-tap access to **Daily** and **Practice** islands, context-aware resume, and a streamlined pause menu.
- **Disc Flight & Wind Physics:** Three discs with standard flight ratings — **Zephyr Driver** (`10 | 5 | -2 | 3`), **Canopy Mid** (`5 | 5 | -1 | 1.5`), and **Acorn Putter** (`2 | 4 | 0 | 0.5`) — affected by live wind speed, wind direction, and terrain slopes.
- **Shot Shaping & Touch/Mouse Controls:** Cycle **Backhand**, **Forehand**, and **Tomahawk** (high vertical overhand lob), pair with **Hyzer / Flat / Anhyzer** release angles, interactive throw-type pop-ups and guide, standing-height release, terrain-aware auto-pitch, drag-disc aiming, and 360° camera rotation.
- **Low-Poly 3D Islands:** Faceted sloped terrain with 1-to-1 slope collision and grass settling, 3D low-poly pines, birches, bushes, and boulders, Morning Coastal and Dusk themes, and animated basket vanish into an exact-center next tee.
- **Daily & Practice Modes:** Seeded Daily Island courses plus randomized Practice islands across **Archipelago**, **Crescent Atoll**, **Highland Ridge**, and **Twin Islands** layouts.
- **Android APK (`v0.3.1`):** Packaged as a standalone Android 8.0+ app with adaptive launcher icon, hardware/gesture Back navigation, and paused 3D rendering while browsing the map.

### Unreleased on `main` (ahead of `v0.3.1`)

- **GitHub Pages Web Deployment:** Automated deployment workflow publishing the web build to [ausgarcia.github.io/drift-disc](https://ausgarcia.github.io/drift-disc/).
- **iOS PWA Support:** Web app manifest, Apple touch icon, and standalone viewport configuration for Add-to-Home-Screen on iOS.

## Tech Stack

- **Web / Game Engine:** TypeScript, Vite, HTML5 Canvas (custom isometric 3D renderer and disc flight physics, zero runtime npm dependencies)
- **Android Wrapper:** Kotlin + AndroidX WebView (`minSdk 26` / Android 8.0+)
- **Deployment:** GitHub Actions → GitHub Pages & GitHub Releases (signed APK)

## Getting Started

### Prerequisites

- Node.js 20+ and npm

### Local Development

```bash
npm install
npm run dev
```

Opens the Vite dev server on `http://localhost:5173`.

### Build & Preview

```bash
npm run build
npm run preview
```

### Sync Web Assets to Android

```bash
npm run sync:android
```

Builds `dist/` and copies the bundle into `android/app/src/main/assets/www/`. Prebuilt APKs are available on the [Releases](https://github.com/ausgarcia/drift-disc/releases) page.

## License

Copyright (c) 2026 Austin Garcia. All rights reserved. See [LICENSE](LICENSE) for details.
