import { shippedModel } from '@jobdekho/core/model/weights.js'
import { logits, softmax } from '@jobdekho/core/model/linear.js'
import { MAIL_KINDS, mailFeatures, senderFeature } from '@jobdekho/core/model/mail-features.js'

// The mail model as the scan uses it: the shipped weights (trained on
// written mail, see scripts/model/train-mail.js) plus a layer of the
// person's own, trained here, on their computer, from what they taught the
// scan: "Not a job", a stage moved by hand, and every answer their AI gave
// about a mail (see the store's mail-labels.js). The layer is trained again
// at the start of every scan; it takes a fraction of a second, so it is
// never stored.
//
// The layer adds to the shipped scores rather than replacing them, and
// learns the sender's domain as well, so a newsletter the person marked once
// is known by its sender next time.
const K = MAIL_KINDS.length
const EPOCHS = 8
const RATE = 0.15
const L2 = 1e-3

// A label's stage as the model's kind; 'emailed' says what the person did,
// not what a mail was, so it teaches nothing.
const KIND_OF = { 'not-job': 'not-job', applied: 'applied', replied: 'replied', assessment: 'assessment', interview: 'interview', offer: 'offer', rejected: 'rejected', closed: 'rejected' }

export function featuresOf(mail) {
  const features = mailFeatures(mail)
  if (mail.domain) features.set(senderFeature(mail.domain), 1)
  return features
}

// What a label holds of its mail, as the features read it.
const labelMail = (label) => ({ subject: label.subject ?? label.text ?? '', text: label.snippet ?? '', senderKind: label.via, bulk: label.bulk === true, mine: label.via === 'you', domain: label.sender })

function scores(base, layer, features) {
  const z = base ? logits(base, features) : new Float64Array(K)
  if (!layer) return z
  for (let c = 0; c < K; c += 1) z[c] += layer.bias[c]
  for (const [name, value] of features) {
    const row = layer.rows.get(name)
    if (row) for (let c = 0; c < K; c += 1) z[c] += row[c] * value
  }
  return z
}

// The person's layer from their labels, or null with none to learn from.
export function trainLayer(base, labels) {
  const examples = labels.map((label) => [featuresOf(labelMail(label)), MAIL_KINDS.indexOf(KIND_OF[label.label])]).filter(([, y]) => y >= 0)
  if (!examples.length) return null
  const layer = { rows: new Map(), bias: new Float64Array(K) }
  const rowOf = (name) => layer.rows.get(name) ?? layer.rows.set(name, new Float64Array(K)).get(name)
  for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
    for (const [features, y] of examples) {
      const p = softmax(scores(base, layer, features), base?.temperature ?? 1)
      for (let c = 0; c < K; c += 1) {
        const g = p[c] - (c === y ? 1 : 0)
        layer.bias[c] -= RATE * g
        for (const [name, value] of features) {
          const row = rowOf(name)
          row[c] -= RATE * (g * value + L2 * row[c])
        }
      }
    }
  }
  return layer
}

// { judge(mail) -> { kind, p }, sure(kind, p) } for one scan.
export function mailModel(labels = []) {
  const base = shippedModel('mail')
  const layer = trainLayer(base, labels)
  const thresholds = base?.thresholds ?? {}
  return {
    ready: Boolean(base || layer),
    judge(mail) {
      const p = softmax(scores(base, layer, featuresOf(mail)), base?.temperature ?? 1)
      const top = p.indexOf(Math.max(...p))
      return { kind: MAIL_KINDS[top], p: p[top] }
    },
    sure: (kind, p) => p >= (thresholds[kind] ?? 0.95),
  }
}
