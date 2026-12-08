import { useState } from "react";
import { toast } from "sonner";
import {
  DriveIndexFailure,
  DriveIndexRun,
  listDriveIndexFailures,
  retryAdminDriveRun,
} from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";

const RUN_LABELS: Record<DriveIndexRun["state"], string> = {
  indexing: "Indexação em andamento",
  ready: "Indexação concluída",
  failed: "Indexação com falhas",
};

const FILE_ERRORS: Record<string, string> = {
  drive_reconnect: "Reconecte o Google Drive antes de tentar novamente",
  drive_access_denied: "Sem acesso ao arquivo no Google Drive",
  drive_file_missing: "Arquivo não encontrado no Google Drive",
  drive_download_failed: "Falha no download",
  face_processing_failed: "Falha ao processar a imagem",
  processing_timeout: "Tempo de processamento excedido",
  worker_lost: "Processamento interrompido",
};

type DriveIndexProgressProps = {
  eventId: string;
  run: DriveIndexRun;
  theme: ClientThemeConfig;
  accessToken: string | null;
  busy: boolean;
  onFailure: (error: unknown) => void;
  onRefresh: () => void;
};

export function DriveIndexProgress({
  eventId, run, theme, accessToken, busy, onFailure, onRefresh,
}: DriveIndexProgressProps) {
  const [files, setFiles] = useState<DriveIndexFailure[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const toggleFailures = async () => {
    if (files) {
      setFiles(null);
      return;
    }
    setLoading(true);
    try {
      const result = await listDriveIndexFailures(eventId, run.id);
      setFiles(result.files);
    } catch (error) {
      onFailure(error);
    } finally {
      setLoading(false);
    }
  };

  const retry = async () => {
    setRetrying(true);
    try {
      await retryAdminDriveRun(eventId, run.id, accessToken);
      setFiles(null);
      toast.success("Reprocessamento iniciado.");
      onRefresh();
    } catch (error) {
      onFailure(error);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="space-y-2 text-xs" style={{ color: theme.inkMuted }}>
      <p role="status">
        <strong style={{ color: theme.ink }}>{RUN_LABELS[run.state]}</strong>
        {" · "}{run.listed} listados · {run.with_face} com rosto · {run.no_face} sem rosto · {run.failed} com falha
        {run.remaining > 0 && ` · ${run.remaining} pendentes`}
      </p>
      {run.state === "failed" && (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="cursor-pointer underline"
            disabled={loading || retrying}
            aria-expanded={files !== null}
            onClick={() => void toggleFailures()}
          >
            {files ? "Ocultar falhas" : "Ver arquivos com falha"}
          </button>
          <button
            type="button"
            className="cursor-pointer underline"
            disabled={busy || retrying}
            onClick={() => void retry()}
          >
            {retrying ? "Iniciando reprocessamento…" : "Reprocessar arquivos com falha"}
          </button>
        </div>
      )}
      {run.state === "failed" && files && (
        <ul className="max-h-40 list-disc overflow-y-auto pl-4">
          {files.map((file) => (
            <li key={file.file_id}>
              {file.file_name || file.file_id} · {FILE_ERRORS[file.error_code] ?? "Falha no processamento"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
