import type { MaskAnnotation } from '../annotation/contour'
import type { FrameJob } from './jobs'
import { safeFileStem } from './jobs'

export interface CocoImage {
  id: number
  file_name: string
  width: number
  height: number
  piece: string
  azimuth: number
  elevation: number
  roll: number
  distance: number
  color: string
  color_name: string
  lighting: string
  background: string
  camera_mode: string
  fov: number
  variation_seed: number
}

export interface CocoAnnotation {
  id: number
  image_id: number
  category_id: number
  bbox: [number, number, number, number]
  area: number
  segmentation: number[][]
  iscrowd: 0
}

export interface CocoDataset {
  info: {
    description: string
    version: string
    year: number
    date_created: string
    contributor: string
    note: string
  }
  licenses: []
  categories: Array<{ id: number; name: string; supercategory: string }>
  images: CocoImage[]
  annotations: CocoAnnotation[]
}

export function emptyCoco(cameraMode: string): CocoDataset {
  return {
    info: {
      description: 'Synthetic building-block images for object detection and instance segmentation.',
      version: '1.0',
      year: new Date().getFullYear(),
      date_created: new Date().toISOString(),
      contributor: 'Studframe',
      note: `Bounding boxes and polygons are traced from a per-frame silhouette render (${cameraMode} camera grid), not from a projected 3D box.`,
    },
    licenses: [],
    categories: [],
    images: [],
    annotations: [],
  }
}

export function categoryId(dataset: CocoDataset, name: string, supercategory: string): number {
  const existing = dataset.categories.find((category) => category.name === name)
  if (existing) return existing.id
  const id = dataset.categories.length + 1
  dataset.categories.push({ id, name, supercategory })
  return id
}

export function imagePath(job: FrameJob, frameNumber: number): string {
  const stem = safeFileStem(job.categoryName)
  const index = String(frameNumber).padStart(6, '0')
  return `images/${stem}/${stem}_${index}.png`
}

export function pushFrame(
  dataset: CocoDataset,
  job: FrameJob,
  frameNumber: number,
  width: number,
  height: number,
  annotation: MaskAnnotation,
  cameraMode: string,
  fov: number,
): void {
  const imageId = dataset.images.length + 1
  dataset.images.push({
    id: imageId,
    file_name: imagePath(job, frameNumber),
    width,
    height,
    piece: job.categoryName,
    azimuth: job.pose.azimuth,
    elevation: job.pose.elevation,
    roll: job.pose.roll,
    distance: job.pose.distance,
    color: job.colorHex,
    color_name: job.colorName,
    lighting: job.lighting,
    background: job.background,
    camera_mode: cameraMode,
    fov,
    variation_seed: job.seed,
  })
  if (!annotation.bbox || annotation.segmentation.length === 0) return
  dataset.annotations.push({
    id: dataset.annotations.length + 1,
    image_id: imageId,
    category_id: categoryId(dataset, job.categoryName, job.supercategory),
    bbox: annotation.bbox.map((value) => Math.round(value * 100) / 100) as [number, number, number, number],
    area: annotation.area,
    segmentation: annotation.segmentation,
    iscrowd: 0,
  })
}
