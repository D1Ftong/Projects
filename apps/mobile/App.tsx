import {
  dmChatId,
  type LocalMessage,
  type WsChatEvent,
} from "@messenger/client-core";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { createMobileApi } from "./src/api/mobileApi";
import { API_ORIGIN, IS_API_CONFIGURED } from "./src/config/env";
import { usePushRegistration } from "./src/hooks/usePushRegistration";
import { useRealtime } from "./src/hooks/useRealtime";
import {
  clearSession,
  loadSession,
  saveSession,
} from "./src/storage/sessionStore";
import type {
  AppTab,
  FriendRequest,
  Peer,
  Session,
  User,
} from "./src/types/domain";
import { errorMessage } from "./src/utils/http";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function App() {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [activePeer, setActivePeer] = useState<Peer | null>(null);
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [composer, setComposer] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("chats");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const parsed = await loadSession();
        if (alive && parsed) setSession(parsed);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const api = useMemo(() => createMobileApi(() => session), [session]);

  const persistSession = useCallback(async (next: Session | null) => {
    setSession(next);
    if (next) await saveSession(next);
    else await clearSession();
  }, []);

  const refreshPeers = useCallback(async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      setPeers(await api.getPeers());
    } catch (e) {
      setError(errorMessage(e, "Ошибка загрузки чатов"));
    } finally {
      setBusy(false);
    }
  }, [api, session]);

  const refreshMessages = useCallback(
    async (peer: Peer) => {
      if (!session) return;
      setBusy(true);
      setError(null);
      try {
        setMessages(await api.getMessages(session.user.id, peer.id));
      } catch (e) {
        setError(errorMessage(e, "Ошибка загрузки сообщений"));
      } finally {
        setBusy(false);
      }
    },
    [api, session],
  );

  useEffect(() => {
    if (!session) return;
    void refreshPeers();
    void refreshFriends();
  }, [session, refreshPeers]);

  const refreshFriends = useCallback(async () => {
    if (!session) return;
    try {
      setFriendRequests(await api.getFriendRequests());
    } catch {
      /* not blocking chats */
    }
  }, [api, session]);

  const sendMessage = useCallback(async () => {
    if (!session || !activePeer || (!composer.trim() && !pendingImage)) return;
    const text = composer.trim();
    setComposer("");
    setPendingImage(null);
    try {
      await api.sendMessage(session.user.id, activePeer.id, text, pendingImage ?? undefined);
      await refreshMessages(activePeer);
    } catch (e) {
      setError(errorMessage(e, "Ошибка отправки"));
      setComposer(text);
      setPendingImage(pendingImage);
    }
  }, [activePeer, api, composer, pendingImage, refreshMessages, session]);

  const pickImage = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      setError("Нет доступа к фото. Разрешите доступ в настройках.");
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      base64: true,
      quality: 0.75,
    });
    if (r.canceled || !r.assets[0]?.base64) return;
    const mime = r.assets[0].mimeType ?? "image/jpeg";
    setPendingImage(`data:${mime};base64,${r.assets[0].base64}`);
  }, []);

  useRealtime({
    enabled: !!session,
    createSocket: () => api.createWs(),
    parseEvent: api.parseWsEvent,
    onEvent: (event: WsChatEvent) => {
      if (event.type === "message.created" || event.type === "message.updated") {
        if (activePeer && dmChatId(session?.user.id ?? "", activePeer.id) === event.chatId) {
          void refreshMessages(activePeer);
        } else {
          void refreshPeers();
        }
      }
      if (event.type === "friends.updated") {
        void refreshFriends();
      }
    },
    onError: setError,
  });

  usePushRegistration({
    enabled: !!session,
    onToken: async (token, platform) => {
      await api.registerDeviceToken(token, platform);
    },
    onError: setError,
  });

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = (resp.notification.request.content.data ?? {}) as Record<
        string,
        unknown
      >;
      const peerId =
        typeof data.peerId === "string" && data.peerId.trim()
          ? data.peerId.trim()
          : null;
      if (!peerId) return;
      const peer = peers.find((p) => p.id === peerId);
      if (!peer) return;
      setActiveTab("chats");
      setActivePeer(peer);
      void refreshMessages(peer);
    });
    return () => sub.remove();
  }, [peers, refreshMessages]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#34d399" />
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <AuthScreen
        onAuthorized={persistSession}
        setGlobalError={setError}
        globalError={error}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Nodum Mobile</Text>
        <View style={styles.tabs}>
          <Pressable onPress={() => setActiveTab("chats")}>
            <Text style={[styles.tabBtn, activeTab === "chats" && styles.tabBtnActive]}>
              Чаты
            </Text>
          </Pressable>
          <Pressable onPress={() => setActiveTab("friends")}>
            <Text style={[styles.tabBtn, activeTab === "friends" && styles.tabBtnActive]}>
              Друзья
            </Text>
          </Pressable>
        </View>
        <Pressable onPress={() => void persistSession(null)}>
          <Text style={styles.headerAction}>Выйти</Text>
        </Pressable>
      </View>
      {!IS_API_CONFIGURED ? (
        <Text style={styles.warn}>
          Укажите EXPO_PUBLIC_API_ORIGIN, иначе приложение не подключится к API.
        </Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {activeTab === "friends" ? (
        <FriendsScreen
          busy={busy}
          requests={friendRequests}
          onRefresh={refreshFriends}
          onAccept={async (peerId) => {
            await api.acceptFriendRequest(peerId);
            await refreshFriends();
            await refreshPeers();
          }}
          onCancel={async (peerId) => {
            await api.cancelFriendRequest(peerId);
            await refreshFriends();
          }}
          onSelectPeer={(peer) => {
            setActiveTab("chats");
            setActivePeer(peer);
            void refreshMessages(peer);
          }}
        />
      ) : !activePeer ? (
        <FlatList
          data={peers}
          keyExtractor={(item) => item.id}
          refreshing={busy}
          onRefresh={() => void refreshPeers()}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable
              style={styles.chatItem}
              onPress={() => {
                setActivePeer(item);
                void refreshMessages(item);
              }}
            >
              <Text style={styles.chatName}>
                {item.firstName} {item.lastName ?? ""}
              </Text>
              <Text style={styles.chatLogin}>@{item.username}</Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>Нет чатов. Добавьте друзей в веб-версии.</Text>
          }
        />
      ) : (
        <View style={styles.chatWrap}>
          <View style={styles.chatTop}>
            <Pressable onPress={() => setActivePeer(null)}>
              <Text style={styles.headerAction}>Назад</Text>
            </Pressable>
            <Text style={styles.chatTopTitle}>{activePeer.firstName}</Text>
            <Pressable onPress={() => void refreshMessages(activePeer)}>
              <Text style={styles.headerAction}>Обновить</Text>
            </Pressable>
          </View>
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messages}
            renderItem={({ item }) => {
              const own = item.senderId === session.user.id;
              return (
                <View style={[styles.bubble, own ? styles.bubbleOwn : styles.bubblePeer]}>
                  <Text style={styles.bubbleText}>{item.text || "[изображение]"}</Text>
                </View>
              );
            }}
          />
          <View style={styles.composerRow}>
            <Pressable style={styles.attachBtn} onPress={() => void pickImage()}>
              <Text style={styles.attachBtnText}>📎</Text>
            </Pressable>
            <TextInput
              value={composer}
              onChangeText={setComposer}
              placeholder="Сообщение"
              placeholderTextColor="#8ba3b8"
              style={styles.input}
            />
            <Pressable style={styles.sendBtn} onPress={() => void sendMessage()}>
              <Text style={styles.sendBtnText}>Отпр.</Text>
            </Pressable>
          </View>
          {pendingImage ? (
            <View style={styles.pendingImageNote}>
              <Text style={styles.pendingImageText}>Фото прикреплено</Text>
              <Pressable onPress={() => setPendingImage(null)}>
                <Text style={styles.headerAction}>Убрать</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

function AuthScreen(props: {
  onAuthorized: (session: Session) => Promise<void>;
  globalError: string | null;
  setGlobalError: (v: string | null) => void;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);

  const startAuth = useCallback(async () => {
    setBusy(true);
    props.setGlobalError(null);
    try {
      const data = await createMobileApi(() => null).authByEmail(email);
      const token = data.token;
      const user = data.user ?? null;
      const codeSent = data.codeSent;
      if (token && user?.id) {
        await props.onAuthorized({ accessToken: token, user });
        return;
      }
      if (codeSent) {
        setNeedsCode(true);
        return;
      }
      throw new Error("Нужен код из email или завершение регистрации в веб-версии.");
    } catch (e) {
      props.setGlobalError(e instanceof Error ? e.message : "Ошибка авторизации");
    } finally {
      setBusy(false);
    }
  }, [email, props]);

  const verifyCode = useCallback(async () => {
    setBusy(true);
    props.setGlobalError(null);
    try {
      const s = await createMobileApi(() => null).verifyEmailCode(email, code);
      await props.onAuthorized(s);
      return;
    } catch (e) {
      props.setGlobalError(
        e instanceof Error ? e.message : "Ошибка подтверждения кода",
      );
    } finally {
      setBusy(false);
    }
  }, [code, email, props]);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.authWrap}>
        <Text style={styles.authTitle}>Вход в Nodum</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="email@example.com"
          placeholderTextColor="#8ba3b8"
          style={styles.input}
        />
        {needsCode ? (
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="Код из письма"
            placeholderTextColor="#8ba3b8"
            style={styles.input}
          />
        ) : null}
        {props.globalError ? <Text style={styles.error}>{props.globalError}</Text> : null}
        <Pressable
          style={[styles.authBtn, busy ? styles.authBtnDisabled : null]}
          disabled={busy}
          onPress={() => void (needsCode ? verifyCode() : startAuth())}
        >
          <Text style={styles.authBtnText}>
            {busy ? "Подождите..." : needsCode ? "Подтвердить код" : "Продолжить"}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function FriendsScreen(props: {
  requests: FriendRequest[];
  busy: boolean;
  onRefresh: () => Promise<void>;
  onAccept: (peerId: string) => Promise<void>;
  onCancel: (peerId: string) => Promise<void>;
  onSelectPeer: (peer: Peer) => void;
}) {
  return (
    <FlatList
      data={props.requests}
      keyExtractor={(item) => `${item.direction}:${item.peerId}`}
      refreshing={props.busy}
      onRefresh={() => void props.onRefresh()}
      contentContainerStyle={styles.list}
      renderItem={({ item }) => (
        <View style={styles.friendItem}>
          <Pressable onPress={() => props.onSelectPeer(item.user)}>
            <Text style={styles.chatName}>
              {item.user.firstName} {item.user.lastName ?? ""}
            </Text>
            <Text style={styles.chatLogin}>@{item.user.username}</Text>
          </Pressable>
          <View style={styles.friendActions}>
            {item.direction === "incoming" ? (
              <Pressable
                style={[styles.friendBtn, styles.friendBtnPrimary]}
                onPress={() => void props.onAccept(item.peerId)}
              >
                <Text style={styles.friendBtnPrimaryText}>Принять</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.friendBtn}
              onPress={() => void props.onCancel(item.peerId)}
            >
              <Text style={styles.friendBtnText}>
                {item.direction === "incoming" ? "Отклонить" : "Отменить"}
              </Text>
            </Pressable>
          </View>
        </View>
      )}
      ListEmptyComponent={<Text style={styles.empty}>Нет заявок в друзья.</Text>}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0b1220" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0b1220" },
  header: {
    height: 56,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.2)",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: { color: "#f1f5f9", fontSize: 18, fontWeight: "700" },
  headerAction: { color: "#34d399", fontWeight: "600" },
  tabs: { flexDirection: "row", alignItems: "center", gap: 12 },
  tabBtn: { color: "#8ba3b8", fontWeight: "600" },
  tabBtnActive: { color: "#f1f5f9" },
  warn: { color: "#fbbf24", paddingHorizontal: 16, paddingVertical: 10 },
  error: { color: "#f87171", paddingHorizontal: 16, paddingVertical: 8 },
  list: { padding: 12, gap: 10 },
  chatItem: {
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.2)",
    borderRadius: 12,
    backgroundColor: "rgba(18,26,42,0.9)",
    padding: 12,
  },
  chatName: { color: "#f1f5f9", fontSize: 15, fontWeight: "600" },
  chatLogin: { color: "#93acc4", marginTop: 2 },
  empty: { color: "#93acc4", textAlign: "center", marginTop: 24 },
  chatWrap: { flex: 1 },
  chatTop: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.2)",
  },
  chatTopTitle: { color: "#f1f5f9", fontSize: 16, fontWeight: "700" },
  messages: { padding: 12, gap: 8 },
  bubble: { maxWidth: "85%", padding: 10, borderRadius: 12 },
  bubbleOwn: { alignSelf: "flex-end", backgroundColor: "#3d8f6a" },
  bubblePeer: { alignSelf: "flex-start", backgroundColor: "#2b333e" },
  bubbleText: { color: "#f8fafc" },
  composerRow: {
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.2)",
    padding: 10,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  attachBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(148,163,184,0.15)",
  },
  attachBtnText: { color: "#dbeafe", fontSize: 18 },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.3)",
    backgroundColor: "rgba(15,23,42,0.7)",
    color: "#f1f5f9",
    paddingHorizontal: 12,
  },
  sendBtn: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#34d399",
  },
  sendBtnText: { color: "#052e1f", fontWeight: "700" },
  pendingImageNote: {
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(52,211,153,0.1)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pendingImageText: { color: "#b7f7de", fontSize: 13, fontWeight: "600" },
  friendItem: {
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.2)",
    borderRadius: 12,
    backgroundColor: "rgba(18,26,42,0.9)",
    padding: 12,
    gap: 8,
  },
  friendActions: { flexDirection: "row", gap: 8 },
  friendBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.35)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  friendBtnPrimary: {
    backgroundColor: "#34d399",
    borderColor: "#34d399",
  },
  friendBtnText: { color: "#dbeafe", fontWeight: "600" },
  friendBtnPrimaryText: { color: "#052e1f", fontWeight: "700" },
  authWrap: { flex: 1, justifyContent: "center", padding: 16, gap: 10 },
  authTitle: { color: "#f1f5f9", fontSize: 24, fontWeight: "700", marginBottom: 8 },
  authBtn: {
    minHeight: 46,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#34d399",
    marginTop: 4,
  },
  authBtnDisabled: { opacity: 0.6 },
  authBtnText: { color: "#052e1f", fontWeight: "700" },
});
