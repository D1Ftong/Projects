import type { LocalMessage } from "@messenger/client-core";

export type User = {
  id: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
};

export type Session = {
  accessToken: string;
  user: User;
};

export type Peer = {
  id: string;
  firstName: string;
  lastName?: string;
  username: string;
  avatar?: string;
  isFriend?: boolean;
};

export type FriendRequest = {
  peerId: string;
  direction: "incoming" | "outgoing";
  user: Peer;
};

export type ChatState = {
  peer: Peer;
  messages: LocalMessage[];
};

export type AppTab = "chats" | "friends";
