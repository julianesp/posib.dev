"use client";

/** Superadmin: qué dueños quieren los recordatorios automáticos por WhatsApp. */
import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getWhatsAppInterestList, type WhatsAppInterestRow } from "@/lib/cloudflare-api";

const GROUPS = [
  { answer: "yes", label: "Les interesa" },
  { answer: "no", label: "No, gracias" },
  { answer: "closed", label: "Cerraron sin responder" },
  { answer: null, label: "No han respondido" },
] as const;

export function WhatsAppInterestCard() {
  const { getToken } = useAuth();
  const [rows, setRows] = useState<WhatsAppInterestRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getWhatsAppInterestList(getToken)
      .then((data) => !cancelled && setRows(data))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recordatorios automáticos por WhatsApp</CardTitle>
        <CardDescription>Lo que respondieron los dueños, sabiendo que Meta se los cobra a ellos.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        {failed && <p className="text-red-700">No se pudieron cargar las respuestas. Recarga la página.</p>}
        {!failed && !rows && <p className="text-gray-500">Cargando…</p>}
        {rows && (
          <dl className="divide-y">
            {GROUPS.map((g) => {
              const own = rows.filter((r) => r.answer === g.answer);
              return (
                <div key={g.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                  <dt className="font-medium text-gray-900">
                    {g.label}: <span className="tabular-nums">{own.length}</span>
                  </dt>
                  {g.answer !== null && own.length > 0 && (
                    <dd className="text-gray-600">{own.map((r) => r.name).join(", ")}</dd>
                  )}
                </div>
              );
            })}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
