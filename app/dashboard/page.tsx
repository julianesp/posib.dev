"use client";

import { usePermissions } from "@/hooks/usePermissions";
import { useState, useEffect } from "react";
import { useUser, useAuth } from "@clerk/nextjs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DollarSign,
  ShoppingCart,
  Package,
  TrendingUp,
  Users,
  AlertTriangle,
  Store,
  Activity,
  Crown,
  Calendar,
  Database,
  Plus,
  HandCoins,
  ArrowRight,
  PiggyBank,
  RefreshCw,
  XCircle,
  ChevronRight,
} from "lucide-react";
import { getUserProfileByClerkId } from "@/lib/cloudflare-subscription-helpers";
import { getAllUserProfiles } from "@/lib/cloudflare-api";
import { getDebtorCustomers } from "@/lib/cloudflare-credit-helpers";
import { Customer, UserProfile } from "@/lib/types";
import { useTenant } from "@/lib/tenant-context";
import { formatCurrency } from "@/lib/utils";
import {
  checkSystemStatus,
  countTrialsEndingSoon,
  TRIAL_SOON_DAYS,
  type SystemStatus,
} from "@/lib/system-status";
import { toast } from "sonner";
import {
  getDashboardMetrics,
  getDailyProfit,
  getTopProducts,
  getExpiringProducts,
  getExpiringProductsList,
  DashboardMetrics,
  DailyProfit,
  TopProduct,
} from "@/lib/dashboard-helpers";
import { Product } from "@/lib/cloudflare-api";
import { differenceInDays } from "date-fns";
import Link from "next/link";
import { PageGlossary } from "@/components/dashboard/page-glossary";
import { BusinessStatusCard } from "@/components/dashboard/business-status-card";
import { DianThresholdsCard } from "@/components/dashboard/dian-thresholds-card";
import { AutoHelpToggle } from "@/components/help/AutoHelpToggle";
import { PlanPaymentRow } from "@/components/subscription/plan-payment-row";

export default function DashboardPage() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const { tenantReady } = useTenant();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saasMetrics, setSaasMetrics] = useState({
    totalStores: 0,
    activeStores: 0,
    trialStores: 0,
    monthlyRevenue: 0,
    newStoresToday: 0,
    conversionRate: 0,
    trialsEndingSoon: 0,
  });
  // Estado real de la API y la base de datos (solo superadmin).
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [checkingSystem, setCheckingSystem] = useState(false);
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    dailySales: 0,
    todayOrders: 0,
    totalProducts: 0,
    lowStockProducts: 0,
    activeCustomers: 0,
    monthlyGrowth: 0,
  });
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [dailyProfit, setDailyProfit] = useState<DailyProfit | null>(null);
  const { isOwner } = usePermissions();
  const [expiringProductsCount, setExpiringProductsCount] = useState(0);
  const [expiringProducts, setExpiringProducts] = useState<Product[]>([]);
  const [debtors, setDebtors] = useState<Customer[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Perfil del dueño (para la fila "Mi plan"); null si quien entra es del equipo.
  const [ownerProfile, setOwnerProfile] = useState<{ profile: UserProfile; loadedAt: number } | null>(null);

  useEffect(() => {
    async function checkUserAndFetchMetrics() {
      if (user && tenantReady) {
        setError(null);
        try {
          const profile = await getUserProfileByClerkId(getToken);
          const isSuper = profile?.is_superadmin || false;
          setIsSuperAdmin(isSuper);
          if (
            profile &&
            (profile.clerk_user_id === user.id || profile.clerk_user_id_test === user.id)
          ) {
            setOwnerProfile({ profile, loadedAt: Date.now() });
          }

          if (isSuper) {
            // Fetch SaaS metrics for super admin
            const allProfiles = await getAllUserProfiles(getToken);
            const stores = allProfiles.filter((p) => !p.is_superadmin);

            const now = new Date();
            const startOfToday = new Date(
              now.getFullYear(),
              now.getMonth(),
              now.getDate(),
            );

            const totalStores = stores.length;
            const activeStores = stores.filter(
              (s) => s.subscription_status === "active",
            ).length;
            const trialStores = stores.filter(
              (s) => s.subscription_status === "trial",
            ).length;
            const monthlyRevenue = activeStores * 50000;
            const newStoresToday = stores.filter(
              (s) => new Date(s.created_at) >= startOfToday,
            ).length;
            const conversionRate =
              trialStores > 0
                ? (activeStores / (activeStores + trialStores)) * 100
                : 0;

            setSaasMetrics({
              totalStores,
              activeStores,
              trialStores,
              monthlyRevenue,
              newStoresToday,
              conversionRate,
              trialsEndingSoon: countTrialsEndingSoon(stores, now),
            });
            // Sin await: el panel no espera al chequeo para mostrarse.
            void runSystemCheck();
          } else {
            // Fetch store metrics for regular users.
            // Cada fuente se resuelve por separado para que un fallo aislado
            // (p. ej. deudores) no tumbe todo el dashboard.
            const [
              dashboardMetrics,
              profit,
              products,
              expiringCount,
              expiringProductsList,
              debtorCustomers,
            ] = await Promise.all([
              getDashboardMetrics(getToken),
              getDailyProfit(getToken),
              getTopProducts(4, getToken),
              getExpiringProducts(getToken),
              getExpiringProductsList(getToken),
              getDebtorCustomers(getToken).catch(() => [] as Customer[]),
            ]);

            setMetrics(dashboardMetrics);
            setDailyProfit(profit);
            setTopProducts(products);
            setExpiringProductsCount(expiringCount);
            setExpiringProducts(expiringProductsList.slice(0, 5)); // Primeros 5
            setDebtors(debtorCustomers);
          }
        } catch (err) {
          console.error("Error cargando el dashboard:", err);
          setError(
            "No pudimos cargar los datos de tu tienda. Revisa tu conexión e inténtalo de nuevo.",
          );
        } finally {
          setLoading(false);
        }
      }
    }
    checkUserAndFetchMetrics();
  }, [user, tenantReady]);

  async function runSystemCheck() {
    setCheckingSystem(true);
    try {
      setSystemStatus(await checkSystemStatus(getToken));
    } finally {
      setCheckingSystem(false);
    }
  }

  const handleSeedProducts = async () => {
    if (
      !confirm(
        "¿Quieres crear productos de muestra para tu tienda? Esto creará aproximadamente 27 productos variados.",
      )
    ) {
      return;
    }

    try {
      setSeeding(true);
      const response = await fetch("/api/seed-products", {
        method: "POST",
      });

      const data = await response.json();

      if (response.ok) {
        toast.success(data.message);
        // Recargar métricas
        if (!isSuperAdmin && user) {
          const [dashboardMetrics, products, expiringCount] = await Promise.all(
            [
              getDashboardMetrics(getToken),
              getTopProducts(4, getToken),
              getExpiringProducts(getToken),
            ],
          );

          setMetrics(dashboardMetrics);
          setTopProducts(products);
          setExpiringProductsCount(expiringCount);
        }
      } else {
        toast.error(data.error || "Error al crear productos");
      }
    } catch (error) {
      console.error("Error:", error);
      toast.error("Error al crear productos de muestra");
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4 text-center">
        <AlertTriangle className="h-10 w-10 text-red-500" />
        <p className="text-gray-600 max-w-md">{error}</p>
        <Button onClick={() => window.location.reload()} variant="outline">
          Reintentar
        </Button>
      </div>
    );
  }

  // Super Admin Dashboard
  if (isSuperAdmin) {
    return (
      <div className="space-y-4 md:space-y-6">
        <div>
          <div className="flex items-center gap-2 md:gap-3">
            <Crown className="h-6 w-6 md:h-8 md:w-8 text-purple-600" />
            <div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                Panel de control del SaaS
              </h1>
              <p className="text-gray-500 text-sm md:text-base">
                Vista general del negocio multi-tenant
              </p>
            </div>
          </div>
        </div>

        {/* Métricas principales del SaaS: 2 columnas también en el celular */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
          <SaasMetricCard
            title="Total Tiendas"
            icon={Store}
            value={saasMetrics.totalStores}
            caption="Registradas en el sistema"
            valueClassName=""
          />
          <SaasMetricCard
            title="Tiendas Activas"
            icon={Activity}
            value={saasMetrics.activeStores}
            caption="Suscripciones pagando"
          />
          <SaasMetricCard
            title="Ingresos Mensuales"
            icon={DollarSign}
            value={formatCurrency(saasMetrics.monthlyRevenue)}
            caption="Recurrentes"
          />
          <SaasMetricCard
            title="En Período de Prueba"
            icon={Calendar}
            value={saasMetrics.trialStores}
            caption="Potenciales clientes"
          />
          <SaasMetricCard
            title="Nuevas Hoy"
            icon={TrendingUp}
            value={saasMetrics.newStoresToday}
            caption="Registros hoy"
            iconClassName="text-purple-600"
            valueClassName="text-purple-600"
          />
          <SaasMetricCard
            title="Tasa de Conversión"
            icon={TrendingUp}
            value={`${saasMetrics.conversionRate.toFixed(1)}%`}
            caption="Trial → Activo"
          />
        </div>

        {/* Acceso rápido */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base md:text-lg">
                Accesos Rápidos
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* Botones cuadrados: más fáciles de tocar en el celular */}
              <div className="grid grid-cols-2 gap-3">
                <a
                  href="/dashboard/superadmin"
                  className="flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl bg-brand-light/50 p-3 text-center transition-colors hover:bg-brand-light active:scale-[0.97]"
                >
                  <Store className="h-9 w-9 text-brand flex-shrink-0" />
                  <span className="text-sm font-semibold leading-tight text-gray-900">
                    Gestión de Tiendas
                  </span>
                </a>
                <a
                  href="/dashboard/admin/users"
                  className="flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl bg-purple-50 p-3 text-center transition-colors hover:bg-purple-100 active:scale-[0.97]"
                >
                  <Users className="h-9 w-9 text-purple-600 flex-shrink-0" />
                  <span className="text-sm font-semibold leading-tight text-gray-900">
                    Usuarios del Sistema
                  </span>
                </a>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base md:text-lg">
                Estado del Sistema
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 md:space-y-3">
                <SystemStatusRow
                  status={systemStatus}
                  checking={checkingSystem}
                  onRecheck={runSystemCheck}
                />
                {saasMetrics.trialStores > 0 && (
                  <Link
                    href="/dashboard/superadmin?estado=trial"
                    className="flex items-center justify-between gap-2 p-2 md:p-3 bg-brand-light/50 rounded-lg transition-colors hover:bg-brand-light"
                  >
                    <div className="flex min-w-0 items-center gap-2 md:gap-3">
                      <AlertTriangle className="h-4 w-4 md:h-5 md:w-5 text-brand flex-shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-xs md:text-sm">
                          {saasMetrics.trialStores === 1
                            ? "1 tienda en trial"
                            : `${saasMetrics.trialStores} tiendas en trial`}
                        </p>
                        <p className="text-xs text-gray-500">
                          {saasMetrics.trialsEndingSoon === 0
                            ? `Ninguna termina en los próximos ${TRIAL_SOON_DAYS} días`
                            : saasMetrics.trialsEndingSoon === 1
                              ? `1 termina en los próximos ${TRIAL_SOON_DAYS} días`
                              : `${saasMetrics.trialsEndingSoon} terminan en los próximos ${TRIAL_SOON_DAYS} días`}
                        </p>
                      </div>
                    </div>
                    <span className="flex flex-shrink-0 items-center gap-0.5 text-xs font-medium text-brand">
                      Ver
                      <ChevronRight className="h-4 w-4" />
                    </span>
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Sin título: el menú lateral ya indica en qué sección se está */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {/* Avisos de primera vez de la guía de uso (misma preferencia que en la guía) */}
        <AutoHelpToggle />
        {metrics.totalProducts === 0 && (
          <Button
            onClick={handleSeedProducts}
            disabled={seeding}
            variant="outline"
            size="sm"
            className="gap-2"
          >
            <Database className="h-4 w-4" />
            {seeding ? "Creando..." : "Crear Productos Demo"}
          </Button>
        )}
      </div>

      {/* Accesos rápidos — acciones que el tendero hace a diario */}
      <div data-guide="dash-shortcuts" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Link href="/dashboard/pos" className="group">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-brand text-white shadow-sm hover:bg-brand-hover transition-colors h-full">
            <ShoppingCart className="h-6 w-6 flex-shrink-0" />
            <span className="font-semibold text-sm md:text-base">
              Nueva venta
            </span>
          </div>
        </Link>
        <Link href="/dashboard/products" className="group">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-white border-2 border-gray-200 hover:border-brand transition-colors h-full">
            <Plus className="h-6 w-6 flex-shrink-0 text-brand" />
            <span className="font-semibold text-sm md:text-base text-gray-800">
              Agregar producto
            </span>
          </div>
        </Link>
        <Link href="/dashboard/debtors" className="group">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-white border-2 border-gray-200 hover:border-brand transition-colors h-full">
            <HandCoins className="h-6 w-6 flex-shrink-0 text-brand" />
            <span className="font-semibold text-sm md:text-base text-gray-800">
              Cobrar fiado
            </span>
          </div>
        </Link>
        <Link href="/dashboard/sales" className="group">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-white border-2 border-gray-200 hover:border-brand transition-colors h-full">
            <Activity className="h-6 w-6 flex-shrink-0 text-brand" />
            <span className="font-semibold text-sm md:text-base text-gray-800">
              Ver ventas
            </span>
          </div>
        </Link>
      </div>

      {/* Estado del negocio con un clic (solo el dueño: resume ventas y fiados) */}
      {isOwner && <BusinessStatusCard />}

      {/* Hasta cuándo está pagado el plan, con acceso directo al pago (solo el dueño) */}
      {ownerProfile && (
        <PlanPaymentRow profile={ownerProfile.profile} now={ownerProfile.loadedAt} />
      )}

      {/* Desde 1024 px, tope DIAN y ganancia de hoy comparten fila. Si la tarjeta
          DIAN no tiene datos (devuelve null), la ganancia ocupa todo el ancho.
          Cada tarjeta conserva su altura (items-start): al desplegar el detalle del
          tope, la de ganancia no se estira. */}
      <div className="grid gap-4 md:gap-6 lg:grid-cols-2 lg:items-start lg:[&>*:only-child]:col-span-2">
      {/* Ventas del año frente al tope de facturación electrónica de la DIAN */}
      <DianThresholdsCard />

      {/* Ganancia de hoy — cuánto ganó realmente el tendero (venta − costo).
          Solo el dueño: los márgenes no son para los empleados. */}
      {isOwner && (
      <Link href="/dashboard/rentabilidad" data-guide="dash-profit" className="block group">
        <Card className="flex flex-col justify-center border-2 border-brand/25 bg-brand-light hover:border-brand/50 hover:shadow-md transition-all">
          <CardContent className="pt-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-brand rounded-xl flex-shrink-0">
                  <PiggyBank className="h-7 w-7 text-white" />
                </div>
                <div>
                  <p className="text-sm font-medium text-brand">
                    Ganancia de hoy
                  </p>
                  <p
                    className={`font-num text-3xl md:text-4xl font-bold ${
                      (dailyProfit?.profit ?? 0) >= 0
                        ? "text-brand"
                        : "text-gray-900"
                    }`}
                  >
                    {formatCurrency(dailyProfit?.profit ?? 0)}
                  </p>
                  <p className="text-xs text-gray-600 mt-1">
                    Vendiste {formatCurrency(dailyProfit?.revenue ?? 0)} y te
                    costó {formatCurrency(dailyProfit?.cost ?? 0)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-sm font-medium text-brand sm:self-center">
                Ver detalle
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </div>
            {dailyProfit?.hasMissingCost && (
              <div className="mt-4 flex items-start gap-2 text-xs text-gray-700 bg-brand-light/50 border border-brand/30 rounded-lg p-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <span>
                  Algunos productos vendidos hoy no tienen precio de costo
                  registrado, así que la ganancia real podría ser menor. Agrega
                  el costo a esos productos para verla exacta.
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </Link>
      )}
      </div>

      {/* Métricas principales: cada tarjeta lleva a su detalle */}
      {/* Una sola hoja tipo "cuadre de caja": celdas separadas por filetes, no seis tarjetas sueltas. */}
      <div data-guide="dash-stats" className="grid grid-cols-2 lg:grid-cols-3 gap-px overflow-hidden rounded-2xl border border-[var(--shell-line)] bg-[var(--shell-line)] shadow-[var(--shell-shadow)]">
        <Link href="/dashboard/sales?filter=today" title="Ver las ventas de hoy" className="group block">
          <Card className="h-full rounded-none border-0 shadow-none transition-colors group-hover:bg-gray-50">
            <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-3 pb-1.5 sm:p-6 sm:pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-gray-500">Ventas de Hoy</CardTitle>
              <DollarSign className="h-4 w-4 text-gray-400 transition-colors group-hover:text-brand" />
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="font-num truncate text-xl sm:text-3xl font-semibold">
                {new Intl.NumberFormat("es-CO", {
                  style: "currency",
                  currency: "COP",
                  minimumFractionDigits: 0,
                }).format(metrics.dailySales)}
              </div>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1 flex items-center justify-between gap-2">
                {metrics.dailySales > 0 ? "Ventas del día" : "Sin ventas hoy"}
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/dashboard/sales?filter=today" title="Ver las ventas de hoy" className="group block">
          <Card className="h-full rounded-none border-0 shadow-none transition-colors group-hover:bg-gray-50">
            <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-3 pb-1.5 sm:p-6 sm:pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-gray-500">Órdenes Hoy</CardTitle>
              <ShoppingCart className="h-4 w-4 text-gray-400 transition-colors group-hover:text-brand" />
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="font-num truncate text-xl sm:text-3xl font-semibold">{metrics.todayOrders}</div>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1 flex items-center justify-between gap-2">
                {metrics.todayOrders > 0
                  ? "Órdenes completadas"
                  : "Sin órdenes hoy"}
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/dashboard/inventory" title="Ver el inventario" className="group block">
          <Card className="h-full rounded-none border-0 shadow-none transition-colors group-hover:bg-gray-50">
            <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-3 pb-1.5 sm:p-6 sm:pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-gray-500">
                Total Productos
              </CardTitle>
              <Package className="h-4 w-4 text-gray-400 transition-colors group-hover:text-brand" />
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="font-num truncate text-xl sm:text-3xl font-semibold">{metrics.totalProducts}</div>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1 flex items-center justify-between gap-2">
                {metrics.lowStockProducts > 0
                  ? `${metrics.lowStockProducts} con cantidad baja`
                  : "Inventario saludable"}
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/dashboard/inventory?lowStock=true" title="Ver los productos con cantidad baja" className="group block">
          <Card className="h-full rounded-none border-0 shadow-none transition-colors group-hover:bg-gray-50">
            <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-3 pb-1.5 sm:p-6 sm:pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-gray-500">Cantidad Baja</CardTitle>
              <AlertTriangle className="h-4 w-4 text-gray-400 transition-colors group-hover:text-brand" />
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="font-num truncate text-xl sm:text-3xl font-semibold">{metrics.lowStockProducts}</div>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1 flex items-center justify-between gap-2">Requieren reposición  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/dashboard/customers" title="Ver los clientes" className="group block">
          <Card className="h-full rounded-none border-0 shadow-none transition-colors group-hover:bg-gray-50">
            <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-3 pb-1.5 sm:p-6 sm:pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-gray-500">
                Clientes Activos
              </CardTitle>
              <Users className="h-4 w-4 text-gray-400 transition-colors group-hover:text-brand" />
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div className="font-num truncate text-xl sm:text-3xl font-semibold">{metrics.activeCustomers}</div>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1 flex items-center justify-between gap-2">Este mes  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/dashboard/sales?filter=month" title="Ver las ventas de este mes" className="group block">
          <Card className="h-full rounded-none border-0 shadow-none transition-colors group-hover:bg-gray-50">
            <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 p-3 pb-1.5 sm:p-6 sm:pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-gray-500">
                Crecimiento Mensual
              </CardTitle>
              <TrendingUp className="h-4 w-4 text-gray-400 transition-colors group-hover:text-brand" />
            </CardHeader>
            <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
              <div
                className={`font-num truncate text-xl sm:text-3xl font-semibold ${metrics.monthlyGrowth >= 0 ? "text-brand" : "text-gray-900"}`}
              >
                {metrics.monthlyGrowth >= 0 ? "+" : ""}
                {metrics.monthlyGrowth}%
              </div>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1 flex items-center justify-between gap-2">
                Comparado al mes pasado
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
              </p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Fiado / Deudores — dolor #1 de la tienda de barrio */}
      {debtors.length > 0 && (
        <Card className="border-2 border-brand/30">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-brand-light rounded-lg">
                  <HandCoins className="h-5 w-5 text-brand" />
                </div>
                <div>
                  <CardTitle className="text-base md:text-lg">
                    Te deben{" "}
                    {formatCurrency(
                      debtors.reduce((sum, c) => sum + (c.current_debt || 0), 0),
                    )}
                  </CardTitle>
                  <p className="text-xs md:text-sm text-gray-500">
                    {debtors.length}{" "}
                    {debtors.length === 1
                      ? "cliente con fiado"
                      : "clientes con fiado"}
                  </p>
                </div>
              </div>
              <Link href="/dashboard/debtors">
                <Button variant="outline" size="sm" className="gap-1">
                  Ver todos
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {debtors.slice(0, 3).map((customer) => (
                <Link
                  key={customer.id}
                  href={`/dashboard/customers/${customer.id}`}
                  className="flex items-center justify-between p-3 rounded-lg bg-brand-light/40 hover:bg-brand-light transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Users className="h-4 w-4 text-brand flex-shrink-0" />
                    <span className="text-sm font-medium text-gray-800 truncate">
                      {customer.name}
                    </span>
                  </div>
                  <span className="text-sm font-bold text-brand flex-shrink-0">
                    {formatCurrency(customer.current_debt || 0)}
                  </span>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Productos Próximos a Vencer - Alerta Destacada */}
      {expiringProducts.length > 0 && (
        <Card className="border-2 border-brand/30">
          <CardHeader className="pb-3 border-b border-brand/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-brand rounded-lg">
                  <AlertTriangle className="h-6 w-6 text-white" />
                </div>
                <div>
                  <CardTitle className="text-lg md:text-xl font-bold">
                    Productos Próximos a Vencer
                  </CardTitle>
                  <p className="text-sm text-gray-600 mt-1">
                    {expiringProducts.length} productos vencen en los próximos
                    30 días
                  </p>
                </div>
              </div>
              <Link href="/dashboard/offers">
                <Button
                  size="sm"
                  className="hidden md:flex"
                >
                  Ver Ofertas
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="space-y-3">
              {expiringProducts.map((product) => {
                const daysToExpire = differenceInDays(
                  new Date(product.expiration_date!),
                  new Date(),
                );

                // Color del tendero; lo más urgente (≤ 7 días) se marca más fuerte
                const urgent = daysToExpire <= 7;
                const bgColor = urgent
                  ? "bg-brand-light/60 border-brand/60"
                  : "bg-white border-brand/20";
                const textColor = "text-gray-900";
                const badgeColor = urgent ? "bg-brand" : "bg-brand/70";

                return (
                  <div
                    key={product.id}
                    className={`flex flex-col md:flex-row md:items-center justify-between p-4 border-2 rounded-lg ${bgColor} hover:shadow-md transition-all`}
                  >
                    <div className="flex-1 mb-2 md:mb-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className={`font-bold ${textColor}`}>
                          {product.name}
                        </h3>
                        <span
                          className={`px-2 py-1 ${badgeColor} text-white text-xs font-bold rounded-full`}
                        >
                          {daysToExpire} {daysToExpire === 1 ? "día" : "días"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-sm text-gray-700">
                        <span>
                          📦 Stock: <strong>{product.stock}</strong> unidades
                        </span>
                        <span>
                          💰 Precio:{" "}
                          <strong>{formatCurrency(product.sale_price)}</strong>
                        </span>
                        <span>
                          📅 Vence:{" "}
                          <strong>
                            {new Date(
                              product.expiration_date!,
                            ).toLocaleDateString("es-CO")}
                          </strong>
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2 md:ml-4">
                      <Link href="/dashboard/offers">
                        <Button size="sm" variant="outline" className="text-xs">
                          Crear Oferta
                        </Button>
                      </Link>
                      <Link href={`/dashboard/products/${product.id}`}>
                        <Button size="sm" variant="default" className="text-xs">
                          Ver Producto
                        </Button>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {expiringProductsCount > 5 && (
              <div className="mt-4 text-center">
                <Link href="/dashboard/offers">
                  <Button className="w-full md:w-auto">
                    Ver todos los {expiringProductsCount} productos próximos a
                    vencer →
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Alertas y acciones rápidas */}
      <div data-guide="dash-alerts" className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base md:text-lg">
              Alertas de Inventario
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 md:space-y-3">
              {metrics.lowStockProducts > 0 ? (
                <div className="flex items-center justify-between p-2 md:p-3 bg-brand-light/50 border-2 border-brand/30 rounded-lg">
                  <div className="flex items-center gap-2 md:gap-3">
                    <AlertTriangle className="h-4 w-4 md:h-5 md:w-5 text-brand flex-shrink-0" />
                    <div>
                      <p className="font-medium text-xs md:text-sm">
                        {metrics.lowStockProducts} productos con cantidad baja
                      </p>
                      <p className="text-xs text-gray-500 hidden sm:block">
                        Revisar inventario
                      </p>
                    </div>
                  </div>
                  <Link href="/dashboard/inventory?lowStock=true">
                    <Button
                      size="sm"
                      variant="outline"
                      className="bg-white hover:bg-brand-light border-brand/40 text-brand font-semibold"
                    >
                      VER PRODUCTOS
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="flex items-center justify-between p-2 md:p-3 bg-brand-light/50 rounded-lg">
                  <div className="flex items-center gap-2 md:gap-3">
                    <Package className="h-4 w-4 md:h-5 md:w-5 text-brand flex-shrink-0" />
                    <div>
                      <p className="font-medium text-xs md:text-sm">
                        Inventario saludable
                      </p>
                      <p className="text-xs text-gray-500 hidden sm:block">
                        Sin alertas de cantidad
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {expiringProductsCount > 0 ? (
                <div className="flex items-center justify-between p-2 md:p-3 bg-brand-light/50 border-2 border-brand/30 rounded-lg">
                  <div className="flex items-center gap-2 md:gap-3">
                    <Package className="h-4 w-4 md:h-5 md:w-5 text-brand flex-shrink-0" />
                    <div>
                      <p className="font-medium text-xs md:text-sm">
                        {expiringProductsCount} productos próximos a vencer
                      </p>
                      <p className="text-xs text-gray-500 hidden sm:block">
                        Crear ofertas
                      </p>
                    </div>
                  </div>
                  <Link href="/dashboard/offers">
                    <Button
                      size="sm"
                      variant="outline"
                      className="bg-white hover:bg-brand-light border-brand/40 text-brand font-semibold"
                    >
                      CREAR OFERTAS
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="flex items-center justify-between p-2 md:p-3 bg-brand-light/50 rounded-lg">
                  <div className="flex items-center gap-2 md:gap-3">
                    <Package className="h-4 w-4 md:h-5 md:w-5 text-brand flex-shrink-0" />
                    <div>
                      <p className="font-medium text-xs md:text-sm">
                        Sin productos próximos a vencer
                      </p>
                      <p className="text-xs text-gray-500 hidden sm:block">
                        Inventario fresco
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base md:text-lg">
              Productos Más Vendidos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 md:space-y-3">
              {topProducts.length > 0 ? (
                topProducts.map((product) => (
                  <div
                    key={product.name}
                    className="flex items-center justify-between"
                  >
                    <span className="text-xs md:text-sm truncate mr-2">
                      {product.name}
                    </span>
                    <span className="text-xs md:text-sm font-medium text-gray-500 flex-shrink-0">
                      {product.quantity} und
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-center py-4">
                  <p className="text-xs md:text-sm text-gray-500">
                    No hay ventas registradas
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    Los productos más vendidos aparecerán aquí
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      {/* Explicación en palabras sencillas de los datos de esta página */}
      <PageGlossary
        storageKey="dashboard"
        items={[
          {
            term: "Ganancia de hoy",
            meaning:
              "Lo vendido hoy menos lo que te costó. Es lo que de verdad ganaste.",
          },
          {
            term: "Ventas de hoy",
            meaning: "Toda la plata vendida hoy, sin restar costos.",
          },
          {
            term: "Órdenes hoy",
            meaning: "Cuántas ventas hiciste hoy.",
          },
          {
            term: "Clientes activos",
            meaning: "Clientes registrados que compraron este mes.",
          },
          {
            term: "Crecimiento mensual",
            meaning:
              "Este mes contra todo el mes pasado. Al inicio del mes suele salir negativo.",
          },
        ]}
      />
    </div>
  );
}

/**
 * Esqueleto de carga del dashboard: imita el layout real (header, accesos
 * rápidos y grid de métricas) para que la transición no "salte" ni se sienta
 * como una pantalla congelada.
 */
function DashboardSkeleton() {
  return (
    <div className="space-y-4 md:space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-48 bg-gray-200 rounded" />
        <div className="h-4 w-64 bg-gray-100 rounded" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-16 bg-gray-100 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-28 bg-gray-100 rounded-xl border" />
        ))}
      </div>
    </div>
  );
}

/**
 * Tarjeta de una métrica del panel del superadmin. En el celular van dos por
 * fila, así que el relleno y la cifra se achican un poco para que montos como
 * "$ 1.500.000" quepan en una sola línea en pantallas angostas.
 */
function SaasMetricCard({
  title,
  icon: Icon,
  value,
  caption,
  iconClassName = "text-brand",
  valueClassName = "text-brand",
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  value: React.ReactNode;
  caption: string;
  iconClassName?: string;
  valueClassName?: string;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 p-3 pb-2 sm:p-6 sm:pb-2">
        <CardTitle className="text-xs sm:text-sm font-medium leading-snug">
          {title}
        </CardTitle>
        <Icon className={`h-4 w-4 flex-shrink-0 ${iconClassName}`} />
      </CardHeader>
      <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
        <div
          className={`whitespace-nowrap text-lg min-[380px]:text-xl sm:text-2xl font-bold tabular-nums ${valueClassName}`}
        >
          {value}
        </div>
        <p className="text-xs text-gray-500 mt-1">{caption}</p>
      </CardContent>
    </Card>
  );
}

const STATUS_STYLES = {
  ok: { box: "bg-brand-light/50", icon: Activity, iconColor: "text-brand" },
  slow: { box: "bg-amber-50", icon: AlertTriangle, iconColor: "text-amber-600" },
  down: { box: "bg-red-50", icon: XCircle, iconColor: "text-red-600" },
} as const;

/**
 * Fila "Sistema operativo" del panel del superadmin: muestra el resultado del
 * chequeo real de la API y la base de datos, y permite repetirlo.
 */
function SystemStatusRow({
  status,
  checking,
  onRecheck,
}: {
  status: SystemStatus | null;
  checking: boolean;
  onRecheck: () => void;
}) {
  const style = STATUS_STYLES[status?.level ?? "ok"];
  const Icon = style.icon;
  const checkedAt = status
    ? new Date(status.checkedAt).toLocaleTimeString("es-CO", {
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <div
      className={`flex items-center justify-between gap-2 p-2 md:p-3 rounded-lg ${style.box}`}
      aria-live="polite"
    >
      <div className="flex min-w-0 items-center gap-2 md:gap-3">
        <Icon className={`h-4 w-4 md:h-5 md:w-5 flex-shrink-0 ${style.iconColor}`} />
        <div className="min-w-0">
          <p className="font-medium text-xs md:text-sm">
            {status ? status.title : "Revisando el sistema…"}
          </p>
          <p className="text-xs text-gray-500">
            {status
              ? `${status.detail} Revisado a las ${checkedAt}`
              : "API y base de datos"}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRecheck}
        disabled={checking}
        aria-label="Revisar de nuevo"
        title="Revisar de nuevo"
        className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-white/60 disabled:opacity-60"
      >
        <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
      </button>
    </div>
  );
}
