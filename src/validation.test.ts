import { describe, expect, it } from 'vitest'
import { entry, question, type Pack, type Question } from './model'
import { status, validate } from './validation'

const map = { type: 'image', value: 'Карта + 1.png', ref: true }
const options = [
  { label: 'А', items: [{ type: 'text', value: 'Тула' }] },
  { label: 'Б', items: [{ type: '', value: 'Москва' }] },
]

function packWith(...questions: Question[]): Pack {
  const theme = { ...entry(), name: 'Города', questions }
  const round = { ...entry(), name: 'Первый', type: '', themes: [theme] }
  return { ...entry(), id: 'quiz', name: 'География', rounds: [round], files: {}, notices: [] }
}

function city(changes: Partial<Question> = {}): Question {
  return { ...question(100), prompt: [{ type: 'text', value: 'Столица России?' }], right: ['Москва'], ...changes }
}

describe('Готовность и переход к ошибкам', () => {
  it('отличает пустые поля от начатого вопроса и принимает медиа без текста', () => {
    const q = city({ prompt: [{ type: 'text', value: ' \n ' }], right: [' '] })
    expect(status(q)).toBe('empty')
    q.prompt.push(map)
    expect(status(q)).toBe('partial')
    q.right.push('Москва')
    expect(status(q)).toBe('ready')
  })

  it.each(['image', 'audio', 'video', 'text'])('принимает %s вместо текстового ключа и предупреждает о совместимости', type => {
    const q = city({ right: [' '], reveal: [{ type, value: type === 'text' ? 'Москва' : 'https://example.org/media' }] })
    const pack = packWith(q)
    expect(status(q)).toBe('ready')
    const issues = validate(pack)
    expect(issues.some(i => i.level === 'error' || i.key === pack.key)).toBe(false)
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'sick', message: expect.stringContaining('2.2.0') }))
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'warning', message: expect.stringContaining('SIGame') }))
    q.prompt = []
    expect(status(q)).toBe('partial')
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: q.key, level: 'error', message: expect.stringContaining('вопроса') }))
  })

  it('не засчитывает пустой показ или маркер и проверяет файл единственного ответа', () => {
    const q = city({ right: [], reveal: [{ type: 'text', value: ' ' }, { type: 'marker', value: 'marker' }] })
    const pack = packWith(q)
    expect(status(q)).toBe('partial')
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: q.key, level: 'error' }))
    q.reveal = [map]
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
    pack.files['Images/Карта + 1.png'] = new Blob(['map'])
    expect(status(q)).toBe('ready')
    expect(validate(pack).some(i => i.level === 'error' || i.key === pack.key)).toBe(false)
    q.right = ['Москва']
    expect(validate(pack)).toEqual([])
  })

  it.each(['select', 'point', 'number'])('не заменяет ключ %s картинкой ответа', answerType => {
    const q = city({ answerType, right: [], options, prompt: [map], reveal: [map] })
    const pack = packWith(q)
    pack.files['Images/Карта + 1.png'] = new Blob(['map'])
    expect(status(q)).toBe('partial')
    const issues = validate(pack)
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'error' }))
    expect(issues).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
  })

  it('привязывает ошибки к владельцу, повтор цены — ко второму вопросу в той же теме', () => {
    const a = city()
    const b = city({ wrong: [' москва '] })
    const pack = packWith(a, b)
    const round = pack.rounds[0]
    const theme = round.themes[0]
    pack.name = ''
    round.name = '\n'
    theme.name = ' '
    round.themes.push({ ...entry(), name: 'Другая', questions: [city()] })
    const issues = validate(pack)
    expect(issues.filter(i => i.level === 'error').map(i => i.key)).toEqual([pack.key, round.key, theme.key, b.key])
    expect(issues.filter(i => i.level === 'warning')).toEqual([
      expect.objectContaining({ key: b.key, message: expect.stringContaining('100') }),
    ])
  })

  it('не требует вопроса и ответа для кота с выдачей цены сразу', () => {
    const q = { ...question(200), type: 'secretNoQuestion', secret: { min: 0, max: 0, step: 0, self: false, theme: '' } }
    expect(status(q)).toBe('ready')
    const issues = validate(packWith(q))
    expect(issues.some(i => i.level === 'error')).toBe(false)
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'sick' }))
  })
})

describe('Отбор вопросов в SICK', () => {
  it.each(['themeList', 'final'])('не подменяет исключённый первый вопрос вторым в %s', type => {
    const a = city({ type: 'stake', price: 0 })
    const b = city({ type: 'stakeAll', price: 0 })
    const pack = packWith(a, b)
    pack.rounds[0].type = type
    const issues = validate(pack)
    expect(issues.filter(i => i.level === 'sick').map(i => i.key)).toEqual([a.key, b.key, pack.key])
    expect(issues.some(i => i.level === 'warning')).toBe(false)
    pack.rounds[0].themes[0].questions.shift()
    expect(validate(pack)).toEqual([])
    pack.rounds[0].themes[0].name = '  '
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
  })

  it('отличает изменение механики от исключения вопроса в обычном раунде', () => {
    const all = city({ type: 'forAll' })
    const pack = packWith(all, city({ type: 'stakeAll', price: 200 }), city({ type: 'noRisk', price: 300 }))
    expect(validate(pack)).not.toContainEqual(expect.objectContaining({ key: pack.key }))
    pack.rounds[0].themes[0].questions.shift()
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
  })

  it('проверяет точные пути, в том числе в показе ответа, но SICK игнорирует показ для выбора', () => {
    const q = city({ reveal: [map] })
    const pack = packWith(q)
    pack.files['Audio/Карта + 1.png'] = new Blob(['audio'])
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
    Object.assign(q, { answerType: 'select', options })
    const issues = validate(pack)
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'error', message: expect.stringContaining('Images/Карта + 1.png') }))
    expect(issues).not.toContainEqual(expect.objectContaining({ key: pack.key }))
    pack.files['Images/Карта + 1.png'] = new Blob(['map'])
    expect(validate(pack)).toEqual([expect.objectContaining({ key: q.key, level: 'sick', message: expect.stringContaining('не покажет') })])
  })
})

describe('Способы ответа', () => {
  it('проверяет точное совпадение обозначения или текста и предупреждает о неоднозначном ключе', () => {
    const q = city({ answerType: 'select', options, right: ['А', 'Москва'] })
    expect(validate(packWith(q))).toEqual([])
    q.right = ['москва']
    expect(status(q)).toBe('partial')
    expect(validate(packWith(q))).toContainEqual(expect.objectContaining({ level: 'error', key: q.key }))
    q.options = [options[0], { label: 'Тула', items: options[1].items }]
    q.right = ['Тула']
    expect(validate(packWith(q))).toEqual([expect.objectContaining({ level: 'sick', key: q.key, message: expect.stringContaining('несколько') })])
  })

  it('отклоняет в SICK даже неверный вариант с несколькими элементами или картинкой', () => {
    const q = city({ answerType: 'select', options: [options[1], { label: 'А', items: [map] }] })
    const pack = packWith(q)
    const issues = validate(pack)
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'error', message: expect.stringContaining(map.value) }))
    expect(issues).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
    q.options[1].items = [...options[0].items, ...options[1].items]
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
  })

  it('берёт первую точку на изображении условия, а не на изображении ответа', () => {
    const q = city({ answerType: 'point', right: ['0, 1, 1.5'], deviation: '0.05', reveal: [map] })
    const pack = packWith(q)
    pack.files['Images/Карта + 1.png'] = new Blob(['image'])
    expect(status(q)).toBe('partial')
    expect(validate(pack)).toContainEqual(expect.objectContaining({ key: pack.key, level: 'sick' }))
    q.prompt.push(map)
    q.reveal = []
    expect(status(q)).toBe('ready')
    expect(validate(pack)).toEqual([])
    q.deviation = '-0.01'
    expect(validate(pack)).toContainEqual(expect.objectContaining({ level: 'error', key: q.key }))
  })

  it.each([',0', '1.2,0', '0,NaN', '0,1,', '0,1,1,2'])('не заменяет неверную точку «%s» следующей, SICK читает её как текст', raw => {
    const q = city({ answerType: 'point', right: [raw, '0,1'], prompt: [map] })
    const pack = packWith(q)
    pack.files['Images/Карта + 1.png'] = new Blob(['image'])
    expect(status(q)).toBe('partial')
    const issues = validate(pack)
    expect(issues).toContainEqual(expect.objectContaining({ key: q.key, level: 'sick', message: expect.stringContaining('как текст') }))
    expect(issues).not.toContainEqual(expect.objectContaining({ key: pack.key }))
  })

  it('принимает отрицательное целое число, но не дробную погрешность', () => {
    const q = city({ answerType: 'number', right: ['-15'], deviation: '2' })
    expect(validate(packWith(q))).toEqual([expect.objectContaining({ key: q.key, level: 'sick' })])
    q.deviation = '0.5'
    expect(status(q)).toBe('partial')
    expect(validate(packWith(q))).toContainEqual(expect.objectContaining({ key: q.key, level: 'error' }))
  })
})
