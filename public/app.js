'use strict'
const $ = (id) => document.getElementById(id)
const text = (id, value) => {
  $(id).textContent = value
}
const money = (paise) =>
  '₹' +
  (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })
function node(tag, value = '', cls = '') {
  const n = document.createElement(tag)
  n.textContent = value
  n.className = cls
  return n
}
function icon(name, n = node('i')) {
  n.innerHTML = '<svg aria-hidden="true"><use href="/assets/tools.svg#' + name + '"></use></svg>'
  return n
}
document.querySelectorAll('i[data-i]').forEach((n) => icon(n.dataset.i, n))
async function api(path, body) {
  const res = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Request failed.')
  return data
}
function showError(message) {
  text('siteError', message)
  $('siteError').hidden = !message
  if (message) $('siteError').scrollIntoView({ block: 'nearest' })
}
let busy = false
async function run(action) {
  if (busy) return
  busy = true
  showError('')
  const controls = [...document.querySelectorAll('button:enabled, #order, #raw')]
  controls.forEach((n) => (n.disabled = true))
  try {
    await action()
  } catch (e) {
    showError(e.message === 'Failed to fetch' ? 'Start Kavach and reload this page.' : e.message)
  } finally {
    controls.forEach((n) => (n.disabled = false))
    busy = false
    $('verify').disabled = !sample
  }
}
const click = (id, fn) => ($(id).onclick = () => run(fn))
function save(href, name) {
  const link = node('a')
  link.href = href
  link.download = name
  link.click()
}
function saveText(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  save(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}
let sample,
  order = 0
const kinds = ['match', 'amount', 'payee', 'cropped']
function status(title, detail, tone = '') {
  const result = $('result'),
    details = node('div')
  result.className = 'panel result ' + tone
  details.append(node('h3', title), node('p', detail))
  result.replaceChildren(
    icon(tone === 'ok' ? 'circle-check' : tone === 'warn' ? 'triangle-alert' : 'scan-line'),
    details,
  )
  if (tone === 'ok') {
    const link = node('a', 'View receipts', 'link')
    link.href = '#ledger'
    link.append(icon('arrow-right'))
    result.append(link)
  }
}
function reset() {
  status(
    'Ready to scan',
    'Choose a test image, then click Verify payment. A match records one demo receipt.',
  )
}
function choose(kind, upload) {
  $('shot').src = upload || makeTestImage(sample, kind)
  for (const btn of $('cases').children)
    btn.setAttribute('aria-pressed', String(btn.dataset.kind === kind))
  $('saveImg').hidden = !!upload
  reset()
}
function next() {
  $('order').value = 'KV-' + String(++order).padStart(3, '0')
  reset()
}
function restore() {
  $('raw').value = sample.raw
  text(
    'message',
    'Only alerts from this installation can pass. Edits here leave the saved alert unchanged.',
  )
}
function display(data) {
  sample = data
  text('money', money(data.amount))
  text('utr', data.ref)
  text('payee', data.payee)
  text('signed', 'Local DKIM signature valid')
  restore()
  choose('match')
  next()
}
$('new').onclick = () => $('newDialog').showModal()
$('cancel').onclick = () => $('newDialog').close()
$('generate').onsubmit = (event) => {
  event.preventDefault()
  const amount = Math.round($('value').valueAsNumber * 100)
  $('newDialog').close()
  run(async () => display(await api('new', { amount })))
}
$('cases').onclick = (e) => {
  if (!busy && e.target.dataset.kind) choose(e.target.dataset.kind)
}
$('next').onclick = next
$('order').oninput = reset
$('saveImg').onclick = () => save($('shot').src, 'Kavach-test-' + sample.ref + '.png')
$('upload').onclick = () => $('file').click()
function loadImage(file) {
  if (!file) return
  run(async () => {
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 4194304)
      throw Error('Choose a test PNG or JPEG up to 4 MB.')
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(Error('Could not read this file.'))
      reader.readAsDataURL(file)
    })
    const preview = new Image()
    preview.src = data
    await preview.decode()
    if (preview.width * preview.height > 9000000 || Math.max(preview.width, preview.height) > 5000)
      throw Error('Choose a smaller test image, up to 9 megapixels.')
    choose(null, data)
  })
}
$('file').onchange = (e) => {
  loadImage(e.target.files[0])
  e.target.value = ''
}
$('drop').ondragover = (e) => e.preventDefault()
$('drop').ondrop = (e) => {
  e.preventDefault()
  loadImage(e.dataTransfer.files[0])
}

function speak(english, hindi) {
  const lang = $('voice').value
  if (!lang) return
  const missing = () =>
    showError(
      'No compatible offline voice found. Choose a different language or use the on-screen result.',
    )
  const synth = window.speechSynthesis
  const voice = synth
    ?.getVoices()
    .find((v) => v.localService && v.lang.toLowerCase().startsWith(lang))
  if (!voice) {
    missing()
    return
  }
  const msg = new SpeechSynthesisUtterance(lang === 'hi' ? hindi : english)
  msg.voice = voice
  msg.lang = voice.lang
  msg.onerror = (e) => {
    if (!['interrupted', 'canceled'].includes(e.error)) missing()
  }
  synth.cancel()
  synth.speak(msg)
}
window.speechSynthesis?.getVoices()
$('voice').onchange = () => {
  window.speechSynthesis?.cancel()
  showError('')
  icon($('voice').value ? 'volume-2' : 'volume-x', $('voiceIcon'))
  speak('Demo voice is on.', 'डेमो की आवाज़ चालू है।')
}
const outcomes = {
  missing: [
    'No matching alert',
    'There is no signed sample for this reference.',
    'इस नंबर का डेमो अलर्ट नहीं मिला।',
  ],
  incomplete: [
    'Unreadable details',
    'Use a clear image with one amount, reference and payee.',
    'फोटो में पूरी जानकारी नहीं मिली।',
  ],
  amount: [
    'Amount mismatch',
    'Compare the amount with the signed test alert.',
    'डेमो में रकम मेल नहीं खाती।',
  ],
  payee: [
    'Wrong shop',
    'The payee differs from the signed alert.',
    'डेमो में दुकान का पता अलग है।',
  ],
  unsigned: [
    'Invalid alert',
    'The saved alert failed its signature check.',
    'डेमो अलर्ट का सिग्नेचर गलत है।',
  ],
  duplicate: [
    'Already claimed',
    'This reference has a receipt.',
    'यह डेमो पेमेंट पहले इस्तेमाल हो चुका है।',
  ],
  accepted: [
    'Demo payment verified',
    'One signed test receipt was saved.',
    'डेमो पेमेंट की जाँच सफल है।',
  ],
  order_used: [
    'Order already paid',
    'Click Next order to get a fresh order ID.',
    'इस ऑर्डर का डेमो पूरा हो चुका है।',
  ],
  invalid_order: [
    'Check the order ID',
    'Use 1 to 30 letters, numbers, underscores or hyphens.',
    'ऑर्डर नंबर जाँचें।',
  ],
}
click('verify', async () => {
  status('Reading screenshot…', 'OCR runs locally. The first scan may take a few seconds.')
  let data
  try {
    data = await api('check', { image: $('shot').src, sale: $('order').value.trim() })
  } catch (e) {
    status('Scan failed', 'Choose another test image and retry.', 'warn')
    throw e
  }
  const { scan, result, sale, expected } = data
  const [title, explain, hi] = outcomes[result]
  let detail = explain
  const ok = result === 'accepted'
  if (ok)
    detail =
      money(scan.amount) +
      ' · ' +
      scan.payee +
      ' · Order ' +
      sale +
      ' · UTR ' +
      scan.ref +
      '. ' +
      explain
  if (result === 'duplicate')
    detail = 'UTR ' + scan.ref + ' was used for ' + sale + '. No additional receipt was saved.'
  if (result === 'amount')
    detail =
      'Image shows ' + money(scan.amount) + '. The signed alert says ' + money(expected) + '.'
  if (result === 'payee')
    detail = 'Image shows ' + scan.payee + '. The signed alert says ' + expected + '.'
  if (result === 'missing')
    detail = 'UTR ' + scan.ref + ' has no local alert. No receipt was saved.'
  if (result === 'incomplete') {
    const missing = [
      !scan.amount && 'amount',
      !scan.ref && '12-digit reference',
      !scan.payee && 'payee',
    ].filter(Boolean)
    detail = 'Missing or unclear ' + missing.join(', ') + '. Try a full, clear test image.'
  }
  status(title, detail, ok ? 'ok' : 'warn')
  $('result').scrollIntoView({ block: 'nearest' })
  speak(
    ok ? 'Demo only. ' + scan.amount / 100 + ' rupees matched.' : title,
    ok ? 'डेमो में ' + scan.amount / 100 + ' रुपये का मिलान हुआ।' : hi,
  )
  if (ok) await entries()
})
$('raw').oninput = () => text('message', 'Click Check signature to test this copy.')
$('restore').onclick = restore
$('saveMail').onclick = () =>
  saveText($('raw').value.replace(/\r?\n/g, '\r\n'), 'Kavach-test.eml', 'message/rfc822')
$('load').onclick = () => $('mailfile').click()
$('mailfile').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  run(async () => {
    if (file.size > 32000 || !file.name.toLowerCase().endsWith('.eml'))
      throw Error('Choose a Kavach test .eml under 32 KB.')
    $('raw').value = await file.text()
    await inspect()
  })
}
async function inspect() {
  const { credit } = await api('inspect', { raw: $('raw').value.replace(/\r?\n/g, '\r\n') })
  text(
    'message',
    credit
      ? 'Valid local signature · ' +
          money(credit.amount) +
          ' · ' +
          credit.ref +
          ' · ' +
          credit.payee
      : 'Signature check failed. This copy is altered, unsupported or signed with another key.',
  )
}
click('mailcheck', inspect)
click('changed', async () => {
  $('raw').value = sample.raw.replace(
    /(Credit in paise )(\d)/,
    (_, prefix, n) => prefix + (n === '5' ? '6' : '5'),
  )
  $('raw').scrollTop = $('raw').scrollHeight
  await inspect()
})

function row(parent, symbol, title, info, badge, tone) {
  const item = node('div', '', 'row'),
    desc = node('div')
  desc.append(node('strong', title), node('small', info))
  item.append(icon(symbol), desc, node('span', badge, 'pill ' + tone))
  $(parent).append(item)
  return item
}
// Check the exact signed bytes and every link again in the browser.
async function auditChain({ items, jwk, ok }) {
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  )
  const bytes = (str) => new TextEncoder().encode(str)
  let last = 'GENESIS',
    seq = 0
  for (const r of [...items].reverse()) {
    const signed = JSON.parse(r.payload)
    const sig = Uint8Array.from(atob(r.signature), (c) => c.charCodeAt(0))
    if (
      !(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, bytes(r.payload)))
    )
      return false
    if (
      signed.previous !== last ||
      signed.sale !== r.sale ||
      signed.ref !== r.ref ||
      r.seq !== ++seq ||
      !signed.demo
    )
      return false
    const buf = await crypto.subtle.digest('SHA-256', bytes(r.payload + '|' + r.signature))
    last = Array.from(new Uint8Array(buf), (v) => v.toString(16).padStart(2, '0')).join('')
    if (last !== r.digest) return false
  }
  return ok
}
async function entries(manual = false) {
  const data = await api('ledger')
  const { items, jwk } = data
  text('count', items.length)
  text('total', items.length)
  order = Math.max(
    order,
    ...items.map((i) => (/^KV-\d{1,7}$/.test(i.sale) ? Number(i.sale.slice(3)) : 0)),
  )
  text('sum', money(items.reduce((s, r) => s + JSON.parse(r.payload).amount, 0)))
  text('valid', items.length ? 'Checking…' : 'No entries')
  $('rows').replaceChildren()
  if (!items.length) {
    $('rows').append(
      node('p', 'No receipts yet. Verify a matching sample on the Payment desk to create one.'),
    )
    return
  }
  for (const item of items) {
    const body = JSON.parse(item.payload)
    const line = row(
      'rows',
      'receipt-text',
      item.sale + '  ·  ' + money(body.amount),
      'UTR ' + body.ref + '  ·  ' + new Date(body.created).toLocaleString('en-IN'),
      item.valid ? 'Signed' : 'Invalid',
      item.valid ? 'ok' : 'warn',
    )
    const download = node('button', 'Save JSON', 'link')
    download.onclick = () =>
      saveText(
        JSON.stringify({ item, jwk }, null, 2),
        'Kavach-' + item.seq + '.json',
        'application/json',
      )
    line.append(download)
  }
  const valid = await auditChain(data).catch(() => false)
  text('valid', valid ? (manual ? 'Verified again' : 'Verified') : 'Check failed')
  if (!valid)
    showError('This receipt chain could not be verified. Check the local records and keys.')
}
click('audit', () => entries(true))
const checks = [
  ['inbox', 'No alert yet', 'Look up the image before the test alert is registered.', 'missing'],
  ['scan-line', 'Missing reference', 'Scan a screenshot with the UTR cropped out.', 'incomplete'],
  ['image', 'Edited amount', 'Compare an inflated value with the signed amount.', 'amount'],
  ['clover', 'Different shop', 'Check an image addressed to other@demo.', 'payee'],
  ['shield-check', 'First order', 'Match all three fields and sign a receipt.', 'accepted'],
  ['rotate-ccw', 'Second order', 'Try to use the same credit for another order.', 'duplicate'],
]
function renderLab(data, running = false) {
  let passed = 0
  $('checks').replaceChildren()
  checks.forEach(([symbol, title, info, expected], i) => {
    const actual = data?.out[i]
    const success =
      actual === expected && (i !== 4 || data.chain) && (i !== 5 || data.receiptCount === 1)
    if (success) passed++
    const result = actual
      ? success
        ? outcomes[actual][0]
        : 'Unexpected result'
      : running
        ? 'Running…'
        : 'Ready'
    row('checks', symbol, title, info, result, actual ? (success ? 'ok' : 'warn') : '')
  })
  text('score', running ? 'Scanning locally…' : passed + ' / 6 passed')
  $('meter').style.width = (passed / 6) * 100 + '%'
}
click('run', async () => {
  renderLab(null, true)
  try {
    const images = Object.fromEntries(kinds.map((kind) => [kind, makeTestImage(sample, kind)]))
    renderLab(await api('lab', images))
  } catch (e) {
    renderLab()
    throw e
  }
})
function route() {
  let page = location.hash.substring(1)
  if (!['desk', 'alerts', 'ledger', 'lab', 'guide'].includes(page)) page = 'desk'
  for (const section of document.querySelectorAll('.page')) section.hidden = section.id !== page
  for (const a of document.querySelectorAll('.rail nav a,.help'))
    a.classList.toggle('active', a.hash === '#' + page)
  text('crumb', $(page).querySelector('h1').textContent)
  document.title = $('crumb').textContent + ' · Kavach · Black Clover'
  window.scrollTo(0, 0)
  if (page === 'ledger' && sample) run(() => entries())
}
window.addEventListener('hashchange', route)
route()
renderLab()
run(async () => {
  const alert = await api('current')
  await entries()
  display(alert)
})
