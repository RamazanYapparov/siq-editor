import { expect, it } from 'vitest'
import { copyEntry, importThemes, newPack } from './packs'
import { readPack, writePack } from './siq'

it('keeps the existing image and shares one renamed attachment between the selected questions', async () => {
  const target = newPack('Цель','',1,0,0,0)
  target.files['Images/x.png'] = new Blob(['old'])
  const source = newPack('Источник','Автор',1,2,2,0)
  source.files['Images/x.png'] = new Blob(['new'])
  source.files['Audio/skip.mp3'] = new Blob(['unused'])
  const theme = source.rounds[0].themes[0]
  for (const q of theme.questions) q.prompt.push({type:'image',value:'x.png',ref:true})
  importThemes(target,target.rounds[0],source,new Set([theme.key]))
  const saved = await readPack(await writePack(target))
  const themes = saved.rounds[0].themes
  expect(themes).toHaveLength(1)
  expect(themes[0].info.authors).toEqual(['Автор'])
  expect(themes[0].questions.map(q=>q.prompt[0].value)).toEqual(['x-2.png','x-2.png'])
  expect(await saved.files['Images/x.png'].text()).toBe('old')
  expect(await saved.files['Images/x-2.png'].text()).toBe('new')
  expect(saved.files['Audio/skip.mp3']).toBeUndefined()
  expect(theme.questions[0].prompt[0].value).toBe('x.png')
})

it('duplicates a round without linking edits or navigation targets to the original', () => {
  const original = newPack('Пак','',1,1,1,0).rounds[0]
  const copy = copyEntry(original)
  copy.themes[0].questions[0].right.push('Ответ')
  expect(original.themes[0].questions[0].right).toEqual([])
  expect(copy.themes[0].questions[0].key).not.toEqual(original.themes[0].questions[0].key)
})
