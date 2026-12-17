import { describe, expect, it } from 'vitest'
import { annotateMask, pointInPolygon, signedArea } from './contour'

function mask(width: number, height: number, paint: (x: number, y: number) => boolean): Uint8Array {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!paint(x, y)) continue
      const i = (y * width + x) * 4
      rgba[i] = 255
      rgba[i + 1] = 255
      rgba[i + 2] = 255
      rgba[i + 3] = 255
    }
  }
  return rgba
}

function toPoints(flat: number[]): Array<{ x: number; y: number }> {
  const points = []
  for (let i = 0; i < flat.length; i += 2) points.push({ x: flat[i], y: flat[i + 1] })
  return points
}

describe('silhouette contours', () => {
  it('returns a tight bbox and a polygon around a solid rectangle', () => {
    const rgba = mask(40, 30, (x, y) => x >= 8 && x <= 20 && y >= 5 && y <= 14)
    const result = annotateMask(rgba, 40, 30)
    expect(result.area).toBe(13 * 10)
    expect(result.bbox).toEqual([8, 5, 13, 10])
    expect(result.segmentation).toHaveLength(1)
    const poly = toPoints(result.segmentation[0])
    expect(pointInPolygon(14, 9, poly)).toBe(true)
    expect(pointInPolygon(2, 2, poly)).toBe(false)
    expect(Math.abs(signedArea(poly))).toBeGreaterThan(100)
  })

  it('keeps an L-shaped footprint concave and excludes the missing corner', () => {
    const rgba = mask(32, 32, (x, y) => {
      const inL = (x >= 4 && x <= 19 && y >= 16 && y <= 26) || (x >= 4 && x <= 12 && y >= 8 && y <= 26)
      return inL
    })
    const result = annotateMask(rgba, 32, 32)
    expect(result.segmentation).toHaveLength(1)
    const poly = toPoints(result.segmentation[0])
    expect(pointInPolygon(8, 20, poly)).toBe(true)
    expect(pointInPolygon(16, 10, poly)).toBe(false)
    expect(result.bbox?.[0]).toBe(4)
    expect(result.bbox?.[1]).toBe(8)
  })

  it('bridges a hole so the cavity is outside the filled polygon', () => {
    const rgba = mask(40, 40, (x, y) => {
      const outer = x >= 4 && x <= 30 && y >= 4 && y <= 30
      const hole = x >= 12 && x <= 22 && y >= 12 && y <= 22
      return outer && !hole
    })
    const result = annotateMask(rgba, 40, 40)
    expect(result.segmentation).toHaveLength(1)
    const poly = toPoints(result.segmentation[0])
    expect(pointInPolygon(8, 8, poly)).toBe(true)
    expect(pointInPolygon(17, 17, poly)).toBe(false)
    const holePixels = 11 * 11
    const outerPixels = 27 * 27
    expect(result.area).toBe(outerPixels - holePixels)
  })

  it('emits two polygons for two separate blobs', () => {
    const rgba = mask(40, 20, (x, y) => {
      const a = x >= 2 && x <= 6 && y >= 4 && y <= 10
      const b = x >= 20 && x <= 28 && y >= 3 && y <= 12
      return a || b
    })
    const result = annotateMask(rgba, 40, 20)
    expect(result.segmentation).toHaveLength(2)
    expect(result.area).toBe(5 * 7 + 9 * 10)
  })

  it('returns an empty annotation for a blank mask', () => {
    const rgba = new Uint8Array(16 * 16 * 4)
    expect(annotateMask(rgba, 16, 16)).toEqual({ bbox: null, area: 0, segmentation: [] })
  })
})
