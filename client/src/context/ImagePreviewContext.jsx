import { createContext, useCallback, useContext, useState } from "react";
import ImagePreviewModal from "../components/common/ImagePreviewModal.jsx";

const ImagePreviewContext = createContext(null);

export function ImagePreviewProvider({ children }) {
  const [preview, setPreview] = useState(null);
  const openImagePreview = useCallback((src, alt, crossOrigin) => {
    if (src) setPreview({ src, alt, crossOrigin });
  }, []);
  const closeImagePreview = useCallback(() => setPreview(null), []);

  return (
    <ImagePreviewContext.Provider value={{ openImagePreview }}>
      {children}
      {preview && (
        <ImagePreviewModal
          src={preview.src}
          alt={preview.alt}
          crossOrigin={preview.crossOrigin}
          onClose={closeImagePreview}
        />
      )}
    </ImagePreviewContext.Provider>
  );
}

export function useImagePreview() {
  const context = useContext(ImagePreviewContext);
  if (!context) {
    throw new Error("useImagePreview must be used within an ImagePreviewProvider");
  }
  return context;
}
