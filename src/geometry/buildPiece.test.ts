import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { PIECES, getPiece } from '../pieces'
import { STUD_HEIGHT } from './constants'
import { buildPiece, clearPieceCache } from './buildPiece'

function sizeOf(geometry: THREE.BufferGeometry): THREE.Vector3 {
  geometry.computeBoundingBox()
  return geometry.boundingBox!.getSize(new THREE.Vector3())
}

function hitFrom(
  geometry: THREE.BufferGeometry,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
): THREE.Intersection | null {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
  )
  const ray = new THREE.Raycaster(origin, direction.clone().normalize())
  const hits = ray.intersectObject(mesh)
  return hits[0] ?? null
}

describe('procedural bricks', () => {
  it('builds every library piece with the right stud count and footprint', () => {
    clearPieceCache()
    for (const def of PIECES) {
      const built = buildPiece(def)
      const size = sizeOf(built.geometry)
      const expectedStuds = def.kind === 'corner' ? 3 : def.kind === 'slope' ? 2 : def.studsX * def.studsZ
      expect(built.studCount, def.id).toBe(expectedStuds)
      expect(size.x, `${def.id} width`).toBeGreaterThan(def.studsX * 8 - 0.4)
      expect(size.x, `${def.id} width`).toBeLessThan(def.studsX * 8 + 0.6)
      expect(size.z, `${def.id} depth`).toBeGreaterThan(def.studsZ * 8 - 0.4)
      expect(size.z, `${def.id} depth`).toBeLessThan(def.studsZ * 8 + 0.6)
      expect(size.y, `${def.id} height`).toBeGreaterThan(def.height + STUD_HEIGHT - 0.35)
      expect(size.y, `${def.id} height`).toBeLessThan(def.height + STUD_HEIGHT + 0.45)
      expect(built.geometry.getAttribute('position').count, def.id).toBeGreaterThan(50)
    }
  })

  it('leaves a 2×4 hollow, with an anti-stud tube and open cavity', () => {
    const { geometry } = buildPiece(getPiece('brick_2x4'))
    const ceiling = hitFrom(geometry, new THREE.Vector3(4, -4, 12), new THREE.Vector3(0, 1, 0))
    expect(ceiling).not.toBeNull()
    expect(ceiling!.point.y).toBeGreaterThan(6.5)

    const tube = hitFrom(geometry, new THREE.Vector3(2.9, -4, 0), new THREE.Vector3(0, 1, 0))
    expect(tube).not.toBeNull()
    expect(tube!.point.y).toBeLessThan(2.5)

    const throughHole = hitFrom(geometry, new THREE.Vector3(0, -4, 0), new THREE.Vector3(0, 1, 0))
    expect(throughHole).not.toBeNull()
    expect(throughHole!.point.y).toBeGreaterThan(6.5)
  })

  it('puts a center pin in a 1×2 and a round clutch in a 1×1', () => {
    const oneByTwo = buildPiece(getPiece('brick_1x2')).geometry
    const pin = hitFrom(oneByTwo, new THREE.Vector3(0.85, -4, 0), new THREE.Vector3(0, 1, 0))
    expect(pin).not.toBeNull()
    expect(pin!.point.y).toBeLessThan(2.5)
    const openBay = hitFrom(oneByTwo, new THREE.Vector3(0, -4, 5), new THREE.Vector3(0, 1, 0))
    expect(openBay!.point.y).toBeGreaterThan(6.5)

    const oneByOne = buildPiece(getPiece('brick_1x1')).geometry
    const clutch = hitFrom(oneByOne, new THREE.Vector3(1.7, -4, 0), new THREE.Vector3(0, 1, 0))
    expect(clutch).not.toBeNull()
    expect(clutch!.point.y).toBeLessThan(2.5)
  })

  it('keeps the corner notch empty and the slope high only on the stud half', () => {
    const corner = buildPiece(getPiece('plate_corner_2x2')).geometry
    const missing = hitFrom(corner, new THREE.Vector3(4, 30, 4), new THREE.Vector3(0, -1, 0))
    expect(missing).toBeNull()
    const present = hitFrom(corner, new THREE.Vector3(-4, 30, -4), new THREE.Vector3(0, -1, 0))
    expect(present).not.toBeNull()
    expect(present!.point.y).toBeGreaterThan(3)

    const slope = buildPiece(getPiece('slope_2x2')).geometry
    const studSide = hitFrom(slope, new THREE.Vector3(-4, 30, -4), new THREE.Vector3(0, -1, 0))
    const lowSide = hitFrom(slope, new THREE.Vector3(0, 30, 6), new THREE.Vector3(0, -1, 0))
    expect(studSide!.point.y).toBeGreaterThan(10)
    expect(lowSide!.point.y).toBeLessThan(6)

    const cavity = hitFrom(slope, new THREE.Vector3(3.2, -4, -4), new THREE.Vector3(0, 1, 0))
    expect(cavity).not.toBeNull()
    expect(cavity!.point.y).toBeGreaterThan(6)
  })
})
