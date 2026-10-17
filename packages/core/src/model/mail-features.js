import { words, content, pairs } from './tokens.js'

// What the mail model reads of one mail (see the server's mail-scan/model.js;
// scripts/model/train-mail.js trains on the same). The kinds it tells apart
// are the ones the Tracker files, and 'not-job' for the rest: a course's
// promotion, a board's alert, a newsletter, a bank's "application".
export const MAIL_KINDS = ['not-job', 'applied', 'replied', 'assessment', 'interview', 'offer', 'rejected']

const BODY_CHARS = 600

// The subject keeps every word, "your" included: "your interview" and
// "interview prep" differ by exactly the words a stop list would drop. The
// body is longer and wordier, so it keeps the content words, at half weight.
//
//   mail: { subject, text, senderKind, bulk, mine, inThread }
export function mailFeatures(mail) {
  const features = new Map()
  const add = (name, value = 1) => features.set(name, Math.max(features.get(name) ?? 0, value))
  add(`k:${mail.senderKind || 'company'}`)
  if (mail.bulk) add('bulk')
  if (mail.mine) add('mine')
  if (mail.inThread) add('thread')
  const subject = words(mail.subject)
  for (const word of subject) add(`s:${word}`)
  for (const pair of pairs(subject)) add(`s2:${pair}`)
  const body = content(String(mail.text ?? '').slice(0, BODY_CHARS))
  for (const word of body) add(`b:${word}`, 0.5)
  for (const pair of pairs(body)) add(`b2:${pair}`, 0.5)
  return features
}

// The sender's own domain, a feature only the person's own layer learns
// (a company's own news, a course site they unsubscribed from in spirit):
// the shipped weights are trained on written mail, whose domains mean nothing.
export const senderFeature = (domain) => `d:${String(domain ?? '').toLowerCase()}`
