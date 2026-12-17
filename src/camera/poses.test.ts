import { describe, expect, it } from 'vitest'
import type { CameraSettings } from '../types'
import { buildPoses, elevationRange, viewCount } from './poses'

const base: CameraSettings = {
  mode: 'hemisphere',
  azimuthSteps: 12,
  elevationRings: 6,
  includeUnderside: false,
  jitter: false,
  fov: 33,
}

describe('camera grid', () => {
  it('defaults to a 72-view hemisphere inside the 60–100 range', () => {
    expect(viewCount(base)).toBe(72)
    const poses = buildPoses(base, 80, 1)
    expect(poses).toHaveLength(72)
    expect(poses.every((pose) => pose.elevation > 0 && pose.elevation < 90)).toBe(true)
    expect(new Set(poses.map((pose) => pose.azimuth)).size).toBe(12)
  })

  it('drops a full sphere below the horizon only when underside views are on', () => {
    expect(elevationRange({ mode: 'sphere', includeUnderside: false })[0]).toBeGreaterThan(0)
    expect(elevationRange({ mode: 'sphere', includeUnderside: true })[0]).toBeLessThan(0)
    const poses = buildPoses({ ...base, mode: 'sphere', includeUnderside: true, jitter: true }, 50, 7)
    expect(poses.some((pose) => pose.elevation < 0)).toBe(true)
    expect(poses.some((pose) => pose.roll !== 0)).toBe(true)
    expect(poses.some((pose) => pose.distance !== 50)).toBe(true)
  })
})
