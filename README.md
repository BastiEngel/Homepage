# Portfolio Homepage

A single-page portfolio website built with SvelteKit 5, featuring a decorative garland line with interactive keychain tags, project sections, and scroll animations.

## Tech Stack

- **SvelteKit 5** with Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`)
- **Tailwind CSS v4** (CSS-first `@theme inline`, no `tailwind.config.js`)
- **TypeScript**
- **@sveltejs/adapter-static** for GitHub Pages deployment

## Architecture

### Content

All texts, images and settings live in `content/` (see `content/LIESMICH.md`). `scripts/build-content.mjs` runs as a Vite plugin, checks the files, creates small versions of the images in `static/media/` and writes `src/lib/generated/content.json`. Both outputs are ignored by git. Components read the data through `src/lib/content.ts`.

Colors from `content/site.yml` are injected as `--cfg-*` CSS variables in `:root` (via `src/lib/utils/theme.ts`), then mapped to `--color-*` in `@theme inline` (in `src/app.css`) to avoid circular references with Tailwind.

### File Structure

```
content/            # Texts, images, videos, colors, links
scripts/            # Content build, font download, archive tile screenshot
src/
├── app.css         # Tailwind imports, theme mapping, global styles
├── lib/
│   ├── content.ts  # Typed access to the content, responsive images
│   ├── components/
│   ├── types/
│   └── utils/
└── routes/         # Home, archive, projects/[id], imprint, privacy
static/
├── fonts/
└── images/         # Logo and photos of the keys
```

### Garland System

The decorative garland line spans the full page:

1. **`garlandPath.ts`** generates a Catmull-Rom spline that zigzags through the hero section, then flows in S-curves below
2. **`GarlandLine.svelte`** renders this as an SVG `<path>` with a scroll-driven stroke-dashoffset draw animation
3. **`GarlandTag.svelte`** places interactive keychain tags along the hero portion of the path

Tag distribution uses a grid-based approach:
- Detects zigzag rows by finding where the path's X-direction reverses
- Assigns evenly-spaced columns with a stride-2 shuffle to avoid diagonal alignment
- Computes the path tangent angle at each point for ring-line alignment

Each keychain tag features:
- Two PNG layers (ring-back at z:1, ring-front at z:10) with a garland line segment between them
- A project cover image visible through the transparent label window
- A brass key dangling from the ring hole with independent swing physics
- JS-driven idle sway with smooth blend-to-interaction on hover
- Spring physics for mouse interaction (stiffness: 0.08, damping: 0.88)
- A synced specular sheen on the cover image
- Project title overlay on hover

### Keychain Image Requirements

The keychain PNGs must be **square (1:1)** with **transparent backgrounds**. The label window must also be transparent (alpha = 0). Current positioning values are calibrated for the provided keychain images:

| Value | Purpose | Current |
|-------|---------|---------|
| `ring-back` clip | Top ring behind line | `inset(0 0 85% 0)` |
| `ring-front` clip | Body + ring front | `inset(8% 0 0 0)` |
| Cover position | Image in label window | `top:34% left:39% w:20% h:44%` |
| Ring-hole position | Key pivot point | `top:94px left:82px` (at 416px) |
| Pivot Y | Sway/push origin | `47px` |

To use different keychain images, these values need recalibrating to match the new images' window and hole positions.

### Custom SVG Path

The procedurally generated garland path can be replaced with a hand-drawn SVG path. The tag positioning system uses native SVG DOM methods (`getPointAtLength`, `getTotalLength`) that work with any `<path>` element. Replace `generateGarlandPath()` with your imported path `d` attribute string.

## Adding Projects

Copy `content/projects/_vorlage`, rename it (e.g. `06-my-project`) and fill in `text.md`. All options are described in `content/LIESMICH.md`.

## Development

```bash
npm install
npm run dev          # Start dev server
npm run build        # Static build to /build
npm run preview      # Preview built site
```

### Customization

- **Colors/fonts**: Edit `content/site.yml` (hot-reloads in dev)
- **Content**: Edit `content/projects/*/text.md`
- **Layout**: Components in `src/lib/components/`

## Deployment

Configured for GitHub Pages via `@sveltejs/adapter-static`. Set `BASE_PATH` environment variable for subdirectory deployments:

```bash
BASE_PATH=/repo-name npm run build
```
