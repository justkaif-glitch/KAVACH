'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createStore, shop } = require('../src/store.cjs')
const { scanner, extract } = require('../src/scan.cjs')
const { serve } = require('../src/start.cjs')
const { DatabaseSync } = require('node:sqlite')
const path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os')

function fresh(t) {
  const store = createStore(null)
  t.after(() => store.close())
  return store
}
function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kavach-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('Signed sample passes and a one-digit change fails', async (t) => {
  const s = fresh(t)
  const { raw, ref } = await s.issue()
  assert.deepEqual(await s.readAlert(raw), { ref, amount: 50000, payee: shop })
  assert.equal(
    await s.readAlert(raw.replace('Credit in paise 50000', 'Credit in paise 50001')),
    null,
  )
  assert.equal(await s.readAlert('Unsigned'), null)
  assert.equal(await fresh(t).readAlert(raw), null)
})
test('Offline OCR reads a real PNG and rejects a malformed image', async (t) => {
  const ocr = scanner()
  t.after(() => ocr.close())
  const image = fs.readFileSync(path.join(__dirname, 'sample.png'))
  assert.deepEqual(await ocr.read('data:image/png;base64,' + image.toString('base64')), {
    ref: '732484526586',
    amount: 50000,
    payee: shop,
  })
  await assert.rejects(ocr.read('data:image/png;base64,AA=='))
})
test('Ambiguous fields are not guessed', () => {
  const a = extract('INR 45.5\nTo books@demo\nUTR 999999999999')
  assert.deepEqual(a, { amount: 4550, payee: shop, ref: '999999999999' })
  const b = extract('INR 12\nINR 22.25\nbooks@demo other@demo\nUTR 123456789012\nUTR 444444444444')
  assert.deepEqual(b, { amount: null, payee: null, ref: null })
})
test('Missing alert, incomplete scan, different amount and wrong shop cannot consume a credit', async (t) => {
  const s = fresh(t),
    sample = await s.issue()
  assert.equal((await s.processSale(sample, 'A')).result, 'missing')
  await s.remember(sample.raw)
  for (const [change, why] of [
    [{ ref: null }, 'incomplete'],
    [{ amount: 60000 }, 'amount'],
    [{ payee: 'other@demo' }, 'payee'],
  ]) {
    assert.equal((await s.processSale({ ...sample, ...change }, 'A')).result, why)
  }
  assert.equal((await s.processSale(sample, '??')).result, 'invalid_order')
  assert.equal(s.ledger().items.length, 0)
  assert.equal((await s.processSale(sample, 'A')).result, 'accepted')
  assert.equal((await s.processSale(sample, 'B')).result, 'duplicate')
  assert.equal((await s.processSale(await s.newSample(400), 'a')).result, 'order_used')
})
test('50 concurrent local check requests produce one receipt', async (t) => {
  const s = fresh(t),
    credit = await s.current()
  const calls = Array.from({ length: 50 }, (_, i) => s.processSale(credit, 'X' + i))
  const out = await Promise.all(calls)
  assert.equal(out.filter((x) => x.result === 'accepted').length, 1)
  assert.equal(out.filter((x) => x.result === 'duplicate').length, 49)
  assert.equal(s.ledger().items.length, 1)
  assert.equal(s.ledger().ok, true)
})
test('The test lab uses a separate receipt table', async (t) => {
  const s = fresh(t),
    sample = await s.current()
  const lab = s.sandbox()
  t.after(() => lab.close())
  await lab.remember(sample.raw)
  assert.equal((await lab.processSale(sample, 'LAB')).result, 'accepted')
  assert.equal(s.ledger().items.length, 0)
})
test('Restart keeps keys, receipt links and duplicate protection', async (t) => {
  const dir = folder(t)
  let s = createStore(dir)
  const a = await s.current(),
    b = await s.newSample(15066)
  await s.processSale(a, 'D1')
  await s.processSale(b, 'D2')
  const before = s.ledger()
  assert.equal(before.items[0].body.previous, before.items[1].digest)
  s.close()
  s = createStore(dir)
  t.after(() => s.close())
  assert.equal((await s.current()).ref, b.ref)
  assert.deepEqual(s.ledger(), before)
  assert.equal(s.ledger().ok, true)
  assert.equal((await s.processSale(a, 'D3')).result, 'duplicate')
})
test('A changed receipt fails the chain check', async (t) => {
  const dir = folder(t)
  const s = createStore(dir)
  t.after(() => s.close())
  await s.processSale(await s.current(), 'E1')
  const copy = new DatabaseSync(path.join(dir, 'kavach.sqlite'))
  copy.exec("UPDATE receipt SET payload=replace(payload,'50000','60000')")
  copy.close()
  assert.equal(s.ledger().ok, false)
})
test('Local server exposes only approved assets and accepts its own origin', async (t) => {
  const app = await serve({ port: 0, folder: null })
  t.after(() => app.close())
  const get = (url, init) => fetch(app.base + url, init)
  assert.equal((await (await get('/api/health')).json()).app, 'Kavach')
  assert.equal((await get('/private-data/demo-keys.json')).status, 404)
  assert.equal((await get('/src/store.cjs')).status, 404)
  assert.equal(
    (await get('/api/current', { headers: { origin: 'https://other.example' } })).status,
    403,
  )
  assert.equal((await get('/api/new', { method: 'POST', body: '{}' })).status, 415)
  const { raw } = await (await get('/api/current')).json()
  const response = await get('/api/inspect', {
    method: 'POST',
    headers: { origin: app.base, 'content-type': 'application/json' },
    body: JSON.stringify({ raw }),
  })
  assert.equal((await response.json()).credit.amount, 50000)
})
