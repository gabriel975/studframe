export interface Point {
  x: number
  y: number
}

export interface MaskAnnotation {
  /** COCO bbox [x, y, width, height] in pixels, origin at the top-left. */
  bbox: [number, number, number, number] | null
  /** Exact count of object pixels. */
  area: number
  /** One or more polygons, each [x1, y1, x2, y2, ...]. Holes are bridged. */
  segmentation: number[][]
}

const EDGE = (x1: number, y1: number, x2: number, y2: number) => `${x1},${y1}>${x2},${y2}`

/**
 * Trace pixel-tight contours of a binary mask.
 * Coordinates are the corners of object pixels (a pixel at (x, y) occupies [x, x+1] × [y, y+1]).
 */
export function traceContours(bin: Uint8Array, width: number, height: number): Point[][] {
  const next = new Map<string, Point[]>()
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const key = `${x1},${y1}`
    let list = next.get(key)
    if (!list) {
      list = []
      next.set(key, list)
    }
    list.push({ x: x2, y: y2 })
  }

  const at = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0
    return bin[y * width + x]
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!at(x, y)) continue
      if (!at(x, y - 1)) add(x, y, x + 1, y)
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1)
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1)
      if (!at(x - 1, y)) add(x, y + 1, x, y)
    }
  }

  const visited = new Set<string>()
  const contours: Point[][] = []

  for (const [startKey, ends] of next) {
    const [sx, sy] = startKey.split(',').map(Number)
    for (const end of ends) {
      const firstEdge = EDGE(sx, sy, end.x, end.y)
      if (visited.has(firstEdge)) continue
      const contour: Point[] = [{ x: sx, y: sy }]
      let px = sx
      let py = sy
      let cx = end.x
      let cy = end.y
      let guard = 0
      const limit = width * height * 8
      while (guard++ < limit) {
        visited.add(EDGE(px, py, cx, cy))
        if (cx === sx && cy === sy) break
        contour.push({ x: cx, y: cy })
        const options = next.get(`${cx},${cy}`)
        if (!options) break
        const chosen = chooseNext(px, py, cx, cy, options, visited)
        if (!chosen) break
        px = cx
        py = cy
        cx = chosen.x
        cy = chosen.y
      }
      if (contour.length >= 3) contours.push(contour)
    }
  }

  return contours
}

function chooseNext(
  px: number,
  py: number,
  cx: number,
  cy: number,
  options: Point[],
  visited: Set<string>,
): Point | null {
  const ix = cx - px
  const iy = cy - py
  let best: Point | null = null
  let bestCross = -Infinity
  let bestDot = Infinity
  for (const option of options) {
    if (visited.has(EDGE(cx, cy, option.x, option.y))) continue
    const ox = option.x - cx
    const oy = option.y - cy
    const cross = ix * oy - iy * ox
    const dot = ix * ox + iy * oy
    if (cross > bestCross + 1e-6 || (Math.abs(cross - bestCross) <= 1e-6 && dot < bestDot)) {
      bestCross = cross
      bestDot = dot
      best = option
    }
  }
  return best
}

export function signedArea(points: Point[]): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const next = points[(i + 1) % points.length]
    area += points[i].x * next.y - next.x * points[i].y
  }
  return area / 2
}

export function pointInPolygon(x: number, y: number, points: Point[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x
    const yi = points[i].y
    const xj = points[j].x
    const yj = points[j].y
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 0.0) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function distToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(point.x - a.x, point.y - a.y)
  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

export function simplifyClosed(points: Point[], epsilon: number): Point[] {
  if (points.length < 4) return points.slice()
  const simplified = rdp(points, epsilon)
  return simplified.length >= 3 ? simplified : points.slice()
}

function rdp(points: Point[], epsilon: number): Point[] {
  let maxDistance = 0
  let index = 0
  const start = points[0]
  const end = points[points.length - 1]
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distToSegment(points[i], start, end)
    if (distance > maxDistance) {
      maxDistance = distance
      index = i
    }
  }
  if (maxDistance > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon)
    const right = rdp(points.slice(index), epsilon)
    return left.slice(0, -1).concat(right)
  }
  return [start, end]
}

function stitchHole(outer: Point[], hole: Point[]): Point[] {
  let best = Infinity
  let outerIndex = 0
  let holeIndex = 0
  for (let i = 0; i < outer.length; i++) {
    for (let j = 0; j < hole.length; j++) {
      const dx = outer[i].x - hole[j].x
      const dy = outer[i].y - hole[j].y
      const dist = dx * dx + dy * dy
      if (dist < best) {
        best = dist
        outerIndex = i
        holeIndex = j
      }
    }
  }
  const result: Point[] = []
  for (let i = 0; i <= outerIndex; i++) result.push(outer[i])
  for (let k = 0; k <= hole.length; k++) result.push(hole[(holeIndex + k) % hole.length])
  result.push(outer[outerIndex])
  for (let i = outerIndex + 1; i < outer.length; i++) result.push(outer[i])
  return result
}

function polygonsFromContours(contours: Point[][]): number[][] {
  const usable = contours
    .map((contour) => ({ points: contour, area: signedArea(contour) }))
    .filter((contour) => Math.abs(contour.area) >= 1)

  const outers = usable.filter((contour) => contour.area > 0).sort((a, b) => a.area - b.area)
  const holes = usable.filter((contour) => contour.area < 0)
  const assigned = new Map<Point[], Point[][]>()
  for (const outer of outers) assigned.set(outer.points, [])

  for (const hole of holes) {
    const probe = hole.points[0]
    let parent: Point[] | null = null
    let parentArea = Infinity
    for (const outer of outers) {
      if (outer.area < parentArea && pointInPolygon(probe.x + 0.01, probe.y + 0.01, outer.points)) {
        parent = outer.points
        parentArea = outer.area
      }
    }
    if (parent) assigned.get(parent)!.push(hole.points)
  }

  const polygons: number[][] = []
  for (const outer of outers) {
    let points = outer.points
    for (const hole of assigned.get(points) ?? []) points = stitchHole(points, hole)
    polygons.push(flatten(points))
  }
  return polygons
}

function flatten(points: Point[]): number[] {
  const values: number[] = []
  for (const point of points) {
    values.push(round2(point.x), round2(point.y))
  }
  return values
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function annotateMask(rgba: Uint8Array, width: number, height: number, threshold = 40): MaskAnnotation {
  const bin = new Uint8Array(width * height)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let area = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = rgba[(y * width + x) * 4]
      if (value >= threshold) {
        bin[y * width + x] = 1
        area++
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (area === 0) return { bbox: null, area: 0, segmentation: [] }

  const contours = traceContours(bin, width, height).map((contour) => simplifyClosed(contour, 0.85))
  return {
    bbox: [minX, minY, maxX - minX + 1, maxY - minY + 1],
    area,
    segmentation: polygonsFromContours(contours),
  }
}
