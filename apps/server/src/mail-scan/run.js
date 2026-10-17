import { getMailAccount, recentSubjects } from '@jobdekho/store/mail-log.js'
import { getScanState, noteScan } from '@jobdekho/store/mail-scan-state.js'
import { getMailLessons } from '@jobdekho/store/mail-labels.js'
import { MailError } from '../mail/gmail.js'
import { openGmail } from './mailbox.js'
import { jobMailQuery } from './query.js'
import { mailFromEnvelope, withBody } from './parse.js'
import { worthReading } from './prefilter.js'
import { mailModel } from './model.js'
import { sortMails } from './decide.js'
import { askStep } from './ask-step.js'
import { groupMails } from './group.js'
import { filed } from './filing.js'

// One scan of the person's Gmail into the Tracker. The first reads the whole
// mailbox; each one after reads from two days before the last, so a day
// JobDekho was closed is caught up when it opens, and the overlap is
// harmless: mails already read are known by id (see the store's
// mail-scan-state.js) and a Tracker line by its mail (tracker-scan.js).
//
// Each mail is read by the rules, the model and, for what neither settles,
// the person's AI, in that order (see decide.js and ask-step.js); the model
// is first trained on what the person and their AI taught it (model.js).
// `ai` is { select, cli } for the AI, `progress` hears each step.
const OVERLAP_MS = 2 * 24 * 60 * 60 * 1000
const LOST = 'JobDekho could not read the saved app password. Connect Gmail again in Settings.'

async function readMailbox(box, { query, me, seen, progress }) {
  progress({ step: 'searching' })
  const heads = []
  for await (const message of box.envelopes(await box.search(query))) {
    const mail = mailFromEnvelope(message, me)
    if (!seen.has(mail.id) && worthReading(mail)) heads.push(mail)
  }
  const byUid = new Map(heads.map((mail) => [mail.uid, mail]))
  const read = []
  progress({ step: 'reading', total: heads.length, read: 0 })
  for await (const message of box.bodies([...byUid.keys()])) {
    read.push(await withBody(byUid.get(message.uid), message.source))
    if (read.length % 20 === 0) progress({ step: 'reading', total: heads.length, read: read.length })
  }
  return read
}

async function openFor(store, userId, secrets, open) {
  const account = getMailAccount(store, userId)
  if (!account) throw new MailError('Connect Gmail in Settings first.')
  const password = await secrets.read(account.address, account.keptIn)
  if (!password) throw new MailError(LOST)
  return { account, box: await open({ address: account.address, password }) }
}

export async function scanMail({ store, secrets, dashboard, userId, ai = null, open = openGmail, now = () => new Date(), progress = () => {} }) {
  const state = getScanState(store, userId)
  const { account, box } = await openFor(store, userId, secrets, open)
  const after = state.lastAt ? new Date(Date.parse(state.lastAt) - OVERLAP_MS) : null
  const query = jobMailQuery({ after, subjects: recentSubjects(store, userId, now()) })
  let mails
  try {
    mails = await readMailbox(box, { query, me: account.address, seen: new Set(state.seen), progress })
  } finally {
    await box.close()
  }
  const lessons = getMailLessons(store, userId)
  const { filed: settled, ask } = sortMails(mails, { lessons, model: mailModel(lessons.labels) })
  if (ask.length || state.pending.length) progress({ step: 'asking', total: Math.min(ask.length + state.pending.length, 36) })
  const asked = await askStep({ ask, pending: state.pending, ai, learn: (labels) => dashboard.learnMail(userId, { labels }) })
  progress({ step: 'filing' })
  const groups = groupMails([...settled, ...asked.filed]).map(filed)
  const outcome = await dashboard.applyMailScan(userId, groups)
  noteScan(store, userId, { at: now(), seen: mails.map((mail) => mail.id), found: groups.length, unsure: asked.pending.length, pending: asked.pending })
  return { ...outcome, read: mails.length, found: groups.length, asked: asked.answered, waiting: asked.pending.length, aiError: asked.failed }
}
