import { describe, expect, it } from 'vitest'
import { lintCaption } from './caption-lint'
import { ITALIAN_LEXICON, LEXICON, humanize } from './humanize'

const structureIds = (text: string): string[] => humanize({ text }).structures.map(({ id }) => id)

describe('humanize', () => {
  it('keeps emoji sequences whole and strips invisible characters around them', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
    const coder = '\u{1F469}\u{1F3FD}\u200D\u{1F4BB}'
    const rainbow = '\u{1F3F3}\uFE0F\u200D\u{1F308}'
    const trans = '\u{1F3F3}\uFE0F\u200D\u26A7\uFE0F'
    const england = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}'
    const text = `Team ${family} ${coder} ${rainbow} ${trans} ${england} win.`
    expect(humanize({ text })).toEqual({ text, invisible: [], typographic: [], lexical: [], structures: [] })

    expect(humanize({ text: 'a\u200Db hi\u{E0041}\u{E0042} \u{1F600}\u{E0041} x\u200By\u00A0z' })).toMatchObject({
      text: 'ab hi \u{1F600} xy z',
      invisible: [
        { codePoint: 'U+200B', action: 'delete', count: 1 },
        { codePoint: 'U+200D', action: 'delete', count: 1 },
        { codePoint: 'U+E0000-U+E007F', action: 'delete', count: 3 },
        { codePoint: 'U+00A0', action: 'space', count: 1 }
      ]
    })
    expect(humanize({ text: '\u2066text\u2069' })).toMatchObject({ text: 'text', invisible: [{ codePoint: null, name: null, action: 'delete', count: 2 }] })
  })

  it('leaves links alone', () => {
    expect(humanize({ text: 'Leverage https://example.com/leverage—now and mail me@site.com.' })).toEqual({
      text: 'Use https://example.com/leverage—now and mail me@site.com.',
      invisible: [],
      typographic: [],
      lexical: [{ find: 'leverage', replace: 'use', family: 'verbs', count: 1 }],
      structures: []
    })
  })

  it('straightens typography', () => {
    expect(humanize({ text: 'It works — really. Pages 5 – 10 and A – B. “Hi” it’s… → next' })).toEqual({
      text: 'It works, really. Pages 5-10 and A, B. "Hi" it\'s... -> next',
      invisible: [],
      typographic: [
        { char: '—', replacement: ',', count: 1 },
        { char: '–', replacement: '-', count: 2 },
        { char: '’', replacement: '\'', count: 1 },
        { char: '“', replacement: '"', count: 1 },
        { char: '”', replacement: '"', count: 1 },
        { char: '…', replacement: '...', count: 1 },
        { char: '→', replacement: '->', count: 1 }
      ],
      lexical: [],
      structures: []
    })
    expect(humanize({ text: 'It is important — also, it is proof.' }).text).toBe('It is important. Also, it is proof.')
  })

  it('swaps stock words, longest first, keeping case', () => {
    expect(humanize({ text: 'Delve into it. LEVERAGE this.' })).toMatchObject({
      text: 'Look at it. USE this.',
      lexical: [{ find: 'delve into', replace: 'look at', count: 1 }, { find: 'leverage', replace: 'use', count: 1 }]
    })
    // Deviations from slop.json: these used to come out as "most," and "my the actual method".
    expect(humanize({ text: 'Most importantly, my secret sauce works.' }).text).toBe('Above all, my method works.')
    expect(humanize({ text: 'It is fast, most notably on phones.' }).text).toBe('It is fast, especially on phones.')
  })

  it('cleans up after a deletion and restores capitals only for a capitalized voice', () => {
    expect(humanize({ text: 'Let\'s face it, the market is slow. We still ship.' })).toMatchObject({
      text: 'The market is slow. We still ship.',
      lexical: [{ find: 'let\'s face it', replace: '', family: 'openers', count: 1 }]
    })
    expect(humanize({ text: 'let\'s face it, the market is slow. we still ship.' }).text).toBe('the market is slow. we still ship.')
    // Not upstream: Python leaves "great., it is fast." here.
    expect(humanize({ text: 'It is great. Notably, it is fast.' }).text).toBe('It is great. It is fast.')
  })

  it('leaves entries removed from the lexicon alone', () => {
    const text = 'Our journey across the landscape is stunning, iconic and a no-brainer, a must-have. You\'re welcome.'
    expect(humanize({ text })).toEqual({ text, invisible: [], typographic: [], lexical: [], structures: [] })
  })

  it('reports calls to action instead of deleting them', () => {
    for (const text of ['Save this for later.', 'Follow for more tips.', 'Hit follow for more.', 'Share this with someone who needs it.',
      'Let me know in the comments.', 'Drop a comment below.', 'Double tap if you agree.', 'Tag someone who needs this.']) {
      const result = humanize({ text })
      expect(result.text).toBe(text)
      expect(result.structures).toEqual([{ id: 'followBait', count: 1 }])
      const asks = (caption: string) => lintCaption({ caption }).findings.find(({ check }) => check === 'oneAsk')
      expect(asks(result.text)).toEqual(asks(text))
    }
    expect(humanize({ text: 'What are your thoughts?' })).toMatchObject({ text: 'What are your thoughts?', structures: [{ id: 'engagementBait', count: 1 }] })
  })

  it('keeps disclosures and Italian text', () => {
    const disclosure = '#ad AI-generated image. As an AI-assisted creator I label it.'
    expect(humanize({ text: disclosure })).toMatchObject({ text: disclosure, lexical: [], structures: [{ id: 'asAnAi', count: 1 }] })
    expect(humanize({ text: 'Un leverageò e il realmente.' }).text).toBe('Un leverageò e il realmente.')
    expect(humanize({ text: 'Perché è così: l’idea è semplice… davvero.' }).text).toBe('Perché è così: l\'idea è semplice... davvero.')
    // Italian words that upstream's lexicon would have swapped.
    const italian = 'Soluzioni innovative, temperature elevate, pagine curate e procedure facilitate.'
    expect(humanize({ text: italian }).text).toBe(italian)
  })

  it('swaps Italian stock phrases without breaking the sentence', () => {
    const cases = {
      'Al giorno d’oggi, la qualità conta. Vale la pena notare che è difficile.': 'Oggi, la qualità conta. È difficile.',
      'Costa troppo. Parliamoci chiaro: nessuno compra.': 'Costa troppo. Nessuno compra.',
      'È stato un game changer.': 'È stato un punto di svolta.',
      'Diciamocelo, il mercato è lento. Noi ci siamo.': 'Il mercato è lento. Noi ci siamo.',
      'diciamocelo, è lento. noi ci siamo.': 'è lento. noi ci siamo.',
      'È un vero game-changer per chi vende online.': 'È un vero punto di svolta per chi vende online.',
      'L’utilizzo dell’app: utilizziamo tutto al fine di vendere.': 'L\'uso dell\'app: usiamo tutto per vendere.',
      'È fondamentale sottolineare che, senza dati, si va a caso.': 'Senza dati, si va a caso.'
    }
    for (const [text, plain] of Object.entries(cases)) expect(humanize({ text }).text).toBe(plain)
    expect(humanize({ text: 'It costs a lot. Here\'s the thing: nobody buys.' }).text).toBe('It costs a lot. Nobody buys.')
    // No swap: each of these would come out broken.
    for (const text of ['Non è un segreto che il mercato sia lento.', 'Viviamo in un mondo sempre più connesso.', 'Siamo nell\'era digitale.',
      'Chiudo alla fine della giornata lavorativa.', 'È di cruciale importanza.', 'Per noi il futuro è adesso.']) expect(humanize({ text }).text).toBe(text)
  })

  it('reports Italian patterns without rewriting them', () => {
    const cases = {
      'Non è solo un corso, è un percorso.': 'notJust', 'Non solo foto, ma anche video.': 'notOnly', 'Non si tratta di talento, si tratta di metodo.': 'isntAbout',
      'Il risultato?\nPiù clienti.': 'theResult', 'Ecco cosa ho imparato.': 'heresWhat', 'Semplice, veloce e gratuito.': 'triad',
      'Come modello linguistico non posso.': 'asAnAi', 'In conclusione, provaci.': 'inSummary', 'Sei d\'accordo?': 'engagementBait',
      'Smetti di scrollare.': 'stopScroll', 'In questo video ti mostro come fare.': 'inThisVideo', 'Seguimi per altri consigli.': 'followBait',
      'Salva questo post per dopo.': 'followBait'
    }
    for (const [text, id] of Object.entries(cases)) {
      expect(humanize({ text }).text).toBe(text)
      expect(structureIds(text)).toEqual([id])
    }
    // A keyword people can type is a real request, and an AI-use disclosure stays.
    for (const text of ['Scrivi GUIDA nei commenti e te la mando.', 'Immagine creata con strumenti come IA e Photoshop.', 'Non è solo colpa tua.']) expect(structureIds(text)).toEqual([])
  })

  it('returns clean text unchanged', () => {
    for (const text of ['Thanks,\nJake', 'Compare A vs. the rest.', 'Hello  world', 'Caption\n.\n.\n.\n#tag', 'My handle has an underscore.',
      'They tried to hack my account.']) {
      expect(humanize({ text })).toEqual({ text, invisible: [], typographic: [], lexical: [], structures: [] })
    }
  })

  it('keeps articles in agreement', () => {
    expect(humanize({ text: 'A crucial step and a captivating hook.' }).text).toBe('An important step and an interesting hook.')
    expect(humanize({ text: 'An invaluable tip from an ultimate guide.' }).text).toBe('A useful tip from a guide.')
    expect(humanize({ text: 'We have a myriad of options and a plethora of tools.' }).text).toBe('We have many options and lots of tools.')
    expect(humanize({ text: 'It is a synergy. Reach will skyrocket.' }).text).toBe('It is an overlap. Reach will grow.')
  })

  it('flags structures for a hand rewrite', () => {
    expect(structureIds('We test, ship, and learn.')).toEqual(['triad'])
    expect(structureIds('#a #b #c #d #e')).toEqual([])
    expect(structureIds('#a #b #c #d #e #f')).toEqual(['hashtagWall'])
    expect(structureIds('THIS WAS HUGE NEWS')).toEqual(['capsShout'])
    expect(structureIds('Big news\nThe result?\nIt works')).toEqual(['theResult'])
    expect(structureIds('Agree?\nMore text')).toEqual(['engagementBait'])
    expect(structureIds('\u{1F680} launch day')).toEqual(['rocket', 'emojiBullets'])
    expect(humanize({ text: 'One two three four. Five six seven eight. Nine ten eleven twelve. Red blue green gold.' }).structures)
      .toEqual([{ id: 'uniformSentences', count: 4, variation: 0 }])
  })

  it('validates input', () => {
    expect(() => humanize({ text: '' })).toThrow()
    expect(() => humanize({ text: 'a'.repeat(20_001) })).toThrow()
    expect(() => humanize({ text: 'a', extra: true } as never)).toThrow()
  })

  it('keeps a lexicon that word boundaries can match', () => {
    const finds = LEXICON.map(([find]) => find)
    const all = [...LEXICON, ...ITALIAN_LEXICON].map(([find]) => find)
    expect(new Set(all).size).toBe(all.length)
    for (const find of all) expect(find).toMatch(/^\p{Ll}.*\p{Ll}$/u)
    // START and END stand in for Python's \b only when a find starts and ends with a letter.
    for (const find of finds) expect(find).toMatch(/^[a-z].*[a-z]$/)
    for (const removed of ['you\'re welcome', 'follow for more', 'double tap if', 'landscape', 'journey', 'must-have', 'no-brainer',
      'underscore', 'hack', 'innovative', 'elevate', 'curate', 'facilitate']) {
      expect(finds).not.toContain(removed)
    }
  })
})
