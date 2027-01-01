import type { ContentField } from '../../shared/content-fields'
import type { ContentFormat } from '../../shared/studio'

// The rules AI prompts take from pinned skills, condensed in our own words (docs/SKILL_SPEC.md, section 6). No skill file is loaded into
// a prompt. Each set names the commit it was written from: after a re-pin a test fails until the set is reviewed against the new text.
// Left out on purpose: posting quotas, which the brief decides, claims about reach, and the parts of ig-viral that browse Instagram, run
// yt-dlp or read hooks.json.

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

/** How to read what spreads. The limits on facts are in the prompt itself, so they stay when the skill is off. */
const viralRules = {
  trends: [
    'A raw view count is not evidence. Prefer a source that compares a post with what its account usually gets, and quote both figures.',
    'One example is not a pattern: when the source says how many posts or accounts it looked at, the evidence says it too.',
    'Look also at neighbouring niches with the same audience, where formats appear first.',
    "Take the structure of what spreads (opening, format, length), never its wording or script. Each idea is this account's own version, not \"make one like this\"."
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

const request = 'The whole post makes one request: the one in the brief if there is one, otherwise to save it, to follow, or to comment one word that is easy to type. It never promises something in return that the brief does not mention.'
/** The renderer sets how long a scene lasts and how many fit, so the length of a filmed Reel only concerns the script. */
const reelRules = {
  scenes: `One idea for the whole Reel, and one step of it per scene. The first scene is the hook: the claim itself, opening on the most surprising fact or number in the brief, with no greeting and no "in this video". The last one delivers what the first promised, makes the request and repeats a word of the first, so the replay reads on. ${request}`,
  script: 'Open on a spoken version of the hook in eight words or fewer, not on the words of the first scene. Then one line on why it matters to the viewer, then one idea per line, each short enough to say in one breath. End on the payoff and the same request, and echo a word of the hook in the last line. 15 to 45 seconds read aloud: 40 to 120 words.'
}
/** Upstream allows ten slides, the renderer eight. */
const carouselRules = {
  slides: `Six to eight slides when the brief has enough for them, fewer when it does not: never pad. The first is the cover: a headline of six words or fewer that opens on the most surprising fact, and one line of promise. The second can be shown first to some people, so it says why this matters and not how the post is organized. Then one idea per slide, with a headline of three to seven words. The last but one sums up the whole post and makes sense on its own. The last makes the request. ${request}`
}

const plainWriting = (contractions: string, phrases: string, patterns: string): string[] => [
  `Plain writing: everyday words${contractions} and sentences of clearly different lengths. The account's voice wins where it differs.`,
  'Punctuate with commas and full stops, never with long dashes. Straight quotes only.',
  `Leave out stock phrases (${phrases}), ${patterns}, lists of exactly three, emoji bullets and openers that tell people to stop scrolling.`,
  'Prefer a fact from the brief to an adjective. Without a fact, say less.'
]

export const SKILL_RULES = {
  'ig-plan': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: planRules },
  'ig-viral': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: viralRules },
  'ig-caption': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: captionRules },
  'ig-reel': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: reelRules },
  'ig-carousel': { commit: 'd03c56bb598be770c60b201f94237e5d1a4268a6', rules: carouselRules },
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
