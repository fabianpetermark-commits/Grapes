import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../apps-script/ebook-transfer/Code.gs', import.meta.url), 'utf8')

test('broker retains exact Grapes defaults when standalone properties are absent', () => {
  assert.match(source, /DEFAULT_EBOOK_FOLDER_NAME = 'Grapes E-book Library'/)
  assert.match(source, /DEFAULT_EBOOK_RETURN_URL = 'https:\/\/fabianpetermark-commits\.github\.io\/Grapes\/'/)
  assert.match(source, /DEFAULT_EBOOK_READER_URL = 'https:\/\/fabianpetermark-commits\.github\.io\/Grapes\/ebook-reader\.html'/)
  assert.match(source, /ebookSettingList\('EBOOK_ALLOWED_RETURN_URLS', 'EBOOK_ALLOWED_RETURN_URL', DEFAULT_EBOOK_RETURN_URL\)/)
  assert.match(source, /ebookSettingList\('EBOOK_ALLOWED_RETURN_URLS', 'EBOOK_ALLOWED_RETURN_URL', DEFAULT_EBOOK_RETURN_URL\)/)
  assert.match(source, /ebookSettingList\('EBOOK_ALLOWED_READER_URLS', 'EBOOK_READER_RETURN_URL', DEFAULT_EBOOK_READER_URL\)/)
})

test('standalone broker uses isolated Script Properties and blocks unrelated endpoints', () => {
  for (const key of ['EBOOK_FOLDER_NAME','EBOOK_ALLOWED_RETURN_URL','EBOOK_ALLOWED_PARENT_ORIGIN','EBOOK_READER_RETURN_URL','EBOOK_STANDALONE_MODE']) {
    assert.ok(source.includes(key), `Missing broker setting ${key}`)
  }
  assert.match(source, /isStandaloneEbookBroker\(\) && !\['health', 'create', 'download', 'create-reader-pairing', 'start-reader-pairing', 'reader-pair-status', 'approve-reader-pairing', 'pair-reader', 'reader', 'revoke-reader'\]\.includes\(action\)/)
  assert.match(source, /isStandaloneEbookBroker\(\) && !\['create-reader-pairing', 'start-reader-pairing', 'approve-reader-pairing'\]\.includes\(p\.action\)/)
})

test('shared broker validates explicit app allowlists and derives the iframe origin from the validated return URL', () => {
  assert.match(source, /function isAllowedEbookReturnUrl\(value\)/)
  assert.match(source, /function isAllowedEbookReaderUrl\(value\)/)
  assert.match(source, /function ebookParentOriginForUrl\(value\)/)
  assert.match(source, /if \(!isAllowedEbookReturnUrl\(returnUrl\)\)/)
  assert.match(source, /!isAllowedEbookReaderUrl\(returnUrl\)/)
  assert.match(source, /returnUrl: record\.returnUrl \|\| ebookReaderReturnUrl\(\)/)
  assert.match(source, /readerPairingCompletePage\(token, record\.returnUrl \|\| ebookReaderReturnUrl\(\)\)/)
  assert.match(source, /record\.returnUrl \|\| ebookReaderReturnUrl\(\)/)
})

test('standalone reader has a unique token key and configurable broker target', async () => {
  const reader = await readFile(new URL('../src/ebook-reader-standalone.js', import.meta.url), 'utf8')
  assert.match(reader, /ebook-standalone-reader-token-v1/)
  assert.match(reader, /EBOOK_CONFIG\.transferBrokerUrl/)
  assert.doesNotMatch(reader, /grapes-ebook-reader-token|AKfycb/)
})

test('standalone build does not inherit Grapes OAuth configuration and builds at its own root', async () => {
  const [config, vite] = await Promise.all([
    readFile(new URL('../src/ebook/standalone-config.js', import.meta.url), 'utf8'),
    readFile(new URL('../vite.config.js', import.meta.url), 'utf8'),
  ])
  assert.match(config, /env\.VITE_EBOOK_STANDALONE_GOOGLE_CLIENT_ID \|\| env\.VITE_GOOGLE_CLIENT_ID/)
  assert.match(config, /env\.VITE_EBOOK_STANDALONE_PICKER_API_KEY \|\| env\.VITE_GOOGLE_PICKER_API_KEY/)
  assert.match(config, /env\.VITE_EBOOK_STANDALONE_GOOGLE_APP_ID \|\| env\.VITE_GOOGLE_APP_ID/)
  assert.match(config, /env\.VITE_EBOOK_STANDALONE_BOOKS_API_KEY \|\| env\.VITE_GOOGLE_BOOKS_API_KEY/)
  assert.match(config, /env\.VITE_EBOOK_STANDALONE_TRANSFER_BROKER_URL \|\| env\.VITE_EBOOK_TRANSFER_BROKER_URL/)
  assert.match(vite, /standaloneBuild \? \(process\.env\.VITE_EBOOK_STANDALONE_BASE \|\| '\/'\)/)
  assert.match(vite, /standaloneBuild\s*\?\s*\{/)
})


test('reader starts pairing with a one-time QR token and phone approval creates a 30-day reader token', () => {
  assert.match(source, /function startReaderPairingPage\(p\)/)
  assert.match(source, /function readerPairStatusPage\(p\)/)
  assert.match(source, /function approveReaderPairingPage\(p\)/)
  assert.match(source, /READER_PAIRING_TTL_MS = 5 \* 60 \* 1000/)
  assert.match(source, /READER_TOKEN_TTL_MS = 30 \* 24 \* 60 \* 60 \* 1000/)
  assert.match(source, /status: 'pending'/)
  assert.match(source, /record\.status === 'paired'/)
  assert.match(source, /record\.expiresAt = Date\.now\(\) \+ READER_TOKEN_TTL_MS|expiresAt: Date\.now\(\) \+ READER_TOKEN_TTL_MS/)
})
