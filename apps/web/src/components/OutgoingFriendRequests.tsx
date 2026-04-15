import type { PublicUser } from "./UserSearch";

type Props = {
  users: PublicUser[];
  onCancel: (user: PublicUser) => void;
  busyPeerId: string | null;
};

export function OutgoingFriendRequests({
  users,
  onCancel,
  busyPeerId,
}: Props) {
  if (users.length === 0) return null;

  return (
    <div
      className="friend-incoming-block friend-incoming-block--outgoing"
      role="region"
      aria-label="Исходящие заявки в друзья"
    >
      <div className="friend-incoming-block__title friend-incoming-block__title--outgoing">
        Исходящие заявки
      </div>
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
                  <div className="friend-incoming-row__hint">
                    Ожидает ответа
                  </div>
                </div>
              </div>
              <div className="friend-incoming-row__actions friend-incoming-row__actions--single">
                <button
                  type="button"
                  className="btn-friend-incoming btn-friend-incoming--cancel"
                  disabled={busy}
                  onClick={() => onCancel(u)}
                >
                  {busy ? "…" : "Отменить заявку"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
