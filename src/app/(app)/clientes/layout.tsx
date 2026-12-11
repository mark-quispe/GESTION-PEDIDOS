import { requireUser } from "@/lib/auth-guard";
import { listClients } from "@/lib/queries/clients";
import { ClientList } from "@/components/clients/client-list";
import { ClientsShell } from "@/components/clients/clients-shell";

/** Lista a la izquierda y ficha del cliente a la derecha (en el celular, una a la vez). */
export default async function ClientsLayout({ children }: LayoutProps<"/clientes">) {
  await requireUser();
  const { rows } = await listClients();
  return (
    <ClientsShell rows={rows}>
      <ClientList rows={rows} />
      {children}
    </ClientsShell>
  );
}
