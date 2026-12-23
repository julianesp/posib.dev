"use client";

/**
 * Recomienda y gana: el tendero comparte su enlace; cuando la tienda que llega
 * con él paga su primer mes, el tendero gana un mes gratis. La tienda nueva
 * también puede escribir aquí el código de quien la recomendó (antes de pagar).
 * La lógica vive en el Worker (routes/referrals.ts y apply-payment).
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Check, Copy, Gift, Loader2, MessageCircle, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/hooks/usePermissions";
import { claimReferralCode, getMyReferrals, type ReferralSummary } from "@/lib/cloudflare-api";
import { clearPendingReferral, normalizeReferralCode, referralLink, whatsappShareUrl } from "@/lib/referrals";

function formatDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
}

export default function ReferidosPage() {
  const { getToken } = useAuth();
  const { isOwner, loading: permissionsLoading } = usePermissions();
  const [data, setData] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getMyReferrals(getToken));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo cargar tu enlace");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    if (permissionsLoading) return;
    if (!isOwner) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      return;
    }
    // Carga asíncrona: el estado se fija al llegar la respuesta.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [isOwner, permissionsLoading, load]);

  const link = data ? referralLink(data.code) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success("Enlace copiado");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("No se pudo copiar. Mantén presionado el enlace para copiarlo.");
    }
  };

  const claim = async () => {
    const clean = normalizeReferralCode(code);
    if (!clean) {
      toast.error("El código tiene 6 letras y números, por ejemplo K7XQ2M.");
      return;
    }
    setClaiming(true);
    try {
      const next = await claimReferralCode(clean, getToken);
      setData(next);
      clearPendingReferral();
      setCode("");
      toast.success("Listo, quedó registrado quién te recomendó.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el código");
    } finally {
      setClaiming(false);
    }
  };

  if (!permissionsLoading && !isOwner) {
    return (
      <p className="py-10 text-center text-gray-500">
        Esta sección es para el dueño de la tienda.
      </p>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold md:text-3xl">Recomienda y gana</h1>
        <p className="mt-1 text-sm text-gray-600 md:text-base">
          Por cada tienda que llegue con tu enlace y pague su primer mes, tú ganas un mes gratis.
        </p>
      </div>

      {loading || !data ? (
        <p className="flex items-center justify-center gap-2 py-10 text-gray-500">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? "Cargando…" : "No se pudo cargar tu enlace."}
        </p>
      ) : (
        <>
          <Card className="border-brand/30">
            <CardContent className="space-y-4 pt-6">
              <div>
                <p className="text-sm font-medium text-gray-700">Tu enlace</p>
                <p className="mt-1 break-all rounded-lg bg-gray-50 px-3 py-2 font-mono text-sm text-gray-900">
                  {link}
                </p>
                <p className="mt-2 text-sm text-gray-600">
                  Tu código: <span className="font-mono font-semibold tracking-widest text-gray-900">{data.code}</span>
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <a
                  href={whatsappShareUrl(data.code)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-12 items-center justify-center rounded-md bg-brand px-4 text-base font-medium text-white shadow transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                >
                  <MessageCircle className="mr-2 h-5 w-5" aria-hidden="true" />
                  Enviar por WhatsApp
                </a>
                <Button variant="outline" className="h-12 text-base" onClick={copy}>
                  {copied ? <Check className="mr-2 h-5 w-5" /> : <Copy className="mr-2 h-5 w-5" />}
                  {copied ? "Copiado" : "Copiar enlace"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <p className="font-semibold">Cómo funciona</p>
              <ol className="mt-3 space-y-2 text-sm text-gray-700">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">1</span>
                  Envía tu enlace a otro tendero.
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">2</span>
                  La otra tienda crea su cuenta con tu enlace y prueba posib 30 días gratis.
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">3</span>
                  Cuando pague su primer mes, se te suma un mes gratis a tu plan.
                </li>
              </ol>
              <p className="mt-3 text-xs text-gray-500">
                No hay límite: cada tienda que pague te da otro mes. Si aún estás en la prueba, se te alarga un mes.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold">Tiendas que recomendaste</p>
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-light px-3 py-1 text-sm font-semibold text-brand">
                  <Gift className="h-4 w-4" aria-hidden="true" />
                  {data.free_months_earned === 1 ? "1 mes ganado" : `${data.free_months_earned} meses ganados`}
                </span>
              </div>
              {data.referrals.length === 0 ? (
                <p className="mt-3 text-sm text-gray-500">Todavía ninguna. Envía tu enlace y aquí las verás.</p>
              ) : (
                <ul className="mt-3 divide-y divide-gray-100">
                  {data.referrals.map((r, i) => (
                    <li
                      key={`${r.created_at}-${i}`}
                      className="flex flex-col gap-0.5 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Store className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                        <span className="truncate text-gray-900">{r.name}</span>
                      </span>
                      {r.rewarded ? (
                        <span className="pl-6 text-xs font-medium text-brand sm:shrink-0 sm:pl-0">
                          Mes gratis ganado · {formatDate(r.rewarded_at)}
                        </span>
                      ) : (
                        <span className="pl-6 text-xs text-gray-500 sm:shrink-0 sm:pl-0">En prueba, aún no paga</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {data.referred_by ? (
            <p className="text-center text-sm text-gray-500">
              Te recomendó: <span className="font-medium text-gray-700">{data.referred_by.name}</span>
            </p>
          ) : data.can_claim ? (
            <Card>
              <CardContent className="pt-6">
                <p className="font-semibold">¿Te recomendó otro tendero?</p>
                <p className="mt-1 text-sm text-gray-600">
                  Escribe su código antes de pagar tu primer mes, así esa tienda gana su mes gratis.
                </p>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    claim();
                  }}
                >
                  <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="Ej: K7XQ2M"
                    maxLength={8}
                    autoCapitalize="characters"
                    autoComplete="off"
                    aria-label="Código de quien te recomendó"
                    className="h-11 font-mono tracking-widest"
                  />
                  <Button type="submit" className="h-11 shrink-0" disabled={claiming}>
                    {claiming ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
