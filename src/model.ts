export type Info = { authors: string[]; sources: string[]; comments: string; showmanComments: string }
export type Entry = { key: string; info: Info; raw?: string }
export type Item = { type: string; value: string; ref?: boolean; raw?: string }
export type Option = { label: string; items: Item[]; raw?: string }
export type Question = Entry & {
  price: number; type: string; prompt: Item[]; reveal: Item[]; right: string[]; wrong: string[]
  answerType: string; options: Option[]; deviation: string
  secret?: { theme: string; self: boolean; min: number; max: number; step: number }
}
export type Theme = Entry & { name: string; questions: Question[] }
export type Round = Entry & { name: string; type: string; themes: Theme[] }
export type Pack = Entry & {
  id: string; name: string; rounds: Round[]; files: Record<string, Blob>; notices: string[]
}
export type Change = (edit: (pack: Pack) => void, group?: string) => void
export const uid = () => crypto.randomUUID()
export const entry = (): Entry => ({ key: uid(), info: { authors: [], sources: [], comments: '', showmanComments: '' } })
export const question = (price: number): Question => ({ ...entry(), price, type: '', prompt: [], reveal: [], right: [], wrong: [], answerType: '', options: [], deviation: '' })
export const isFinal = (round: Round) => ['final', 'themeList'].includes(round.type)
export const isSimpleAnswer = (q: Question) => !q.answerType || q.answerType === 'text'
export const directories: Record<string, string> = { image: 'Images', audio: 'Audio', video: 'Video', html: 'Html' }
export const itemPath = (item: Item) => `${directories[item.type]}/${item.value}`
export function freePath(files: Pack['files'], path: string) {
  if (!Object.hasOwn(files, path)) return path
  const split = path.lastIndexOf('.') > path.lastIndexOf('/') ? path.lastIndexOf('.') : path.length
  for (let i = 2; ; i++) {
    const next = `${path.slice(0, split)}-${i}${path.slice(split)}`
    if (!Object.hasOwn(files, next)) return next
  }
}
