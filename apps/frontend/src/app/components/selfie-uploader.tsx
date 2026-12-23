import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Camera, ImagePlus, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClientBrandMark } from "@/themes/brand-marks";
import { CLIENT_THEMES } from "@/themes/registry";
import { ClientThemeConfig } from "@/themes/types";
import { scaleInPop, springs } from "@/lib/animations";
import { SelfiePreviewCard } from "./selfie-preview-card";

const MAX_SELFIES = 3;

interface SelfieUploaderProps {
  selectedFiles: File[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  isSearching?: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  cameraInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenCamera?: () => void;
  theme?: ClientThemeConfig;
}

export function SelfieUploader({
  selectedFiles,
  onAddFiles,
  onRemoveFile,
  isSearching,
  fileInputRef,
  cameraInputRef,
  onOpenCamera,
  theme = CLIENT_THEMES.siqui,
}: SelfieUploaderProps) {
  const triggerCamera = () => {
    if (onOpenCamera) {
      onOpenCamera();
      return;
    }
    cameraInputRef.current?.click();
  };
  const prefersReducedMotion = useReducedMotion();
  const [dragOver, setDragOver] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);

  useEffect(() => {
    const urls = selectedFiles.map((file) => URL.createObjectURL(file));
    setPreviewUrls(urls);
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [selectedFiles]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(Array.from(e.dataTransfer.files));
    }
  };

  const canAddMore = selectedFiles.length < MAX_SELFIES;

  return (
    <div className="w-full space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(Array.from(e.target.files));
            e.target.value = "";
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
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(Array.from(e.target.files));
            e.target.value = "";
          }
        }}
      />

      <AnimatePresence mode="wait">
        {selectedFiles.length > 0 ? (
          <motion.div
            key="selfies-list"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-2.5"
          >
            {selectedFiles.map((file, index) => (
              <SelfiePreviewCard
                key={`${file.name}-${file.lastModified}-${index}`}
                previewUrl={previewUrls[index] || ""}
                file={file}
                isSearching={isSearching}
                onClear={() => onRemoveFile(index)}
                theme={theme}
              />
            ))}

            {canAddMore && (
              <div
                className="rounded-2xl border border-dashed p-3.5 space-y-2.5"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                <div className="flex items-start gap-2">
                  <Sparkles className="h-3.5 w-3.5 mt-0.5 shrink-0" style={{ color: theme.primary }} />
                  <p className="text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
                    <strong style={{ color: theme.ink }}>+ Foto (opcional):</strong> sugestão — adicione também uma
                    foto de lado (perfil) para melhorar os resultados ({selectedFiles.length}/{MAX_SELFIES}).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSearching}
                    onClick={triggerCamera}
                    className="min-h-[34px] text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" style={{ color: theme.primary }} />
                    <span>Câmera</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSearching}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[34px] text-xs"
                  >
                    <ImagePlus className="h-3.5 w-3.5" style={{ color: theme.secondary }} />
                    <span>Galeria</span>
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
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
            <p className="mt-1 text-xs" style={{ color: theme.inkMuted }}>
              Depois você poderá adicionar até 2 fotos extras (como rosto de perfil).
            </p>

            <div className="mt-4 grid grid-cols-2 sm:flex items-center justify-center gap-2 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={triggerCamera}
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
