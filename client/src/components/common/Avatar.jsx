import { getMediaUrl } from "../../api/conversationApi.js";

export default function Avatar({
  user,
  size = "medium",
  online = false,
  className = "",
  onImageClick,
}) {
  const name = user?.username || "User";
  const avatarUrl = user?.avatarUrl || "";
  const isStoredAvatar = /^[a-f\d]{24}$/i.test(avatarUrl);
  const imageUrl = isStoredAvatar
    ? getMediaUrl(avatarUrl)
    : avatarUrl;
  const canPreviewImage = Boolean(imageUrl && onImageClick);
  const classes = [
    "avatar",
    `avatar-${size}`,
    online ? "is-online" : "",
    canPreviewImage ? "is-previewable" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      className={classes}
      role={canPreviewImage ? "button" : undefined}
      tabIndex={canPreviewImage ? 0 : undefined}
      aria-label={
        canPreviewImage
          ? `Preview ${name}'s profile picture`
          : online
            ? `${name}, online`
            : name
      }
      title={online ? `${name} is online` : undefined}
      onClick={
        canPreviewImage
          ? (event) => {
              event.stopPropagation();
              onImageClick(
                imageUrl,
                name,
                isStoredAvatar ? "use-credentials" : undefined,
              );
            }
          : undefined
      }
      onKeyDown={
        canPreviewImage
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                onImageClick(
                  imageUrl,
                  name,
                  isStoredAvatar ? "use-credentials" : undefined,
                );
              }
            }
          : undefined
      }
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          {...(isStoredAvatar ? { crossOrigin: "use-credentials" } : {})}
        />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
