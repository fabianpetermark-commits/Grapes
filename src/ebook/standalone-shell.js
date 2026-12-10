import { createGrapesAppShell } from '../ui/grapes-app-shell.js'
import { isDriveConnected, onDriveChange } from './platform.js'

const NAV_ITEMS = [
  { id: 'library', label: 'Könyvtár', icon: 'library' },
  { id: 'share', label: 'Megosztás', icon: 'share' },
  { id: 'reader', label: 'Olvasó', icon: 'reader' },
  { id: 'tools', label: 'Beállítások', icon: 'settings' },
]

/**
 * Adapts the existing standalone E-book DOM to the shared Grapes shell.
 * Feature nodes are moved, never cloned, so their IDs and event listeners stay intact.
 */
export function mountEbookStandaloneShell({ root = document.querySelector('#ebook-app'), navigateToLibrary = async () => false, platform = null } = {}) {
  if (!root) throw new Error('Az E-book alkalmazás gyökéreleme nem található.')
  if (root.dataset.grapesShellMounted === 'true') return root._grapesEbookShell || null

  const manager = root.querySelector('#ebook-manager-view')
  const toolbar = root.querySelector('#ebook-toolbar')
  const hero = manager?.querySelector('.ebook-library__hero')
  const status = manager?.querySelector('#ebook-status')
  const grid = manager?.querySelector('.ebook-library__grid')
  const libraryPanel = grid?.querySelector(':scope > section[aria-labelledby="ebook-list-title"]')
  const readerPanel = manager?.querySelector('#ebook-reader-aside')
  const metadataPanel = manager?.querySelector('#ebook-metadata-panel')
  const receiverPanel = manager?.querySelector('#ebook-receiver-panel')

  if (!manager || !hero || !libraryPanel || !readerPanel || !metadataPanel || !receiverPanel) {
    throw new Error('Az E-Library DOM-szerződése hiányos; a közös navigáció nem indítható el.')
  }

  toolbar?.setAttribute('hidden', '')
  toolbar?.setAttribute('aria-hidden', 'true')

  const viewHost = document.createElement('div')
  viewHost.className = 'ebook-shell-views'
  viewHost.dataset.ebookShellViews = ''
  const views = new Map()
  for (const item of NAV_ITEMS) {
    const view = document.createElement('section')
    view.className = 'ebook-shell-view'
    view.dataset.ebookRoute = item.id
    view.hidden = true
    view.setAttribute('aria-label', item.label)
    views.set(item.id, view)
    viewHost.append(view)
  }
  manager.prepend(viewHost)

  const headings = {
    library: ['Saját könyvtár', 'Könyvtár'],
    share: ['Könyvek megosztása', 'Válaszd ki a könyvet, amelyet QR-kóddal vagy átvételi kóddal szeretnél továbbítani.'],
    reader: ['Olvasó és átvétel', 'Könyvek átvétele párosítási kóddal, illetve támogatott asztali böngészőben USB-s szinkronizálás.'],
    tools: ['Beállítások', 'Az alkalmazás beállításai.'],
  }
  const routeIntro = document.createElement('div')
  routeIntro.className = 'ebook-shell-route-intro'
  const routeTitle = document.createElement('h1')
  const routeDescription = document.createElement('p')
  routeIntro.append(routeTitle, routeDescription)

  const place = (node, route) => { if (node) views.get(route).append(node) }
  hero?.remove()
  status?.remove()
  manager.querySelector('.ebook-library__quick-add')?.remove()
  place(libraryPanel, 'library')
  place(metadataPanel, 'library')
  place(receiverPanel, 'reader')
  place(readerPanel, 'reader')

  const originalGrid = grid
  originalGrid?.remove()

  let shell
  let activeRoute = 'library'
  let routeRequest = 0

  const renderRoute = async (route) => {
    const request = ++routeRequest
    const nextRoute = NAV_ITEMS.some(item => item.id === route.mainRoute) ? route.mainRoute : 'library'
    const mode = manager.dataset.ebookMode
    if (mode === 'organizer' && nextRoute !== 'library') {
      const canLeave = await navigateToLibrary()
      if (request !== routeRequest) return
      if (!canLeave) {
        shell?.navigate({ mainRoute: 'library', page: 'root' })
        return
      }
    }

    activeRoute = nextRoute
    if (nextRoute === 'library') views.get('library').append(libraryPanel, metadataPanel)
    if (nextRoute === 'share') views.get('share').append(routeIntro, libraryPanel)
    for (const [id, view] of views) view.hidden = id !== nextRoute
    if (nextRoute === 'share') {
      const heading = headings.share
      routeTitle.textContent = heading[0]
      routeDescription.textContent = heading[1]
    }
    if (nextRoute === 'reader') {
      receiverPanel.hidden = false
      const isAndroid = root.classList.contains('ebook-library--android')
      const sync = readerPanel.querySelector('.ebook-library__reader-sync')
      if (sync) sync.hidden = isAndroid
      const support = readerPanel.querySelector('#ebook-reader-support')
      if (support && isAndroid) {
        support.hidden = false
        support.textContent = 'Az USB-s könyvtárszinkron Android WebView alatt nem támogatott. Használd a párosítási kódos átvételt.'
      }
    }
    if (nextRoute === 'library') {
      const editor = manager.dataset.ebookMode === 'organizer'
      if (!editor) views.get('library').prepend(libraryPanel)
    }
    if (nextRoute === 'tools') {
      const heading = headings.tools
      routeTitle.textContent = heading[0]
      routeDescription.textContent = heading[1]
      views.get('tools').prepend(routeIntro)
    }
  }

  shell = createGrapesAppShell({
    appName: 'E-Library',
    logoUrl: 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2096%2096%22%3E%0A%20%20%3Cdefs%3E%0A%20%20%20%20%3ClinearGradient%20id%3D%22logo-bg%22%20x1%3D%2212%22%20y1%3D%228%22%20x2%3D%2284%22%20y2%3D%2290%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%0A%20%20%20%20%20%20%3Cstop%20stop-color%3D%22%231d3040%22%20%2F%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%220.55%22%20stop-color%3D%22%230b151e%22%20%2F%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2305080c%22%20%2F%3E%0A%20%20%20%20%3C%2FlinearGradient%3E%0A%20%20%20%20%3ClinearGradient%20id%3D%22grape-surface%22%20x1%3D%2228%22%20y1%3D%2224%22%20x2%3D%2268%22%20y2%3D%2284%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%0A%20%20%20%20%20%20%3Cstop%20stop-color%3D%22%23b5fbff%22%20%2F%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%220.2%22%20stop-color%3D%22%2349edfa%22%20%2F%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%220.58%22%20stop-color%3D%22%2300b8e1%22%20%2F%3E%0A%20%20%20%20%20%20%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2300699f%22%20%2F%3E%0A%20%20%20%20%3C%2FlinearGradient%3E%0A%20%20%20%20%3Cfilter%20id%3D%22logo-shadow%22%20x%3D%22-20%25%22%20y%3D%22-20%25%22%20width%3D%22140%25%22%20height%3D%22150%25%22%3E%0A%20%20%20%20%20%20%3CfeDropShadow%20dx%3D%220%22%20dy%3D%223%22%20stdDeviation%3D%222.5%22%20flood-color%3D%22%23000%22%20flood-opacity%3D%22.65%22%20%2F%3E%0A%20%20%20%20%3C%2Ffilter%3E%0A%20%20%20%20%3Cfilter%20id%3D%22berry-glow%22%20x%3D%22-35%25%22%20y%3D%22-35%25%22%20width%3D%22170%25%22%20height%3D%22180%25%22%3E%0A%20%20%20%20%20%20%3CfeDropShadow%20dx%3D%220%22%20dy%3D%221.5%22%20stdDeviation%3D%221.2%22%20flood-color%3D%22%23003e68%22%20flood-opacity%3D%22.85%22%20%2F%3E%0A%20%20%20%20%3C%2Ffilter%3E%0A%20%20%20%20%3Cg%20id%3D%22grape-cluster%22%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M48%208v12%22%20stroke%3D%22url(%23grape-surface)%22%20stroke-width%3D%226%22%20stroke-linecap%3D%22round%22%20%2F%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M48%2018c-6-6-16-4-16%204%206%204%2012%202%2016-4z%22%20fill%3D%22%2324dce9%22%20stroke%3D%22%239bfbff%22%20stroke-width%3D%22.6%22%20%2F%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22%23005d8e%22%20transform%3D%22translate(0%202.8)%22%3E%0A%20%20%20%20%20%20%20%20%3Ccircle%20cx%3D%2248%22%20cy%3D%2232%22%20r%3D%228%22%20%2F%3E%3Ccircle%20cx%3D%2236%22%20cy%3D%2246%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2260%22%20cy%3D%2246%22%20r%3D%229%22%20%2F%3E%0A%20%20%20%20%20%20%20%20%3Ccircle%20cx%3D%2224%22%20cy%3D%2260%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2248%22%20cy%3D%2260%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2272%22%20cy%3D%2260%22%20r%3D%229%22%20%2F%3E%0A%20%20%20%20%20%20%20%20%3Ccircle%20cx%3D%2236%22%20cy%3D%2274%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2260%22%20cy%3D%2274%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2248%22%20cy%3D%2286%22%20r%3D%228%22%20%2F%3E%0A%20%20%20%20%20%20%3C%2Fg%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22url(%23grape-surface)%22%20stroke%3D%22%239cfcff%22%20stroke-opacity%3D%22.55%22%20stroke-width%3D%22.7%22%20filter%3D%22url(%23berry-glow)%22%3E%0A%20%20%20%20%20%20%20%20%3Ccircle%20cx%3D%2248%22%20cy%3D%2232%22%20r%3D%228%22%20%2F%3E%3Ccircle%20cx%3D%2236%22%20cy%3D%2246%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2260%22%20cy%3D%2246%22%20r%3D%229%22%20%2F%3E%0A%20%20%20%20%20%20%20%20%3Ccircle%20cx%3D%2224%22%20cy%3D%2260%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2248%22%20cy%3D%2260%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2272%22%20cy%3D%2260%22%20r%3D%229%22%20%2F%3E%0A%20%20%20%20%20%20%20%20%3Ccircle%20cx%3D%2236%22%20cy%3D%2274%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2260%22%20cy%3D%2274%22%20r%3D%229%22%20%2F%3E%3Ccircle%20cx%3D%2248%22%20cy%3D%2286%22%20r%3D%228%22%20%2F%3E%0A%20%20%20%20%20%20%3C%2Fg%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22%23fff%22%20opacity%3D%22.7%22%3E%0A%20%20%20%20%20%20%20%20%3Cellipse%20cx%3D%2245.5%22%20cy%3D%2229.5%22%20rx%3D%222.2%22%20ry%3D%221.25%22%20%2F%3E%3Cellipse%20cx%3D%2233.3%22%20cy%3D%2243%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%3Cellipse%20cx%3D%2257.3%22%20cy%3D%2243%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%0A%20%20%20%20%20%20%20%20%3Cellipse%20cx%3D%2221.3%22%20cy%3D%2257%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%3Cellipse%20cx%3D%2245.3%22%20cy%3D%2257%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%3Cellipse%20cx%3D%2269.3%22%20cy%3D%2257%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%0A%20%20%20%20%20%20%20%20%3Cellipse%20cx%3D%2233.3%22%20cy%3D%2271%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%3Cellipse%20cx%3D%2257.3%22%20cy%3D%2271%22%20rx%3D%222.3%22%20ry%3D%221.3%22%20%2F%3E%3Cellipse%20cx%3D%2245.5%22%20cy%3D%2283.5%22%20rx%3D%222.2%22%20ry%3D%221.25%22%20%2F%3E%0A%20%20%20%20%20%20%3C%2Fg%3E%0A%20%20%20%20%3C%2Fg%3E%0A%20%20%3C%2Fdefs%3E%0A%20%20%3Crect%20width%3D%2296%22%20height%3D%2296%22%20rx%3D%2220%22%20fill%3D%22url(%23logo-bg)%22%20%2F%3E%0A%20%20%3Crect%20x%3D%221%22%20y%3D%221%22%20width%3D%2294%22%20height%3D%2294%22%20rx%3D%2219%22%20fill%3D%22none%22%20stroke%3D%22%234d7288%22%20stroke-opacity%3D%22.5%22%20%2F%3E%0A%20%20%3Cuse%20href%3D%22%23grape-cluster%22%20transform%3D%22translate(0%20-3)%22%20filter%3D%22url(%23logo-shadow)%22%20%2F%3E%0A%3C%2Fsvg%3E%0A',
    shellClass: 'grapes-app-shell--ebook',
    navItems: NAV_ITEMS,
    initialRoute: { mainRoute: new URLSearchParams(window.location.search).has('ebook-pair') || new URLSearchParams(window.location.search).has('ebook-reader') ? 'reader' : 'library', page: 'root' },
    mount: root,
    manageHistory: false,
    onLogin: () => root.querySelector('#ebook-drive-connect')?.click(),
    onNavigate: renderRoute,
  })
  root.prepend(shell.element)
  root.dataset.grapesShellMounted = 'true'
  shell.setLoginState({ signedIn: isDriveConnected(), label: isDriveConnected() ? 'Drive csatlakoztatva' : 'Bejelentkezés' })
  const unsubscribe = onDriveChange((connected) => {
    shell.setLoginState({ signedIn: connected, label: connected ? 'Drive csatlakoztatva' : 'Bejelentkezés' })
  })

  // Köti a platform navigate()-jét a shell route rendszeréhez
  if (platform && typeof platform.setNavigateCallback === 'function') {
    platform.setNavigateCallback((target) => {
      const route = target === 'ebook' ? 'library' : target
      if (!NAV_ITEMS.some(item => item.id === route)) return false
      shell.navigate({ mainRoute: route, page: 'root' })
      return true
    })
  }

  const originalDestroy = shell.destroy.bind(shell)
  shell.destroy = () => {
    if (platform && typeof platform.setNavigateCallback === 'function') {
      platform.setNavigateCallback(null)
    }
    unsubscribe()
    delete root.dataset.grapesShellMounted
    delete root._grapesEbookShell
    originalDestroy()
  }
  root._grapesEbookShell = shell
  return shell
}
