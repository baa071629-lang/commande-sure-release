/**
 * Product photos are taken on real phone cameras (often several MB each) but only ever displayed
 * as small thumbnails/previews in this app. Storing the original file as base64 in IndexedDB would
 * bloat the database and slow down every screen that lists products. Resizing down to a sensible
 * maximum dimension and re-encoding as JPEG keeps storage small without a new dependency — the
 * Canvas API is already built into every WebView capable of running this app.
 */

const MAX_DIMENSION = 800
const JPEG_QUALITY = 0.75

/** Scales `width`×`height` down to fit within `maxDimension` on its longest side, preserving aspect ratio. Never upscales a smaller image. */
export function fitWithinDimension(width: number, height: number, maxDimension: number): { width: number; height: number } {
  if (width <= maxDimension && height <= maxDimension) return { width, height }
  const scale = maxDimension / Math.max(width, height)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier.'))
    reader.readAsDataURL(file)
  })
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("Ce fichier n'est pas une image valide."))
    image.src = dataUrl
  })
}

/**
 * Resizes and compresses an image file into a JPEG data URL. Falls back to the original image
 * (uncompressed) if canvas re-encoding isn't available for some reason — a seller should never
 * lose their photo entirely just because compression failed on their device.
 */
export async function resizeImageToDataUrl(file: File, maxDimension: number = MAX_DIMENSION, quality: number = JPEG_QUALITY): Promise<string> {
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
