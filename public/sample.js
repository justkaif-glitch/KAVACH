'use strict'
function makeTestImage(alert, kind) {
  const canvas = document.createElement('canvas')
  canvas.width = 930
  canvas.height = kind === 'cropped' ? 480 : 790
  const ctx = canvas.getContext('2d')
  const text = (s, y, size, color = '#182635', weight = 500, font = 'Arial') => {
    ctx.font = weight + ' ' + size + 'px ' + font
    ctx.fillStyle = color
    ctx.fillText(s, 60, y)
  }
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 930, canvas.height)
  ctx.fillStyle = '#e2f4ed'
  ctx.fillRect(0, 0, 930, 110)
  text('KAVACH    /    TEST IMAGE ONLY', 70, 38, '#16634c', 700)
  const value = kind === 'amount' ? alert.amount + 450000 : alert.amount
  text('INR ' + (value / 100).toFixed(2), 255, 85, '#162337', 700)
  text('To  ' + (kind === 'payee' ? 'other@demo' : alert.payee), 397, 56)
  if (kind !== 'cropped') {
    text('UTR ' + alert.ref, 523, 56)
    ctx.fillStyle = '#d6dfe0'
    ctx.fillRect(60, 610, 810, 3)
    text('Offline practice. No funds moved.', 710, 40, '#5b6c76', 500)
  }
  return canvas.toDataURL('image/png')
}
