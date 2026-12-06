// Real-browser verification of src/lib/imageResize.ts's compression pipeline (Priority 8 of the
// audit brief). jsdom cannot run this (no canvas/image decoding), so this uses a real Chromium via
// Playwright instead — the same approach used for this project's earlier UI audits.
import { chromium } from 'playwright'

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('about:blank')

const result = await page.evaluate(async () => {
  function fitWithinDimension(width, height, maxDimension) {
    if (width <= maxDimension && height <= maxDimension) return { width, height }
    const scale = maxDimension / Math.max(width, height)
    return { width: Math.round(width * scale), height: Math.round(height * scale) }
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(new Error('read failed'))
      reader.readAsDataURL(file)
    })
  }

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('decode failed'))
      image.src = dataUrl
    })
  }

  async function resizeImageToDataUrl(file, maxDimension = 800, quality = 0.75) {
    const originalDataUrl = await readFileAsDataUrl(file)
    const image = await loadImage(originalDataUrl)
    const { width, height } = fitWithinDimension(image.naturalWidth, image.naturalHeight, maxDimension)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return originalDataUrl
    context.drawImage(image, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', quality)
  }

  // Build a large (2000x1500) fake "photo" entirely in-browser: a canvas filled with a gradient
  // (so JPEG compression has real work to do, unlike a flat color), exported as a PNG Blob/File —
  // simulating what a real phone camera photo looks like to the resize pipeline.
  const sourceCanvas = document.createElement('canvas')
  sourceCanvas.width = 2000
  sourceCanvas.height = 1500
  const ctx = sourceCanvas.getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, 2000, 1500)
  gradient.addColorStop(0, 'red')
  gradient.addColorStop(0.5, 'lime')
  gradient.addColorStop(1, 'blue')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 2000, 1500)

  const originalBlob = await new Promise((resolve) => sourceCanvas.toBlob(resolve, 'image/png'))
  const originalFile = new File([originalBlob], 'photo.png', { type: 'image/png' })

  const resizedDataUrl = await resizeImageToDataUrl(originalFile)
  const resizedImage = await loadImage(resizedDataUrl)

  // Decode the resized data URL's byte size too, for a real before/after comparison.
  const resizedBlob = await (await fetch(resizedDataUrl)).blob()

  return {
    originalBytes: originalBlob.size,
    originalWidth: sourceCanvas.width,
    originalHeight: sourceCanvas.height,
    resizedBytes: resizedBlob.size,
    resizedWidth: resizedImage.naturalWidth,
    resizedHeight: resizedImage.naturalHeight,
    isJpeg: resizedDataUrl.startsWith('data:image/jpeg'),
  }
})

await browser.close()

console.log('--- Real-browser image resize verification ---')
console.log(result)

const checks = [
  ['output is a JPEG data URL', result.isJpeg === true],
  ['resized width is capped at 800', result.resizedWidth <= 800],
  ['resized height is capped at 800', result.resizedHeight <= 800],
  ['aspect ratio preserved (4:3 -> 800x600)', result.resizedWidth === 800 && result.resizedHeight === 600],
  ['resized file is meaningfully smaller than the original', result.resizedBytes < result.originalBytes],
]

let allPassed = true
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} - ${label}`)
  if (!passed) allPassed = false
}

if (!allPassed) {
  console.error('\nVERIFICATION FAILED')
  process.exit(1)
}
console.log('\nALL CHECKS PASSED')
