// How a read mail is written into the Tracker (see the store's
// tracker-scan.js): what happened in a few words with its subject, where it
// came from, and its sender, which "Not a job" learns from. `by` says who
// read it: the rules, the model or the person's AI.
const SAYS = {
  applied: (mail) => (mail.byYou ? 'You applied by mail' : mail.sender.kind === 'board' ? `Applied on ${mail.sender.label}` : 'Application received'),
  replied: (mail) => `${mail.from.name || 'They'} replied`,
  assessment: () => 'Test or assignment',
  interview: () => 'Interview',
  offer: () => 'Offer',
  rejected: () => 'Not moving forward',
}

const fromLabel = (mail) => (mail.sender.label ? `${mail.sender.label} mail` : mail.mine ? 'Your mail' : `Mail from ${mail.sender.domain}`)

export const filed = (group) => ({
  ...group,
  mails: group.mails.map((mail) => ({
    id: mail.id, date: mail.date, kind: mail.kind, from: fromLabel(mail), sender: mail.sender.domain, via: mail.mine ? 'you' : mail.sender.kind,
    text: `${SAYS[mail.kind](mail)}${mail.subject ? `: ${mail.subject}` : ''}`,
  })),
})

// What the person's AI reads, and what waits for it, kept small: the words
// it is shown and what the scan already knew.
export const waiting = (mail) => ({
  id: mail.id, threadId: mail.threadId, date: mail.date, from: mail.from, to: mail.to, subject: mail.subject,
  text: String(mail.text ?? '').slice(0, 500), bulk: Boolean(mail.bulk), mine: Boolean(mail.mine), inThread: Boolean(mail.inThread),
  sender: mail.sender, company: mail.company ?? '', role: mail.role ?? '',
})
