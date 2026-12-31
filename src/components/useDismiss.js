import { useEffect, useRef } from 'react'

// Closes a popup on a press outside `ref` or on Escape. It listens in the capture
// phase, so elements that stop propagation cannot keep the popup open.
export default function useDismiss(open, close) {
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = event => { if (!ref.current?.contains(event.target)) close() }
    const onKeyDown = event => { if (event.key === 'Escape') close() }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, close])

  return ref
}
