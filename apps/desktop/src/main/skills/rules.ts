import type { ContentField } from '../../shared/content-fields'
import type { ContentFormat } from '../../shared/studio'

// The rules AI prompts take from pinned skills, condensed in our own words (docs/SKILL_SPEC.md, section 6). No skill file is loaded into
// a prompt. Each set names the commit it was written from: after a re-pin a test fails until the set is reviewed against the new text.
// Left out on purpose: posting quotas, which the brief decides, and claims about reach.

type RuleSet<Rules> = { commit: string; rules: Rules }

const planRules = {
  angle: 'An angle, not a topic: "Why your first proposal should name a price", not "Proposals".',
  ideaMix: 'Mix them, with teach and opinion most often.',
  plan: [
    'Vary what the posts do: proof (something that happened, with a number), teach (one thing to do today), opinion (a position some will reject), story (a scene with a cost), offer (what the account sells). Teach and opinion most often, offer least, never the same one twice in a row. The cadence of the brief still decides how many posts.',
    "Proof, story and offer need the operator's own facts: the angle says which fact to bring and never invents one.",
    'Unless the brief or the existing slots suggest other times, use hours when the audience is awake and not at work: early evening for consumers, early morning for businesses.'
  ]
}

/** `format` is null while the draft has none. A Reel opens with its own hook; in the other formats the caption's first line is the hook. */
const captionRules: Record<ContentField, (format: ContentFormat | null) => string> = {
  title: (format) => (format === 'reel'
    ? 'The video already has its hook, so do not write a second one: say plainly what the viewer gets from it or can do next.'
    : 'It is the hook: short, concrete and complete before the cut. Open on the most surprising fact, number, cost or mistake in the brief, not on the name of the topic; the search keyword can wait for the description. If the brief has none, make a plain claim it supports.') + ' No greeting, no emoji as the first character, and no request if the description already makes one.',
  description: () => 'Two to six short paragraphs with a blank line between them, no longer than the content needs. Use the phrase people would search for in a normal sentence. One request in the whole caption, title included: save it, send a message, or comment one word that is easy to type. Never promise something in return that the brief does not mention. Emoji only where punctuation would go.',
  hashtags: () => 'They label the topic: each one names something this post is about.'
}

const plainWriting = (contractions: string, phrases: string, patterns: string): string[] => [
  `Plain writing: everyday words${contractions} and sentences of clearly different lengths. The account's voice wins where it differs.`,
  'Punctuate with commas and full stops, never with long dashes. Straight quotes only.',
  `Leave out stock phrases (${phrases}), ${patterns}, lists of exactly three, emoji bullets and openers that tell people to stop scrolling.`,
  'Prefer a fact from the brief to an adjective. Without a fact, say less.'
]

export const SKILL_RULES = {
  'ig-plan': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: planRules },
  'ig-caption': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: captionRules },
  'ig-human': {
    commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6',
    rules: {
      en: plainWriting(', contractions', '"in today\'s fast-paced world", "game-changer", "let that sink in"',
        '"it\'s not just X, it\'s Y", one-line questions such as "The result?"'),
      it: plainWriting(' ("usare", not "utilizzare"; "per", not "al fine di")', '"al giorno d\'oggi", "nel mondo frenetico di oggi", "non è un segreto che", "a 360 gradi"',
        '"non è solo X, è Y", "non solo X ma anche Y", one-line questions such as "Il risultato?", phrases translated word for word from English')
    }
  }
} satisfies Record<string, RuleSet<unknown>>
