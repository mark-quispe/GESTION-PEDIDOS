import { beginReceipt, finishReceipt } from "@/actions/payment-receipts";
import { receiptError } from "@/lib/payment-receipt";

export type ReceiptUpload = { ticket: string; fileId: string };

// El archivo viaja directamente a Drive. Si falla el registro, se reintenta solo ese paso.
export async function uploadReceipt(paymentId: string, file: File, uploaded?: ReceiptUpload, onUploaded?: (u: ReceiptUpload) => void) {
  const error = receiptError(file.type, file.size);
  if (error) throw new Error(error);
  if (!uploaded) {
    const start = await beginReceipt(paymentId, file.type, file.size);
    if (!start.ok) throw new Error(start.error);
    if (!start.data) throw new Error("No se pudo preparar la subida.");
    const { url, ticket } = start.data;
    const res = await fetch(url, {
      method: "PUT", headers: { "Content-Type": file.type }, body: file, referrerPolicy: "no-referrer",
    }).catch(() => null);
    if (!res?.ok) throw new Error("No se pudo subir el archivo a Drive. Vuelve a intentarlo.");
    const { id } = await res.json();
    uploaded = { ticket, fileId: id };
    onUploaded?.(uploaded);
  }
  const result = await finishReceipt(uploaded.ticket, uploaded.fileId);
  if (!result.ok) throw new Error(result.error);
  return result.data!.link;
}
