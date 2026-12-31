'use strict'
const { createWorker, PSM } = require('tesseract.js')
const { langPath } = require('@tesseract.js-data/eng')
const { createHash } = require('node:crypto')

const one = (values) => (new Set(values).size === 1 ? values[0] : null)
function extract(text) {
  const upper = text
    .toUpperCase()
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
  const refs = Array.from(
    upper.matchAll(
      /\b(?:UTR|REF(?:ERENCE)?|UPI (?:TRANSACTION )?ID)\s*[:#-]?\s*((?:\d[ ]?){12})(?!\d)/g,
    ),
    (m) => m[1].replace(/\s/g, ''),
  )
  const money = Array.from(
    upper.matchAll(/(?:INR|RS\.?|₹)\s*([0-9][\d,]*)(?:\.(\d\d?))?(?![0-9.,])/g),
    (m) => Number(m[1].replaceAll(',', '')) * 100 + Number((m[2] || '').padEnd(2, '0')),
  )
  const ids = Array.from(upper.matchAll(/\b([A-Z0-9_.-]{2,})\s*@\s*([A-Z][A-Z0-9.-]+)\b/g), (m) =>
    (m[1] + '@' + m[2]).toLowerCase(),
  )
  return { ref: one(refs), amount: one(money), payee: one(ids) }
}
function checkImage(data) {
  if (
    typeof data !== 'string' ||
    data.length > 5600000 ||
    !/^data:image\/(png|jpeg);base64,/.test(data)
  )
    throw Error('Choose a PNG or JPEG under 4 MB.')
  const buf = Buffer.from(data.split(',')[1], 'base64')
  let w = 0,
    h = 0
  if (buf.length > 32 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    w = buf.readUInt32BE(16)
    h = buf.readUInt32BE(20)
  } else if (buf[0] === 255 && buf[1] === 216) {
    let i = 2
    while (i + 9 < buf.length && buf[i] === 255) {
      const marker = buf[i + 1]
      if ([192, 193, 194].includes(marker)) {
        h = buf.readUInt16BE(i + 5)
        w = buf.readUInt16BE(i + 7)
        break
      }
      const n = buf.readUInt16BE(i + 2)
      if (n < 2) break
      i += 2 + n
    }
  }
  if (w * h < 1 || w * h > 9000000 || w > 5000 || h > 5000 || buf.length > 4194304)
    throw Error('Invalid or oversized test image. Choose a smaller screenshot.')
  return buf
}
function scanner() {
  let worker,
    tail = Promise.resolve()
  const cache = new Map()
  async function execute(data) {
    const img = checkImage(data)
    const id = createHash('sha256').update(img).digest('hex')
    if (cache.has(id)) return cache.get(id)
    if (!worker) {
      worker = await createWorker('eng', 1, {
        langPath,
        cacheMethod: 'none',
        errorHandler: () => {},
      })
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    }
    const {
      data: { text },
    } = await worker.recognize(img)
    const scan = extract(text)
    if (cache.size >= 12) cache.delete(cache.keys().next().value)
    cache.set(id, scan)
    return scan
  }
  return {
    read(input) {
      const p = tail.then(() => execute(input))
      tail = p.catch(() => {})
      return p
    },
    async close() {
      await tail
      await worker?.terminate()
    },
  }
}
module.exports = { extract, scanner }
