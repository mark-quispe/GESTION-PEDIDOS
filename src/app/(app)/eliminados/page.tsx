import { requireUser } from "@/lib/auth-guard";
import { listDeleted } from "@/lib/queries/deleted";
import { DeletedBoard } from "@/components/admin/deleted-board";

export const metadata = { title: "Eliminados" };

/** RF-29: nada se borra de verdad; aquí se restaura (solo admin). */
export default async function DeletedPage() {
  await requireUser("admin");
  const rows = await listDeleted();
  return <DeletedBoard rows={rows} />;
}
