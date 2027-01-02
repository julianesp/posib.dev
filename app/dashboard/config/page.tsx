"use client";

import { useState, useEffect } from "react";
import { useUser } from "@clerk/nextjs";
import { SupportWhatsAppButton } from "@/components/help/SupportWhatsAppButton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/config/collapsible-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Settings,
  Save,
  Plus,
  Trash2,
  Award,
  MessageCircle,
  Brain,
  Eye,
  EyeOff,
  ExternalLink,
  Gift,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { LoyaltySettings, LoyaltyTier } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { toast } from "sonner";
import { AutoReportsConfig } from "@/components/config/auto-reports-config";
import { PaymentQrConfig } from "@/components/config/payment-qr-config";
import { PriceListsConfig } from "@/components/config/price-lists-config";
import { LandingListingConfig } from "@/components/config/landing-listing-config";
import { TelegramConfig } from "@/components/config/telegram-config";
import { DebtRemindersConfig } from "@/components/config/debt-reminders-config";
import { WHATSAPP_AUTO } from "@/lib/whatsapp-auto";
import { WhatsAppConfig } from "@/components/config/whatsapp-config";
import { PartnershipConfig } from "@/components/config/partnership-config";
import { FacturacionElectronicaConfig } from "@/components/config/facturacion-electronica-config";
import { GoogleDriveBackupConfig } from "@/components/config/google-drive-backup-config";
import { AccentConfig } from "@/components/config/accent-config";
import { MenuGroupsConfig } from "@/components/config/menu-groups-config";
import { SaleSoundsConfig } from "@/components/config/sale-sounds-config";
import { WelcomeTourConfig } from "@/components/dashboard/welcome-tour";
import PosReviewCard from "@/components/dashboard/PosReviewCard";
import { landingConfig } from "@/lib/landing-config";
import { getUserProfile, updateUserProfile, type UserProfile } from "@/lib/cloudflare-api";
import { useAuth } from "@clerk/nextjs";


export default function ConfigPage() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<LoyaltySettings | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [tiers, setTiers] = useState<LoyaltyTier[]>([]);

  // Estado para la API Key de Gemini
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [savingGeminiKey, setSavingGeminiKey] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);

  useEffect(() => {
    loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const loadSettings = async () => {
    if (!user) return;

    try {
      setLoading(true);

      const [loyaltyRes, token] = await Promise.all([
        fetch("/api/loyalty-settings"),
        getToken(),
      ]);

      if (loyaltyRes.ok) {
        const data = await loyaltyRes.json();
        setSettings(data);
        setEnabled(data.enabled);
        setTiers(data.tiers);
      } else {
        toast.error("Error al cargar configuración");
      }

      // Cargar gemini_api_key del perfil
      if (token) {
        try {
          const profile = await getUserProfile(getToken);
          setProfileId(profile.id);
          setGeminiApiKey(profile.gemini_api_key || "");
        } catch {
          /* sin perfil (p. ej. miembro del equipo): la sección de IA queda vacía */
        }
      }
    } catch (error) {
      console.error("Error loading settings:", error);
      toast.error("Error al cargar configuración");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveGeminiKey = async () => {
    setSavingGeminiKey(true);
    try {
      const id = profileId ?? (await getUserProfile(getToken)).id;
      await updateUserProfile(
        id,
        { gemini_api_key: geminiApiKey.trim() || null } as Partial<UserProfile>,
        getToken,
      );
      toast.success("API Key de Gemini guardada");
    } catch {
      toast.error("Error al guardar la API Key");
    } finally {
      setSavingGeminiKey(false);
    }
  };

  const handleSave = async () => {
    if (!settings) return;

    // Validar que los tiers no tengan rangos superpuestos
    const sortedTiers = [...tiers].sort((a, b) => a.min_amount - b.min_amount);
    for (let i = 0; i < sortedTiers.length - 1; i++) {
      if (sortedTiers[i].max_amount >= sortedTiers[i + 1].min_amount) {
        toast.error("Los rangos de montos no pueden superponerse");
        return;
      }
    }

    try {
      setSaving(true);

      const response = await fetch("/api/loyalty-settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enabled,
          tiers,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setSettings(data.settings);
        toast.success("Configuración guardada exitosamente");
      } else {
        const error = await response.json();
        toast.error(error.error || "Error al guardar configuración");
      }
    } catch (error) {
      console.error("Error saving settings:", error);
      toast.error("Error al guardar configuración");
    } finally {
      setSaving(false);
    }
  };

  const handleAddTier = () => {
    const lastTier = tiers[tiers.length - 1];
    const newMin = lastTier ? lastTier.max_amount + 1 : 0;

    setTiers([
      ...tiers,
      {
        min_amount: newMin,
        max_amount: newMin + 49999,
        points: 5,
        name: "Nuevo nivel",
      },
    ]);
  };

  const handleRemoveTier = (index: number) => {
    if (tiers.length <= 1) {
      toast.error("Debe haber al menos un nivel");
      return;
    }
    setTiers(tiers.filter((_, i) => i !== index));
  };

  const handleUpdateTier = (
    index: number,
    field: keyof LoyaltyTier,
    value: LoyaltyTier[keyof LoyaltyTier],
  ) => {
    const newTiers = [...tiers];
    newTiers[index] = {
      ...newTiers[index],
      [field]: value,
    };
    setTiers(newTiers);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-gray-500">Cargando configuración...</p>
      </div>
    );
  }

  const pointsSummary = enabled ? `Activo · ${tiers.length} niveles` : "Desactivado";

  return (
    <div className="space-y-3">
      {/* Soporte por WhatsApp: abajo a la izquierda (a la derecha está el acceso a la tienda) */}
      <SupportWhatsAppButton message="Hola, tengo una pregunta sobre mi configuración" />

      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Settings className="h-6 w-6 text-brand" />
          <div>
            <h1 className="text-2xl font-bold leading-tight">Configuración</h1>
            <p className="text-sm text-gray-500">Ajusta tu tienda y el sistema</p>
          </div>
        </div>
        <Button onClick={handleSave} disabled={saving || !settings}>
          <Save className="h-4 w-4 mr-2" />
          {saving ? "Guardando..." : "Guardar Cambios"}
        </Button>
      </div>

      {/* Tu tienda en posib.dev y el QR para cobrar: lo primero, lado a lado */}
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
        {/* Mostrar la tienda en la página de inicio de posib.dev (lo aprueba el superadmin) */}
        <LandingListingConfig />

        {/* QR de pagos para cobrar en el POS */}
        <div data-guide="config-qr">
          <PaymentQrConfig />
        </div>

        {/* Lista 1 (local) y Lista 2 (por fuera y tienda online) */}
        <div id="listas-precios">
          <PriceListsConfig />
        </div>
      </div>

      {/* Color a la izquierda; a su derecha, menú lateral y bienvenida (cortos, apilados) */}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {/* Color del sistema elegido por el tendero */}
        <div id="color-sistema">
          <AccentConfig />
        </div>

        <div className="min-w-0 space-y-3">
          {/* Menú lateral: mostrar u ocultar «Vende más» y «Mis empleados» */}
          <div id="menu-lateral">
            <MenuGroupsConfig />
          </div>

          {/* Voz y sonidos del Punto de Venta: encender o apagar cada uno */}
          <div id="sonidos-al-vender">
            <SaleSoundsConfig />
          </div>

          {/* Presentación de bienvenida: activarla, apagarla o verla de nuevo */}
          <div id="presentacion-bienvenida">
            <WelcomeTourConfig />
          </div>

        </div>
      </div>

      {/* El resto, en dos columnas: cada tarjeta ocupa una fila y se despliega al tocarla */}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {/* Avisos, copias y reseña */}
        <div className="min-w-0 space-y-3">
          {/* Alertas por Telegram (productos próximos a vencer) */}
          <div data-guide="config-telegram">
            <TelegramConfig />
          </div>

          {/* Recordatorios de fiado (clientes por correo; aviso al tendero siempre) */}
          <DebtRemindersConfig />

          {/* Recordatorios de fiado por WhatsApp desde el número del tendero */}
          {WHATSAPP_AUTO && <WhatsAppConfig />}

          {/* Reporte de ventas de hoy en Excel */}
          <AutoReportsConfig />

          {/* Copia de seguridad de ventas a Google Drive */}
          <div id="google-drive" data-guide="config-backup">
            <GoogleDriveBackupConfig />
          </div>

          {/* Reseña del sistema POS con estrellas */}
          <PosReviewCard />
        </div>

        {/* Puntos, socios, facturación, IA y ayuda */}
        <div className="min-w-0 space-y-3">
          {/* Sistema de puntos: encendido/apagado en una sola fila */}
          <div
            data-guide="config-loyalty"
            className="card-paper flex items-center gap-3 rounded-xl border bg-white px-4 py-3"
          >
            <Award className="h-5 w-5 shrink-0 text-brand" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">Sistema de puntos</p>
              <p className="text-xs text-gray-500">
                {enabled
                  ? "Tus clientes ganan puntos en cada compra"
                  : "Desactivado: los clientes no ganan puntos"}
              </p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={setEnabled}
              aria-label="Activar el sistema de puntos"
            />
          </div>

          {/* Niveles de puntos */}
          <Card summary={pointsSummary}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gift className="h-5 w-5 text-brand" />
                Niveles de puntos
              </CardTitle>
              <CardDescription>
                Cuántos puntos gana el cliente según el monto de su compra.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {tiers.map((tier, index) => (
                <div key={index} className="rounded-lg border bg-white p-2.5">
                  <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.4fr_1fr_1fr_0.7fr_auto]">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="mb-0.5 block text-xs font-medium text-gray-600">Nombre</label>
                      <Input
                        type="text"
                        value={tier.name}
                        onChange={(e) => handleUpdateTier(index, "name", e.target.value)}
                        placeholder="Ej: Compra pequeña"
                        className="h-9"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-xs font-medium text-gray-600">Desde ($)</label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        value={tier.min_amount}
                        onChange={(e) => handleUpdateTier(index, "min_amount", Number(e.target.value))}
                        placeholder="0"
                        className="h-9"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-xs font-medium text-gray-600">Hasta ($)</label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        value={tier.max_amount === Infinity ? "" : tier.max_amount}
                        onChange={(e) =>
                          handleUpdateTier(
                            index,
                            "max_amount",
                            e.target.value === "" ? Infinity : Number(e.target.value),
                          )
                        }
                        placeholder="Sin límite"
                        className="h-9"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-xs font-medium text-gray-600">Puntos</label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        value={tier.points}
                        onChange={(e) => handleUpdateTier(index, "points", Number(e.target.value))}
                        placeholder="0"
                        min="0"
                        className="h-9"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveTier(index)}
                      aria-label={`Quitar el nivel ${tier.name}`}
                      className="h-9 w-9 justify-self-end text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="mt-1.5 text-xs text-brand">
                    Compras de {formatCurrency(tier.min_amount)} a{" "}
                    {tier.max_amount === Infinity ? "sin límite" : formatCurrency(tier.max_amount)}:{" "}
                    <strong>{tier.points} puntos</strong>
                  </p>
                </div>
              ))}

              {tiers.length === 0 && (
                <p className="py-4 text-center text-sm text-gray-500">
                  No hay niveles. Agrega uno para comenzar.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs text-gray-500">
                  Los rangos no pueden superponerse. Los cambios valen para las nuevas ventas.
                </p>
                <Button onClick={handleAddTier} variant="outline" size="sm">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Agregar nivel
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Negocio de varios socios: reparto de la ganancia en Rentabilidad */}
          <PartnershipConfig />

          {/* Facturación electrónica DIAN (software propio): datos del RUT, software y firma digital */}
          <div id="facturacion-electronica">
            <FacturacionElectronicaConfig />
          </div>

          {/* Configuración de IA - API Key de Gemini */}
          <div data-guide="config-ai">
            <Card summary={geminiApiKey ? "Conectada" : "Sin clave"}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Brain className="h-5 w-5 text-brand" />
                  Análisis con IA (Gemini)
                </CardTitle>
                <CardDescription>
                  Conecta tu propia cuenta de Google AI para usar el análisis inteligente.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Botón grande: abre Google directo en la página de crear la clave */}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-hover"
                >
                  <Gift className="h-4 w-4" />
                  Abrir Google y crear mi clave gratis
                  <ExternalLink className="h-4 w-4" />
                </a>

                {/* Guía paso a paso, en lenguaje simple */}
                <div className="space-y-2 rounded-lg border border-brand/30 bg-brand-light/60 p-3">
                  <p className="text-sm font-semibold text-brand">Sigue estos 3 pasos (una sola vez):</p>
                  <ol className="space-y-2">
                    {[
                      <>
                        Toca el botón de arriba. Se abrirá Google y te pedirá
                        <strong> iniciar sesión con tu correo de Gmail</strong> (el tuyo de siempre).
                      </>,
                      <>
                        Arriba a la derecha verás el botón <strong>&quot;Crear clave de API&quot;</strong>{" "}
                        (o <strong>&quot;Create API key&quot;</strong>). Presiónalo y Google la genera al instante.
                      </>,
                      <>
                        <strong>Copia</strong> el código que aparece (empieza con <code>AIza</code> o{" "}
                        <code>AQ.</code>) y <strong>pégalo aquí abajo</strong>. Luego toca{" "}
                        <strong>Guardar</strong>.
                      </>,
                    ].map((step, i) => (
                      <li key={i} className="flex gap-2.5 text-sm text-gray-800">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="flex items-start gap-2 pt-0.5 text-xs text-gray-600">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    <span>
                      Es <strong>gratis</strong> y suficiente para el uso diario. Tu clave es privada y nunca se
                      muestra a nadie. Se usa en tus análisis y, si tienes tienda online, para que tus clientes
                      pidan <strong>&quot;Armar mi remesa&quot;</strong>: escriben cuánto quieren gastar y la IA les
                      arma el mercado con lo esencial de tu inventario.
                    </span>
                  </div>
                </div>

                {/* Campo de la key */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Pega aquí tu clave</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type={showGeminiKey ? "text" : "password"}
                        value={geminiApiKey}
                        onChange={(e) => setGeminiApiKey(e.target.value)}
                        placeholder="AIzaSy... o AQ...."
                        className="h-9 pr-10 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowGeminiKey((v) => !v)}
                        aria-label={showGeminiKey ? "Ocultar la clave" : "Mostrar la clave"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        {showGeminiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <Button onClick={handleSaveGeminiKey} disabled={savingGeminiKey} className="h-9">
                      {savingGeminiKey ? "Guardando..." : "Guardar"}
                    </Button>
                  </div>
                  {geminiApiKey ? (
                    <p className="flex items-center gap-1 text-xs font-medium text-brand">
                      <CheckCircle2 className="h-4 w-4" />
                      ¡Listo! El análisis con IA ya usa tu cuenta de Google.
                    </p>
                  ) : (
                    <p className="text-xs text-gray-500">
                      Aún no has puesto tu clave. Sigue los 3 pasos de arriba para activar la IA.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Sugerencias, contadora DIAN y soporte */}
          <Card summary="WhatsApp y correo">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5 text-brand" />
                Ayuda y contacto
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              <div className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-gray-900">¿Tienes ideas para mejorar?</p>
                  <p className="text-gray-600">Envía tu sugerencia directamente al desarrollador.</p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0 bg-brand text-white hover:bg-brand-hover"
                  onClick={() => {
                    const message = encodeURIComponent(
                      `Hola! Tengo una sugerencia para mejorar el sistema POS:\n\n[Escribe tu sugerencia aquí]`,
                    );
                    window.open(`https://wa.me/573174503604?text=${message}`, "_blank");
                  }}
                >
                  <MessageCircle className="mr-2 h-4 w-4" />
                  Enviar sugerencia
                </Button>
              </div>

              <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-gray-900">Reportes a la DIAN</p>
                  <p className="text-gray-600">
                    Nuestra contadora te ayuda con tus declaraciones y reportes.
                  </p>
                </div>
                <a
                  href={`https://wa.me/573152523498?text=${encodeURIComponent("Hola, necesito ayuda con reportes a la DIAN. Soy usuario de posib.dev")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-2 rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
                >
                  <MessageCircle className="h-4 w-4" />
                  Escríbeme
                </a>
              </div>

              <div className="pt-3">
                <p className="font-medium text-gray-900">Soporte</p>
                <ul className="mt-1 space-y-0.5 text-gray-600">
                  <li>WhatsApp: +57 317 450 3604</li>
                  <li>Email: {landingConfig.contact.email}</li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
