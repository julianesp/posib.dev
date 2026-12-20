"use client";

import { useState, useEffect, useRef } from "react";
import { useUser, useAuth } from "@clerk/nextjs";
import {
  Check,
  Loader2,
  CreditCard,
  Sparkles,
  Mail,
  Store,
  AlertCircle,
  ChevronDown,
  ShieldCheck,
  MessageCircle,
  FileCheck2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  getUserProfile,
  getBusinessTypePrices,
  updateUserProfile,
} from "@/lib/cloudflare-api";
import { UserProfile } from "@/lib/types";
import { useTenant } from "@/lib/tenant-context";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/utils";
import { storeAddonPrice, STORE_ADDON_PRICE } from "@/lib/store-addon-price";
import { BUSINESS_TYPES, getBusinessType } from "@/lib/business-types";
import {
  FE_ANNUAL_PLAN_ID,
  FE_ANNUAL_PRICE,
  FE_ANNUAL_MONTHLY_EQUIVALENT,
  FE_VERIFICATION_NOTICE,
  isFeAnnualPlan,
  isFeVerificationPending,
} from "@/lib/fe-annual-plan";

interface EpaycoWindow {
  ePayco?: {
    checkout: {
      configure: (options: { sessionId: string }) => { open: () => void };
    };
  };
}
import { SupportWhatsAppButton } from "@/components/help/SupportWhatsAppButton";

// Funcionalidades incluidas en todos los planes (todo incluido, un solo precio).
const PLAN_FEATURES = [
  "Gestión completa de inventario",
  "Punto de venta (POS)",
  "Gestión de clientes y proveedores",
  "Reportes y estadísticas básicas",
  "Sistema de créditos y deudores",
  "Ofertas y promociones",
  "Soporte técnico por email",
  "Actualizaciones automáticas",
];

// Plan anual: lo mismo del plan mensual más la facturación electrónica DIAN.
const FE_ANNUAL_FEATURES = [
  "Facturación electrónica DIAN desde el POS (se activa tras verificar tus documentos)",
  "Te acompañamos a habilitarla ante la DIAN",
  "Tienda Online a precio especial si la agregas",
  ...PLAN_FEATURES,
];

const STORE_FEATURES = [
  "Tienda online personalizable (vende 24/7)",
  "Catálogo público con búsqueda y categorías",
  "Carrito y checkout para tus clientes",
  "Pago por Nequi (QR) con comprobante en PDF",
  "Pedidos recibidos por WhatsApp y Telegram",
  "Zonas de envío configurables",
];

// Funcionalidades incluidas sin costo (antes eran addons de pago)
const ADDONS = [
  {
    id: "ai-addon-monthly",
    type: "ai" as const,
    name: "Análisis con IA",
    icon: Sparkles,
    price: 5000,
    features: [
      "Predicciones de ventas automáticas",
      "Análisis de tendencias y patrones",
      "Recomendaciones de inventario inteligentes",
      "Insights y alertas automáticas",
      "Detección de anomalías en ventas",
    ],
  },
  {
    id: "email-addon-monthly",
    type: "email" as const,
    name: "Email Marketing",
    icon: Mail,
    price: 5000,
    features: [
      "Carritos abandonados (3 emails automáticos)",
      "Reportes diarios por email",
      "Alertas de stock para clientes",
      "Campañas personalizadas",
      "Segmentación de clientes",
      "Analytics de emails enviados",
    ],
  },
];

/**
 * Botón con flecha que despliega la descripción de un plan o complemento.
 * Así la página no muestra todo de una vez (pedido del usuario, 2026-12-05).
 */
function FeatureToggle({ items, label = "Ver qué incluye" }: { items: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand/30 py-2 text-sm font-medium text-brand hover:bg-brand-light/60 cursor-pointer"
      >
        {open ? "Ocultar" : label}
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" />
              <span className="text-sm text-gray-700">{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SubscriptionPage() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const { tenantReady } = useTenant();
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  // Tipo de negocio elegido para la suscripción. Por defecto el primero
  // (abarrotes); si el perfil ya tiene uno, se preselecciona al cargar.
  const [selectedBusinessType, setSelectedBusinessType] = useState(
    BUSINESS_TYPES[0].id,
  );
  // Precios editables desde el panel superadmin. Si aún no cargaron (o el
  // tipo no tiene precio vivo), se usa el precio estático de business-types.ts.
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  // Guardando el tipo de negocio elegido como predeterminado del tenant.
  const [savingBusinessType, setSavingBusinessType] = useState(false);
  // Permite reabrir el selector de tipo de negocio aunque ya haya uno fijo.
  const [editingBusinessType, setEditingBusinessType] = useState(false);

  useEffect(() => {
    async function fetchProfile() {
      if (getToken && tenantReady) {
        try {
          const data = await getUserProfile(getToken);
          setProfile(data);
          if (data?.business_type) {
            setSelectedBusinessType(data.business_type);
          }
        } catch (error) {
          console.error("Error loading profile:", error);
        }
      }
    }
    fetchProfile();
  }, [getToken, tenantReady]);

  useEffect(() => {
    async function fetchPrices() {
      if (!getToken) return;
      try {
        const data = await getBusinessTypePrices(getToken);
        const map: Record<string, number> = {};
        (Array.isArray(data) ? data : []).forEach((p) => {
          map[p.businessType] = p.price;
        });
        setLivePrices(map);
      } catch (error) {
        console.error("Error loading live prices:", error);
      }
    }
    fetchPrices();
  }, [getToken]);

  const getPrice = (businessTypeId?: string | null) => {
    const resolvedType = getBusinessType(businessTypeId);
    return livePrices[resolvedType.id] ?? resolvedType.price;
  };

  const handleSubscribe = async (itemId: string) => {
    if (!user) return;

    try {
      setLoading(true);
      setSelectedItem(itemId);

      const token = await getToken();
      const response = await fetch('/api/subscription/create-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: itemId,
          tenantId: localStorage.getItem('selected_tenant_id'),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.sessionId) {
        toast.error(data.error || 'Error al crear el pago. Intenta de nuevo.');
        return;
      }

      // Abrir ePayco Smart Checkout
      const epaycoWindow = window as unknown as EpaycoWindow;
      if (typeof window !== 'undefined' && epaycoWindow.ePayco) {
        epaycoWindow.ePayco.checkout.configure({ sessionId: data.sessionId }).open();
      } else {
        toast.error('No se pudo cargar la pasarela de pago. Recarga la página e intenta de nuevo.');
      }
    } catch (error) {
      console.error('Error creating payment:', error);
      toast.error('Error al procesar el pago. Intenta de nuevo.');
    } finally {
      setLoading(false);
      setSelectedItem(null);
    }
  };

  // Fija el tipo de negocio elegido como el predeterminado del tenant. Una vez
  // guardado, la página oculta los demás tipos y muestra solo su plan.
  const handleSaveBusinessType = async () => {
    if (!profile?.id) return;
    try {
      setSavingBusinessType(true);
      await updateUserProfile(
        profile.id,
        { business_type: selectedBusinessType },
        getToken,
      );
      const updatedProfile = { ...profile, business_type: selectedBusinessType };
      setProfile(updatedProfile);
      // Actualizar el caché del sidebar para que el menú se adapte sin recargar.
      // Se usa StorageEvent manual porque storage nativo no se dispara en la misma pestaña.
      try {
        const cached = localStorage.getItem("posib-profile-cache");
        const updated = cached
          ? JSON.stringify({ ...JSON.parse(cached), business_type: selectedBusinessType })
          : JSON.stringify({ business_type: selectedBusinessType });
        localStorage.setItem("posib-profile-cache", updated);
        window.dispatchEvent(
          new StorageEvent("storage", { key: "posib-profile-cache", newValue: updated }),
        );
      } catch { /* caché no crítico */ }
      setEditingBusinessType(false);
      toast.success("Tipo de negocio guardado. El sistema se adaptará a él.");
    } catch (error) {
      console.error("Error saving business type:", error);
      toast.error("No se pudo guardar el tipo de negocio. Intenta de nuevo.");
    } finally {
      setSavingBusinessType(false);
    }
  };

  const getDaysLeft = () => {
    if (!profile?.trial_end_date) return 0;
    const endDate = new Date(profile.trial_end_date);
    const today = new Date();
    const diffTime = endDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays);
  };

  const getSubscriptionStatus = () => {
    if (!profile) return null;

    const daysLeft = getDaysLeft();
    const status = profile.subscription_status;

    return {
      status,
      daysLeft,
      nextBillingDate: profile.next_billing_date,
    };
  };

  const subscriptionStatus = getSubscriptionStatus();

  // El usuario ya tiene una suscripción activa (ya pagó y está al día).
  // En ese caso NO debemos mostrar banners de "prueba gratis" ni presionar
  // para pagar de nuevo: solo confirmar que está al día.
  const hasActiveSubscription = subscriptionStatus?.status === "active";

  // Ventana de renovación anticipada. El backend suma el mes al final del período
  // vigente (apply-payment), así que pagar unos días antes no pierde ningún día.
  const RENEWAL_WINDOW_DAYS = 7;
  const now = new Date();
  const daysUntil = (iso?: string | null) =>
    iso ? Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000) : null;
  const planDaysLeft = daysUntil(profile?.next_billing_date);
  // Plan anual con facturación electrónica: se paga el año completo de una vez.
  // Se puede renovar desde 30 días antes de que venza (el año se suma desde ahí).
  const ANNUAL_RENEWAL_WINDOW_DAYS = 30;
  const onAnnualPlan = hasActiveSubscription && isFeAnnualPlan(profile);
  // La oferta del plan anual con facturación electrónica está oculta por ahora
  // (dic 2026). La tarjeta solo se muestra a quien ya tiene ese plan, para que
  // vea su estado y pueda renovarlo. Para volver a ofrecerlo a todos, pon
  // SHOW_FE_ANNUAL_OFFER en true.
  const SHOW_FE_ANNUAL_OFFER = false;
  const showAnnualCard = SHOW_FE_ANNUAL_OFFER || isFeAnnualPlan(profile);
  // Pagó el plan anual pero la facturación electrónica espera la verificación.
  const feVerificationPending = onAnnualPlan && isFeVerificationPending(profile);
  const annualCanRenew =
    onAnnualPlan && planDaysLeft !== null && planDaysLeft <= ANNUAL_RENEWAL_WINDOW_DAYS;
  // Mientras el plan anual esté al día no se ofrece el mensual (ya pagó el año).
  const planCanRenew =
    hasActiveSubscription &&
    !onAnnualPlan &&
    planDaysLeft !== null &&
    planDaysLeft <= RENEWAL_WINDOW_DAYS;
  // Acceso directo al pago (?pagar=plan): lo usan el correo de recordatorio y
  // la fila "Mi plan" del Panel de control. Abre ePayco apenas carga el perfil.
  const autoPayDone = useRef(false);
  const planPayable =
    !!profile && (!hasActiveSubscription || planCanRenew || annualCanRenew);
  useEffect(() => {
    if (autoPayDone.current || !profile) return;
    if (new URLSearchParams(window.location.search).get("pagar") !== "plan") return;
    // La marca y la limpieza de la URL van al disparar (no antes): en desarrollo
    // React monta el efecto dos veces y el primer intervalo se cancela.
    const finish = () => {
      autoPayDone.current = true;
      window.history.replaceState(null, "", window.location.pathname);
    };
    if (!planPayable) {
      finish();
      toast.info(
        onAnnualPlan
          ? "Tu plan anual está al día. Podrás renovarlo desde 30 días antes de que venza."
          : "Tu plan está al día. Podrás pagar el siguiente mes desde 7 días antes de que venza.",
      );
      return;
    }
    // El script de ePayco (app/layout.tsx) puede tardar un poco en cargar.
    let tries = 0;
    const timer = window.setInterval(() => {
      const ready = !!(window as unknown as EpaycoWindow).ePayco;
      if (ready || ++tries >= 20) {
        window.clearInterval(timer);
        finish();
        // Quien tiene el plan anual renueva el anual, no el mensual.
        handleSubscribe(onAnnualPlan ? FE_ANNUAL_PLAN_ID : "plan-abarrotes-monthly");
      }
    }, 250);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, planPayable]);

  const storeAddonDaysLeft = daysUntil(profile?.store_addon_expires_at);
  const storeAddonExpired =
    !!profile?.has_store_addon && storeAddonDaysLeft !== null && storeAddonDaysLeft <= 0;
  const storeAddonCanRenew =
    !!profile?.has_store_addon &&
    !storeAddonExpired &&
    hasActiveSubscription &&
    storeAddonDaysLeft !== null &&
    storeAddonDaysLeft <= RENEWAL_WINDOW_DAYS;
  const formatDate = (iso?: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString("es-CO", {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : null;

  // El tipo de negocio queda "fijo" cuando el perfil ya tiene uno guardado y el
  // usuario no está en modo edición. En ese estado ocultamos los demás tipos.
  const businessTypeFixed = !!profile?.business_type && !editingBusinessType;

  // Formatear la próxima fecha de pago de forma legible en español
  const formattedNextBilling = profile?.next_billing_date
    ? new Date(profile.next_billing_date).toLocaleDateString("es-CO", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;


  // La Tienda Online es un complemento del plan base. Solo se puede comprar si la
  // suscripción está activa, o gratis durante el trial (donde ya viene incluida).
  // Si la cuenta está expirada/cancelada, el plan base no funciona (no hay POS ni
  // productos que mostrar), así que bloqueamos la compra del add-on hasta que el
  // Plan Básico esté activo. Evita que el cliente pague por algo inservible.
  const storeAddonRequiresBasePlan =
    profile != null &&
    profile.subscription_status !== "active" &&
    profile.subscription_status !== "trial";

  const statusLabel =
    subscriptionStatus?.status === "trial"
      ? "Prueba gratuita"
      : subscriptionStatus?.status === "active"
        ? "Activa"
        : subscriptionStatus?.status === "expired"
          ? "Expirada"
          : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Soporte por WhatsApp: abajo a la izquierda (a la derecha está el acceso a la tienda) */}
      <SupportWhatsAppButton message="Hola, tengo una pregunta sobre los planes de suscripción" />

      <div className="text-center">
        <h1 className="text-3xl font-bold">
          {hasActiveSubscription ? "Tu suscripción" : "Planes"}
        </h1>
        <p className="text-gray-600 mt-2">
          {hasActiveSubscription
            ? "Tu plan está activo. Aquí ves cuándo vence y tus complementos."
            : showAnnualCard
              ? "Paga mes a mes, o el año completo si necesitas facturación electrónica. Pruébalo gratis 30 días."
              : "Paga mes a mes. Pruébalo gratis 30 días."}
        </p>
      </div>

      {/* Estado actual de suscripción */}
      {subscriptionStatus && (
        <Card className="border-brand/30">
          <CardContent className="flex items-start justify-between gap-3 pt-6">
            <div>
              <p className="font-semibold">Estado de tu suscripción</p>
              <p className="text-sm text-gray-600 mt-1">
                {subscriptionStatus.status === "trial" && (
                  <>Te quedan {subscriptionStatus.daysLeft} días de prueba.</>
                )}
                {subscriptionStatus.status === "active" && (planCanRenew || annualCanRenew) && (
                  <>
                    Tu plan vence el {formattedNextBilling}. Si renuevas ahora, el
                    {annualCanRenew ? " nuevo año" : " nuevo mes"} se suma desde esa fecha.
                  </>
                )}
                {subscriptionStatus.status === "active" && !planCanRenew && !annualCanRenew && (
                  <>
                    {feVerificationPending
                      ? "Tienes el plan anual. Tu facturación electrónica espera la verificación de documentos."
                      : onAnnualPlan
                        ? "Tienes el plan anual con facturación electrónica."
                        : "Tu plan está al día."}
                    {formattedNextBilling && (
                      <> {onAnnualPlan ? "Está pagado hasta el" : "Se renueva el"} {formattedNextBilling}.</>
                    )}
                  </>
                )}
                {subscriptionStatus.status === "expired" && <>Tu suscripción venció. Renueva tu plan abajo.</>}
              </p>
            </div>
            {statusLabel && (
              <span className="shrink-0 rounded-full bg-brand-light px-3 py-1 text-sm font-medium text-brand">
                {statusLabel}
              </span>
            )}
          </CardContent>
        </Card>
      )}

      {/* Plan */}
      <Card id="plan-basico" data-guide="sub-plan" className="border-2 border-brand/40 scroll-mt-24">
        <CardHeader className="pb-3">
          <CardTitle className="text-xl">Plan Tienda / Minimercado</CardTitle>
          <CardDescription>Todo lo que necesitas para vender, en un solo precio.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            className="w-full bg-brand hover:bg-brand-hover text-white"
            size="lg"
            onClick={() => handleSubscribe('plan-abarrotes-monthly')}
            disabled={
              (hasActiveSubscription && !planCanRenew) ||
              loading
            }
          >
            {loading && selectedItem === 'plan-abarrotes-monthly' ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Creando link de pago...
              </>
            ) : planCanRenew ? (
              `Renovar plan — ${formatCurrency(getPrice('abarrotes'))}/mes`
            ) : onAnnualPlan ? (
              "Ya pagaste el año con el plan anual"
            ) : hasActiveSubscription ? (
              <>
                <Check className="mr-2 h-5 w-5" />
                Plan activo
              </>
            ) : (
              `Activar plan — ${formatCurrency(getPrice('abarrotes'))}/mes`
            )}
          </Button>
          {planCanRenew && (
            <p className="text-xs text-gray-500 text-center">
              Si pagas ahora no pierdes ningún día: el nuevo mes empieza el {formattedNextBilling}.
            </p>
          )}
          <FeatureToggle items={PLAN_FEATURES} />
        </CardContent>
      </Card>

      {/* Plan anual con facturación electrónica: un solo pago por los 12 meses.
          Oculto por ahora salvo para quien ya lo tiene (ver SHOW_FE_ANNUAL_OFFER). */}
      {showAnnualCard && (
      <Card id="plan-anual-fe" className="border-2 border-brand scroll-mt-24">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-brand-light p-2">
              <FileCheck2 className="h-5 w-5 text-brand" />
            </div>
            <CardTitle className="text-xl">Plan anual con facturación electrónica</CardTitle>
          </div>
          <div className="mt-3 flex items-baseline gap-1">
            <span className="text-2xl font-bold">{formatCurrency(FE_ANNUAL_PRICE)}</span>
            <span className="text-sm text-gray-600">al año</span>
          </div>
          <CardDescription>
            Todo el plan más la facturación electrónica DIAN. Se paga una sola vez por los
            12 meses (equivale a {formatCurrency(FE_ANNUAL_MONTHLY_EQUIVALENT)} al mes).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            className="w-full bg-brand hover:bg-brand-hover text-white"
            size="lg"
            onClick={() => handleSubscribe(FE_ANNUAL_PLAN_ID)}
            disabled={(onAnnualPlan && !annualCanRenew) || loading}
          >
            {loading && selectedItem === FE_ANNUAL_PLAN_ID ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Creando link de pago...
              </>
            ) : annualCanRenew ? (
              `Renovar el año — ${formatCurrency(FE_ANNUAL_PRICE)}`
            ) : onAnnualPlan ? (
              <>
                <Check className="mr-2 h-5 w-5" />
                Plan anual activo
              </>
            ) : (
              `Pagar el año — ${formatCurrency(FE_ANNUAL_PRICE)}`
            )}
          </Button>
          {feVerificationPending ? (
            <div className="flex items-start gap-2 rounded-lg border border-brand/30 bg-brand-light/50 p-3">
              <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand" />
              <p className="text-sm text-gray-800">
                Recibimos tu pago. Tu facturación electrónica está <strong>pendiente de la
                verificación de documentos</strong>: te escribimos para revisarlos y la activamos
                cuando estén en regla. Mientras tanto ya puedes usar todo lo demás de posib.
              </p>
            </div>
          ) : !onAnnualPlan ? (
            <div className="flex items-start gap-2 rounded-lg border border-brand/30 bg-brand-light/50 p-3">
              <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand" />
              <p className="text-sm text-gray-800">{FE_VERIFICATION_NOTICE}</p>
            </div>
          ) : null}
          <p className="text-xs text-gray-500 text-center">
            {onAnnualPlan && formattedNextBilling
              ? annualCanRenew
                ? `Si renuevas ahora no pierdes ningún día: el nuevo año empieza el ${formattedNextBilling}.`
                : `Pagado hasta el ${formattedNextBilling}.`
              : hasActiveSubscription
                ? "Si hoy pagas mes a mes, los 12 meses se suman desde que vence tu mes actual."
                : "Un solo pago por los 12 meses."}
          </p>
          <FeatureToggle items={FE_ANNUAL_FEATURES} />
        </CardContent>
      </Card>
      )}

      {/* Funcionalidades incluidas (antes eran addons de pago) */}
      <div>
        <h2 className="text-xl font-bold">Incluido sin costo</h2>
        <p className="text-sm text-gray-600 mb-4">Ya viene con tu plan, no pagas nada extra.</p>
        <div className="grid gap-4 md:grid-cols-2">
          {ADDONS.map((addon) => {
            const Icon = addon.icon;
            return (
              <Card key={addon.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-brand-light p-2">
                        <Icon className="h-5 w-5 text-brand" />
                      </div>
                      <CardTitle className="text-lg">{addon.name}</CardTitle>
                    </div>
                    <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-medium text-brand">
                      Incluido
                    </span>
                  </div>
                </CardHeader>
                <CardContent>
                  <FeatureToggle items={addon.features} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Complemento de pago: Tienda Online (único addon que se cobra aparte) */}
      <div data-guide="sub-addons">
        <h2 className="text-xl font-bold">Complemento opcional</h2>
        <p className="text-sm text-gray-600 mb-4">
          La Tienda Online se paga aparte. Úsala para vender por internet las 24 horas.
        </p>

        <Card className="border-2 border-brand/40">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-brand-light p-2">
                <Store className="h-5 w-5 text-brand" />
              </div>
              <CardTitle className="text-lg">Tienda Online</CardTitle>
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              {storeAddonPrice(profile) < STORE_ADDON_PRICE && (
                <span className="mr-1 text-base text-gray-500 line-through">{formatCurrency(STORE_ADDON_PRICE)}</span>
              )}
              <span className="text-2xl font-bold">{formatCurrency(storeAddonPrice(profile))}</span>
              <span className="text-sm text-gray-600">/mes</span>
            </div>
            {storeAddonPrice(profile) < STORE_ADDON_PRICE && (
              <p className="text-sm font-medium text-brand">Precio especial porque tienes facturación electrónica.</p>
            )}
            <CardDescription>
              {profile?.subscription_status === "trial"
                ? "Gratis durante tu prueba. Al terminar, actívala por este valor."
                : onAnnualPlan
                  ? "Se paga aparte, mes a mes."
                  : "Se suma a tu plan mensual."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {profile?.has_store_addon && !storeAddonExpired ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-3 py-1 text-sm font-semibold text-brand">
                    <Check className="h-4 w-4" />
                    Complemento activo
                  </span>
                  {profile?.store_addon_expires_at && (
                    <p className="text-xs text-gray-500">
                      Activo hasta el {formatDate(profile.store_addon_expires_at)}.
                      {storeAddonCanRenew &&
                        " Si renuevas ahora, el nuevo mes se suma a partir de esa fecha."}
                    </p>
                  )}
                </div>
                {storeAddonCanRenew && (
                  <Button
                    className="w-full bg-brand hover:bg-brand-hover text-white"
                    onClick={() => handleSubscribe("addon-store-monthly")}
                    disabled={loading}
                  >
                    {loading && selectedItem === "addon-store-monthly" ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Procesando…
                      </>
                    ) : (
                      <>Renovar Tienda Online — {formatCurrency(storeAddonPrice(profile))}/mes</>
                    )}
                  </Button>
                )}
              </div>
            ) : storeAddonRequiresBasePlan ? (
              // La Tienda Online es un complemento del plan base: solo funciona si
              // la suscripción está activa (o gratis durante el trial). Si la
              // cuenta está expirada/cancelada, NO dejamos comprar el add-on solo
              // — de lo contrario el cliente paga por algo que no puede usar.
              <div className="space-y-3">
                <div className="flex items-start gap-2 rounded-lg border border-brand/30 bg-brand-light/50 p-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand" />
                  <p className="text-sm text-gray-800">
                    Primero activa tu <strong>plan</strong> y luego podrás agregar la Tienda Online.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    const el = document.getElementById("plan-basico");
                    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                >
                  Ver el plan
                </Button>
              </div>
            ) : (
              <Button
                className="w-full bg-brand hover:bg-brand-hover text-white"
                onClick={() => handleSubscribe("addon-store-monthly")}
                disabled={loading}
              >
                {loading && selectedItem === "addon-store-monthly" ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Procesando…
                  </>
                ) : storeAddonExpired ? (
                  "Renovar Tienda Online"
                ) : (
                  "Activar Tienda Online"
                )}
              </Button>
            )}
            <FeatureToggle items={STORE_FEATURES} />
          </CardContent>
        </Card>
      </div>

      {/* Cómo se paga: una sola tarjeta sobria */}
      <Card data-guide="sub-payments">
        <CardContent className="space-y-3 pt-6 text-sm text-gray-700">
          <p className="flex items-center gap-2 font-semibold text-gray-900">
            <ShieldCheck className="h-5 w-5 text-brand" />
            Pago seguro con DaviPay
          </p>
          <div className="flex flex-wrap gap-2">
            {["Tarjeta crédito / débito", "PSE", "Nequi / Daviplata"].map((m) => (
              <span key={m} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1">
                <CreditCard className="h-4 w-4 text-brand" />
                {m}
              </span>
            ))}
          </div>
          <p className="text-gray-600">
            Al tocar un botón de pago se abre DaviPay (antes ePayco) para elegir cómo pagar. El plan
            se activa apenas se confirma el pago. Cancela cuando quieras, sin penalizaciones.
          </p>
          <a
            href={`https://wa.me/573174503604?text=${encodeURIComponent(
              "Hola, tengo una pregunta sobre las formas de pago de posib (DaviPay: tarjeta, PSE, Nequi/Daviplata). ¿Cómo puedo pagar o incluir otra forma de pago?"
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-brand/40 px-3 py-2 font-medium text-brand transition-colors hover:bg-brand-light"
          >
            <MessageCircle className="h-4 w-4" />
            ¿Dudas con el pago u otra forma de pagar? Escríbeme por WhatsApp
          </a>
        </CardContent>
      </Card>

      {/* Costo mensual: un solo precio, con todo incluido */}
      {profile && subscriptionStatus?.status === "active" && (
        <Card>
          <CardContent className="space-y-2 pt-6">
            <p className="font-semibold">Tu costo mensual</p>
            {onAnnualPlan ? (
              <div className="flex items-center justify-between text-sm">
                <span>
                  Plan anual con facturación electrónica
                  {formattedNextBilling && <> (pagado hasta el {formattedNextBilling})</>}
                </span>
                <span className="font-semibold">Pagado</span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-sm">
                <span>Plan {getBusinessType(profile.business_type).name} (todo incluido)</span>
                <span className="font-semibold">{formatCurrency(getPrice(profile.business_type))}</span>
              </div>
            )}
            {profile.has_store_addon && !storeAddonExpired && (
              <div className="flex items-center justify-between text-sm">
                <span>Tienda Online</span>
                <span className="font-semibold">{formatCurrency(storeAddonPrice(profile))}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t pt-2 text-base font-bold">
              <span>Total</span>
              <span>
                {formatCurrency(
                  (onAnnualPlan ? 0 : getPrice(profile.business_type)) +
                    (profile.has_store_addon && !storeAddonExpired ? storeAddonPrice(profile) : 0),
                )}
                <span className="text-sm font-normal text-gray-600">/mes</span>
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
