# E-book broker deployment

The Pages app and this Apps Script web app are deployed separately. A successful
Pages build does not update the broker. Deploy this broker before publishing a
frontend that requests `embed=1`; older broker versions reject iframe embedding.

## One-time authentication

The workflow requires a repository Actions secret named `CLASPRC_JSON`. Its value
is the complete clasp authentication JSON from the account that owns the Apps
Script project. It contains credentials: never commit it or paste it into an
issue, pull request, or chat.

1. On your own computer, run `npx @google/clasp login` and sign in with the project
   owner's account. Complete Google's consent yourself.
2. Enable the Google Apps Script API in the account's Apps Script settings if it
   is disabled.
3. Save the resulting `$HOME/.clasprc.json` contents as the repository Actions
   secret `CLASPRC_JSON` in GitHub Settings → Secrets and variables → Actions.
4. Run **Deploy Grapes ebook Apps Script**. Verify that source upload, version
   creation, and deployment update all succeed. An existing deployment ID alone
   does not prove the new version is live.

The workflow targets the project and existing deployment configured in
`.github/workflows/deploy-ebook-apps-script.yml`. Preserve the deployment's
existing access settings. Authentication cannot be repaired by changing source
code or substituting a public OAuth client ID for the missing secret.

## Manual release

The owner can instead copy `Code.gs` into that project's Apps Script editor,
save, then use **Deploy → Manage deployments → Edit → New version → Deploy**.
Updating the existing deployment preserves reader links. This updates the web
app, but does not configure future GitHub deployments.

## Release checks

- Run `npm run test:ebook` and `npm run build` from the repository root.
- Request a book code and a reader-pairing code from Grapes. The reader code must
  arrive in the top control bar through the verified iframe message bridge,
  without opening a new tab. Check an error response and code expiry too.
- Refresh a connected Grapes tab: its unexpired Drive session should survive.
  Once the token expires, reconnect from a user click; the remembered account is
  supplied as Google's `login_hint`, but Google can still require interaction.
- Access tokens are stored only for their remaining lifetime in sessionStorage.
  Closing the tab is not a permanent offline Google login. No refresh token is
  requested by the frontend. Its optional full-Drive scan requests the restricted
  `drive.readonly` scope after separate Google consent and requires Google Cloud
  OAuth consent configuration and verification.

The reader's persistent device token is separate from the browser's Drive token.

## FatSecret food search

The same web app proxies Food-module searches so the FatSecret client secret is
never shipped to GitHub Pages. Configure these values under Apps Script
**Project settings → Script properties**:

- `FATSECRET_CLIENT_ID`
- `FATSECRET_CLIENT_SECRET`

Do not add them to a `VITE_` variable or commit them. The broker requests only
short-lived FatSecret access tokens and caches search results for ten minutes.


## Shared Grapes and standalone E-book deployment

The standalone Android app can use the existing Grapes Apps Script web-app deployment.
Do not create a second Apps Script project or change the existing deployment ID.
The broker keeps the legacy single-URL properties working; the optional list
properties below enable both app hosts in the same deployment.

Keep the existing Grapes values and add these Script Properties to the existing
Apps Script project:

- `EBOOK_ALLOWED_RETURN_URLS`: comma- or newline-separated exact app return URLs.
  Include the existing Grapes URL
  `https://fabianpetermark-commits.github.io/Grapes/` and the final standalone
  app URL (for example `https://YOUR-STANDALONE-HOST/ebook.html`).
- `EBOOK_ALLOWED_READER_URLS`: comma- or newline-separated exact reader URLs.
  Include the existing Grapes reader URL
  `https://fabianpetermark-commits.github.io/Grapes/ebook-reader.html` and the
  final standalone reader URL
  `https://YOUR-STANDALONE-HOST/ebook-reader-standalone.html`.

The broker validates the complete URLs against these allowlists and derives the
iframe message origin from the matching, validated URL. Do not use wildcard
origins. Existing reader pairings retain the return URL that created them, so
their refresh, revoke, and return links continue to open the originating app.
The shared Drive folder remains `Grapes E-book Library`; do not change
`EBOOK_FOLDER_NAME`.

The old single-value properties
`EBOOK_ALLOWED_RETURN_URL`, `EBOOK_ALLOWED_PARENT_ORIGIN`, and
`EBOOK_READER_RETURN_URL` remain as backward-compatible fallbacks. If the
list properties are absent, the broker behaves as before and accepts only the
original Grapes URLs. Do not enable `EBOOK_STANDALONE_MODE` on the shared
production deployment: that legacy switch intentionally restricts the broker
to standalone E-book endpoints.

For the standalone frontend, keep the existing Grapes Google OAuth, Picker,
Books API, and broker configuration as build-time fallbacks. Standalone-specific
environment variables can still override them when needed. Build with
`npm run build:ebook-standalone`; the regular `npm run build` remains the
Grapes deployment build.

After reviewing and testing the broker changes, add the two allowlist properties
to the existing Apps Script project and deploy a new version of its existing
web-app deployment. Preserve its deployment ID and access settings. Do not put
Apps Script owner credentials, OAuth secrets, access tokens, or clasp JSON in
Vite variables, commits, issues, or chat.


## Reader-initiated QR pairing

The reader starts pairing from its existing reader URL. The broker returns a
short-lived, single-use pairing URL and the reader renders its QR code locally
in the browser (the pairing secret is not sent to a third-party QR service).
Scanning it opens the standalone E-book app on the phone. The signed-in user explicitly approves
sharing the Drive library; Google OAuth remains required only for Drive access,
not for reader identity. The broker then gives the reader a separate persistent
device token. The QR pairing request expires after five minutes, and the device
token expires after 30 days or can be revoked manually from the reader.


## Reader Drive permission cleanup

Reader sharing is performed by the Apps Script broker, not by the phone. This
lets the broker record the exact permission IDs returned by Drive rather than
trusting permission IDs supplied by a browser. It never uses a broad
`setSharing(PRIVATE)` operation.

Before sharing a book, the broker checks its existing permissions. If an
`anyone` reader permission already exists, it is reused and left untouched.
Otherwise, the broker creates one and stores its exact permission ID with that
reader's 30-day token. Manual device revocation and expired-token cleanup delete
only those recorded permission IDs. Other existing permissions and pre-existing
public links remain unchanged.

A missing permission (Drive 404) counts as already cleaned. If Drive rejects a
deletion, the broker retains the token/cleanup record and reports that cleanup
did not complete, so it can be retried. The existing Apps Script manifest
already requests the full Drive scope needed by the broker-side permissions API;
no new Script Property or OAuth secret is required.

Expired-token cleanup runs through the broker's existing maintenance/cleanup
path. Opening an expired reader token also attempts cleanup. Deploy the updated
broker source as a new version of the existing deployment only after reviewing
and testing this change.
