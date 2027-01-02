"use client";

/** Superadmin: qué páginas y herramientas usan más los tenderos. */
import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Loader2, MousePointerClick, ShieldAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { WhatsAppInterestCard } from "@/components/dashboard/whatsapp-interest-card";
import { ApiError, getUsageStats, type UsageFeature, type UsageStats } from "@/lib/cloudflare-api";

const PERIODS = [7, 30, 90] as const;
const n = (value: number) => value.toLocaleString("es-CO");
const plural = (value: number, one: string, many: string) => `${n(value)} ${value === 1 ? one : many}`;

function Ranking({ rows, max }: { rows: UsageFeature[]; max: number }) {
  if (rows.length === 0) {
    return <p className="text-sm text-gray-500">Todavía no hay datos en este período.</p>;
  }
  return (
    <ol className="space-y-4">
      {rows.map((row, i) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-medium text-gray-900">
              <span className="mr-2 tabular-nums text-gray-400">{i + 1}</span>
              {row.label}
            </span>
            <span className="shrink-0 tabular-nums text-gray-700">{plural(row.stores, "tienda", "tiendas")}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max((row.days / max) * 100, 2)}%` }} />
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {plural(row.days, "día de uso", "días de uso")} · dueños {plural(row.owner_opens, "vez", "veces")} · empleados{" "}
            {plural(row.team_opens, "vez", "veces")}
          </p>
        </li>
      ))}
    </ol>
  );
}

export default function UsoPage() {
  const { getToken } = useAuth();
  const [days, setDays] = useState<number>(30);
  const [store, setStore] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"forbidden" | "failed" | null>(null);

  useEffect(() => {
    let cancelled = false;
    getUsageStats(days, store, getToken)
      .then((data) => {
        if (cancelled) return;
        setStats(data);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError && err.status === 403 ? "forbidden" : "failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days, store, attempt, getToken]);

  if (error === "forbidden") {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center">
        <ShieldAlert className="h-10 w-10 text-red-500" aria-hidden />
        <p className="text-lg font-semibold text-gray-900">Solo para superadministradores</p>
      </div>
    );
  }

  const used = stats?.features.filter((f) => f.stores > 0) ?? [];
  const unused = stats?.features.filter((f) => f.stores === 0) ?? [];
  const max = Math.max(1, ...used.map((f) => f.days));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
            <MousePointerClick className="h-7 w-7 text-brand" aria-hidden />
            Lo que más usan
          </h1>
          <p className="mt-1 text-sm text-gray-600">Páginas y herramientas de posib que abren los tenderos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-11 max-w-56 rounded-lg border bg-white px-3 text-sm text-gray-900"
            value={store}
            aria-label="Tienda"
            onChange={(e) => {
              setLoading(true);
              setStore(e.target.value);
            }}
          >
            <option value="">Todas las tiendas</option>
            {stats?.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-lg border p-1" role="group" aria-label="Período">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={days === p}
                onClick={() => {
                  if (p === days) return;
                  setLoading(true);
                  setDays(p);
                }}
                className={`min-h-9 cursor-pointer rounded-md px-3 text-sm font-medium ${
                  days === p ? "bg-brand text-white" : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                {p} días
              </button>
            ))}
          </div>
          {loading && <Loader2 className="h-5 w-5 animate-spin text-brand" aria-label="Cargando" />}
        </div>
      </div>

      {error === "failed" && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-red-700">
          No se pudieron cargar los datos.
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLoading(true);
              setAttempt((a) => a + 1);
            }}
          >
            Reintentar
          </Button>
        </div>
      )}

      {stats && (
        <>
          <p className="text-sm text-gray-600">
            {stats.started_on
              ? `Las aperturas se cuentan desde el ${stats.started_on.split("-").reverse().join("/")}. Antes de ese día no hay datos.`
              : "Las aperturas se empiezan a contar desde hoy. Mientras tanto, abajo está lo que las tiendas ya registraron."}
          </p>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Páginas</CardTitle>
                <CardDescription>Primero las que usan más tiendas; luego, más días.</CardDescription>
              </CardHeader>
              <CardContent>
                <Ranking rows={used.filter((f) => !f.tool)} max={max} />
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Herramientas</CardTitle>
                  <CardDescription>Botones que se abren dentro de una página.</CardDescription>
                </CardHeader>
                <CardContent>
                  <Ranking rows={used.filter((f) => f.tool)} max={max} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Lo que registraron</CardTitle>
                  <CardDescription>Sale de los datos guardados, también de antes de esta medición.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y text-sm">
                    {stats.records.map((r) => (
                      <li key={r.label} className="flex items-baseline justify-between gap-3 py-2">
                        <span className={r.count ? "text-gray-900" : "text-gray-500"}>{r.label}</span>
                        <span className="shrink-0 tabular-nums text-gray-600">
                          {r.count ? `${n(r.count)} en ${plural(r.stores, "tienda", "tiendas")}` : "Nadie"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>

          {stats.started_on && unused.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Nadie las abrió en este período</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-gray-600">{unused.map((f) => f.label).join(" · ")}</CardContent>
            </Card>
          )}

          {!store && <WhatsAppInterestCard />}

          {!store && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Por tienda</CardTitle>
                <CardDescription>Días en que entraron y lo que más abren.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {stats.stores.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                      <span className="font-medium text-gray-900">{s.name}</span>
                      <span className="text-gray-600">
                        {s.active_days ? `${plural(s.active_days, "día", "días")} · ${s.top.join(", ")}` : "Sin actividad"}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
