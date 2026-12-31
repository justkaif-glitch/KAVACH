'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const {
  randomUUID,
  randomInt,
  generateKeyPairSync,
  createPublicKey,
  sign,
  verify,
  createHash,
} = require('node:crypto')
const { dkimVerify } = require('mailauth/lib/dkim/verify.js')
const nodemailer = require('nodemailer')

const shop = 'books@demo'
const sender = 'alerts@kavach.test'
const sha = (data) => createHash('sha256').update(data).digest('hex')
function signingKeys(where) {
  const file = where && path.join(where, 'demo-keys.json')
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const pem = (pair) => pair.privateKey.export({ format: 'pem', type: 'pkcs8' })
  const keys = {
    mail: pem(generateKeyPairSync('rsa', { modulusLength: 2048 })),
    receipts: pem(generateKeyPairSync('ec', { namedCurve: 'prime256v1' })),
  }
  if (file) fs.writeFileSync(file, JSON.stringify(keys), { flag: 'wx', mode: 0o600 })
  return keys
}
function createStore(where, existingKeys) {
  if (where) fs.mkdirSync(where, { recursive: true })
  const keys = existingKeys || signingKeys(where)
  const db = new DatabaseSync(where ? path.join(where, 'kavach.sqlite') : ':memory:')
  db.exec(
    'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS evidence (ref TEXT PRIMARY KEY, raw TEXT NOT NULL, created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS receipt (seq INTEGER PRIMARY KEY, ref TEXT UNIQUE NOT NULL, sale TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, signature TEXT NOT NULL, digest TEXT NOT NULL);',
  )
  const resolverKey = createPublicKey(keys.mail)
    .export({ type: 'spki', format: 'der' })
    .toString('base64')
  const verificationKey = createPublicKey(keys.receipts)
  const jwk = verificationKey.export({ format: 'jwk' })
  const mailer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: 'windows',
    dkim: { domainName: 'kavach.test', keySelector: 'desk', privateKey: keys.mail },
  })
  const resolver = async (name, type) => {
    if (type === 'TXT' && name.toLowerCase().replace(/\.$/, '') === 'desk._domainkey.kavach.test')
      return [['v=DKIM1; k=rsa; p=' + resolverKey]]
    throw Object.assign(Error('Only the offline test sender is supported'), { code: 'ENOTFOUND' })
  }
  async function readAlert(raw) {
    if (typeof raw !== 'string' || raw.length > 32000) return null
    const head = raw.split(/\r?\n\r?\n/)[0]
    if ((head.match(/^dkim-signature:/gim) || []).length !== 1) return null
    const parsed = await dkimVerify(raw, { resolver }).catch(() => null)
    if (
      parsed?.fromFields !== 1 ||
      parsed.headerFrom.length !== 1 ||
      parsed.headerFrom[0] !== sender
    )
      return null
    const sig = parsed.results.find(
      (r) =>
        r.signingDomain === 'kavach.test' &&
        r.selector === 'desk' &&
        r.status.result === 'pass' &&
        r.status.aligned &&
        !r.canonBodyLengthLimited,
    )
    if (!sig) return null
    const body = raw.replace(/\r\n/g, '\n').split('\n\n').slice(1).join('\n\n').trim()
    const parts =
      /^KAVACH TRAINING ONLY\nCredit in paise ([0-9]{3,8})\nReference ([0-9]{12})\nShop books@demo\nNo funds transferred\.$/.exec(
        body,
      )
    return parts ? { amount: Number(parts[1]), ref: parts[2], payee: shop } : null
  }
  async function issue(amount = 50000) {
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 9999999)
      throw Error('Invalid demo amount')
    const ref = Array.from({ length: 12 }, () => randomInt(2, 10)).join('')
    const text = [
      'KAVACH TRAINING ONLY',
      'Credit in paise ' + amount,
      'Reference ' + ref,
      'Shop ' + shop,
      'No funds transferred.',
    ].join('\r\n')
    const msg = await mailer.sendMail({
      from: sender,
      to: 'books@counter.test',
      subject: 'Kavach offline test alert',
      text,
    })
    const raw = msg.message.toString()
    if (!(await readAlert(raw))) throw Error('The test email could not be verified')
    return { ref, amount, raw, payee: shop }
  }
  async function remember(raw) {
    const credit = await readAlert(raw)
    if (!credit) return null
    db.prepare('INSERT OR IGNORE INTO evidence VALUES (?,?,?)').run(credit.ref, raw, Date.now())
    return credit
  }
  async function newSample(amount) {
    const sample = await issue(amount)
    await remember(sample.raw)
    return sample
  }
  async function current() {
    const row = db.prepare('SELECT raw FROM evidence ORDER BY rowid DESC LIMIT 1').get()
    if (!row) return newSample()
    const credit = await readAlert(row.raw)
    if (!credit) throw Error('Invalid stored sample. Please restore its matching test keys.')
    return { ...credit, raw: row.raw }
  }
  function ledger() {
    let last = 'GENESIS',
      ok = true
    const items = db
      .prepare('SELECT * FROM receipt ORDER BY seq')
      .all()
      .map((row, i) => {
        const body = JSON.parse(row.payload)
        const valid =
          body.previous === last &&
          body.ref === row.ref &&
          body.sale === row.sale &&
          row.seq === i + 1 &&
          sha(row.payload + '|' + row.signature) === row.digest &&
          verify(
            'sha256',
            Buffer.from(row.payload),
            { key: verificationKey, dsaEncoding: 'ieee-p1363' },
            Buffer.from(row.signature, 'base64'),
          )
        last = row.digest
        if (!valid) ok = false
        return { ...row, body, valid }
      })
    return { items: items.reverse(), ok, jwk }
  }
  async function processSale(scan, sale) {
    if (!scan || !/^\d{12}$/.test(scan.ref) || !Number.isSafeInteger(scan.amount) || !scan.payee)
      return { result: 'incomplete' }
    const saved = db.prepare('SELECT raw FROM evidence WHERE ref=?').get(scan.ref)
    if (!saved) return { result: 'missing' }
    const match = await readAlert(saved.raw)
    if (!match || match.ref !== scan.ref) return { result: 'unsigned' }
    if (scan.amount !== match.amount) return { result: 'amount', expected: match.amount }
    if (scan.payee !== match.payee) return { result: 'payee', expected: match.payee }
    if (typeof sale !== 'string' || !/^[A-Za-z0-9_-]{1,30}$/.test(sale))
      return { result: 'invalid_order' }
    sale = sale.toUpperCase()
    // No await between BEGIN and COMMIT. The UNIQUE keys protect both the credit and the order.
    db.exec('BEGIN IMMEDIATE')
    try {
      const used = db.prepare('SELECT sale FROM receipt WHERE ref=?').get(match.ref)
      const sameOrder = db.prepare('SELECT ref FROM receipt WHERE sale=?').get(sale)
      if (used || sameOrder) {
        db.exec('ROLLBACK')
        return used ? { result: 'duplicate', sale: used.sale } : { result: 'order_used' }
      }
      const previous =
        db.prepare('SELECT digest FROM receipt ORDER BY seq DESC LIMIT 1').get()?.digest ||
        'GENESIS'
      const payload = JSON.stringify({
        demo: true,
        id: randomUUID(),
        ...match,
        sale,
        created: new Date().toISOString(),
        previous,
      })
      const signature = sign('sha256', Buffer.from(payload), {
        key: keys.receipts,
        dsaEncoding: 'ieee-p1363',
      }).toString('base64')
      const digest = sha(payload + '|' + signature)
      db.prepare('INSERT INTO receipt(ref,sale,payload,signature,digest) VALUES (?,?,?,?,?)').run(
        match.ref,
        sale,
        payload,
        signature,
        digest,
      )
      db.exec('COMMIT')
      return { result: 'accepted', sale, id: JSON.parse(payload).id }
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return {
    sandbox: () => createStore(null, keys),
    issue,
    readAlert,
    remember,
    newSample,
    current,
    ledger,
    processSale,
    close: () => db.close(),
  }
}
module.exports = { createStore, shop }
