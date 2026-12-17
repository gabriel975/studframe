# Studframe

Interactive generator for synthetic computer-vision datasets of interlocking building blocks. It renders procedural ABS-style pieces (and uploaded models) to PNG frames and writes pixel-accurate COCO labels.

## Run

```bash
npm install
npm run dev
```

Production build:

```bash
npm test
npm run build
npm run preview
```

## Pieces

Procedural geometry, millimetres:

| | |
| --- | --- |
| Stud pitch | 8 |
| Stud diameter | 4.8 |
| Stud height | 1.7 |
| Brick body | 9.6 |
| Plate body | 3.2 |

Library ids: `brick_2x4`, `brick_2x3`, `brick_2x2`, `brick_1x4`, `brick_1x2`, `brick_1x1`, `plate_2x4`, `plate_2x3`, `plate_2x2`, `plate_1x6`, `plate_1x4`, `plate_1x2`, `plate_1x1`, `plate_corner_2x2`, `slope_2x2`.

2×N pieces have hollow undersides with anti-stud tubes. 1×N pieces have center pins (a larger round clutch on 1×1). Edges are lightly beveled. The plastic is a semi-gloss clearcoat material with no logos.

`plate_corner_2x2` is a flat L with three studs. `slope_2x2` is a full-height 2×2 slope: one half is flat with two studs, the other half falls toward the front.

Uploaded `.glb`, `.gltf`, `.obj`, and `.stl` files are centered, seated on the ground, and scaled so the longest side is 32 mm. They go through the same camera, light, and annotation path. A glTF or OBJ that references extra files should be selected together with those files. GLB is self-contained.

## Labels

Each frame is rendered twice: a beauty pass, then an offscreen white-on-black silhouette with the same camera. The bounding box is the tight pixel extent of that mask. The segmentation polygon follows the pixel boundary, simplified by about one pixel, with holes bridged into the outer ring so the filled polygon matches the silhouette.

`annotations.json` is COCO:

- `categories` — one per selected piece id, or the custom class name
- `images` — file name, size, azimuth, elevation, roll, distance, color, lighting, background
- `annotations` — `bbox` as `[x, y, width, height]`, `area` in pixels, `segmentation` as polygon lists, `iscrowd: 0`

The zip layout is `images/<class>/<class>_000001.png` plus `annotations.json`.

**Preview annotation** renders the current orbit view at the export resolution and draws the bbox and polygon on top of the frame. The silhouette checkbox shows the mask that produced the label.

## Batch

The default camera is a 12×6 hemisphere (72 views), inside the 60–100 view range. Full sphere can include underside angles; the desk hides for those so the cavity is visible. Balanced mix keeps every piece × color × view and rotates through the lights and backgrounds you enabled. Full cross multiplies every factor.

Colors start from the reference set (white, black, dark gray, light gray, bright yellow, tan, orange, brick red, dark brown, dark green, lime, dark blue, powder blue, and lavender). Toggle, edit, add, or reset them in the panel.
