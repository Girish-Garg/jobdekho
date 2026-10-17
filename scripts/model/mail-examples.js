import { seeded } from './random.js'
import { COMPANIES, ROLES, PEOPLE, ATS, BOARDS, TESTS, DAYS, DATES, TIMES } from './mail-words.js'
import { JOB_FAMILIES } from './mail-examples-job.js'
import { NOISE_FAMILIES } from './mail-examples-noise.js'
import { MAIL_KINDS, mailFeatures } from '@jobdekho/core/model/mail-features.js'

// The written mail the shipped mail model learns from: every subject of
// every family (mail-examples-job.js, mail-examples-noise.js) filled a dozen
// times with made-up companies, roles, people and dates, each paired with
// one of its family's opening lines. No real mailbox is read, by JobDekho's
// maintainers or anyone: what the model learns of one person's mail it
// learns on their computer, from their corrections (see the server's
// mail-scan/model.js).
//
//   [{ y, features, group, mail }]
//
// `group` is the family a mail was written from, so a held-out measurement
// keeps a whole family, its subjects and its opening lines, out of
// training, and grades the model on a way of writing it never saw.
const POOLS = { company: COMPANIES, role: ROLES, name: PEOPLE, ats: ATS, board: BOARDS, test: TESTS, day: DAYS, date: DATES, time: TIMES }

// Who sends a family, as core's mail-features.js names the sender's kind;
// the person's own mail comes from their own address.
const SENDER_KIND = { ats: 'ats', board: 'board', test: 'test', company: 'company', personal: 'personal', marketing: 'marketing', you: 'personal' }

// Small changes real mail has: a "Re:" or "Fwd:", shouting, a trailing mark.
const DRESS = [(s) => s, (s) => s, (s) => s, (s) => `Re: ${s}`, (s) => `Fwd: ${s}`, (s) => s.toUpperCase(), (s) => `${s}!`]

export function mailExamples({ perSubject = 12, seed = 1 } = {}) {
  const random = seeded(seed)
  const pick = (list) => list[Math.floor(random() * list.length)]
  const fill = (text) => text.replace(/\{(\w+)\}/g, (_, slot) => pick(POOLS[slot]))
  const examples = []
  ;[...JOB_FAMILIES, ...NOISE_FAMILIES].forEach((family, f) => {
    family.subjects.forEach((subject, s) => {
      for (let n = 0; n < perSubject; n += 1) {
        const mail = {
          subject: pick(DRESS)(fill(subject)),
          text: fill(pick(family.bodies)),
          senderKind: SENDER_KIND[family.sender],
          bulk: random() < family.bulk,
          mine: family.sender === 'you',
          inThread: Boolean(family.thread),
        }
        examples.push({ y: MAIL_KINDS.indexOf(family.kind), features: mailFeatures(mail), group: `${f}`, mail })
      }
    })
  })
  return examples
}
