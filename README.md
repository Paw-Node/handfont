# handfont

Turn your handwriting into a real TrueType font. Print a template, fill in the
boxes by hand, scan it back, and download a `.ttf`.

## How it works

1. **`GET /api/template`** builds a two-sheet PDF with 72 labelled boxes — one
   per character — plus baseline and x-height guides and four black
   registration squares.
2. You print it, draw one character per box, and photograph or scan the sheets.
3. **`POST /api/process`** locates the registration squares, undoes the
   perspective, crops each box, traces the ink into outlines, and assembles a
   TrueType font.

Everything runs in memory per request. Nothing is written to disk or stored.

## The pipeline

| Stage | Approach |
| --- | --- |
| Template | `pdf-lib`, driven by the constants in `src/lib/layout.ts` |
| Decode & flatten | `sharp` for pixels, custom homography + bilinear warp |
| Find the sheet | Otsu threshold, connected components, corner extremes |
| Trace ink | `potrace`, one cell at a time |
| Build the font | Outlines → SVG font → `svg2ttf` |

`src/lib/layout.ts` is the single source of truth for geometry. The template is
drawn from it and the scanner derives its crop rectangles from it, so the two
cannot drift apart.

### Notes on a couple of decisions

**Why not opentype.js for output?** It writes CFF outlines and emits an `OTTO`
(OpenType/CFF) file, which is an `.otf`, not a `.ttf`. `svg2ttf` writes real
`glyf`/`loca` tables. opentype.js is kept as a dev dependency for inspecting
generated fonts in tests.

**Winding direction.** potrace emits `fill-rule="evenodd"` paths, which say
nothing about contour direction. TrueType fills with the non-zero rule, so
`normalizeWinding` derives direction from contour nesting — outer contours run
clockwise and each level of enclosure flips the sense. Without this, counters
in letters like `o` and `B` fill in solid.

**Ink threshold.** The printed baseline guide is the darkest thing on the sheet
that must *not* be traced. The ink cutoff is pinned to a fraction of the
measured paper white so it stays well below the guide even on a dark scan.

## Orientation and rotation

The top-left registration square is larger than the other three. Corners are
first picked by their extremes in image space, then rolled around so the
oversized marker leads. A sheet scanned sideways or upside down still works.

## Development

```bash
npm run dev          # http://localhost:3000/handfont
npm run build
npm run lint
```

The app is served from a sub-path, not the root of its domain. `BASE_PATH` in
`src/lib/base-path.ts` is the single source of truth: `next.config.ts` hands it
to `basePath`, which covers routing, `next/link` and the `/_next` assets, and
anything that builds a URL by hand goes through `withBasePath`. A visitor who
opens the root is redirected to the sub-path, for when the app has a domain of
its own.

## Tests

```bash
npm run verify       # end-to-end pipeline against synthetic sheets
npm run start &      # verify:http needs a running server
npm run verify:http  # API contract and error handling
```

`npm run verify` synthesises printed sheets — guides, borders, registration
marks and all — with typeset characters standing in for handwriting. It runs
them through the real pipeline flat, perspective-distorted, underexposed, and
partly blank, then checks the resulting font: baseline alignment, cap height,
descenders, hollow counters, and a line of text shaped by pango through
fontconfig rather than by opentype.js.

Artifacts land in `$TMPDIR/handfont-verify` if you want to look at the
flattened scans or rendered specimens.

## Deployment

Publishing a GitHub release builds the image and pushes it to
`ghcr.io/paw-node/handfont`, tagged with the release tag and the commit SHA.
The image is a Next.js standalone build on `node:24-slim`, listening on port
3000 as a non-root user.

It runs on the PawNode k3s clusters under Argo CD, at
<https://dev.pawnode.co/handfont> and <https://pawnode.co/handfont>. Manifests
live in `apps/web/handfont/` in `pawnode-kubernetes-dev` and
`pawnode-kubernetes-prod`; bump the image tag there to deploy a release.
