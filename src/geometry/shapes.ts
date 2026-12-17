import * as THREE from 'three'

export function roundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const r = Math.min(radius, width / 2 - 0.01, depth / 2 - 0.01)
  const x = -width / 2
  const y = -depth / 2
  const shape = new THREE.Shape()
  shape.moveTo(x + r, y)
  shape.lineTo(x + width - r, y)
  shape.quadraticCurveTo(x + width, y, x + width, y + r)
  shape.lineTo(x + width, y + depth - r)
  shape.quadraticCurveTo(x + width, y + depth, x + width - r, y + depth)
  shape.lineTo(x + r, y + depth)
  shape.quadraticCurveTo(x, y + depth, x, y + depth - r)
  shape.lineTo(x, y + r)
  shape.quadraticCurveTo(x, y, x + r, y)
  return shape
}

/** L footprint of a 2×2 corner plate, centered on the origin. Shape Y is world Z. */
export function cornerOuterPoints(half = 8): THREE.Vector2[] {
  return [
    new THREE.Vector2(-half, -half),
    new THREE.Vector2(half, -half),
    new THREE.Vector2(half, 0),
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0, half),
    new THREE.Vector2(-half, half),
  ]
}

/** Inset L used as the underside cavity. */
export function cornerInnerPoints(half = 8, wall = 1.18): THREE.Vector2[] {
  const w = wall
  return [
    new THREE.Vector2(-half + w, -half + w),
    new THREE.Vector2(half - w, -half + w),
    new THREE.Vector2(half - w, -w),
    new THREE.Vector2(-w, -w),
    new THREE.Vector2(-w, half - w),
    new THREE.Vector2(-half + w, half - w),
  ]
}

export function shapeFromPoints(points: THREE.Vector2[]): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i].x, points[i].y)
  shape.closePath()
  return shape
}

/**
 * Extrude a shape in the XY plane so shape X stays X, shape Y becomes Z,
 * and the extrusion rises along +Y with its base at y = 0.
 */
export function extrudeUp(
  shape: THREE.Shape,
  height: number,
  bevel: boolean,
): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(height, 0.04),
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.06 : 0,
    bevelSize: bevel ? 0.07 : 0,
    bevelOffset: 0,
    bevelSegments: bevel ? 2 : 0,
    curveSegments: 8,
    steps: 1,
  })
  geometry.rotateX(Math.PI / 2)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  geometry.translate(0, -box.min.y, 0)
  return geometry
}

export function fitToSize(
  geometry: THREE.BufferGeometry,
  width: number,
  height: number,
  depth: number,
): THREE.BufferGeometry {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  const sizeX = box.max.x - box.min.x || 1
  const sizeY = box.max.y - box.min.y || 1
  const sizeZ = box.max.z - box.min.z || 1
  const centerX = (box.min.x + box.max.x) / 2
  const centerZ = (box.min.z + box.max.z) / 2
  geometry.translate(-centerX, -box.min.y, -centerZ)
  geometry.scale(width / sizeX, height / sizeY, depth / sizeZ)
  return geometry
}

/**
 * Profile in (z, y), extruded along X and centered on X.
 * `seat` recenters Z and drops the base to y = 0 (used for the outer shell,
 * which is then scaled to exact millimetres). `preserve` keeps the profile's
 * Y/Z coordinates so a cavity cutter stays in the same space as the shell.
 */
export function extrudeProfile(
  profile: Array<[number, number]>,
  width: number,
  bevel: boolean,
  mode: 'seat' | 'preserve' = 'seat',
): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  // rotateY(+90°) maps shape +X to world -Z, so store x = -z.
  shape.moveTo(-profile[0][0], profile[0][1])
  for (let i = 1; i < profile.length; i++) shape.lineTo(-profile[i][0], profile[i][1])
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.055 : 0,
    bevelSize: bevel ? 0.06 : 0,
    bevelOffset: 0,
    bevelSegments: bevel ? 2 : 0,
    curveSegments: 2,
    steps: 1,
  })
  geometry.rotateY(Math.PI / 2)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  const centerX = (box.min.x + box.max.x) / 2
  if (mode === 'preserve') {
    geometry.translate(-centerX, 0, 0)
  } else {
    const centerZ = (box.min.z + box.max.z) / 2
    geometry.translate(-centerX, -box.min.y, -centerZ)
  }
  return geometry
}
