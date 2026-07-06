# GesturePop Photobooth

AI hand gesture photobooth berbasis Astro + React island. Semua fitur utama berjalan di browser: kamera, MediaPipe Tasks Vision hand tracking, canvas effects, capture PNG, gallery lokal, dan download tanpa backend.

## Development

```sh
npm install
npm run dev:background
```

Kelola server background:

```sh
npm run dev:status
npm run dev:logs
npm run dev:stop
```

## Build

```sh
npm run build
npm run preview
```

Output statis Astro kompatibel dengan Vercel, Cloudflare Pages, dan Netlify. Tidak ada API key, upload gambar, atau server Node permanen.

## Gesture Map

- Open Palm: reset canvas/effect
- Index Finger: draw trail
- Pinch: heart/object spawn
- Peace: brush gesture
- Thumbs Up: capture photo
- Double Hand: confetti
- Clap: fireworks
- Swipe Left/Right: previous/next effect
- Circle Motion: portal

## Freeze & Clone

Gunakan tombol `Freeze Clone` untuk membuat hasil photobooth 4-grid. Aplikasi akan countdown, mengambil 4 pose berurutan, memberi flash setiap frame, lalu menggabungkan semuanya ke satu PNG berbingkai di gallery.

Tips hasil terbaik:

- Ganti pose setiap flash.
- Atur jeda antar foto lewat `Clone Delay` dari settings panel.
- Mirror mode ikut diterapkan ke video dan canvas effect saat export.

## Effect Toggle

Setiap effect di panel `Effects` punya status `ON/OFF`. Effect yang `OFF` tidak bisa dipilih dan tidak akan dirender, termasuk ketika gesture otomatis mencoba memicunya.

## Architecture

- `src/components/PhotoboothApp.tsx`: React island utama
- `src/hooks/useCamera.ts`: MediaDevices camera lifecycle
- `src/gesture/gestureEngine.ts`: landmark heuristics, gesture, event mapping
- `src/effects/effectEngine.ts`: canvas drawing, particles, capture compositing
- `src/effects/effectCatalog.ts`: reusable effect metadata
- `src/types/photobooth.ts`: shared TypeScript types

```sh
npm create astro@latest -- --template basics
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
│   └── favicon.svg
├── src
│   ├── assets
│   │   └── astro.svg
│   ├── components
│   │   └── Welcome.astro
│   ├── layouts
│   │   └── Layout.astro
│   └── pages
│       └── index.astro
└── package.json
```

To learn more about the folder structure of an Astro project, refer to [our guide on project structure](https://docs.astro.build/en/basics/project-structure/).

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).
