"use client";

// Enlace del correo de cuenta inactiva: eliminar la cuenta ya o conservarla.
// Público (sin sesión): el token del correo es la prueba. Lógica en el Worker
// (cloudflare-migration/src/routes/account-notice.ts).

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const API = process.env.NEXT_PUBLIC_CLOUDFLARE_API_URL || "https://tienda-pos-api.julii1295.workers.dev";

interface NoticeInfo {
  email: string;
  store_name: string | null;
  delete_after: string;
  status: "pending" | "kept" | "deleted" | "self_deleted";
}

type View = "loading" | "invalid" | "pending" | "confirm" | "kept" | "deleted";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Bogota",
  });
}

function EliminarCuenta() {
  const token = useSearchParams().get("t") || "";
  const validToken = /^[0-9a-f]{64}$/.test(token);
  const [view, setView] = useState<View>(validToken ? "loading" : "invalid");
  const [info, setInfo] = useState<NoticeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!validToken) return;
    fetch(`${API}/api/account-notice/${token}`)
      .then((r) => r.json())
      .then((res) => {
        if (!res.success) return setView("invalid");
        const data = res.data as NoticeInfo;
        setInfo(data);
        setView(data.status === "pending" ? "pending" : data.status === "kept" ? "kept" : "deleted");
      })
      .catch(() => setView("invalid"));
  }, [token, validToken]);

  const act = useCallback(
    async (action: "delete" | "keep") => {
      setBusy(true);
      setError("");
      try {
        const res = await fetch(`${API}/api/account-notice/${token}/${action}`, { method: "POST" }).then((r) =>
          r.json(),
        );
        if (res.success) setView(action === "delete" ? "deleted" : "kept");
        else setError(res.error || "No se pudo completar. Intenta de nuevo.");
      } catch {
        setError("No hay conexión. Intenta de nuevo.");
      } finally {
        setBusy(false);
      }
    },
    [token],
  );

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-16">
      <div className="mx-auto max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-sm md:p-8">
        <Link href="/" className="mb-6 inline-block text-xl font-bold text-gray-900">
          posib
        </Link>

        {view === "loading" && (
          <div className="flex items-center gap-2 text-gray-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </div>
        )}

        {view === "invalid" && (
          <>
            <h1 className="mb-2 text-lg font-semibold text-gray-900">Este enlace no es válido</h1>
            <p className="text-sm text-gray-600">
              Puede que ya se haya usado. Si quieres entrar a tu cuenta,{" "}
              <Link href="/sign-in" className="text-brand underline">
                inicia sesión
              </Link>
              .
            </p>
          </>
        )}

        {(view === "pending" || view === "confirm") && info && (
          <>
            <h1 className="mb-2 text-lg font-semibold text-gray-900">¿Qué hacemos con tu cuenta?</h1>
            <p className="mb-1 text-sm text-gray-600">
              Cuenta: <b className="text-gray-900">{info.email}</b>
              {info.store_name && <> · {info.store_name}</>}
            </p>
            <p className="mb-6 text-sm text-gray-600">
              Si no eliges nada, se eliminará el <b className="text-gray-900">{formatDate(info.delete_after)}</b>.
            </p>

            {view === "pending" ? (
              <div className="flex flex-col gap-2">
                <Button className="h-11 cursor-pointer" disabled={busy} onClick={() => act("keep")}>
                  Quiero conservarla
                </Button>
                <Button
                  variant="outline"
                  className="h-11 cursor-pointer"
                  disabled={busy}
                  onClick={() => setView("confirm")}
                >
                  Eliminar mi cuenta
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                <p className="mb-3 text-sm text-red-800">
                  Se borrarán tu cuenta y todos sus datos (productos, ventas y clientes). <b>No se puede deshacer.</b>
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    className="h-11 cursor-pointer bg-red-600 hover:bg-red-700"
                    disabled={busy}
                    onClick={() => act("delete")}
                  >
                    {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Sí, eliminar
                  </Button>
                  <Button
                    variant="outline"
                    className="h-11 cursor-pointer"
                    disabled={busy}
                    onClick={() => setView("pending")}
                  >
                    Volver
                  </Button>
                </div>
              </div>
            )}
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          </>
        )}

        {view === "kept" && (
          <>
            <h1 className="mb-2 text-lg font-semibold text-gray-900">Tu cuenta se conserva</h1>
            <p className="mb-6 text-sm text-gray-600">No la vamos a eliminar. Te esperamos de vuelta.</p>
            <Link href="/sign-in">
              <Button className="h-11 w-full cursor-pointer">Entrar a posib</Button>
            </Link>
          </>
        )}

        {view === "deleted" && (
          <>
            <h1 className="mb-2 text-lg font-semibold text-gray-900">Cuenta eliminada</h1>
            <p className="text-sm text-gray-600">
              Tu cuenta y sus datos se borraron. Gracias por haber probado posib.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <EliminarCuenta />
    </Suspense>
  );
}
