import { directories, isFinal, isSimpleAnswer, itemPath, type Item, type Option, type Pack, type Question } from './model'

export type Issue = { level: 'error' | 'warning' | 'sick'; message: string; key: string }
type Report = (level: Issue['level'], message: string) => void

const filled = (value: string) => value.trim() !== ''
const hasContent = (item: Item) => item.type !== 'marker' && filled(item.value)
function answerSource(q: Question) {
  if (q.right.some(filled)) return 'key'
  if (isSimpleAnswer(q) && q.reveal.some(hasContent)) return 'reveal'
}
const text = (item: Item) => !item.type || item.type === 'text' || item.type === 'say'
const optionalContent = (q: Question) => q.type === 'secretNoQuestion' || q.answerType === 'client'
const int32 = (n: number) => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
const integer = (value: string) => /^[+-]?\d+$/.test(value.trim()) && int32(Number(value))

// Number('') and Number('0x1') would both accept invalid coordinates.
function decimal(value: string) {
  const n = Number(value)
  return Number.isFinite(n) && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) ? n : NaN
}

function point(value: string) {
  const parts = value.split(',', 4)
  if (parts.length !== 2 && parts.length !== 3) return
  const [x, y, ratio = 1] = parts.map(decimal)
  if (x >= 0 && x <= 1 && y >= 0 && y <= 1 && !Number.isNaN(ratio)) return { ratio }
}

function validDeviation(q: Question) {
  return !filled(q.deviation) || (q.answerType === 'number'
    ? integer(q.deviation) && Number(q.deviation) >= 0
    : decimal(q.deviation) >= 0)
}

function matches(option: Option, answer: string) {
  if (option.label === answer) return true
  const item = option.items[0]
  return option.items.length === 1 && !item.ref && text(item) && item.value === answer
}

export function status(q: Question): 'empty' | 'partial' | 'ready' {
  if (optionalContent(q)) return 'ready'
  const prompt = q.prompt.some(hasContent)
  if (!prompt) {
    return q.right.some(filled) || q.reveal.some(hasContent) || q.wrong.some(filled)
      || q.options.some(option => option.items.some(hasContent)) ? 'partial' : 'empty'
  }
  if (!answerSource(q)) return 'partial'
  if (q.answerType === 'select') {
    if (q.options.length < 2 || q.options.some(o => !filled(o.label) || !o.items.some(hasContent))
      || q.right.some(a => filled(a) && !q.options.some(o => matches(o, a)))) return 'partial'
  } else if (q.answerType === 'point') {
    const coordinates = point(q.right[0])
    const first = q.prompt.find(item => item.type === 'image')
    if (!coordinates || coordinates.ratio <= 0 || !first?.value.trim() || !validDeviation(q)) return 'partial'
  } else if (q.answerType === 'number' && (!integer(q.right[0]) || !validDeviation(q))) return 'partial'
  return 'ready'
}

// SICK matches each key to both the label and the exact displayed text, not just the first match.
function checkOptions(q: Question, report: Report) {
  if (q.options.length < 2) report('error', 'Добавьте хотя бы два варианта ответа.')
  const labels = new Set<string>()
  let supported = true
  for (const [i, option] of q.options.entries()) {
    const { label, items } = option
    if (!filled(label)) report('error', `Укажите обозначение варианта №${i + 1}.`)
    else if (labels.has(label)) report('error', `Обозначение «${label}» повторяется.`)
    labels.add(label)
    if (!items.some(hasContent)) report('error', `Заполните вариант №${i + 1}.`)
    if (items.length !== 1 || items[0].ref || !text(items[0])) supported = false
  }
  if (!supported) report('sick', 'SICK пропустит вопрос: в каждом варианте нужен один текстовый элемент.')
  let matched = false
  for (const answer of q.right) {
    if (!filled(answer)) continue
    let count = 0
    for (const option of q.options) if (matches(option, answer)) count++
    if (!count) report('error', `Ответ «${answer}» не совпадает ни с одним вариантом.`)
    else matched = true
    if (count > 1) report('sick', `SICK засчитает сразу несколько вариантов по ключу «${answer}».`)
  }
  if (supported && !matched && q.options.length) report('sick', 'SICK пропустит вопрос без верного варианта.')
  return supported && matched
}

// Return false only for media failures that exclude the question during SICK import.
function checkItems(items: Item[], files: Pack['files'], report: Report, section: string, displayed = true) {
  let accepted = true
  for (const item of items) {
    if (text(item)) {
      if (displayed && item.type === 'say') report('sick', 'SICK покажет реплику ведущего на экране.')
      continue
    }
    if (!Object.hasOwn(directories, item.type)) {
      if (displayed) report('sick', `SICK не поддерживает элемент «${item.type}».`)
      continue
    }
    const html = item.type === 'html'
    if (displayed && html) report('sick', 'SICK покажет адрес HTML вместо страницы.')
    if (!filled(item.value)) {
      report('error', `${section}: укажите файл или ссылку.`)
      if (!html) accepted = false
    } else if (item.ref) {
      const path = itemPath(item)
      if (!files[path]) {
        report('error', `${section}: нет файла «${path}».`)
        if (!html) accepted = false
      } else if (!files[path].size) report('error', `${section}: файл «${path}» пуст.`)
    } else {
      try {
        const url = new URL(item.value)
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          report('warning', `${section}: для загрузки с ${url.host} нужен интернет.`)
        } else {
          report('warning', `${section}: замените ссылку «${url.protocol}» на HTTPS или вложите файл.`)
          if (displayed && !html && !['ftp:', 'file:', 'jar:'].includes(url.protocol)) {
            report('sick', `SICK пропустит вопрос со ссылкой «${url.protocol}».`)
            accepted = false
          }
        }
      } catch {
        report('error', `${section}: неверная ссылка «${item.value}».`)
        if (!html) accepted = false
      }
    }
  }
  return accepted
}

function checkQuestion(q: Question, files: Pack['files'], final: boolean, report: Report) {
  const stake = q.type === 'stake' || q.type === 'auction'
  const supported = !q.type || q.type === 'simple' || q.type === 'forAll' || (final ? q.type === 'stakeAll' : stake)
  if (!supported) report('sick', `SICK пропустит вопрос типа «${q.type}»${final ? ' в финале' : ''}.`)
  else if (q.type === 'forAll' && !final) report('sick', 'В SICK вопрос для всех станет обычным.')
  if (q.secret) {
    const { min, max, step } = q.secret
    if (!int32(min) || !int32(max) || min > max) report('error', 'Проверьте границы цены кота в мешке.')
    if (!int32(step) || step < 0) report('error', 'Шаг цены должен быть целым и неотрицательным.')
  }

  const prompt = q.prompt.some(hasContent)
  const right = answerSource(q)
  if (!optionalContent(q) && q.price !== -1) {
    if (!prompt && !right) report('error', 'Заполните вопрос и правильный ответ.')
    else if (!prompt) report('error', 'Добавьте текст или медиа вопроса.')
    else if (!right) report('error', q.answerType === 'select' ? 'Отметьте верный вариант.' : 'Укажите правильный ответ.')
    else if (right === 'reveal') {
      report('sick', 'SICK 2.2.0 и некоторые более ранние версии пропустят вопрос без текстового ответа.')
      report('warning', 'Без текстового ответа автоматическая проверка в SIGame может засчитать любой ответ. Проверяйте вручную.')
    }
  }
  if (q.wrong.some(w => filled(w) && q.right.some(r => r.trim().toLowerCase() === w.trim().toLowerCase()))) {
    report('error', 'Один ответ отмечен и правильным, и неправильным.')
  }

  let accepted = checkItems(q.prompt, files, report, 'Вопрос') && supported && !!right && prompt
  let simple = true
  if (q.answerType === 'select') {
    simple = false
    accepted = checkOptions(q, report) && accepted
    for (const option of q.options) checkItems(option.items, files, report, `Вариант «${option.label}»`, false)
  } else if (q.answerType === 'point') {
    const first = q.prompt.find(item => item.type === 'image')
    const coordinates = point(q.right[0] ?? '')
    if (!first) report('error', 'Для ответа точкой добавьте изображение в вопрос.')
    else if (first !== q.prompt.at(-1)) report('warning', 'Для точки SICK берёт первую картинку, а SIQuester ждёт её в конце вопроса.')
    if (!coordinates) {
      if (right) {
        report('error', 'Укажите координаты от 0 до 1, например 0.3,0.7.')
        report('sick', 'SICK примет некорректную точку как текст.')
      }
    } else {
      simple = false
      if (coordinates.ratio <= 0) report('warning', 'SICK заменит неположительное соотношение сторон на 1.')
      if (!first) {
        accepted = false
        report('sick', 'SICK пропустит вопрос с точкой без изображения.')
      } else if (first.ref && files[itemPath(first)]?.size > 24 * 1024 * 1024) {
        report('sick', 'Изображение для точки в SICK должно быть не больше 24 МиБ.')
      } else if (!first.ref && !/^https?:/i.test(first.value)) {
        report('sick', 'Для точки SICK загружает изображения только по HTTP или HTTPS.')
      }
      if (q.right.length > 1) report('sick', 'SICK учтёт только первую точку.')
    }
    if (!validDeviation(q)) report('error', 'Для точки укажите неотрицательную погрешность, например 0.05.')
  } else if (q.answerType === 'number') {
    if (right && !integer(q.right[0])) report('error', 'Числовой ответ должен быть целым.')
    if (!validDeviation(q)) report('error', 'Для числа нужна целая неотрицательная погрешность.')
    report('sick', 'SICK примет число как текст, без учёта погрешности.')
  } else if (q.answerType && q.answerType !== 'text') {
    report('sick', `SICK не поддерживает тип ответа «${q.answerType}».`)
  }
  const reveal = checkItems(q.reveal, files, report, 'Показ ответа', simple)
  if (!simple && q.reveal.some(hasContent)) report('sick', 'SICK не покажет отдельный ответ для этого типа.')
  return accepted && (!simple || reveal)
}

export function validate(pack: Pack): Issue[] {
  const issues: Issue[] = []
  const error = (key: string, message: string) => issues.push({ level: 'error', message, key })
  if (!filled(pack.name)) error(pack.key, 'Назовите пакет.')
  if (!pack.rounds.length) error(pack.key, 'Добавьте раунд.')
  let playable = false
  for (const round of pack.rounds) {
    const final = isFinal(round)
    if (!filled(round.name)) error(round.key, 'Назовите раунд.')
    if (!round.themes.length) error(round.key, 'Добавьте тему в раунд.')
    for (const theme of round.themes) {
      const named = filled(theme.name)
      if (!named) {
        error(theme.key, 'Назовите тему.')
        if (final) issues.push({ key: theme.key, level: 'sick', message: 'SICK пропустит тему без названия в финале.' })
      }
      if (!theme.questions.length) error(theme.key, 'Добавьте вопрос в тему.')
      const prices = new Set<number>()
      for (const [index, q] of theme.questions.entries()) {
        const report: Report = (level, message) => issues.push({ level, message, key: q.key })
        if (q.price === -1) report('warning', 'Цена −1 означает пустую ячейку в SIGame.')
        else if (!int32(q.price) || q.price < 0) report('error', 'Укажите целую неотрицательную цену.')
        else if (!final) {
          if (!q.price) report('warning', 'У вопроса нулевая цена.')
          if (prices.has(q.price)) report('warning', `Цена ${q.price} уже есть в этой теме.`)
          prices.add(q.price)
        }
        // SICK takes the first final question before filtering unsupported questions.
        if (final && index > 0) report('sick', 'В финале SICK берёт только первый вопрос темы.')
        if (checkQuestion(q, pack.files, final, report) && (!final || (named && index === 0))) playable = true
      }
    }
  }
  if (!playable) issues.push({ key: pack.key, level: 'sick', message: 'SICK не откроет пакет без игровых вопросов.' })
  return issues
}
