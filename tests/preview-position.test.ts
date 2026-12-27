import assert from "node:assert/strict"
import test from "node:test"
import { previewPosition } from "../lib/utils/preview-position.ts"

const viewport = { width: 1280, height: 800 }

test("önizleme öğenin sağında, yer yoksa solunda açılır ve öğeyi kapatmaz", () => {
  const right = previewPosition({ left: 100, right: 300, top: 200, bottom: 400, pointerX: 200 }, viewport)
  assert.equal(right.left, 312)
  assert.equal(right.width, 320)

  const left = previewPosition({ left: 760, right: 1260, top: 200, bottom: 270, pointerX: 900 }, viewport)
  assert.equal(left.left + left.width, 748)
})

test("önizleme dar kenara sığacak kadar küçülür", () => {
  const { width, left } = previewPosition({ left: 260, right: 764, top: 300, bottom: 360, pointerX: 500 }, { width: 1024, height: 700 })
  assert.ok(width >= 220 && width < 320)
  assert.ok(left >= 764 || left + width <= 260)
})

test("geniş satırda farenin yanında açılır ve ekrandan taşmaz", () => {
  for (const pointerX of [60, 640, 1230]) {
    for (const top of [0, 380, 760]) {
      const { left, top: y, width } = previewPosition({ left: 40, right: 1240, top, bottom: top + 40, pointerX }, viewport)
      assert.ok(left >= 0 && left + width <= viewport.width)
      assert.ok(left > pointerX || left + width < pointerX)
      assert.ok(y >= 0 && y + width + 130 <= viewport.height)
    }
  }
})
