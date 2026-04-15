# Codemagic setup for Nodum Mobile

## 1) Connect repository

- Create app in Codemagic from this repository.
- Point workflow file to `/opt/messenger-app/codemagic.yaml` in repo root.

## 2) Required environment variables

Add variables in Codemagic UI:

- `EXPO_PUBLIC_API_ORIGIN` - production API origin (`https://...`)
- `EXPO_PUBLIC_EAS_PROJECT_ID` - EAS project id for push token
- `EXPO_TOKEN` - Expo access token (for EAS CLI)

## 3) Android signing

Option A (recommended): let EAS manage credentials automatically.

Option B (manual):
- upload keystore in Codemagic;
- add alias/password variables;
- configure EAS credentials mapping.

## 4) iOS signing and TestFlight

- Connect App Store Connect integration (`codemagic_app_store`).
- Ensure bundle id: `com.nodum.messenger.mobile`.
- Add Apple Developer Team and distribution certificate/profile in Codemagic.

## 5) Release flow

- Android workflow outputs APK artifact (use it for website direct download).
- iOS workflow uploads build to TestFlight automatically.

## 6) Web install links

In web app (`apps/web/.env`) set:

- `VITE_DOWNLOAD_ANDROID_URL` -> URL of published APK file
- `VITE_DOWNLOAD_IOS_URL` -> TestFlight invite URL
