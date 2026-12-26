// Ported from skills/ig-human/humanize.py and slop.json in instagram-agent-skill at d03c56b
// (skills/instagram-agent-skill, docs/SKILL_SPEC.md). Copyright (c) 2026 Jake Schincariol, MIT License:
// the above copyright notice and the permission notice in skills/instagram-agent-skill/LICENSE
// shall be included in all copies or substantial portions of the Software.
//
// Returns suggested text and a report; it changes nothing by itself. The ported lexicon is English, and it
// deviates from slop.json where upstream changed meaning, broke grammar or deleted calls to action
// (docs/SKILL_SPEC.md §6). The Italian rules are our own (YIN-80). It says nothing about how any detector
// scores the text.
import { z } from 'zod'
import { pyRound } from './beat-sheet'
import { CAPTION_HASHTAG_LIMIT, END, START, WORD } from './caption-lint'
import { MAX_SCRIPT_LENGTH } from './studio'

export const LEXICON_FAMILIES = ['openers', 'closers', 'connectives', 'verbs', 'nouns', 'adjectives'] as const
type Family = (typeof LEXICON_FAMILIES)[number]

// slop.json's phrases, then its words, in file order: the order breaks ties when sorting longest first.
export const LEXICON: ReadonlyArray<readonly [find: string, replace: string, family: Family]> = [
  ['in today\'s fast-paced world', 'right now', 'openers'],
  ['in today\'s digital age', 'right now', 'openers'],
  ['in the ever-evolving landscape of', 'in', 'openers'],
  ['in the ever-changing world of', 'in', 'openers'],
  ['let\'s face it', '', 'openers'],
  ['here\'s the thing', '', 'openers'],
  ['picture this', '', 'openers'],
  ['imagine a world where', 'imagine if', 'openers'],
  ['it\'s no secret that', '', 'openers'],
  ['we\'ve all been there', '', 'openers'],
  ['let that sink in', '', 'closers'],
  ['the choice is yours', '', 'closers'],
  ['food for thought', '', 'closers'],
  ['the future is here', '', 'closers'],
  ['at the end of the day', '', 'closers'],
  ['needle-moving', 'useful', 'closers'],
  ['move the needle', 'make a difference', 'closers'],
  ['a testament to', 'proof of', 'nouns'],
  ['had the opportunity to', 'got to', 'connectives'],
  ['i am excited to announce', '', 'openers'],
  ['i\'m thrilled to share', '', 'openers'],
  ['i am humbled to', '', 'openers'],
  ['without further ado', '', 'openers'],
  ['buckle up', '', 'openers'],
  ['the harsh truth is', '', 'openers'],
  ['spoiler alert', '', 'openers'],
  ['read that again', '', 'closers'],
  ['who\'s with me', '', 'closers'],
  ['stop scrolling', '', 'openers'],
  ['don\'t scroll past this', '', 'openers'],
  ['in this video i\'m going to show you', '', 'openers'],
  ['in today\'s video', '', 'openers'],
  ['watch till the end', '', 'openers'],
  ['you won\'t believe', '', 'openers'],
  ['nobody is talking about this', 'few people do this', 'openers'],
  ['no one is talking about this', 'few people do this', 'openers'],
  ['this changed everything', 'this worked', 'openers'],
  ['this is your sign to', '', 'openers'],
  ['little did i know', '', 'connectives'],
  ['fast forward to today', 'now', 'connectives'],
  ['and just like that', '', 'connectives'],
  ['the rest is history', '', 'closers'],
  ['run don\'t walk', '', 'closers'],
  ['trust me on this one', '', 'closers'],
  ['don\'t sleep on this', '', 'closers'],
  ['the algorithm loves', 'Instagram pushes', 'nouns'],
  ['beat the algorithm', 'get reach', 'nouns'],
  ['go viral overnight', 'get reach', 'nouns'],
  ['most importantly', 'above all', 'connectives'], // Not upstream: deleting "importantly" left "most,".
  ['most notably', 'especially', 'connectives'], // Not upstream: deleting "notably" left "most".
  // Not upstream: the single-word swaps below would leave "a important" or "an useful".
  ['a crucial', 'an important', 'adjectives'],
  ['a captivating', 'an interesting', 'adjectives'],
  ['an invaluable', 'a useful', 'adjectives'],
  ['an ultimate guide', 'a guide', 'nouns'],
  ['a myriad of', 'many', 'adjectives'],
  ['a plethora of', 'lots of', 'nouns'],
  ['a synergy', 'an overlap', 'nouns'],
  ['delve into', 'look at', 'verbs'],
  ['delve', 'look', 'verbs'],
  ['dive deep into', 'get into', 'verbs'],
  ['deep dive', 'breakdown', 'nouns'],
  ['leverage', 'use', 'verbs'],
  ['leveraging', 'using', 'verbs'],
  ['utilize', 'use', 'verbs'],
  ['utilizing', 'using', 'verbs'],
  ['embark on', 'start', 'verbs'],
  ['showcase', 'show', 'verbs'],
  ['streamline', 'simplify', 'verbs'],
  ['spearhead', 'lead', 'verbs'],
  ['cultivate', 'build', 'verbs'],
  ['amplify', 'boost', 'verbs'],
  ['curated', 'picked', 'verbs'],
  ['revolutionize', 'change', 'verbs'],
  ['transformative', 'big', 'adjectives'],
  ['robust', 'solid', 'adjectives'],
  ['seamless', 'clean', 'adjectives'],
  ['seamlessly', 'cleanly', 'adjectives'],
  ['pivotal', 'key', 'adjectives'],
  ['crucial', 'important', 'adjectives'],
  ['comprehensive', 'complete', 'adjectives'],
  ['cutting-edge', 'new', 'adjectives'],
  ['game-changing', 'big', 'adjectives'],
  ['game-changer', 'big deal', 'nouns'],
  ['groundbreaking', 'new', 'adjectives'],
  ['unparalleled', 'unmatched', 'adjectives'],
  ['invaluable', 'useful', 'adjectives'],
  ['meticulous', 'careful', 'adjectives'],
  ['meticulously', 'carefully', 'adjectives'],
  ['myriad of', 'many', 'adjectives'],
  ['myriad', 'many', 'adjectives'],
  ['multifaceted', 'complicated', 'adjectives'],
  ['holistic', 'whole', 'adjectives'],
  ['profound', 'big', 'adjectives'],
  ['remarkable', 'notable', 'adjectives'],
  ['compelling', 'convincing', 'adjectives'],
  ['realm', 'world', 'nouns'],
  ['testament to', 'proof of', 'nouns'],
  ['cornerstone', 'base', 'nouns'],
  ['beacon', 'signal', 'nouns'],
  ['paradigm', 'model', 'nouns'],
  ['synergy', 'overlap', 'nouns'],
  ['treasure trove', 'pile', 'nouns'],
  ['plethora of', 'lots of', 'nouns'],
  ['plethora', 'lots', 'nouns'],
  ['moreover', 'also', 'connectives'],
  ['furthermore', 'also', 'connectives'],
  ['additionally', 'also', 'connectives'],
  ['nevertheless', 'still', 'connectives'],
  ['consequently', 'so', 'connectives'],
  ['thus', 'so', 'connectives'],
  ['hence', 'so', 'connectives'],
  ['notably', '', 'connectives'],
  ['importantly', '', 'connectives'],
  ['ultimately', 'in the end', 'connectives'],
  ['in essence', 'basically', 'connectives'],
  ['in conclusion', 'so', 'connectives'],
  ['when it comes to', 'with', 'connectives'],
  ['in order to', 'to', 'connectives'],
  ['a wide range of', 'many', 'connectives'],
  ['it is worth noting that', 'note that', 'connectives'],
  ['supercharge', 'speed up', 'verbs'],
  ['skyrocket', 'grow', 'verbs'], // Upstream's "raise" breaks "reach will skyrocket".
  ['unleash', 'release', 'verbs'],
  ['effortlessly', 'easily', 'adjectives'],
  ['captivating', 'interesting', 'adjectives'],
  ['breathtaking', 'striking', 'adjectives'],
  ['hidden gem', 'good one', 'nouns'],
  ['secret sauce', 'method', 'nouns'], // Upstream's "the actual method" gave "my the actual method".
  ['ultimate guide', 'guide', 'nouns'],
  ['level up', 'improve', 'verbs']
]

/**
 * Not upstream. Italian text needs no language field: no entry can appear in English text. A swap must not break the agreement of
 * the words around it, so an entry either replaces a whole phrase, keeps the gender and number of its form, or deletes a sentence opener.
 */
export const ITALIAN_LEXICON: typeof LEXICON = [
  ['nel mondo frenetico di oggi', 'oggi', 'openers'],
  ['nel frenetico mondo di oggi', 'oggi', 'openers'],
  ['al giorno d\'oggi', 'oggi', 'openers'],
  ['diciamoci la verità', '', 'openers'],
  ['diciamocelo', '', 'openers'],
  ['ammettiamolo', '', 'openers'],
  ['parliamoci chiaro', '', 'openers'],
  ['ci siamo passati tutti', '', 'openers'],
  ['senza ulteriori indugi', '', 'openers'],
  ['sono entusiasta di annunciare', 'annuncio', 'openers'],
  ['siamo entusiasti di annunciare', 'annunciamo', 'openers'],
  ['è importante notare che', '', 'connectives'],
  ['è importante sottolineare che', '', 'connectives'],
  ['è fondamentale sottolineare che', '', 'connectives'],
  ['vale la pena notare che', '', 'connectives'],
  ['vale la pena sottolineare che', '', 'connectives'],
  ['al fine di', 'per', 'connectives'],
  ['allo scopo di', 'per', 'connectives'],
  ['il resto è storia', '', 'closers'],
  ['un vero game changer', 'un vero punto di svolta', 'nouns'],
  ['un vero game-changer', 'un vero punto di svolta', 'nouns'],
  ['un game changer', 'un punto di svolta', 'nouns'],
  ['un game-changer', 'un punto di svolta', 'nouns'],
  ['una miriade di', 'un sacco di', 'nouns'],
  ['una pletora di', 'un sacco di', 'nouns'],
  ['l\'algoritmo ama', 'Instagram spinge', 'nouns'],
  ['battere l\'algoritmo', 'ottenere visibilità', 'nouns'],
  ['sfruttare al massimo', 'usare bene', 'verbs'],
  ['sfrutta al massimo', 'usa bene', 'verbs'],
  ['utilizzare', 'usare', 'verbs'],
  ['utilizza', 'usa', 'verbs'],
  ['utilizzi', 'usi', 'verbs'],
  ['utilizzo', 'uso', 'verbs'],
  ['utilizziamo', 'usiamo', 'verbs'],
  ['utilizzate', 'usate', 'verbs'],
  ['utilizzano', 'usano', 'verbs'],
  ['utilizzando', 'usando', 'verbs'],
  ['utilizzato', 'usato', 'verbs'],
  ['utilizzata', 'usata', 'verbs'],
  ['utilizzati', 'usati', 'verbs']
]

const INVISIBLE: ReadonlyArray<readonly [codePoint: string, name: string, action: 'delete' | 'space', pattern: RegExp]> = [
  ['U+200B', 'ZERO WIDTH SPACE', 'delete', /\u200B/g],
  ['U+200C', 'ZERO WIDTH NON-JOINER', 'delete', /\u200C/g],
  ['U+200D', 'ZERO WIDTH JOINER', 'delete', /\u200D/g],
  ['U+2060', 'WORD JOINER', 'delete', /\u2060/g],
  ['U+FEFF', 'ZERO WIDTH NO-BREAK SPACE / BOM', 'delete', /\uFEFF/g],
  ['U+00AD', 'SOFT HYPHEN', 'delete', /\u00AD/g],
  ['U+180E', 'MONGOLIAN VOWEL SEPARATOR', 'delete', /\u180E/g],
  ['U+061C', 'ARABIC LETTER MARK', 'delete', /\u061C/g],
  ['U+200E', 'LEFT-TO-RIGHT MARK', 'delete', /\u200E/g],
  ['U+200F', 'RIGHT-TO-LEFT MARK', 'delete', /\u200F/g],
  ['U+E0000-U+E007F', 'TAG CHARACTERS', 'delete', /[\u{E0000}-\u{E007F}]/gu],
  ['U+00A0', 'NO-BREAK SPACE', 'space', /\u00A0/g],
  ['U+202F', 'NARROW NO-BREAK SPACE', 'space', /\u202F/g],
  ['U+2009', 'THIN SPACE', 'space', /\u2009/g],
  ['U+2007', 'FIGURE SPACE', 'space', /\u2007/g],
  ['U+2003', 'EM SPACE', 'space', /\u2003/g],
  ['U+2002', 'EN SPACE', 'space', /\u2002/g],
  ['U+2063', 'INVISIBLE SEPARATOR', 'delete', /\u2063/g]
]

const TYPOGRAPHIC: ReadonlyArray<readonly [char: string, replacement: string]> = [
  ['—', ', '], ['–', '-'], ['‘', '\''], ['’', '\''], ['“', '"'], ['”', '"'], ['…', '...'], ['′', '\''], ['·', '-'], ['•', '-'], ['→', '->']
]

export const STRUCTURES = ['notJust', 'notOnly', 'isntAbout', 'theResult', 'heresWhat', 'triad', 'rocket', 'hashtagWall', 'asAnAi',
  'inSummary', 'engagementBait', 'stopScroll', 'inThisVideo', 'emojiBullets', 'capsShout', 'followBait'] as const
type Structure = (typeof STRUCTURES)[number]

// Not upstream: the same patterns in Italian. checkWriting reads the text as written, so both apostrophes count.
const ITALIAN_STRUCTURES: Partial<Record<Structure, string>> = {
  notJust: String.raw`${START}non è (?:solo|soltanto|semplicemente) [^.!?\n]{2,60}[,.;:] (?:è|ma)${END}`,
  notOnly: String.raw`${START}non solo${END}[^.!?\n]{2,80}${START}ma anche${END}`,
  isntAbout: String.raw`${START}non si tratta di [^.!?\n]{2,60}[,.;:] si tratta di${END}`,
  theResult: String.raw`^\s*(?:il risultato|la parte migliore|la cosa migliore|il bello|il segreto|la fregatura)\?\s*$`,
  heresWhat: String.raw`${START}ecco (?:che )?cosa (?:ho|abbiamo) imparato${END}`,
  triad: String.raw`${START}${WORD}+, ${WORD}+ ed? ${WORD}+\.`,
  asAnAi: String.raw`${START}(?:in quanto (?:ia|intelligenza artificiale)|(?:in quanto|come) modello linguistico)${END}`,
  inSummary: String.raw`^\s*(?:in conclusione|in sintesi|per concludere|per riassumere|ricapitolando)${END}`,
  engagementBait: String.raw`${START}(?:sei d['’]accordo|siete d['’]accordo|(?:che|cosa) ne pens(?:i|ate)|mi sbaglio)\?\s*$`,
  stopScroll: String.raw`^\s*(?:smetti(?:la)? di scrollare|ferma lo scroll|(?:aspetta[,.]? )?non scrollare)${END}`,
  inThisVideo: String.raw`${START}(?:in questo (?:video|reel|post)|nel (?:video|reel|post) di oggi|oggi ti (?:mostro|mostrerò|spiego|spiegherò|parlo di))${END}`,
  followBait: String.raw`${START}(?:segui(?:mi|ci)? per (?:altri|altre|non perder${WORD}*)|tagga (?:qualcuno|un amico|un['’]amica|chi)|doppio tap se|salva(?:lo)? (?:(?:questo|il) post )?per dopo|condividi(?:lo)? con (?:chi|qualcuno)|(?:fammi|facci) sapere nei commenti|lascia un commento)${END}`
}

// Upstream compiles every structure with re.MULTILINE. \b becomes START or END because each one sits next to a word character.
const STRUCTURE_PATTERNS: ReadonlyArray<readonly [Structure, RegExp]> = ([
  ['notJust', String.raw`${START}it'?s not (?:just|only) [^.!?\n]{2,60}[,.] it'?s${END}`, 'i'],
  ['notOnly', String.raw`${START}not only${END}[^.!?\n]{2,80}${START}but also${END}`, 'i'],
  ['isntAbout', String.raw`${START}(?:this|it) is(?:n'?t| not) about [^.!?\n]{2,60}[.!] it'?s about${END}`, 'i'],
  ['theResult', String.raw`^\s*(?:the result|the best part|the kicker|the catch)\?\s*$`, 'i'],
  ['heresWhat', String.raw`${START}here'?s what (?:i|we) learned${END}`, 'i'],
  ['triad', String.raw`${START}${WORD}+, ${WORD}+, and ${WORD}+\.`, 'i'],
  ['rocket', String.raw`[\u{1F680}\u{1F525}\u{1F4A1}\u2728\u{1F3AF}]`, ''],
  // Upstream flags 5 or more; the caption checks allow 5, so a wall starts past that limit.
  ['hashtagWall', String.raw`(?:#${WORD}+[ \t]*){${CAPTION_HASHTAG_LIMIT + 1},}`, ''],
  ['asAnAi', String.raw`${START}as an ai${END}|${START}as a language model${END}`, 'i'],
  ['inSummary', String.raw`^\s*(?:in summary|to summarize|in conclusion)${END}`, 'i'],
  ['engagementBait', String.raw`${START}(?:agree\?|thoughts\?|who else${END}|am i wrong\?)\s*$`, 'i'],
  ['stopScroll', String.raw`^\s*(?:stop scrolling|don'?t scroll|wait[,.]? don'?t scroll)${END}`, 'i'],
  ['inThisVideo', String.raw`${START}(?:in (?:this|today'?s) (?:video|reel|post)|today i'?m going to show you|i'?m going to (?:show|teach) you how)${END}`, 'i'],
  ['emojiBullets', String.raw`^\s*[\u{1F300}-\u{1FAFF}✅➡⬅✔✨]\s*\S`, ''],
  ['capsShout', String.raw`${START}[A-Z]{3,}${END}(?:\s+${START}[A-Z]{3,}${END}){2,}`, ''],
  // Upstream deletes these calls to action from the text; here they are reported instead, so the caption keeps its ask.
  ['followBait', String.raw`${START}(?:follow for more|tag someone who|double tap if|share this if|comment below if|save this for later|share this with someone|let me know in the comments|drop a comment below)${END}`, 'i']
] as const).map(([id, pattern, flags]) => {
  const italian = ITALIAN_STRUCTURES[id]
  return [id, new RegExp(italian ? `${pattern}|${italian}` : pattern, `gmu${flags}`)] as const
})

const URL = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/gu
const SENTENCE = /[^.!?\n]+[.!?]*/g
// Emoji that need a joiner or tag characters: ZWJ sequences and subdivision flags. Their invisible characters stay.
export const EMOJI_SEQUENCE = /(\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)+|\u{1F3F4}[\u{E0061}-\u{E007A}]{2}[\u{E0030}-\u{E0039}\u{E0061}-\u{E007A}]{1,3}\u{E007F})/u

const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Python's sort is stable too, so equal lengths keep lexicon order.
const LEXICAL = [...LEXICON, ...ITALIAN_LEXICON].sort((a, b) => b[0].length - a[0].length).map(([find, replace, family]) =>
  ({ find, replace, family, pattern: new RegExp(`${START}${escape(find).replaceAll(' ', String.raw`\s+`)}${END}`, 'giu') }))

export const humanizeInput = z.strictObject({ text: z.string().min(1).max(MAX_SCRIPT_LENGTH) })

const count = z.number().int().positive()
export const humanizeOutput = z.strictObject({
  text: z.string(),
  invisible: z.array(z.strictObject({ codePoint: z.string().nullable(), name: z.string().nullable(), action: z.enum(['delete', 'space']), count })),
  typographic: z.array(z.strictObject({ char: z.string(), replacement: z.string(), count })),
  lexical: z.array(z.strictObject({ find: z.string(), replace: z.string(), family: z.enum(LEXICON_FAMILIES), count })),
  structures: z.array(z.discriminatedUnion('id', [
    z.strictObject({ id: z.enum(STRUCTURES), count }),
    z.strictObject({ id: z.literal('uniformSentences'), count, variation: z.number().nonnegative() })
  ]))
})

export type Humanized = z.infer<typeof humanizeOutput>

function passInvisible(text: string): [string, Humanized['invisible']] {
  const parts = text.split(EMOJI_SEQUENCE) // Odd indexes are emoji sequences, left as they are.
  const edit = (pattern: RegExp, replacement: string): number => {
    let found = 0
    for (let index = 0; index < parts.length; index += 2) {
      parts[index] = parts[index]!.replace(pattern, () => {
        found++
        return replacement
      })
    }
    return found
  }
  const hits: Humanized['invisible'] = []
  for (const [codePoint, name, action, pattern] of INVISIBLE) {
    const found = edit(pattern, action === 'delete' ? '' : ' ')
    if (found) hits.push({ codePoint, name, action, count: found })
  }
  // Any remaining format character is invisible by definition.
  const stray = edit(/\p{Cf}/gu, '')
  if (stray) hits.push({ codePoint: null, name: null, action: 'delete', count: stray })
  return [parts.join(''), hits]
}

function passTypographic(text: string): [string, Humanized['typographic']] {
  const hits: Humanized['typographic'] = []
  for (const [char, replacement] of TYPOGRAPHIC) {
    const found = text.split(char).length - 1
    if (!found) continue
    hits.push({ char, replacement: replacement.trim(), count: found })
    if (char === '—') text = text.replace(/\s*—\s*/g, ', ')
    else if (char === '–') text = text.replace(/\s*–\s*(?=\p{Nd})/gu, '-').replace(/\s+–\s+/g, ', ').replaceAll('–', '-')
    else text = text.replaceAll(char, replacement)
  }
  // A comma inserted before existing punctuation reads wrong. Not upstream: only dashes insert commas, so text
  // without them keeps its own commas ("Thanks,\nJake").
  if (!hits.some(({ char }) => char === '—' || char === '–')) return [text, hits]
  return [text.replace(/,\s*([,.;:!?])/g, '$1').replace(/,\s*\n/g, '\n'), hits]
}

function matchCase(source: string, replacement: string): string {
  if (!replacement) return replacement
  if (source.length > 1 && source === source.toUpperCase() && source !== source.toLowerCase()) return replacement.toUpperCase()
  const first = source[0]!
  if (first === first.toUpperCase() && first !== first.toLowerCase()) return replacement[0]!.toUpperCase() + replacement.slice(1)
  return replacement
}

function passLexical(text: string, dashed: boolean): [string, Humanized['lexical']] {
  const hits: Humanized['lexical'] = []
  for (const { find, replace, family, pattern } of LEXICAL) {
    const found = text.match(pattern)?.length ?? 0
    if (!found) continue
    hits.push({ find, replace, family, count: found })
    text = text.replace(pattern, (match) => matchCase(match, replace))
  }
  // Not upstream: the cleanup below also rewrites untouched text (double spaces, "." spacer lines), so it runs
  // only after a swap or a dash.
  if (!hits.length && !dashed) return [text, hits]
  // Clean up after deletions: orphaned punctuation reads worse than the slop did.
  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]*(?:[,.;:]+[ \t]*)+/gm, '')
    .replace(/^[ \t](?=\S)/gm, '') // One space left by a deletion. Deeper indents are deliberate.
    // Not upstream: a deleted sentence opener left "great. , it" or "great. : it". ":)" is no punctuation.
    .replace(/([.!?])[ \t]+(?:,[ \t]*|[;:][ \t]+)/g, '$1 ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*([,.;:!?])/g, '$1')
    .replaceAll('...', '\x00ELL\x00') // Protect real ellipses.
    .replace(/\.\s*\.+/g, '.')
    .replace(/([!?])\s*\./g, '$1')
    .replaceAll('\x00ELL\x00', '...')
    .replace(/^[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    // An em dash that became a comma, followed by a connective, leaves a splice. Promote it to a full stop.
    .replace(/,\s*(also|so|still|basically|in the end)\s*,\s*/g, (_, word: string) => `. ${word[0]!.toUpperCase()}${word.slice(1)}, `)
  return [text, hits]
}

// Deleting an opener leaves the next word lower case. Only fix it for writers who capitalize their sentences:
// a lower-case voice is a style, not an artefact.
function restoreCapitals(original: string, text: string): string {
  // Not upstream: accented letters count too, because an Italian sentence can start with "è".
  const starts = Array.from(original.matchAll(/(?:^|[.!?]\s+|\n)\s*(\p{L})/gu), (match) => match[1]!)
  if (!starts.length || starts.filter((letter) => /\p{Lu}/u.test(letter)).length * 2 < starts.length) return text
  return text.replace(/(?:^|(?<=[.!?] )|(?<=[.!?]\n)|(?<=\n))\s*(\p{Ll})/gu, (match, letter: string) => match.slice(0, -1) + letter.toUpperCase())
}

export function matchStructures(text: string): Array<{ id: Structure; count: number }> {
  return STRUCTURE_PATTERNS.map(([id, pattern]) => ({ id, count: text.match(pattern)?.length ?? 0 })).filter(({ count }) => count > 0)
}

// Word counts of the sentences longer than two words.
export const sentenceLengths = (text: string): number[] =>
  (text.match(SENTENCE) ?? []).map((sentence) => sentence.split(/\s+/).filter(Boolean).length).filter((n) => n > 2)

const mean = (values: number[]): number => values.reduce((sum, n) => sum + n, 0) / values.length
// Population standard deviation, and the coefficient of variation built on it.
export function pstdev(values: number[]): number {
  const average = mean(values)
  return Math.sqrt(values.reduce((sum, n) => sum + (n - average) ** 2, 0) / values.length)
}
export const variation = (values: number[]): number => pstdev(values) / mean(values)

function scanStructures(text: string): Humanized['structures'] {
  const flags: Humanized['structures'] = matchStructures(text)
  // Sentence-length uniformity is structural too.
  const lengths = sentenceLengths(text)
  if (lengths.length >= 4 && variation(lengths) < 0.35) flags.push({ id: 'uniformSentences', count: lengths.length, variation: pyRound(variation(lengths)) })
  return flags
}

export function humanize(input: z.input<typeof humanizeInput>): Humanized {
  const { text: original } = humanizeInput.parse(input)
  // Swap URLs for placeholders so no pass rewrites inside a link.
  const urls: string[] = []
  const [afterInvisible, invisible] = passInvisible(original.replace(URL, (url) => `\x00URL${urls.push(url) - 1}\x00`))
  const [afterTypographic, typographic] = passTypographic(afterInvisible)
  const [afterLexical, lexical] = passLexical(afterTypographic, typographic.some(({ char }) => char === '—' || char === '–'))
  // Not upstream: only a deletion leaves a lower-case sentence start, so only a deletion restores capitals.
  let text = lexical.some(({ replace }) => !replace) ? restoreCapitals(original, afterLexical) : afterLexical
  urls.forEach((url, index) => { text = text.replaceAll(`\x00URL${index}\x00`, url) })
  // Upstream's CLI also appends a newline; a suggestion for a text field does not.
  return { text: text.trim(), invisible, typographic, lexical, structures: scanStructures(text) }
}
