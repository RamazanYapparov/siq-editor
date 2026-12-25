import { useCallback, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Paperclip, Plus, X } from 'lucide-react'
import { freePath, itemPath, type Item, type Pack, type Question } from './model'

export type QuestionFields = {
  q: Question
  files: Pack['files']
  onEdit: (edit: (q: Question, files: Pack['files']) => void, group?: string) => void
}

export const isText = (item: Item) => !item.ref && ['', 'text', 'say'].includes(item.type)

function mediaType(file: File) {
  if (/\.(html?|svgz?|m3u8?|pls|xhtml)$/i.test(file.name)) return
  const type = file.type.split('/')[0]
  if (['image', 'audio', 'video'].includes(type)) return type
  if (/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(file.name)) return 'image'
  if (/\.(wav|mp3|m4a|ogg|opus|aac|flac)$/i.test(file.name)) return 'audio'
  if (/\.(mp4|m4v|mov|webm|ogv|avi|mkv)$/i.test(file.name)) return 'video'
}

function coordinates(answer: string | undefined) {
  if (!answer) return
  const parts = answer.split(',')
  if (parts.length < 2 || parts.length > 3 || parts.some(part => !part.trim())) return
  const [x, y] = parts.map(Number)
  if (x >= 0 && x <= 1 && y >= 0 && y <= 1) return { x, y }
}

type Target = { q: Question; onEdit?: QuestionFields['onEdit'] }

function TargetImage({ q, onEdit, children }: Target & { children: React.ReactNode }) {
  const point = coordinates(q.right[0])
  const radius = Number(q.deviation)
  const marker = point && <span className="qe-marker-layer" aria-hidden="true">
    <span className="qe-marker" style={{ left: `${100 * point.x}%`, top: `${100 * point.y}%`,
      width: `calc(${Number.isFinite(radius) && radius > 0 ? radius * 200 : 0} * min(1cqw, 1cqh))` }} />
  </span>
  if (!onEdit) return <div className="qe-target">{children}{marker}</div>

  const place = (element: HTMLElement, x: number, y: number) => {
    const image = element.querySelector('img')!
    if (!image.naturalWidth) return
    const ratio = image.naturalWidth / image.naturalHeight
    const answer = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)), ratio].map(n => +n.toFixed(6)).join(',')
    onEdit(draft => { draft.right[0] = answer }, 'point')
  }

  return <button type="button" className="qe-target" aria-label="Указать точку ответа. Для перемещения используйте стрелки"
    onClick={e => {
      const rect = e.currentTarget.getBoundingClientRect()
      if (!e.detail) place(e.currentTarget, point?.x ?? 0.5, point?.y ?? 0.5)
      else place(e.currentTarget, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height)
    }}
    onKeyDown={e => {
      const delta = e.shiftKey ? 0.001 : 0.01
      let { x, y } = point ?? { x: 0.5, y: 0.5 }
      switch (e.key) {
        case 'ArrowLeft': x -= delta; break
        case 'ArrowRight': x += delta; break
        case 'ArrowUp': y -= delta; break
        case 'ArrowDown': y += delta; break
        default: return
      }
      e.preventDefault()
      e.stopPropagation()
      place(e.currentTarget, x, y)
    }}>{children}{marker}</button>
}

export function Media({ item, files, target }: { item: Item; files: Pack['files']; target?: Target }) {
  const blob = item.ref ? files[itemPath(item)] : undefined
  const [failed, setFailed] = useState<Blob>()
  const src = useCallback((node: HTMLImageElement | HTMLMediaElement | null) => {
    if (!node || !blob) return
    const url = URL.createObjectURL(blob)
    node.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])

  if (isText(item)) return <div className="qe-copy">{item.value}</div>
  if (!['image', 'video', 'audio'].includes(item.type)) return <small className="muted">{item.type} · Показ отключён</small>
  if (!item.ref) return <small className="muted">Внешний ресурс не загружен</small>
  if (!blob) return <small className="danger">Файл не найден</small>
  if (blob === failed) return <small className="muted">Браузер не смог открыть файл</small>

  const onError = () => setFailed(blob)
  if (item.type === 'audio') return <audio ref={src} controls preload="metadata" onError={onError} />
  if (item.type === 'video') return <video ref={src} controls playsInline preload="metadata" onError={onError} />
  const image = <img ref={src} alt="Иллюстрация" draggable={false} onError={onError} />
  return target ? <TargetImage {...target}>{image}</TargetImage> : image
}

export function ContentEditor({ q, files, onEdit, field, children }: QuestionFields & {
  field: 'prompt' | 'reveal'
  children?: React.ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const items = q[field]
  const prompt = field === 'prompt'
  const inlineAnswer = children != null
  const label = prompt ? 'Текст вопроса' : 'Текст показа ответа'
  const pointIndex = prompt && q.answerType === 'point' ? items.findIndex(item => item.type === 'image') : -1

  function attach(list: FileList) {
    const accepted: { file: File; type: string }[] = []
    const rejected: string[] = []
    for (const file of list) {
      const type = mediaType(file)
      if (type && file.size) accepted.push({ file, type })
      else rejected.push(file.name)
    }
    setError(rejected.length ? `Пустой файл или неподдерживаемый формат: ${rejected.join(', ')}` : '')
    if (!accepted.length) return
    onEdit((draft, storage) => {
      for (const { file, type } of accepted) {
        const name = file.name.replace(/^@|[\\/\u0000-\u001f]/g, '_')
        const path = freePath(storage, itemPath({ type, value: name }))
        storage[path] = file
        draft[field].push({ type, value: path.slice(path.indexOf('/') + 1), ref: true })
      }
    })
  }

  function changeOrder(i: number, by?: number) {
    onEdit(draft => {
      const list = draft[field]
      const [item] = list.splice(i, 1)
      if (by !== undefined) list.splice(i + by, 0, item)
      if (pointIndex >= 0 && list.find(part => part.type === 'image')?.value !== items[pointIndex].value) {
        draft.right = []
      }
    })
  }

  const firstText = items.findIndex(isText)
  return <div className={`qe-content${dragging ? ' qe-drop' : ''}`}
    onDragOver={e => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'copy'
      setDragging(true)
    }}
    onDragLeave={e => {
      if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false)
    }}
    onDrop={e => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      setDragging(false)
      attach(e.dataTransfer.files)
    }}>
    {children}
    {(items.length || inlineAnswer ? items : [{ type: 'text', value: '' }]).map((item: Item, i) => {
      const text = isText(item)
      const name = text ? item.type === 'say' ? 'Реплика ведущего' : 'Текст' : item.value
      return <div className="qe-item" key={i}>
        {(!text || items.length > 1 || item.type === 'say' || inlineAnswer) && <div className="row qe-item-head">
          <span title={name}>{name}</span>
          {items.length > 1 && <>
            <button type="button" className="icon" title="Переместить выше" disabled={!i} onClick={() => changeOrder(i, -1)}><ArrowUp size={15} /></button>
            <button type="button" className="icon" title="Переместить ниже" disabled={i === items.length - 1} onClick={() => changeOrder(i, 1)}><ArrowDown size={15} /></button>
          </>}
          <button type="button" className="icon danger" title="Удалить фрагмент" onClick={() => changeOrder(i)}><X size={15} /></button>
        </div>}
        {text ? <textarea aria-label={i === firstText || !items.length ? label : `${label} ${i + 1}`}
          value={item.value} rows={prompt && i === 0 ? 4 : 2}
          placeholder={prompt ? 'Напишите вопрос или перетащите файл' : 'Пояснение, иллюстрация или другой ответ'}
          onChange={e => {
            const value = e.target.value
            onEdit(draft => {
              if (!draft[field].length) draft[field].push({ type: 'text', value })
              else if (!value && items.length === 1 && !item.raw && item.type === 'text') draft[field].pop()
              else draft[field][i].value = value
            }, `${field}.${i}`)
          }} />
          : <Media item={item} files={files} target={i === pointIndex ? { q, onEdit } : undefined} />}
        {i === pointIndex && item.ref && files[itemPath(item)] && <small className="muted">Нажмите на изображение, чтобы указать правильную точку.</small>}
      </div>
    })}
    <div className="row qe-links">
      <input hidden type="file" multiple ref={input} accept="image/*,audio/*,video/*"
        aria-label={prompt ? 'Медиа вопроса' : 'Медиа показа ответа'} onChange={e => {
          if (e.target.files) attach(e.target.files)
          e.target.value = ''
        }} />
      <button type="button" onClick={() => input.current?.click()} title="Изображение, звук или видео"><Paperclip size={15} />Прикрепить файл</button>
      {(items.length > 0 || inlineAnswer) && <button type="button" onClick={() => onEdit(draft => { draft[field].push({ type: 'text', value: '' }) })}><Plus size={15} />{prompt ? 'Текст' : 'Пояснение'}</button>}
    </div>
    {error && <small role="alert" className="danger">{error}</small>}
  </div>
}
