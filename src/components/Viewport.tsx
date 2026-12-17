import { useEffect, useRef, type MutableRefObject } from 'react'
import { DatasetEngine } from '../engine/DatasetEngine'

interface ViewportProps {
  engineRef: MutableRefObject<DatasetEngine | null>
  onReady: () => void
  onError: (message: string) => void
}

export function Viewport({ engineRef, onReady, onError }: ViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const onReadyRef = useRef(onReady)
  const onErrorRef = useRef(onError)
  onReadyRef.current = onReady
  onErrorRef.current = onError

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let engine: DatasetEngine
    try {
      engine = new DatasetEngine(host)
    } catch (error) {
      onErrorRef.current(error instanceof Error ? error.message : 'WebGL is unavailable in this browser.')
      return
    }
    engineRef.current = engine
    if (import.meta.env.DEV) {
      Object.assign(window, { __studframe: engine })
    }
    onReadyRef.current()
    return () => {
      engine.dispose()
      if (engineRef.current === engine) engineRef.current = null
    }
  }, [engineRef])

  return <div ref={hostRef} className="viewport-canvas" />
}
