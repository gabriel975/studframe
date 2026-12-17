import JSZip from 'jszip'
import type { DatasetEngine } from '../engine/DatasetEngine'
import type { CameraSettings, Combination } from '../types'
import { emptyCoco, imagePath, pushFrame } from './coco'
import { buildJobs, type FrameJob, type JobPiece } from './jobs'

export interface GenerateRequest {
  pieces: JobPiece[]
  colors: Parameters<typeof buildJobs>[0]['colors']
  lights: Parameters<typeof buildJobs>[0]['lights']
  backgrounds: Parameters<typeof buildJobs>[0]['backgrounds']
  camera: CameraSettings
  combination: Combination
  width: number
  height: number
  recolorCustom: boolean
}

export interface GenerateProgress {
  done: number
  total: number
  label: string
}

export interface GenerateThumb {
  url: string
  label: string
}

export async function generateDataset(
  engine: DatasetEngine,
  request: GenerateRequest,
  hooks: {
    signal: AbortSignal
    onProgress: (progress: GenerateProgress) => void
    onThumb: (thumb: GenerateThumb) => void
    maxThumbs?: number
  },
): Promise<{ blob: Blob; frames: number; cancelled: boolean }> {
  const jobs = buildJobs({
    pieces: request.pieces,
    colors: request.colors,
    lights: request.lights,
    backgrounds: request.backgrounds,
    camera: request.camera,
    combination: request.combination,
    seed: 42,
  })
  if (jobs.length === 0) throw new Error('Choose at least one piece, color, light, and background.')

  const zip = new JSZip()
  const dataset = emptyCoco(request.camera.mode)
  const counters = new Map<string, number>()
  let thumbs = 0
  const maxThumbs = hooks.maxThumbs ?? 48

  engine.beginBatch()
  try {
    for (let i = 0; i < jobs.length; i++) {
      if (hooks.signal.aborted) {
        return await pack(zip, dataset, i, true, hooks.onProgress, jobs.length)
      }
      const job = jobs[i]
      const frameNumber = (counters.get(job.categoryName) ?? 0) + 1
      counters.set(job.categoryName, frameNumber)
      hooks.onProgress({
        done: i,
        total: jobs.length,
        label: `${job.categoryName} · ${job.colorName} · ${job.lighting} · ${job.background}`,
      })
      const shot = await engine.shoot({
        width: request.width,
        height: request.height,
        color: job.colorHex,
        lighting: job.lighting,
        background: job.background,
        pose: job.pose,
        seed: job.seed,
        variation: true,
        pieceKey: job.pieceKey,
        recolorCustom: request.recolorCustom,
      })
      const path = imagePath(job, frameNumber)
      zip.file(path, shot.blob)
      pushFrame(dataset, job, frameNumber, shot.width, shot.height, shot.annotation, request.camera.mode, request.camera.fov)
      if (thumbs < maxThumbs) {
        hooks.onThumb({ url: await thumbFromBlob(shot.blob), label: `${job.categoryName} ${frameNumber}` })
        thumbs++
      }
      await yieldToUi()
    }
    return await pack(zip, dataset, jobs.length, false, hooks.onProgress, jobs.length)
  } finally {
    engine.endBatch()
  }
}

async function pack(
  zip: JSZip,
  dataset: ReturnType<typeof emptyCoco>,
  frames: number,
  cancelled: boolean,
  onProgress: (progress: GenerateProgress) => void,
  total: number,
): Promise<{ blob: Blob; frames: number; cancelled: boolean }> {
  if (frames === 0) return { blob: new Blob(), frames: 0, cancelled }
  zip.file('annotations.json', JSON.stringify(dataset, null, 2))
  onProgress({ done: frames, total, label: 'Packing ZIP…' })
  const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
    onProgress({ done: frames, total, label: `Packing ZIP ${Math.round(meta.percent)}%` })
  })
  return { blob, frames, cancelled }
}

async function thumbFromBlob(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  const scale = 148 / Math.max(bitmap.width, bitmap.height)
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) return ''
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.72)
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export type { FrameJob }
