"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { CheckCircle2, Clock, Loader2, MessageCircle, XCircle } from "lucide-react";
import { toast } from "sonner";
import Swal from "@/lib/sweetalert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/config/collapsible-card";
import { Switch } from "@/components/ui/switch";
import { WhatsAppComebackSettings } from "@/components/config/whatsapp-comeback-settings";
import {
  connectWhatsApp,
  connectWhatsAppTest,
  getCustomers,
  sendWhatsAppTestReminder,
  type Customer,
  disconnectWhatsApp,
  getWhatsAppStatus,
  setWhatsAppRemindersEnabled,
  type WhatsAppStatus,
} from "@/lib/cloudflare-api";

/**
 * WhatsApp de la tienda: el tendero conecta SU número con el registro
 * insertado de Meta (Embedded Signup) y posib envía desde ahí los
 * recordatorios de fiado a los clientes que aceptaron.
 *
 * Necesita NEXT_PUBLIC_META_APP_ID y NEXT_PUBLIC_WHATSAPP_CONFIG_ID (la
 * configuración de "Inicio de sesión con Facebook para empresas" de la app de
 * neurai) y las llaves del Worker; sin ellas se muestra "Muy pronto".
 */

const META_APP_ID = process.env.NEXT_PUBLIC_META_APP_ID;
const WHATSAPP_CONFIG_ID = process.env.NEXT_PUBLIC_WHATSAPP_CONFIG_ID;
const GRAPH_VERSION = "v23.0";

type FBLoginResponse = { authResponse?: { code?: string } | null; status?: string };
type FBSdk = {
  init: (opts: Record<string, unknown>) => void;
  login: (cb: (r: FBLoginResponse) => void, opts: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    FB?: FBSdk;
    fbAsyncInit?: () => void;
  }
}

let sdkPromise: Promise<FBSdk> | null = null;
function loadFacebookSdk(appId: string): Promise<FBSdk> {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    if (window.FB) {
      resolve(window.FB);
      return;
    }
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: GRAPH_VERSION });
      resolve(window.FB!);
    };
    const script = document.createElement("script");
    script.src = "https://connect.facebook.net/es_LA/sdk.js";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("No se pudo cargar Facebook. Revisa tu conexión."));
    };
    document.body.appendChild(script);
  });
  return sdkPromise;
}

type SessionInfo = { waba_id?: string; phone_number_id?: string; coexistence: boolean };

const TEMPLATE_LABEL: Record<string, { text: string; tone: "ok" | "wait" | "bad" }> = {
  APPROVED: { text: "Mensaje aprobado por WhatsApp", tone: "ok" },
  PENDING: { text: "WhatsApp está revisando el mensaje (suele tardar minutos)", tone: "wait" },
  IN_APPEAL: { text: "WhatsApp está revisando el mensaje", tone: "wait" },
  REJECTED: { text: "WhatsApp rechazó el mensaje; escríbenos para revisarlo", tone: "bad" },
  PAUSED: { text: "WhatsApp pausó el mensaje por quejas de clientes", tone: "bad" },
  DISABLED: { text: "WhatsApp desactivó el mensaje", tone: "bad" },
};

export function WhatsAppConfig() {
  const { getToken } = useAuth();
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [testCustomerId, setTestCustomerId] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const sessionRef = useRef<SessionInfo | null>(null);

  const configured = !!(META_APP_ID && WHATSAPP_CONFIG_ID);

  const refresh = useCallback(
    () =>
      getWhatsAppStatus(getToken)
        .then(setStatus)
        .catch((error) => {
          // 403 = empleado: la tarjeta no aplica.
          console.error("Error cargando WhatsApp:", error);
          setStatus(null);
        })
        .finally(() => setLoading(false)),
    [getToken]
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Meta manda el número y la cuenta elegidos por postMessage al terminar.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!/(^|\.)facebook\.com$/.test(new URL(event.origin).hostname)) return;
      let data: { type?: string; event?: string; data?: Record<string, string> };
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event === "FINISH" || data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") {
        sessionRef.current = {
          waba_id: data.data?.waba_id,
          phone_number_id: data.data?.phone_number_id,
          coexistence: data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
        };
      } else if (data.event === "CANCEL") {
        sessionRef.current = null;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const finishConnection = async (code: string) => {
    // El postMessage con el número a veces llega justo después del callback.
    for (let i = 0; i < 20 && !sessionRef.current?.phone_number_id; i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    const session = sessionRef.current;
    // Quien ya usa WhatsApp Business puede llegar sin el número: lo busca el Worker.
    if (!session?.waba_id || (!session.phone_number_id && !session.coexistence)) {
      throw new Error("No recibimos el número elegido. Intenta conectar de nuevo.");
    }
    await connectWhatsApp(
      {
        code,
        waba_id: session.waba_id,
        phone_number_id: session.phone_number_id,
        coexistence: session.coexistence,
      },
      getToken
    );
  };

  const handleConnect = async (useBusinessApp: boolean) => {
    if (!META_APP_ID || !WHATSAPP_CONFIG_ID) return;
    setConnecting(true);
    sessionRef.current = null;
    try {
      const FB = await loadFacebookSdk(META_APP_ID);
      FB.login(
        (response) => {
          const code = response.authResponse?.code;
          if (!code) {
            setConnecting(false);
            toast.info("Conexión cancelada");
            return;
          }
          finishConnection(code)
            .then(async () => {
              toast.success("¡WhatsApp conectado!");
              await refresh();
            })
            .catch((error) => {
              console.error("Error conectando WhatsApp:", error);
              toast.error(error instanceof Error ? error.message : "No se pudo conectar WhatsApp");
            })
            .finally(() => setConnecting(false));
        },
        {
          config_id: WHATSAPP_CONFIG_ID,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            setup: {},
            sessionInfoVersion: "3",
            ...(useBusinessApp ? { featureType: "whatsapp_business_app_onboarding" } : {}),
          },
        }
      );
    } catch (error) {
      setConnecting(false);
      toast.error(error instanceof Error ? error.message : "No se pudo abrir Facebook");
    }
  };

  const handleToggle = async (next: boolean) => {
    if (!status?.connection) return;
    setSaving(true);
    setStatus({ ...status, connection: { ...status.connection, enabled: next } });
    try {
      await setWhatsAppRemindersEnabled(next, getToken);
      toast.success(next ? "Recordatorios por WhatsApp activados" : "Recordatorios por WhatsApp apagados");
    } catch (error) {
      console.error(error);
      setStatus({ ...status, connection: { ...status.connection, enabled: !next } });
      toast.error("No se pudo guardar el cambio");
    } finally {
      setSaving(false);
    }
  };

  // Modo prueba (superadmin / tiendas de prueba): clientes con fiado que
  // aceptaron WhatsApp, para enviarles el recordatorio en el momento.
  const testMode = !!status?.test_mode;
  const hasConnection = !!status?.connection;
  useEffect(() => {
    if (!testMode || !hasConnection) return;
    getCustomers(getToken)
      .then(setAllCustomers)
      .catch((error) => console.error("Error cargando clientes:", error));
  }, [testMode, hasConnection, getToken]);
  const testCustomers = allCustomers.filter(
    (c) => c.whatsapp_opt_in === 1 && Number(c.current_debt) > 0 && c.phone
  );

  const handleConnectTest = async () => {
    setConnecting(true);
    try {
      await connectWhatsAppTest(getToken);
      toast.success("Número de prueba conectado");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo conectar el número de prueba");
    } finally {
      setConnecting(false);
    }
  };

  const handleSendTest = async () => {
    if (!testCustomerId) return;
    setSendingTest(true);
    try {
      const res = await sendWhatsAppTestReminder(testCustomerId, getToken);
      toast.success(`Recordatorio enviado a ${res.to}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo enviar el recordatorio");
    } finally {
      setSendingTest(false);
    }
  };

  const handleDisconnect = async () => {
    const ok = await Swal.confirm(
      "posib dejará de enviar recordatorios desde tu número. Tu WhatsApp sigue funcionando normal.",
      "¿Desconectar WhatsApp?",
      { confirmText: "Sí, desconectar" }
    );
    if (!ok) return;
    try {
      await disconnectWhatsApp(getToken);
      toast.success("WhatsApp desconectado");
      await refresh();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo desconectar");
    }
  };

  // Empleados (403) o error de carga: no se muestra.
  if (!loading && !status) return null;

  const connection = status?.connection ?? null;
  const available = configured && !!status?.available;
  const template = connection?.template_status ? TEMPLATE_LABEL[connection.template_status] : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-brand" />
          WhatsApp de la tienda
        </CardTitle>
        <CardDescription>
          Conecta el WhatsApp de tu tienda y, desde tu número, le recordamos a tus
          clientes lo que fiaron y saludamos a los que dejaron de venir.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </div>
        ) : connection ? (
          <>
            <div className="rounded-lg border p-4">
              <p className="font-medium">
                {connection.verified_name || "Tu WhatsApp"}{" "}
                {connection.display_phone_number && (
                  <span className="text-gray-500">· {connection.display_phone_number}</span>
                )}
              </p>
              {template && (
                <p
                  className={`mt-1 flex items-center gap-1.5 text-sm ${
                    template.tone === "ok"
                      ? "text-green-700"
                      : template.tone === "wait"
                        ? "text-amber-700"
                        : "text-red-700"
                  }`}
                >
                  {template.tone === "ok" ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : template.tone === "wait" ? (
                    <Clock className="h-4 w-4" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  {template.text}
                </p>
              )}
              {connection.last_error && (
                <p className="mt-1 text-sm text-red-700">Último error: {connection.last_error}</p>
              )}
            </div>

            <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
              <div>
                <p className="font-medium">Enviar recordatorios automáticos</p>
                <p className="text-sm text-gray-500">
                  3 días antes del plazo, el día que vence y, si no han pagado, uno por
                  semana. Nunca los domingos. Solo a clientes que aceptaron recibirlos
                  (casilla en la ficha del cliente).
                </p>
              </div>
              <Switch
                checked={connection.enabled}
                disabled={saving}
                onCheckedChange={handleToggle}
                aria-label="Enviar recordatorios automáticos por WhatsApp"
              />
            </div>

            <p className="text-sm text-gray-500">
              WhatsApp cobra cada recordatorio enviado a la tarjeta que registraste en
              Meta al conectar.
            </p>

            {connection.comeback && (
              <WhatsAppComebackSettings
                comeback={connection.comeback}
                onChange={(comeback) =>
                  setStatus((prev) =>
                    prev?.connection ? { ...prev, connection: { ...prev.connection, comeback } } : prev
                  )
                }
                testMode={testMode}
                customers={allCustomers}
              />
            )}

            {testMode && (
              <div className="space-y-2 rounded-lg border border-dashed p-4">
                <p className="font-medium">Enviar recordatorio ahora (prueba)</p>
                <p className="text-sm text-gray-500">
                  Clientes con fiado que aceptaron recibir recordatorios por WhatsApp.
                </p>
                {testCustomers.length === 0 ? (
                  <p className="text-sm text-gray-500">
                    No hay clientes con deuda y permiso de WhatsApp.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      className="h-9 flex-1 rounded-md border bg-transparent px-2 text-sm"
                      value={testCustomerId}
                      onChange={(e) => setTestCustomerId(e.target.value)}
                      aria-label="Cliente"
                    >
                      <option value="">Elige un cliente…</option>
                      {testCustomers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.phone}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      className="bg-brand text-white hover:bg-brand-hover"
                      disabled={!testCustomerId || sendingTest}
                      onClick={handleSendTest}
                    >
                      {sendingTest ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      Enviar recordatorio
                    </Button>
                  </div>
                )}
              </div>
            )}

            <Button variant="outline" size="sm" onClick={handleDisconnect}>
              Desconectar WhatsApp
            </Button>
          </>
        ) : available ? (
          <>
            <p className="text-sm text-gray-600">
              Te abrimos una ventana de Facebook: entras con tu cuenta, eliges tu número
              y escribes el código que te llega por mensaje. Toma unos 3 minutos.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                className="bg-brand text-white hover:bg-brand-hover"
                disabled={connecting}
                onClick={() => handleConnect(true)}
              >
                {connecting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Ya uso WhatsApp Business
              </Button>
              <Button variant="outline" disabled={connecting} onClick={() => handleConnect(false)}>
                Usar un número nuevo
              </Button>
            </div>
            <p className="text-xs text-gray-500">
              Con <b>WhatsApp Business</b> sigues usando la app en tu celular como siempre.
              Si usas el WhatsApp normal (verde sin la “B”), pásate primero a WhatsApp
              Business: tus chats se conservan.
            </p>
            {testMode && (
              <Button variant="outline" size="sm" disabled={connecting} onClick={handleConnectTest}>
                Conectar número de prueba de Meta (solo pruebas)
              </Button>
            )}
          </>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-sm text-gray-600">
            <p className="font-medium text-gray-800">Muy pronto</p>
            <p>
              Estamos terminando la aprobación con WhatsApp. Mientras tanto, pídele el
              celular a cada cliente y marca en su ficha si acepta recordatorios de fiado
              y saludos de la tienda por WhatsApp.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
