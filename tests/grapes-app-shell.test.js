import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('shared Grapes app shell implements the approved brand header', async () => {
  const [source, css, logo] = await Promise.all([
    read('src/ui/grapes-app-shell.js'),
    read('src/ui/grapes-app-shell.css'),
    read('public/grapes-logo.svg'),
  ])
  assert.match(source, /Grapes/)
  assert.match(source, /appName/)
  assert.match(source, /Bejelentkezés/)
  assert.match(source, /grapes-logo\.svg/)
  assert.match(source, /logoUrl = '\.\/grapes-logo\.svg'/)
  assert.match(css, /\.grapes-brand__wordmark/)
  assert.match(css, /\.grapes-brand__app-name/)
  assert.match(css, /\.grapes-app-shell\s*\{[\s\S]*--grapes-page:\s*#F7F3EC/)
  assert.doesNotMatch(css, /^:root\s*\{/m)
  assert.match(logo, /<svg/)
})

test('shared navigation has four top-level items and preserves parent selection on nested routes', async () => {
  const source = await read('src/ui/grapes-app-shell.js')
  assert.match(source, /requires exactly four main navigation items/)
  assert.match(source, /route\.mainRoute/)
  assert.match(source, /history\.pushState/)
  assert.match(source, /addEventListener\('popstate'/)
  assert.match(source, /onNavigate\(route\)/)
  assert.match(source, /item\.icon \|\| item\.glyph/)
  assert.match(source, /manageHistory = true/)
  assert.match(source, /if \(manageHistory\) window\.history\.pushState/)
  assert.match(source, /window\.addEventListener\('popstate', handlePopState\)/)
  assert.doesNotMatch(source, /back-arrow|back-button|Vissza/)
})

test('shared shell exposes login, route and lifecycle integration points', async () => {
  const source = await read('src/ui/grapes-app-shell.js')
  assert.match(source, /onLogin/)
  assert.match(source, /navigate,/)
  assert.match(source, /getRoute:/)
  assert.match(source, /setLoginState/)
  assert.match(source, /destroy\(\)/)
})


test('standalone E-Library uses SVG navigation icons and embeds its brand asset without copying unrelated public files', async () => {
  const [shell, standalone, vite] = await Promise.all([
    read('src/ui/grapes-app-shell.js'),
    read('src/ebook/standalone-shell.js'),
    read('vite.config.js'),
  ])
  assert.match(shell, /createElementNS\('http:\/\/www\.w3\.org\/2000\/svg'/)
  assert.match(shell, /shellClass = ''/)
  assert.match(standalone, /shellClass: 'grapes-app-shell--ebook'/)
  for (const icon of ['library', 'share', 'reader', 'settings']) assert.ok(standalone.includes(`icon: '${icon}'`))
  assert.match(vite, /publicDir: standaloneBuild \? false : 'public'/)
  assert.match(standalone, /logoUrl: 'data:image\/svg\+xml,/)
})


test('standalone E-Library keeps the raw document hidden until the shared shell mounts', async () => {
  const [html, entry] = await Promise.all([
    read('ebook.html'),
    read('src/ebook-standalone.js'),
  ])
  assert.match(html, /id="ebook-app" class="ebook-library ebook-app--booting"/)
  assert.match(html, /#ebook-app\.ebook-app--booting\s*\{\s*visibility:\s*hidden;/)
  assert.match(entry, /mountEbookStandaloneShell\([\s\S]*?\)\s*\n\}\s*catch/)
  assert.match(entry, /finally\s*\{\s*appRoot\?\.classList\.remove\('ebook-app--booting'\)/)
  assert.match(entry, /appRoot\?\.classList\.add\('ebook-app--boot-error'\)/)
})
