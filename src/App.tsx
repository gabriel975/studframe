import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnnotationModal, type PreviewFrame } from './components/AnnotationModal'
import { Viewport } from './components/Viewport'
import { viewCount } from './camera/poses'
import type { DatasetEngine } from './engine/DatasetEngine'
import { generateDataset } from './export/generateDataset'
import type { JobPiece } from './export/jobs'
import { classNameFromFile, loadModelFiles } from './loaders/loadModel'
import { clonePalette, DEFAULT_PALETTE, isHexColor, normalizeHex, type PaletteColor } from './palette'
import { PIECES, type PieceGroup } from './pieces'
import {
  BACKGROUND_PRESETS,
  LIGHTING_PRESETS,
  type BackgroundId,
  type CameraMode,
  type CameraSettings,
  type Combination,
  type LightingId,
} from './types'

interface Thumb {
  url: string
  label: string
}

const GROUPS: PieceGroup[] = ['Bricks', 'Plates', 'Specialty']

export default function App() {
  const engineRef = useRef<DatasetEngine | null>(null)
  const previewIdRef = useRef('brick_2x4')
  const lockRef = useRef<Promise<void>>(Promise.resolve())
  const abortRef = useRef<AbortController | null>(null)
  const [ready, setReady] = useState(false)
  const [bootError, setBootError] = useState('')
  const [palette, setPalette] = useState<PaletteColor[]>(() => clonePalette())
  const [selected, setSelected] = useState<string[]>(['brick_2x4'])
  const [previewId, setPreviewId] = useState('brick_2x4')
  const [icons, setIcons] = useState<Record<string, string>>({})
  const [camera, setCamera] = useState<CameraSettings>({
    mode: 'hemisphere',
    azimuthSteps: 12,
    elevationRings: 6,
    includeUnderside: true,
    jitter: true,
    fov: 33,
  })
  const [lights, setLights] = useState<LightingId[]>(LIGHTING_PRESETS.map((item) => item.id))
  const [backgrounds, setBackgrounds] = useState<BackgroundId[]>(BACKGROUND_PRESETS.map((item) => item.id))
  const [previewLight, setPreviewLight] = useState<LightingId>('daylight')
  const [previewBg, setPreviewBg] = useState<BackgroundId>('realistic')
  const [previewColorId, setPreviewColorId] = useState('yellow')
  const [combination, setCombination] = useState<Combination>('balanced')
  const [width, setWidth] = useState(640)
  const [height, setHeight] = useState(640)
  const [customName, setCustomName] = useState('custom_model')
  const [customFiles, setCustomFiles] = useState<string>('')
  const [recolorCustom, setRecolorCustom] = useState(true)
  const [includeCustom, setIncludeCustom] = useState(true)
  const [hasCustom, setHasCustom] = useState(false)
  const [customTick, setCustomTick] = useState(0)
  const [booted, setBooted] = useState(false)
  const [metrics, setMetrics] = useState<{ width: number; height: number; depth: number } | null>(null)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, label: '' })
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [zipBlob, setZipBlob] = useState<Blob | null>(null)
  const [zipNote, setZipNote] = useState('')
  const [status, setStatus] = useState('')
  const [previewFrame, setPreviewFrame] = useState<PreviewFrame | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)

  const previewColor = palette.find((color) => color.id === previewColorId) ?? palette.find((color) => color.enabled) ?? palette[0]
  previewIdRef.current = previewId
  const enabledColors = palette.filter((color) => color.enabled && isHexColor(color.hex))
  const views = viewCount(camera)
  const pieceCount = selected.length + (includeCustom && hasCustom ? 1 : 0)
  const frameTotal =
    pieceCount === 0 || enabledColors.length === 0 || lights.length === 0 || backgrounds.length === 0
      ? 0
      : pieceCount * enabledColors.length * views * (combination === 'full' ? lights.length * backgrounds.length : 1)

  const runExclusive = useCallback((task: () => Promise<void>) => {
    const next = lockRef.current.then(task, task)
    lockRef.current = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }, [])

  const applyLook = useCallback(
    (fit: boolean) => {
      const engine = engineRef.current
      if (!engine || !previewColor) return
      if (previewId === 'custom') {
        engine.setCustomRecolor(recolorCustom)
        if (fit) engine.fitCamera()
      } else {
        engine.showPiece(previewId, fit)
      }
      if ((recolorCustom || previewId !== 'custom') && isHexColor(previewColor.hex)) engine.setColor(previewColor.hex)
      engine.setLighting(previewLight, 1, false)
      engine.setBackground(previewBg, 1, false)
      setMetrics(engine.metricsFor(previewId === 'custom' ? 'custom' : previewId))
    },
    [previewBg, previewColor, previewId, previewLight, recolorCustom],
  )

  useEffect(() => {
    if (!ready) return
    let cancel = false
    void runExclusive(async () => {
      const engine = engineRef.current
      if (!engine) return
      engine.showPiece('brick_2x4', true)
      engine.setColor('#F4C430')
      engine.setLighting('daylight', 1, false)
      engine.setBackground('realistic', 1, false)
      const rendered = await engine.renderIcons(
        PIECES.map((piece) => piece.id),
        '#F4C430',
      )
      if (cancel) return
      setIcons(rendered)
      const id = previewIdRef.current
      if (id === 'custom') engine.fitCamera()
      else engine.showPiece(id, true)
      setBooted(true)
    })
    return () => {
      cancel = true
    }
  }, [ready, runExclusive])

  useEffect(() => {
    if (!booted || running) return
    const engine = engineRef.current
    if (!engine) return
    if (previewId === 'custom') engine.fitCamera()
    else engine.showPiece(previewId, true)
    setMetrics(engine.metricsFor(previewId === 'custom' ? 'custom' : previewId))
  }, [booted, customTick, previewId, running])

  useEffect(() => {
    if (!booted || running) return
    const engine = engineRef.current
    if (!engine || !previewColor) return
    if (previewId === 'custom') engine.setCustomRecolor(recolorCustom)
    if ((recolorCustom || previewId !== 'custom') && isHexColor(previewColor.hex)) engine.setColor(previewColor.hex)
    engine.setLighting(previewLight, 1, false)
    engine.setBackground(previewBg, 1, false)
    setMetrics(engine.metricsFor(previewId === 'custom' ? 'custom' : previewId))
  }, [booted, previewBg, previewColor, previewId, previewLight, recolorCustom, running])

  const sources = useMemo(() => {
    const list: Array<Omit<JobPiece, 'distance'>> = selected.map((id) => {
      const piece = PIECES.find((entry) => entry.id === id)!
      return { key: piece.id, categoryName: piece.id, supercategory: piece.supercategory }
    })
    if (includeCustom && hasCustom) {
      list.push({ key: 'custom', categoryName: customName.trim() || 'custom_model', supercategory: 'custom' })
    }
    return list
  }, [customName, hasCustom, includeCustom, selected])

  function toggleId<T extends string>(list: T[], id: T, setter: (next: T[]) => void) {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])
  }

  async function onUpload(files: File[]) {
    if (files.length === 0) return
    setStatus('')
    try {
      const group = await loadModelFiles(files)
      await runExclusive(async () => {
        const engine = engineRef.current
        if (!engine) return
        engine.setCustomModel(group, recolorCustom)
        engine.fitCamera()
      })
      setHasCustom(true)
      setCustomFiles(files.map((file) => file.name).join(', '))
      setCustomName(classNameFromFile(files.find((file) => /\.(glb|gltf|obj|stl)$/i.test(file.name))?.name ?? 'custom'))
      setPreviewId('custom')
      setCustomTick((tick) => tick + 1)
      setStatus('Custom model seated on the ground and scaled to 32 mm.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not read that model.')
    }
  }

  function rotateCustom(axis: 'x' | 'y') {
    const engine = engineRef.current
    if (!engine || !hasCustom) return
    engine.rotateCustom(axis)
    setPreviewId('custom')
    setCustomTick((tick) => tick + 1)
  }

  async function previewAnnotation() {
    const engine = engineRef.current
    if (!engine || !previewColor || previewBusy || running) return
    setPreviewBusy(true)
    setStatus('')
    try {
      await runExclusive(async () => {
        applyLook(false)
        const shot = await engine.shoot({
          width: clampSize(width),
          height: clampSize(height),
          color: previewColor.hex,
          lighting: previewLight,
          background: previewBg,
          pose: null,
          seed: 1,
          variation: false,
          pieceKey: previewId,
          recolorCustom,
          includeMask: true,
        })
        setPreviewFrame((current) => {
          if (current?.url.startsWith('blob:')) URL.revokeObjectURL(current.url)
          return {
            url: URL.createObjectURL(shot.blob),
            maskUrl: shot.maskUrl,
            width: shot.width,
            height: shot.height,
            annotation: shot.annotation,
            pose: shot.pose,
            piece: previewId === 'custom' ? customName.trim() || 'custom_model' : previewId,
            colorName: previewColor.name,
            colorHex: previewColor.hex,
            lighting: previewLight,
            background: previewBg,
          }
        })
        applyLook(false)
      })
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Annotation preview failed.')
    } finally {
      setPreviewBusy(false)
    }
  }

  async function runBatch(sample: boolean) {
    const engine = engineRef.current
    if (!engine || running) return
    const colorList = sample && previewColor ? [previewColor] : enabledColors
    const lightList = sample ? [previewLight] : lights
    const backgroundList = sample ? [previewBg] : backgrounds
    const cameraSettings: CameraSettings = sample
      ? { ...camera, mode: 'hemisphere', azimuthSteps: 4, elevationRings: 2, includeUnderside: false }
      : camera
    const pieceList: Array<Omit<JobPiece, 'distance'>> = sample
      ? [
          previewId === 'custom'
            ? { key: 'custom', categoryName: customName.trim() || 'custom_model', supercategory: 'custom' }
            : {
                key: previewId,
                categoryName: previewId,
                supercategory: PIECES.find((piece) => piece.id === previewId)?.supercategory ?? 'brick',
              },
        ]
      : sources
    if (pieceList.length === 0 || colorList.length === 0 || lightList.length === 0 || backgroundList.length === 0) {
      setStatus('Select a piece, a color, a light, and a background first.')
      return
    }
    if (pieceList.some((piece) => piece.key === 'custom') && !hasCustom) {
      setStatus('Upload a model or turn off the custom class.')
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setThumbs([])
    setZipBlob(null)
    setZipNote('')
    setProgress({ done: 0, total: 0, label: 'Starting…' })
    setStatus('')
    try {
      await runExclusive(async () => {
        const pieces: JobPiece[] = pieceList.map((piece) => ({
          ...piece,
          distance: engine.distanceFor(piece.key),
        }))
        const result = await generateDataset(
          engine,
          {
            pieces,
            colors: colorList,
            lights: lightList,
            backgrounds: backgroundList,
            camera: cameraSettings,
            combination: sample ? 'balanced' : combination,
            width: clampSize(width),
            height: clampSize(height),
            recolorCustom,
          },
          {
            signal: controller.signal,
            onProgress: setProgress,
            onThumb: (thumb) => setThumbs((current) => [...current, thumb]),
          },
        )
        if (result.frames > 0) {
          setZipBlob(result.blob)
          const note = result.cancelled
            ? `Stopped early. ${result.frames} frame${result.frames === 1 ? '' : 's'} are in the zip.`
            : `${result.frames} frame${result.frames === 1 ? '' : 's'} with COCO polygons.`
          setZipNote(note)
          downloadBlob(result.blob, 'studframe_coco.zip')
        } else {
          setZipNote('Cancelled before any frames were rendered.')
        }
      })
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Export failed.')
    } finally {
      setRunning(false)
      abortRef.current = null
      applyLook(true)
    }
  }

  const previewLabel = previewId === 'custom' ? customName.trim() || 'Custom model' : (PIECES.find((piece) => piece.id === previewId)?.label ?? previewId)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden>
            <i />
            <i />
          </span>
          <div>
            <strong>Studframe</strong>
            <em>Synthetic block datasets</em>
          </div>
        </div>
        <div className="top-actions">
          <span className="count-pill">
            {frameTotal.toLocaleString()} frame{frameTotal === 1 ? '' : 's'}
          </span>
          <button type="button" className="primary" disabled={!ready || running || frameTotal === 0} onClick={() => void runBatch(false)}>
            {running ? 'Generating…' : 'Generate ZIP'}
          </button>
        </div>
      </header>

      <div className="workspace">
        <section className="stage">
          <div className="viewport">
            <Viewport engineRef={engineRef} onReady={() => setReady(true)} onError={setBootError} />
            {!previewFrame && (
              <>
                <div className="hud hud-left">
                  <strong>{previewLabel}</strong>
                  <span>
                    {previewColor?.name ?? 'No color'}
                    {metrics ? ` · ${metrics.width} × ${metrics.depth} × ${metrics.height} mm` : ''}
                  </span>
                </div>
                <div className="hud hud-right">
                  <button type="button" className="ghost" onClick={() => engineRef.current?.fitCamera()} disabled={!ready}>
                    Reset view
                  </button>
                  <button type="button" className="primary small" onClick={() => void previewAnnotation()} disabled={!ready || running || previewBusy}>
                    {previewBusy ? 'Rendering…' : 'Preview annotation'}
                  </button>
                </div>
                <p className="hud hud-bottom">Drag to orbit · scroll to zoom · right-drag to pan</p>
              </>
            )}
            {running && (
              <div className="viewport-progress">
                <div style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '8%' }} />
              </div>
            )}
            {bootError && <div className="boot-error">{bootError}</div>}
            {previewFrame && (
              <AnnotationModal
                frame={previewFrame}
                onClose={() => {
                  if (previewFrame.url.startsWith('blob:')) URL.revokeObjectURL(previewFrame.url)
                  setPreviewFrame(null)
                }}
              />
            )}
          </div>

          <div className="gallery">
            {thumbs.length === 0 ? (
              <p>Generated frames show up here. The full set is packed into the zip.</p>
            ) : (
              thumbs.map((thumb, index) => (
                <figure key={`${thumb.label}-${index}`}>
                  <img src={thumb.url} alt={thumb.label} />
                  <figcaption>{thumb.label}</figcaption>
                </figure>
              ))
            )}
          </div>
        </section>

        <aside className="side">
          <div className="side-scroll">
            {(status || zipNote) && <p className={status ? 'status warn' : 'status'}>{status || zipNote}</p>}

            <details open>
              <summary>Library</summary>
              <div className="row-actions">
                <button type="button" className="text-button" onClick={() => setSelected(PIECES.map((piece) => piece.id))}>
                  All pieces
                </button>
                <button type="button" className="text-button" onClick={() => setSelected([])}>
                  None
                </button>
              </div>
              {GROUPS.map((group) => (
                <div key={group} className="piece-group">
                  <h3>{group}</h3>
                  <div className="piece-grid">
                    {PIECES.filter((piece) => piece.group === group).map((piece) => {
                      const on = selected.includes(piece.id)
                      const active = previewId === piece.id
                      return (
                        <div key={piece.id} className={active ? 'piece active' : 'piece'}>
                          <button type="button" className="piece-main" onClick={() => setPreviewId(piece.id)}>
                            {icons[piece.id] ? <img src={icons[piece.id]} alt="" /> : <span className="piece-fallback" />}
                            <span>{piece.label}</span>
                          </button>
                          <label className="piece-check">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => toggleId(selected, piece.id, setSelected)}
                              aria-label={`Include ${piece.label}`}
                            />
                          </label>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
              <p className="fine">
                8 mm pitch, 4.8 mm studs, 1.7 mm stud height. Bricks are 9.6 mm and plates 3.2 mm, with hollow undersides: tubes on 2×N, center pins on 1×N.
              </p>
            </details>

            <details open>
              <summary>Custom model</summary>
              <label
                className="drop"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  void onUpload([...event.dataTransfer.files])
                }}
              >
                <input
                  type="file"
                  accept=".glb,.gltf,.obj,.stl,.mtl,.bin,.png,.jpg,.jpeg"
                  multiple
                  onChange={(event) => {
                    void onUpload([...(event.target.files ?? [])])
                    event.target.value = ''
                  }}
                />
                <strong>Drop a GLB, glTF, OBJ, or STL</strong>
                <span>{customFiles || 'GLB is self-contained. Select companion files with a glTF or OBJ.'}</span>
              </label>
              <label className="field">
                COCO class name
                <input value={customName} onChange={(event) => setCustomName(event.target.value)} />
              </label>
              <label className="check">
                <input type="checkbox" checked={recolorCustom} onChange={(event) => setRecolorCustom(event.target.checked)} />
                Recolor with the palette
              </label>
              <label className="check">
                <input type="checkbox" checked={includeCustom} onChange={(event) => setIncludeCustom(event.target.checked)} disabled={!hasCustom} />
                Include in the batch
              </label>
              <div className="row-actions">
                <button type="button" className="ghost tiny" disabled={!hasCustom} onClick={() => rotateCustom('x')}>
                  Rotate X
                </button>
                <button type="button" className="ghost tiny" disabled={!hasCustom} onClick={() => rotateCustom('y')}>
                  Rotate Y
                </button>
              </div>
            </details>

            <details open>
              <summary>Colors</summary>
              <ul className="colors">
                {palette.map((color) => (
                  <li key={color.id} className={color.id === previewColor?.id ? 'color-row current' : 'color-row'}>
                    <input
                      type="checkbox"
                      checked={color.enabled}
                      onChange={() =>
                        setPalette((current) => current.map((item) => (item.id === color.id ? { ...item, enabled: !item.enabled } : item)))
                      }
                      aria-label={`Use ${color.name}`}
                    />
                    <input
                      type="color"
                      value={isHexColor(color.hex) ? color.hex : '#888888'}
                      aria-label={`${color.name} hex`}
                      onChange={(event) => {
                        const hex = event.target.value.toUpperCase()
                        setPalette((current) => current.map((item) => (item.id === color.id ? { ...item, hex } : item)))
                        setPreviewColorId(color.id)
                      }}
                    />
                    <input
                      className="name"
                      value={color.name}
                      aria-label={`${color.name} name`}
                      onFocus={() => setPreviewColorId(color.id)}
                      onChange={(event) =>
                        setPalette((current) => current.map((item) => (item.id === color.id ? { ...item, name: event.target.value } : item)))
                      }
                    />
                    <input
                      className="hex"
                      value={color.hex}
                      spellCheck={false}
                      aria-label={`${color.name} hex code`}
                      onFocus={() => setPreviewColorId(color.id)}
                      onChange={(event) => {
                        const next = event.target.value.toUpperCase()
                        if (normalizeHex(next) || /^#?[0-9A-F]{0,6}$/.test(next.trim())) {
                          setPalette((current) => current.map((item) => (item.id === color.id ? { ...item, hex: next.startsWith('#') ? next : `#${next}` } : item)))
                        }
                      }}
                      onBlur={() => {
                        if (isHexColor(color.hex)) return
                        const fallback = DEFAULT_PALETTE.find((item) => item.id === color.id)?.hex ?? '#D45D4E'
                        setPalette((current) => current.map((item) => (item.id === color.id ? { ...item, hex: fallback } : item)))
                      }}
                    />
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${color.name}`}
                      onClick={() => {
                        setPalette((current) => current.filter((item) => item.id !== color.id))
                        if (previewColorId === color.id) setPreviewColorId(palette.find((item) => item.id !== color.id)?.id ?? '')
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <div className="row-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    const id = `custom-${crypto.randomUUID().slice(0, 8)}`
                    setPalette((current) => [...current, { id, name: 'Custom', hex: '#D45D4E', enabled: true }])
                    setPreviewColorId(id)
                  }}
                >
                  Add color
                </button>
                <button type="button" className="text-button" onClick={() => setPalette(clonePalette())}>
                  Reset palette
                </button>
              </div>
            </details>

            <details open>
              <summary>Camera</summary>
              <div className="segmented">
                {(['hemisphere', 'sphere'] as CameraMode[]).map((mode) => (
                  <button key={mode} type="button" className={camera.mode === mode ? 'on' : ''} onClick={() => setCamera({ ...camera, mode })}>
                    {mode === 'hemisphere' ? 'Hemisphere' : 'Full sphere'}
                  </button>
                ))}
              </div>
              <label className="field">
                Azimuth steps · {camera.azimuthSteps}
                <input
                  type="range"
                  min={4}
                  max={24}
                  value={camera.azimuthSteps}
                  onChange={(event) => setCamera({ ...camera, azimuthSteps: Number(event.target.value) })}
                />
              </label>
              <label className="field">
                Elevation rings · {camera.elevationRings}
                <input
                  type="range"
                  min={2}
                  max={12}
                  value={camera.elevationRings}
                  onChange={(event) => setCamera({ ...camera, elevationRings: Number(event.target.value) })}
                />
              </label>
              <p className="fine">{views} views per piece and color. Hemisphere stays above the desk.</p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={camera.includeUnderside}
                  disabled={camera.mode !== 'sphere'}
                  onChange={(event) => setCamera({ ...camera, includeUnderside: event.target.checked })}
                />
                Include underside views
              </label>
              <label className="check">
                <input type="checkbox" checked={camera.jitter} onChange={(event) => setCamera({ ...camera, jitter: event.target.checked })} />
                Slight distance and roll jitter
              </label>
            </details>

            <details open>
              <summary>Lighting</summary>
              <div className="chips">
                {LIGHTING_PRESETS.map((preset) => {
                  const on = lights.includes(preset.id)
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={on ? 'chip on' : 'chip'}
                      onClick={() => toggleId(lights, preset.id, setLights)}
                    >
                      {preset.name}
                    </button>
                  )
                })}
              </div>
              <label className="field">
                Preview lighting
                <select value={previewLight} onChange={(event) => setPreviewLight(event.target.value as LightingId)}>
                  {LIGHTING_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name} — {preset.detail}
                    </option>
                  ))}
                </select>
              </label>
              <p className="fine">Export frames nudge intensity and angle so the lighting is not a copy of itself.</p>
            </details>

            <details open>
              <summary>Background</summary>
              <div className="chips">
                {BACKGROUND_PRESETS.map((preset) => {
                  const on = backgrounds.includes(preset.id)
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={on ? 'chip on' : 'chip'}
                      onClick={() => toggleId(backgrounds, preset.id, setBackgrounds)}
                    >
                      {preset.name}
                    </button>
                  )
                })}
              </div>
              <label className="field">
                Preview background
                <select value={previewBg} onChange={(event) => setPreviewBg(event.target.value as BackgroundId)}>
                  {BACKGROUND_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name} — {preset.detail}
                    </option>
                  ))}
                </select>
              </label>
              <p className="fine">Realistic uses a pale wood desk and cast shadows. Transparent writes a straight-alpha PNG.</p>
            </details>

            <details open>
              <summary>Output</summary>
              <div className="presets">
                {[512, 640, 1024].map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={width === size && height === size ? 'on' : ''}
                    onClick={() => {
                      setWidth(size)
                      setHeight(size)
                    }}
                  >
                    {size}
                  </button>
                ))}
              </div>
              <div className="size-row">
                <label>
                  W
                  <input type="number" min={128} max={2048} value={width} onChange={(event) => setWidth(clampSize(Number(event.target.value) || 640))} />
                </label>
                <label>
                  H
                  <input type="number" min={128} max={2048} value={height} onChange={(event) => setHeight(clampSize(Number(event.target.value) || 640))} />
                </label>
              </div>
              <div className="segmented">
                <button type="button" className={combination === 'balanced' ? 'on' : ''} onClick={() => setCombination('balanced')}>
                  Balanced mix
                </button>
                <button type="button" className={combination === 'full' ? 'on' : ''} onClick={() => setCombination('full')}>
                  Full cross
                </button>
              </div>
              <p className="fine">
                Balanced cycles the enabled lights and backgrounds across every piece, color, and camera angle. Full cross multiplies them.
                {frameTotal > 800 ? ' This batch is large — keep the tab open until the zip finishes.' : ''}
              </p>
              {running && (
                <div className="progress-block">
                  <div className="progress">
                    <div style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '6%' }} />
                  </div>
                  <span>
                    {progress.done}/{progress.total || '…'} · {progress.label}
                  </span>
                </div>
              )}
            </details>
          </div>

          <div className="side-footer">
            <button type="button" className="ghost" disabled={!ready || running || previewBusy} onClick={() => void runBatch(true)}>
              Sample 8 frames
            </button>
            {running ? (
              <button type="button" className="danger" onClick={() => abortRef.current?.abort()}>
                Cancel
              </button>
            ) : (
              <button type="button" className="primary" disabled={!ready || frameTotal === 0} onClick={() => void runBatch(false)}>
                Generate ZIP
              </button>
            )}
            {zipBlob && !running && (
              <button type="button" className="text-button download" onClick={() => downloadBlob(zipBlob, 'studframe_coco.zip')}>
                Download again
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

function clampSize(value: number): number {
  return Math.max(128, Math.min(2048, Math.round(value)))
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 20000)
}
