import { useState } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import { isFinal, type Change, type Pack, type Question, type Round, type Theme } from './model'
import { allEntries, copyEntry } from './packs'
import { Dialog, plural } from './ui'

type Node = Round | Theme | Question
type Props = { pack: Pack; node: Pack | Node; change: Change; go: (key: string) => void; close: () => void }

function containers(pack: Pack, node: Node) {
  if ('themes' in node) return [{key: pack.key, label: pack.name, items: pack.rounds as Node[]}]
  if ('questions' in node) return pack.rounds.map(r => ({key: r.key, label:r.name, items:r.themes as Node[]}))
  return pack.rounds.flatMap(r => r.themes.map((t,i) => ({key: t.key, label:`${r.name} / ${t.name || 'Тема ' + (i+1)}`, items:t.questions as Node[]})))
}

function Location({node, pack, go, close, change}: Props & {node:Node}) {
  const parents = containers(pack,node)
  const source = parents.find(p => p.items.some(item => item.key === node.key))!
  const index = source.items.findIndex(item => item.key === node.key)
  const [parent, setParent] = useState(source.key)
  const [slot, setSlot] = useState(index)
  const [confirm, setConfirm] = useState(false)
  const dest = parents.find(p => p.key === parent)!
  const same = source.key === parent
  function operate(action: 'copy'|'move'|'remove') {
    const copy = action === 'copy' ? copyEntry(node) : null
    change(draft => {
      const groups = containers(draft,node)
      const src = groups.find(p => p.key === source.key)!
      const dst = groups.find(p => p.key === parent)!
      const moving = copy || src.items.splice(index,1)[0]
      if (action !== 'remove') dst.items.splice(copy && same && slot === index ? index + 1 : slot, 0, moving)
    })
    if (action === 'remove') close()
    else go(copy?.key ?? node.key)
  }
  if (confirm) return <div className="stack"><b>Удалить вместе со всем содержимым?</b><div className="row"><button className="secondary" onClick={() => setConfirm(false)}>Отмена</button><button className="secondary danger" onClick={() => operate('remove')}>Удалить</button></div></div>
  return <div className="stack">
    <div className="row location">
      {!('themes' in node) && <label className="field grow">{'questions' in node ? 'Раунд' : 'Тема'}<select value={parent} onChange={e => {
        const key = e.target.value
        setParent(key); setSlot(key === source.key ? index : parents.find(p => p.key === key)!.items.length)
      }}>{parents.map(p => <option key={p.key} value={p.key}>{p.label || 'Без названия'}</option>)}</select></label>}
      <label className="field">Позиция<select value={slot} onChange={e => setSlot(+e.target.value)}>{Array.from({length: dest.items.length + (same ? 0 : 1)}, (_,i) => <option key={i} value={i}>{i+1}</option>)}</select></label>
      <button className="secondary" disabled={same && slot === index} onClick={() => operate('move')}>Переместить</button>
    </div>
    <div className="row between"><button className="row action" onClick={() => operate('copy')}><Copy/> {same && slot === index ? 'Дублировать' : 'Копировать сюда'}</button><button className="row action danger" onClick={() => setConfirm(true)}><Trash2/> Удалить</button></div>
  </div>
}

export function Manage(props: Props) {
  const {node, change, close} = props
  const title = 'rounds' in node ? 'О паке' : 'themes' in node ? 'Раунд' : 'questions' in node ? 'Тема' : 'Вопрос'
  function edit(field: string, value: string) {
    change(draft => {
      const item = allEntries(draft).find(n => n.key === node.key)!
      if (field === 'name' && 'name' in item) item.name = value
      if (field === 'authors' || field === 'sources') item.info[field] = value ? value.split('\n') : []
      if (field === 'comments' || field === 'showmanComments') item.info[field] = value
    }, node.key + field)
  }
  return <Dialog title={title} close={close}>
    <div className="stack">
      {'name' in node && <label className="field">Название<input value={node.name} onChange={e => edit('name', e.target.value)}/></label>}
      {(['authors','sources','comments','showmanComments'] as const).map((key,i) => {
        const value = node.info[key]
        return <label key={key} className="field">{['Авторы','Источники','Комментарий','Заметки ведущему'][i]}<textarea rows={2} placeholder={i < 2 ? 'По одному на строку' : ''} value={Array.isArray(value) ? value.join('\n') : value} onChange={e => edit(key,e.target.value)}/></label>
      })}
      {!('rounds' in node) && <><hr/><Location {...props} node={node}/></>}
      <button className="primary" onClick={close}>Готово</button>
    </div>
  </Dialog>
}

export function Merge({source, round, close, submit}: {source:Pack; round:Round; close:()=>void; submit:(keys:Set<string>)=>void}) {
  const [selection, setSelection] = useState(new Set<string>())
  return <Dialog title="Импорт тем" close={close}>
    <p>Из «{source.name}» в «{round.name}». Вложения будут скопированы вместе с темами.</p>
    {isFinal(round) && <p className="alert">В финале SICK играет только первый вопрос каждой темы.</p>}
    {source.rounds.map(r => <section className="selection" key={r.key}><h3>{r.name}</h3>{r.themes.map((theme,i) => <label className="row" key={theme.key}>
      <input type="checkbox" checked={selection.has(theme.key)} onChange={e => {
        const next = new Set(selection)
        if (e.target.checked) next.add(theme.key); else next.delete(theme.key)
        setSelection(next)
      }}/><span className="grow">{theme.name || `Тема ${i+1}`}</span><small>{plural(theme.questions.length,'вопрос','вопроса','вопросов')}</small>
    </label>)}</section>)}
    <button className="primary" disabled={!selection.size} onClick={() => submit(selection)}>Импортировать ({selection.size})</button>
  </Dialog>
}
