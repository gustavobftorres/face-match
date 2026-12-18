import { FormEvent, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Download, ExternalLink, Flag, ShoppingBag, X } from "lucide-react";
import { toast } from "sonner";
import { requestPhotoRemoval } from "@/lib/tenant-api";
import { FaceSearchMatch } from "@/lib/types";
import { CLIENT_THEMES } from "@/themes/registry";
import { ClientThemeConfig } from "@/themes/types";
import { modalBackdrop, modalSheet } from "@/lib/animations";
import { ImageUrlBuilder } from "./search-results-grid";

interface ImageDetailModalProps {
  match: FaceSearchMatch | null;
  eventId?: string | null;
  onClose: () => void;
  imageUrlBuilder: ImageUrlBuilder;
  theme?: ClientThemeConfig;
  isPaidEvent?: boolean;
  inCart?: boolean;
  isUnlocked?: boolean;
  onToggleCart?: (fileId: string) => void;
}

export function ImageDetailModal({
  match,
  eventId,
  onClose,
  imageUrlBuilder,
  theme = CLIENT_THEMES.siqui,
  isPaidEvent = false,
  inCart = false,
  isUnlocked = false,
  onToggleCart,
}: ImageDetailModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [showRemovalForm, setShowRemovalForm] = useState(false);
  const [contact, setContact] = useState("");
  const [reason, setReason] = useState("");
  const [submittingRemoval, setSubmittingRemoval] = useState(false);

  useEffect(() => {
    setPreviewLoaded(false);
    setShowRemovalForm(false);
    setContact("");
    setReason("");
  }, [match?.file_id]);

  useEffect(() => {
    if (!match) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [match, onClose]);

  const thumbUrl = match ? imageUrlBuilder(match.file_id, "thumb", false) : "";
  const previewUrl = match ? imageUrlBuilder(match.file_id, "preview", false) : "";
  const downloadUrl = match ? imageUrlBuilder(match.file_id, "full", true) : "";
  const canDownloadDirectly = !isPaidEvent || isUnlocked;

  const handleRemovalSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!eventId || !match) return;
    setSubmittingRemoval(true);
    try {
      await requestPhotoRemoval(eventId, {
        file_id: match.file_id,
        requester_contact: contact.trim(),
        reason: reason.trim() || null,
      });
      toast.success("Solicitação LGPD registrada. O organizador analisará a remoção.");
      setShowRemovalForm(false);
      setContact("");
      setReason("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao enviar solicitação.");
    } finally {
      setSubmittingRemoval(false);
    }
  };

  return (
    <AnimatePresence>
      {match && (
        <motion.div
          key="image-modal-backdrop"
          variants={prefersReducedMotion ? undefined : modalBackdrop}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          exit="exit"
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs sm:p-6"
        >
          <motion.div
            key="image-modal-sheet"
            variants={prefersReducedMotion ? undefined : modalSheet}
            initial={prefersReducedMotion ? false : "hidden"}
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
            style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
          >
            <div
              className="flex items-center justify-between px-4 py-3.5 sm:px-6 border-b gap-2"
              style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
            >
              <h3
                className="text-sm sm:text-base font-medium truncate max-w-[170px] sm:max-w-md"
                style={{ color: theme.ink }}
              >
                {match.file_name}
              </h3>

              <div className="flex items-center gap-2 shrink-0">
                {canDownloadDirectly ? (
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 ${theme.buttonRadiusClass}`}
                    style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Baixar</span>
                    <ExternalLink className="h-3 w-3 opacity-75 hidden sm:inline" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleCart?.(match.file_id)}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer ${theme.buttonRadiusClass}`}
                    style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                  >
                    {inCart ? <Check className="h-3.5 w-3.5" /> : <ShoppingBag className="h-3.5 w-3.5" />}
                    <span>{inCart ? "No carrinho" : "Adicionar ao carrinho"}</span>
                  </button>
                )}
                {eventId && (
                  <button
                    type="button"
                    onClick={() => setShowRemovalForm((prev) => !prev)}
                    aria-label="Solicitar remoção LGPD"
                    title="Solicitar remoção desta foto (LGPD)"
                    className="inline-flex items-center justify-center h-9 w-9 rounded-full border cursor-pointer"
                    style={{ borderColor: theme.border, color: theme.inkMuted, backgroundColor: theme.canvasBg }}
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar"
                  className="inline-flex items-center justify-center h-9 w-9 rounded-full transition-opacity hover:opacity-80 cursor-pointer"
                  style={{ backgroundColor: theme.surfaceMutedBg, color: theme.ink }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {showRemovalForm && (
              <form
                onSubmit={(e) => void handleRemovalSubmit(e)}
                className="px-4 py-3 sm:px-6 border-b space-y-2.5"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                <p className="text-xs font-medium" style={{ color: theme.ink }}>
                  Solicitar remoção desta imagem (LGPD Art. 18)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={254}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="Seu e-mail ou WhatsApp"
                    className="h-9 px-3 rounded-xl border text-xs"
                    style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
                  />
                  <input
                    type="text"
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Motivo (opcional)"
                    className="h-9 px-3 rounded-xl border text-xs"
                    style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRemovalForm(false)}
                    className="h-8 px-3 text-xs cursor-pointer"
                    style={{ color: theme.inkMuted }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submittingRemoval}
                    className={`h-8 px-3.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${theme.buttonRadiusClass}`}
                    style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
                  >
                    {submittingRemoval ? "Enviando..." : "Enviar solicitação"}
                  </button>
                </div>
              </form>
            )}

            <div
              className="flex-1 overflow-auto flex items-center justify-center p-3 sm:p-6 min-h-[260px]"
              style={{ backgroundColor: theme.surfaceMutedBg }}
            >
              <div className="relative flex items-center justify-center">
                {!previewLoaded && (
                  <img
                    src={thumbUrl}
                    alt={match.file_name}
                    className="max-h-[68dvh] w-auto max-w-full object-contain rounded-2xl shadow-sm blur-[1px]"
                  />
                )}
                <img
                  src={previewUrl}
                  alt={match.file_name}
                  decoding="async"
                  onLoad={() => setPreviewLoaded(true)}
                  className={`max-h-[68dvh] w-auto max-w-full object-contain rounded-2xl shadow-sm transition-opacity duration-200 ${
                    previewLoaded
                      ? "opacity-100"
                      : "absolute inset-0 opacity-0 pointer-events-none"
                  }`}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
