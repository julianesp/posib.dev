"use client";

import { useState, useEffect } from "react";
import { useUser, useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAllUserProfiles } from "@/lib/cloudflare-api";
import { UserProfile } from "@/lib/types";
import PosReviewsModerator from "@/components/dashboard/PosReviewsModerator";
import BusinessTypePricesEditor from "@/components/dashboard/BusinessTypePricesEditor";
import {
  Store,
  Users,
  DollarSign,
  TrendingUp,
  Search,
  CheckCircle,
  XCircle,
  Clock,
  Shield,
  Calendar,
  Activity,
  ArrowUpRight,
  Plus,
  Filter,
  Info,
  ShoppingCart,
  Globe,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface StoreStats {
  storeId: string;
  storeName: string;
  storeEmail: string;
  subscriptionStatus: string;
  stats: {
    productsCount: number;
    salesCount: number;
    salesTotal: number;
    customersCount: number;
    lastSaleDate: string | null;
    isActive: boolean;
    // Tienda online (opcionales: pueden faltar si el Worker aún no está desplegado)
    webOrdersReceived?: number;
    webOrdersCount?: number;
    webOrdersTotal?: number;
    lastWebOrderDate?: string | null;
    storeEnabled?: boolean;
    hasStoreAddon?: boolean;
    hasStoreSlug?: boolean;
    usesStorefront?: boolean;
    error?: string;
  };
}

export default function SuperAdminPage() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const router = useRouter();
  const [stores, setStores] = useState<UserProfile[]>([]);
  const [storeStats, setStoreStats] = useState<StoreStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentUserProfile, setCurrentUserProfile] =
    useState<UserProfile | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [usageFilter, setUsageFilter] = useState<string>("all"); // 'all', 'active', 'inactive'
  const [extendTrialDialog, setExtendTrialDialog] = useState<{
    open: boolean;
    store: UserProfile | null;
    days: string;
  }>({ open: false, store: null, days: "15" });
  const [detailsDialog, setDetailsDialog] = useState<{
    open: boolean;
    store: UserProfile | null;
  }>({ open: false, store: null });

  useEffect(() => {
    fetchData();
  }, [user]);

  // ?estado=trial (desde "Estado del Sistema" en el inicio): abre la lista
  // ya filtrada por ese estado y baja hasta ella cuando termina de cargar.
  const [statusFromUrl, setStatusFromUrl] = useState(false);
  useEffect(() => {
    const estado = new URLSearchParams(window.location.search).get("estado");
    if (estado && ["trial", "active", "expired", "canceled"].includes(estado)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatusFilter(estado);
      setStatusFromUrl(true);
    }
  }, []);
  useEffect(() => {
    if (!loading && statusFromUrl) {
      document
        .getElementById("stores-table")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatusFromUrl(false);
    }
  }, [loading, statusFromUrl]);

  const fetchData = async () => {
    if (!user) return;

    try {
      setLoading(true);

      // Superadmin necesita ver TODOS los perfiles sin filtro de tenant.
      // Guardamos y limpiamos el selected_tenant_id temporalmente para que
      // fetchAPI no envíe X-Tenant-ID y el worker retorne todos los perfiles.
      const savedTenantId =
        typeof window !== "undefined"
          ? localStorage.getItem("selected_tenant_id")
          : null;
      if (savedTenantId) localStorage.removeItem("selected_tenant_id");

      let allProfiles: UserProfile[] = [];
      try {
        allProfiles = await getAllUserProfiles(getToken);
      } finally {
        if (savedTenantId)
          localStorage.setItem("selected_tenant_id", savedTenantId);
      }

      const userEmail = user.emailAddresses[0]?.emailAddress || "";

      // Obtener perfil del usuario actual — busca por clerk_user_id primero,
      // luego por email como fallback para el admin
      const myProfile =
        allProfiles.find((p) => p.clerk_user_id === user.id) ||
        allProfiles.find((p) => p.email === userEmail) ||
        null;
      setCurrentUserProfile(myProfile);

      // Superadmin solo por el flag de la BD, nunca por el email.
      const isSuperAdmin = !!myProfile?.is_superadmin;
      if (!isSuperAdmin) {
        toast.error("No tienes permisos para acceder a esta página");
        return;
      }

      // Filtrar tiendas (excluir super admins)
      const storesData = allProfiles.filter((p) => !p.is_superadmin);
      storesData.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      setStores(storesData);

      // Obtener estadísticas de uso de las tiendas
      try {
        const token = await getToken();
        const statsResponse = await fetch("/api/admin/store-stats", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (statsResponse.ok) {
          const statsData = await statsResponse.json();
          if (statsData.success) {
            setStoreStats(statsData.data);
          }
        }
      } catch (error) {
        console.error("Error fetching store stats:", error);
        // No mostrar error al usuario, las estadísticas son opcionales
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      toast.error("Error al cargar datos");
    } finally {
      setLoading(false);
    }
  };

  // Al activar a mano (pagó por Nequi u otro medio fuera de ePayco) hay que
  // guardar también cuándo pagó y cuándo vence, o el panel queda sin fechas y
  // la cuenta nunca vence. Si aún le quedaba tiempo pagado, se respeta.
  const activationUpdates = (
    newStatus: string,
    store?: { next_billing_date?: string | null; plan_id?: string | null },
  ): Record<string, string> => {
    if (newStatus !== "active") return { subscription_status: newStatus };
    const now = new Date();
    const stillPaid =
      store?.next_billing_date && new Date(store.next_billing_date) > now;
    if (stillPaid) return { subscription_status: "active" };
    const next = new Date(now);
    next.setMonth(next.getMonth() + 1);
    return {
      subscription_status: "active",
      last_payment_date: now.toISOString(),
      next_billing_date: next.toISOString(),
      ...(store?.plan_id ? {} : { plan_id: "plan-abarrotes-monthly" }),
    };
  };

  const handleToggleStatus = async (storeId: string, currentStatus: string) => {
    // No permitir cambiar el estado si está en trial
    if (currentStatus === "trial") {
      toast.error(
        "No puedes cambiar el estado de una cuenta en período de prueba. Espera a que expire o se convierta.",
      );
      return;
    }

    const newStatus = currentStatus === "active" ? "expired" : "active";

    try {
      const token = await getToken();

      const response = await fetch("/api/admin/update-user-profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: storeId,
          updates: activationUpdates(newStatus, stores.find((s) => s.id === storeId)),
        }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Error al actualizar estado");
      }

      toast.success(
        `Tienda ${
          newStatus === "active" ? "activada" : "suspendida"
        } correctamente`,
      );
      fetchData();
    } catch (error) {
      console.error("Error updating store status:", error);
      toast.error(error instanceof Error ? error.message : "Error al actualizar estado de la tienda");
    }
  };

  const handleExtendTrial = async () => {
    if (!extendTrialDialog.store) return;

    const days = parseInt(extendTrialDialog.days);
    if (isNaN(days) || days < 1) {
      toast.error("Por favor ingresa un número válido de días");
      return;
    }

    try {
      const token = await getToken();
      const response = await fetch("/api/admin/extend-trial", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userProfileId: extendTrialDialog.store.id,
          days,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Error al extender período de prueba");
      }

      toast.success(
        data.message || `Período de prueba extendido por ${days} días`,
      );
      setExtendTrialDialog({ open: false, store: null, days: "15" });
      fetchData();
    } catch (error) {
      console.error("Error extending trial:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Error al extender período de prueba",
      );
    }
  };

  const getDaysRemaining = (store: UserProfile): number | null => {
    if (store.subscription_status !== "trial" || !store.trial_end_date) {
      return null;
    }

    const now = new Date();
    const trialEnd = new Date(store.trial_end_date);
    const nowMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const trialEndMidnight = new Date(
      trialEnd.getFullYear(),
      trialEnd.getMonth(),
      trialEnd.getDate(),
    );

    const daysLeft = Math.ceil(
      (trialEndMidnight.getTime() - nowMidnight.getTime()) /
        (1000 * 60 * 60 * 24),
    );

    return Math.max(0, daysLeft);
  };

  const getDaysRemainingForActive = (store: UserProfile): number | null => {
    // Para usuarios activos con trial_end_date, mostrar días restantes hasta que termine la prueba
    if (
      store.subscription_status === "active" &&
      store.trial_end_date
    ) {
      const now = new Date();
      const trialEnd = new Date(store.trial_end_date);
      const nowMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      );
      const trialEndMidnight = new Date(
        trialEnd.getFullYear(),
        trialEnd.getMonth(),
        trialEnd.getDate(),
      );

      const daysLeft = Math.ceil(
        (trialEndMidnight.getTime() - nowMidnight.getTime()) /
          (1000 * 60 * 60 * 24),
      );

      return Math.max(0, daysLeft);
    }

    return null;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-black">Cargando panel de administración...</p>
      </div>
    );
  }

  const isSuperAdmin = !!currentUserProfile?.is_superadmin;

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center h-64">
        <Card className="max-w-md">
          <CardContent className="pt-6 text-center">
            <Shield className="h-12 w-12 mx-auto text-red-500 mb-4" />
            <h2 className="text-xl font-bold mb-2">Acceso Denegado</h2>
            <p className="text-black">
              No tienes permisos para acceder a esta página.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredStores = stores.filter((store) => {
    // Filtro por búsqueda
    const matchesSearch =
      store.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      store.email.toLowerCase().includes(searchTerm.toLowerCase());

    // Filtro por estado
    const matchesStatus =
      statusFilter === "all" || store.subscription_status === statusFilter;

    // Filtro por uso
    let matchesUsage = true;
    if (usageFilter !== "all") {
      const stats = storeStats.find((s) => s.storeId === store.id);
      if (usageFilter === "active") {
        matchesUsage = stats?.stats.isActive || false;
      } else if (usageFilter === "inactive") {
        matchesUsage = !(stats?.stats.isActive || false);
      }
    }

    return matchesSearch && matchesStatus && matchesUsage;
  });

  // Estadísticas
  const totalStores = stores.length;
  const activeStores = stores.filter(
    (s) => s.subscription_status === "active",
  ).length;
  const trialStores = stores.filter(
    (s) => s.subscription_status === "trial",
  ).length;
  const expiredStores = stores.filter(
    (s) => s.subscription_status === "expired",
  ).length;
  const totalRevenue =
    stores.filter((s) => s.subscription_status === "active").length * 50000;

  // Nuevas tiendas hoy
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const newStoresToday = stores.filter(
    (s) => new Date(s.created_at) >= today,
  ).length;

  // Tasa de conversión (trial a activo)
  const totalWithTrial = stores.filter(
    (s) =>
      s.subscription_status === "trial" ||
      s.subscription_status === "active" ||
      s.subscription_status === "expired",
  ).length;
  const conversionRate =
    totalWithTrial > 0
      ? ((activeStores / totalWithTrial) * 100).toFixed(1)
      : "0.0";

  // Estadísticas de uso
  const storesUsingPOS = storeStats.filter((s) => s.stats.isActive).length;
  const storesNotUsing = totalStores - storesUsingPOS;
  const totalSalesAllStores = storeStats.reduce(
    (sum, s) => sum + s.stats.salesCount,
    0,
  );
  const totalRevenueAllStores = storeStats.reduce(
    (sum, s) => sum + s.stats.salesTotal,
    0,
  );

  // --- Métricas de la Tienda Online ---
  // Tiendas que activaron la tienda (enabled + tienen slug configurado).
  const storesWithStorefrontEnabled = storeStats.filter(
    (s) => s.stats.storeEnabled && s.stats.hasStoreSlug,
  ).length;
  // Tiendas que la usan de verdad: recibieron ≥1 pedido web completado.
  const storesUsingStorefront = storeStats.filter(
    (s) => s.stats.usesStorefront,
  ).length;
  // Tiendas que recibieron algún pedido web (aunque no lo hayan completado).
  const storesReceivedWebOrders = storeStats.filter(
    (s) => (s.stats.webOrdersReceived ?? 0) > 0,
  ).length;
  // Add-on de tienda pagado: ingreso directo atribuible a la feature.
  const storesPayingStoreAddon = storeStats.filter(
    (s) => s.stats.hasStoreAddon,
  ).length;
  const totalWebOrdersReceived = storeStats.reduce(
    (sum, s) => sum + (s.stats.webOrdersReceived ?? 0),
    0,
  );
  const totalWebOrdersCompleted = storeStats.reduce(
    (sum, s) => sum + (s.stats.webOrdersCount ?? 0),
    0,
  );
  const totalWebRevenue = storeStats.reduce(
    (sum, s) => sum + (s.stats.webOrdersTotal ?? 0),
    0,
  );
  // % de tiendas que, habiendo activado la tienda, realmente venden por ahí.
  const storefrontUsageRate =
    storesWithStorefrontEnabled > 0
      ? (storesUsingStorefront / storesWithStorefrontEnabled) * 100
      : 0;
  // Veredicto automático simple para responder "¿valió la pena la tienda?".
  const storefrontVerdict = (() => {
    if (storesWithStorefrontEnabled === 0) {
      return {
        tone: "neutral" as const,
        title: "Aún nadie ha activado la tienda online",
        detail:
          "No hay datos suficientes para evaluarla. Considera promocionarla entre tus tiendas activas.",
      };
    }
    if (storesUsingStorefront === 0) {
      return {
        tone: "bad" as const,
        title: "La tienda se activa pero no se vende por ella",
        detail: `${storesWithStorefrontEnabled} tienda(s) la activaron pero ninguna ha completado un pedido web. Revisa fricción en el flujo de compra o de pago.`,
      };
    }
    if (storefrontUsageRate >= 40) {
      return {
        tone: "good" as const,
        title: "La tienda online está funcionando",
        detail: `${storefrontUsageRate.toFixed(0)}% de las tiendas que la activaron ya venden por ella (${totalWebOrdersCompleted} pedidos, ${formatCurrency(totalWebRevenue)}).`,
      };
    }
    return {
      tone: "warn" as const,
      title: "Adopción parcial de la tienda online",
      detail: `Solo ${storefrontUsageRate.toFixed(0)}% de quienes la activaron venden por ella. Hay interés (${totalWebOrdersReceived} pedidos recibidos) pero baja conversión a venta completada.`,
    };
  })();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Shield className="h-8 w-8 text-brand" />
        <div>
          <h1 className="text-3xl font-bold">Panel de control del SaaS</h1>
          <p className="text-black">Vista general del negocio multi-tenant</p>
        </div>
      </div>

      {/* Precios de planes por tipo de negocio */}
      <BusinessTypePricesEditor />

      {/* Moderación de reseñas del sistema POS */}
      <PosReviewsModerator />

      {/* Estadísticas Principales - CLICABLES */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Total Tiendas - Clickeable */}
        <Card
          className="cursor-pointer hover:shadow-lg transition-shadow group"
          onClick={() => {
            // Scroll a la tabla de tiendas
            document
              .getElementById("stores-table")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Tiendas</CardTitle>
            <Store className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalStores}</div>
            <p className="text-xs text-black mt-1">Registradas en el sistema</p>
            <div className="flex items-center mt-2 text-xs text-brand group-hover:text-brand">
              <span>Ver todas</span>
              <ArrowUpRight className="h-3 w-3 ml-1" />
            </div>
          </CardContent>
        </Card>

        {/* Tiendas Activas - Clickeable */}
        <Card
          className="cursor-pointer hover:shadow-lg transition-shadow group"
          onClick={() => {
            setSearchTerm(""); // Reset search
            setTimeout(() => {
              // Filtrar por activas sería mejor tener un estado, por ahora scroll
              document
                .getElementById("stores-table")
                ?.scrollIntoView({ behavior: "smooth" });
            }, 100);
          }}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Tiendas Activas
            </CardTitle>
            <CheckCircle className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {activeStores}
            </div>
            <p className="text-xs text-black mt-1">Suscripciones pagando</p>
            <div className="flex items-center mt-2 text-xs text-green-600 group-hover:text-green-700">
              <span>Ver detalles</span>
              <ArrowUpRight className="h-3 w-3 ml-1" />
            </div>
          </CardContent>
        </Card>

        {/* Ingresos Mensuales */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Ingresos Mensuales
            </CardTitle>
            <DollarSign className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-brand">
              {formatCurrency(totalRevenue)}
            </div>
            <p className="text-xs text-black mt-1">Recurrentes</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <TrendingUp className="h-3 w-3 mr-1 text-green-500" />
              <span className="text-green-600">MRR activo</span>
            </div>
          </CardContent>
        </Card>

        {/* Tasa de Conversión */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Tasa de Conversión
            </CardTitle>
            <Activity className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">
              {conversionRate}%
            </div>
            <p className="text-xs text-black mt-1">Trial → Activo</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <span>De {totalWithTrial} tiendas</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Métricas de Uso del POS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Tiendas Usando POS */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Usando el POS</CardTitle>
            <Activity className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {storesUsingPOS}
            </div>
            <p className="text-xs text-black mt-1">Tiendas con actividad</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <span className="text-green-600">
                {totalStores > 0
                  ? ((storesUsingPOS / totalStores) * 100).toFixed(1)
                  : 0}
                % del total
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Tiendas Sin Usar */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Sin Actividad</CardTitle>
            <XCircle className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {storesNotUsing}
            </div>
            <p className="text-xs text-black mt-1">No han usado el POS</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <span className="text-orange-600">Requieren seguimiento</span>
            </div>
          </CardContent>
        </Card>

        {/* Total Ventas del Sistema */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Ventas Totales
            </CardTitle>
            <ShoppingCart className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-brand">
              {totalSalesAllStores}
            </div>
            <p className="text-xs text-black mt-1">Todas las tiendas</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <span className="text-brand">
                {formatCurrency(totalRevenueAllStores)}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Tasa de Adopción */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Tasa de Adopción
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">
              {totalStores > 0
                ? ((storesUsingPOS / totalStores) * 100).toFixed(1)
                : 0}
              %
            </div>
            <p className="text-xs text-black mt-1">Tiendas activas</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <span className="text-purple-600">
                De {totalStores} registradas
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ¿Vale la pena la Tienda Online? */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="h-6 w-6 text-brand" />
          <h2 className="text-xl font-bold">Uso de la Tienda Online</h2>
          <span className="text-sm text-gray-500">
            ¿Valió la pena implementarla?
          </span>
        </div>

        {/* Veredicto automático */}
        <Card
          className={
            storefrontVerdict.tone === "good"
              ? "border-green-300 bg-green-50"
              : storefrontVerdict.tone === "warn"
                ? "border-yellow-300 bg-yellow-50"
                : storefrontVerdict.tone === "bad"
                  ? "border-red-300 bg-red-50"
                  : "border-gray-300 bg-gray-50"
          }
        >
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              {storefrontVerdict.tone === "good" ? (
                <CheckCircle className="h-6 w-6 text-green-600 shrink-0 mt-0.5" />
              ) : storefrontVerdict.tone === "bad" ? (
                <XCircle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <Info className="h-6 w-6 text-yellow-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p
                  className={`font-semibold ${
                    storefrontVerdict.tone === "good"
                      ? "text-green-900"
                      : storefrontVerdict.tone === "warn"
                        ? "text-yellow-900"
                        : storefrontVerdict.tone === "bad"
                          ? "text-red-900"
                          : "text-gray-900"
                  }`}
                >
                  {storefrontVerdict.title}
                </p>
                <p className="text-sm text-gray-700 mt-1">
                  {storefrontVerdict.detail}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Tiendas que activaron la tienda online */}
          <Card className="hover:shadow-lg transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Tienda Activada
              </CardTitle>
              <Globe className="h-4 w-4 text-brand" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand">
                {storesWithStorefrontEnabled}
              </div>
              <p className="text-xs text-black mt-1">
                Tiendas con storefront habilitado
              </p>
              <div className="flex items-center mt-2 text-xs text-gray-600">
                <span>
                  {totalStores > 0
                    ? (
                        (storesWithStorefrontEnabled / totalStores) *
                        100
                      ).toFixed(0)
                    : 0}
                  % del total
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Tiendas que venden por la tienda */}
          <Card className="hover:shadow-lg transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Venden por la Tienda
              </CardTitle>
              <TrendingUp className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {storesUsingStorefront}
              </div>
              <p className="text-xs text-black mt-1">
                Con pedidos web completados
              </p>
              <div className="flex items-center mt-2 text-xs text-gray-600">
                <span className="text-green-600">
                  {storefrontUsageRate.toFixed(0)}% de las que la activaron
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Pedidos web */}
          <Card className="hover:shadow-lg transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pedidos Web</CardTitle>
              <Package className="h-4 w-4 text-brand" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand">
                {totalWebOrdersCompleted}
              </div>
              <p className="text-xs text-black mt-1">
                Completados · {formatCurrency(totalWebRevenue)}
              </p>
              <div className="flex items-center mt-2 text-xs text-gray-600">
                <span>
                  {totalWebOrdersReceived} recibidos en total
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Add-on de tienda pagado */}
          <Card className="hover:shadow-lg transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Add-on Pagado
              </CardTitle>
              <DollarSign className="h-4 w-4 text-purple-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-purple-600">
                {storesPayingStoreAddon}
              </div>
              <p className="text-xs text-black mt-1">
                Tiendas pagando el add-on
              </p>
              <div className="flex items-center mt-2 text-xs text-gray-600">
                <span className="text-purple-600">Ingreso por la feature</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Métricas Secundarias */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* En Periodo de Prueba */}
        <Card
          className="cursor-pointer hover:shadow-lg transition-shadow group"
          onClick={() => {
            document
              .getElementById("stores-table")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              En Período de Prueba
            </CardTitle>
            <Clock className="h-4 w-4 text-yellow-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">
              {trialStores}
            </div>
            <p className="text-xs text-black mt-1">Potenciales clientes</p>
            <div className="flex items-center mt-2 text-xs text-yellow-600 group-hover:text-yellow-700">
              <span>Enviar seguimiento</span>
              <ArrowUpRight className="h-3 w-3 ml-1" />
            </div>
          </CardContent>
        </Card>

        {/* Nuevas Hoy */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Nuevas Hoy</CardTitle>
            <Calendar className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-brand">
              {newStoresToday}
            </div>
            <p className="text-xs text-black mt-1">Registros hoy</p>
            <div className="flex items-center mt-2 text-xs text-gray-600">
              <span className="text-brand">Activo</span>
            </div>
          </CardContent>
        </Card>

        {/* Suscripciones Expiradas */}
        <Card className="cursor-pointer hover:shadow-lg transition-shadow group">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Suscripciones Expiradas
            </CardTitle>
            <XCircle className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {expiredStores}
            </div>
            <p className="text-xs text-black mt-1">Requieren atención</p>
            <div className="flex items-center mt-2 text-xs text-red-600 group-hover:text-red-700">
              <span>Ver y reactivar</span>
              <ArrowUpRight className="h-3 w-3 ml-1" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Accesos Rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Accesos Rápidos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push("/dashboard/superadmin/stores")}
            >
              <Store className="h-4 w-4 mr-2" />
              Gestión de Tiendas
              <span className="ml-auto text-xs text-black">
                Ver y administrar todas las tiendas
              </span>
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push("/dashboard/superadmin/users")}
            >
              <Users className="h-4 w-4 mr-2" />
              Usuarios del Sistema
              <span className="ml-auto text-xs text-black">
                Gestionar usuarios y roles
              </span>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Estado del Sistema</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg border border-green-200">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-green-600" />
                <span className="font-medium text-green-900">
                  Sistema Operativo
                </span>
              </div>
              <span className="text-xs text-green-600">
                Todos los servicios funcionando
              </span>
            </div>

            {trialStores > 0 && (
              <div className="flex items-center justify-between p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-yellow-600" />
                  <span className="font-medium text-yellow-900">
                    {trialStores} tiendas en trial
                  </span>
                </div>
                <span className="text-xs text-yellow-600">
                  Enviar seguimiento para conversión
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Buscador y Filtros */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Buscar tienda por nombre o email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[180px]">
                  <Filter className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Filtrar por estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  <SelectItem value="trial">En prueba</SelectItem>
                  <SelectItem value="active">Activas</SelectItem>
                  <SelectItem value="expired">Expiradas</SelectItem>
                  <SelectItem value="canceled">Canceladas</SelectItem>
                </SelectContent>
              </Select>
              <Select value={usageFilter} onValueChange={setUsageFilter}>
                <SelectTrigger className="w-[180px]">
                  <Activity className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Filtrar por uso" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="active">Usando POS</SelectItem>
                  <SelectItem value="inactive">Sin actividad</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista de tiendas */}
      <Card id="stores-table">
        <CardHeader>
          <CardTitle>Tiendas Registradas ({filteredStores.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {filteredStores.length === 0 ? (
            <div className="text-center py-12">
              <Store className="mx-auto h-12 w-12 text-gray-400" />
              <p className="mt-4 text-black">No hay tiendas registradas</p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full">
                <thead className="sticky top-0 z-10 bg-white shadow-sm">
                  <tr className="border-b">
                    <th className="text-left p-4 font-medium bg-white">Tienda</th>
                    <th className="text-left p-4 font-medium bg-white">Email</th>
                    <th className="text-left p-4 font-medium bg-white">Estado</th>
                    <th className="text-left p-4 font-medium bg-white">Facturación</th>
                    <th className="text-left p-4 font-medium bg-white">Días</th>
                    <th className="text-center p-4 font-medium bg-white">Productos</th>
                    <th className="text-center p-4 font-medium bg-white">Ventas</th>
                    <th className="text-center p-4 font-medium bg-white">Pedidos Web</th>
                    <th className="text-center p-4 font-medium bg-white">Clientes</th>
                    <th className="text-left p-4 font-medium bg-white">Última Venta</th>
                    <th className="text-right p-4 font-medium bg-white">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStores.map((store) => {
                    const createdDate = new Date(
                      store.created_at,
                    ).toLocaleDateString("es-CO");
                    const statusConfig = {
                      active: {
                        label: "Activa",
                        color: "bg-green-100 text-green-800",
                      },
                      trial: {
                        label: "Prueba",
                        color: "bg-yellow-100 text-yellow-800",
                      },
                      expired: {
                        label: "Expirada",
                        color: "bg-red-100 text-red-800",
                      },
                      canceled: {
                        label: "Cancelada",
                        color: "bg-gray-100 text-gray-800",
                      },
                    };

                    const status = statusConfig[store.subscription_status];
                    const daysRemaining = getDaysRemaining(store);
                    const daysRemainingActive = getDaysRemainingForActive(store);
                    const stats = storeStats.find(
                      (s) => s.storeId === store.id,
                    );

                    return (
                      <tr key={store.id} className="border-b hover:bg-gray-50">
                        <td className="p-4">
                          <div className="font-medium">
                            {store.full_name || "Sin nombre"}
                          </div>
                          <div className="text-sm text-black">{store.role}</div>
                        </td>
                        <td className="p-4 text-sm">{store.email}</td>
                        <td className="p-4">
                          <span
                            className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${status.color}`}
                          >
                            {status.label}
                          </span>
                        </td>

                        {/* Columna de Facturación */}
                        <td className="p-4 text-sm min-w-[160px]">
                          {store.subscription_status === "active" ? (
                            <div className="space-y-1">
                              {store.last_payment_date ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-gray-400 text-xs">Pagó:</span>
                                  <span className="text-green-700 font-medium text-xs">
                                    {new Date(store.last_payment_date).toLocaleDateString("es-CO", {
                                      day: "2-digit",
                                      month: "short",
                                      year: "numeric",
                                    })}
                                  </span>
                                </div>
                              ) : null}
                              {store.next_billing_date ? (
                                <>
                                  <div className="flex items-center gap-1">
                                    <span className="text-gray-400 text-xs">Vence:</span>
                                    <span className="text-brand font-medium text-xs">
                                      {new Date(store.next_billing_date).toLocaleDateString("es-CO", {
                                        day: "2-digit",
                                        month: "short",
                                        year: "numeric",
                                      })}
                                    </span>
                                  </div>
                                  {(() => {
                                    const today = new Date();
                                    const billing = new Date(store.next_billing_date!);
                                    const daysLeft = Math.ceil(
                                      (billing.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
                                    );
                                    const color =
                                      daysLeft <= 3
                                        ? "text-red-600 bg-red-50"
                                        : daysLeft <= 7
                                        ? "text-yellow-700 bg-yellow-50"
                                        : "text-brand bg-brand-light/50";
                                    return (
                                      <div className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${color}`}>
                                        {daysLeft > 0
                                          ? `${daysLeft} días restantes`
                                          : "Vencido"}
                                      </div>
                                    );
                                  })()}
                                </>
                              ) : null}
                              {!store.last_payment_date && !store.next_billing_date && (
                                <span className="text-gray-400 text-xs">Sin info de pago</span>
                              )}
                            </div>
                          ) : store.subscription_status === "trial" && store.trial_end_date ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                <span className="text-gray-400 text-xs">Trial hasta:</span>
                                <span className="text-yellow-700 font-medium text-xs">
                                  {new Date(store.trial_end_date).toLocaleDateString("es-CO", {
                                    day: "2-digit",
                                    month: "short",
                                  })}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-gray-400 text-xs">-</span>
                          )}
                        </td>

                        <td className="p-4 text-sm">
                          {daysRemaining !== null ? (
                            <span
                              className={`font-medium ${
                                daysRemaining <= 3
                                  ? "text-red-600"
                                  : daysRemaining <= 7
                                    ? "text-yellow-600"
                                    : "text-green-600"
                              }`}
                            >
                              {daysRemaining} días
                            </span>
                          ) : daysRemainingActive !== null ? (
                            <span
                              className={`font-medium ${
                                daysRemainingActive <= 3
                                  ? "text-red-600"
                                  : daysRemainingActive <= 7
                                    ? "text-yellow-600"
                                    : "text-brand"
                              }`}
                            >
                              {daysRemainingActive} días
                            </span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="p-4 text-sm text-center">
                          {stats ? (
                            <span
                              className={
                                stats.stats.productsCount > 0
                                  ? "font-medium text-brand"
                                  : "text-gray-400"
                              }
                            >
                              {stats.stats.productsCount}
                            </span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="p-4 text-sm text-center">
                          {stats ? (
                            <span
                              className={
                                stats.stats.salesCount > 0
                                  ? "font-medium text-green-600"
                                  : "text-gray-400"
                              }
                            >
                              {stats.stats.salesCount}
                            </span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="p-4 text-sm text-center">
                          {stats ? (
                            (stats.stats.webOrdersReceived ?? 0) > 0 ? (
                              <div className="flex flex-col items-center leading-tight">
                                <span className="font-medium text-green-600">
                                  {stats.stats.webOrdersCount ?? 0}
                                </span>
                                <span className="text-[10px] text-gray-400">
                                  {stats.stats.webOrdersReceived} recibidos
                                </span>
                              </div>
                            ) : stats.stats.storeEnabled &&
                              stats.stats.hasStoreSlug ? (
                              <span
                                className="text-xs text-yellow-600"
                                title="Tienda activada pero sin pedidos web"
                              >
                                Activada
                              </span>
                            ) : (
                              <span
                                className="text-gray-300"
                                title="Sin tienda online"
                              >
                                —
                              </span>
                            )
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="p-4 text-sm text-center">
                          {stats ? (
                            <span
                              className={
                                stats.stats.customersCount > 0
                                  ? "font-medium text-purple-600"
                                  : "text-gray-400"
                              }
                            >
                              {stats.stats.customersCount}
                            </span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="p-4 text-sm">
                          {stats?.stats.lastSaleDate ? (
                            <span className="text-gray-600">
                              {new Date(
                                stats.stats.lastSaleDate,
                              ).toLocaleDateString("es-CO", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          ) : (
                            <span className="text-gray-400">Sin ventas</span>
                          )}
                        </td>
                        <td className="p-4">
                          <div className="flex gap-2 justify-end flex-wrap">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setDetailsDialog({ open: true, store })
                              }
                              title="Ver detalles"
                            >
                              <Info className="h-4 w-4" />
                            </Button>
                            {store.subscription_status === "trial" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setExtendTrialDialog({
                                    open: true,
                                    store,
                                    days: "15",
                                  })
                                }
                                title="Extender período de prueba"
                              >
                                <Plus className="h-4 w-4 mr-1" />
                                Extender
                              </Button>
                            )}
                            {store.subscription_status !== "trial" && (
                              <Button
                                size="sm"
                                variant={
                                  store.subscription_status === "active"
                                    ? "outline"
                                    : "default"
                                }
                                onClick={() =>
                                  handleToggleStatus(
                                    store.id,
                                    store.subscription_status,
                                  )
                                }
                              >
                                {store.subscription_status === "active" ? (
                                  <>
                                    <XCircle className="h-4 w-4 mr-1" />
                                    Suspender
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle className="h-4 w-4 mr-1" />
                                    Activar
                                  </>
                                )}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Diálogo para extender trial */}
      <Dialog
        open={extendTrialDialog.open}
        onOpenChange={(open) =>
          setExtendTrialDialog({ ...extendTrialDialog, open })
        }
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Extender Período de Prueba</DialogTitle>
            <DialogDescription>
              Extender el período de prueba para{" "}
              {extendTrialDialog.store?.full_name ||
                extendTrialDialog.store?.email}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-black">
                Días a agregar
              </label>
              <Input
                className="text-gray-500"
                type="number"
                inputMode="numeric"
                min="1"
                max="365"
                value={extendTrialDialog.days}
                onChange={(e) =>
                  setExtendTrialDialog({
                    ...extendTrialDialog,
                    days: e.target.value,
                  })
                }
                placeholder="Número de días"
              />
              <p className="text-xs text-black">
                Puedes agregar entre 1 y 365 días al período de prueba actual
              </p>
            </div>
            {extendTrialDialog.store && (
              <div className="bg-brand-light/50 border border-brand/40 rounded-lg p-3 space-y-1">
                <div className="text-sm">
                  <span className="font-medium text-gray-500">
                    Estado actual:
                  </span>{" "}
                  {extendTrialDialog.store.subscription_status === "trial"
                    ? "En prueba"
                    : "No activo"}
                </div>
                {extendTrialDialog.store.trial_end_date && (
                  <div className="text-sm">
                    <span className="font-medium text-gray-500">Vence:</span>{" "}
                    {new Date(
                      extendTrialDialog.store.trial_end_date,
                    ).toLocaleDateString("es-CO")}
                  </div>
                )}
                <div className="text-sm">
                  <span className="font-medium text-gray-500">
                    Días restantes actuales:
                  </span>{" "}
                  {getDaysRemaining(extendTrialDialog.store) ?? 0} días
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setExtendTrialDialog({ open: false, store: null, days: "15" })
              }
              className="text-black border border-gray-700"
            >
              Cancelar
            </Button>
            <Button onClick={handleExtendTrial}>Extender Trial</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de detalles de cuenta */}
      <Dialog
        open={detailsDialog.open}
        onOpenChange={(open) => setDetailsDialog({ ...detailsDialog, open })}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detalles de la Cuenta</DialogTitle>
            <DialogDescription>
              Información completa de{" "}
              {detailsDialog.store?.full_name || detailsDialog.store?.email}
            </DialogDescription>
          </DialogHeader>
          {detailsDialog.store && (
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-black">
                    Nombre completo
                  </p>
                  <p className="text-sm">
                    {detailsDialog.store.full_name || "No especificado"}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-black">Email</p>
                  <p className="text-sm">{detailsDialog.store.email}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-black">Teléfono</p>
                  <p className="text-sm">
                    {detailsDialog.store.phone || "No especificado"}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-black">Rol</p>
                  <p className="text-sm capitalize">
                    {detailsDialog.store.role}
                  </p>
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">Información de Suscripción</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-black">Estado</p>
                    <p className="text-sm capitalize">
                      {detailsDialog.store.subscription_status}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-black">Plan</p>
                    <p className="text-sm">
                      {detailsDialog.store.plan_id || "Sin plan"}
                    </p>
                  </div>
                  {detailsDialog.store.trial_start_date && (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-black">
                        Inicio de prueba
                      </p>
                      <p className="text-sm">
                        {new Date(
                          detailsDialog.store.trial_start_date,
                        ).toLocaleDateString("es-CO")}
                      </p>
                    </div>
                  )}
                  {detailsDialog.store.trial_end_date && (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-black">
                        Fin de prueba
                      </p>
                      <p className="text-sm">
                        {new Date(
                          detailsDialog.store.trial_end_date,
                        ).toLocaleDateString("es-CO")}
                      </p>
                    </div>
                  )}
                  {detailsDialog.store.last_payment_date && (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-black">
                        Último pago
                      </p>
                      <p className="text-sm">
                        {new Date(
                          detailsDialog.store.last_payment_date,
                        ).toLocaleDateString("es-CO")}
                      </p>
                    </div>
                  )}
                  {detailsDialog.store.next_billing_date && (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-black">
                        Próximo cobro
                      </p>
                      <p className="text-sm">
                        {new Date(
                          detailsDialog.store.next_billing_date,
                        ).toLocaleDateString("es-CO")}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">Fechas</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-black">Registro</p>
                    <p className="text-sm">
                      {new Date(detailsDialog.store.created_at).toLocaleString(
                        "es-CO",
                      )}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-black">
                      Última actualización
                    </p>
                    <p className="text-sm">
                      {new Date(detailsDialog.store.updated_at).toLocaleString(
                        "es-CO",
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">Configuraciones</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-black">
                      Add-on de IA
                    </p>
                    <p className="text-sm">
                      {detailsDialog.store.has_ai_addon ? "Activo" : "Inactivo"}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-black">
                      Reportes automáticos
                    </p>
                    <p className="text-sm">
                      {detailsDialog.store.auto_reports_enabled
                        ? "Activados"
                        : "Desactivados"}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDetailsDialog({ open: false, store: null })}
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
