import { describe, it, expect } from 'vitest'
import { shippedModel } from '@jobdekho/core/model/weights.js'
import { MAIL_KINDS, mailFeatures } from '@jobdekho/core/model/mail-features.js'
import { mailModel } from '@jobdekho/server/mail-scan/model.js'
import { sortMails } from '@jobdekho/server/mail-scan/decide.js'
import { mailFromEnvelope, withBody } from '@jobdekho/server/mail-scan/parse.js'
import { senderOf } from '@jobdekho/server/mail-scan/senders.js'
import { message } from './fixtures/mailbox.js'
import { JOB_MAILS, PROMO_MAILS, ME } from './fixtures/job-mails.js'

const read = async (raw) => {
  const m = message(raw)
  return withBody(mailFromEnvelope(m, ME), m.source)
}
const judged = (model, mail) => {
  const sender = senderOf(mail.from.address)
  return model.judge({ ...mail, senderKind: mail.mine ? 'personal' : sender.kind, domain: sender.domain })
}
const NO_LESSONS = { domains: new Set(), companies: new Set() }

describe('the shipped mail model', () => {
  it('ships, for the kinds the Tracker files', () => {
    expect(shippedModel('mail')).toMatchObject({ classes: MAIL_KINDS })
    expect(mailFeatures({ subject: 'Your interview with Globex', text: '', senderKind: 'ats', bulk: true }).has('s2:your interview')).toBe(true)
  })

  it('never vetoes a job mail, and is sure every look-alike of a real false positive is not a job', async () => {
    const model = mailModel([])
    for (const raw of JOB_MAILS.slice(0, 9)) {
      const verdict = judged(model, await read(raw))
      expect([raw.id, verdict.kind === 'not-job' && model.sure(verdict.kind, verdict.p)]).toEqual([raw.id, false])
    }
    for (const raw of PROMO_MAILS) {
      const verdict = judged(model, await read(raw))
      expect([raw.id, verdict.kind, model.sure(verdict.kind, verdict.p)]).toEqual([raw.id, 'not-job', true])
    }
  })
})

describe("the person's own layer", () => {
  it('learns a sender the person marked not a job, from a few lessons', async () => {
    const mail = await read({ id: 'n1', from: 'Kestrel Talent <talent@kestrel.example>', subject: 'Next steps for your candidacy', date: '2026-10-10', text: 'We would love to tell you about our new cohort.' })
    const before = judged(mailModel([]), mail)
    const lessons = ['a', 'b', 'c'].map((id) => ({ mailId: id, label: 'not-job', text: 'Next steps for your candidacy', snippet: 'Join our cohort', sender: 'kestrel.example', via: 'company' }))
    const after = judged(mailModel(lessons), mail)
    expect(after.kind).toBe('not-job')
    expect(after.p).toBeGreaterThan(before.kind === 'not-job' ? before.p : 0)
  })
})

describe('deciding who reads each mail', () => {
  it('files what the rules are sure of, drops a look-alike, and asks about job mail no cue names', async () => {
    const mails = [await read(JOB_MAILS[0]), await read(PROMO_MAILS[5]),
      await read({ id: 'n2', from: 'Rahul <rahul@kestrel.example>', subject: 'Next steps for your candidacy', date: '2026-10-10', text: 'Can we set up time to talk about the backend role?' })]
    const { filed, ask } = sortMails(mails, { lessons: NO_LESSONS, model: mailModel([]) })
    expect(filed.map((m) => [m.id, m.kind, m.by])).toEqual([['<gh1@globex>', 'applied', 'rules']])
    expect(ask.map((m) => m.id)).toEqual(['<n2>'])
  })

  it('skips a sender and a company the person said are never an application', async () => {
    const mails = [await read(JOB_MAILS[0]), await read(JOB_MAILS[2])]
    const { filed } = sortMails(mails, { lessons: { domains: new Set(['us.greenhouse-mail.io']), companies: new Set(['initech']) }, model: mailModel([]) })
    expect(filed).toEqual([])
  })
})
