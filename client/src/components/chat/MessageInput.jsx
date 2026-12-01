import { useEffect, useRef, useState } from "react";

export default function MessageInput({
  onSend,
  onUpload,
  uploadProgress = null,
  onTyping,
  onError,
  disabled,
}) {
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const typingTimer = useRef(null);
  const fileInput = useRef(null);

  useEffect(() => () => clearTimeout(typingTimer.current), []);

  async function submit(event) {
    event.preventDefault();
    const text = content.trim();
    if (!text || sending || disabled) return;
    setSending(true);
    clearTimeout(typingTimer.current);
    onTyping(false);
    try {
      await onSend(text);
      setContent("");
    } catch (error) {
      onError(error.message || "Could not send message");
    } finally {
      setSending(false);
    }
  }

  function updateContent(value) {
    setContent(value);
    onTyping(Boolean(value.trim()));
    clearTimeout(typingTimer.current);
    if (value.trim()) {
      typingTimer.current = setTimeout(() => onTyping(false), 1000);
    }
  }

  async function selectFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onError("Files cannot exceed 10 MB");
      return;
    }
    try {
      await onUpload(file);
    } catch (error) {
      onError(error.message || "Could not upload file");
    }
  }

  return (
    <form className="message-form" onSubmit={submit}>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept=".jpg,.jpeg,.png,.gif,.webp,.mp4,.webm,.pdf,.txt,.csv,.doc,.docx,.xlsx,.pptx"
        onChange={selectFile}
        disabled={disabled || uploadProgress !== null}
      />
      <button
        className="attach-button"
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={disabled || uploadProgress !== null}
        aria-label="Attach an image, video, or document"
        title="Attach file (10 MB max)"
      >
        +
      </button>
      <textarea
        value={content}
        onChange={(event) => updateContent(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form.requestSubmit();
          }
        }}
        placeholder="Write a message..."
        rows="1"
        maxLength="5000"
        disabled={disabled}
      />
      <button type="submit" disabled={disabled || sending || !content.trim()}>
        Send
      </button>
      {uploadProgress !== null && (
        <span className="upload-progress" role="status">Uploading {uploadProgress}%</span>
      )}
    </form>
  );
}
