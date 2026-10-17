import { createSelector } from '../ai/select.js'

// Which AI reads the mails the scan could not place: Ollama first when it is
// installed with a model, since then the mail never leaves the computer,
// else the person's usual choice in the usual order (see ai/select.js). The
// model each AI answers with is the one picked for it in Settings.
export function mailSelector(app) {
  const modelFor = async (providerId) => {
    const userId = app.devUser?.sub
    const pref = userId && typeof app.dashboard?.getProviderPref === 'function' ? await app.dashboard.getProviderPref(userId) : null
    return pref?.models?.[providerId] ?? null
  }
  return createSelector(app.ai.detect, async () => 'ollama', modelFor)
}
