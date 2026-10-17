import { askAboutMail } from './ai-read.js'
import { waiting } from './filing.js'

// The scan's last reader: the person's AI, for the mails neither the rules
// nor the model could settle (see decide.js). Those waiting from earlier
// scans go first, then this scan's; at most `limit` are asked about, and the
// rest wait for the next scan, as do all of them when no AI could answer.
// Every answer becomes a lesson (`learn`), so the person's own model layer
// asks less next time; a mail asked about but not answered is let go, so one
// the AI cannot read is not asked about forever.
//
// Resolves { filed: [mail with kind, company, role, by: 'ai'], pending, answered, failed }.
const NO_AI = 'No AI is set up to read the mails JobDekho could not place by itself. Choose one in Settings, AI CLI; they wait until then.'

export async function askStep({ ask, pending, ai, learn, limit = 36 }) {
  const byId = new Map([...pending, ...ask.map(waiting)].map((mail) => [mail.id, mail]))
  const queue = [...byId.values()]
  if (!queue.length) return { filed: [], pending: [], answered: 0, failed: null }
  if (!ai?.select) return { filed: [], pending: queue, answered: 0, failed: NO_AI }
  const { answers, asked, failed } = await askAboutMail(queue, { select: ai.select, cli: ai.cli, limit })
  learn([...answers].map(([id, answer]) => {
    const mail = byId.get(id)
    return { mailId: id, label: answer.kind, text: mail.subject, snippet: mail.text, sender: mail.sender.domain, via: mail.mine ? 'you' : mail.sender.kind, bulk: mail.bulk, by: 'ai' }
  }))
  const filed = [...answers].filter(([, answer]) => answer.kind !== 'not-job')
    .map(([id, answer]) => ({ ...byId.get(id), kind: answer.kind, company: answer.company, role: answer.role || byId.get(id).role, by: 'ai' }))
  const done = new Set(failed ? answers.keys() : asked.map((mail) => mail.id))
  return { filed, pending: queue.filter((mail) => !done.has(mail.id)), answered: answers.size, failed }
}
