import { compactKey } from '@jobdekho/core/company-key.js'
import { readKind } from './kinds.js'
import { companyOf, roleOf } from './company.js'

// Who decides what each mail is, in turn (see the spec): the rules
// (kinds.js), then the model (model.js), then the person's AI for what
// neither is sure of (ai-read.js).
//
// A mail the rules are sure of is filed, unless the model is sure it is not
// a job: that is how "Not a job" on one course mail teaches the scan about
// the next one from another sender. A mail the rules could not settle is
// filed when the model is sure of its kind, dropped when the model is sure
// it is not a job, and otherwise asked about. Mail the person said is never
// an application (a sender, or a company) is skipped before any of it.
//
// Resolves { filed: [mail with kind, company, role, by], ask: [mail] }.
function settle(rules, judged, model) {
  if (!rules) return null
  if (judged && judged.kind === 'not-job' && model.sure('not-job', judged.p)) return null
  if (rules.sure) return { kind: rules.kind, by: 'rules' }
  if (judged && judged.kind !== 'not-job' && model.sure(judged.kind, judged.p)) return { kind: judged.kind, by: 'model' }
  return { ask: true }
}

export function sortMails(mails, { lessons, model }) {
  const theirs = new Set(mails.filter((mail) => mail.mine && mail.threadId).map((mail) => mail.threadId))
  const filed = []
  const ask = []
  for (const mail of mails) {
    const inThread = Boolean(mail.threadId && theirs.has(mail.threadId))
    const rules = readKind(mail, { inThread })
    if (!rules || lessons.domains.has(rules.sender.domain)) continue
    const company = companyOf(mail, rules.sender)
    if (company && lessons.companies.has(compactKey(company))) continue
    const read = { ...mail, inThread, sender: rules.sender, byYou: rules.byYou, company, role: roleOf(mail) }
    const judged = model.ready ? model.judge({ ...read, senderKind: mail.mine ? 'personal' : rules.sender.kind, domain: rules.sender.domain }) : null
    const verdict = settle(rules, judged, model)
    if (!verdict) continue
    if (verdict.ask) ask.push(read)
    else if (company) filed.push({ ...read, kind: verdict.kind, by: verdict.by })
    else ask.push(read)
  }
  return { filed, ask }
}
