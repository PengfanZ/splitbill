# Tally for iPhone · Phase 5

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
  release notes seen. After a successful
  save it retires the old copies from the app's WebKit storage.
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
- Export a summary or CSV through the native share sheet. Choose Save to
  Files for a local copy. The PNG travels as one file, including a QR invite
  when sharing a Live summary. Cancelling leaves the clipboard untouched.
- Manual expenses and settlements work offline. Choosing another currency can
  request an exchange rate. Feedback submission and analytics stay off.

## Pair an iPhone build with a web deployment

By default, `npm run ios:sync` builds a local-only app. To enable Live, set
all three variables in the environment of that command. The iOS build ignores
web `.env` files. Never use a server key. Use a preview project for testing.

| Setting | Value |
| --- | --- |
| `TALLY_IOS_SUPABASE_URL` | HTTPS origin of the Supabase project used by that web build |
| `TALLY_IOS_SUPABASE_PUBLISHABLE_KEY` | The same project's public client key |
| `TALLY_IOS_INVITE_BASE` | HTTPS address of the paired web app, including its path and trailing slash |

Run `npm run ios:sync` with the same settings after each UI change. Open the
App project in Xcode and rebuild. Check the pairing with a test activity first.
Keep credentials and full invites out of logs, screenshots and Git.

1. On iPhone, open **Share → Start live activity**. **Share link**, **Copy link**
   and the QR code all use the paired web address. Internal navigation stays
   in the web view.
2. Open the invite on the web and add an expense. Return to the app and
   check the revision and balances. Make an edit on iPhone and check it on
   the web. End sharing when finished.
3. To join on iPhone, copy a complete link and choose **Join from a link**.
   Only links for the paired site are accepted. Tapping a link opens the
   website. Automatic Universal Links and importing Safari storage are outside
   this preview.

Live uses the web client's revision checks, polling and offline recovery
screen. The protected file holds bookmarks and recovery copies separately
from the values staged in WebKit. If the project or web address changes,
existing shortcuts stay offline to avoid replaying credentials against a
different service. Restore the original pairing to reconnect. For a different
pairing, use a separate simulator or remove the previous Live shortcuts
after preserving any needed data, then restart.

## Enable expense drafting on a paired build

Manual entry is always first. The two iPhone switches default to off and
only accept the exact value `true`. Set them alongside the three pairing
variables above when running `npm run ios:sync`. The app ignores web flags.
The server switches in [the drafting guide](AI_EXPENSE_PREVIEW.md) must also
be enabled on the same preview project. Keep provider keys on the server.

| iPhone switch | Tabs | Edge Function |
| --- | --- | --- |
| `TALLY_IOS_AI_EXPENSE_ENABLED` | Describe and Speak | `parse-expense` |
| `TALLY_IOS_RECEIPT_SPLIT_ENABLED` | Receipt | `parse-receipt` |

- Describe and Speak use the web app's existing request validation, clarification
  and review screens. Recording starts only on a tap. WebKit converts audio to
  mono 16 kHz WAV for the request. The limit is 60 seconds. Backgrounding or
  interrupting an active recording discards it.
- Receipt offers the camera and the system single-photo picker. The library
  picker needs no access to other photos. Tally renders an oriented JPEG with
  a maximum long edge of 2,048 pixels and a 3 MiB upload limit, without the
  original file metadata. Cancelling selection sends nothing. Cancelling an
  in-progress scan ignores its result but cannot recall a request already sent.
- Drafts are for review. Saving remains explicit. The native activity store
  does not keep recordings, receipt images or the original AI request.
  Receipt client diagnostics are disabled in the iPhone app.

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
A final simulator-only driver taps Share and Export share image to verify
the native sheet. A second test-only build checks WebKit recording APIs and opens the system
photo picker without reading photos or recording audio. The workflow saves
the screenshots in `iphone-launch`.
These drivers are never part of a normal sync. Separate WebKit tests exercise
native cancellation and errors, then use two isolated builds and a simulated
Live service to check editing in both directions, cold start and joining.
Drafting tests use a simulated picker, a silent audio stream through the real
WebKit recorder, and simulated service responses. On a physical iPhone also
test microphone and camera denial, backgrounding, portrait HEIC orientation,
a library cancellation and expense confirmation with test data.

On a simulator or phone with the software keyboard enabled, check the name
dialog, the bottom sheet with the amount field focused, and the Save button.
Rotate the phone and repeat in dark mode and Simplified Chinese. Check the
same flows on the web before changing shared layout rules.

## Prepare an internal beta

The iOS workflow creates an unsigned Release archive for a generic iOS device
and checks its contents before adding any simulator drivers. This runs without
signing credentials. CI does not upload the archive or invite testers.

To reproduce the check on a Mac with Xcode, start from a clean checkout,
install dependencies, and choose the pairing **before** syncing. For an offline
beta leave all five iOS settings unset. For a connected test use only a preview
project and the matching preview web address.

```sh
npm run ios:sync
work=$(mktemp -d)
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$work/Tally.xcarchive" CODE_SIGNING_ALLOWED=NO archive
python3 ios/check-release.py "$work/Tally.xcarchive/Products/Applications/App.app"
```

### Before distributing a build

1. Confirm the Apple developer team, registered bundle ID and App Store Connect
   record. Keep the Capacitor app ID and both Xcode configurations aligned.
   Changing the ID gives the app a new container. Use the same ID to test
   upgrades. Set the release version and a new build number for each upload.
2. Review the archive privacy report and [Apple’s privacy questionnaire](https://developer.apple.com/app-store/app-privacy-details/)
   for the selected features and SDKs. The app manifest covers tracking and
   native required-reason APIs. It leaves the data collection section out.
   Confirm data categories, retention and identity linkage for the actual
   build before distribution. Check Live storage, exchange-rate
   requests, AI processing and provider retention separately. The app manifest
   alone cannot verify server behavior or complete the questionnaire.
3. Select the team locally in Xcode. With automatic signing enabled, archive
   for a generic iOS device using Product → Archive. Run the bundle check above
   against the signed archive and validate in Organizer. Keep signing material
   out of Git.
4. On a real iPhone, install over the previous build with a synthetic trip.
   Verify the trip and cents after relaunch and in airplane mode. Check keyboard,
   dark mode, sharing and system prompts in English and Simplified Chinese.
   Permission prompts follow the iOS app language. With a paired build also
   check Live edits against the preview web app and the drafting cases above.
5. After release approval, use Organizer to upload the validated build and
   follow [Apple’s TestFlight guide](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/).
   Start with internal testers. Record the tested configuration and build
   number without including keys or invite links.
