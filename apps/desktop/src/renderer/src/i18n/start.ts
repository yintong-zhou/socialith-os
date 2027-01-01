export const en = {
  title: 'Your first post',
  about: 'Four steps from an empty workspace to your first post. In each one the AI prepares a proposal: you choose what to keep, and nothing is published until you say so. You can also do every step by hand.',
  progress: (done: number, total: number): string => `${done} of ${total} done`,
  done: 'Done',
  here: 'You can do it right here, below.',
  steps: {
    strategy: {
      label: 'Strategy', title: 'Choose what the profile is about', action: 'Create the strategy',
      body: 'Say your topic, who it is for and what you want to get from it. The AI looks at similar profiles and writes the strategy with you.'
    },
    ideas: {
      label: 'Ideas', title: 'Find what to talk about', action: 'Find ideas',
      body: 'The AI starts from your strategy and suggests posts, each with a source. You keep the ones you like.'
    },
    plan: {
      label: 'Plan', title: 'Decide what goes out and when', action: 'Plan the first week',
      body: 'The AI spreads your ideas over the week. You check the slots and add the ones you want.'
    },
    post: {
      label: 'First post', title: 'Make the first post', action: 'Create the first post',
      body: 'Open the first slot of the plan: the AI suggests the text, you complete it and approve it.'
    }
  }
}

export const it: typeof en = {
  title: 'Il tuo primo post',
  about: 'Quattro passi da un workspace vuoto al primo post. In ognuno l’AI prepara una proposta: scegli tu cosa tenere, e nulla viene pubblicato finché non lo decidi tu. Puoi anche fare ogni passo a mano.',
  progress: (done: number, total: number): string => `${done} di ${total} completati`,
  done: 'Completato',
  here: 'Puoi farlo qui sotto.',
  steps: {
    strategy: {
      label: 'Strategia', title: 'Scegli di cosa parla il profilo', action: 'Crea la strategia',
      body: 'Di’ il tuo argomento, a chi ti rivolgi e cosa vuoi ottenere. L’AI guarda i profili simili e scrive la strategia con te.'
    },
    ideas: {
      label: 'Idee', title: 'Trova di cosa parlare', action: 'Trova idee',
      body: 'L’AI parte dalla tua strategia e propone dei post, ognuno con una fonte. Tu tieni quelli che ti convincono.'
    },
    plan: {
      label: 'Piano', title: 'Decidi cosa esce e quando', action: 'Pianifica la prima settimana',
      body: 'L’AI distribuisce le idee nella settimana. Tu controlli gli slot e aggiungi quelli che vuoi.'
    },
    post: {
      label: 'Primo post', title: 'Crea il primo post', action: 'Crea il primo post',
      body: 'Apri il primo slot del piano: l’AI suggerisce i testi, tu completi il post e lo approvi.'
    }
  }
}
