import { describe, expect, it } from 'vitest'
import type { CameraSettings } from '../types'
import { buildJobs, safeFileStem } from './jobs'

const camera: CameraSettings = {
  mode: 'hemisphere',
  azimuthSteps: 4,
  elevationRings: 2,
  includeUnderside: false,
  jitter: false,
  fov: 33,
}

describe('batch jobs', () => {
  it('mixes lighting and backgrounds across a balanced grid', () => {
    const jobs = buildJobs({
      pieces: [
        { key: 'brick_2x4', categoryName: 'brick_2x4', supercategory: 'brick', distance: 80 },
      ],
      colors: [
        { id: 'yellow', name: 'Bright Yellow', hex: '#F4C430', enabled: true },
        { id: 'blue', name: 'Dark Blue', hex: '#224B8F', enabled: false },
      ],
      lights: ['studio', 'daylight'],
      backgrounds: ['realistic', 'transparent'],
      camera,
      combination: 'balanced',
    })
    expect(jobs).toHaveLength(8)
    expect(new Set(jobs.map((job) => job.lighting)).size).toBe(2)
    expect(new Set(jobs.map((job) => job.background)).size).toBe(2)
    expect(jobs.every((job) => job.colorHex === '#F4C430')).toBe(true)
  })

  it('crosses every enabled factor in full combination mode', () => {
    const jobs = buildJobs({
      pieces: [
        { key: 'plate_1x2', categoryName: 'plate_1x2', supercategory: 'plate', distance: 40 },
        { key: 'slope_2x2', categoryName: 'slope_2x2', supercategory: 'slope', distance: 70 },
      ],
      colors: [{ id: 'white', name: 'White', hex: '#F2F3F2', enabled: true }],
      lights: ['warm', 'cool'],
      backgrounds: ['studio', 'realistic'],
      camera,
      combination: 'full',
    })
    expect(jobs).toHaveLength(2 * 1 * 8 * 2 * 2)
  })

  it('sanitizes category names for file paths', () => {
    expect(safeFileStem('My Widget / v2')).toBe('my_widget_v2')
  })
})
