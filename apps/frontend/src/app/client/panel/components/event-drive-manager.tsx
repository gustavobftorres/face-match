import { FormEvent, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderPlus,
  HardDrive,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminEvent,
  ApiError,
  BundleTier,
  createAdminEvent,
  deleteAdminEvent,
  DeliveryMode,
  formatBrl,
  indexAdminEventDrive,
  setAdminEventStatus,
  updateAdminEvent,
} from "@/lib/tenant-api";
import { useAuth } from "@/hooks/use-auth";
import { ClientThemeConfig } from "@/themes/types";
import { DriveIndexProgress } from "./drive-index-progress";
import { EventModerationPanel } from "./event-moderation-panel";

const STATUS_LABELS: Record<AdminEvent["status"], string> = {
  draft: "Rascunho",
  published: "Publicado",
  closed: "Encerrado",
};

const INDEX_LABELS: Record<AdminEvent["index_status"], string> = {
  idle: "Sem fotos",
  indexing: "Reindexação necessária",
  ready: "Galeria pronta",
  failed: "Falhou",
};

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

function parseBrlToCents(raw: string): number {
  const normalized = raw.trim().replace(/[^\d.,]/g, "").replace(",", ".");
  if (!normalized) return 0;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

function centsToInput(cents: number): string {
  if (!cents) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Sua sessão expirou. Entre novamente.";
    if (error.status === 403) return "Sem permissão para esta operação.";
    if (error.status === 404) return error.message || "Item ou pasta do Drive não encontrado.";
    if (error.status === 409) return "Este endereço (slug) já está em uso ou o status mudou.";
    if (error.status === 422) return error.message || "Verifique os campos preenchidos ou o link do Drive.";
  }
  return error instanceof Error ? error.message : "Erro ao concluir operação.";
}

interface EventDriveManagerProps {
  events: AdminEvent[];
  theme: ClientThemeConfig;
  onRefresh: () => void;
  onExpired: () => void;
}

export function EventDriveManager({
  events,
  theme,
  onRefresh,
  onExpired,
}: EventDriveManagerProps) {
  const { authState, login: connectDriveOAuth, logout: disconnectDriveOAuth } = useAuth();
  const [editing, setEditing] = useState<AdminEvent | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [initialDriveLink, setInitialDriveLink] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("free");
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [priceReais, setPriceReais] = useState("15,00");
  const [bundle3Reais, setBundle3Reais] = useState("");
  const [bundle5Reais, setBundle5Reais] = useState("");
  const [retentionDays, setRetentionDays] = useState("90");
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [driveInputs, setDriveInputs] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const publishedCount = events.filter((ev) => ev.status === "published").length;
  const totalPhotos = events.reduce((acc, ev) => acc + (ev.photo_count || 0), 0);
  const totalSearches = events.reduce((acc, ev) => acc + (ev.search_count || 0), 0);
  const totalDownloads = events.reduce((acc, ev) => acc + (ev.download_count || 0), 0);

  const resetForm = () => {
    setEditing(null);
    setName("");
    setSlug("");
    setDescription("");
    setInitialDriveLink("");
    setDeliveryMode("free");
    setWatermarkEnabled(false);
    setPriceReais("15,00");
    setBundle3Reais("");
    setBundle5Reais("");
    setRetentionDays("90");
    setSlugTouched(false);
  };

  const handleFailure = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      onExpired();
    }
    toast.error(describeError(error));
  };

  const handleSaveEvent = async (event: FormEvent) => {
    event.preventDefault();
    const unitCents = deliveryMode === "paid" ? parseBrlToCents(priceReais) : 0;
    if (deliveryMode === "paid" && unitCents <= 0) {
      toast.error("Defina um valor unitário maior que zero para eventos pagos.");
      return;
    }
    const bundles: BundleTier[] = [];
    if (deliveryMode === "paid") {
      const b3 = parseBrlToCents(bundle3Reais);
      const b5 = parseBrlToCents(bundle5Reais);
      if (b3 > 0) bundles.push({ min_qty: 3, unit_price_cents: b3 });
      if (b5 > 0) bundles.push({ min_qty: 5, unit_price_cents: b5 });
    }
    const parsedRetention = Math.min(3650, Math.max(1, Number.parseInt(retentionDays, 10) || 90));

    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim(),
        description: description.trim() || null,
        delivery_mode: deliveryMode,
        watermark_enabled: deliveryMode === "paid" ? true : watermarkEnabled,
        price_per_photo_cents: unitCents,
        bundle_pricing: bundles,
        retention_days: parsedRetention,
      };
      if (editing) {
        await updateAdminEvent(editing.id, payload);
        toast.success("Evento atualizado.");
      } else {
        const created = await createAdminEvent(payload);
        if (initialDriveLink.trim()) {
          const indexed = await indexAdminEventDrive(
            created.id,
            initialDriveLink.trim(),
            authState.accessToken
          );
          toast.success(indexed.message);
        } else {
          toast.success("Evento criado como rascunho.");
        }
      }
      resetForm();
      onRefresh();
    } catch (error) {
      handleFailure(error);
    } finally {
      setBusy(false);
    }
  };

  const handleIndexDrive = async (eventItem: AdminEvent) => {
    const link = (driveInputs[eventItem.id] || eventItem.drive_index_run?.folder_id || eventItem.drive_folder_id || "").trim();
    if (!link) {
      toast.error("Cole o link ou ID da pasta do Google Drive.");
      return;
    }
    setBusy(true);
    try {
      const result = await indexAdminEventDrive(eventItem.id, link, authState.accessToken);
      toast.success(result.message);
      setDriveInputs((prev) => ({ ...prev, [eventItem.id]: "" }));
      onRefresh();
    } catch (error) {
      handleFailure(error);
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (eventItem: AdminEvent, action: "publish" | "unpublish" | "close") => {
    setBusy(true);
    try {
      await setAdminEventStatus(eventItem.id, action);
      toast.success(
        action === "publish"
          ? "Evento publicado na vitrine do cliente."
          : action === "unpublish"
          ? "Evento movido para rascunho."
          : "Evento encerrado."
      );
      onRefresh();
    } catch (error) {
      handleFailure(error);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (eventItem: AdminEvent) => {
    setBusy(true);
    try {
      await deleteAdminEvent(eventItem.id);
      toast.success("Evento removido.");
      setConfirmDeleteId(null);
      onRefresh();
    } catch (error) {
      handleFailure(error);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async (eventItem: AdminEvent) => {
    const url = `${window.location.origin}/eventos/${eventItem.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(eventItem.id);
      toast.success("Link do evento copiado.");
      setTimeout(() => setCopiedId((prev) => (prev === eventItem.id ? null : prev)), 2000);
    } catch {
      toast.info(url);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {[
          { label: "Eventos / Publicados", value: `${events.length} / ${publishedCount}` },
          { label: "Fotos indexadas", value: totalPhotos.toLocaleString("pt-BR") },
          { label: "Buscas faciais", value: totalSearches.toLocaleString("pt-BR") },
          { label: "Downloads", value: totalDownloads.toLocaleString("pt-BR") },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border p-4"
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <p className="text-xs" style={{ color: theme.inkMuted }}>
              {stat.label}
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight" style={{ color: theme.ink }}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border p-4"
        style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
            style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.primary }}
          >
            {authState.isAuthenticated ? <ShieldCheck className="h-4 w-4" /> : <HardDrive className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium" style={{ color: theme.ink }}>
              {authState.isAuthenticated
                ? `Google Drive privado conectado (${authState.userEmail || "conta ativa"})`
                : "Pastas públicas do Google Drive ou upload direto de fotos"}
            </p>
            <p className="text-xs" style={{ color: theme.inkMuted }}>
              {authState.isAuthenticated
                ? "Você pode indexar pastas públicas/privadas do Drive ou subir fotos diretamente em cada evento."
                : "Só precisa conectar o Google Drive OAuth se quiser indexar pastas privadas."}
            </p>
          </div>
        </div>
        {authState.isAuthenticated ? (
          <button
            type="button"
            onClick={disconnectDriveOAuth}
            className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer shrink-0 ${theme.buttonRadiusClass}`}
            style={{ borderColor: theme.border, color: theme.ink, backgroundColor: theme.canvasBg }}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Desconectar Drive</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void connectDriveOAuth()}
            className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer shrink-0 ${theme.buttonRadiusClass}`}
            style={{ borderColor: theme.border, color: theme.ink, backgroundColor: theme.canvasBg }}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Conectar Drive privado</span>
          </button>
        )}
      </div>

      <form
        onSubmit={(event) => void handleSaveEvent(event)}
        className="rounded-2xl border p-5 sm:p-6 space-y-4"
        style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold" style={{ color: theme.ink }}>
            {editing ? `Editar evento: ${editing.name}` : "Novo evento"}
          </h2>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium underline cursor-pointer"
              style={{ color: theme.inkMuted }}
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="event-name" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Nome do evento
            </label>
            <input
              id="event-name"
              required
              maxLength={120}
              value={name}
              onChange={(event) => {
                const next = event.target.value;
                setName(next);
                if (!slugTouched) setSlug(slugify(next));
              }}
              placeholder="Ex.: 22.11.2026 - Corrida Beira-Mar"
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="event-slug" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Endereço (slug)
            </label>
            <input
              id="event-slug"
              required
              maxLength={63}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              title="Use letras minúsculas, números e hífens"
              value={slug}
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(event.target.value);
              }}
              placeholder="corrida-beira-mar"
              className="w-full h-11 px-3.5 rounded-xl border text-sm font-mono"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="event-desc" className="block text-xs font-medium" style={{ color: theme.ink }}>
            Descrição (opcional)
          </label>
          <textarea
            id="event-desc"
            rows={2}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Local, data ou observação para o álbum"
            className="w-full p-3.5 rounded-xl border text-sm"
            style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="event-delivery-mode" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Modelo de entrega
            </label>
            <select
              id="event-delivery-mode"
              value={deliveryMode}
              onChange={(event) => setDeliveryMode(event.target.value as DeliveryMode)}
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            >
              <option value="free">Gratuito (download liberado)</option>
              <option value="paid">Pago (venda por foto / Pix)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="event-retention" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Retenção LGPD (dias)
            </label>
            <input
              id="event-retention"
              type="number"
              min={1}
              max={3650}
              value={retentionDays}
              onChange={(event) => setRetentionDays(event.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            />
          </div>

          {deliveryMode === "free" ? (
            <div className="flex items-end">
              <label
                className="flex items-center gap-2.5 w-full min-h-11 px-3.5 py-2 rounded-xl border text-xs cursor-pointer"
                style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
              >
                <input
                  type="checkbox"
                  checked={watermarkEnabled}
                  onChange={(event) => setWatermarkEnabled(event.target.checked)}
                  className="h-4 w-4 rounded"
                  style={{ accentColor: theme.primary }}
                />
                <span>Marca d&apos;água nas miniaturas</span>
              </label>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="event-price" className="block text-xs font-medium" style={{ color: theme.ink }}>
                Preço por foto (R$)
              </label>
              <input
                id="event-price"
                type="text"
                required
                value={priceReais}
                onChange={(event) => setPriceReais(event.target.value)}
                placeholder="15,00"
                className="w-full h-11 px-3.5 rounded-xl border text-sm"
                style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
              />
            </div>
          )}
        </div>

        {deliveryMode === "paid" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border p-3.5" style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}>
            <div className="space-y-1">
              <label htmlFor="event-bundle-3" className="block text-xs font-medium" style={{ color: theme.ink }}>
                Pacote 3+ fotos (R$ por foto, opcional)
              </label>
              <input
                id="event-bundle-3"
                type="text"
                value={bundle3Reais}
                onChange={(event) => setBundle3Reais(event.target.value)}
                placeholder="Ex.: 12,00"
                className="w-full h-10 px-3 rounded-lg border text-sm"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="event-bundle-5" className="block text-xs font-medium" style={{ color: theme.ink }}>
                Pacote 5+ fotos (R$ por foto, opcional)
              </label>
              <input
                id="event-bundle-5"
                type="text"
                value={bundle5Reais}
                onChange={(event) => setBundle5Reais(event.target.value)}
                placeholder="Ex.: 10,00"
                className="w-full h-10 px-3 rounded-lg border text-sm"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
              />
            </div>
          </div>
        )}

        {!editing && (
          <div className="space-y-1.5">
            <label htmlFor="event-drive" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Link da pasta do Google Drive (opcional — já inicia a indexação)
            </label>
            <input
              id="event-drive"
              type="text"
              value={initialDriveLink}
              onChange={(event) => setInitialDriveLink(event.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            />
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className={`inline-flex items-center gap-2 h-11 px-5 text-sm font-medium transition-opacity disabled:opacity-50 cursor-pointer ${theme.buttonRadiusClass}`}
            style={{ backgroundColor: theme.primary, color: theme.primaryText }}
          >
            <Plus className="h-4 w-4" />
            <span>{editing ? "Salvar alterações" : "Criar evento"}</span>
          </button>
        </div>
      </form>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold" style={{ color: theme.ink }}>
            Seus eventos e galerias
          </h2>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            style={{ color: theme.inkMuted }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Atualizar</span>
          </button>
        </div>

        {events.length === 0 ? (
          <div
            className="rounded-2xl border border-dashed p-10 text-center"
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <p className="text-sm font-medium" style={{ color: theme.ink }}>
              Nenhum evento cadastrado ainda.
            </p>
            <p className="mt-1 text-xs" style={{ color: theme.inkMuted }}>
              Crie o primeiro evento acima e envie fotos direto ou vincule uma pasta do Google Drive.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {events.map((eventItem) => {
              const isExpanded = expandedId === eventItem.id;
              return (
                <div
                  key={eventItem.id}
                  className="rounded-2xl border p-5 space-y-4"
                  style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold truncate" style={{ color: theme.ink }}>
                          {eventItem.name}
                        </h3>
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor:
                              eventItem.status === "published" ? "#DCFCE7" : theme.surfaceMutedBg,
                            color: eventItem.status === "published" ? "#166534" : theme.ink,
                          }}
                        >
                          {STATUS_LABELS[eventItem.status]}
                        </span>
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor:
                              eventItem.index_status === "ready"
                                ? "#E0F2FE"
                                : eventItem.index_status === "indexing"
                                ? "#FEF3C7"
                                : theme.surfaceMutedBg,
                            color:
                              eventItem.index_status === "ready"
                                ? "#075985"
                                : eventItem.index_status === "indexing"
                                ? "#92400E"
                                : theme.inkMuted,
                          }}
                        >
                          {INDEX_LABELS[eventItem.index_status]}
                        </span>
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor:
                              eventItem.delivery_mode === "paid" ? "#FCE7F3" : theme.surfaceMutedBg,
                            color: eventItem.delivery_mode === "paid" ? "#9D174D" : theme.inkMuted,
                          }}
                        >
                          {eventItem.delivery_mode === "paid"
                            ? `Pago · ${formatBrl(eventItem.price_per_photo_cents)}`
                            : "Gratuito"}
                        </span>
                      </div>

                      <p className="text-xs font-mono" style={{ color: theme.inkMuted }}>
                        /eventos/{eventItem.slug} · {eventItem.photo_count.toLocaleString("pt-BR")} fotos ·{" "}
                        {eventItem.faces_count.toLocaleString("pt-BR")} rostos · LGPD {eventItem.retention_days}d
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px]" style={{ color: theme.inkMuted }}>
                        <span>Buscas: <strong style={{ color: theme.ink }}>{eventItem.search_count}</strong></span>
                        <span>Sem match: <strong style={{ color: theme.ink }}>{eventItem.zero_result_count}</strong></span>
                        <span>Downloads: <strong style={{ color: theme.ink }}>{eventItem.download_count}</strong></span>
                        {eventItem.delivery_mode === "paid" && (
                          <>
                            <span>Pedidos pagos: <strong style={{ color: theme.ink }}>{eventItem.orders_paid_count}</strong></span>
                            <span>Receita líquida: <strong style={{ color: theme.ink }}>{formatBrl(eventItem.revenue_cents)}</strong></span>
                          </>
                        )}
                      </div>

                      {eventItem.drive_folder_id && (
                        <p className="text-xs font-mono truncate" style={{ color: theme.inkMuted }}>
                          Drive ID: {eventItem.drive_folder_id}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {eventItem.status === "published" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(eventItem, "unpublish")}
                          className={`h-8 px-3 border text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                          style={{ borderColor: theme.border, color: theme.ink }}
                        >
                          Despublicar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(eventItem, "publish")}
                          className={`h-8 px-3 text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                          style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                        >
                          Publicar
                        </button>
                      )}

                      {eventItem.status !== "closed" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatusChange(eventItem, "close")}
                          className={`h-8 px-3 border text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                          style={{ borderColor: theme.border, color: theme.inkMuted }}
                        >
                          Encerrar
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyLink(eventItem)}
                        className={`inline-flex items-center gap-1 h-8 px-3 border text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                        style={{ borderColor: theme.border, color: theme.ink }}
                      >
                        {copiedId === eventItem.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>Link</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : eventItem.id)}
                        className={`inline-flex items-center gap-1 h-8 px-3 border text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                        style={{
                          borderColor: theme.border,
                          backgroundColor: isExpanded ? theme.ink : theme.canvasBg,
                          color: isExpanded ? theme.surfaceBg : theme.ink,
                        }}
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>Gerenciar</span>
                        {eventItem.pending_removals_count > 0 && (
                          <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D97706] px-1 text-[10px] font-bold text-white">
                            {eventItem.pending_removals_count}
                          </span>
                        )}
                        {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditing(eventItem);
                          setName(eventItem.name);
                          setSlug(eventItem.slug);
                          setDescription(eventItem.description || "");
                          setDeliveryMode(eventItem.delivery_mode || "free");
                          setWatermarkEnabled(Boolean(eventItem.watermark_enabled));
                          setPriceReais(centsToInput(eventItem.price_per_photo_cents) || "15,00");
                          const tier3 = eventItem.bundle_pricing?.find((t) => t.min_qty === 3);
                          const tier5 = eventItem.bundle_pricing?.find((t) => t.min_qty === 5);
                          setBundle3Reais(tier3 ? centsToInput(tier3.unit_price_cents) : "");
                          setBundle5Reais(tier5 ? centsToInput(tier5.unit_price_cents) : "");
                          setRetentionDays(String(eventItem.retention_days || 90));
                          setSlugTouched(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer"
                        style={{ borderColor: theme.border, color: theme.inkMuted }}
                        aria-label="Editar evento"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      {confirmDeleteId === eventItem.id ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(eventItem)}
                          className="h-8 px-3 rounded-lg bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                        >
                          Confirmar exclusão
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(eventItem.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer text-[#B91C1C]"
                          style={{ borderColor: theme.border }}
                          aria-label="Excluir evento"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {eventItem.drive_index_run && (
                    <DriveIndexProgress
                      key={eventItem.drive_index_run.id}
                      eventId={eventItem.id}
                      run={eventItem.drive_index_run}
                      theme={theme}
                      accessToken={authState.accessToken}
                      busy={busy}
                      onFailure={handleFailure}
                      onRefresh={onRefresh}
                    />
                  )}

                  <div
                    className="pt-3 border-t flex flex-col sm:flex-row gap-2.5"
                    style={{ borderColor: theme.border }}
                  >
                    <input
                      type="text"
                      value={driveInputs[eventItem.id] ?? ""}
                      onChange={(event) =>
                        setDriveInputs((prev) => ({ ...prev, [eventItem.id]: event.target.value }))
                      }
                      placeholder={
                        eventItem.drive_index_run || eventItem.drive_folder_id
                          ? "Cole um novo link do Drive para trocar ou clique em Reindexar"
                          : "https://drive.google.com/drive/folders/..."
                      }
                      className="flex-1 h-10 px-3.5 rounded-xl border text-xs sm:text-sm"
                      style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
                    />
                    <button
                      type="button"
                      disabled={busy || eventItem.drive_index_run?.state === "indexing"}
                      onClick={() => void handleIndexDrive(eventItem)}
                      className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs sm:text-sm font-medium shrink-0 cursor-pointer disabled:opacity-50 ${theme.buttonRadiusClass}`}
                      style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>
                        {eventItem.drive_index_run?.state === "indexing"
                          ? "Indexando..."
                          : eventItem.drive_index_run || eventItem.drive_folder_id
                          ? "Indexar / Reindexar Drive"
                          : "Vincular e indexar Drive"}
                      </span>
                    </button>
                  </div>

                  {isExpanded && (
                    <EventModerationPanel
                      event={eventItem}
                      theme={theme}
                      onRefresh={onRefresh}
                      onExpired={onExpired}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
