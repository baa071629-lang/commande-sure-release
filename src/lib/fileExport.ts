import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/**
 * Saving files works differently depending on where the app runs:
 * - In the installed Android app (Capacitor), browser-style blob downloads
 *   don't reliably reach the device's storage. Instead we write the file to
 *   the app's cache directory and hand it to Android's native share sheet,
 *   so the user picks where it actually goes (Fichiers, Drive, WhatsApp...).
 * - In a regular browser (the PWA), a direct blob download works and is
 *   simpler, so we keep that path there.
 */

async function saveNative(filename: string, data: string, encoding?: Encoding) {
  const result = await Filesystem.writeFile({
    path: filename,
    data,
    directory: Directory.Cache,
    encoding,
  })
  await Share.share({ url: result.uri, title: filename })
}

function saveWeb(filename: string, blobParts: BlobPart[], mimeType: string) {
  const blob = new Blob(blobParts, { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/** For plain-text files (JSON, CSV). */
export async function saveTextFile(filename: string, content: string, mimeType: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await saveNative(filename, content, Encoding.UTF8)
  } else {
    saveWeb(filename, [content], mimeType)
  }
}

/** For binary files (PDF) provided as a base64 string. */
export async function saveBase64File(filename: string, base64: string, mimeType: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await saveNative(filename, base64)
  } else {
    const byteChars = atob(base64)
    const byteNumbers = new Array(byteChars.length)
    for (let i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i)
    saveWeb(filename, [new Uint8Array(byteNumbers)], mimeType)
  }
}
