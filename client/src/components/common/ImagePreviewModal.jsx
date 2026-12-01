import { useCallback, useEffect, useRef, useState } from "react";

export default function ImagePreviewModal({ src, alt, crossOrigin, onClose }) {
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeButtonRef = useRef(null);

  const beginClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        beginClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [beginClose]);

  return (
    <div
      className={`image-preview-backdrop ${closing ? "is-closing" : ""}`}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) beginClose();
      }}
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`image-preview-dialog ${closing ? "is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={alt ? `Image preview: ${alt}` : "Image preview"}
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="image-preview-close"
          aria-label="Close image preview"
          onClick={beginClose}
        >
          ×
        </button>
        <img
          className="image-preview-image"
          src={src}
          alt={alt || "Profile picture"}
          {...(crossOrigin ? { crossOrigin } : {})}
        />
      </section>
    </div>
  );
}
