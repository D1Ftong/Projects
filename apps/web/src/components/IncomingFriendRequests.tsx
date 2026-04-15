import type { PublicUser } from "./UserSearch";

type Props = {
  users: PublicUser[];
  onAccept: (user: PublicUser) => void;
  onDecline: (user: PublicUser) => void;
  busyPeerId: string | null;
};

export function IncomingFriendRequests({
  users,
  onAccept,
  onDecline,
  busyPeerId,
}: Props) {
  if (users.length === 0) return null;

  return (
    <div
      className="friend-incoming-block"
      role="region"
      aria-label="Входящие заявки в друзья"
    >
      <div className="friend-incoming-block__title">Входящие заявки</div>
      <ul className="friend-incoming-list">
        {users.map((u) => {
          const label =
            `${u.firstName} ${u.lastName ?? ""}`.trim() || u.username;
          const busy = busyPeerId === u.id;
          return (
            <li key={u.id} className="friend-incoming-row">
              <div className="friend-incoming-row__main">
                <div className="avatar avatar--peer friend-incoming-row__avatar">
                  {u.avatar ? (
                    <img src={u.avatar} alt="" />
                  ) : (
                    u.firstName.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="friend-incoming-row__text">
                  <div className="friend-incoming-row__name">{label}</div>
                  <div className="friend-incoming-row__login">@{u.username}</div>
                </div>
              </div>
              <div className="friend-incoming-row__actions">
                <button
                  type="button"
                  className="btn-friend-incoming btn-friend-incoming--accept"
                  disabled={busy}
                  onClick={() => onAccept(u)}
                >
                  {busy ? "…" : "Принять"}
                </button>
                <button
                  type="button"
                  className="btn-friend-incoming btn-friend-incoming--decline"
                  disabled={busy}
                  onClick={() => onDecline(u)}
                >
                  Отклонить
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
