import * as THREE from 'three'
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg'

const evaluator = new Evaluator()
evaluator.attributes = ['position', 'normal', 'uv']
evaluator.useGroups = false

function prepare(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = geometry.clone()
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  if (!geo.getAttribute('uv')) {
    const count = geo.getAttribute('position').count
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
  }
  if (!geo.index) {
    const count = geo.getAttribute('position').count
    const index = new Uint32Array(count)
    for (let i = 0; i < count; i++) index[i] = i
    geo.setIndex(new THREE.BufferAttribute(index, 1))
  }
  geo.clearGroups()
  return geo
}

/** Watertight subtraction. Cutters that extend outside the base leave an opening. */
export function subtractGeometry(
  base: THREE.BufferGeometry,
  cutters: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  let current = prepare(base)
  for (const cutter of cutters) {
    const a = new Brush(current)
    const b = new Brush(prepare(cutter))
    a.updateMatrixWorld()
    b.updateMatrixWorld()
    const result = evaluator.evaluate(a, b, SUBTRACTION)
    const next = result.geometry.clone()
    current.dispose()
    result.geometry.dispose()
    current = prepare(next)
    next.dispose()
  }
  current.computeVertexNormals()
  current.clearGroups()
  return current
}
