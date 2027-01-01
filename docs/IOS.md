# Tally for iPhone · Phase 1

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

- Both builds start from `src/main.tsx`. Keep screens, gestures, translations
  and financial logic shared. The iOS HTML entry selects app-specific copy and
  layout adjustments. The native keyboard plugin resizes the web view.
- `npm run build:pages` continues to produce the PWA in `dist/` under
  `/splitbill/`. `npm run build:ios` writes `dist-ios/` with bundled fonts,
  an app-local root URL and no service worker or web install flow.
- The preview stores activities in the web view's own local storage. Safari and
  Home Screen activities stay separate. Removing the app can remove its data.
  Durable native storage and transfer from the web are follow-up work.
- The iOS build excludes web environment variables, so Live, AI, feedback
  submission and analytics stay off. Manual expenses and settlements work
  offline. Choosing another currency can still request an exchange rate.
  Before enabling Live, separate public HTTPS invites from in-app navigation
  and test opening the same invite on both platforms.

## Verify the first milestone

```sh
npx playwright install webkit
npm run test:ios
```

The WebKit test builds and syncs the app, creates a local activity, saves an
expense with a reduced viewport, reloads and checks balances. The iOS simulator
workflow separately builds the native project on macOS, launches it on a clean
iPhone and checks the first-run dialog in the screenshot. Find the image in
the workflow's `iphone-launch` artifact.

On a simulator or phone with the software keyboard enabled, check the name
dialog, the bottom sheet with the amount field focused, and the Save button.
Rotate the phone and repeat in dark mode and Simplified Chinese. Check the
same flows on the web before changing shared layout rules.
