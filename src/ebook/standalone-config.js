// Standalone E-book reuses the existing Grapes Google Cloud credentials while
// keeping its own browser storage, Android identity, and reader URL namespace.
const env = import.meta.env || {}
const appBase = new URL('./', window.location.href).toString()
const googleClientId = env.VITE_EBOOK_STANDALONE_GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || ''
const pickerApiKey = env.VITE_EBOOK_STANDALONE_PICKER_API_KEY || env.VITE_GOOGLE_PICKER_API_KEY || ''
const booksApiKey = env.VITE_EBOOK_STANDALONE_BOOKS_API_KEY || env.VITE_GOOGLE_BOOKS_API_KEY || ''
const googleAppId = env.VITE_EBOOK_STANDALONE_GOOGLE_APP_ID || env.VITE_GOOGLE_APP_ID || googleClientId.split('-')[0]

globalThis.__EBOOK_CONFIG__ = {
  // Explicit standalone overrides remain possible; existing Grapes values are
  // the fallback so deployments do not need duplicate Google API credentials.
  clientId: googleClientId,
  pickerApiKey,
  pickerAppId: googleAppId,
  booksApiKey,
  transferBrokerUrl: env.VITE_EBOOK_STANDALONE_TRANSFER_BROKER_URL || env.VITE_EBOOK_TRANSFER_BROKER_URL || '',
  epubWriteEnabled: (env.VITE_EBOOK_STANDALONE_EPUB_WRITE_ENABLED ?? env.VITE_EBOOK_EPUB_WRITE_ENABLED) === 'true',
  // Use the existing library folder so books remain visible in both apps.
  folderName: env.VITE_EBOOK_STANDALONE_DRIVE_FOLDER || 'Grapes E-book Library',
  appReturnUrl: env.VITE_EBOOK_STANDALONE_RETURN_URL || new URL('ebook.html', appBase).toString(),
  readerPageUrl: env.VITE_EBOOK_STANDALONE_READER_URL || new URL('ebook-reader-standalone.html', appBase).toString(),
  // Keep app-local state isolated even while Google credentials and Drive
  // resources are shared with Grapes.
  readerSharingKey: 'ebook-standalone-reader-enabled-v1',
  libraryCacheKey: 'ebook-standalone-library-cache-v1:',
  legacyLibraryCacheKey: 'ebook-standalone-library-cache-v0',
  readerSyncDbName: 'ebook-standalone-reader-sync-v1',
  readerDirectoryPickerId: 'ebook-standalone-reader-v1',
  storageNamespace: 'ebook-standalone-v1',
  viewStorageKey: 'ebook-standalone-view-v1',
}
