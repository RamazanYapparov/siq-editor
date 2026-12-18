import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ClipboardCheck, Download, Ellipsis, Plus, Redo2, SlidersHorizontal, Undo2, X } from 'lucide-react'
import { produce } from 'immer'
import Board from './Board'
import { Manage, Merge } from './Manage'
import QuestionEditor from './QuestionEditor'
import { useDraft, type Draft } from './drafts'
import { isFinal, type Pack } from './model'
import { allEntries, importThemes, newRound } from './packs'
import { readPack, writePack } from './siq'
import { Appearance, Dialog, errorText } from './ui'
import { validate } from './validation'

function locations(pack: Pack) {
  const names = new Map([[pack.key, pack.name]])
  for (const r of pack.rounds) {
    names.set(r.key, r.name || 'Раунд')
    r.themes.forEach((theme,i) => {
      const title = `${r.name} / ${theme.name || `Тема ${i+1}`}`
      names.set(theme.key, title)
      theme.questions.forEach((q,qi) => names.set(q.key, `${title} / ${isFinal(r) ? qi+1 : q.price}`))
    })
  }
  return names
}

type Panel = 'new'|'check'|'export'|'notice'|'leave'|'error'|'loading'|'storage'|null
export default function Editor({initial, home}: {initial: Draft; home: () => void}) {
  const {pack, state, change, flush, dispatch, undo, redo} = useDraft(initial)
  const [focus, setFocus] = useState(pack.rounds[0]?.key)
  const [lastRound, setLastRound] = useState(focus)
  const [editing, setEditing] = useState<string>()
  const [panel, setPanel] = useState<Panel>(pack.notices.length ? 'notice' : null)
  const [source, setSource] = useState<Pack>()
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const nav = useRef<HTMLElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const round = pack.rounds.find(r => r.key === focus || r.themes.some(t => t.key === focus || t.questions.some(q => q.key === focus))) ?? pack.rounds.find(r => r.key === lastRound) ?? pack.rounds[0]
  const ri = pack.rounds.indexOf(round)
  const ti = round?.themes.findIndex(t => t.questions.some(q => q.key === focus)) ?? -1
  const theme = round?.themes[ti]
  const qi = theme?.questions.findIndex(q => q.key === focus) ?? -1
  const q = theme?.questions[qi]
  const node = editing ? allEntries(pack).find(e => e.key === editing) : null
  const order = q ? round.themes.flatMap(t => t.questions) : []
  const index = q ? order.indexOf(q) : -1
  const checking = panel === 'check' || panel === 'export'
  const issues = checking ? validate(pack) : []
  const labels = checking ? locations(pack) : null
  function close() { setEditing(undefined); setSource(undefined); setPanel(null) }
  function go(key: string) { close(); setFocus(key) }
  function jump(key: string) {
    const item = allEntries(pack).find(n => n.key === key)
    go(key)
    if (item && 'name' in item) setEditing(key)
  }
  function fail(e: unknown) { close(); setError(errorText(e)); setPanel('error') }
  useEffect(() => {
    if (!round) return
    setLastRound(round.key)
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({block:'nearest', inline:'nearest'})
  }, [round?.key])
  useEffect(() => {
    if (!q) return
    sheet.current?.scrollTo(0,0)
    if (window.matchMedia('(min-width: 901px)').matches) sheet.current?.querySelector('textarea')?.focus({preventScroll:true})
  }, [q?.key])
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape' && q) {go(round.key); return}
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.code === 'KeyZ' || e.code === 'KeyY') {
        e.preventDefault(); dispatch(e.shiftKey || e.code === 'KeyY' ? 'redo' : 'undo')
      } else if (e.key === 'Enter' && q) {
        e.preventDefault()
        const next = order[index + (e.shiftKey ? -1 : 1)]
        if (next) go(next.key)
      } else if (e.code === 'KeyS') {e.preventDefault(); setPanel('export')}
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })
  async function download() {
    setPanel('loading')
    try {
      const blob = await writePack(pack)
      const a = document.createElement('a')
      const url = URL.createObjectURL(blob)
      a.href = url; a.download = `${pack.name.trim().replace(/[\\/:*?"<>|]/g,'_') || 'Новый пак'}.siq`
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000)
      close()
    } catch (e) { fail(e) }
  }
  async function openThemes(file:File) {
    setPanel('loading')
    try { const next = await readPack(file); setPanel(null); setSource(next) } catch(e) { fail(e) }
  }
  function addRound(final:boolean) {
    const next = newRound(pack.rounds.filter(r => !isFinal(r)).length+1,final)
    change(draft => {
      const at = draft.rounds.findIndex(isFinal)
      draft.rounds.splice(final || at < 0 ? draft.rounds.length : at, 0, next)
    })
    go(next.key)
  }
  return <main className={'editor' + (q ? ' withSheet' : '')}>
    <header className="toolbar row">
      <button className="icon" title="Мои паки" aria-label="Мои паки" onClick={async () => { if (await flush()) home(); else setPanel('leave') }}><ArrowLeft/></button>
      <button className="row packTitle" title="Настройки пака" onClick={() => setEditing(pack.key)}><b className="ellipsis">{pack.name || 'Без названия'}</b><SlidersHorizontal/></button>
      {state === 'error' ? <button className="danger" onClick={() => setPanel('storage')}>Не сохранено</button> : <span className="desktop row muted saved">{state === 'saved' ? <><Check/> Сохранено</> : 'Сохраняем…'}</span>}
      <div className="grow"/>
      <button className="icon" title="Отменить" aria-label="Отменить" disabled={!undo} onClick={() => dispatch('undo')}><Undo2/></button>
      <button className="icon" title="Повторить" aria-label="Повторить" disabled={!redo} onClick={() => dispatch('redo')}><Redo2/></button>
      <div className="desktop"><Appearance/></div>
      <button className="secondary" title="Проверить пак" aria-label="Проверить пак" onClick={() => setPanel('check')}><ClipboardCheck/><span className="desktop">Проверить</span></button>
      <button className="primary" title="Скачать пак" aria-label="Скачать пак" onClick={() => setPanel('export')}><Download/><span className="desktop">Скачать .siq</span></button>
    </header>
    <div className="workspace">
      <div className="canvas">
        <nav ref={nav} className="row rounds" aria-label="Раунды">{pack.rounds.map(r => <button key={r.key} aria-current={r === round ? 'page' : undefined} onClick={() => go(r.key)}>{r.name || 'Без названия'}</button>)}
          <button className="row" onClick={() => setPanel('new')}><Plus/> Раунд</button>
        </nav>
        {round ? <Board key={round.key} round={round} ri={ri} active={q?.key} go={go} manage={setEditing} merge={() => file.current?.click()} change={change}/> : <div className="blank stack"><h2>Добавьте первый раунд</h2><button className="primary" onClick={() => setPanel('new')}><Plus/> Создать раунд</button></div>}
        <input type="file" hidden accept=".siq" ref={file} onChange={e => {const f=e.target.files?.[0]; if(f) void openThemes(f); e.target.value=''}}/>
      </div>
      {q && <aside className="sheet">
        <div className="sheetHead row"><h3 className="grow ellipsis">{theme.name || `Тема ${ti+1}`} · {isFinal(round) ? 'Финал' : q.price}</h3><button className="icon" title="Действия и сведения" aria-label="Действия и сведения" onClick={() => setEditing(q.key)}><Ellipsis/></button><button className="icon" title="Закрыть вопрос" aria-label="Закрыть вопрос" onClick={() => go(round.key)}><X/></button></div>
        <div className="body" ref={sheet}><QuestionEditor key={q.key} q={q} files={pack.files} final={isFinal(round)} onEdit={(edit,group) => change(draft => {
          const target = draft.rounds[ri]?.themes[ti]?.questions[qi]
          if (target?.key === q.key) edit(target,draft.files)
        },group ? q.key + group : undefined)}/></div>
        <div className="sheetFoot row between"><button className="icon" disabled={index === 0} title="Предыдущий вопрос" aria-label="Предыдущий вопрос" onClick={() => go(order[index-1].key)}><ChevronLeft/></button><small>{index+1} из {order.length}</small>
          <button className="secondary" title="Ctrl / ⌘ + Enter" onClick={() => go(order[index+1]?.key ?? round.key)}>{index+1 < order.length ? <>Дальше <ChevronRight/></> : 'Готово'}</button>
        </div>
      </aside>}
    </div>
    {node && <Manage pack={pack} node={node} close={close} change={change} go={go}/>}
    {source && <Merge source={source} round={round} close={close} submit={keys => {
      try {
        const merged = produce(pack, draft => importThemes(draft,draft.rounds[ri],source,keys))
        change(draft => { draft.rounds[ri] = merged.rounds[ri]; draft.files = merged.files; draft.notices = merged.notices })
        close(); if (source.notices.length) setPanel('notice')
      } catch (e) {fail(e)}
    }}/>}
    {panel === 'new' && <Dialog title="Новый раунд" close={close}><div className="stack"><button className="primary" onClick={() => addRound(false)}>Обычный раунд</button><button className="secondary" onClick={() => addRound(true)}>Финал</button></div></Dialog>}
    {checking && <Dialog title={panel === 'export' ? 'Скачать пак' : 'Проверка пака'} close={close}>
      {!issues.length ? <p className="row ok"><Check/> Проблем не найдено</p> : <p>Замечаний: {issues.length}. Выберите строку, чтобы перейти к исправлению.</p>}
      <div className="issues">
        {pack.notices.map((message,i) => <p className="alert" key={i}>{message}</p>)}
        {issues.map(({level,key,message},i) => <button key={i} onClick={() => jump(key)}><small className={level === 'error' ? 'danger' : ''}>{level === 'sick' ? 'SICK' : level === 'error' ? 'Ошибка' : 'Предупреждение'} · {labels!.get(key)}</small>{message}</button>)}
      </div>
      {panel === 'export' && <><small>Копия в формате SIQ 5. Исходный файл останется без изменений.</small><button className="primary" onClick={download}><Download/>{issues.length ? 'Всё равно скачать .siq' : 'Скачать .siq'}</button></>}
    </Dialog>}
    {panel === 'notice' && <Dialog title="Особенности импорта" close={close}><div className="issues">{pack.notices.map((message,i) => <p key={i}>{message}</p>)}</div><button className="primary" onClick={close}>К редактору</button></Dialog>}
    {panel === 'error' && <Dialog title="Не удалось обработать пак" close={close}><p role="alert">{error}</p></Dialog>}
    {panel === 'loading' && <Dialog title="Обрабатываем пак…"><progress/></Dialog>}
    {(panel === 'leave' || panel === 'storage') && <Dialog title="Черновик не сохранён" close={close}><p>Проверьте свободное место и доступ к хранилищу браузера. Скачайте файл, чтобы не потерять изменения.</p><button className="primary" onClick={() => setPanel('export')}>Скачать копию</button>{panel === 'leave' ? <button className="danger" onClick={home}>Выйти без сохранения</button> : <button onClick={() => {close(); void flush()}}>Повторить сохранение</button>}</Dialog>}
  </main>
}
