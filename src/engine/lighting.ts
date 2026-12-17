import * as THREE from 'three'
import { mulberry32 } from '../rng'
import type { LightingId } from '../types'

export interface LightContext {
  target: THREE.Vector3
  radius: number
  seed: number
  variation: boolean
}

/** Intensities are tuned for Three r182's physical lights plus ACES filmic. */
export function createLighting(preset: LightingId, ctx: LightContext): THREE.Group {
  const group = new THREE.Group()
  group.name = `lights-${preset}`
  const rng = mulberry32(ctx.seed + preset.length * 17)
  const vary = ctx.variation
  const span = Math.max(ctx.radius * 10, 50)

  const add = (
    color: string,
    intensity: number,
    direction: THREE.Vector3,
    options: { shadow?: boolean; angle?: number } = {},
  ) => {
    const light = new THREE.DirectionalLight(color, intensity * (vary ? 0.9 + rng() * 0.2 : 1))
    const dir = direction.clone().normalize()
    if (vary && options.angle) {
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), ((rng() * 2 - 1) * options.angle * Math.PI) / 180)
    }
    light.position.copy(ctx.target).add(dir.multiplyScalar(span))
    light.target.position.copy(ctx.target)
    if (options.shadow) {
      light.castShadow = true
      light.shadow.mapSize.set(1024, 1024)
      const extent = Math.max(ctx.radius * 5, 30)
      const camera = light.shadow.camera
      camera.near = 0.5
      camera.far = span * 4
      camera.left = -extent
      camera.right = extent
      camera.top = extent
      camera.bottom = -extent
      light.shadow.bias = -0.00035
      light.shadow.normalBias = 0.04
      light.shadow.radius = 3.5
    }
    group.add(light)
    group.add(light.target)
    return light
  }

  if (preset === 'studio') {
    add('#fff6ea', 2.15, new THREE.Vector3(0.75, 1.25, 0.55), { shadow: true, angle: 8 })
    add('#d5e2f8', 0.55, new THREE.Vector3(-1.05, 0.55, 0.35), { angle: 8 })
    add('#ffffff', 0.95, new THREE.Vector3(-0.25, 0.85, -1.1), { angle: 8 })
    group.add(new THREE.AmbientLight('#ffffff', vary ? 0.1 + rng() * 0.04 : 0.12))
  } else if (preset === 'daylight') {
    add('#fff3d6', 2.35, new THREE.Vector3(0.32, 1.45, 0.22), { shadow: true, angle: 7 })
    const hemi = new THREE.HemisphereLight('#cfe3fb', '#e4d0ae', vary ? 0.28 + rng() * 0.1 : 0.34)
    group.add(hemi)
    group.add(new THREE.AmbientLight('#fffaf2', 0.06))
  } else if (preset === 'warm') {
    add('#ffc48a', 2.05, new THREE.Vector3(0.9, 0.95, 0.35), { shadow: true, angle: 9 })
    add('#ffe0bf', 0.5, new THREE.Vector3(-0.8, 0.45, 0.6), { angle: 9 })
    group.add(new THREE.AmbientLight('#4a3428', vary ? 0.16 + rng() * 0.06 : 0.2))
  } else {
    add('#d7e7ff', 2.7, new THREE.Vector3(-1.15, 0.72, 0.28), { shadow: true, angle: 6 })
    add('#8ea0bb', 0.12, new THREE.Vector3(0.7, 0.3, 0.8), { angle: 6 })
    add('#b9d2ff', 0.85, new THREE.Vector3(0.35, 0.55, -1.05), { angle: 6 })
    group.add(new THREE.AmbientLight('#101820', 0.05))
  }

  return group
}
