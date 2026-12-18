import { asc, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users, type Role } from "@/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { getProduction } from "@/lib/queries/production";
import { getTarifario } from "@/lib/queries/catalog";
import { PageBody } from "@/components/layout/page-header";
import { ProductionBoard } from "@/components/admin/production-board";
import { UsersBoard } from "@/components/admin/users-board";
import { TeamBoard } from "@/components/admin/team-board";

export const metadata = { title: "Equipo" };

export default async function TeamPage() {
  const me = await requireUser("admin");
  const [data, tarifario, rows] = await Promise.all([
    getProduction(), getTarifario(), db.select().from(users).where(isNull(users.deletedAt)).orderBy(asc(users.createdAt)),
  ]);
  return <PageBody className="team-page payment-skin gap-5">
    <header><h1 className="text-[30px] font-semibold tracking-tight">Equipo</h1></header>
    <TeamBoard
      activity={<ProductionBoard embedded meId={me.id} data={data} tarifario={tarifario.filter((item) => !item.isCustom).map((item) => ({ code: item.code, name: item.name, categoryName: item.categoryName }))} />}
      access={<UsersBoard meId={me.id} rows={rows.map((user) => ({ id: user.id, name: user.name, email: user.email, phone: user.phone, roles: user.roles as Role[], active: user.active, lastLoginAt: user.lastLoginAt?.toISOString() ?? null, createdAt: user.createdAt.toISOString() }))} />}
    />
  </PageBody>;
}
