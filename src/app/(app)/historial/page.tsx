import { requireUser } from "@/lib/auth-guard";
import { getHistory } from "@/lib/queries/history";
import { HistoryBoard } from "@/components/admin/history-board";

export const metadata = { title: "Historial" };

/** RF-21 / RNF-24: quién cambió qué y cuándo (solo admin). */
export default async function HistoryPage() {
  const user = await requireUser("admin");
  const rows = await getHistory();
  return <HistoryBoard rows={rows} demo={user.demo} />;
}
