import { toIso } from './timestamp.js'

// Where the mail scan has got to (see the server's mail-scan/run.js), in
// mail-scan.json: when the first scan finished, when the last one did, and
// the ids of the mails already read, so a scan that looks back over days it
// has seen (it always takes two days of overlap) reads none of them twice.
// Only ids: nothing a mail said is kept here.
//
//   { firstAt, lastAt, seen: [messageId], found, unsure, pending: [mail] }
//
// `pending` are the mails waiting for the person's AI to read them (see the
// server's mail-scan/ask-step.js): a scan asks about a few dozen at most, and
// the rest, or all of them when no AI could answer, wait for the next. They
// hold what the AI is shown, the subject and first lines, on this computer.
const MAX_SEEN = 20000
const MAX_PENDING = 300

export function getScanState(store, userId) {
  const record = store.mailScan.get(userId)
  return {
    firstAt: toIso(record?.firstAt) ?? null,
    lastAt: toIso(record?.lastAt) ?? null,
    seen: Array.isArray(record?.seen) ? record.seen : [],
    found: Number.isInteger(record?.found) ? record.found : 0,
    unsure: Number.isInteger(record?.unsure) ? record.unsure : 0,
    pending: Array.isArray(record?.pending) ? record.pending : [],
  }
}

//   scan: { at, seen: [ids read this time], found, unsure, pending? }
export function noteScan(store, userId, scan) {
  const state = getScanState(store, userId)
  const seen = [...new Set([...state.seen, ...scan.seen])].slice(-MAX_SEEN)
  store.mailScan.set(userId, {
    firstAt: state.firstAt ?? toIso(scan.at),
    lastAt: toIso(scan.at),
    seen,
    found: state.found + (scan.found ?? 0),
    unsure: scan.unsure ?? 0,
    pending: (scan.pending ?? state.pending).slice(-MAX_PENDING),
  })
}

// "Scan all my mail again": forget where it got to, so the next scan reads
// the whole mailbox; what is already in the Tracker stays, and no mail is
// added twice (each line knows its mail).
export const resetScan = (store, userId) => store.mailScan.remove(userId)
