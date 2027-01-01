/** Notes of Overview, Analytics, Settings and the activity menu. */
export const en = {
  overview: {
    page: 'The active workspace at a glance: its results, what it needs from you now and what comes next. It uses only what is saved on this computer.',
    median: 'The median is the value in the middle: half of the posts did better and half did worse, so one lucky post does not distort it. Posts are compared 7 days after publishing, when all of them have had the same time.',
    reach: 'Reach is never added up across accounts: a person who saw posts of two accounts would count twice.',
    actions: 'Drafts to review, approved posts to publish by hand, and numbers to read. Open readings come first, because a missed one cannot be recovered.',
    upcoming: 'The next five items of the plan. A slot is a place reserved in the plan for a post still to be made or finished. An approved post past its time moves to Next actions.'
  },
  analytics: {
    page: 'SocialithOS does not read Instagram for you. Record each post after you publish it, then copy its numbers here after 24 hours, 72 hours and 7 days.',
    howToRead: 'How to read the metrics',
    windows: {
      title: 'Reading windows',
      body: 'The numbers of a post keep growing, so every post is read at the same three ages. Each reading stays open only for some hours around that moment, and a missed one cannot be recovered. Overview uses the 7-day reading.'
    },
    counts: {
      title: 'Reach, saves and shares',
      body: 'Reach is how many different accounts saw the post: a person who opens it five times counts once. Saves and shares are how many times it was saved or shared.'
    },
    rates: {
      title: 'Engagement and rates',
      body: 'Engagement adds up likes, comments, saves and shares. A rate divides a number by the reach: 8 saves with a reach of 200 are a save rate of 4%.'
    },
    quality: {
      title: 'Estimated and missing',
      body: 'Estimated is an approximation: Instagram itself says so of reach, and every rate depends on it. Missing means that the number could not be read, and it is never counted as zero.'
    },
    version: 'The text of the post as you approved it in Publishing. It links the numbers to exactly what went out.',
    permalink: 'On Instagram, open the post and copy its link from the share menu.',
    boosted: 'A post you paid Instagram to show to more people. Overview leaves it out, because paid results do not compare with the others.'
  },
  settings: {
    profile: 'What this app calls you. It is not an online account, and it has nothing to do with your Instagram username.',
    providers: 'SocialithOS has no AI of its own: it uses the one you already have. A provider is the company or service that answers. If you have both plans, start with Codex: every section uses it unless you choose another.',
    codex: 'Codex is the AI program of OpenAI, the company behind ChatGPT. It runs on this computer and signs in with your ChatGPT account.',
    claude: 'Claude Code is the AI program of Anthropic, the company behind Claude. It runs on this computer and signs in with your Claude account.',
    executable: (agent: string): string => `The file that starts ${agent} on this computer. SocialithOS looks for it in the usual folders: if it finds one, press “Use detected path”.`,
    openRouter: 'An online service that offers the models of many companies with a single key. You do not need it if you use Codex or Claude Code.',
    elevenLabs: 'An online service that reads a text aloud with a synthetic voice. You need it only to add a voice to a Reel.',
    apiKey: 'A secret code that lets this app use your account on that service. You create it on its site and paste it here once.',
    models: 'A model is the version of the AI that answers. Reasoning effort is how much it works on a question first: more effort takes longer and uses more of your plan. If you are not sure, keep the defaults.',
    skills: 'A skill is a set of written instructions that an AI follows for one job, such as writing a caption. These come from third parties, and each one was audited and pinned to one version. An AI can read the full instructions only if you allow it the tool for that.',
    mcp: 'MCP lets another AI program on this computer, such as Claude Code in your own terminal, work on one workspace. The AI features inside SocialithOS do not need it, so you can leave it off.',
    mcpClients: 'A client is the program you connect. It can use only the tools you tick, in this workspace. No tool can approve or publish a post.',
    mcpAudit: 'What the connected programs did, or tried to do, in this workspace. The access you granted or revoked is here too.',
    logs: 'You need this page only when something does not work. Select the entries around that time, then ask the AI below what they mean.'
  },
  activity: 'A run is one job you started, such as an AI answer or a video to render. It goes on while you use the other pages of the app.'
}

export const it: typeof en = {
  overview: {
    page: 'Il workspace attivo a colpo d’occhio: i risultati, cosa richiede la tua attenzione e cosa viene dopo. Usa solo ciò che è salvato su questo computer.',
    median: 'La mediana è il valore che sta in mezzo: metà dei post è andata meglio e metà peggio, quindi un solo post fortunato non la falsa. I post si confrontano a 7 giorni dalla pubblicazione, quando tutti hanno avuto lo stesso tempo.',
    reach: 'La copertura non si somma mai tra gli account: chi ha visto i post di due account verrebbe contato due volte.',
    actions: 'Bozze da rivedere, post approvati da pubblicare a mano e numeri da leggere. Le letture aperte vengono prima, perché una lettura saltata non si recupera.',
    upcoming: 'I prossimi cinque elementi del piano. Uno slot è un posto riservato nel piano per un post ancora da creare o da finire. Un post approvato con l’orario già passato va in Prossime azioni.'
  },
  analytics: {
    page: 'SocialithOS non legge Instagram al posto tuo. Registra ogni post dopo averlo pubblicato, poi copia qui i suoi numeri dopo 24 ore, 72 ore e 7 giorni.',
    howToRead: 'Come leggere le metriche',
    windows: {
      title: 'Finestre di lettura',
      body: 'I numeri di un post continuano a crescere, quindi ogni post si legge alle stesse tre età. Ogni lettura resta aperta solo per alcune ore attorno a quel momento, e una lettura saltata non si recupera. La Panoramica usa quella a 7 giorni.'
    },
    counts: {
      title: 'Copertura, salvataggi e condivisioni',
      body: 'La copertura è quanti account diversi hanno visto il post: chi lo apre cinque volte conta una volta sola. Salvataggi e condivisioni sono quante volte è stato salvato o condiviso.'
    },
    rates: {
      title: 'Interazioni e tassi',
      body: 'Le interazioni sommano mi piace, commenti, salvataggi e condivisioni. Un tasso divide un numero per la copertura: 8 salvataggi con una copertura di 200 sono un tasso di salvataggio del 4%.'
    },
    quality: {
      title: 'Stimato e mancante',
      body: 'Stimato è un’approssimazione: lo dichiara Instagram stesso per la copertura, e ogni tasso dipende da quella. Mancante significa che non è stato possibile leggere il numero, e non viene mai contato come zero.'
    },
    version: 'Il testo del post così come l’hai approvato in Pubblicazione. Collega i numeri esattamente a ciò che è uscito.',
    permalink: 'Su Instagram apri il post e copia il link dal menu di condivisione.',
    boosted: 'Un post che hai pagato per farlo mostrare da Instagram a più persone. La Panoramica lo esclude, perché i risultati a pagamento non si confrontano con gli altri.'
  },
  settings: {
    profile: 'Il nome con cui ti chiama questa app. Non è un account online e non c’entra con il tuo nome utente di Instagram.',
    providers: 'SocialithOS non ha un’AI propria: usa quella che hai già. Un provider è l’azienda o il servizio che risponde. Se hai entrambi i piani, inizia da Codex: ogni sezione usa quello, se non ne scegli un altro.',
    codex: 'Codex è il programma AI di OpenAI, l’azienda di ChatGPT. Gira su questo computer e accede con il tuo account ChatGPT.',
    claude: 'Claude Code è il programma AI di Anthropic, l’azienda di Claude. Gira su questo computer e accede con il tuo account Claude.',
    executable: (agent: string): string => `Il file che avvia ${agent} su questo computer. SocialithOS lo cerca nelle cartelle abituali: se lo trova, premi “Usa percorso rilevato”.`,
    openRouter: 'Un servizio online che offre i modelli di molte aziende con una sola key. Non ti serve se usi Codex o Claude Code.',
    elevenLabs: 'Un servizio online che legge un testo ad alta voce con una voce sintetica. Ti serve solo per dare una voce a un Reel.',
    apiKey: 'Un codice segreto che permette a questa app di usare il tuo account su quel servizio. Lo crei sul suo sito e lo incolli qui una volta.',
    models: 'Un modello è la versione dell’AI che risponde. Il livello di ragionamento è quanto lavora sulla domanda prima di rispondere: più è alto, più tempo richiede e più consuma il tuo piano. Se hai dubbi, lascia i predefiniti.',
    skills: 'Una skill è un insieme di istruzioni scritte che un’AI segue per un compito, come scrivere una didascalia. Queste sono di terze parti, e ognuna è stata verificata e bloccata a una versione. Un’AI può leggere le istruzioni complete solo se le consenti lo strumento apposito.',
    mcp: 'MCP permette a un altro programma AI su questo computer, come Claude Code nel tuo terminale, di lavorare su un workspace. Le funzioni AI dentro SocialithOS non ne hanno bisogno, quindi puoi lasciarlo spento.',
    mcpClients: 'Un client è il programma che colleghi. Può usare solo gli strumenti che selezioni, in questo workspace. Nessuno strumento può approvare o pubblicare un post.',
    mcpAudit: 'Cosa hanno fatto, o provato a fare, i programmi collegati in questo workspace. Ci sono anche gli accessi che hai concesso o revocato.',
    logs: 'Questa pagina ti serve solo quando qualcosa non funziona. Seleziona le voci di quel momento, poi chiedi all’AI qui sotto cosa significano.'
  },
  activity: 'Ogni lavoro è qualcosa che hai avviato tu, come una risposta dell’AI o un video da creare. Continua mentre usi le altre pagine dell’app.'
}
