import './styles/index.css'
import './ebook/standalone-config.js'

const [{ EBOOK_CONFIG }, { configureEbookPlatform }, { createStandaloneEbookPlatform }] = await Promise.all([
  import('./ebook/config.js'),
  import('./ebook/platform.js'),
  import('./ebook/standalone-platform.js'),
])

const appRoot = document.querySelector('#ebook-app')

try {
  configureEbookPlatform(createStandaloneEbookPlatform(EBOOK_CONFIG))

  if (typeof window.EbookAndroid?.postMessage === 'function') {
    appRoot?.classList.add('ebook-library--android')
  }

  const { initEbookLibrary } = await import('./ebook-library.js')
  initEbookLibrary()

  const { mountEbookStandaloneShell } = await import('./ebook/standalone-shell.js')
  mountEbookStandaloneShell({ navigateToLibrary: () => window.EbookLibraryNavigation.navigateToLibrary() })
} catch (error) {
  // Never leave the app hidden if initialization fails; expose the error state.
  appRoot?.classList.add('ebook-app--boot-error')
  throw error
} finally {
  appRoot?.classList.remove('ebook-app--booting')
}
