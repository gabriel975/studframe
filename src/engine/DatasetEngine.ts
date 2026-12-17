import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { annotateMask, type MaskAnnotation } from '../annotation/contour'
import { frameDistance } from '../camera/poses'
import { buildPiece } from '../geometry/buildPiece'
import { getPiece } from '../pieces'
import type { BackgroundId, CameraPose, LightingId } from '../types'
import { createBackdrops, type BackdropSet } from './backdrops'
import { createLighting } from './lighting'

export interface ShotRequest {
  width: number
  height: number
  color: string
  lighting: LightingId
  background: BackgroundId
  /** Null keeps the interactive orbit camera. */
  pose: CameraPose | null
  seed: number
  variation: boolean
  pieceKey: string
  recolorCustom?: boolean
  includeMask?: boolean
}

export interface ShotResult {
  blob: Blob
  width: number
  height: number
  annotation: MaskAnnotation
  pose: CameraPose
  maskUrl?: string
}

interface Metrics {
  size: THREE.Vector3
  radius: number
  center: THREE.Vector3
}

const FOV = 33

export class DatasetEngine {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls

  private readonly host: HTMLElement
  private readonly captureCamera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 8000)
  private readonly subject = new THREE.Group()
  private readonly lightRoot = new THREE.Group()
  private readonly floor: THREE.Mesh
  private readonly sphere: THREE.Mesh
  private readonly floorMaterial: THREE.MeshStandardMaterial
  private readonly sphereMaterial: THREE.MeshBasicMaterial
  private readonly material: THREE.MeshPhysicalMaterial
  private readonly maskMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  private readonly meshes = new Map<string, THREE.Mesh>()
  private readonly metrics = new Map<string, Metrics>()
  private readonly originalMaterials = new Map<string, THREE.Material | THREE.Material[]>()
  private backdrops: BackdropSet
  private customRoot: THREE.Group | null = null
  private currentKey = ''
  private currentCenter = new THREE.Vector3(0, 4, 0)
  private currentRadius = 12
  private backgroundMode: BackgroundId = 'realistic'
  private batching = false
  private disposed = false
  private raf = 0
  private readonly resizeObserver: ResizeObserver
  private envMap: THREE.Texture

  constructor(host: HTMLElement) {
    this.host = host
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.setClearColor(0x000000, 0)
    host.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 8000)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.target.set(0, 4, 0)

    this.material = new THREE.MeshPhysicalMaterial({
      color: '#f4c430',
      roughness: 0.4,
      metalness: 0,
      clearcoat: 0.62,
      clearcoatRoughness: 0.26,
      ior: 1.46,
      reflectivity: 0.42,
      envMapIntensity: 0.5,
      side: THREE.DoubleSide,
    })

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.scene.environment = this.envMap

    const anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.backdrops = createBackdrops(anisotropy)

    this.floorMaterial = new THREE.MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0,
      color: '#ffffff',
    })
    this.floorMaterial.polygonOffset = true
    this.floorMaterial.polygonOffsetFactor = 1
    this.floorMaterial.polygonOffsetUnits = 1
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1, 80), this.floorMaterial)
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    this.floor.name = 'floor'

    this.sphereMaterial = new THREE.MeshBasicMaterial({ side: THREE.BackSide })
    this.sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.sphereMaterial)
    this.sphere.name = 'backdrop'
    this.sphere.frustumCulled = false

    this.scene.add(this.sphere, this.floor, this.subject, this.lightRoot)
    this.setBackground('realistic', 1)
    this.setLighting('daylight', 1, false)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(host)
    this.resize()
    this.loop()
  }

  showPiece(id: string, fit = false): void {
    this.ensureBuilt(id)
    const mesh = this.meshes.get(id)!
    this.subject.clear()
    this.subject.add(mesh)
    this.currentKey = id
    this.copyMetrics(id)
    if (fit) this.fitCamera()
  }

  setCustomModel(group: THREE.Group | null, recolor: boolean): void {
    if (this.customRoot && this.customRoot !== group) {
      this.disposeCustom(this.customRoot)
    }
    this.customRoot = group
    if (!group) return
    this.decorateCustom(group, recolor)
    this.subject.clear()
    this.subject.add(group)
    this.currentKey = 'custom'
    this.measureSubject('custom')
  }

  setCustomRecolor(recolor: boolean): void {
    if (!this.customRoot) return
    this.decorateCustom(this.customRoot, recolor)
  }

  rotateCustom(axis: 'x' | 'y'): void {
    if (!this.customRoot) return
    this.customRoot.rotateOnAxis(axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), Math.PI / 2)
    this.seatCustom()
    this.measureSubject('custom')
    this.fitCamera()
  }

  setColor(hex: string): void {
    this.material.color.set(hex)
  }

  setLighting(preset: LightingId, seed = 1, variation = false): void {
    this.clearGroup(this.lightRoot)
    const lights = createLighting(preset, {
      target: this.currentCenter,
      radius: this.currentRadius,
      seed,
      variation,
    })
    this.lightRoot.add(lights)
  }

  setBackground(mode: BackgroundId, seed = 1, spin = false): void {
    this.backgroundMode = mode
    if (spin) this.scene.environmentRotation.y = (Math.abs(seed) % 628) / 100
    else this.scene.environmentRotation.y = 0.4
    const index = Math.abs(seed) % 6
    if (mode === 'transparent') {
      this.floor.visible = false
      this.sphere.visible = false
      this.scene.background = null
      this.renderer.setClearColor(0x000000, 0)
      return
    }
    this.sphere.visible = true
    this.floor.visible = true
    this.renderer.setClearColor(0x000000, 1)
    if (mode === 'realistic') {
      const wood = this.backdrops.wood[index % this.backdrops.wood.length]
      wood.repeat.set(6, 6)
      this.floorMaterial.map = wood
      this.floorMaterial.color.set('#ffffff')
      this.floorMaterial.roughness = 0.94
      this.sphereMaterial.map = this.backdrops.rooms[index % this.backdrops.rooms.length]
    } else {
      const studioIndex = index % this.backdrops.studios.length
      this.floorMaterial.map = null
      this.floorMaterial.color.set(this.backdrops.studioFloors[studioIndex])
      this.floorMaterial.roughness = 0.72
      this.sphereMaterial.map = this.backdrops.studios[studioIndex]
    }
    this.floorMaterial.needsUpdate = true
    this.sphereMaterial.needsUpdate = true
  }

  distanceFor(key: string): number {
    if (key === 'custom') {
      if (!this.metrics.has('custom') && this.customRoot) this.measureSubject('custom')
    } else {
      this.ensureBuilt(key)
    }
    const metrics = this.metrics.get(key)
    return frameDistance(metrics?.radius ?? 12, FOV, 1.52)
  }

  metricsFor(key: string): { width: number; height: number; depth: number } | null {
    if (key !== 'custom') this.ensureBuilt(key)
    const metrics = this.metrics.get(key)
    if (!metrics) return null
    return {
      width: round1(metrics.size.x),
      height: round1(metrics.size.y),
      depth: round1(metrics.size.z),
    }
  }

  fitCamera(): void {
    const distance = frameDistance(this.currentRadius, FOV, 1.52)
    this.applyPose(this.camera, {
      azimuth: 36,
      elevation: 24,
      distance,
      roll: 0,
    })
    this.controls.target.copy(this.currentCenter)
    this.controls.minDistance = distance * 0.32
    this.controls.maxDistance = distance * 6
    const orbit = this.controls as OrbitControls & {
      _sphericalDelta: { set: (x: number, y: number, z: number) => void }
      _panOffset: { set: (x: number, y: number, z: number) => void }
      _scale: number
    }
    orbit._sphericalDelta.set(0, 0, 0)
    orbit._panOffset.set(0, 0, 0)
    orbit._scale = 1
    this.controls.update()
    this.sizeStage(distance)
  }

  beginBatch(): void {
    this.batching = true
  }

  endBatch(): void {
    this.batching = false
    this.resize()
  }

  async shoot(request: ShotRequest): Promise<ShotResult> {
    if (request.pieceKey === 'custom') {
      if (!this.customRoot) throw new Error('Upload a model before rendering it.')
      if (this.currentKey !== 'custom') this.setCustomModel(this.customRoot, request.recolorCustom !== false)
      else this.setCustomRecolor(request.recolorCustom !== false)
    } else if (this.currentKey !== request.pieceKey) {
      this.showPiece(request.pieceKey, false)
    }
    if (request.color) this.setColor(request.color)
    this.setLighting(request.lighting, request.seed, request.variation)
    this.setBackground(request.background, request.seed, request.variation)

    const pose = request.pose ?? this.poseFromCamera(this.camera)
    if (request.pose) this.applyPose(this.captureCamera, request.pose)
    else {
      this.captureCamera.copy(this.camera)
      this.captureCamera.near = 0.1
      this.captureCamera.far = 8000
    }
    const showFloor = request.background !== 'transparent' && pose.elevation >= 4
    this.floor.visible = showFloor
    this.sphere.visible = request.background !== 'transparent'
    this.sizeStage(pose.distance)

    const prevPixelRatio = this.renderer.getPixelRatio()
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(request.width, request.height, false)
    this.captureCamera.aspect = request.width / request.height
    this.captureCamera.updateProjectionMatrix()

    const gl = this.renderer.getContext()
    this.renderer.setRenderTarget(null)
    this.renderer.render(this.scene, this.captureCamera)
    const bufferW = gl.drawingBufferWidth
    const bufferH = gl.drawingBufferHeight
    const beauty = readFrame(gl, bufferW, bufferH)

    this.renderMask()
    const mask = readFrame(gl, bufferW, bufferH)
    this.restoreMaskState()

    const annotation = annotateMask(mask, bufferW, bufferH)
    const blob = await encodePng(beauty, bufferW, bufferH)
    let maskUrl: string | undefined
    if (request.includeMask) maskUrl = await encodePng(mask, bufferW, bufferH).then(blobToDataUrl)

    if (!this.batching) {
      this.renderer.setPixelRatio(prevPixelRatio)
      this.resize()
    }

    return { blob, width: bufferW, height: bufferH, annotation, pose, maskUrl }
  }

  async renderIcons(ids: string[], color: string): Promise<Record<string, string>> {
    const previous = this.currentKey
    const icons: Record<string, string> = {}
    this.beginBatch()
    try {
      for (const id of ids) {
        this.showPiece(id, false)
        const shot = await this.shoot({
          width: 176,
          height: 176,
          color,
          lighting: 'daylight',
          background: 'studio',
          pose: {
            azimuth: 40,
            elevation: 26,
            distance: this.distanceFor(id) * 0.92,
            roll: 0,
          },
          seed: 2,
          variation: false,
          pieceKey: id,
        })
        icons[id] = await blobToDataUrl(shot.blob)
      }
    } finally {
      this.endBatch()
      if (previous && previous !== 'custom') this.showPiece(previous, false)
      else if (previous === 'custom' && this.customRoot) {
        this.subject.clear()
        this.subject.add(this.customRoot)
        this.currentKey = 'custom'
        this.copyMetrics('custom')
      }
    }
    return icons
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.resizeObserver.disconnect()
    this.controls.dispose()
    this.renderer.dispose()
    this.envMap.dispose()
    this.renderer.domElement.remove()
  }

  private ensureBuilt(id: string): void {
    if (this.meshes.has(id)) return
    const built = buildPiece(getPiece(id))
    const mesh = new THREE.Mesh(built.geometry, this.material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.position.y = 0.05
    mesh.name = id
    this.meshes.set(id, mesh)
    built.geometry.computeBoundingBox()
    const box = built.geometry.boundingBox!
    const size = box.getSize(new THREE.Vector3())
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    this.metrics.set(id, {
      size,
      radius: sphere.radius,
      center: new THREE.Vector3(0, box.getCenter(new THREE.Vector3()).y + 0.05, 0),
    })
  }

  private decorateCustom(group: THREE.Group, recolor: boolean): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      const key = mesh.uuid
      if (!this.originalMaterials.has(key)) this.originalMaterials.set(key, mesh.material)
      if (recolor || !mesh.material) mesh.material = this.material
      else mesh.material = this.originalMaterials.get(key)!
    })
  }

  private seatCustom(): void {
    if (!this.customRoot) return
    this.customRoot.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(this.customRoot)
    const center = box.getCenter(new THREE.Vector3())
    this.customRoot.position.x -= center.x
    this.customRoot.position.z -= center.z
    this.customRoot.position.y -= box.min.y
    this.customRoot.updateMatrixWorld(true)
  }

  private measureSubject(key: string): void {
    const box = new THREE.Box3().setFromObject(this.subject)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    this.metrics.set(key, { size, radius: Math.max(sphere.radius, 0.5), center })
    this.copyMetrics(key)
  }

  private copyMetrics(key: string): void {
    const metrics = this.metrics.get(key)
    if (!metrics) return
    this.currentCenter.copy(metrics.center)
    this.currentRadius = metrics.radius
  }

  private disposeCustom(group: THREE.Group): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      this.originalMaterials.delete(mesh.uuid)
      mesh.geometry?.dispose()
    })
  }

  private applyPose(camera: THREE.PerspectiveCamera, pose: CameraPose): void {
    const azimuth = THREE.MathUtils.degToRad(pose.azimuth)
    const elevation = THREE.MathUtils.degToRad(pose.elevation)
    const cosEl = Math.cos(elevation)
    camera.fov = FOV
    camera.position.set(
      this.currentCenter.x + pose.distance * cosEl * Math.sin(azimuth),
      this.currentCenter.y + pose.distance * Math.sin(elevation),
      this.currentCenter.z + pose.distance * cosEl * Math.cos(azimuth),
    )
    camera.up.set(0, 1, 0)
    camera.lookAt(this.currentCenter)
    if (Math.abs(pose.roll) > 0.05) {
      const view = new THREE.Vector3().subVectors(this.currentCenter, camera.position).normalize()
      camera.up.applyAxisAngle(view, THREE.MathUtils.degToRad(pose.roll))
      camera.lookAt(this.currentCenter)
    }
    camera.updateProjectionMatrix()
  }

  private poseFromCamera(camera: THREE.Camera): CameraPose {
    const offset = camera.position.clone().sub(this.currentCenter)
    const distance = Math.max(offset.length(), 0.001)
    const elevation = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(offset.y / distance, -1, 1)))
    let azimuth = THREE.MathUtils.radToDeg(Math.atan2(offset.x, offset.z))
    if (azimuth < 0) azimuth += 360
    const view = offset.clone().negate().normalize()
    const worldUp = new THREE.Vector3(0, 1, 0)
    const projected = worldUp.sub(view.clone().multiplyScalar(worldUp.dot(view)))
    let roll = 0
    if (projected.lengthSq() > 1e-6) {
      projected.normalize()
      const right = new THREE.Vector3().crossVectors(view, projected).normalize()
      roll = THREE.MathUtils.radToDeg(Math.atan2(camera.up.dot(right), camera.up.dot(projected)))
    }
    return {
      azimuth: Math.round(azimuth * 100) / 100,
      elevation: Math.round(elevation * 100) / 100,
      distance: Math.round(distance * 100) / 100,
      roll: Math.round(roll * 100) / 100,
    }
  }

  private sizeStage(distance: number): void {
    const room = Math.max(distance * 6, 280)
    this.sphere.scale.setScalar(room)
    this.floor.scale.setScalar(room * 0.85)
    const map = this.floorMaterial.map
    if (map) {
      const tiles = Math.max(4, room / 240)
      map.repeat.set(tiles, tiles)
    }
  }

  private maskState: {
    background: THREE.Color | THREE.Texture | null
    environment: THREE.Texture | null
    tone: THREE.ToneMapping
    exposure: number
    floor: boolean
    sphere: boolean
    clear: THREE.Color
    clearAlpha: number
  } | null = null

  private renderMask(): void {
    const clear = new THREE.Color()
    this.renderer.getClearColor(clear)
    this.maskState = {
      background: this.scene.background,
      environment: this.scene.environment,
      tone: this.renderer.toneMapping,
      exposure: this.renderer.toneMappingExposure,
      floor: this.floor.visible,
      sphere: this.sphere.visible,
      clear,
      clearAlpha: this.renderer.getClearAlpha(),
    }
    this.floor.visible = false
    this.sphere.visible = false
    this.scene.overrideMaterial = this.maskMaterial
    this.scene.background = new THREE.Color(0x000000)
    this.scene.environment = null
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.setClearColor(0x000000, 1)
    this.renderer.render(this.scene, this.captureCamera)
  }

  private restoreMaskState(): void {
    const state = this.maskState
    if (!state) return
    this.scene.overrideMaterial = null
    this.scene.background = state.background
    this.scene.environment = state.environment
    this.renderer.toneMapping = state.tone
    this.renderer.toneMappingExposure = state.exposure
    this.renderer.setClearColor(state.clear, state.clearAlpha)
    this.floor.visible = state.floor
    this.sphere.visible = state.sphere
    this.maskState = null
    if (this.batching) this.renderer.render(this.scene, this.captureCamera)
  }

  private resize(): void {
    if (this.disposed) return
    const width = this.host.clientWidth || 1
    const height = this.host.clientHeight || 1
    if (this.batching) return
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height, true)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private loop = (): void => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    if (this.batching) return
    this.controls.update()
    const below = this.camera.position.y < 0.8
    if (this.backgroundMode !== 'transparent') this.floor.visible = !below
    this.renderer.render(this.scene, this.camera)
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child)
      child.traverse((obj) => {
        const light = obj as THREE.Light
        if (light.shadow?.map) light.shadow.map.dispose()
      })
    }
  }
}

function readFrame(gl: WebGLRenderingContext, width: number, height: number): Uint8Array {
  const raw = new Uint8Array(width * height * 4)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw)
  const flipped = new Uint8Array(width * height * 4)
  const row = width * 4
  for (let y = 0; y < height; y++) {
    flipped.set(raw.subarray((height - 1 - y) * row, (height - y) * row), y * row)
  }
  return flipped
}

function encodePng(rgba: Uint8Array, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('Could not encode PNG'))
  const image = context.createImageData(width, height)
  image.data.set(rgba)
  context.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode PNG'))), 'image/png')
  })
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image'))
    reader.readAsDataURL(blob)
  })
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}
