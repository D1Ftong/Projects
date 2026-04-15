# Nodum Mobile QA checklist (v1)

## Auth

- Email auth request succeeds for existing user.
- Verification code flow succeeds.
- Invalid code shows clear error.
- Session restores after app restart.
- Logout clears session.

## Chats and messages

- Chat list loads and refresh works.
- Opening a chat loads full message list.
- Sending text message works.
- Sending image message works.
- Empty text with image sends successfully.

## Friends

- Incoming friend request can be accepted.
- Incoming friend request can be declined.
- Outgoing request can be cancelled.
- After friend action, chats/friends list refreshes.

## Realtime

- Incoming messages appear without manual refresh.
- Friends updates are reflected automatically.
- Reconnect after network interruption works.

## Push

- Device requests notifications permission.
- Push token registers on backend (`/api/v1/devices`).
- Foreground notification is visible.
- Tapping notification opens target chat.

## Stability

- No crash on cold start without network.
- Error states are shown and recoverable.
- iOS and Android smoke pass on physical device.
