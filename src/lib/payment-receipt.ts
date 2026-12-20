export const receiptTypes = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"], ["application/pdf", "pdf"],
]);
export const receiptAccept = [...receiptTypes.keys()].join(",");

export function receiptError(type: string, size: number) {
  if (!receiptTypes.has(type)) return "Elige una imagen PNG, JPG, WebP o un PDF.";
  if (!Number.isSafeInteger(size) || size < 1) return "El archivo está vacío.";
  if (size > 10 * 1024 * 1024) return "El comprobante debe pesar como máximo 10 MB.";
  return null;
}
