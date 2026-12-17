export type LightingId = 'studio' | 'daylight' | 'warm' | 'cool'
export type BackgroundId = 'realistic' | 'studio' | 'transparent'
export type CameraMode = 'hemisphere' | 'sphere'
export type Combination = 'balanced' | 'full'

export interface CameraSettings {
  mode: CameraMode
  azimuthSteps: number
  elevationRings: number
  includeUnderside: boolean
  jitter: boolean
  fov: number
}

export interface CameraPose {
  azimuth: number
  elevation: number
  distance: number
  roll: number
}

export interface LightingPreset {
  id: LightingId
  name: string
  detail: string
}

export interface BackgroundPreset {
  id: BackgroundId
  name: string
  detail: string
}

export const LIGHTING_PRESETS: LightingPreset[] = [
  { id: 'studio', name: 'Studio 3-point', detail: 'Key, fill, and rim' },
  { id: 'daylight', name: 'Daylight', detail: 'Sun and sky hemisphere' },
  { id: 'warm', name: 'Warm indoor', detail: 'Amber practical light' },
  { id: 'cool', name: 'Cool contrast', detail: 'Hard cool key, deep shadows' },
]

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { id: 'realistic', name: 'Realistic', detail: 'Wood desk and soft room' },
  { id: 'studio', name: 'Studio', detail: 'Sweep and solid gradients' },
  { id: 'transparent', name: 'Transparent', detail: 'Straight-alpha PNG' },
]
