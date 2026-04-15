# iOS app (IPA) from web messenger

APK cannot be installed on iPhone. For iOS use a native package (`.ipa`) built through Xcode.

## 1) Prepare web assets for iOS wrapper

From repository root:

```bash
cd /opt/messenger-app
npm run ios:prepare
```

This command:
- builds web (`vite build`);
- syncs files to Capacitor iOS project (`ios/App`).

## 2) Open project in Xcode

```bash
cd /opt/messenger-app
npm run ios:open
```

Use `ios/App/App.xcworkspace` in Xcode.

## 0) Environment config (required)

Create `apps/web/.env` from template:

```bash
cd /opt/messenger-app/apps/web
cp .env.example .env
```

Set at least:
- `VITE_API_ORIGIN` - your production API origin;
- `VITE_DOWNLOAD_IOS_URL` - TestFlight invite link;
- `VITE_DOWNLOAD_ANDROID_URL` - APK direct URL.

## 3) Configure signing in Xcode

- Select target `App`.
- In `Signing & Capabilities`, choose Team and Bundle Identifier.
- Set deployment target for required iPhone versions.

## 4) Build archive and export IPA

- Menu: `Product -> Archive`.
- In Organizer: `Distribute App`.
- Choose distribution:
  - `TestFlight / App Store` (recommended for users),
  - `Ad Hoc` (limited list of devices),
  - `Enterprise` (only with enterprise program).

## 5) Release strategy

- For public users on iPhone: TestFlight -> App Store.
- For internal tests: TestFlight internal group or Ad Hoc.
- Direct "download IPA from website for everyone" is restricted by Apple policies.

## 6) Unified install dialog in web app

Web client has "Install" button and platform-aware dialog. Configure links via env:

```bash
VITE_DOWNLOAD_IOS_URL="https://testflight.apple.com/join/your-code"
VITE_DOWNLOAD_ANDROID_URL="https://your-domain.example/downloads/nodum.apk"
```

- `VITE_DOWNLOAD_IOS_URL`: TestFlight (or another allowed iOS channel).
- `VITE_DOWNLOAD_ANDROID_URL`: direct APK file URL.
