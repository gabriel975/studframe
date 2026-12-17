import { hashString } from '../rng'
import type { PaletteColor } from '../palette'
import { buildPoses } from '../camera/poses'
import type { BackgroundId, CameraSettings, CameraPose, Combination, LightingId } from '../types'

export interface JobPiece {
  key: string
  categoryName: string
  supercategory: string
  distance: number
}

export interface FrameJob {
  pieceKey: string
  categoryName: string
  supercategory: string
  colorName: string
  colorHex: string
  lighting: LightingId
  background: BackgroundId
  pose: CameraPose
  seed: number
}

export function buildJobs(input: {
  pieces: JobPiece[]
  colors: PaletteColor[]
  lights: LightingId[]
  backgrounds: BackgroundId[]
  camera: CameraSettings
  combination: Combination
  seed?: number
}): FrameJob[] {
  const colors = input.colors.filter((color) => color.enabled && color.hex)
  const lights = input.lights
  const backgrounds = input.backgrounds
  if (colors.length === 0 || lights.length === 0 || backgrounds.length === 0) return []

  const jobs: FrameJob[] = []
  let cursor = 0
  input.pieces.forEach((piece, pieceIndex) => {
    const poses = buildPoses(
      input.camera,
      piece.distance,
      ((input.seed ?? 1) ^ hashString(piece.key) ^ (pieceIndex * 997)) >>> 0,
    )
    for (const color of colors) {
      for (const pose of poses) {
        if (input.combination === 'full') {
          for (const lighting of lights) {
            for (const background of backgrounds) {
              jobs.push(makeJob(piece, color, lighting, background, pose, cursor + 1))
              cursor++
            }
          }
        } else {
          jobs.push(
            makeJob(
              piece,
              color,
              lights[cursor % lights.length],
              backgrounds[cursor % backgrounds.length],
              pose,
              cursor + 1,
            ),
          )
          cursor++
        }
      }
    }
  })
  return jobs
}

function makeJob(
  piece: JobPiece,
  color: PaletteColor,
  lighting: LightingId,
  background: BackgroundId,
  pose: CameraPose,
  seed: number,
): FrameJob {
  return {
    pieceKey: piece.key,
    categoryName: piece.categoryName,
    supercategory: piece.supercategory,
    colorName: color.name,
    colorHex: color.hex,
    lighting,
    background,
    pose,
    seed,
  }
}

export function safeFileStem(name: string): string {
  const stem = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return stem || 'object'
}
