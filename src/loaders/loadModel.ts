import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'

const MODEL = /\.(glb|gltf|obj|stl)$/i

export async function loadModelFiles(files: File[]): Promise<THREE.Group> {
  const primary = files.find((file) => MODEL.test(file.name))
  if (!primary) {
    throw new Error('Add a .glb, .gltf, .obj, or .stl file.')
  }

  const urls: string[] = []
  const byName = new Map<string, string>()
  for (const file of files) {
    const url = URL.createObjectURL(file)
    urls.push(url)
    byName.set(file.name, url)
    byName.set(decodeURIComponent(file.name), url)
  }

  const manager = new THREE.LoadingManager()
  manager.setURLModifier((url) => {
    const base = decodeURIComponent(url.split('?')[0].split('/').pop() ?? url)
    return byName.get(base) ?? url
  })

  try {
    const group = new THREE.Group()
    group.name = primary.name
    const ext = primary.name.split('.').pop()!.toLowerCase()
    const url = byName.get(primary.name)!
    if (ext === 'glb' || ext === 'gltf') {
      const gltf = await new GLTFLoader(manager).loadAsync(url)
      group.add(gltf.scene)
    } else if (ext === 'obj') {
      group.add(await new OBJLoader(manager).loadAsync(url))
    } else {
      const geometry = await new STLLoader(manager).loadAsync(url)
      geometry.computeVertexNormals()
      group.add(new THREE.Mesh(geometry))
    }
    normalizeObject(group, 32)
    return group
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read that 3D file.'
    throw new Error(message)
  } finally {
    for (const url of urls) URL.revokeObjectURL(url)
  }
}

/** Scale the longest side to `targetSize` millimetres and sit the model on y = 0. */
export function normalizeObject(root: THREE.Object3D, targetSize = 32): void {
  root.position.set(0, 0, 0)
  root.rotation.set(0, 0, 0)
  root.scale.set(1, 1, 1)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  const maxDim = Math.max(size.x, size.y, size.z)
  if (maxDim > 0) root.scale.setScalar(targetSize / maxDim)
  seatOnGround(root)
}

export function seatOnGround(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const center = box.getCenter(new THREE.Vector3())
  root.position.x -= center.x
  root.position.z -= center.z
  root.position.y -= box.min.y
  root.updateMatrixWorld(true)
}

export function classNameFromFile(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'custom'
}
