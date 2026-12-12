"use client";

import { useEffect, useRef, useState } from "react";
import {
  detectImageMimeFromBytes,
  isAllowedImageMime,
  isValidImageSize,
} from "@/services/storage/media";

type UseBannerSelectionOptions = {
  onError: (message: string | null) => void;
};

export function useBannerSelection({ onError }: UseBannerSelectionOptions) {
  const previewUrlRef = useRef<string | null>(null);
  const fileSelectionIdRef = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(
    () => () => {
      fileSelectionIdRef.current += 1;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    },
    [],
  );

  const clearSelectedFile = () => {
    fileSelectionIdRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setFile(null);
    setPreviewUrl(null);
  };

  const handleSelectedFile = async (selectedFile: File | undefined) => {
    if (!selectedFile) return;

    const selectionId = ++fileSelectionIdRef.current;
    let validationError: string | null = null;

    if (!isAllowedImageMime(selectedFile.type)) {
      validationError = "Choose a PNG or JPEG image.";
    } else if (!isValidImageSize(selectedFile.size)) {
      validationError = "Image must be between 1 byte and 5 MB.";
    } else {
      try {
        const bytes = new Uint8Array(
          await selectedFile.slice(0, 8).arrayBuffer(),
        );
        if (selectionId !== fileSelectionIdRef.current) return;
        if (detectImageMimeFromBytes(bytes) !== selectedFile.type) {
          validationError =
            "The selected file does not match its PNG/JPEG type.";
        }
      } catch {
        if (selectionId !== fileSelectionIdRef.current) return;
        validationError = "Could not read the selected image.";
      }
    }

    if (selectionId !== fileSelectionIdRef.current) return;

    if (validationError) {
      clearSelectedFile();
      onError(validationError);
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const nextPreviewUrl = URL.createObjectURL(selectedFile);
    previewUrlRef.current = nextPreviewUrl;
    setFile(selectedFile);
    setPreviewUrl(nextPreviewUrl);
    onError(null);
  };

  return {
    file,
    previewUrl,
    clearSelectedFile,
    handleSelectedFile,
  };
}
