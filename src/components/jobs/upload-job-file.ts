import { beginJobUpload, finishJobUpload, type UploadedFile } from "@/actions/job-files";

export type JobFolderKey = "recibido" | "avances" | "entrega_final";
type Started = { ticket: string; fileId: string };

/**
 * Sube un archivo directo del navegador a Drive (subida reanudable) y lo registra.
 * Si Drive ya lo recibió y falla solo el registro, el reintento no vuelve a subirlo.
 */
export async function uploadJobFile(
  jobId: string,
  folder: JobFolderKey,
  file: File,
  opts: { onProgress?: (pct: number) => void; started?: Started; onStarted?: (s: Started) => void; signal?: AbortSignal } = {},
): Promise<UploadedFile> {
  let started = opts.started;
  if (!started) {
    const begin = await beginJobUpload({ jobId, folder, name: file.name, mimeType: file.type, size: file.size });
    if (!begin.ok || !begin.data) throw new Error(begin.ok ? "No se pudo preparar la subida." : begin.error);
    const { url, ticket, contentType } = begin.data;
    const fileId = await put(url, file, contentType, opts.onProgress, opts.signal);
    started = { ticket, fileId };
    opts.onStarted?.(started);
  }
  const done = await finishJobUpload(started.ticket, started.fileId);
  if (!done.ok || !done.data) throw new Error(done.ok ? "No se pudo registrar el archivo." : done.error);
  return done.data;
}

// XMLHttpRequest y no fetch: es lo único que informa el avance de la subida.
function put(url: string, file: File, contentType: string, onProgress?: (pct: number) => void, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText).id);
        } catch {
          reject(new Error("Drive no confirmó el archivo."));
        }
      } else reject(new Error("Drive rechazó el archivo. Vuelve a intentarlo."));
    };
    xhr.onerror = () => reject(new Error("Se cortó la conexión con Drive. Vuelve a intentarlo."));
    xhr.onabort = () => reject(new Error("Subida cancelada."));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

/**
 * Archivos elegidos en Nuevo trabajo: se dejan aquí y la ficha los sube a Recibido al abrirse,
 * con su avance y la opción de reintentar. Viven en memoria de la pestaña.
 */
const pending = new Map<string, File[]>();
export const queueJobFiles = (jobId: string, files: File[]) => files.length && pending.set(jobId, [...(pending.get(jobId) ?? []), ...files]);
export function takeQueuedFiles(jobId: string) {
  const files = pending.get(jobId) ?? [];
  pending.delete(jobId);
  return files;
}
