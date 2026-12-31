export const en = {
  advanced: 'Advanced options',
  terms: {
    niche: 'The one topic your profile is known for, for one group of people. Example: “quick dinners for students” is a niche, “food” is too broad.',
    audience: 'The people you speak to, described by what they need. Example: “students who cook for themselves for the first time, with little money”.',
    positioning: 'Why someone should follow you and not a similar profile. Example: “only recipes with five ingredients, each with what it costs”.',
    voice: 'How your posts sound, so that people recognise them. Example: “friendly and direct, short sentences, no cooking jargon”.',
    pillars: 'The few themes you come back to, so that people know what to expect. Example: quick recipes, shopping tips, mistakes to avoid.',
    formats: 'Kinds of post you repeat, each with its cadence, which is how often it comes out. Example: “Five ingredients”, one recipe in a short Reel, twice a week.',
    comparison: 'A list of similar profiles found in Research. The AI uses it to tell you apart from them and to assess the niche. Without one it says that the evidence is missing.'
  },
  decision: 'Go means you follow this strategy. No-go means you do not, and the AI no longer uses it for ideas, plans and texts. Undecided blocks nothing.',
  panel: 'With one author you get one proposal. The panel asks Codex and OpenRouter at the same time, so that you can compare two.',
  unsaved: {
    edits: 'You have changes that are not saved. Below you see the saved strategy.',
    first: 'The strategy in the editor is not saved yet.',
    resume: 'Continue editing', discard: 'Discard changes'
  },
  summary: {
    ideas: 'Find ideas', edit: 'Edit',
    noGo: 'You marked this strategy No-go, so the AI does not use it for ideas, plans and texts. Edit it to start again, or change the decision in Compare niches.',
    decide: 'You set it in Compare niches, which appears when you have two workspaces.'
  },
  editor: {
    toSummary: 'Back to the summary', toGuide: 'Back to the three questions',
    who: 'Who you are and who you speak to', what: 'What you publish'
  },
  guided: {
    heading: 'Create your strategy',
    lead: 'Answer three questions. The AI proposes the rest, and you decide what to keep.',
    about: 'First the AI looks on the web for profiles similar to yours. Then it proposes who you speak to, what makes you different, your themes and your kinds of post. You can change everything, before and after saving.',
    niche: 'What is the profile about?', nicheExample: 'Quick dinners for students',
    audience: 'Who is it for? (optional)', audienceExample: 'Students who cook for themselves for the first time',
    goal: 'What should followers do?',
    goals: { none: 'Not sure yet', community: 'Talk with me and come back', contacts: 'Contact me', sales: 'Buy something', traffic: 'Visit my website' },
    sent: 'What is sent to the AI',
    sentSearch: 'What the profile is about, for a web search for similar profiles',
    sentWrite: 'Your answers and the similar profiles found, to write the strategy',
    stored: 'The similar profiles are saved in Research. The strategy is saved only when you save it.',
    paid: 'OpenRouter is paid on your own account. Before sending, SocialithOS shows you the model and its price and asks you to confirm.',
    connect: 'Connect your AI first',
    notConnected: (names: string): string => `Not ready yet: ${names}. Set it up once in Settings, then come back: your answers stay here.`,
    connectAction: 'Connect the AI',
    run: 'Create my strategy with AI', running: 'Creating the strategy…', byHand: 'Write it by hand',
    steps: { search: 'Look for similar profiles', write: 'Write the strategy' },
    checkingModel: 'Checking the AI model…',
    found: (count: number): string => `${count === 1 ? '1 similar profile' : `${count} similar profiles`} suggested by the AI, to verify in Research › Competitors.`,
    notFound: {
      no_results: 'The search found no similar profile with a source, so the strategy starts from your answers alone.',
      invalid_result: 'The search returned nothing usable, so the strategy starts from your answers alone.'
    },
    searchKept: 'The search is done: trying again does not repeat it.',
    invalidNiche: 'What the profile is about cannot be sent as it is written. Type it again as plain text.',
    proposal: 'Your strategy, proposed by the AI', notSaved: 'AI proposal, not saved', assessment: 'How the AI rates this niche',
    save: 'Save as my strategy', edit: 'Edit first', discard: 'Discard',
    replacesOwn: 'You also have a strategy in the editor that is not saved. If you save or edit this proposal, the proposal replaces it. If you discard the proposal, yours stays.',
    saveError: 'The strategy could not be saved. The proposal is still here: try again.'
  }
}

export const it: typeof en = {
  advanced: 'Opzioni avanzate',
  terms: {
    niche: 'L’unico argomento per cui il profilo è conosciuto, per un solo gruppo di persone. Esempio: “cene veloci per studenti” è una nicchia, “cucina” è troppo ampio.',
    audience: 'Le persone a cui parli, descritte da ciò di cui hanno bisogno. Esempio: “studenti che cucinano da soli per la prima volta, con pochi soldi”.',
    positioning: 'Perché seguire te e non un profilo simile. Esempio: “solo ricette con cinque ingredienti, ognuna con quanto costa”.',
    voice: 'Come suonano i tuoi post, così le persone li riconoscono. Esempio: “amichevole e diretto, frasi brevi, niente termini da chef”.',
    pillars: 'I pochi temi su cui torni, così chi ti segue sa cosa aspettarsi. Esempio: ricette veloci, consigli per la spesa, errori da evitare.',
    formats: 'Tipi di post che ripeti, ognuno con la sua frequenza, cioè ogni quanto esce. Esempio: “Cinque ingredienti”, una ricetta in un Reel breve, due volte a settimana.',
    comparison: 'Un elenco di profili simili trovati in Ricerca. L’AI lo usa per distinguerti da loro e per valutare la nicchia. Senza elenco dichiara che le prove mancano.'
  },
  decision: 'Go vuol dire che segui questa strategia. No-go vuol dire che non la segui, e l’AI non la usa più per idee, piani e testi. Da decidere non blocca nulla.',
  panel: 'Con un solo autore ricevi una proposta. Il panel interroga Codex e OpenRouter insieme, così ne confronti due.',
  unsaved: {
    edits: 'Hai modifiche non salvate. Qui sotto vedi la strategia salvata.',
    first: 'La strategia nell’editor non è ancora salvata.',
    resume: 'Continua a modificare', discard: 'Scarta le modifiche'
  },
  summary: {
    ideas: 'Trova idee', edit: 'Modifica',
    noGo: 'Hai segnato questa strategia come No-go, quindi l’AI non la usa per idee, piani e testi. Modificala per ripartire, o cambia la decisione in Confronta nicchie.',
    decide: 'La imposti in Confronta nicchie, che compare quando hai due workspace.'
  },
  editor: {
    toSummary: 'Torna al riepilogo', toGuide: 'Torna alle tre domande',
    who: 'Chi sei e a chi parli', what: 'Cosa pubblichi'
  },
  guided: {
    heading: 'Crea la tua strategia',
    lead: 'Rispondi a tre domande. L’AI propone il resto e tu decidi cosa tenere.',
    about: 'Prima l’AI cerca sul web profili simili al tuo. Poi propone a chi parlare, cosa ti rende diverso, i temi e i tipi di post. Puoi cambiare tutto, prima e dopo il salvataggio.',
    niche: 'Di cosa parla il profilo?', nicheExample: 'Cene veloci per studenti',
    audience: 'A chi si rivolge? (facoltativo)', audienceExample: 'Studenti che cucinano da soli per la prima volta',
    goal: 'Cosa dovrebbe fare chi ti segue?',
    goals: { none: 'Non lo so ancora', community: 'Parlare con me e tornare', contacts: 'Contattarmi', sales: 'Comprare qualcosa', traffic: 'Visitare il mio sito' },
    sent: 'Cosa viene inviato all’AI',
    sentSearch: 'Di cosa parla il profilo, per cercare sul web profili simili',
    sentWrite: 'Le tue risposte e i profili simili trovati, per scrivere la strategia',
    stored: 'I profili simili vengono salvati in Ricerca. La strategia viene salvata solo quando la salvi tu.',
    paid: 'OpenRouter è a pagamento sul tuo account. Prima dell’invio SocialithOS ti mostra il modello e il prezzo e ti chiede conferma.',
    connect: 'Prima collega la tua AI',
    notConnected: (names: string): string => `Non ancora pronto: ${names}. Si configura una volta sola in Impostazioni, poi torna qui: le tue risposte restano.`,
    connectAction: 'Collega l’AI',
    run: 'Crea la mia strategia con l’AI', running: 'Creazione della strategia…', byHand: 'Scrivila a mano',
    steps: { search: 'Cerca profili simili', write: 'Scrive la strategia' },
    checkingModel: 'Controllo del modello AI…',
    found: (count: number): string => `${count === 1 ? '1 profilo simile suggerito' : `${count} profili simili suggeriti`} dall’AI, da verificare in Ricerca › Competitor.`,
    notFound: {
      no_results: 'La ricerca non ha trovato profili simili con una fonte, quindi la strategia parte solo dalle tue risposte.',
      invalid_result: 'La ricerca non ha dato nulla di utilizzabile, quindi la strategia parte solo dalle tue risposte.'
    },
    searchKept: 'La ricerca è già fatta: riprovando non viene ripetuta.',
    invalidNiche: 'Il testo su cosa parla il profilo non si può inviare così com’è. Riscrivilo come testo semplice.',
    proposal: 'La tua strategia, proposta dall’AI', notSaved: 'Proposta AI, non salvata', assessment: 'Come l’AI valuta questa nicchia',
    save: 'Salva come mia strategia', edit: 'Prima modifica', discard: 'Scarta',
    replacesOwn: 'Hai anche una strategia nell’editor non ancora salvata. Se salvi o modifichi questa proposta, la proposta la sostituisce. Se scarti la proposta, la tua resta.',
    saveError: 'Impossibile salvare la strategia. La proposta è ancora qui: riprova.'
  }
}
