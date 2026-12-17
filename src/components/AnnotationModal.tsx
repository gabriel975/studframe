import { useEffect, useState } from 'react'
import type { MaskAnnotation } from '../annotation/contour'
import type { CameraPose } from '../types'

export interface PreviewFrame {
  url: string
  maskUrl?: string
  width: number
  height: number
  annotation: MaskAnnotation
  pose: CameraPose
  piece: string
  colorName: string
  colorHex: string
  lighting: string
  background: string
}

export function AnnotationModal({ frame, onClose }: { frame: PreviewFrame; onClose: () => void }) {
  const [showMask, setShowMask] = useState(false)
  const { annotation } = frame

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const bbox = annotation.bbox
  const points = annotation.segmentation.reduce((sum, polygon) => sum + polygon.length / 2, 0)

  return (
    <div className="anno-layer" role="dialog" aria-label="Annotation preview">
      <div className="anno-card">
        <div className="anno-frame" style={{ aspectRatio: `${frame.width} / ${frame.height}` }}>
          <img src={showMask ? frame.maskUrl ?? frame.url : frame.url} alt="Rendered frame with annotation overlay" />
          {!showMask && (
            <svg viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="none">
              {annotation.segmentation.map((polygon, index) => (
                <path
                  key={index}
                  d={toPath(polygon)}
                  fill="rgba(126, 196, 255, 0.28)"
                  stroke="#e9f6ff"
                  strokeWidth={2}
                  fillRule="evenodd"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {bbox && (
                <rect
                  x={bbox[0]}
                  y={bbox[1]}
                  width={bbox[2]}
                  height={bbox[3]}
                  fill="none"
                  stroke="#f4c430"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
          )}
        </div>
        <aside className="anno-meta">
          <div className="anno-head">
            <h3>Annotation check</h3>
            <button type="button" className="text-button" onClick={onClose}>
              Close
            </button>
          </div>
          <p className="anno-piece">{frame.piece}</p>
          <dl>
            <div>
              <dt>BBox</dt>
              <dd>{bbox ? bbox.map((value) => Math.round(value)).join(', ') : 'none'}</dd>
            </div>
            <div>
              <dt>Area</dt>
              <dd>{annotation.area.toLocaleString()} px</dd>
            </div>
            <div>
              <dt>Polygon</dt>
              <dd>
                {annotation.segmentation.length} loop{annotation.segmentation.length === 1 ? '' : 's'} · {points} pts
              </dd>
            </div>
            <div>
              <dt>Camera</dt>
              <dd>
                az {frame.pose.azimuth.toFixed(1)}° · el {frame.pose.elevation.toFixed(1)}°
              </dd>
            </div>
            <div>
              <dt>Look</dt>
              <dd>
                <span className="swatch" style={{ background: frame.colorHex }} />
                {frame.colorName}
                <br />
                {frame.lighting} · {frame.background}
              </dd>
            </div>
          </dl>
          <p className="fine">
            Yellow is the pixel bbox. Blue traces the silhouette from the mask pass, including bridged holes.
          </p>
          {frame.maskUrl && (
            <label className="check">
              <input type="checkbox" checked={showMask} onChange={(event) => setShowMask(event.target.checked)} />
              Show silhouette mask
            </label>
          )}
          {annotation.area === 0 && <p className="warn">The mask was empty. Orbit closer so the piece fills the frame.</p>}
        </aside>
      </div>
    </div>
  )
}

function toPath(polygon: number[]): string {
  let path = ''
  for (let i = 0; i < polygon.length; i += 2) {
    path += `${i === 0 ? 'M' : 'L'}${polygon[i]} ${polygon[i + 1]}`
  }
  return `${path}Z`
}
