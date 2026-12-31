'use strict'
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http')
const { spawn } = require('node:child_process')
const { createStore } = require('./store.cjs')
const { scanner } = require('./scan.cjs')
const homepage = 'http://127.0.0.1:5188/'
const files = path.join(__dirname, '../public')
const mime = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}
function launch(url) {
  console.log(
    '\nKAVACH   /   TEAM BLACK CLOVER\n\nREADY    ' +
      url +
      '\n\nKeep this window open. Press Ctrl+C to stop.\nTraining data only. Never use this demo to release real goods.\n',
  )
  if (process.platform === 'win32')
    spawn(
      path.join(process.env.SystemRoot, 'System32/rundll32.exe'),
      ['url.dll,FileProtocolHandler', url],
      { stdio: 'ignore' },
    ).on('error', () => console.log('Please open the URL printed above.'))
}
async function serve({ port = 5188, folder = path.join(__dirname, '../private-data') } = {}) {
  let base, store
  const reader = scanner()
  const assets = new Map([['/', 'index.html']])
  for (const f of fs.readdirSync(files, { recursive: true })) {
    if (mime[path.extname(f)] && fs.lstatSync(path.join(files, f)).isFile())
      assets.set('/' + f.split(path.sep).join('/'), f)
  }
  const server = http.createServer(async (req, res) => {
    const send = (value, code = 200, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      })
      res.end(Buffer.isBuffer(value) ? value : JSON.stringify(value))
    }
    try {
      if (
        'http://' + req.headers.host !== base ||
        (req.headers.origin && req.headers.origin !== base) ||
        req.headers['sec-fetch-site'] === 'cross-site'
      )
        return send({ error: 'Use the local address.' }, 403)
      const url = req.url.split('?')[0]
      if (req.method === 'GET') {
        const asset = assets.get(url)
        if (asset)
          return send(fs.readFileSync(path.join(files, asset)), 200, mime[path.extname(asset)])
        if (url === '/api/health') return send({ app: 'Kavach', mode: 'local' })
        if (url === '/api/current') return send(await store.current())
        if (url === '/api/ledger') return send(store.ledger())
        return send({ error: 'Page unavailable' }, 404)
      }
      if (req.method !== 'POST' || !/^application\/json\b/i.test(req.headers['content-type'] || ''))
        return send({ error: 'Expected JSON' }, 415)
      let bytes = 0
      const chunks = []
      for await (const part of req) {
        bytes += part.length
        if (bytes > 5700000) return send({ error: 'Image is too large' }, 413)
        chunks.push(part)
      }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (url === '/api/new') return send(await store.newSample(input.amount))
      if (url === '/api/inspect') return send({ credit: await store.readAlert(input.raw) })
      if (url === '/api/check') {
        const scan = await reader.read(input.image)
        const outcome = await store.processSale(scan, input.sale)
        return send({ scan, ...outcome })
      }
      if (url === '/api/lab') {
        const [match, amount, payee, cropped] = await Promise.all(
          ['match', 'amount', 'payee', 'cropped'].map((k) => reader.read(input[k])),
        )
        const lab = store.sandbox()
        try {
          const sample = await store.current()
          // The isolated test database uses the same signed sample as the desk.
          const results = await runChecks(lab, sample, match, amount, payee, cropped)
          return send(results)
        } finally {
          lab.close()
        }
      }
      send({ error: 'Unknown operation' }, 404)
    } catch (e) {
      send(
        {
          error: /^(Choose|Invalid)/.test(e?.message || '')
            ? e.message
            : 'Could not process this request. Try the sample again.',
        },
        400,
      )
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  base = 'http://127.0.0.1:' + server.address().port
  try {
    store = createStore(folder)
  } catch (e) {
    server.close()
    throw e
  }
  return {
    base,
    async close() {
      await new Promise((resolve) => server.close(resolve))
      await reader.close()
      store.close()
    },
  }
}
async function runChecks(lab, sample, match, amount, payee, cropped) {
  const out = []
  const record = async (scan, sale) => out.push((await lab.processSale(scan, sale)).result)
  await record(match, 'B01')
  await lab.remember(sample.raw)
  await record(cropped, 'B02')
  await record(amount, 'B03')
  await record(payee, 'B04')
  await record(match, 'B05')
  await record(match, 'B06')
  return { out, chain: lab.ledger().ok, receiptCount: lab.ledger().items.length }
}
if (require.main === module) {
  serve()
    .then((app) => {
      launch(app.base + '/')
      let closing = false
      async function stop() {
        if (closing) return
        closing = true
        await app.close()
        process.exit(0)
      }
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
    })
    .catch(async (e) => {
      if (e.code === 'EADDRINUSE') {
        try {
          const check = await fetch(homepage + 'api/health', {
            redirect: 'error',
            signal: AbortSignal.timeout(2000),
          }).then((r) => r.json())
          if (check.app === 'Kavach' && check.mode === 'local') {
            launch(homepage)
            console.log('Kavach is already running in another window.')
            return
          }
        } catch {}
        console.error('Port 5188 is busy. Close the app on that port and try again.')
      } else console.error('Startup failed:', e.message)
      process.exitCode = 1
    })
}
module.exports = { serve }
