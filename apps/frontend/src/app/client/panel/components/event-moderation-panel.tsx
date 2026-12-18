import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminEvent,
  AdminEventPhoto,
  AdminOrderSummary,
  AdminRemovalRequest,
  ApiError,
  deleteAdminEventPhoto,
  formatBrl,
  listAdminEventOrders,
  listAdminEventPhotos,
  listAdminRemovalRequests,
  resolveAdminRemovalRequest,
  uploadAdminEventPhotos,
} from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";

interface EventModerationPanelProps {
  event: AdminEvent;
  theme: ClientThemeConfig;
  onRefresh: () => void;
  onExpired: () => void;
}

type ModerationTab = "photos" | "lgpd" | "orders";

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Aguardando Pix",
  paid: "Pago",
  cancelled: "Cancelado",
  expired: "Expirado",
};

const REMOVAL_STATUS_LABELS: Record<AdminRemovalRequest["status"], string> = {
  pending: "Pendente",
  resolved: "Foto removida",
  dismissed: "Dispensado",
};

export function EventModerationPanel({
  event,
  theme,
  onRefresh,
  onExpired,
}: EventModerationPanelProps) {
  const [tab, setTab] = useState<ModerationTab>(
    event.pending_removals_count > 0 ? "lgpd" : "photos"
  );
  const [photos, setPhotos] = useState<AdminEventPhoto[]>([]);
  const [requests, setRequests] = useState<AdminRemovalRequest[]>([]);
  const [orders, setOrders] = useState<AdminOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleFailure = useCallback(
    (error: unknown, fallback: string) => {
      if (error instanceof ApiError && error.status === 401) {
        onExpired();
      }
      toast.error(error instanceof Error ? error.message : fallback);
    },
    [onExpired]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [photosRes, reqRes, ordersRes] = await Promise.all([
        listAdminEventPhotos(event.id),
        listAdminRemovalRequests(event.id),
        event.delivery_mode === "paid"
          ? listAdminEventOrders(event.id)
          : Promise.resolve({ orders: [] as AdminOrderSummary[] }),
      ]);
      setPhotos(photosRes.photos);
      setRequests(reqRes.requests);
      setOrders(ordersRes.orders);
    } catch (error) {
      handleFailure(error, "Não foi possível carregar detalhes do evento.");
    } finally {
      setLoading(false);
    }
  }, [event.delivery_mode, event.id, handleFailure]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 20);
    setUploading(true);
    try {
      const result = await uploadAdminEventPhotos(event.id, files);
      const uploadedCount = result.uploaded.length;
      const failedCount = result.failed.length;
      if (uploadedCount > 0) {
        toast.success(
          `${uploadedCount} ${uploadedCount === 1 ? "foto enviada" : "fotos enviadas"} e indexadas.`
        );
      }
      if (failedCount > 0) {
        toast.error(`${failedCount} ${failedCount === 1 ? "arquivo falhou" : "arquivos falharam"}.`);
      }
      await loadData();
      onRefresh();
    } catch (error) {
      handleFailure(error, "Erro ao enviar fotos.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePhoto = async (fileId: string) => {
    setBusyId(fileId);
    try {
      await deleteAdminEventPhoto(event.id, fileId);
      toast.success("Foto removida do índice.");
      setPhotos((prev) => prev.filter((item) => item.file_id !== fileId));
      onRefresh();
    } catch (error) {
      handleFailure(error, "Erro ao remover foto.");
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveRequest = async (
    requestId: string,
    action: "remove_photo" | "dismiss"
  ) => {
    setBusyId(requestId);
    try {
      await resolveAdminRemovalRequest(event.id, requestId, action);
      toast.success(
        action === "remove_photo"
          ? "Foto excluída e solicitação LGPD concluída."
          : "Solicitação marcada como dispensada."
      );
      await loadData();
      onRefresh();
    } catch (error) {
      handleFailure(error, "Erro ao processar solicitação LGPD.");
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <div
      className="rounded-xl border p-4 space-y-4"
      style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("photos")}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: tab === "photos" ? theme.ink : theme.surfaceBg,
              color: tab === "photos" ? theme.surfaceBg : theme.ink,
              border: `1px solid ${theme.border}`,
            }}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Fotos ({photos.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("lgpd")}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: tab === "lgpd" ? theme.ink : theme.surfaceBg,
              color: tab === "lgpd" ? theme.surfaceBg : theme.ink,
              border: `1px solid ${theme.border}`,
            }}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>LGPD ({pendingCount})</span>
          </button>

          {event.delivery_mode === "paid" && (
            <button
              type="button"
              onClick={() => setTab("orders")}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: tab === "orders" ? theme.ink : theme.surfaceBg,
                color: tab === "orders" ? theme.surfaceBg : theme.ink,
                border: `1px solid ${theme.border}`,
              }}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Vendas ({orders.length})</span>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
          style={{ color: theme.inkMuted }}
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          <span>Recarregar</span>
        </button>
      </div>

      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs" style={{ color: theme.inkMuted }}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Carregando...</span>
        </div>
      ) : tab === "photos" ? (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs" style={{ color: theme.inkMuted }}>
              Envie até 20 fotos por vez (JPEG/PNG/WebP, até 12 MB cada) direto para o armazenamento local sem precisar do Google Drive.
            </p>
            <label
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-medium shrink-0 cursor-pointer ${
                uploading ? "opacity-50 pointer-events-none" : ""
              } ${theme.buttonRadiusClass}`}
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
              <span>{uploading ? "Indexando..." : "Upload direto"}</span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading}
                onChange={(e) => {
                  const files = e.target.files;
                  e.target.value = "";
                  void handleDirectUpload(files);
                }}
                className="hidden"
              />
            </label>
          </div>

          {photos.length === 0 ? (
            <p className="text-xs py-3 text-center" style={{ color: theme.inkMuted }}>
              Nenhuma foto indexada neste evento ainda.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y rounded-lg border" style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}>
              {photos.map((photo) => (
                <div
                  key={photo.file_id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  style={{ borderColor: theme.border }}
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate" style={{ color: theme.ink }}>
                      {photo.file_name}
                    </p>
                    <p className="text-[11px]" style={{ color: theme.inkMuted }}>
                      {photo.source_type === "upload" ? "Upload direto" : "Google Drive"} ·{" "}
                      {photo.faces_count} {photo.faces_count === 1 ? "rosto" : "rostos"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === photo.file_id}
                    onClick={() => void handleDeletePhoto(photo.file_id)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-[#B91C1C] cursor-pointer disabled:opacity-50 shrink-0"
                    style={{ borderColor: theme.border }}
                    aria-label={`Remover ${photo.file_name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === "lgpd" ? (
        <div className="space-y-2.5">
          {requests.length === 0 ? (
            <p className="text-xs py-3 text-center" style={{ color: theme.inkMuted }}>
              Nenhuma solicitação de remoção LGPD para este evento.
            </p>
          ) : (
            requests.map((req) => (
              <div
                key={req.id}
                className="rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium" style={{ color: theme.ink }}>
                      {req.requester_contact}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                      style={{
                        backgroundColor: req.status === "pending" ? "#FEF3C7" : theme.surfaceMutedBg,
                        color: req.status === "pending" ? "#92400E" : theme.inkMuted,
                      }}
                    >
                      {REMOVAL_STATUS_LABELS[req.status]}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] truncate" style={{ color: theme.inkMuted }}>
                    Foto: {req.file_id}
                  </p>
                  {req.reason && (
                    <p style={{ color: theme.inkMuted }}>Motivo: {req.reason}</p>
                  )}
                </div>

                {req.status === "pending" && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleResolveRequest(req.id, "remove_photo")}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#B91C1C] text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Remover foto</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleResolveRequest(req.id, "dismiss")}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      style={{ borderColor: theme.border, color: theme.inkMuted }}
                    >
                      <XCircle className="h-3 w-3" />
                      <span>Dispensar</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {orders.length === 0 ? (
            <p className="text-xs py-3 text-center" style={{ color: theme.inkMuted }}>
              Nenhum pedido registrado neste evento ainda.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y rounded-lg border" style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}>
              {orders.map((order) => (
                <div
                  key={order.order_id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 text-xs"
                  style={{ borderColor: theme.border }}
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate" style={{ color: theme.ink }}>
                      {order.buyer_name ? `${order.buyer_name} (${order.buyer_email})` : order.buyer_email}
                    </p>
                    <p className="text-[11px]" style={{ color: theme.inkMuted }}>
                      {order.items_count} {order.items_count === 1 ? "foto" : "fotos"} · Líquido{" "}
                      {formatBrl(order.subtotal_cents)} · Total {formatBrl(order.total_cents)}
                    </p>
                  </div>
                  <span
                    className="inline-flex items-center self-start sm:self-center rounded-full px-2.5 py-0.5 text-[10px] font-medium shrink-0"
                    style={{
                      backgroundColor: order.status === "paid" ? "#DCFCE7" : theme.surfaceMutedBg,
                      color: order.status === "paid" ? "#166534" : theme.inkMuted,
                    }}
                  >
                    {ORDER_STATUS_LABELS[order.status] || order.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}