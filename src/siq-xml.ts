import { directories, uid, type Entry, type Info, type Item, type Option, type Pack, type Question } from './model'

const namespace = 'https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd'
const secrets = ['secret', 'secretPublicPrice', 'secretNoQuestion']
const factory = document.implementation.createDocument(namespace, '')
const serializer = new XMLSerializer()
const parser = new DOMParser()

export function parseXml(bytes: Uint8Array, expected: string) {
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8'
  let source: string
  try {
    source = new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    throw new Error('Повреждён XML или неизвестная кодировка текста. Поддерживаются UTF-8 и UTF-16.')
  }
  if (/<!DOCTYPE/i.test(source)) throw new Error('Объявления DOCTYPE в файлах SIQ запрещены.')
  const root = parser.parseFromString(source, 'application/xml').documentElement
  if (root.localName !== expected || root.getElementsByTagName('parsererror').length) {
    throw new Error(`Некорректный XML: ожидался элемент <${expected}>.`)
  }
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  let depth = 0
  let count = 1
  while (true) {
    if (walker.firstChild()) depth++
    else {
      while (!walker.nextSibling()) {
        if (!walker.parentNode()) return root
        depth--
      }
    }
    if (depth > 100 || ++count > 200000) throw new Error('Слишком сложная структура XML.')
  }
}

export function xml(root: Element) {
  const text = serializer.serializeToString(root)
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(text)) throw new Error('В тексте есть недопустимые для XML символы.')
  return '<?xml version="1.0" encoding="utf-8"?>' + text
}

// Promote old SIQ namespaces only. Keep extension elements and attributes in their own namespaces.
function upgradeNamespace(root: Element) {
  const doc = document.implementation.createDocument(namespace, 'package')
  function copy(source: Element, target: Element) {
    for (const attr of source.attributes) {
      if (attr.name !== 'xmlns') target.setAttributeNS(attr.namespaceURI, attr.name, attr.value)
    }
    for (const node of source.childNodes) {
      if (node instanceof Element && node.namespaceURI === root.namespaceURI) {
        const child = doc.createElementNS(namespace, node.localName)
        copy(node, child)
        target.append(child)
      } else target.append(doc.importNode(node, true))
    }
  }
  copy(root, doc.documentElement)
  return doc.documentElement
}

function children(parent: Element | undefined, tag: string): Element[] {
  return parent ? Array.from(parent.children).filter(node => node.localName === tag && node.namespaceURI === parent.namespaceURI) : []
}

function find(parent: Element | undefined, tag: string, name?: string): Element | undefined {
  if (!parent) return
  for (const node of parent.children) {
    if (node.localName === tag && node.namespaceURI === parent.namespaceURI && (name === undefined || node.getAttribute('name') === name)) return node
  }
}

function ensure(parent: Element, tag: string, name?: string) {
  const existing = find(parent, tag, name)
  if (existing) return existing
  const node = parent.ownerDocument.createElementNS(namespace, tag)
  if (name !== undefined) node.setAttribute('name', name)
  parent.append(node)
  return node
}

function attr(node: Element | undefined, name: string) {
  return node?.getAttribute(name) ?? ''
}

function optional(node: Element, name: string, value: string) {
  if (value) node.setAttribute(name, value)
  else node.removeAttribute(name)
}

function text(node?: Element): string {
  if (!node) return ''
  if (!node.childElementCount) return node.textContent ?? ''
  return Array.from(node.childNodes).map(n => n.nodeType === Node.TEXT_NODE || n.nodeType === Node.CDATA_SECTION_NODE ? n.nodeValue : '').join('')
}

function setText(node: Element, value: string) {
  if (text(node) === value) return
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) child.remove()
  }
  if (value) node.prepend(value)
}

function integer(value: string) {
  const result = Number(value)
  if (!Number.isInteger(result) || result < -2147483648 || result > 2147483647) throw new Error(`Недопустимое целое число: «${value}».`)
  return result
}

// Each model node owns its XML shell. Taking lists out before serializing avoids duplicating
// subtrees in parent records and keeps extension data attached through reordering and copying.
function take<T>(parent: Element | undefined, tag: string, read: (child: Element) => T) {
  return children(parent, tag).map(node => {
    node.remove()
    return read(node)
  })
}

function readEntry(node: Element): Entry {
  const info = find(node, 'info')
  return {
    key: uid(), raw: serializer.serializeToString(node),
    info: {
      authors: children(find(info, 'authors'), 'author').map(text),
      sources: children(find(info, 'sources'), 'source').map(text),
      comments: text(find(info, 'comments')), showmanComments: text(find(info, 'showmanComments')),
    },
  }
}

function readItem(node: Element, files: Pack['files']): Item {
  let type = attr(node, 'type') || 'text'
  if (type === 'voice') type = 'audio'
  if (type === 'text' && attr(node, 'placement') === 'replic') type = 'say'
  let value = text(node)
  let ref = attr(node, 'isRef').toLowerCase() === 'true'
  if (Object.hasOwn(directories, type)) {
    const prefix = directories[type] + '/'
    if (value.startsWith('@') && !(ref && Object.hasOwn(files, prefix + value))) {
      value = value.slice(1)
      ref = true
    }
    if (ref && !Object.hasOwn(files, prefix + value) && /%[\da-f]{2}/i.test(value)) {
      try {
        const decoded = decodeURIComponent(value)
        if (Object.hasOwn(files, prefix + decoded)) value = decoded
      } catch (error) {
        if (!(error instanceof URIError)) throw error // '%' is legal in literal file names.
      }
    }
  }
  node.removeAttribute('type')
  node.removeAttribute('isRef')
  setText(node, '')
  const raw = node.hasAttributes() || node.hasChildNodes() ? serializer.serializeToString(node) : undefined
  return { type, value, ref, raw }
}

function fromAtom(atom: Element, files: Pack['files']) {
  const item = atom.ownerDocument.createElementNS(namespace, 'item')
  for (const attr of atom.attributes) if (attr.name !== 'time') item.setAttributeNS(attr.namespaceURI, attr.name, attr.value)
  while (atom.firstChild) item.append(atom.firstChild)
  const seconds = Number(attr(atom, 'time'))
  if (seconds === -1) item.setAttribute('waitForFinish', 'False')
  else if (seconds > 0 && Number.isFinite(seconds)) {
    const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    const fraction = (seconds % 1).toFixed(7).slice(1).replace(/\.?0+$/, '')
    item.setAttribute('duration', time.map(n => String(n).padStart(2, '0')).join(':') + fraction)
  }
  return readItem(item, files)
}

function legacyPrice(cost: string) {
  const range = /^\[(\d+);(\d+)\](?:\/(\d+))?$/.exec(cost)
  if (range) {
    const min = integer(range[1]), max = integer(range[2])
    return { min, max, step: range[3] ? integer(range[3]) : max - min }
  }
  if (cost && !/^-?\d+$/.test(cost)) return
  const price = integer(cost)
  return { min: price, max: price, step: 0 }
}

function readQuestion(node: Element, files: Pack['files'], notices: Set<string>): Question {
  const oldType = find(node, 'type')
  const scenario = find(node, 'scenario')
  let type = attr(node, 'type') || attr(oldType, 'name')
  const legacy = oldType || scenario || ['auction', 'sponsored', 'cat', 'bagcat'].includes(type)
  if (legacy) notices.add('Старые типы и сценарии вопросов преобразованы в SIQ 5. Проверьте показ вопросов и ответов.')
  const params = ensure(node, 'params')
  const param = (name: string) => find(params, 'param', name)
  const old = (name: string) => text(find(oldType, 'param', name) ?? param(name))
  let secret: Question['secret']
  if (type === 'cat' || type === 'bagcat') {
    const knows = type === 'bagcat' ? old('knows') : ''
    const price = legacyPrice(old('cost').trim())
    if (!price) notices.add('Не удалось определить цену кота в мешке. Исходный параметр cost сохранён, проверьте стоимость.')
    secret = {
      theme: old('theme'), self: type === 'bagcat' && old('self').toLowerCase() === 'true',
      ...price ?? { min: 0, max: 0, step: 0 },
    }
    type = knows === 'never' ? 'secretNoQuestion' : knows === 'before' ? 'secretPublicPrice' : 'secret'
    for (const name of ['knows', 'self', 'theme']) find(oldType, 'param', name)?.remove()
    if (price) find(oldType, 'param', 'cost')?.remove()
  } else if (secrets.includes(type)) {
    const price = find(param('price'), 'numberSet')
    secret = {
      theme: text(param('theme')), self: text(param('selectionMode')) === 'any',
      min: integer(attr(price, 'minimum')), max: integer(attr(price, 'maximum')), step: integer(attr(price, 'step')),
    }
  } else if (type === 'auction') type = 'stake'
  else if (type === 'sponsored') type = 'noRisk'
  else if (type === 'simple' && legacy) type = ''
  for (const extra of children(oldType, 'param')) if (!param(attr(extra, 'name'))) params.append(extra)
  oldType?.remove()

  const items = (container?: Element) => take(container, 'item', item => readItem(item, files))
  const prompt = items(param('question'))
  const reveal = items(param('answer'))
  if (scenario && !param('question')) {
    let part = prompt
    for (const atom of children(scenario, 'atom')) {
      if (attr(atom, 'type') === 'marker') part = reveal
      else part.push(fromAtom(atom, files))
      atom.remove()
    }
    if (!scenario.hasAttributes() && !scenario.childElementCount) scenario.remove()
  }
  const options = take(param('answerOptions'), 'param', option => {
    const content = items(option)
    return { label: attr(option, 'name'), items: content, raw: serializer.serializeToString(option) }
  })
  const answerType = text(param('answerType'))
  return {
    ...readEntry(node), price: integer(attr(node, 'price')), type, secret, prompt, reveal, options,
    answerType: answerType === 'text' ? '' : answerType, deviation: text(param('answerDeviation')),
    right: children(find(node, 'right'), 'answer').map(text), wrong: children(find(node, 'wrong'), 'answer').map(text),
  }
}

export async function readContent(bytes: Uint8Array, files: Pack['files']): Promise<Pack> {
  const source = parseXml(bytes, 'package')
  const version = Number(attr(source, 'version'))
  if (!Number.isFinite(version) || version > 5 || version < 0) throw new Error('Неподдерживаемая версия SIQ. Нужен пакет версии 5 или более ранней.')
  const root = source.namespaceURI === namespace ? source : upgradeNamespace(source)
  const notices = new Set<string>()
  if (version < 5) notices.add('Пакет старого формата будет сохранён в формате SIQ 5.')
  const rounds = take(find(root, 'rounds'), 'round', round => {
    const themes = take(find(round, 'themes'), 'theme', theme => {
      const questions = take(find(theme, 'questions'), 'question', node => readQuestion(node, files, notices))
      return { ...readEntry(theme), name: attr(theme, 'name'), questions }
    })
    return { ...readEntry(round), name: attr(round, 'name'), type: attr(round, 'type'), themes }
  })
  const pack: Pack = {
    ...readEntry(root), id: attr(root, 'id') || uid(), name: attr(root, 'name'), rounds, files, notices: [...notices],
  }
  const links = collectLinks(find(root, 'global'))
  for (const group of ['Authors', 'Sources']) {
    const file = files[`Texts/${group.toLowerCase()}.xml`]
    if (file) addLinks(links, parseXml(new Uint8Array(await file.arrayBuffer()), group))
  }
  references.set(pack, links)
  return pack
}

type Links = { authors: Map<string, string>; sources: Map<string, string> }
const references = new WeakMap<Pack, Links>()

function addLinks(links: Links, group: Element) {
  const author = group.localName === 'Authors'
  for (const node of children(group, author ? 'Author' : 'Source')) {
    const field = (name: string) => text(find(node, name))
    const id = attr(node, 'id')
    if (author) {
      const name = ['Name', 'SecondName', 'Surname'].map(field).filter(Boolean).join(' ')
      const place = ['City', 'Country'].map(field).filter(Boolean).join(', ')
      links.authors.set(id, place ? `${name} (${place})` : name)
    } else {
      let value = ['Author', 'Title'].map(field).filter(Boolean).join('. ')
      if (field('City')) value += '.: ' + field('City')
      if (field('Publish')) value += ' - ' + field('Publish')
      if (Number(field('Year')) > 0) value += ', ' + field('Year')
      links.sources.set(id, value)
    }
  }
}

function collectLinks(global?: Element) {
  const links: Links = { authors: new Map(), sources: new Map() }
  if (global) for (const group of global.children) if (['Authors', 'Sources'].includes(group.localName)) addLinks(links, group)
  return links
}

export function resolveInfo(pack: Pack, info: Info): Info {
  let links = references.get(pack)
  if (!links) {
    links = collectLinks(pack.raw ? find(parser.parseFromString(pack.raw, 'application/xml').documentElement, 'global') : undefined)
    references.set(pack, links)
  }
  const resolve = (values: string[], table: Map<string, string>) => values.map(value => {
    const match = /^@([^#]+)(?:#(.*))?$/s.exec(value)
    return match && table.has(match[1]) ? table.get(match[1])! + (match[2] ?? '') : value
  })
  return { ...info, authors: resolve(info.authors, links.authors), sources: resolve(info.sources, links.sources) }
}

function shell(tag: string, raw?: string) {
  if (!raw) return factory.createElementNS(namespace, tag)
  const node = parser.parseFromString(raw, 'application/xml').documentElement
  if (node.localName !== tag) throw new Error(`Повреждены дополнительные данные элемента ${tag}.`)
  return node
}

function strings(node: Element, group: string, tag: string, values: string[]) {
  if (!values.length && group !== 'right' && !find(node, group)) return
  const list = ensure(node, group)
  const old = children(list, tag)
  values.forEach((value, index) => {
    const child = old[index] ?? list.appendChild(node.ownerDocument.createElementNS(namespace, tag))
    setText(child, value)
  })
  for (let i = values.length; i < old.length; i++) old[i].remove()
  if (group !== 'right' && !list.hasAttributes() && !list.childElementCount) list.remove()
}

function writeEntry(tag: string, entry: Entry) {
  const node = shell(tag, entry.raw)
  const { authors, sources, comments, showmanComments } = entry.info
  if (find(node, 'info') || authors.length || sources.length || comments || showmanComments) {
    const info = ensure(node, 'info')
    strings(info, 'authors', 'author', authors)
    strings(info, 'sources', 'source', sources)
    for (const [name, value] of Object.entries({ comments, showmanComments })) {
      if (value || find(info, name)) setText(ensure(info, name), value)
    }
  }
  return node
}

function writeItems(container: Element, items: Item[]) {
  container.setAttribute('type', 'content')
  for (const item of items) {
    const node = shell('item', item.raw)
    optional(node, 'type', item.type === 'text' || item.type === 'say' ? '' : item.type)
    optional(node, 'isRef', item.ref ? 'True' : '')
    if (item.type === 'say') node.setAttribute('placement', 'replic')
    else if (attr(node, 'placement') === 'replic' && (item.type === 'text' || !item.type)) node.removeAttribute('placement')
    if (item.type === 'audio' && !node.hasAttribute('placement')) node.setAttribute('placement', 'background')
    setText(node, item.value)
    container.append(node)
  }
}

function writeOptions(group: Element, options: Option[]) {
  group.setAttribute('type', 'group')
  for (const option of options) {
    const node = shell('param', option.raw)
    node.setAttribute('name', option.label)
    if (option.items.length) writeItems(node, option.items)
    group.append(node)
  }
}

function writeQuestion(q: Question) {
  const node = writeEntry('question', q)
  const wasSecret = secrets.includes(attr(node, 'type'))
  node.setAttribute('price', String(integer(String(q.price))))
  optional(node, 'type', q.type)
  const params = ensure(node, 'params')
  function simple(name: string, value: string) {
    const previous = find(params, 'param', name)
    if (value) setText(previous ?? ensure(params, 'param', name), value)
    else if (previous && text(previous) && !(name === 'answerType' && text(previous) === 'text')) previous.remove()
  }
  if (q.secret && secrets.includes(q.type)) {
    const { theme, min, max, step, self } = q.secret
    simple('theme', theme)
    const price = ensure(params, 'param', 'price')
    price.setAttribute('type', 'numberSet')
    const range = ensure(price, 'numberSet')
    for (const [name, amount] of Object.entries({ minimum: min, maximum: max, step })) range.setAttribute(name, String(integer(String(amount))))
    const mode = text(find(params, 'param', 'selectionMode'))
    simple('selectionMode', self ? 'any' : mode && mode !== 'any' ? mode : 'exceptCurrent')
  } else if (wasSecret) {
    for (const name of ['theme', 'price', 'selectionMode']) find(params, 'param', name)?.remove()
  }
  for (const [name, items] of [['question', q.prompt], ['answer', q.reveal]] as const) {
    if (items.length) writeItems(ensure(params, 'param', name), items)
    else {
      const param = find(params, 'param', name)
      if (param && !param.childElementCount && !text(param).trim() && attr(param, 'type') === 'content') param.remove()
    }
  }
  simple('answerType', q.answerType)
  simple('answerDeviation', q.deviation)
  if (q.options.length) writeOptions(ensure(params, 'param', 'answerOptions'), q.options)
  else {
    const group = find(params, 'param', 'answerOptions')
    if (group && !group.childElementCount && !text(group).trim()) group.remove()
  }
  if (!params.childElementCount && !params.hasAttributes()) params.remove()
  strings(node, 'right', 'answer', q.right)
  strings(node, 'wrong', 'answer', q.wrong)
  return node
}

export function writeContent(pack: Pack) {
  const root = writeEntry('package', pack)
  root.setAttribute('version', '5')
  root.setAttribute('id', pack.id)
  root.setAttribute('name', pack.name)
  const rounds = ensure(root, 'rounds')
  for (const round of pack.rounds) {
    const r = writeEntry('round', round)
    r.setAttribute('name', round.name)
    optional(r, 'type', round.type)
    const themes = ensure(r, 'themes')
    for (const theme of round.themes) {
      const t = writeEntry('theme', theme)
      t.setAttribute('name', theme.name)
      const questions = ensure(t, 'questions')
      for (const question of theme.questions) questions.append(writeQuestion(question))
      themes.append(t)
    }
    rounds.append(r)
  }
  return xml(root)
}
