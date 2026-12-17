import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { PieceDef } from '../pieces'
import { subtractGeometry } from './csg'
import {
  EDGE_RADIUS,
  PIN_1X1_INNER,
  PIN_1X1_OUTER,
  PIN_INNER,
  PIN_OUTER,
  PITCH,
  STUD_HEIGHT,
  TOP_THICKNESS,
  TUBE_INNER,
  TUBE_OUTER,
  WALL,
} from './constants'
import {
  cornerInnerPoints,
  cornerOuterPoints,
  extrudeProfile,
  extrudeUp,
  fitToSize,
  shapeFromPoints,
} from './shapes'

export interface BuiltPiece {
  geometry: THREE.BufferGeometry
  studCount: number
}

const studPrototype = createStud()

function createStud(): THREE.BufferGeometry {
  // Buried 0.08 mm into the top skin so the base cap is hidden.
  // Visible stud above the body is exactly STUD_HEIGHT.
  const bury = 0.08
  const top = STUD_HEIGHT + bury
  const points = [
    new THREE.Vector2(0, top),
    new THREE.Vector2(1.82, top),
    new THREE.Vector2(2.18, top - 0.1),
    new THREE.Vector2(2.4, top - 0.24),
    new THREE.Vector2(2.4, bury + 0.08),
    new THREE.Vector2(2.22, bury),
    new THREE.Vector2(1.7, 0),
    new THREE.Vector2(0, 0),
  ]
  const geometry = new THREE.LatheGeometry(points, 40)
  geometry.computeVertexNormals()
  return geometry
}

function createRing(outer: number, inner: number, height: number): THREE.BufferGeometry {
  const rim = Math.min(0.14, (outer - inner) * 0.35)
  const points = [
    new THREE.Vector2(inner, 0.02),
    new THREE.Vector2(inner, height),
    new THREE.Vector2(outer, height),
    new THREE.Vector2(outer, rim),
    new THREE.Vector2(outer - rim * 0.65, 0),
    new THREE.Vector2(inner + rim * 0.65, 0),
    new THREE.Vector2(inner, 0.02),
  ]
  const geometry = new THREE.LatheGeometry(points, 36)
  geometry.computeVertexNormals()
  return geometry
}

function place(geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  const clone = geometry.clone()
  clone.translate(x, y, z)
  return clone
}

function studGrid(studsX: number, studsZ: number, y: number, skip?: (ix: number, iz: number) => boolean): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  for (let ix = 0; ix < studsX; ix++) {
    for (let iz = 0; iz < studsZ; iz++) {
      if (skip?.(ix, iz)) continue
      const x = (ix + 0.5) * PITCH - (studsX * PITCH) / 2
      const z = (iz + 0.5) * PITCH - (studsZ * PITCH) / 2
      points.push(new THREE.Vector3(x, y, z))
    }
  }
  return points
}

/** Centers of the 2×2 stud neighborhoods — where anti-stud tubes sit. */
function tubeGrid(studsX: number, studsZ: number, y: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  if (studsX < 2 || studsZ < 2) return points
  for (let ix = 0; ix < studsX - 1; ix++) {
    for (let iz = 0; iz < studsZ - 1; iz++) {
      const x = (ix + 1) * PITCH - (studsX * PITCH) / 2
      const z = (iz + 1) * PITCH - (studsZ * PITCH) / 2
      points.push(new THREE.Vector3(x, y, z))
    }
  }
  return points
}

/** One center pin per bay between studs on a 1-wide piece. */
function pinGrid(studsX: number, studsZ: number, y: number): THREE.Vector3[] {
  if (studsX === 1 && studsZ === 1) return [new THREE.Vector3(0, y, 0)]
  const points: THREE.Vector3[] = []
  if (studsX === 1 && studsZ >= 2) {
    for (let iz = 0; iz < studsZ - 1; iz++) {
      const z = (iz + 1) * PITCH - (studsZ * PITCH) / 2
      points.push(new THREE.Vector3(0, y, z))
    }
  } else if (studsZ === 1 && studsX >= 2) {
    for (let ix = 0; ix < studsX - 1; ix++) {
      const x = (ix + 1) * PITCH - (studsX * PITCH) / 2
      points.push(new THREE.Vector3(x, y, 0))
    }
  }
  return points
}

function hollowBox(width: number, height: number, depth: number): THREE.BufferGeometry {
  const radius = Math.min(EDGE_RADIUS, width * 0.08, depth * 0.08, height * 0.2)
  const outer = new RoundedBoxGeometry(width, height, depth, 4, radius)
  outer.translate(0, height / 2, 0)
  const innerW = width - WALL * 2
  const innerD = depth - WALL * 2
  const cutterHeight = height - TOP_THICKNESS + 3
  const cutter = new THREE.BoxGeometry(innerW, cutterHeight, innerD)
  const cutterTop = height - TOP_THICKNESS
  cutter.translate(0, cutterTop - cutterHeight / 2, 0)
  return subtractGeometry(outer, [cutter])
}

function ringHeight(bodyHeight: number): number {
  return Math.max(0.45, bodyHeight - TOP_THICKNESS - 0.08)
}

function buildBox(def: PieceDef): BuiltPiece {
  const width = def.studsX * PITCH
  const depth = def.studsZ * PITCH
  const body = hollowBox(width, def.height, depth)
  const parts: THREE.BufferGeometry[] = [body]
  const studs = studGrid(def.studsX, def.studsZ, def.height - 0.08)
  for (const stud of studs) parts.push(place(studPrototype, stud.x, stud.y, stud.z))

  const clutchY = 0.02
  const clutchH = ringHeight(def.height)
  if (def.studsX >= 2 && def.studsZ >= 2) {
    const tube = createRing(TUBE_OUTER, TUBE_INNER, clutchH)
    for (const point of tubeGrid(def.studsX, def.studsZ, clutchY)) {
      parts.push(place(tube, point.x, point.y, point.z))
    }
    tube.dispose()
  } else {
    const single = def.studsX === 1 && def.studsZ === 1
    const ring = createRing(
      single ? PIN_1X1_OUTER : PIN_OUTER,
      single ? PIN_1X1_INNER : PIN_INNER,
      clutchH,
    )
    for (const point of pinGrid(def.studsX, def.studsZ, clutchY)) {
      parts.push(place(ring, point.x, point.y, point.z))
    }
    ring.dispose()
  }

  return { geometry: mergeParts(parts), studCount: studs.length }
}

function buildCorner(def: PieceDef): BuiltPiece {
  const outer = extrudeUp(shapeFromPoints(cornerOuterPoints()), def.height, true)
  fitToSize(outer, PITCH * 2, def.height, PITCH * 2)
  const cutterHeight = def.height - TOP_THICKNESS + 3
  const cutter = extrudeUp(shapeFromPoints(cornerInnerPoints()), cutterHeight, false)
  cutter.translate(0, -3, 0)
  const body = subtractGeometry(outer, [cutter])
  cutter.dispose()

  const parts: THREE.BufferGeometry[] = [body]
  // Three studs: the +X/+Z cell of the 2×2 grid is the missing corner.
  const studs = studGrid(2, 2, def.height - 0.08, (ix, iz) => ix === 1 && iz === 1)
  for (const stud of studs) parts.push(place(studPrototype, stud.x, stud.y, stud.z))

  const pin = createRing(PIN_OUTER, PIN_INNER, ringHeight(def.height))
  parts.push(place(pin, -3.4, 0.02, -3.4))
  pin.dispose()

  return { geometry: mergeParts(parts), studCount: studs.length }
}

function buildSlope(def: PieceDef): BuiltPiece {
  const half = PITCH
  const height = def.height
  const lip = 1.12
  const outer = extrudeProfile(
    [
      [-half, 0],
      [-half, height],
      [0, height],
      [half, lip],
      [half, 0],
    ],
    PITCH * 2,
    true,
  )
  fitToSize(outer, PITCH * 2, height, PITCH * 2)

  const zBack = -half + WALL
  const zFront = half - WALL
  const yCeil = height - TOP_THICKNESS
  const slope = slopeInset(0, height, half, lip, TOP_THICKNESS)
  const cutter = extrudeProfile(
    [
      [zBack, -2.4],
      [zBack, yCeil],
      [slope.startZ, slope.startY],
      [Math.min(slope.endZ, zFront), Math.max(slope.endY, 0.35)],
      [zFront, -2.4],
    ],
    PITCH * 2 - WALL * 2,
    false,
    'preserve',
  )
  const body = subtractGeometry(outer, [cutter])
  cutter.dispose()

  const parts: THREE.BufferGeometry[] = [body]
  const studs = [new THREE.Vector3(-PITCH / 2, height - 0.08, -PITCH / 2), new THREE.Vector3(PITCH / 2, height - 0.08, -PITCH / 2)]
  for (const stud of studs) parts.push(place(studPrototype, stud.x, stud.y, stud.z))

  // One anti-stud under the flat half, clear of the rear wall and the slope.
  const tubeZ = -3.55
  const tubeR = 2.85
  const tube = createRing(tubeR, tubeR - 0.78, Math.min(ringHeight(height), 7.4))
  parts.push(place(tube, 0, 0.02, tubeZ))
  tube.dispose()

  return { geometry: mergeParts(parts), studCount: studs.length }
}

function slopeInset(
  z0: number,
  y0: number,
  z1: number,
  y1: number,
  distance: number,
): { startZ: number; startY: number; endZ: number; endY: number } {
  const dz = z1 - z0
  const dy = y1 - y0
  const length = Math.hypot(dz, dy) || 1
  // Inward normal (into the brick, toward -Z and -Y).
  const nz = dy / length
  const ny = -dz / length
  return {
    startZ: z0 + nz * distance,
    startY: y0 + ny * distance,
    endZ: z1 + nz * distance,
    endY: y1 + ny * distance,
  }
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((geometry) => {
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
    if (!geometry.getAttribute('uv')) {
      const count = geometry.getAttribute('position').count
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    }
    geometry.clearGroups()
    return geometry
  })
  const merged = mergeGeometries(prepared, false)
  if (!merged) throw new Error('Failed to merge piece geometry')
  for (const geometry of parts) geometry.dispose()
  merged.computeVertexNormals()
  merged.clearGroups()
  return merged
}

const cache = new Map<string, BuiltPiece>()

export function buildPiece(def: PieceDef): BuiltPiece {
  const cached = cache.get(def.id)
  if (cached) return cached
  let built: BuiltPiece
  if (def.kind === 'corner') built = buildCorner(def)
  else if (def.kind === 'slope') built = buildSlope(def)
  else built = buildBox(def)
  cache.set(def.id, built)
  return built
}

export function clearPieceCache(): void {
  for (const built of cache.values()) built.geometry.dispose()
  cache.clear()
}
