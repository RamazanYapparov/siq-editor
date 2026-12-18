import { useEffect } from 'react'
import { Check, CircleAlert, Ellipsis, FileInput, Plus } from 'lucide-react'
import { isFinal, question, type Change, type Question, type Round } from './model'
import { newTheme, nextPrice } from './packs'
import { status } from './validation'

export function describe(q: Question) {
  const text = q.prompt.find(item => ['','text','say'].includes(item.type) && item.value.trim())
  if (text) return text.value
  return q.prompt.filter(item => item.value.trim()).map(item => ({image:'Изображение', video:'Видео', audio:'Аудио'}[item.type] || item.type)).join(' · ')
}

type Props = {
  round: Round; ri: number; active?: string; change: Change; go: (key: string) => void
  manage: (key: string) => void; merge: () => void
}
export default function Board({round, ri, active, change, go, manage, merge}: Props) {
  const final = isFinal(round)
  const size = Math.max(1, ...round.themes.map(t => t.questions.length))
  const total = round.themes.reduce((n,t) => n+t.questions.length,0)
  const done = round.themes.reduce((n,t) => t.questions.reduce((s,q) => s + Number(status(q) === 'ready'),n),0)
  useEffect(() => {
    const selected = active && document.getElementById(active)
    if (selected) selected.scrollIntoView({block:'nearest', inline:'nearest'})
  }, [active])
  function addTheme() {
    const theme = newTheme(final ? 1 : round.themes[0]?.questions.length ?? 5, final ? 0 : (ri+1)*100)
    change(draft => { draft.rounds[ri].themes.push(theme) })
    requestAnimationFrame(() => document.getElementById(theme.key)?.focus())
  }
  return <section className="board">
    <div className="boardHead row between">
      <div className="row grow"><h2 className="ellipsis">{round.name || 'Без названия'}</h2><button className="icon" aria-label="Настройки раунда" title="Настройки раунда" onClick={() => manage(round.key)}><Ellipsis/></button></div>
      <div className="row progress"><progress aria-label="Готовность раунда" value={done} max={total || 1}/>{done} из {total}</div>
    </div>
    <div className="scrollBoard">
      <div className="grid" style={{'--count': size} as React.CSSProperties}>
        {round.themes.map((theme, ti) => <div className="themeRow" key={theme.key}>
          <div className="themeName row">
            <input id={theme.key} aria-label={`Тема ${ti+1}`} placeholder={`Тема ${ti+1}`} value={theme.name} onChange={e => {
              const value = e.target.value
              change(draft => { draft.rounds[ri].themes[ti].name = value },theme.key)
            }}/>
            <button className="icon" title="Настройки темы" aria-label={`Настройки темы ${ti+1}`} onClick={() => manage(theme.key)}><Ellipsis/></button>
          </div>
          <div className="cells">
            {theme.questions.map(q => {
              const state = status(q)
              const label = state === 'ready' ? 'Готово' : state === 'partial' ? 'Не заполнено' : 'Пусто'
              const text = describe(q)
              return <button key={q.key} id={q.key} className={`cell ${state}`} title={`${label} · ${text || 'Добавить вопрос'}`} aria-pressed={active === q.key} onClick={() => go(q.key)}>
                <span className="row between"><b>{final ? 'Финал' : q.price}</b>{state === 'empty' ? <Plus/> : state === 'ready' ? <Check/> : <CircleAlert/>}</span>
                <span className="caption">{text || (state === 'empty' ? 'Добавить' : label)}</span>
              </button>
            })}
            {(!final || !theme.questions.length) && <button className="addQ icon" title="Добавить вопрос" aria-label={`Добавить вопрос в тему ${ti+1}`} onClick={() => {
              const next = question(nextPrice(round,ri,theme))
              change(draft => { draft.rounds[ri].themes[ti].questions.push(next) }); go(next.key)
            }}><Plus/></button>}
          </div>
        </div>)}
      </div>
      {!round.themes.length && <p className="muted">Добавьте первую тему или выберите темы из другого пака.</p>}
      <div className="row boardActions"><button className="row action" onClick={addTheme}><Plus/> Добавить тему</button><button className="row action" onClick={merge}><FileInput/> Импорт тем</button></div>
    </div>
  </section>
}
