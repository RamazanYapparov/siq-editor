import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, BookOpen, Check, ChevronRight, FileBox, FolderOpen, HardDrive, Layers, Plus, Trash2 } from 'lucide-react'
import { examplePack, newPack } from './packs'
import { load, recent, remove, type Draft, type Summary } from './drafts'
import type { Pack } from './model'
import { readPack } from './siq'
import { Appearance, Dialog, errorText, plural } from './ui'
import Editor from './Editor'
import './style.css'

function Create({start, close}: { start: (pack: Pack) => void; close: () => void }) {
  const [template, setTemplate] = useState(0)
  const templates = [['Классический', '3 раунда · 6 тем по 5 вопросов · финал'], ['Свой формат', 'Настроить размеры и финал'], ['Пустой', 'Добавлять раунды и темы вручную']]
  return <Dialog title="Создать пак" close={close}>
    <form className="stack" onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      const counts = template === 0 ? [3,6,5,7] : template === 2 ? [0,0,0,0] : ['rounds','themes','questions','final'].map(k => Number(data.get(k)))
      start(newPack(String(data.get('name')), String(data.get('author')), counts[0], counts[1], counts[2], counts[3]))
    }}>
      <label className="field">Название<input name="name" placeholder="Новый пак" autoFocus/></label>
      <label className="field">Автор<input name="author" placeholder="Необязательно"/></label>
      <div className="stack templates" role="group" aria-label="Шаблон">{templates.map(([title, description], i) => <button key={title} type="button" className="row" aria-pressed={template === i} onClick={() => setTemplate(i)}>
        <span><b>{title}</b><small>{description}</small></span>{template === i && <Check/>}
      </button>)}</div>
      {template === 1 && <div className="two">{['rounds','themes','questions','final'].map((key,i) => <label key={key} className="field">{['Раундов','Тем в раунде','Вопросов в теме','Тем финала (0 — без него)'][i]}<input type="number" required name={key} defaultValue={[1,6,5,0][i]} min={i === 3 ? 0 : 1} max={[10,20,20,30][i]}/></label>)}</div>}
      <button className="primary">Создать пак <ChevronRight/></button>
    </form>
  </Dialog>
}

function Library({open}: { open: (draft: Draft) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [creating, setCreating] = useState(false)
  const [list, setList] = useState<Summary[]>([])
  const [discard, setDiscard] = useState<Summary>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  useEffect(() => { recent().then(setList).catch(() => setError('Хранилище браузера недоступно. Скачайте пак перед закрытием.')) }, [])
  function start(pack: Pack) { open({pack, originals: Object.keys(pack.files)}) }
  async function attempt(action: () => Promise<void>) {
    setError(''); setBusy(true)
    try { await action() } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const read = (source?: File) => { if (source && !busy) void attempt(async () => start(await readPack(source))) }
  return <div className="library" onDragOver={e => {e.preventDefault(); setDrag(true)}} onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)}} onDrop={e => {e.preventDefault(); setDrag(false); read(e.dataTransfer.files[0])}}>
    <header className="mast"><div className="wrap row"><img src="./mark.svg" alt=""/><b>Пакер</b><span className="desktop muted">Редактор паков SIQ</span><div className="grow"/><Appearance/></div></header>
    <main className="wrap home">
      <div className="row between"><h1>Мои паки</h1><span className="row muted desktop"><HardDrive/> На этом устройстве</span></div>
      <div className="actions">
        <button className="tile create" disabled={busy} onClick={() => setCreating(true)}>
          <span className="tileIcon"><Plus/></span><strong>Создать пак</strong><span>С нуля или по шаблону</span>
          <img alt="" src={new URL('./cards.svg', import.meta.url).href}/>
        </button>
        <button className={'tile upload'+(drag ? ' over' : '')} disabled={busy} onClick={() => file.current?.click()}>
          <span className="tileIcon"><FolderOpen/></span><strong>{busy ? 'Открываем…' : 'Открыть .siq'}</strong><span>Выберите файл или перетащите сюда</span>
          <ArrowUpRight className="corner"/>
        </button>
      </div>
      <input ref={file} hidden type="file" accept=".siq" onChange={e => {read(e.target.files?.[0]); e.target.value=''}}/>
      {error && <p role="alert" className="alert">{error}</p>}
      <div className="row between sectionTitle"><h2>Недавние</h2>{!!list.length && <small>Сохраняются в этом браузере</small>}</div>
      <div className="recent">{list.map(item => <div className="row recentRow" key={item.key}>
        <button className="row grow" disabled={busy} onClick={() => attempt(async () => open(await load(item.key)))}>
          <span className="badge"><Layers/></span><span className="grow ellipsis"><b>{item.name || 'Без названия'}</b><small>{plural(item.rounds, 'раунд','раунда','раундов')} · {plural(item.questions, 'вопрос','вопроса','вопросов')}</small></span>
          <small className="desktop">{new Date(item.time).toLocaleString('ru', {dateStyle:'medium',timeStyle:'short'})}</small>
        </button>
        <button className="icon" aria-label={`Удалить ${item.name}`} onClick={() => setDiscard(item)}><Trash2/></button>
      </div>)}
      {!list.length && <div className="emptyRecent"><FileBox/><b>Здесь появятся ваши черновики</b><span>Изменения сохраняются автоматически в этом браузере.</span></div>}
      </div>
      <button disabled={busy} className="row example" onClick={() => start(examplePack())}><BookOpen/> Открыть пример «Вокруг света» <ChevronRight/></button>
    </main>
    {creating && <Create close={() => setCreating(false)} start={start}/>}
    {discard && <Dialog title="Удалить черновик?" close={() => setDiscard(undefined)}><p>«{discard.name}» будет удалён из браузера. Скачанные файлы останутся на устройстве.</p><button className="secondary danger" onClick={() => attempt(async () => {
      setDiscard(undefined); await remove(discard.key); setList(await recent())
    })}>Удалить черновик</button></Dialog>}
  </div>
}

function App() {
  const [draft, setDraft] = useState<Draft>()
  return draft ? <Editor initial={draft} home={() => setDraft(undefined)}/> : <Library open={setDraft}/>
}

try { document.documentElement.dataset.mode = localStorage.getItem('appearance') || 'auto' } catch { /* System colours remain available. */ }
createRoot(document.getElementById('root')!).render(<App/>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => console.warn('Автономный режим недоступен'))
}
