import { mulberry32 } from '../rng'
import type { CameraPose, CameraSettings } from '../types'

export function elevationRange(settings: Pick<CameraSettings, 'mode' | 'includeUnderside'>): [number, number] {
  if (settings.mode === 'hemisphere') return [12, 78]
  if (settings.includeUnderside) return [-70, 78]
  return [8, 78]
}

export function frameDistance(radius: number, fovDeg: number, padding = 1.5): number {
  const half = ((fovDeg * Math.PI) / 180) / 2
  return (Math.max(radius, 1) / Math.sin(half)) * padding
}

export function buildPoses(
  settings: CameraSettings,
  baseDistance: number,
  seed: number,
): CameraPose[] {
  const [minEl, maxEl] = elevationRange(settings)
  const rings = Math.max(1, Math.round(settings.elevationRings))
  const steps = Math.max(1, Math.round(settings.azimuthSteps))
  const rng = mulberry32(seed)
  const poses: CameraPose[] = []
  for (let ring = 0; ring < rings; ring++) {
    const t = rings === 1 ? 0.55 : ring / (rings - 1)
    const elevation = minEl + (maxEl - minEl) * t
    for (let step = 0; step < steps; step++) {
      const azimuth = (step / steps) * 360
      let distance = baseDistance
      let roll = 0
      if (settings.jitter) {
        distance *= 1 + (rng() * 2 - 1) * 0.05
        roll = (rng() * 2 - 1) * 4
      }
      poses.push({
        azimuth: round(azimuth),
        elevation: round(elevation),
        distance: round(distance),
        roll: round(roll),
      })
    }
  }
  return poses
}

export function viewCount(settings: Pick<CameraSettings, 'azimuthSteps' | 'elevationRings'>): number {
  return Math.max(1, Math.round(settings.azimuthSteps)) * Math.max(1, Math.round(settings.elevationRings))
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
