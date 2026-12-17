import * as THREE from 'three'
import { mulberry32 } from '../rng'

export interface BackdropSet {
  wood: THREE.CanvasTexture[]
  rooms: THREE.CanvasTexture[]
  studios: THREE.CanvasTexture[]
  studioFloors: string[]
}

const STUDIO_STOPS: Array<[string, string, string]> = [
  ['#f3f4f6', '#c5cad2', '#b7bcc4'],
  ['#f8f3ec', '#d4cdc2', '#c9bfb2'],
  ['#e9f0f7', '#b7c3d1', '#aeb9c8'],
  ['#fbfbfb', '#dededf', '#d4d4d6'],
]

export function createBackdrops(anisotropy: number): BackdropSet {
  const wood = [1, 2, 3, 4, 5, 6].map((seed) => texture(paintWood(seed), anisotropy, true))
  const rooms = [11, 22, 33, 44, 55, 66].map((seed) => texture(paintRoom(seed), anisotropy, false))
  const studios = STUDIO_STOPS.map(([top, bottom]) => texture(paintStudio(top, bottom), anisotropy, false))
  return { wood, rooms, studios, studioFloors: STUDIO_STOPS.map((stops) => stops[2]) }
}

function texture(canvas: HTMLCanvasElement, anisotropy: number, repeat: boolean): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = anisotropy
  if (repeat) {
    map.wrapS = THREE.RepeatWrapping
    map.wrapT = THREE.RepeatWrapping
  }
  map.needsUpdate = true
  return map
}

function paintWood(seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const rng = mulberry32(seed * 1000)
  const hue = 32 + (rng() - 0.5) * 6
  ctx.fillStyle = `hsl(${hue} 38% ${62 + rng() * 5}%)`
  ctx.fillRect(0, 0, 1024, 1024)

  for (let i = 0; i < 70; i++) {
    const y = rng() * 1024
    const lightness = 38 + rng() * 28
    ctx.strokeStyle = `hsla(${hue - 4} 34% ${lightness}% / ${0.14 + rng() * 0.22})`
    ctx.lineWidth = 0.6 + rng() * 2.4
    ctx.beginPath()
    ctx.moveTo(0, y)
    let x = 0
    let py = y
    while (x < 1024) {
      x += 30 + rng() * 70
      py += (rng() - 0.5) * 10
      ctx.lineTo(x, py)
    }
    ctx.stroke()
  }

  for (let plank = 0; plank < 4; plank++) {
    const y = ((plank + 0.5 + rng()) * 1024) / 4
    ctx.strokeStyle = `hsla(${hue} 20% 42% / 0.18)`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(1024, y + (rng() - 0.5) * 8)
    ctx.stroke()
  }

  // A couple of soft knots, like the pale desk in the reference photo.
  for (let k = 0; k < 2; k++) {
    const x = 80 + rng() * 860
    const y = 80 + rng() * 860
    const radius = 18 + rng() * 28
    const knot = ctx.createRadialGradient(x, y, 2, x, y, radius)
    knot.addColorStop(0, `hsla(${hue - 6} 30% 46% / 0.28)`)
    knot.addColorStop(1, `hsla(${hue} 30% 70% / 0)`)
    ctx.fillStyle = knot
    ctx.beginPath()
    ctx.ellipse(x, y, radius * 1.8, radius, rng() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  const image = ctx.getImageData(0, 0, 1024, 1024)
  for (let i = 0; i < image.data.length; i += 16) {
    const n = (rng() - 0.5) * 10
    image.data[i] = clamp8(image.data[i] + n)
    image.data[i + 1] = clamp8(image.data[i + 1] + n * 0.85)
    image.data[i + 2] = clamp8(image.data[i + 2] + n * 0.65)
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

function paintRoom(seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 768
  const ctx = canvas.getContext('2d')!
  const rng = mulberry32(seed * 1300)
  const baseHue = 28 + rng() * 20
  ctx.fillStyle = `hsl(${baseHue} 18% ${78 + rng() * 8}%)`
  ctx.fillRect(0, 0, 768, 768)
  ctx.filter = 'blur(28px)'
  for (let i = 0; i < 8; i++) {
    const x = rng() * 768
    const y = rng() * 520
    const radius = 80 + rng() * 180
    ctx.fillStyle = `hsla(${baseHue + (rng() - 0.5) * 24} ${20 + rng() * 15}% ${62 + rng() * 22}% / 0.55)`
    ctx.beginPath()
    ctx.ellipse(x, y, radius, radius * (0.6 + rng() * 0.5), rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.filter = 'none'
  const shade = ctx.createLinearGradient(0, 0, 0, 768)
  shade.addColorStop(0, 'rgba(255,255,255,0.18)')
  shade.addColorStop(0.55, 'rgba(255,255,255,0)')
  shade.addColorStop(1, 'rgba(40,32,24,0.18)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 768, 768)
  return canvas
}

function paintStudio(top: string, bottom: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 80, 512)
  gradient.addColorStop(0, top)
  gradient.addColorStop(0.72, bottom)
  gradient.addColorStop(1, bottom)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 512, 512)
  const vignette = ctx.createRadialGradient(256, 220, 40, 256, 256, 360)
  vignette.addColorStop(0, 'rgba(255,255,255,0.16)')
  vignette.addColorStop(1, 'rgba(0,0,0,0.08)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, 512, 512)
  return canvas
}

function clamp8(value: number): number {
  return Math.max(0, Math.min(255, value))
}
