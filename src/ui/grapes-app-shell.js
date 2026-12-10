import { create } from './dom.js'
import './grapes-app-shell.css'

const DEFAULT_NAV = [
  { id: 'library', label: 'Könyvtár', icon: '▤' },
  { id: 'share', label: 'Megosztás', icon: '↗' },
  { id: 'reader', label: 'Olvasó', icon: '▣' },
  { id: 'tools', label: 'Eszközök', icon: '⚙' },
]

/**
 * Mounts the shared Grapes application frame.
 * Nested routes must carry their parent mainRoute so the bottom navigation
 * remains active while a detail/editor subpage is displayed.
 */
export function createGrapesAppShell({
  appName,
  logoUrl = './grapes-logo.svg',
  navItems = DEFAULT_NAV,
  initialRoute = { mainRoute: navItems[0]?.id || 'home', page: 'root' },
  onLogin = () => {},
  onNavigate = () => {},
  mount = document.body,
  manageHistory = true,
  shellClass = '',
} = {}) {
  if (!appName?.trim()) throw new TypeError('A Grapes app shell requires an appName.')
  if (!Array.isArray(navItems) || navItems.length !== 4) {
    throw new TypeError('The Grapes mobile shell requires exactly four main navigation items.')
  }

  const header = create('header', { class: 'grapes-app-header' })
  const brand = create('div', { class: 'grapes-brand' }, [
    create('img', { class: 'grapes-brand__logo', src: logoUrl, alt: '' }),
    create('span', { class: 'grapes-brand__names' }, [
      create('span', { class: 'grapes-brand__wordmark', textContent: 'Grapes' }),
      create('span', { class: 'grapes-brand__app-name', textContent: appName }),
    ]),
  ])
  const login = create('button', {
    class: 'grapes-login',
    type: 'button',
    textContent: 'Bejelentkezés',
    dataset: { action: 'login' },
  })
  login.addEventListener('click', onLogin)
  header.append(brand, login)

  const nav = create('nav', { class: 'grapes-bottom-nav', ariaLabel: 'Fő navigáció' })
  const buttons = new Map()
  for (const item of navItems) {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.setAttribute('class', 'grapes-bottom-nav__icon')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('aria-hidden', 'true')
    icon.setAttribute('fill', 'none')
    icon.setAttribute('stroke', 'currentColor')
    icon.setAttribute('stroke-width', '1.8')
    icon.setAttribute('stroke-linecap', 'round')
    icon.setAttribute('stroke-linejoin', 'round')
    const iconPaths = {
      library: ['M4 5.5h16v13H4z', 'M8 5.5v13', 'M11 9h6', 'M11 13h6'],
      share: ['M12 16V4', 'm7 9 5-5 5 5', 'M5 14v5h14v-5'],
      reader: ['M5 3.5h14v17H5z', 'M8 7h8', 'M8 11h8', 'M8 15h5'],
      tools: ['M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z', 'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.7v-2.4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1Z']
    }
    const iconNode = iconPaths[item.icon]?.length ? icon : create('span', {
      class: 'grapes-bottom-nav__icon',
      ariaHidden: 'true',
      textContent: item.icon || item.glyph || '•',
    })
    for (const d of iconPaths[item.icon] || []) {
      const pathNode = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      pathNode.setAttribute('d', d)
      icon.append(pathNode)
    }
    const button = create('button', {
      type: 'button',
      dataset: { route: item.id },
      ariaLabel: item.label,
    }, [
      iconNode,
      create('span', { class: 'grapes-bottom-nav__label', textContent: item.label }),
    ])
    button.addEventListener('click', () => navigate({ mainRoute: item.id, page: 'root' }))
    nav.append(button)
    buttons.set(item.id, button)
  }

  const frame = create('div', { class: `grapes-app-shell${shellClass ? ` ${shellClass}` : ''}` }, [header, nav])
  mount.append(frame)

  let currentRoute = { ...initialRoute }
  const renderRoute = (route) => {
    currentRoute = route
    for (const [id, button] of buttons) {
      if (id === route.mainRoute) button.setAttribute('aria-current', 'page')
      else button.removeAttribute('aria-current')
    }
    onNavigate(route)
  }
  const navigate = (route) => {
    const next = { ...route }
    if (manageHistory) window.history.pushState({ ...(window.history.state || {}), grapesAppRoute: next }, '')
    renderRoute(next)
  }
  const handlePopState = (event) => {
    const route = event.state?.grapesAppRoute || { mainRoute: navItems[0].id, page: 'root' }
    renderRoute(route)
  }

  if (manageHistory) {
    if (!window.history.state?.grapesAppRoute) {
      window.history.replaceState({ ...(window.history.state || {}), grapesAppRoute: currentRoute }, '')
    }
    window.addEventListener('popstate', handlePopState)
  }
  renderRoute(currentRoute)

  return {
    element: frame,
    navigate,
    getRoute: () => ({ ...currentRoute }),
    setLoginState({ signedIn = false, label } = {}) {
      login.textContent = label || (signedIn ? 'Bejelentkezve' : 'Bejelentkezés')
      login.disabled = signedIn
    },
    destroy() {
      if (manageHistory) window.removeEventListener('popstate', handlePopState)
      frame.remove()
    },
  }
}
