"use client";

/**
 * Autorizaciones: lo que un empleado pidió hacer y su rol no le permite
 * (anular una venta, cambiar un precio, fiar por encima del cupo…).
 *  - Dueño: aprueba o rechaza. Solo al aprobar se hace el cambio.
 *  - Empleado: ve cómo van sus solicitudes y puede cancelarlas.
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Check, Loader2, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import Swal from "sweetalert2";
import { Button } from "@/components/ui/button";
import { OwnerWhatsAppAlerts } from "@/components/dashboard/owner-whatsapp-alerts";
import { usePermissions } from "@/hooks/usePermissions";
import {
  approveRequest,
  cancelRequest,
  getApprovalRequests,
  rejectRequest,
  type ApprovalRequest,
} from "@/lib/cloudflare-api";

const STATUS_LABEL: Record<ApprovalRequest["status"], string> = {
  pending: "Pendiente",
  approved: "Aprobada",
  rejected: "Rechazada",
  failed: "Aprobada, pero no se pudo hacer",
  cancelled: "Cancelada",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("es-CO", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function AutorizacionesPage() {
  const { getToken } = useAuth();
  const { isOwner, loading: permissionsLoading } = usePermissions();
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRequests((await getApprovalRequests(getToken)) ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron cargar las solicitudes");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    // Carga asíncrona: el estado se fija al llegar la respuesta.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // Se refresca sola: el dueño ve llegar solicitudes nuevas sin recargar.
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (id: string, action: () => Promise<unknown>, okMessage: string) => {
    setBusyId(id);
    try {
      await action();
      toast.success(okMessage);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo completar");
    } finally {
      setBusyId(null);
      load();
    }
  };

  const approve = (r: ApprovalRequest) =>
    run(r.id, () => approveRequest(r.id, getToken), "Aprobada: el cambio ya se hizo");

  const reject = async (r: ApprovalRequest) => {
    const answer = await Swal.fire({
      title: "Rechazar solicitud",
      text: "Si quieres, déjale una nota al empleado.",
      input: "text",
      inputPlaceholder: "Ej.: hablemos mañana",
      showCancelButton: true,
      confirmButtonText: "Rechazar",
      cancelButtonText: "Volver",
      reverseButtons: true,
    });
    if (!answer.isConfirmed) return;
    run(r.id, () => rejectRequest(r.id, String(answer.value ?? "").trim(), getToken), "Solicitud rechazada");
  };

  const cancel = (r: ApprovalRequest) =>
    run(r.id, () => cancelRequest(r.id, getToken), "Solicitud cancelada");

  const pending = requests.filter((r) => r.status === "pending");
  const history = requests.filter((r) => r.status !== "pending");

  if (loading || permissionsLoading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="h-6 w-6 animate-spin text-gray-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Autorizaciones</h1>
        <p className="text-sm text-gray-600">
          {isOwner
            ? "Cambios importantes que tu equipo te pidió. Nada se hace hasta que lo apruebes."
            : "Lo que le pediste al dueño. Cuando lo apruebe, el cambio se hace solo."}
        </p>
      </div>

      {isOwner && <OwnerWhatsAppAlerts />}

      <section className="rounded-xl border bg-white">
        <h2 className="border-b px-4 py-3 text-sm font-semibold text-gray-900">
          Pendientes ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-gray-500">
            <ShieldCheck className="h-8 w-8 text-gray-400" aria-hidden />
            No hay solicitudes pendientes.
          </div>
        ) : (
          <ul className="divide-y">
            {pending.map((r) => (
              <li key={r.id} className="space-y-2 px-4 py-4">
                <p className="text-xs text-gray-500">
                  {isOwner ? <b className="text-gray-700">{r.requester_name}</b> : "Tú"} ·{" "}
                  {formatDate(r.created_at)}
                </p>
                <p className="text-sm font-medium text-gray-900">{r.summary}</p>
                {r.reason && (
                  <p className="text-sm text-gray-600">
                    <span className="font-medium">Motivo:</span> {r.reason}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {isOwner ? (
                    <>
                      <Button
                        className="h-10 bg-brand text-white hover:bg-brand-hover"
                        disabled={busyId === r.id}
                        onClick={() => approve(r)}
                      >
                        {busyId === r.id ? (
                          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="mr-1.5 h-4 w-4" />
                        )}
                        Aprobar
                      </Button>
                      <Button
                        variant="outline"
                        className="h-10"
                        disabled={busyId === r.id}
                        onClick={() => reject(r)}
                      >
                        <X className="mr-1.5 h-4 w-4" />
                        Rechazar
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      className="h-10"
                      disabled={busyId === r.id}
                      onClick={() => cancel(r)}
                    >
                      Cancelar solicitud
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {history.length > 0 && (
        <section className="rounded-xl border bg-white">
          <h2 className="border-b px-4 py-3 text-sm font-semibold text-gray-900">Historial</h2>
          <ul className="divide-y">
            {history.map((r) => (
              <li key={r.id} className="space-y-1 px-4 py-3">
                <p className="text-xs text-gray-500">
                  {isOwner ? r.requester_name : "Tú"} · {formatDate(r.created_at)} ·{" "}
                  <span
                    className={
                      r.status === "approved" ? "font-medium text-brand" : "font-medium text-gray-700"
                    }
                  >
                    {STATUS_LABEL[r.status]}
                  </span>
                </p>
                <p className="text-sm text-gray-800">{r.summary}</p>
                {r.result && <p className="text-xs text-gray-500">{r.result}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
