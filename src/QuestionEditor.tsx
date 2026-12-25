import { useState } from 'react'
import { ChevronRight, Eye, Plus, X } from 'lucide-react'
import { isSimpleAnswer, type Option, type Question } from './model'
import { ContentEditor, isText, Media, type QuestionFields } from './QuestionMedia'
import { Dialog } from './ui'
import './question.css'

const secrets = ['secret', 'secretPublicPrice', 'secretNoQuestion']
const games: Record<string, string> = {
  noRisk: 'Без риска', stakeAll: 'Ставки всех', secret: 'Секрет',
  secretPublicPrice: 'Секрет с открытой ценой', secretNoQuestion: 'Секрет без вопроса', forAll: 'Для всех',
}
const importedTypes: Record<string, string> = { simple: 'Обычный', withButton: 'С кнопкой', forYourself: 'Для себя' }

type Fields = Pick<QuestionFields, 'q' | 'onEdit'>

function Mechanics({ q, final, onEdit }: Fields & { final: boolean }) {
  const secret = secrets.includes(q.type)
  const secretFields = q.secret ?? { theme: '', min: 0, max: 0, step: 0, self: false }
  function setSecret(values: Partial<typeof secretFields>, group?: string) {
    onEdit(draft => { draft.secret = { ...secretFields, ...values } }, group)
  }

  return <>
    <label className="field">Цена
      <input type="number" min={0} step={1} value={q.price} onChange={e => {
        const price = Math.trunc(Number(e.target.value))
        onEdit(draft => { draft.price = price }, 'price')
      }} />
    </label>
    <label className="field">Розыгрыш
      <select value={q.type} onChange={e => {
        const type = e.target.value
        onEdit(draft => {
          draft.type = type
          if (secrets.includes(type)) draft.secret ??= secretFields
          else delete draft.secret
        })
      }}>
        <option value="">{final ? 'Финальный' : 'Обычный'}</option>
        {!final && <option value="stake">Аукцион</option>}
        {final && <option value="stakeAll">Ставки всех</option>}
        <optgroup label="Дополнительно · SIGame">
          {final && <option value="stake">Аукцион</option>}
          {Object.entries(games).map(([type, label]) => !(final && type === 'stakeAll') && <option key={type} value={type}>{label}</option>)}
        </optgroup>
        {q.type && q.type !== 'stake' && !Object.hasOwn(games, q.type) &&
          <option value={q.type}>{Object.hasOwn(importedTypes, q.type) ? importedTypes[q.type] : q.type}</option>}
      </select>
    </label>
    {secret && <div className="qe-secret stack">
      <label className="field">Тема секрета
        <input value={secretFields.theme} onChange={e => setSecret({ theme: e.target.value }, 'secret.theme')} />
      </label>
      <div className="qe-prices">
        {(['min', 'max', 'step'] as const).map(key => <label key={key} className="field">
          {{ min: 'От', max: 'До', step: 'Шаг' }[key]}
          <input type="number" min={0} step={1} value={secretFields[key]}
            onChange={e => setSecret({ [key]: Math.trunc(Number(e.target.value)) }, `secret.${key}`)} />
        </label>)}
      </div>
      <small className="muted">Нули — минимум или максимум раунда. Для фиксированной цены укажите одинаковые границы.</small>
      <label className="row"><input type="checkbox" checked={secretFields.self} onChange={e => setSecret({ self: e.target.checked })} />Можно оставить себе</label>
    </div>}
  </>
}

function TextAnswers({ q, onEdit, field }: Fields & { field: 'right' | 'wrong' }) {
  const answers = q[field]
  const right = field === 'right'
  const label = right ? 'Правильный ответ' : 'Неверный ответ'
  const placeholder = right ? 'Что засчитать' : 'Что не засчитывать'
  const firstPlaceholder = right && isSimpleAnswer(q)
    ? q.reveal.some(item => item.value.trim()) ? 'Текст ответа необязателен' : 'Введите ответ или перетащите файл'
    : placeholder
  return <div className="qe-list">
    {(answers.length ? answers : ['']).map((answer, i) => <div className="row" key={i}>
      <input aria-label={i ? `${label} ${i + 1}` : label} placeholder={i ? placeholder : firstPlaceholder}
        value={answer} onChange={e => {
          const text = e.target.value
          onEdit(draft => {
            if (!text && answers.length === 1) draft[field].pop()
            else draft[field][i] = text
          }, `${field}.${i}`)
        }} />
      {(answers.length > 1 || (!right && answers.length > 0)) && <button type="button" className="icon danger" title="Удалить ответ"
        onClick={() => onEdit(draft => { draft[field].splice(i, 1) })}><X size={16} /></button>}
    </div>)}
    <div className="row qe-links">
      <button type="button" onClick={() => onEdit(draft => {
        if (!draft[field].length) draft[field].push('')
        draft[field].push('')
      })}><Plus size={15} />{right ? 'Ещё правильный ответ' : 'Ещё неверный ответ'}</button>
    </div>
  </div>
}

function addOption(options: Option[], value = '') {
  let index = options.length
  let label: string
  do {
    label = index < 26 ? String.fromCharCode(65 + index) : `A${index - 25}`
    index++
  } while (options.some(option => option.label === label))
  options.push({ label, items: [{ type: 'text', value }] })
}

// Older packs sometimes use the option text instead of its label in <right>.
function answerLabels(q: Question) {
  return q.right.map(answer => {
    if (q.options.some(option => option.label === answer)) return answer
    const match = q.options.find(({ items }) => items.length === 1 && isText(items[0]) && items[0].value === answer)
    return match?.label ?? answer
  })
}

function Choices({ q, onEdit, files }: QuestionFields) {
  const labels = answerLabels(q)
  return <div className="qe-list">
    <small className="muted">Отметьте все правильные варианты.</small>
    {labels.map((label, i) => !q.options.some(o => o.label === label) && <div className="row" key={i}>
      <small className="danger">Нет варианта для ответа «{label}».</small>
      <button type="button" className="icon danger" title="Удалить ответ"
        onClick={() => onEdit(draft => { draft.right.splice(i, 1) })}><X size={16} /></button>
    </div>)}
    {q.options.map(({ label, items }, index) => <div key={index} className="row qe-choice">
      <label className="row"><input type="checkbox" aria-label={`Правильный вариант ${label}`} checked={labels.includes(label)}
        onChange={e => {
          const checked = e.target.checked
          onEdit(draft => { draft.right = checked ? [...labels, label] : labels.filter(l => l !== label) })
        }} />{label}</label>
      <div className="qe-list">
        {(items.length ? items : [{ type: 'text', value: '' }]).map((item, i) => isText(item)
          ? <input key={i} aria-label={`Вариант ${label}`} placeholder={`Вариант ${label}`} value={item.value}
              onChange={e => {
                const value = e.target.value
                onEdit(draft => {
                  if (labels.some((l, n) => l !== q.right[n])) draft.right = labels
                  const content = draft.options[index].items
                  if (!content.length) content.push({ type: 'text', value })
                  else content[i].value = value
                }, `option.${index}.${i}`)
              }} />
          : <Media key={i} files={files} item={item} />)}
      </div>
      <button type="button" className="icon danger" title={`Удалить вариант ${label}`} onClick={() => onEdit(draft => {
        draft.options.splice(index, 1)
        draft.right = labels.filter(l => l !== label)
      })}><X size={16} /></button>
    </div>)}
    <div className="row qe-links"><button type="button" onClick={() => onEdit(draft => { addOption(draft.options) })}><Plus size={15} />Добавить вариант</button></div>
  </div>
}

function setAnswerType(draft: Question, type: string) {
  if (draft.answerType === 'select') {
    draft.right = answerLabels(draft).map(label => {
      const item = draft.options.find(o => o.label === label)?.items.find(isText)
      return item?.value ?? label
    })
    draft.options = []
  }
  if (type === 'select') {
    for (const answer of draft.right) addOption(draft.options, answer)
    const count = Math.max(1, draft.right.length)
    while (draft.options.length < Math.max(4, count + 1)) addOption(draft.options)
    draft.right = draft.options.slice(0, count).map(o => o.label)
  }
  draft.deviation = type === 'number' ? '0' : type === 'point' ? '0.05' : ''
  draft.answerType = type
}

function Answers(props: QuestionFields) {
  const { q, onEdit } = props
  const point = q.answerType === 'point'
  const numeric = q.answerType === 'number'
  return <div className="qe-answer">
    <div className="row qe-answer-head">
      <strong>{q.answerType === 'select' ? 'Варианты ответа' : 'Правильный ответ'}</strong>
      <select aria-label="Тип ответа" value={q.answerType} onChange={e => {
        const type = e.target.value
        onEdit(draft => { setAnswerType(draft, type) })
      }}>
        <option value="">Обычный</option>
        <option value="select">Выбор</option>
        <option value="point">Точка</option>
        <optgroup label="Дополнительно · SIGame"><option value="number">Число</option></optgroup>
        {!['', 'point', 'number', 'select'].includes(q.answerType) && <option value={q.answerType}>{q.answerType}</option>}
      </select>
    </div>
    {q.answerType === 'select' ? <Choices {...props} /> : point || numeric ? <div className="qe-pair">
      {point ? <small className="muted">{q.prompt.some(item => item.type === 'image')
        ? 'Отметьте точку на первой картинке. Допуск — доля её короткой стороны.'
        : 'Прикрепите изображение к вопросу и отметьте точку.'}</small>
        : <label className="field">Целое число<input aria-label="Правильное число" inputMode="numeric" value={q.right[0] ?? ''}
            onChange={e => {
              const text = e.target.value
              onEdit(draft => { draft.right[0] = text }, 'number')
            }} /></label>}
      <label className="field">Допуск
        <input type="number" min={0} step={point ? 0.01 : 1} placeholder="0" value={q.deviation}
          onChange={e => {
            const value = e.target.value
            onEdit(draft => { draft.deviation = value }, 'deviation')
          }} />
      </label>
    </div> : isSimpleAnswer(q) ? <ContentEditor {...props} field="reveal">
      <TextAnswers {...props} field="right" />
    </ContentEditor> : <TextAnswers {...props} field="right" />}
  </div>
}

type PreviewProps = Pick<QuestionFields, 'q' | 'files'>

function Preview(props: PreviewProps) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="secondary qe-preview-button" title="Предпросмотр" aria-label="Предпросмотр"
      onClick={() => setOpen(true)}><Eye size={17} /><span>Просмотр</span></button>
    {open && <Player {...props} close={() => setOpen(false)} />}
  </>
}

function Player({ q, files, close }: PreviewProps & { close: () => void }) {
  const [answer, setAnswer] = useState(false)
  const reveal = answer && q.reveal.some(item => item.value.trim())
  const point = answer && !reveal && q.answerType === 'point'
  const target = point ? q.prompt.find(item => item.type === 'image') : undefined
  const labels = q.answerType === 'select' ? answerLabels(q) : []
  const bonus = q.type === 'secretNoQuestion'
  const items = reveal ? q.reveal : !answer ? q.prompt : target ? [target] : []

  const title = bonus ? 'Секрет без вопроса' : answer ? 'Ответ' : 'Вопрос'
  return <Dialog title={`${title} · ${q.price}`} close={close}>
    <div className="stack">
      <div className="qe-stage stack" key={title}>
        {bonus ? <div className="qe-copy">{q.secret?.theme || 'Секрет'}<br />Игрок получает очки без ответа на вопрос.</div> : <>
            {reveal && isSimpleAnswer(q) && q.right.map((value, i) => value.trim() && <div className="qe-copy" key={i}>{value}</div>)}
            {items.map((item, i) => <Media key={i} files={files} item={item} target={point ? { q } : undefined} />)}
            {!answer && !items.length && <span className="muted">Вопрос пока пуст</span>}
            {!reveal && q.answerType === 'select' && q.options.map(({ label, items }, i) => (!answer || labels.includes(label)) &&
              <div key={i} className="row qe-preview-option"><b>{label}</b><div className="qe-list">{items.map((item, n) => <Media key={n} files={files} item={item} />)}</div></div>)}
            {answer && !reveal && !point && q.answerType !== 'select' && <div className="qe-copy">{q.right[0]}</div>}
            {answer && !reveal && (!q.right[0] || (point && !target)) && <span className="muted">Ответ не указан</span>}
        </>}
      </div>
      {!bonus && <button type="button" className="primary" onClick={() => setAnswer(!answer)}>
        {answer ? 'Вернуться к вопросу' : 'Показать ответ'}
      </button>}
    </div>
  </Dialog>
}

export default function QuestionEditor(props: QuestionFields & { final: boolean }) {
  const { q } = props
  return <div className="qe stack" key={q.key}>
    <div className="qe-top">
      <Mechanics {...props} />
      <Preview {...props} />
    </div>
    {q.type === 'secretNoQuestion'
      ? <small className="muted">Игрок получает очки без розыгрыша. Текст и ответы не используются.</small>
      : <>
          <div className="field">
            <strong>Вопрос</strong>
            <ContentEditor {...props} field="prompt" />
          </div>
          <Answers {...props} />
          <div className="qe-more">
            <details open={q.wrong.length > 0}>
              <summary><ChevronRight size={16} />Неверные ответы</summary>
              <TextAnswers {...props} field="wrong" />
            </details>
            {!isSimpleAnswer(q) && <details open={q.reveal.length > 0}>
              <summary><ChevronRight size={16} />Показ ответа</summary>
              <small className="muted">Здесь можно добавить пояснение или медиа для показа в SIGame.</small>
              <ContentEditor {...props} field="reveal" />
            </details>}
          </div>
        </>}
  </div>
}
