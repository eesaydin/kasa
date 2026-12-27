export interface PreviewAnchor {
  left: number
  right: number
  top: number
  bottom: number
  pointerX: number
}

const MAX_WIDTH = 320
const MIN_WIDTH = 220
/** Resmin altındaki ad ve bilgilerin en fazla kapladığı yer */
export const PREVIEW_TEXT_HEIGHT = 130
const GAP = 12
const EDGE = 12

/**
 * Önizleme öğenin yanında açılır ki seçilecek satırı kapatmasın.
 * Yanlarda yer yoksa (geniş satırlar) farenin yanına konur.
 */
export function previewPosition(anchor: PreviewAnchor, viewport: { width: number; height: number }) {
  const maxWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, viewport.height - PREVIEW_TEXT_HEIGHT - 2 * EDGE))
  const place = (leftEdge: number, rightEdge: number) => {
    const roomRight = viewport.width - rightEdge - GAP - EDGE
    const roomLeft = leftEdge - GAP - EDGE
    const onRight = roomRight >= Math.min(maxWidth, roomLeft)
    const width = Math.min(maxWidth, onRight ? roomRight : roomLeft)
    return { width, left: onRight ? rightEdge + GAP : leftEdge - GAP - width }
  }

  let { width, left } = place(anchor.left, anchor.right)
  if (width < MIN_WIDTH) ({ width, left } = place(anchor.pointerX, anchor.pointerX))

  const height = width + PREVIEW_TEXT_HEIGHT
  const top = (anchor.top + anchor.bottom - height) / 2
  return { width, left, top: Math.max(EDGE, Math.min(top, viewport.height - height - EDGE)) }
}
