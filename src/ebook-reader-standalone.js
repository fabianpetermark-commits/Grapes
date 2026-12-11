import './ebook/standalone-config.js'
import { EBOOK_CONFIG } from './ebook/config.js'
import QRCode from 'qrcode'

const TOKEN_KEY = 'ebook-standalone-reader-token-v1'
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60
const status = document.querySelector('#reader-status')
const pairLink = document.querySelector('#pair-start')
const qrCanvas = document.querySelector('#pair-qr')
const requestFrame = document.querySelector('#pair-request-frame')
const statusFrame = document.querySelector('#pair-status-frame')
let requestNonce = ''

function parameter(name) {
  return new URL(window.location.href).searchParams.get(name) || ''
}
function valid(token) { return /^[A-F0-9]{64}$/i.test(token || '') }
function brokerUrl(action, values = {}) {
  if (!EBOOK_CONFIG.transferBrokerUrl) return ''
  const url = new URL(EBOOK_CONFIG.transferBrokerUrl)
  url.searchParams.set('action', action)
  for (const [key, value] of Object.entries(values)) url.searchParams.set(key, value)
  return url.toString()
}
function randomNonce() {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}
function saveToken(token) {
  const value = String(token || '').toUpperCase()
  try { window.localStorage.setItem(TOKEN_KEY, value) } catch {}
  try { document.cookie = TOKEN_KEY + '=' + encodeURIComponent(value) + '; Max-Age=' + TOKEN_TTL_SECONDS + '; Path=/; SameSite=Lax; Secure' } catch {}
}
function savedToken() {
  try {
    const value = window.localStorage.getItem(TOKEN_KEY) || ''
    if (valid(value)) return value
  } catch {}
  try {
    const prefix = TOKEN_KEY + '='
    const cookie = (document.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith(prefix))
    const value = cookie ? decodeURIComponent(cookie.slice(prefix.length)) : ''
    return valid(value) ? value : ''
  } catch { return '' }
}
function forgetToken() {
  try { window.localStorage.removeItem(TOKEN_KEY) } catch {}
  try { document.cookie = TOKEN_KEY + '=; Max-Age=0; Path=/; SameSite=Lax; Secure' } catch {}
}
function openLibrary(token) {
  const url = brokerUrl('reader', { token })
  if (!url) {
    if (status) status.textContent = 'Az önálló E-book broker nincs konfigurálva.'
    return
  }
  window.location.replace(url)
}
function trustedBrokerOrigin(originValue) {
  try {
    const origin = new URL(originValue)
    return origin.protocol === 'https:' && (
      origin.hostname === 'script.google.com' ||
      origin.hostname === 'script.googleusercontent.com' ||
      origin.hostname.endsWith('.googleusercontent.com')
    )
  } catch { return false }
}
function postStartRequest() {
  const actionUrl = brokerUrl('start-reader-pairing')
  if (!actionUrl || !requestFrame) {
    if (status) status.textContent = 'A párosítás nem indítható: nincs beállítva az átviteli broker.'
    return
  }
  requestNonce = randomNonce()
  const fields = {
    action: 'start-reader-pairing',
    nonce: requestNonce,
    returnUrl: EBOOK_CONFIG.appReturnUrl,
    readerUrl: EBOOK_CONFIG.readerPageUrl,
    embed: '1',
  }
  const escape = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
  const inputs = Object.entries(fields).map(([name, value]) =>
    '<input type="hidden" name="' + escape(name) + '" value="' + escape(value) + '">'
  ).join('')
  requestFrame.srcdoc = '<!doctype html><html><body><form method="post" action="' +
    escape(actionUrl) + '">' + inputs + '</form><script>document.forms[0].submit()<\/script></body></html>'
  if (status) status.textContent = 'Biztonságos párosítási QR-kód létrehozása…'
  if (qrCanvas) qrCanvas.hidden = true
}
async function handleBrokerMessage(event) {
  if (!trustedBrokerOrigin(event.origin)) return
  const data = event.data || {}
  if (event.source === statusFrame?.contentWindow && data.type === 'grapes-reader-pairing-complete' && valid(data.token)) {
    saveToken(data.token)
    openLibrary(data.token)
    return
  }
  if (event.source !== requestFrame?.contentWindow) return
  if (String(data.nonce || '').toLowerCase() !== requestNonce) return
  if (data.type === 'grapes-reader-pairing-error') {
    requestNonce = ''
    if (status) status.textContent = String(data.message || 'A párosítás nem sikerült.')
    return
  }
  if (data.type !== 'grapes-reader-pairing-started' || !/^[A-F0-9]{64}$/.test(data.pairingId || '') || !data.qrUrl || !data.statusUrl) return
  try {
    await QRCode.toCanvas(qrCanvas, data.qrUrl, { width: 320, margin: 2, errorCorrectionLevel: 'Q' })
    qrCanvas.hidden = false
    statusFrame.src = data.statusUrl
    requestNonce = ''
    if (status) status.textContent = 'Olvasd be a QR-kódot a telefon E-book alkalmazásával. A kód 5 percig érvényes.'
  } catch (error) {
    if (status) status.textContent = 'A QR-kód megjelenítése nem sikerült: ' + error.message
  }
}
window.addEventListener('message', handleBrokerMessage)

if (parameter('forget') === '1') forgetToken()
const incoming = parameter('reader-token')
if (valid(incoming)) {
  saveToken(incoming)
  openLibrary(incoming)
} else {
  const saved = savedToken()
  if (valid(saved)) openLibrary(saved)
  else if (EBOOK_CONFIG.transferBrokerUrl) postStartRequest()
  else if (status) status.textContent = 'A párosítás és az olvasókönyvtár még nem érhető el: nincs beállítva az önálló átviteli broker.'
}
if (pairLink) pairLink.addEventListener('click', event => {
  event.preventDefault()
  postStartRequest()
})
