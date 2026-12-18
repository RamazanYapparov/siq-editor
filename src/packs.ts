import { entry, freePath, isFinal, itemPath, question, uid, type Pack, type Question, type Round, type Theme } from './model'
import { resolveInfo } from './siq'

export function newTheme(size: number, step: number): Theme {
  return { ...entry(), name: '', questions: Array.from({length: size}, (_, i) => question((i + 1) * step)) }
}

export function newRound(number: number, final: boolean, themes = 0, questions = 5): Round {
  return {
    ...entry(), name: final ? 'Финал' : `Раунд ${number}`, type: final ? 'final' : '',
    themes: Array.from({length: themes}, () => newTheme(final ? 1 : questions, final ? 0 : number * 100)),
  }
}

export function newPack(name: string, author: string, rounds: number, themes: number, questions: number, finals: number): Pack {
  const pack: Pack = {
    ...entry(), id: uid(), name: name.trim() || 'Новый пак', files: {}, notices: [],
    rounds: Array.from({length: rounds}, (_, i) => newRound(i + 1, false, themes, questions)),
  }
  if (author.trim()) pack.info.authors.push(author.trim())
  if (finals) pack.rounds.push(newRound(rounds + 1, true, finals))
  return pack
}

export function examplePack() {
  const pack = newPack('Вокруг света', '', 1, 0, 0, 0)
  const [round] = pack.rounds
  function example(name: string, ...pairs: [string, string][]) {
    const theme = newTheme(pairs.length, 100)
    theme.name = name
    pairs.forEach(([text, answer], i) => {
      theme.questions[i].prompt.push({type:'text', value:text})
      theme.questions[i].right.push(answer)
    })
    round.themes.push(theme)
    return theme
  }
  example('Города', ['В каком городе находится Колизей?', 'Рим'], ['Этот город на Босфоре расположен сразу в двух частях света.', 'Стамбул'], ['Назовите столицу Новой Зеландии.', 'Веллингтон'], ['В каком городе Бразилии расположен театр «Амазонас»?', 'Манаус'])
  const choice = example('На карте', ['Какой океан самый большой?', 'A'], ['Какое море не имеет берегов?', 'Саргассово море'], ['Какой пролив разделяет Азию и Северную Америку?', 'Берингов пролив'], ['На каком острове находятся Гаити и Доминиканская Республика?', 'Эспаньола']).questions[0]
  choice.answerType = 'select'
  choice.options = ['Тихий', 'Атлантический', 'Индийский'].map((value, i) => ({label: 'ABC'[i], items: [{type: 'text', value}]}))
  example('Вкус путешествий', ['Из какой страны родом пицца маргарита?', 'Италия'], ['Из чего готовят японскую пасту мисо?', 'Соевые бобы'], ['В какой стране придумали суп том-ям?', 'Таиланд'], ['Название этого десерта в переводе с итальянского означает «вознеси меня».', 'Тирамису']).questions[2].type = 'stake'
  return pack
}

export function allEntries(pack: Pack) {
  return [pack, ...pack.rounds.flatMap(r => [r, ...r.themes.flatMap(t => [t, ...t.questions])])]
}

export function copyEntry<T extends Round | Theme | Question>(source: T): T {
  const copy = structuredClone(source)
  function renew(node: Round | Theme | Question) {
    node.key = uid()
    if ('themes' in node) node.themes.forEach(renew)
    if ('questions' in node) node.questions.forEach(renew)
  }
  renew(copy)
  return copy
}

function* items(theme: Theme) {
  for (const q of theme.questions) {
    yield* q.prompt
    yield* q.reveal
    for (const opt of q.options) yield* opt.items
  }
}

export function references(pack: Pack) {
  const paths = new Set<string>()
  for (const round of pack.rounds) for (const theme of round.themes) {
    for (const item of items(theme)) if (item.ref) paths.add(itemPath(item))
  }
  return paths
}

export function importThemes(pack: Pack, target: Round, source: Pack, chosen: Set<string>) {
  const renamed = new Map<string, string>()
  for (const round of source.rounds) for (const theme of round.themes) {
    if (!chosen.has(theme.key)) continue
    const copy = copyEntry(theme)
    for (const item of items(copy)) {
      if (!item.ref) continue
      const path = itemPath(item)
      if (!Object.hasOwn(source.files, path)) {
        if (Object.hasOwn(pack.files, path)) throw new Error(`В исходном паке нет файла ${path}. Подмена одноимённым файлом отменена.`)
        continue
      }
      if (!renamed.has(path)) {
        const next = freePath(pack.files, path)
        pack.files[next] = source.files[path]
        renamed.set(path, next.slice(next.indexOf('/') + 1))
      }
      item.value = renamed.get(path)!
    }
    if (!copy.info.authors.length) copy.info.authors = [...(round.info.authors.length ? round : source).info.authors]
    if (!copy.info.sources.length) copy.info.sources = [...(round.info.sources.length ? round : source).info.sources]
    for (const node of [copy, ...copy.questions]) node.info = resolveInfo(source, node.info)
    target.themes.push(copy)
  }
  for (const message of source.notices) {
    const notice = `${source.name}: ${message}`
    if (!pack.notices.includes(notice)) pack.notices.push(notice)
  }
}

export function nextPrice(round: Round, index: number, theme: Theme) {
  if (isFinal(round)) return 0
  const prices = theme.questions.map(q => q.price)
  return Math.max(0, ...prices) + (prices.find(price => price > 0) || (index + 1) * 100)
}
