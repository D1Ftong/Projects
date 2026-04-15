# Nodum Mobile (React Native)

Separate native client connected to existing Nodum API.

## Status

Current implementation includes:
- email auth flow (`/api/v1/auth/email` + `/api/v1/auth/verify`);
- chat list from `/api/v1/messages/peers`;
- DM screen with message fetch/send (`/api/v1/messages`);
- image attachments (photo picker -> data URL -> send);
- friend requests (incoming/outgoing);
- realtime updates via `/api/v1/ws`;
- push token registration via `/api/v1/devices`;
- local session persistence via AsyncStorage.

## Run locally

```bash
cd /opt/messenger-app
npm install
```

Create env file for Expo runtime:

```bash
cd /opt/messenger-app/apps/mobile
cp .env.example .env
```

Then start:

```bash
cd /opt/messenger-app
npm run dev -w @messenger/mobile
```

## Environment variables

- `EXPO_PUBLIC_API_ORIGIN` (required), e.g. `https://api.example.com`
- `EXPO_PUBLIC_EAS_PROJECT_ID` (required for Expo push token in release)

## Build artifacts

- Android: APK/AAB via EAS Build or native Gradle pipeline.
- iOS: IPA requires macOS/Xcode (local Mac or cloud Mac runner).

## CI / Release helpers

- Codemagic setup: `apps/mobile/CODEMAGIC_SETUP.md`
- QA checklist: `apps/mobile/QA_CHECKLIST.md`
- EAS profiles: `apps/mobile/eas.json`
