import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Camera, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClientBrandMark } from "@/themes/brand-marks";
import { CLIENT_THEMES } from "@/themes/registry";
import { ClientThemeConfig } from "@/themes/types";
import { scaleInPop, springs } from "@/lib/animations";
import { SelfiePreviewCard } from "./selfie-preview-card";

interface SelfieUploaderProps {
  onFileSelected: (file: File | null) => void;
  selectedFile: File | null;
  isSearching?: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  cameraInputRef: React.RefObject<HTMLInputElement | null>;
  theme?: ClientThemeConfig;
}

export function SelfieUploader({
  onFileSelected,
  selectedFile,
  isSearching,
  fileInputRef,
  cameraInputRef,
  theme = CLIENT_THEMES.siqui,
}: SelfieUploaderProps) {
  const prefersReducedMotion = useReducedMotion();
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      onFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleClear = () => {
    onFileSelected(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  };

  return (
    <div className="w-full">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            onFileSelected(e.target.files[0]);
          }
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            onFileSelected(e.target.files[0]);
          }
        }}
      />

      <AnimatePresence mode="wait">
        {previewUrl && selectedFile ? (
          <SelfiePreviewCard
            previewUrl={previewUrl}
            file={selectedFile}
            isSearching={isSearching}
            onClear={handleClear}
            theme={theme}
          />
        ) : (
          <motion.div
            key="dropzone"
            variants={prefersReducedMotion ? undefined : scaleInPop}
            initial={prefersReducedMotion ? false : "hidden"}
            animate="visible"
            exit="exit"
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            transition={springs.snappy}
            className="relative flex flex-col items-center justify-center p-6 rounded-2xl border border-dashed transition-colors text-center"
            style={{
              borderColor: dragOver ? theme.primary : theme.border,
              backgroundColor: dragOver ? theme.accentSoft : theme.surfaceBg,
            }}
          >
            <div
              className="flex h-11 w-11 items-center justify-center rounded-full border mb-3"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
            >
              <ClientBrandMark themeKey={theme.key} size={24} />
            </div>

            <p className="text-sm font-medium" style={{ color: theme.ink }}>
              Escolha uma selfie só sua, com o rosto bem iluminado.
            </p>

            <div className="mt-4 grid grid-cols-2 sm:flex items-center justify-center gap-2 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full sm:w-auto min-h-[40px]"
              >
                <Camera className="h-3.5 w-3.5" style={{ color: theme.primary }} />
                <span>Câmera</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto min-h-[40px]"
              >
                <ImagePlus className="h-3.5 w-3.5" style={{ color: theme.secondary }} />
                <span>Galeria</span>
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
