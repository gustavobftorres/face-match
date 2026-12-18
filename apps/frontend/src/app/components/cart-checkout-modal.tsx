import { FormEvent, useState } from "react";
import { Check, Copy, Download, ShieldCheck, ShoppingBag, X } from "lucide-react";
import { toast } from "sonner";
import {
  BundleTier,
  calculateCartPricing,
  confirmMockOrder,
  createPublicOrder,
  formatBrl,
  getPublicEventImageUrl,
  PublicOrder,
} from "@/lib/tenant-api";
import { FaceSearchMatch } from "@/lib/types";
import { ClientThemeConfig } from "@/themes/types";

interface CartCheckoutModalProps {
  open: boolean;
  eventId: string;
  eventName: string;
  unitPriceCents: number;
  bundlePricing: BundleTier[];
  selectedMatches: FaceSearchMatch[];
  theme: ClientThemeConfig;
  onClose: () => void;
  onUnlocked: (fileIds: string[], grantToken: string) => void;
}

export function CartCheckoutModal({
  open,
  eventId,
  eventName,
  unitPriceCents,
  bundlePricing,
  selectedMatches,
  theme,
  onClose,
  onUnlocked,
}: CartCheckoutModalProps) {
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);

  if (!open) return null;

  const pricing = calculateCartPricing(selectedMatches.length, unitPriceCents, bundlePricing);

  const handleCreateOrder = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await createPublicOrder(eventId, {
        file_ids: selectedMatches.map((item) => item.file_id),
        buyer_email: buyerEmail.trim(),
        buyer_name: buyerName.trim() || null,
        fee_passed_to_buyer: true,
      });
      setOrder(created);
      toast.success("Cobrança Pix gerada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao gerar pedido.");
    } finally {
      setBusy(false);
    }
  };

  const handleSimulatePayment = async () => {
    if (!order) return;
    setBusy(true);
    try {
      const paid = await confirmMockOrder(eventId, order.order_id);
      setOrder(paid);
      if (paid.download_grant) {
        onUnlocked(
          paid.items.map((item) => item.file_id),
          paid.download_grant
        );
      }
      toast.success("Pagamento confirmado! Fotos liberadas em alta resolução.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao confirmar pagamento.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPix = async () => {
    if (!order?.pix_code) return;
    try {
      await navigator.clipboard.writeText(order.pix_code);
      setCopiedPix(true);
      toast.success("Código Pix copiado.");
      setTimeout(() => setCopiedPix(false), 2000);
    } catch {
      toast.info(order.pix_code);
    }
  };

  const handleClose = () => {
    setOrder(null);
    onClose();
  };

  return (
    <div
      onClick={handleClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
        style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
      >
        <div
          className="flex items-center justify-between px-5 py-4 border-b"
          style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="h-4 w-4 shrink-0" style={{ color: theme.primary }} />
            <h3 className="text-sm sm:text-base font-semibold truncate" style={{ color: theme.ink }}>
              Checkout · {eventName}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar checkout"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full cursor-pointer"
            style={{ backgroundColor: theme.surfaceMutedBg, color: theme.ink }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {!order ? (
            <form onSubmit={(e) => void handleCreateOrder(e)} className="space-y-4">
              <div
                className="rounded-2xl border p-4 space-y-2 text-xs sm:text-sm"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                <div className="flex justify-between" style={{ color: theme.inkMuted }}>
                  <span>
                    {selectedMatches.length} {selectedMatches.length === 1 ? "foto" : "fotos"} ×{" "}
                    {formatBrl(pricing.effectiveUnit)}
                  </span>
                  <span style={{ color: theme.ink }}>{formatBrl(pricing.subtotal)}</span>
                </div>
                {pricing.effectiveUnit < unitPriceCents && (
                  <p className="text-xs font-medium text-[#166534]">
                    Desconto progressivo aplicado (de {formatBrl(unitPriceCents)} por{" "}
                    {formatBrl(pricing.effectiveUnit)}/foto).
                  </p>
                )}
                <div className="flex justify-between" style={{ color: theme.inkMuted }}>
                  <span>Taxa de serviço (10%)</span>
                  <span style={{ color: theme.ink }}>{formatBrl(pricing.platformFee)}</span>
                </div>
                <div
                  className="pt-2 border-t flex justify-between font-semibold"
                  style={{ borderColor: theme.border, color: theme.ink }}
                >
                  <span>Total via Pix</span>
                  <span>{formatBrl(pricing.total)}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="buyer-name" className="block text-xs font-medium" style={{ color: theme.ink }}>
                    Seu nome
                  </label>
                  <input
                    id="buyer-name"
                    type="text"
                    maxLength={120}
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Como prefere ser identificado"
                    className="w-full h-11 px-3.5 rounded-xl border text-sm"
                    style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="buyer-email" className="block text-xs font-medium" style={{ color: theme.ink }}>
                    Seu e-mail (para recibo)
                  </label>
                  <input
                    id="buyer-email"
                    type="email"
                    required
                    maxLength={254}
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    className="w-full h-11 px-3.5 rounded-xl border text-sm"
                    style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || selectedMatches.length === 0}
                className={`w-full h-11 px-5 text-sm font-medium cursor-pointer disabled:opacity-50 ${theme.buttonRadiusClass}`}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              >
                {busy ? "Gerando Pix..." : `Gerar Pix (${formatBrl(pricing.total)})`}
              </button>
            </form>
          ) : order.status === "paid" ? (
            <div className="space-y-4">
              <div
                className="rounded-2xl border p-4 flex items-start gap-3"
                style={{ borderColor: "#BBF7D0", backgroundColor: "#F0FDF4" }}
              >
                <ShieldCheck className="h-5 w-5 text-[#166534] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-[#166534]">
                  <p className="font-semibold">Pagamento confirmado!</p>
                  <p className="mt-0.5">
                    Suas {order.items.length} fotos sem marca d&apos;água estão liberadas para download em alta.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {order.items.map((item) => (
                  <div
                    key={item.file_id}
                    className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
                    style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
                  >
                    <span className="text-xs font-medium truncate" style={{ color: theme.ink }}>
                      {item.file_name}
                    </span>
                    <a
                      href={getPublicEventImageUrl(eventId, item.file_id, "full", true, order.download_grant)}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium shrink-0 ${theme.buttonRadiusClass}`}
                      style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Baixar limpa</span>
                    </a>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className="rounded-2xl border p-4 space-y-2.5"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: theme.inkMuted }}>Pedido #{order.order_id.slice(0, 8)}</span>
                  <span className="font-semibold" style={{ color: theme.ink }}>
                    {formatBrl(order.total_cents)}
                  </span>
                </div>
                <p className="text-xs font-medium" style={{ color: theme.ink }}>
                  Pix Copia e Cola (ambiente local mock):
                </p>
                <div
                  className="rounded-xl border p-2.5 text-[11px] font-mono break-all"
                  style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.inkMuted }}
                >
                  {order.pix_code}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyPix()}
                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                  style={{ borderColor: theme.border, color: theme.ink }}
                >
                  {copiedPix ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedPix ? "Copiado" : "Copiar Pix"}</span>
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSimulatePayment()}
                className={`w-full h-11 px-5 text-sm font-medium cursor-pointer disabled:opacity-50 ${theme.buttonRadiusClass}`}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              >
                {busy ? "Confirmando..." : "Simular pagamento Pix (Local)"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
