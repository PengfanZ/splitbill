# Tally for iPhone · Phase 2

This preview runs the existing React app inside Capacitor 8. The Xcode project
uses Swift Package Manager, a provisional bundle identifier
`io.github.pengfanz.tally`, and a minimum deployment target of iOS 16.4.
Use test activities while evaluating this build.

## Run on a simulator

Install Node.js 22.13 or newer, full Xcode 26 or newer and an iOS simulator
runtime. Run these commands from the repository root.

```sh
npm ci
npm run ios:open
```

Select the App scheme and an iPhone simulator, then press Run. No developer
team is set in the project. After a UI change, run `npm run ios:sync` and
rebuild in Xcode. Sync writes the web assets and Capacitor configuration into
the app and updates the generated Swift package. Commit changes to the package
manifest when native plugins change. Leave the generated web files out of Git.

## Shared interface and data

- Both builds mount `src/main.tsx`. Keep screens, gestures, translations
  and financial logic shared. The iOS HTML entry selects app-specific copy and
  layout adjustments. The native keyboard plugin resizes the web view.
- `npm run build:pages` continues to produce the PWA in `dist/` under
  `/splitbill/`. `npm run build:ios` writes `dist-ios/` with bundled fonts,
  an app-local root URL and no service worker or web install flow.
- On iOS, `ios/bootstrap.ts` opens the protected Application Support file before
  React mounts. The first upgrade copies existing Phase 1 activities, identity,
  activity member choices, display currencies, language, theme and the last
  release notes seen. After a
  successful save it retires the old copies from the app's WebKit storage.
  Safari and Home Screen activities remain separate. Uninstalling the app
  removes its container. This migration does not import a separate Safari store.
- Saves are serialized. The web view stages the newest revision while the
  native file is being replaced atomically. On restart, a newer staged revision
  is recovered. If staging runs out of space, native saving still runs. Keep
  the app open and tap Retry after a write error. A read error blocks editing
  so an empty activity list cannot overwrite a file that failed to open.
- The iOS shell uses automatic safe-area insets and keyboard resizing. Keep
  the default viewport to avoid double padding. The extra landscape rule in
  `ios/native.css` keeps actions visible on short, wide screens.
- The iOS build excludes web environment variables, so Live, AI, feedback
  submission and analytics stay off. Manual expenses and settlements work
  offline. Choosing another currency can still request an exchange rate.
  Before enabling Live, separate public HTTPS invites from in-app navigation
  and test opening the same invite on both platforms.

## Verify the iPhone build

```sh
npx playwright install webkit
npx playwright install --only-shell chromium
npm run test:ios
```

The WebKit test builds and syncs the app, creates a local activity, saves an
expense, rotates with text entered and checks balances. A simulated bridge
exercises failed saves, retries and recovery after removing WebKit data. The
Chromium project repeats the web gesture tests on the iOS bundle using touch
input. The macOS workflow builds and launches the app on a fresh simulator,
verifies the native plugin wrote a file, seeds a synthetic trip into that file
while the app is stopped, then checks the restored dashboard on relaunch.
Both screenshots are saved in the workflow's `iphone-launch` artifact.

On a simulator or phone with the software keyboard enabled, check the name
dialog, the bottom sheet with the amount field focused, and the Save button.
Rotate the phone and repeat in dark mode and Simplified Chinese. Check the
same flows on the web before changing shared layout rules.
