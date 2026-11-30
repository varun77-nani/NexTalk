export default function Avatar({ user, size = "medium", online = false }) {
  const name = user?.username || "User";
  return (
    <span
      className={`avatar avatar-${size} ${online ? "is-online" : ""}`}
      aria-label={online ? `${name}, online` : name}
      title={online ? `${name} is online` : undefined}
    >
      {user?.avatarUrl ? (
        <img src={user.avatarUrl} alt="" />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
