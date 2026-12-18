import Link from "next/link";
import { requireUser } from "@/lib/auth-guard";
import { getStats, PERIOD_LABEL, statsPeriod } from "@/lib/queries/stats";
import { METHOD_LABEL, initials } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { StatsBoard } from "@/components/stats/board";
import { Chart } from "@/components/stats/plot";
import { PaymentDistribution } from "@/components/stats/payment-distribution";
import { ChartCard, HBars, Spark } from "@/components/stats/charts";

export const metadata = { title: "Estadísticas" };

const number = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const soles = (v: number) => "S/ " + money.format(v);
const date = (v: string) =>
  new Date(v + "T12:00:00Z").toLocaleDateString("es-PE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "America/Lima",
  });
function Indicator({
  label,
  value,
  note,
  change,
  unit,
}: {
  label: string;
  value: string | number;
  note: string;
  change?: number;
  unit?: "S/" | "días";
}) {
  const diff = change == null ? null : Math.round(change * 100) / 100;
  const favorable = unit === "días" ? (diff ?? 0) < 0 : (diff ?? 0) > 0;
  return (
    <div className="stats-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>
        {diff != null && (
          <b className={!diff ? "" : favorable ? "text-success" : "text-danger"}>
            {diff === 0
              ? "Sin cambios"
              : (diff > 0 ? "+" : "−") +
                (unit === "S/" ? soles(Math.abs(diff)) : number.format(Math.abs(diff)) + (unit ? " " + unit : ""))}
          </b>
        )}
        {note}
      </small>
    </div>
  );
}

export default async function StatsPage({ searchParams }: PageProps<"/estadisticas">) {
  const user = await requireUser("admin");
  const period = statsPeriod((await searchParams).p);
  const s = await getStats(period);
  const k = s.keys;
  const compare = period !== "todo";
  const frequency = s.byDay ? "día" : "semana";
  const timeline = { labels: s.bucketLabels, periods: s.incomeSeries.map((x) => date(x.date)) };
  const maxTaken = Math.max(1, ...s.team.map((x) => x.taken));
  const series = [
    { name: "Total neto", values: s.incomeSeries.map((x) => x.value) },
    ...s.methods.map((m) => ({ name: METHOD_LABEL[m.method], values: m.series })),
  ];
  return (
    <StatsBoard period={period} labels={PERIOD_LABEL} range={date(s.from) + " – " + date(s.to)} demo={user.demo}>
      <section className="design-card stats-kpis" aria-label="Resumen del periodo">
        <Indicator
          label="Ingresos netos"
          value={soles(k.income)}
          unit="S/"
          change={compare ? k.income - k.incomePrev : undefined}
          note={compare ? "vs. periodo anterior" : "Esta semana " + soles(k.incomeThisWeek)}
        />
        <Indicator
          label="Finalizados"
          value={k.finished}
          change={compare ? k.finished - k.finishedPrev : undefined}
          note={compare ? "vs. periodo anterior" : number.format(k.perWeek) + " por semana"}
        />
        <Indicator label="Precio promedio" value={k.finished ? soles(k.avgPrice) : "—"} note="Por trabajo finalizado" />
        <Indicator
          label="Conversión"
          value={k.quotesTotal ? k.conversion + " %" : "—"}
          note={k.quotesWon + " de " + k.quotesTotal + (k.quotesTotal === 1 ? " cotización" : " cotizaciones")}
        />
        <Indicator
          label="Plazo de entrega"
          value={k.finished ? number.format(k.leadDays) + (k.leadDays === 1 ? " día" : " días") : "—"}
          unit="días"
          change={compare && k.finished && k.finishedPrev ? k.leadDays - k.leadDaysPrev : undefined}
          note={compare && k.finished && k.finishedPrev ? "vs. periodo anterior" : "Promedio al finalizar"}
        />
      </section>
      <section className="design-card stats-card">
        <Chart
          kind="income"
          title={"Ingresos por " + frequency}
          description="Pagos en soles, descontando devoluciones y anulaciones."
          {...timeline}
          series={series}
          unit="S/"
        />
      </section>
      <div className="stats-pair">
        <ChartCard
          title="Medios de pago"
          aside="Antes de devoluciones"
          note={
            s.unreviewed ? (
              <Link href="/pagos?f=revisar" className="text-info">
                Revisar movimientos pendientes ({s.unreviewed}) →
              </Link>
            ) : undefined
          }
        >
          <PaymentDistribution
            key={period}
            methods={s.methods.map(({ method, count, avg, total, pct }) => ({
              method,
              label: METHOD_LABEL[method],
              count,
              avg,
              total,
              pct,
            }))}
          />
        </ChartCard>
        <section className="design-card stats-card">
          <Chart
            kind="bars"
            title="Cotizaciones concretadas"
            description={
              s.quotes.won + " concretadas · " + s.quotes.open + " sin respuesta · " + s.quotes.lost + " canceladas"
            }
            {...timeline}
            series={[{ name: "Concretadas", values: s.quotes.series.map((x) => x.value) }]}
          />
        </section>
      </div>
      <ChartCard title="Desempeño del equipo" aside={number.format(k.perWeek) + " trabajos finalizados por semana"}>
        <div className="stats-scroll">
          <table>
            <thead>
              <tr>
                <th>Integrante</th>
                <th>Pedidos tomados</th>
                <th>Evolución</th>
                <th>Ítems terminados</th>
                <th>Horas aprox.</th>
                <th>Liberados</th>
              </tr>
            </thead>
            <tbody>
              {s.team.map((p) => (
                <tr key={p.id}>
                  <th scope="row">
                    <div className="stats-person">
                      <span>{initials(p.name)}</span>
                      <div>
                        {p.name}
                        <small>{p.role}</small>
                      </div>
                    </div>
                  </th>
                  <td>
                    <div className="stats-count">
                      <span>
                        <i style={{ width: (100 * p.taken) / maxTaken + "%" }} />
                      </span>
                      {p.taken}
                    </div>
                  </td>
                  <td>
                    <Spark values={p.series} width={94} />
                  </td>
                  <td>{p.items}</td>
                  <td>{number.format(p.hours)}</td>
                  <td>{p.released}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
      <h2>Servicios y entregas</h2>
      <div className="stats-pair">
        <ChartCard title="Tiempo de entrega por servicio" aside="Promedio en días">
          {s.leadCats.length ? <HBars data={s.leadCats} format={(v) => number.format(v) + " d"} /> : <Empty />}
        </ChartCard>
        <ChartCard
          title="Servicios que se piden juntos"
          note="Porcentaje de pedidos del primer servicio que también incluyen el segundo."
        >
          {s.together.length ? (
            <HBars
              data={s.together.map((t) => ({ label: t.aName + " + " + t.bName, value: t.pct }))}
              max={100}
              format={(v) => v + " %"}
            />
          ) : (
            <Empty />
          )}
        </ChartCard>
        <section className="design-card stats-card">
          <Chart
            title="Tiempo hasta tomar el pedido"
            description={
              s.take.avg != null
                ? number.format(s.take.avg) + " h de media · " + s.take.waitedLong + " con más de 24 h de espera"
                : "Sin pedidos tomados"
            }
            unit="h"
            {...timeline}
            series={[{ name: "Espera", values: s.take.series.map((x) => x.value) }]}
          />
          <div className="stats-summary">
            {s.take.byUrgency.map((u) => (
              <span key={u.urgency}>
                {u.urgency} <b>{u.hours == null ? "—" : number.format(u.hours) + " h"}</b>
              </span>
            ))}
          </div>
        </section>
        <section className="design-card stats-card">
          <Chart
            title="Entregas a tiempo"
            description={
              k.finished ? s.onTime.pct + " % a tiempo · " + s.onTime.late + " con atraso" : "Sin entregas finalizadas"
            }
            unit="%"
            {...timeline}
            series={[{ name: "A tiempo", values: s.onTime.series.map((x) => x.value) }]}
          />
        </section>
        <ChartCard title="Pedidos por ciclo" aside="Por categoría">
          {s.byCycle.length ? <Heat rows={s.byCycle} /> : <Empty />}
        </ChartCard>
        <ChartCard title="Pedidos por día de la semana">
          <HBars data={s.weekdays} />
        </ChartCard>
        <ChartCard title="Clientes con más pedidos">
          {s.topClients.length ? <HBars data={s.topClients} /> : <Empty />}
        </ChartCard>
        <section className="design-card stats-card">
          <Chart
            title="Pedidos por tipo de cliente"
            description={k.quotesTotal ? s.returningPct + " % de los pedidos son de clientes recurrentes" : "Sin pedidos"}
            kind="bars"
            {...timeline}
            series={[
              { name: "Nuevos", values: s.newVsReturning.map((x) => x.fresh), color: "var(--bar)" },
              { name: "Recurrentes", values: s.newVsReturning.map((x) => x.back), color: "var(--jade)" },
            ]}
          />
        </section>
        <ChartCard
          title="Urgencia y recargo"
          aside="trabajos · recargo"
          note={`El recargo dejó ${soles(s.urgency.reduce((a, u) => a + u.surcharge, 0))}${s.loweredUrgency ? ` · ${s.loweredUrgency} urgentes se bajaron a Normal` : ""}.`}
        >
          <HBars
            data={s.urgency.map((u) => ({
              label: `${u.urgency === "normal" ? "Normal" : u.urgency === "alta" ? "Alta" : "Urgente"} · ${u.count}`,
              value: u.surcharge,
              tone: u.urgency === "urgente" ? "var(--danger)" : u.urgency === "alta" ? "var(--warning)" : "var(--bar)",
            }))}
            format={soles}
          />
        </ChartCard>
        <ChartCard
          title="Pendientes por cobrar"
          aside="Saldo actual"
          note={`Total ${soles(s.pendingAge.reduce((a, b) => a + b.total, 0))} en ${s.pendingAge.reduce((a, b) => a + b.count, 0)} trabajos finalizados. En ámbar, los que pasan de 3 días.`}
        >
          <HBars
            data={s.pendingAge.map((b) => ({
              label: b.label,
              value: b.total,
              tone: b.warn ? "var(--warning)" : "var(--bar)",
            }))}
            format={soles}
          />
        </ChartCard>
      </div>
      <h2>Dinero y correcciones</h2>
      <div className="stats-pair">
        <ChartCard
          title="Dinero que entra y sale"
          note={
            s.money.extrasPaid
              ? `Los pagos incluyen ${soles(s.money.extrasPaid)} de extras por correcciones. El precio pactado no cambia con extras.`
              : "Esta semana · " + soles(k.incomeThisWeek)
          }
        >
          <dl className="flex flex-col gap-2 text-[13px]">
            <MoneyRow label="Pagos recibidos" value={soles(s.money.received)} />
            <MoneyRow label="Devoluciones" value={`−${soles(s.money.refunds)}`} tone="text-danger" />
            <MoneyRow label="Pagos anulados" value={`−${soles(s.money.voided)}`} tone="text-danger" />
            <MoneyRow label="Ingreso neto" value={soles(s.money.net)} strong />
          </dl>
        </ChartCard>
        <ChartCard
          title="Motivo de pedidos anulados"
          note={
            s.cancelReasons.length
              ? `${s.cancelReasons.reduce((a, r) => a + r.count, 0)} anulados · el estudio se quedó con ${soles(s.cancelReasons.reduce((a, r) => a + r.kept, 0))}`
              : undefined
          }
        >
          {s.cancelReasons.length ? (
            <HBars data={s.cancelReasons.map((r) => ({ label: r.label, value: r.count, sub: `· ${soles(r.kept)}` }))} />
          ) : (
            <Empty>Ningún pedido anulado en este periodo.</Empty>
          )}
        </ChartCard>

        <section className="design-card stats-card">
          <Chart
            kind="bars"
            title={"Correcciones por " + frequency}
            {...timeline}
            series={[
              { name: "Incluidas", values: s.correctionSeries.map((x) => x.incl), color: "var(--bar)" },
              { name: "Extras cobradas", values: s.correctionSeries.map((x) => x.paid), color: "var(--warning)" },
              { name: "Errores del estudio", values: s.correctionSeries.map((x) => x.error), color: "var(--danger)" },
            ]}
          />
        </section>
        <ChartCard title="Precios cambiados">
          <div className="flex flex-wrap gap-6 text-[13px]">
            <span>
              <span className="block  text-xl">{s.prices.count}</span>
              <span className="text-muted">cambios de precio</span>
            </span>
            <span>
              <span className="block  text-xl text-warning">{soles(s.prices.down)}</span>
              <span className="text-muted">se dejó de cobrar</span>
            </span>
            <span>
              <span className="block  text-xl">+{soles(s.prices.up)}</span>
              <span className="text-muted">subidas</span>
            </span>
          </div>
          {s.prices.lowered.length > 0 && (
            <>
              <p className="text-sm text-muted">Quién bajó precios</p>
              <HBars
                data={s.prices.lowered.map((l) => ({ label: l.name, value: l.amount, sub: `· ${l.count}` }))}
                format={soles}
              />
            </>
          )}
          <Link href="/pagos?p=mes&f=precios" className="text-xs text-info">
            Ver cada cambio con su motivo en Pagos →
          </Link>
        </ChartCard>
      </div>

      <ChartCard
        title="Servicios más pedidos"
        aside={compare ? "Variación frente al periodo anterior" : "Hasta 10 servicios"}
      >
        {s.topItems.length ? (
          <div className="stats-scroll">
            <table>
              <thead>
                <tr>
                  <th>Servicio</th>
                  <th>Código</th>
                  <th>Unidades</th>
                  <th>Importe</th>
                  {compare && <th>Variación en unidades</th>}
                </tr>
              </thead>
              <tbody>
                {s.topItems.map((it) => (
                  <tr key={it.code}>
                    <th scope="row">{it.name}</th>
                    <td>{it.code}</td>
                    <td>{it.times}</td>
                    <td>{soles(it.amount)}</td>
                    {compare && (
                      <td className={it.delta > 0 ? "text-success" : it.delta < 0 ? "text-danger" : "text-muted"}>
                        {it.delta > 0 ? "+" : ""}
                        {it.delta}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </ChartCard>
    </StatsBoard>
  );
}

function MoneyRow({ label, value, tone, strong }: { label: string; value: string; tone?: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between", strong && "border-t pt-2")}>
      <dt className={strong ? "font-medium" : "text-muted"}>{label}</dt>
      <dd className={cn(tone, strong && "text-lg")}>{value}</dd>
    </div>
  );
}

function Heat({ rows }: { rows: { label: string; values: number[] }[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => r.values));
  return (
    <div className="stats-heat">
      <table className="w-full border-separate border-spacing-0.5 text-[11.5px]">
        <thead>
          <tr>
            <th />
            {Array.from({ length: 10 }, (_, i) => (
              <th key={i} className="pb-1  font-normal text-faint">
                c{i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="pr-2 text-muted">{r.label}</td>
              {r.values.map((v, i) => {
                const a = v / max;
                return (
                  <td
                    key={i}
                    title={`${r.label} · ciclo ${i + 1}: ${v}`}
                    className="h-6 min-w-6 rounded-[3px] text-center "
                    style={{
                      background: v
                        ? `color-mix(in srgb, var(--fg) ${Math.round(10 + a * 84)}%, transparent)`
                        : "var(--line)",
                      color: a >= 0.5 ? "var(--bg)" : "var(--fg-2)",
                    }}
                  >
                    {v || ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Empty({ children = "Todavía no hay datos para este periodo." }: { children?: React.ReactNode }) {
  return <p className="py-4 text-center text-[13px] text-faint">{children}</p>;
}
