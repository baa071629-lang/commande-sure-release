import { describe, expect, it } from 'vitest'
import { fitWithinDimension } from './imageResize'

describe('fitWithinDimension', () => {
  it('leaves a smaller image untouched — never upscales', () => {
    expect(fitWithinDimension(400, 300, 800)).toEqual({ width: 400, height: 300 })
  })

  it('leaves an exactly-matching image untouched', () => {
    expect(fitWithinDimension(800, 600, 800)).toEqual({ width: 800, height: 600 })
  })

  it('scales down a landscape image, preserving aspect ratio', () => {
    expect(fitWithinDimension(4000, 2000, 800)).toEqual({ width: 800, height: 400 })
  })

  it('scales down a portrait image, preserving aspect ratio', () => {
    expect(fitWithinDimension(2000, 4000, 800)).toEqual({ width: 400, height: 800 })
  })

  it('scales down a square image', () => {
    expect(fitWithinDimension(3000, 3000, 800)).toEqual({ width: 800, height: 800 })
  })
})

/**
 * `resizeImageToDataUrl` itself (the FileReader + <img> + <canvas> pipeline) is not covered by a
 * Vitest/jsdom test here: jsdom does not implement canvas 2D rendering or real image decoding, and
 * adding a native `canvas` npm package just to simulate it would be exactly the kind of heavy
 * image-processing dependency the audit brief says to avoid. Its dimension math is covered above.
 * The full pipeline is instead verified against a REAL Chromium engine (Playwright, already a
 * devDependency) in `scripts/verify-image-resize.mjs` — run `node scripts/verify-image-resize.mjs`.
 * Last run: a real 2000×1500 generated PNG (2.16 MB) was resized to an 800×600 JPEG (9.9 KB),
 * confirming the output is capped at 800px, keeps its aspect ratio, and is a real JPEG — see
 * WORKLOG.md for the exact numbers from that run.
 */
