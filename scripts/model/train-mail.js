import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MODEL_VERSIONS } from '@jobdekho/core/model/version.js'
import { MAIL_KINDS } from '@jobdekho/core/model/mail-features.js'
import { logits, softmax } from '@jobdekho/core/model/linear.js'
import { fitShipped, fitTrained } from './cross-validate.js'
import { fitTemperature } from './calibrate.js'
import { compactModel } from './compact.js'
import { hash, FOLDS, SEED } from './random.js'
import { mailExamples } from './mail-examples.js'

// The shipped mail model: trained on written mail only (mail-examples.js),
// so its job is a conservative first opinion; the person's own layer, trained
// on their computer from their corrections and their AI's answers, is what
// makes it theirs (see the server's mail-scan/model.js).
//
// Measured out of fold by family: no subject or opening line of a held-out
// family was trained on, which is the nearest written mail comes to mail the
// model has never seen. The temperature never goes below 1: written mail is
// tidier than real mail, and scores fitted on it would be sharper than real
// mail earns. Each kind gets the lowest score threshold at which at least
// 98 in 100 held-out mails it took were right; a kind that cannot reach that
// gets 0.99, so the model hardly ever acts on it alone.
export const MAIL_SPEC = {
  name: 'mail', version: MODEL_VERSIONS.mail, classes: MAIL_KINDS, minCount: 3, cut: 0.02,
  hp: { epochs: 20, rate: 0.2, l2: 3e-4, seed: SEED },
}
const PRECISION = 0.98
const MIN_SUPPORT = 10

const foldOf = (group) => hash(group) % FOLDS

export function heldOutScores(examples) {
  const out = new Array(examples.length)
  for (let k = 0; k < FOLDS; k += 1) {
    const model = fitShipped(examples.filter((e) => foldOf(e.group) !== k), MAIL_SPEC)
    examples.forEach((e, i) => { if (foldOf(e.group) === k) out[i] = logits(model, e.features) })
  }
  return out
}

export function thresholdsFor(examples, scores, temperature) {
  const probs = scores.map((z) => softmax(z, temperature))
  const thresholds = {}
  MAIL_KINDS.forEach((kind, c) => {
    for (let t = 0.6; t < 0.995; t += 0.01) {
      const taken = probs.map((p, i) => [p, i]).filter(([p]) => p.indexOf(Math.max(...p)) === c && p[c] >= t)
      const right = taken.filter(([, i]) => examples[i].y === c).length
      if (taken.length >= MIN_SUPPORT && right / taken.length >= PRECISION) { thresholds[kind] = Math.round(t * 100) / 100; return }
    }
    thresholds[kind] = 0.99
  })
  return thresholds
}

export function trainMail() {
  const examples = mailExamples({ seed: SEED })
  const scores = heldOutScores(examples)
  const ys = examples.map((e) => e.y)
  const temperature = Math.max(1, fitTemperature(scores, ys))
  const thresholds = thresholdsFor(examples, scores, temperature)
  const right = scores.filter((z, i) => z.indexOf(Math.max(...z)) === ys[i]).length
  const { vocab, W, typical } = fitTrained(examples, MAIL_SPEC)
  const weights = compactModel({ ...MAIL_SPEC, vocab, W, typical, temperature, thresholds }, { cut: MAIL_SPEC.cut })
  return { weights, metrics: { examples: examples.length, heldOutAccuracy: Math.round((right / examples.length) * 1000) / 1000, temperature, thresholds, features: weights.features.length } }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { weights, metrics } = trainMail()
  writeFileSync(new URL('../../packages/core/src/model/weights/mail.json', import.meta.url), `${JSON.stringify(weights)}\n`)
  console.log(JSON.stringify(metrics, null, 2))
}
