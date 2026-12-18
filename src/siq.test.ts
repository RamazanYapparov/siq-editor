import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { entry, question, type Pack } from './model'
import { readPack, resolveInfo, writePack } from './siq'

function archive(xml: string, files: Record<string, Uint8Array> = {}) {
  return new Blob([zipSync({ 'content.xml': strToU8(xml), ...files })])
}

function fixture(questions: string, version = 5, extra = '') {
  return `<package xmlns="urn:old" version="${version}" name="Пак" id="test" publisher="Издатель">
    ${extra}<rounds><round name="Раунд"><themes><theme name="Тема"><questions>${questions}</questions></theme></themes></round></rounds>
  </package>`
}

async function unpack(file: Blob) {
  const data = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const doc = new DOMParser().parseFromString(strFromU8(data['content.xml']), 'application/xml')
  return { data, doc }
}

describe('SIQ 5', () => {
  it('exports playable SIQ5 media refs with escaped names, real XML and text choices', async () => {
    const q = question(200)
    const name = 'Й + 50% #1.png'
    q.prompt = [{ type: 'image', value: name, ref: true }, { type: 'text', value: 'A < B & C?' }]
    q.answerType = 'select'
    q.options = ['Да', 'Нет'].map((value, i) => ({ label: 'AB'[i], items: [{ type: 'text', value }] }))
    q.right = ['A']
    q.wrong = ['B']
    const pack: Pack = {
      ...entry(), name: '«Тест»', id: 'abc', notices: [], files: { [`Images/${name}`]: new Blob(['image']) },
      rounds: [{ ...entry(), name: '1', type: '', themes: [{ ...entry(), name: '2', questions: [q] }] }],
    }
    const saved = await writePack(pack)
    const { data, doc } = await unpack(saved)
    expect(doc.documentElement.namespaceURI).toBe('https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd')
    expect(doc.documentElement.getAttribute('version')).toBe('5')
    expect(doc.querySelector('param[name=question][type=content] item[type=image][isRef=True]')?.textContent).toBe(name)
    expect(doc.querySelector('param[name=answerOptions][type=group] param[name=B][type=content] item')?.textContent).toBe('Нет')
    expect(strFromU8(data['Images/%D0%99%20+%2050%25%20%231.png'])).toBe('image')
    expect(strFromU8(data['[Content_Types].xml'])).toContain('image/png')
    const copy = await readPack(saved)
    expect(copy.id).toBe('abc')
    expect(copy.rounds[0].themes[0].questions[0]).toMatchObject({ prompt: q.prompt, options: q.options, right: ['A'], wrong: ['B'] })
    expect(await copy.files[`Images/${name}`].text()).toBe('image')
  })

  it('keeps custom XML at each level, timing, scripts, unknown parameters, external URLs and unused attachments after edits', async () => {
    const input = fixture(`<question type="custom" price="100" custom="keep">
      <info><extension>метаданные</extension><showmanComments>заметка</showmanComments></info>
      <script><step type="special"><param name="question">script text</param></step></script>
      <params extra="p"><param name="question" type="content"><item placement="replic" duration="00:00:07" waitForFinish="False" vendor="z">До</item>
        <item type="video">https://example.org/video.mp4</item></param>
        <param name="answer" type="content"><item type="audio" isRef="true">x.mp3</item></param>
        <param name="answerType">point</param><param name="answerDeviation">0.03</param>
        <param name="extra"><nested value="keep"/></param></params>
      <right><answer extra="a">0.2,0.7,1.6</answer></right></question>`, 5,
    '<tags><tag>история</tag></tags><info><authors><author>Автор</author></authors></info><vendor xmlns="urn:x"><round/></vendor>')
    const pack = await readPack(archive(input, { 'Audio/x.mp3': strToU8('sound'), 'Extras/readme.bin': new Uint8Array([9, 8]) }))
    const q = pack.rounds[0].themes[0].questions[0]
    expect(q).toMatchObject({ type: 'custom', answerType: 'point', deviation: '0.03', reveal: [{ type: 'audio', value: 'x.mp3', ref: true }] })
    expect(q.prompt[0].type).toBe('say')
    q.prompt[0].value = 'После'
    q.info.comments = 'Редакция'
    pack.info.authors.push('Другой')
    const { data, doc } = await unpack(await writePack(pack))
    expect(doc.documentElement.getAttribute('publisher')).toBe('Издатель')
    expect(doc.getElementsByTagNameNS('urn:x', 'round')).toHaveLength(1)
    expect(doc.querySelector('tag')?.textContent).toBe('история')
    expect(Array.from(doc.querySelectorAll('author'), a => a.textContent)).toEqual(['Автор', 'Другой'])
    expect(doc.querySelector('question[custom=keep] extension')?.textContent).toBe('метаданные')
    expect(doc.querySelector('showmanComments')?.textContent).toBe('заметка')
    expect(doc.querySelector('comments')?.textContent).toBe('Редакция')
    expect(doc.querySelector('script param')?.textContent).toBe('script text')
    expect(doc.querySelector('params[extra=p] item[duration="00:00:07"][placement=replic][waitForFinish=False][vendor=z]')?.textContent).toBe('После')
    expect(doc.querySelector('item[type=video]')?.textContent).toBe('https://example.org/video.mp4')
    expect(doc.querySelector('param[name=extra] nested')?.getAttribute('value')).toBe('keep')
    expect(doc.querySelector('right answer[extra=a]')?.textContent).toBe('0.2,0.7,1.6')
    expect([...data['Extras/readme.bin']]).toEqual([9, 8])
  })

  it('resolves global references for theme import without replacing links in the original', async () => {
    const pack = await readPack(archive(fixture('', 5, `<global>
      <Authors><Author id="42"><Name>Лев</Name><Surname>Толстой</Surname></Author></Authors>
      <Sources><Source id="book"><Title>Война и мир</Title></Source></Sources></global>
      <info><authors><author>@42</author></authors><sources><source>@book#, т. 2</source><source>@other</source></sources></info>`)))
    expect(resolveInfo(pack, pack.info)).toMatchObject({ authors: ['Лев Толстой'], sources: ['Война и мир, т. 2', '@other'] })
    expect(pack.info.authors).toEqual(['@42'])
  })
})

describe('legacy conversion', () => {
  it('splits at the marker, retaining legacy voice, oral text, file names and timing through export', async () => {
    const file = archive(fixture(`<question price="300"><type name="auction"/><scenario>
      <atom time="65">Вопрос</atom><atom type="voice" time="-1">@мой звук.mp3</atom><atom type="marker"/>
      <atom type="say">Ответ</atom></scenario><right><answer>Ключ</answer></right></question>`, 4), { 'Audio/мой%20звук.mp3': strToU8('a') })
    const pack = await readPack(file)
    expect(pack.notices.join(' ')).toContain('SIQ 5')
    const saved = await writePack(pack)
    const { doc } = await unpack(saved)
    expect(doc.querySelector('scenario, type')).toBeNull()
    expect(doc.querySelector('param[name=question] item[duration="00:01:05"]')?.textContent).toBe('Вопрос')
    expect(doc.querySelector('item[type=audio][placement=background][waitForFinish=False][isRef=True]')?.textContent).toBe('мой звук.mp3')
    const restored = await readPack(saved)
    expect(restored.rounds[0].themes[0].questions[0]).toMatchObject({
      type: 'stake', prompt: [{ value: 'Вопрос' }, { type: 'audio', value: 'мой звук.mp3', ref: true }],
      reveal: [{ value: 'Ответ', type: 'say' }], right: ['Ключ'],
    })
  })

  it('translates cat, bagcat and sponsored types including number sets and selection mode', async () => {
    const pack = await readPack(archive(fixture(`
      <question price="100"><type name="cat"><param name="theme">Кино</param><param name="cost">600</param></type></question>
      <question price="200"><type name="bagcat"><param name="cost">[100;900]/200</param><param name="self">true</param><param name="knows">before</param></type></question>
      <question price="300"><type name="bagcat"><param name="knows">never</param></type></question>
      <question price="400"><type name="sponsored"/></question>`, 4)))
    const saved = await writePack(pack)
    const { doc } = await unpack(saved)
    expect(doc.querySelector('question[type=secretPublicPrice] param[name=price][type=numberSet] numberSet')?.getAttribute('step')).toBe('200')
    expect(doc.querySelector('question[type=secretPublicPrice] param[name=selectionMode]')?.textContent).toBe('any')
    expect((await readPack(saved)).rounds[0].themes[0].questions).toMatchObject([
      { type: 'secret', secret: { theme: 'Кино', min: 600, max: 600, step: 0, self: false } },
      { type: 'secretPublicPrice', secret: { min: 100, max: 900, step: 200, self: true } },
      { type: 'secretNoQuestion' }, { type: 'noRisk' },
    ])
  })
})

describe('unsafe or invalid inputs', () => {
  it.each(['Images/%2E%2E/escape', 'Audio/..%5Cfile', '/abs', 'C:/file', '__proto__'])('rejects unsafe path %s', async path => {
    await expect(readPack(archive(fixture(''), { [path]: strToU8('x') }))).rejects.toThrow(/путь/)
  })
  it('rejects aliases of the same decoded file instead of replacing one silently', async () => {
    await expect(readPack(archive(fixture(''), { 'Images/a b.png': strToU8('x'), 'Images/a%20b.png': strToU8('y') }))).rejects.toThrow(/Повтор/)
  })
  it.each(['<package>', '<root/>', '<package version="6"/>', '<!DOCTYPE package SYSTEM "https://example.org/"><package/>'])('rejects invalid or unsupported documents: %s', async value => {
    await expect(readPack(archive(value))).rejects.toThrow()
  })
})
