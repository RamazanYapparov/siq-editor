import { unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import type { Pack } from './model'
import { parseXml, readContent, writeContent, xml } from './siq-xml'
export { resolveInfo } from './siq-xml'

const content = 'content.xml'
const manifest = '[Content_Types].xml'
const maxSize = 512 * 1024 * 1024
const maxEntries = 8192
const mime: Record<string, string> = {
  xml: 'application/xml', rels: 'application/vnd.openxmlformats-package.relationships+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp',
  webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
  html: 'text/html', htm: 'text/html', txt: 'text/plain', css: 'text/css', js: 'text/javascript', json: 'application/json',
}

function extension(path: string) {
  return /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? ''
}

function mediaType(ext: string) {
  return Object.hasOwn(mime, ext) ? mime[ext] : undefined
}

function validatePath(path: string) {
  if (/[\\:\u0000-\u001f]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..') || path === '__proto__') {
    throw new Error('Недопустимый путь внутри архива SIQ.')
  }
}

// SIQuester escapes media names as URI paths, not application/x-www-form-urlencoded.
function archiveName(path: string) {
  if (path === manifest) return manifest
  return path.split('/').map(part => encodeURIComponent(part).replaceAll('%2B', '+')).join('/')
}

function checkSize(total: number, count: number, path: string, size: number) {
  if (count > maxEntries || total > maxSize) throw new Error('Пакет слишком большой: не более 512 МБ и 8192 файлов.')
  if ([content, manifest, 'Texts/authors.xml', 'Texts/sources.xml'].includes(path) && size > 16 * 1024 * 1024) {
    throw new Error(`Слишком большой файл ${path}: не более 16 МБ.`)
  }
}

export async function readPack(file: Blob): Promise<Pack> {
  checkSize(file.size, 0, '', 0)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const entries = new Map<string, { name: string; size: number }>()
  let total = 0
  let count = 0
  let data
  try {
    data = unzipSync(bytes, {
      filter(entry) {
        const name = decodeURIComponent(entry.name.replace(/%(?![\da-f]{2})/gi, '%25'))
        const directory = name.endsWith('/')
        validatePath(directory ? name.slice(0, -1) : name)
        total += Math.max(entry.size, entry.originalSize)
        checkSize(total, ++count, name, entry.originalSize)
        if (directory) return false
        if (entries.has(name)) throw new Error(`Повторяющееся имя файла в архиве: ${name}`)
        entries.set(name, { name: entry.name, size: entry.originalSize })
        return true
      },
    })
  } catch (error) {
    if (error instanceof Error && !('code' in error) && !(error instanceof URIError)) throw error
    throw new Error('Не удалось прочитать ZIP-архив. Выберите неповреждённый файл .siq.')
  }
  if (!entries.has(content)) throw new Error('В архиве нет файла content.xml.')
  const files: Pack['files'] = {}
  for (const [path, entry] of entries) {
    const value = data[entry.name]
    if (value.length !== entry.size) throw new Error(`Повреждён файл ${path}.`)
    if (path !== content) {
      files[path] = new Blob([value], { type: mediaType(extension(path)) })
      delete data[entry.name]
    }
  }
  return readContent(data[entries.get(content)!.name], files)
}

async function contentTypes(files: Pack['files']) {
  const ns = 'http://schemas.openxmlformats.org/package/2006/content-types'
  const root = files[manifest]
    ? parseXml(new Uint8Array(await files[manifest].arrayBuffer()), 'Types')
    : document.implementation.createDocument(ns, 'Types').documentElement
  const defaults = new Set<string>()
  const overrides = new Set<string>()
  for (const node of root.children) {
    if (node.localName === 'Default' && node.hasAttribute('Extension')) defaults.add(node.getAttribute('Extension')!.toLowerCase())
    if (node.localName === 'Override' && node.hasAttribute('PartName')) overrides.add(node.getAttribute('PartName')!)
  }
  for (const path of [content, ...Object.keys(files)]) {
    const ext = extension(path)
    if (path === manifest || defaults.has(ext)) continue
    const part = '/' + archiveName(path)
    if (overrides.has(part)) continue
    const node = root.ownerDocument.createElementNS(root.namespaceURI, ext ? 'Default' : 'Override')
    node.setAttribute(ext ? 'Extension' : 'PartName', ext || part)
    node.setAttribute('ContentType', mediaType(ext) || files[path]?.type || 'application/octet-stream')
    root.append(node)
    if (ext) defaults.add(ext)
  }
  return xml(root)
}

export async function writePack(pack: Pack): Promise<Blob> {
  const chunks: Blob[] = []
  const zip = new Zip((error, bytes) => {
    if (error) throw error
    chunks.push(new Blob([bytes]))
  })
  let total = 0
  let count = 0
  for (const [path, data] of [[content, writeContent(pack)], [manifest, await contentTypes(pack.files)]] as const) {
    const bytes = new TextEncoder().encode(data)
    total += bytes.length
    checkSize(total, ++count, path, bytes.length)
    const entry = new ZipDeflate(path)
    zip.add(entry)
    entry.push(bytes, true)
  }
  // Most media is compressed already. Keep only one slice in JS memory while writing.
  const slice = 4 * 1024 * 1024
  for (const [path, blob] of Object.entries(pack.files)) {
    if (path === manifest) continue
    validatePath(path)
    if (path === content) throw new Error('Имя content.xml зарезервировано для структуры пакета.')
    total += blob.size
    checkSize(total, ++count, path, blob.size)
    const entry = new ZipPassThrough(archiveName(path))
    zip.add(entry)
    for (let i = 0; i < blob.size || i === 0; i += slice) {
      entry.push(new Uint8Array(await blob.slice(i, i + slice).arrayBuffer()), i + slice >= blob.size)
    }
  }
  zip.end()
  const result = new Blob(chunks, { type: 'application/zip' })
  checkSize(result.size, count, '', 0)
  return result
}
