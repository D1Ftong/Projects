import { useCallback, useEffect, useLayoutEffect, useState } from "react";

const STORAGE_KEY = "nodum.rail.v1";

export type RailTab = "all" | "friends" | "folders" | "starred" | "archive";

export type ChatFolder = {
  id: string;
  name: string;
  peerIds: string[];
};

type Stored = {
  v: 1;
  folders: ChatFolder[];
  starredPeerIds: string[];
  archivedPeerIds: string[];
  /** Порядок в массиве = приоритет сверху в списке «Все». */
  pinnedPeerIds: string[];
  /** Локально отключённые уведомления по чату (для будущего push). */
  mutedPeerIds: string[];
};

function defaultStored(): Stored {
  return {
    v: 1,
    folders: [],
    starredPeerIds: [],
    archivedPeerIds: [],
    pinnedPeerIds: [],
    mutedPeerIds: [],
  };
}

/** В архиве уведомления всегда выкл. — держим archived ⊆ muted. */
function mergeArchivedIntoMuted(s: Stored): Stored {
  const muted = new Set(s.mutedPeerIds);
  let changed = false;
  for (const id of s.archivedPeerIds) {
    if (!muted.has(id)) {
      muted.add(id);
      changed = true;
    }
  }
  if (!changed) return s;
  return { ...s, mutedPeerIds: [...muted] };
}

function load(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStored();
    const p = JSON.parse(raw) as Stored;
    if (p.v !== 1) return defaultStored();
    const base: Stored = {
      v: 1,
      folders: Array.isArray(p.folders) ? p.folders : [],
      starredPeerIds: Array.isArray(p.starredPeerIds) ? p.starredPeerIds : [],
      archivedPeerIds: Array.isArray(p.archivedPeerIds)
        ? p.archivedPeerIds
        : [],
      pinnedPeerIds: Array.isArray((p as Stored).pinnedPeerIds)
        ? (p as Stored).pinnedPeerIds
        : [],
      mutedPeerIds: Array.isArray((p as Stored).mutedPeerIds)
        ? (p as Stored).mutedPeerIds
        : [],
    };
    return mergeArchivedIntoMuted(base);
  } catch {
    return defaultStored();
  }
}

function persist(data: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

export function useRailStorage() {
  const [data, setData] = useState<Stored>(defaultStored);

  useLayoutEffect(() => {
    setData(load());
  }, []);

  useEffect(() => {
    persist(data);
  }, [data]);

  const archivedKey = data.archivedPeerIds.join("\u0001");
  useEffect(() => {
    setData((prev) => mergeArchivedIntoMuted(prev));
  }, [archivedKey]);

  const toggleStarPeer = useCallback((peerId: string) => {
    setData((prev) => {
      const set = new Set(prev.starredPeerIds);
      if (set.has(peerId)) set.delete(peerId);
      else set.add(peerId);
      return { ...prev, starredPeerIds: [...set] };
    });
  }, []);

  const toggleArchivePeer = useCallback((peerId: string) => {
    setData((prev) => {
      const set = new Set(prev.archivedPeerIds);
      if (set.has(peerId)) {
        set.delete(peerId);
        return { ...prev, archivedPeerIds: [...set] };
      }
      set.add(peerId);
      const muted = new Set(prev.mutedPeerIds);
      muted.add(peerId);
      return {
        ...prev,
        archivedPeerIds: [...set],
        mutedPeerIds: [...muted],
      };
    });
  }, []);

  const togglePinPeer = useCallback((peerId: string) => {
    setData((prev) => {
      const cur = prev.pinnedPeerIds.filter((id) => id !== peerId);
      const was = prev.pinnedPeerIds.includes(peerId);
      return {
        ...prev,
        pinnedPeerIds: was ? cur : [peerId, ...cur],
      };
    });
  }, []);

  const toggleMutePeer = useCallback((peerId: string) => {
    setData((prev) => {
      const set = new Set(prev.mutedPeerIds);
      if (set.has(peerId)) {
        if (prev.archivedPeerIds.includes(peerId)) return prev;
        set.delete(peerId);
      } else {
        set.add(peerId);
      }
      return { ...prev, mutedPeerIds: [...set] };
    });
  }, []);

  /** Убрать чат из избранного, архива, закрепов, папок и mute. */
  const forgetPeerRailState = useCallback((peerId: string) => {
    setData((prev) => ({
      ...prev,
      starredPeerIds: prev.starredPeerIds.filter((id) => id !== peerId),
      archivedPeerIds: prev.archivedPeerIds.filter((id) => id !== peerId),
      pinnedPeerIds: prev.pinnedPeerIds.filter((id) => id !== peerId),
      mutedPeerIds: prev.mutedPeerIds.filter((id) => id !== peerId),
      folders: prev.folders.map((f) => ({
        ...f,
        peerIds: f.peerIds.filter((id) => id !== peerId),
      })),
    }));
  }, []);

  const addFolder = useCallback((name: string): string | null => {
    const trimmed = name.trim().slice(0, 40);
    if (!trimmed) return null;
    const id = crypto.randomUUID();
    setData((prev) => ({
      ...prev,
      folders: [
        ...prev.folders,
        { id, name: trimmed, peerIds: [] },
      ],
    }));
    return id;
  }, []);

  /** Поместить peer ровно в одну папку (или убрать из папок). */
  const setPeerFolder = useCallback((peerId: string, folderId: string | null) => {
    setData((prev) => {
      const folders = prev.folders.map((f) => ({
        ...f,
        peerIds: f.peerIds.filter((id) => id !== peerId),
      }));
      if (!folderId) {
        return { ...prev, folders };
      }
      return {
        ...prev,
        folders: folders.map((f) =>
          f.id === folderId
            ? { ...f, peerIds: [...new Set([...f.peerIds, peerId])] }
            : f,
        ),
      };
    });
  }, []);

  const removeFolder = useCallback((folderId: string) => {
    setData((prev) => ({
      ...prev,
      folders: prev.folders.filter((f) => f.id !== folderId),
    }));
  }, []);

  return {
    folders: data.folders,
    starredPeerIds: data.starredPeerIds,
    archivedPeerIds: data.archivedPeerIds,
    pinnedPeerIds: data.pinnedPeerIds,
    mutedPeerIds: data.mutedPeerIds,
    toggleStarPeer,
    toggleArchivePeer,
    togglePinPeer,
    toggleMutePeer,
    forgetPeerRailState,
    addFolder,
    setPeerFolder,
    removeFolder,
  };
}
