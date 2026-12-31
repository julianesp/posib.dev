"use client";

import { ayudaHtml } from "@/lib/ayuda/ayuda";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth, useUser } from "@clerk/nextjs";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  Receipt,
  Eye,
  Download,
  FileSpreadsheet,
  Brain,
  FileText,
  Printer,
  Trash2,
  Upload,
  FileBarChart,
  Wallet,
  Search,
  X,
  ChevronDown,
  Ban,
  Filter,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getProducts,
  getCustomers,
  getSales,
  getAllUserProfiles,
  getUserProfile,
  deleteSale,
  voidSale,
  ApprovalRequestedError,
  ApiError,
  getCreditPaymentsInRange,
  type CreditPaymentData,
} from "@/lib/cloudflare-api";
import { buildPaymentMethodReport, periodStart } from "@/lib/payment-method-report";
import { PaymentMethodReport } from "@/components/sales/payment-method-report";
import {
  SaleWithRelations,
  Sale,
  Customer,
  UserProfile,
  Product,
  SaleItemWithProduct,
} from "@/lib/types";
import { formatCurrency, toJsDate } from "@/lib/utils";
import { countedSales, isVoidedSale, saleHoldsStock, saleStatusLabel } from "@/lib/sale-status";
import { toast } from "sonner";

import {
  exportSalesToExcel,
  exportSalesToCSV,
  exportSalesByDateRange,
  exportSalesForPredictions,
} from "@/lib/excel-export";
import { InvoiceModal } from "@/components/sales/invoice-modal";
import Swal from "@/lib/sweetalert";
import SwalOriginal from "sweetalert2";
import { PageGlossary } from "@/components/dashboard/page-glossary";

// Filtros de fecha que se pueden pedir por la URL (?filter=today), p. ej. desde el Panel de control
const URL_FILTERS = ["all", "today", "week", "month"];

function SalesContent() {
  const searchParams = useSearchParams();
  const { getToken } = useAuth();
  const { user } = useUser();

  const [sales, setSales] = useState<SaleWithRelations[]>([]);
  const [customerQuery, setCustomerQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState(() => {
    const fromUrl = searchParams.get("filter");
    return fromUrl && URL_FILTERS.includes(fromUrl) ? fromUrl : "all";
  }); // all, today, week, month
  const [selectedSales, setSelectedSales] = useState<Set<string>>(new Set());
  // Filtro «solo anuladas» de la lista (no cambia los totales de arriba).
  const [onlyVoided, setOnlyVoided] = useState(false);
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [showCustomDateRange, setShowCustomDateRange] = useState(false);
  const [selectedSale, setSelectedSale] = useState<SaleWithRelations | null>(
    null
  );
  const [showDetailModal, setShowDetailModal] = useState(false);

  // Estados para el modal de factura
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invoiceSale, setInvoiceSale] = useState<Sale | null>(null);
  const [invoiceSaleItems, setInvoiceSaleItems] = useState<
    SaleItemWithProduct[]
  >([]);
  const [invoiceCustomer, setInvoiceCustomer] = useState<Customer | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  // Abonos de fiado del período; null = no se pudieron traer.
  const [creditPayments, setCreditPayments] = useState<CreditPaymentData[] | null>([]);
  const paymentsRequest = useRef(0);

  useEffect(() => {
    fetchSales();
    fetchUserProfile();
  }, [filter]);

  const fetchUserProfile = async () => {
    try {
      const profile = await getUserProfile(getToken);
      setUserProfile(profile);
    } catch (error) {
      console.error("Error fetching user profile:", error);
    }
  };

  const fetchSales = async () => {
    try {
      // Obtener todas las ventas (la API las devuelve con sus items incluidos)
      let salesData = (await getSales(getToken)) as SaleWithRelations[];

      // Aplicar filtros de fecha
      const start = periodStart(filter);
      if (start) {
        salesData = salesData.filter((sale) => toJsDate(sale.created_at) >= start);
      }

      // Abonos a deudas del mismo período (reporte por medio de pago). Si la
      // API todavía no tiene la ruta o falla, el reporte cuenta solo ventas.
      const request = ++paymentsRequest.current;
      getCreditPaymentsInRange(getToken, start)
        .then((payments) => {
          if (request === paymentsRequest.current) {
            setCreditPayments(Array.isArray(payments) ? payments : []);
          }
        })
        .catch(() => {
          if (request === paymentsRequest.current) setCreditPayments(null);
        });

      // Obtener datos relacionados para hacer el join manualmente
      const customers = (await getCustomers(getToken)) as Customer[];
      const userProfiles = (await getAllUserProfiles(
        getToken
      )) as UserProfile[];
      const products = (await getProducts(getToken)) as Product[];

      // Crear mapas para acceso rápido
      const customersMap = new Map(customers.map((c) => [c.id, c]));
      const userProfilesMap = new Map(userProfiles.map((u) => [u.id, u]));
      const productsMap = new Map(products.map((p) => [p.id, p]));

      // Combinar los datos - la API ya devuelve items con cada venta
      const salesWithRelations: SaleWithRelations[] = salesData.map((sale) => {
        // Agregar información del producto a cada item.
        // La API de Cloudflare devuelve items con cada venta.
        const itemsWithProducts: SaleItemWithProduct[] = (sale.items || []).map(
          (item) => ({
            ...item,
            product: productsMap.get(item.product_id),
          })
        );

        return {
          ...sale,
          customer: sale.customer_id
            ? customersMap.get(sale.customer_id)
            : undefined,
          cashier: userProfilesMap.get(sale.cashier_id),
          items: itemsWithProducts,
        };
      });

      // Ordenar por fecha de creación descendente
      salesWithRelations.sort((a, b) => {
        const dateA = toJsDate(a.created_at);
        const dateB = toJsDate(b.created_at);
        return dateB.getTime() - dateA.getTime();
      });

      setSales(salesWithRelations);
    } catch (error) {
      console.error("Error fetching sales:", error);
      toast.error("Error al cargar ventas");
    } finally {
      setLoading(false);
    }
  };

  // Buscador por cliente (nombre, cédula/NIT, teléfono o correo) o número de
  // venta: p. ej. cuando un cliente vuelve a pedir su factura.
  const normalize = (text: string) =>
    text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const query = normalize(customerQuery);
  const visibleSales = query
    ? sales.filter((sale) => {
        const c = sale.customer;
        const web = !c && sale.sale_number.startsWith("WEB-") ? sale.notes || "" : "";
        return [sale.sale_number, c?.name, c?.id_number, c?.phone, c?.email, web]
          .some((field) => field && normalize(field).includes(query));
      })
    : sales;

  // Las anuladas siguen en la lista pero no cuentan en los totales.
  const salesThatCount = countedSales(visibleSales);
  const voidedCount = visibleSales.length - salesThatCount.length;
  const totalSales = salesThatCount.reduce((sum, sale) => sum + sale.total, 0);
  // Si ya no quedan anuladas en este período, la lista vuelve a mostrar todo.
  const showingVoided = onlyVoided && voidedCount > 0;
  const listedSales = showingVoided ? visibleSales.filter(isVoidedSale) : visibleSales;
  const toggleOnlyVoided = () => {
    // Sin selección escondida: lo marcado debe estar siempre a la vista.
    setSelectedSales(new Set());
    setOnlyVoided(!showingVoided);
  };

  // Con búsqueda activa los abonos no se pueden filtrar por cliente igual que
  // las ventas: el reporte cuenta solo las ventas que coinciden.
  const paymentReport = buildPaymentMethodReport(
    visibleSales,
    query ? [] : creditPayments ?? []
  );

  // Función para extraer información del cliente desde las notas (para ventas web)
  const extractCustomerInfoFromNotes = (notes: string) => {
    if (!notes) return null;

    const info: { name?: string; phone?: string; email?: string } = {};

    const nameMatch = notes.match(/Cliente: (.+)/);
    if (nameMatch) info.name = nameMatch[1].trim();

    const phoneMatch = notes.match(/Teléfono: (.+)/);
    if (phoneMatch) info.phone = phoneMatch[1].trim();

    const emailMatch = notes.match(/Email: (.+)/);
    if (emailMatch) info.email = emailMatch[1].trim();

    return info.name ? info : null;
  };

  const handleExportAll = () => {
    if (sales.length === 0) {
      toast.error("No hay ventas para exportar");
      return;
    }
    exportSalesToExcel(sales);
    toast.success(`Exportadas ${sales.length} ventas a Excel`);
  };

  const handleExportCSV = () => {
    if (sales.length === 0) {
      toast.error("No hay ventas para exportar");
      return;
    }
    exportSalesToCSV(sales);
    toast.success(`Exportadas ${sales.length} ventas a CSV`);
  };

  const handleExportForPredictions = () => {
    if (sales.length === 0) {
      toast.error("No hay ventas para exportar");
      return;
    }
    exportSalesForPredictions(sales);
    toast.success("Datos exportados para análisis de predicciones");
  };

  const handleExportCustomRange = () => {
    if (!customStartDate || !customEndDate) {
      toast.error("Selecciona ambas fechas");
      return;
    }

    const startDate = new Date(customStartDate);
    const endDate = new Date(customEndDate);
    endDate.setHours(23, 59, 59, 999); // Incluir todo el día final

    if (startDate > endDate) {
      toast.error("La fecha inicial debe ser anterior a la final");
      return;
    }

    const filteredSales = sales.filter((sale) => {
      const saleDate = toJsDate(sale.created_at);
      return saleDate >= startDate && saleDate <= endDate;
    });

    if (filteredSales.length === 0) {
      toast.error("No hay ventas en ese rango de fechas");
      return;
    }

    exportSalesByDateRange(sales, startDate, endDate);
    toast.success(
      `Exportadas ${filteredSales.length} ventas del rango seleccionado`
    );
  };

  // La factura de un pedido web solo existe cuando el tendero verificó el pago en Nequi.
  const isUnpaidWebOrder = (sale: SaleWithRelations) =>
    sale.sale_number.startsWith("WEB-") &&
    !(sale.status === "completada" && sale.payment_status === "pagado");

  const handleShowInvoice = (sale: SaleWithRelations) => {
    if (isUnpaidWebOrder(sale)) {
      toast.error(
        "Este pedido web aún no tiene el pago verificado. La factura se genera al confirmar el pago en Pedidos Web."
      );
      return;
    }
    setInvoiceSale(sale as Sale);
    setInvoiceSaleItems(sale.items || []);
    setInvoiceCustomer(sale.customer || null);
    setShowInvoiceModal(true);
  };

  // Lo que pasa al anular o eliminar una venta que sigue activa.
  const saleEffectsList = (sale: SaleWithRelations) => {
    let list = `<li>📦 Los productos volverán al inventario</li>`;
    const pointsGiven =
      !!sale.points_earned && sale.points_earned > 0 &&
      (sale.payment_method !== "credito" || sale.payment_status === "pagado");
    if (sale.customer_id && pointsGiven) {
      list += `<li>🎯 Se descontarán ${sale.points_earned} puntos del cliente</li>`;
    }
    if (sale.payment_method === "credito" && sale.amount_pending && sale.amount_pending > 0) {
      list += `<li>💰 La deuda del cliente se reducirá en ${formatCurrency(sale.amount_pending)}</li>`;
    }
    if (sale.payment_method === "credito" && sale.amount_paid && sale.amount_paid > 0) {
      list += `<li>💵 El cliente ya abonó ${formatCurrency(sale.amount_paid)}: devuélveselo si corresponde</li>`;
    }
    return list;
  };

  const handleVoidSale = async (sale: SaleWithRelations) => {
    const itemsCount = sale.items?.length || 0;
    const ayudas = await ayudaHtml(sale.payment_method === "credito" ? "anularFiada" : "anular");
    const result = await SwalOriginal.fire({
      title: "¿Anular esta venta?",
      html: `<div class="text-left">
        <p class="mb-3"><strong>Venta:</strong> ${sale.sale_number}</p>
        <p class="mb-3"><strong>Total:</strong> ${formatCurrency(sale.total)}</p>
        <p class="mb-3"><strong>Productos:</strong> ${itemsCount} item(s)</p>
        <div class="bg-yellow-50 border-l-4 border-yellow-400 p-4 my-4">
          <p class="font-bold text-yellow-800 mb-2">Al anularla:</p>
          <ul class="text-sm text-yellow-700 space-y-1">
            ${saleHoldsStock(sale) ? saleEffectsList(sale) : ""}
            <li>🧾 Queda en el historial marcada como anulada y no cuenta en los totales ni en la caja</li>
          </ul>
        </div>
        ${ayudas}
      </div>`,
      input: "text",
      inputLabel: "Motivo (opcional)",
      inputPlaceholder: "Ej.: el cliente devolvió el producto",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, anular",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!result.isConfirmed) return;

    try {
      const reason = typeof result.value === "string" ? result.value.trim() : "";
      await voidSale(sale.id, getToken, reason || undefined);
      Swal.success("Quedó en el historial como anulada y lo que movió se devolvió.", "Venta anulada");
      await fetchSales();
    } catch (error) {
      // El empleado ya pidió autorización: el aviso lo mostró fetchAPI.
      if (error instanceof ApprovalRequestedError) return;
      console.error("Error anulando venta:", error);
      const message =
        error instanceof ApiError && error.status === 404 && !/sale not found/i.test(error.message)
          ? "Anular todavía no está activo en el servidor. Intenta más tarde."
          : error instanceof Error
          ? error.message
          : "No se pudo anular la venta";
      Swal.error(message, "Error al anular");
    }
  };

  const handleDeleteSale = async (sale: SaleWithRelations) => {
    // Construir mensaje detallado
    const itemsCount = sale.items?.length || 0;
    let warningMessage = `<div class="text-left">
      <p class="mb-3"><strong>Venta:</strong> ${sale.sale_number}</p>
      <p class="mb-3"><strong>Total:</strong> ${formatCurrency(sale.total)}</p>
      <p class="mb-3"><strong>Productos:</strong> ${itemsCount} item(s)</p>

      <div class="bg-yellow-50 border-l-4 border-yellow-400 p-4 my-4">
        <p class="font-bold text-yellow-800 mb-2">⚠️ IMPORTANTE:</p>
        <ul class="text-sm text-yellow-700 space-y-1">
          ${
            saleHoldsStock(sale)
              ? saleEffectsList(sale)
              : `<li>🧾 Se borra del historial. No cambia el inventario ni las deudas${
                  isVoidedSale(sale) ? " (ya se devolvieron al anularla)" : ""
                }</li>`
          }`;

    warningMessage += `
        </ul>
      </div>

      <p class="text-red-600 font-semibold">Esta acción no se puede deshacer</p>
      ${await ayudaHtml("anular")}
    </div>`;

    const result = await SwalOriginal.fire({
      title: "¿Eliminar esta venta?",
      html: warningMessage,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!result.isConfirmed) return;

    try {
      await deleteSale(sale.id, getToken);

      Swal.success("La venta se borró del historial.", "Venta eliminada");

      // Recargar la lista de ventas
      await fetchSales();
    } catch (error) {
      if (error instanceof ApprovalRequestedError) return;
      console.error("Error eliminando venta:", error);
      Swal.error(
        "Error al eliminar",
        error instanceof Error ? error.message : "No se pudo eliminar la venta"
      );
    }
  };

  const toggleSelectSale = (saleId: string) => {
    const newSelected = new Set(selectedSales);
    if (newSelected.has(saleId)) {
      newSelected.delete(saleId);
    } else {
      newSelected.add(saleId);
    }
    setSelectedSales(newSelected);
  };

  const toggleSelectAll = () => {
    if (selectedSales.size === listedSales.length) {
      setSelectedSales(new Set());
    } else {
      setSelectedSales(new Set(listedSales.map(s => s.id)));
    }
  };

  const handleDeleteSelected = async (ids: Set<string> = selectedSales) => {
    if (ids.size === 0) {
      Swal.warning("Sin selección", "No hay ventas seleccionadas para eliminar");
      return;
    }

    const selectedSalesData = sales.filter(s => ids.has(s.id));
    // Solo las que siguen activas devuelven stock, puntos y deuda: una anulada ya
    // lo devolvió (igual que saleHoldsStock en el Worker).
    const activeSales = selectedSalesData.filter(saleHoldsStock);
    const allVoided = selectedSalesData.every(isVoidedSale);
    const totalAmount = selectedSalesData.reduce((sum, s) => sum + s.total, 0);
    const totalItems = selectedSalesData.reduce((sum, s) => sum + (s.items?.length || 0), 0);
    const totalPoints = activeSales
      .filter(s => s.payment_method !== 'credito' || s.payment_status === 'pagado')
      .reduce((sum, s) => sum + (s.points_earned || 0), 0);
    const creditSales = activeSales.filter(s => s.payment_method === 'credito');

    let warningMessage = `<div class="text-left">
      <p class="mb-3"><strong>Ventas a eliminar:</strong> ${ids.size}</p>
      <p class="mb-3"><strong>Monto total:</strong> ${formatCurrency(totalAmount)}</p>
      <p class="mb-3"><strong>Productos totales:</strong> ${totalItems} item(s)</p>

      <div class="bg-yellow-50 border-l-4 border-yellow-400 p-4 my-4">
        <p class="font-bold text-yellow-800 mb-2">⚠️ IMPORTANTE:</p>
        <ul class="text-sm text-yellow-700 space-y-1">
          ${
            allVoided
              ? "<li>🧾 Se borran del historial. No cambia el inventario ni las deudas: ya se devolvieron al anularlas</li>"
              : activeSales.length === selectedSalesData.length
              ? "<li>📦 Todos los productos volverán al inventario</li>"
              : activeSales.length > 0
              ? `<li>📦 Volverán al inventario los productos de ${activeSales.length} venta(s) que siguen activas</li>`
              : "<li>🧾 Se borran del historial. No cambia el inventario ni las deudas</li>"
          }`;

    if (totalPoints > 0) {
      warningMessage += `
          <li>🎯 Se descontarán ${totalPoints} puntos totales de los clientes</li>`;
    }

    if (creditSales.length > 0) {
      const totalCredit = creditSales.reduce((sum, s) => sum + (s.amount_pending || 0), 0);
      warningMessage += `
          <li>💰 ${creditSales.length} venta(s) a crédito - se reducirá la deuda en ${formatCurrency(totalCredit)}</li>`;
    }

    warningMessage += `
        </ul>
      </div>

      <p class="text-red-600 font-semibold">Esta acción no se puede deshacer</p>
    </div>`;

    const result = await SwalOriginal.fire({
      title: allVoided
        ? `¿Eliminar ${ids.size === 1 ? "1 venta anulada" : `${ids.size} ventas anuladas`}?`
        : `¿Eliminar ${ids.size} venta(s)?`,
      html: warningMessage,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar todas",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!result.isConfirmed) return;

    try {
      let successCount = 0;
      let errorCount = 0;

      for (const saleId of ids) {
        try {
          await deleteSale(saleId, getToken);
          successCount++;
        } catch (error) {
          errorCount++;
          console.error(`Error eliminando venta ${saleId}:`, error);
        }
      }

      if (errorCount === 0) {
        Swal.success(
          `Se eliminaron ${successCount} venta(s) correctamente`,
          "Ventas eliminadas"
        );
      } else {
        Swal.warning(
          `Se eliminaron ${successCount} venta(s). ${errorCount} fallaron.`,
          "Eliminación parcial"
        );
      }

      setSelectedSales(new Set());
      await fetchSales();
    } catch (error) {
      console.error("Error eliminando ventas:", error);
      Swal.error(
        "Error al eliminar",
        error instanceof Error ? error.message : "No se pudieron eliminar las ventas"
      );
    }
  };

  const handleDeleteAll = async () => {
    if (sales.length === 0) {
      Swal.warning("Sin ventas", "No hay ventas para eliminar");
      return;
    }

    const totalAmount = sales.reduce((sum, s) => sum + s.total, 0);
    const totalItems = sales.reduce((sum, s) => sum + (s.items?.length || 0), 0);
    const totalPoints = sales.reduce((sum, s) => sum + (s.points_earned || 0), 0);
    const creditSales = sales.filter(s => s.payment_method === 'credito');

    let warningMessage = `<div class="text-left">
      <div class="bg-red-100 border-l-4 border-red-500 p-4 mb-4">
        <p class="font-bold text-red-800 mb-2 text-lg">🚨 ACCIÓN IRREVERSIBLE</p>
        <p class="text-red-700">Estás a punto de eliminar TODAS las ventas</p>
      </div>

      <p class="mb-3"><strong>Total de ventas:</strong> ${sales.length}</p>
      <p class="mb-3"><strong>Monto total:</strong> ${formatCurrency(totalAmount)}</p>
      <p class="mb-3"><strong>Productos totales:</strong> ${totalItems} item(s)</p>

      <div class="bg-yellow-50 border-l-4 border-yellow-400 p-4 my-4">
        <p class="font-bold text-yellow-800 mb-2">⚠️ QUÉ SUCEDERÁ:</p>
        <ul class="text-sm text-yellow-700 space-y-2">
          <li>📦 <strong>TODOS</strong> los productos volverán al inventario</li>`;

    if (totalPoints > 0) {
      warningMessage += `
          <li>🎯 Se descontarán <strong>${totalPoints} puntos</strong> totales de los clientes</li>`;
    }

    if (creditSales.length > 0) {
      const totalCredit = creditSales.reduce((sum, s) => sum + (s.amount_pending || 0), 0);
      warningMessage += `
          <li>💰 <strong>${creditSales.length} venta(s) a crédito</strong> - se reducirá la deuda total en ${formatCurrency(totalCredit)}</li>`;
    }

    warningMessage += `
          <li>🗑️ Se eliminarán <strong>TODAS</strong> las ${sales.length} ventas del historial</li>
        </ul>
      </div>

      <p class="text-red-600 font-bold text-lg mt-4">⚠️ ESTA ACCIÓN NO SE PUEDE DESHACER ⚠️</p>
    </div>`;

    const result = await SwalOriginal.fire({
      title: `¿Eliminar TODAS las ${sales.length} ventas?`,
      html: warningMessage,
      icon: "error",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar TODAS",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!result.isConfirmed) return;

    // Doble confirmación con advertencia más seria
    const confirmAgain = await SwalOriginal.fire({
      title: "🚨 ÚLTIMA CONFIRMACIÓN 🚨",
      html: `<div class="text-center">
        <p class="text-lg font-bold mb-3">¿Estás COMPLETAMENTE seguro?</p>
        <p class="mb-3">Se eliminarán <strong class="text-red-600">${sales.length} ventas</strong></p>
        <p class="mb-3">Por un total de <strong class="text-red-600">${formatCurrency(totalAmount)}</strong></p>
        <p class="text-red-600 font-bold mt-4">NO PODRÁS RECUPERAR ESTA INFORMACIÓN</p>
      </div>`,
      icon: "error",
      showCancelButton: true,
      confirmButtonText: "SÍ, ELIMINAR TODO",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!confirmAgain.isConfirmed) return;

    try {
      let successCount = 0;
      let errorCount = 0;

      for (const sale of sales) {
        try {
          await deleteSale(sale.id, getToken);
          successCount++;
        } catch (error) {
          errorCount++;
          console.error(`Error eliminando venta ${sale.id}:`, error);
        }
      }

      if (errorCount === 0) {
        Swal.success(
          "Todas las ventas eliminadas",
          `Se eliminaron ${successCount} venta(s) correctamente`
        );
      } else {
        Swal.warning(
          "Eliminación parcial",
          `Se eliminaron ${successCount} venta(s). ${errorCount} fallaron.`
        );
      }

      setSelectedSales(new Set());
      await fetchSales();
    } catch (error) {
      console.error("Error eliminando ventas:", error);
      Swal.error(
        "Error al eliminar",
        error instanceof Error ? error.message : "No se pudieron eliminar las ventas"
      );
    }
  };

  return (
    <div className="space-y-4 md:space-y-6 ">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold">Ventas</h1>
          <p className="text-gray-500 text-sm md:text-base">
            Historial de todas las ventas
          </p>
        </div>

        {/* Cierres, informes, importar y exportar: un solo menú a la derecha */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              data-guide="sales-export"
              variant="outline"
              className="group shrink-0 text-sm"
            >
              Opciones
              <ChevronDown
                aria-hidden
                className="ml-2 h-4 w-4 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 border-gray-200 shadow-lg">
            <DropdownMenuItem asChild className="cursor-pointer py-2.5">
              <Link href="/dashboard/sales/caja">
                <Wallet aria-hidden className="mr-2 h-4 w-4" />
                Cierres de caja
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer py-2.5">
              <Link href="/dashboard/sales/informes">
                <FileBarChart aria-hidden className="mr-2 h-4 w-4" />
                Informes mensuales
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer py-2.5">
              <Link href="/dashboard/sales/import" data-guide="sales-import">
                <Upload aria-hidden className="mr-2 h-4 w-4" />
                Importar de Siigo
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => handleExportAll()}
              disabled={sales.length === 0}
              className="cursor-pointer py-2.5"
            >
              <FileSpreadsheet aria-hidden className="mr-2 h-4 w-4" />
              Exportar a Excel
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => handleExportCSV()}
              disabled={sales.length === 0}
              className="cursor-pointer py-2.5"
            >
              <FileSpreadsheet aria-hidden className="mr-2 h-4 w-4" />
              Exportar a CSV
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>


      {/* Filtros */}
      <Card data-guide="sales-filters">
        <CardContent className="pt-6">
          <div className="space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <Input
                type="search"
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="Buscar cliente: nombre, cédula/NIT, teléfono o número de venta"
                aria-label="Buscar ventas por cliente"
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {["all", "today", "week", "month"].map((f) => (
                <Button
                  key={f}
                  variant={filter === f ? "default" : "outline"}
                  onClick={() => {
                    setFilter(f);
                    setSelectedSales(new Set());
                    setShowCustomDateRange(false);
                  }}
                  className="text-sm md:text-base flex-1 sm:flex-none"
                >
                  {f === "all"
                    ? "Todas"
                    : f === "today"
                    ? "Hoy"
                    : f === "week"
                    ? "Semana"
                    : "Mes"}
                </Button>
              ))}
              <Button
                variant={showCustomDateRange ? "default" : "outline"}
                onClick={() => setShowCustomDateRange(!showCustomDateRange)}
                className="text-sm md:text-base flex-1 sm:flex-none"
              >
                Rango Personalizado
              </Button>
            </div>

            {/* Selector de rango personalizado */}
            {showCustomDateRange && (
              <div className="border-t pt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <Label htmlFor="start-date" className="text-sm">
                      Fecha Inicio
                    </Label>
                    <Input
                      id="start-date"
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="end-date" className="text-sm">
                      Fecha Fin
                    </Label>
                    <Input
                      id="end-date"
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-end gap-2">
                    <Button
                      onClick={handleExportCustomRange}
                      disabled={!customStartDate || !customEndDate}
                      className="flex-1 text-sm"
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Exportar Rango
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-gray-500">
                  💡 Tip: Usa el rango personalizado para exportar ventas
                  específicas para análisis de predicciones
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Resumen */}
      <div data-guide="sales-summary" className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
        <Card>
          <CardContent className="pt-4 md:pt-6">
            <div className="text-xl md:text-2xl font-bold">{salesThatCount.length}</div>
            <p className="text-xs text-gray-500">Total Ventas</p>
            {voidedCount > 0 && (
              <p className="text-xs text-gray-500 mt-1">
                {voidedCount === 1 ? "1 anulada no se cuenta" : `${voidedCount} anuladas no se cuentan`}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 md:pt-6">
            <div className="text-xl md:text-2xl font-bold text-green-600">
              {formatCurrency(totalSales)}
            </div>
            <p className="text-xs text-gray-500">Monto Total</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 md:pt-6">
            <div className="text-xl md:text-2xl font-bold">
              {salesThatCount.length > 0
                ? formatCurrency(totalSales / salesThatCount.length)
                : "$0"}
            </div>
            <p className="text-xs text-gray-500">Promedio por Venta</p>
          </CardContent>
        </Card>
      </div>

      {/* Cuánto entró por cada medio de pago (efectivo, Nequi…) */}
      {!loading && (
        <PaymentMethodReport
          report={paymentReport}
          filter={filter}
          searching={!!query}
          paymentsLoaded={creditPayments !== null}
        />
      )}

      {/* Lista de ventas */}
      <Card data-guide="sales-list">
        <CardContent className="pt-6">
          {loading ? (
            <div className="text-center py-8">Cargando ventas...</div>
          ) : sales.length === 0 ? (
            <div className="text-center py-8">
              <Receipt className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p className="text-gray-500">No hay ventas en este período</p>
            </div>
          ) : visibleSales.length === 0 ? (
            <div className="text-center py-8">
              <Search className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p className="text-gray-500">
                Ninguna venta de este período coincide con &quot;{customerQuery}&quot;.
              </p>
              <p className="text-sm text-gray-500 mt-1">
                Prueba con otra parte del nombre o elige &quot;Todas&quot; arriba.
              </p>
            </div>
          ) : (
            <>
              {/* Botones de eliminación masiva - Sticky */}
              {selectedSales.size > 0 && (
                <div className="sticky -top-4 z-20 bg-brand-light border border-brand/40 rounded-lg p-3 mb-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md">
                  <div className="text-sm font-medium text-brand">
                    {selectedSales.size} venta(s) seleccionada(s)
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedSales(new Set())}
                    >
                      Cancelar selección
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDeleteSelected()}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Eliminar seleccionadas
                    </Button>
                  </div>
                </div>
              )}

              {/* Botón para eliminar todas */}
              {/* {sales.length > 0 && (
                <div className="flex justify-end mb-4">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDeleteAll}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-300"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Eliminar todas las ventas ({sales.length})
                  </Button>
                </div>
              )} */}

              {/* Filtro de anuladas: en el celular es este botón; en el computador,
                  el ícono junto a «Acciones» en el encabezado de la tabla. */}
              {showingVoided ? (
                <div className="mb-4 flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-medium text-gray-900" role="status">
                    Viendo solo las anuladas ({listedSales.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={toggleOnlyVoided}>
                      Ver todas las ventas
                    </Button>
                    {selectedSales.size === 0 && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDeleteSelected(new Set(listedSales.map((s) => s.id)))}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        {listedSales.length === 1 ? "Eliminar la anulada" : `Eliminar las ${listedSales.length} anuladas`}
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                voidedCount > 0 && (
                  <Button variant="outline" onClick={toggleOnlyVoided} className="mb-4 h-11 w-full lg:hidden">
                    <Ban className="mr-2 h-4 w-4 text-red-600" />
                    Ver solo anuladas ({voidedCount})
                  </Button>
                )
              )}

              {/* Vista de tabla para desktop */}
              {/* overflow-x-clip (no auto): un contenedor con scroll propio anularía
                  el encabezado fijo, que se pega al tope del <main> al bajar */}
              <div className="hidden lg:block overflow-x-clip">
                <table className="w-full">
                  <thead className="sticky -top-4 z-10 bg-brand-light text-sm font-semibold text-gray-800 shadow-[inset_0_-2px_0_var(--color-brand)]">
                    <tr className="border-b">
                      <th className="text-center py-3 px-4 w-12">
                        <input
                          type="checkbox"
                          checked={selectedSales.size === listedSales.length && listedSales.length > 0}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 cursor-pointer"
                          title="Seleccionar todas"
                        />
                      </th>
                      <th className="text-left py-3 px-4">Número</th>
                      <th className="text-left py-3 px-4">Fecha</th>
                      <th className="text-left py-3 px-4">Cliente</th>
                      <th className="text-left py-3 px-4">Cajero</th>
                      <th className="text-left py-3 px-4">Método de Pago</th>
                      <th className="text-right py-3 px-4">Items</th>
                      <th className="text-right py-3 px-4">Total</th>
                      <th className="text-center py-3 px-4">Estado</th>
                      <th className="text-center py-3 px-4">
                        <div className="flex items-center justify-center gap-2">
                          Acciones
                          {voidedCount > 0 && (
                            <button
                              type="button"
                              onClick={toggleOnlyVoided}
                              aria-pressed={showingVoided}
                              aria-label={showingVoided ? "Ver todas las ventas" : `Ver solo anuladas (${voidedCount})`}
                              title={showingVoided ? "Ver todas las ventas" : `Ver solo anuladas (${voidedCount})`}
                              className={`inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                                showingVoided
                                  ? "border-brand bg-brand text-white"
                                  : "border-gray-300 bg-white text-gray-800 hover:border-brand hover:text-brand"
                              }`}
                            >
                              <Filter className="h-4 w-4" aria-hidden="true" />
                              Anuladas
                            </button>
                          )}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {listedSales.map((sale) => (
                      <tr key={sale.id} className="border-b hover:bg-gray-50">
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={selectedSales.has(sale.id)}
                            onChange={() => toggleSelectSale(sale.id)}
                            className="w-4 h-4 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-mono text-sm">
                          {sale.sale_number}
                        </td>
                        <td className="py-3 px-4 text-sm">
                          {format(
                            toJsDate(sale.created_at),
                            "dd MMM yyyy HH:mm",
                            { locale: es }
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {sale.customer ? (
                            <div>
                              <p className="font-medium text-sm">
                                {sale.customer.name}
                              </p>
                              {sale.customer.phone && (
                                <p className="text-xs text-gray-500">
                                  {sale.customer.phone}
                                </p>
                              )}
                            </div>
                          ) : sale.sale_number.startsWith("WEB-") ? (
                            (() => {
                              const webCustomer = extractCustomerInfoFromNotes(
                                sale.notes || ""
                              );
                              return webCustomer ? (
                                <div>
                                  <p className="font-medium text-sm">
                                    {webCustomer.name}
                                  </p>
                                  {webCustomer.phone && (
                                    <p className="text-xs text-gray-500">
                                      {webCustomer.phone}
                                    </p>
                                  )}
                                  <span className="text-xs bg-brand-light text-brand px-1 rounded">
                                    Web
                                  </span>
                                </div>
                              ) : (
                                <span className="text-gray-400 text-sm">
                                  Sin cliente
                                </span>
                              );
                            })()
                          ) : (
                            <span className="text-gray-400 text-sm">
                              Sin cliente
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {sale.cashier_name || sale.cashier?.full_name || "N/A"}
                        </td>
                        <td className="py-3 px-4 capitalize">
                          {sale.payment_method}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {sale.items?.length || 0}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {formatCurrency(sale.total)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {sale.payment_method === "credito" && !isVoidedSale(sale) ? (
                            <span
                              className={`inline-block px-2 py-1 rounded text-xs ${
                                sale.payment_status === "pagado"
                                  ? "bg-green-100 text-green-800"
                                  : sale.payment_status === "parcial"
                                  ? "bg-yellow-100 text-yellow-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {sale.payment_status}
                            </span>
                          ) : (
                            <span
                              className={`inline-block px-2 py-1 rounded text-xs ${
                                sale.status === "completada"
                                  ? "bg-green-100 text-green-800"
                                  : sale.status === "cancelada"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-yellow-100 text-yellow-800"
                              }`}
                            >
                              {saleStatusLabel(sale.status)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex gap-2 justify-center">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedSale(sale);
                                setShowDetailModal(true);
                              }}
                              title="Ver productos"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleShowInvoice(sale)}
                              disabled={isUnpaidWebOrder(sale)}
                              title={
                                isUnpaidWebOrder(sale)
                                  ? "Disponible cuando se confirme el pago"
                                  : "Ver factura"
                              }
                            >
                              <FileText className="h-4 w-4" />
                            </Button>
                            {isVoidedSale(sale) ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleDeleteSale(sale)}
                                title="Eliminar del historial"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleVoidSale(sale)}
                                title="Anular venta"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Ban className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Vista de cards para móvil y tablet */}
              <div className="lg:hidden space-y-3">
                {listedSales.map((sale) => (
                  <Card key={sale.id}>
                    <CardContent className="p-4">
                      <div className="flex justify-between items-start mb-3">
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={selectedSales.has(sale.id)}
                            onChange={() => toggleSelectSale(sale.id)}
                            className="w-4 h-4 cursor-pointer mt-1"
                          />
                          <div>
                            <p className="font-mono text-sm font-semibold">
                              {sale.sale_number}
                            </p>
                          <p className="text-xs text-gray-500">
                            {format(
                              toJsDate(sale.created_at),
                              "dd MMM yyyy HH:mm",
                              { locale: es }
                            )}
                          </p>
                          </div>
                        </div>
                        {sale.payment_method === "credito" && !isVoidedSale(sale) ? (
                          <span
                            className={`inline-block px-2 py-1 rounded text-xs ${
                              sale.payment_status === "pagado"
                                ? "bg-green-100 text-green-800"
                                : sale.payment_status === "parcial"
                                ? "bg-yellow-100 text-yellow-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {sale.payment_status}
                          </span>
                        ) : (
                          <span
                            className={`inline-block px-2 py-1 rounded text-xs ${
                              sale.status === "completada"
                                ? "bg-green-100 text-green-800"
                                : sale.status === "cancelada"
                                ? "bg-red-100 text-red-800"
                                : "bg-yellow-100 text-yellow-800"
                            }`}
                          >
                            {saleStatusLabel(sale.status)}
                          </span>
                        )}
                      </div>

                      {/* Cliente */}
                      {(() => {
                        const customer = sale.customer;
                        const webCustomer = sale.sale_number.startsWith("WEB-")
                          ? extractCustomerInfoFromNotes(sale.notes || "")
                          : null;

                        if (customer || webCustomer) {
                          return (
                            <div className="mb-3 bg-brand-light/50 border border-brand/30 rounded p-2">
                              <div className="flex justify-between items-start">
                                <span className="text-xs text-gray-500">
                                  Cliente:
                                </span>
                                {sale.sale_number.startsWith("WEB-") && (
                                  <span className="text-xs bg-brand text-white px-2 py-0.5 rounded">
                                    Web
                                  </span>
                                )}
                              </div>
                              <p className="font-medium text-sm">
                                {customer?.name || webCustomer?.name}
                              </p>
                              {(customer?.phone || webCustomer?.phone) && (
                                <p className="text-xs text-gray-500">
                                  {customer?.phone || webCustomer?.phone}
                                </p>
                              )}
                              {webCustomer?.email && (
                                <p className="text-xs text-gray-500">
                                  {webCustomer.email}
                                </p>
                              )}
                            </div>
                          );
                        }
                        return null;
                      })()}

                      <div className="grid grid-cols-2 gap-2 text-sm mb-3">
                        <div>
                          <span className="text-gray-500">Cajero:</span>
                          <p className="truncate">
                            {sale.cashier_name || sale.cashier?.full_name || "N/A"}
                          </p>
                        </div>
                        <div>
                          <span className="text-gray-500">Pago:</span>
                          <p className="capitalize">{sale.payment_method}</p>
                        </div>
                        <div>
                          <span className="text-gray-500">Items:</span>
                          <p>{sale.items?.length || 0}</p>
                        </div>
                        <div>
                          <span className="text-gray-500">Total:</span>
                          <p className="font-semibold text-green-600">
                            {formatCurrency(sale.total)}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedSale(sale);
                            setShowDetailModal(true);
                          }}
                        >
                          <Eye className="h-4 w-4 mr-1" />
                          Ver Productos
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleShowInvoice(sale)}
                          disabled={isUnpaidWebOrder(sale)}
                        >
                          <FileText className="h-4 w-4 mr-1" />
                          Ver Factura
                        </Button>
                        {isVoidedSale(sale) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDeleteSale(sale)}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4 mr-1" />
                            Eliminar
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleVoidSale(sale)}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <Ban className="h-4 w-4 mr-1" />
                            Anular
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modal de Factura */}
      {userProfile && invoiceSale && (
        <InvoiceModal
          open={showInvoiceModal}
          onOpenChange={setShowInvoiceModal}
          sale={invoiceSale}
          saleItems={invoiceSaleItems}
          customer={invoiceCustomer}
          storeInfo={userProfile}
          cashierName={user?.fullName || undefined}
        />
      )}

      {/* Modal de detalle de venta */}
      {showDetailModal && selectedSale && (
        <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-gray-300 shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 z-10 bg-white border-b px-6 py-4 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold">Detalle de Venta</h2>
                <p className="text-sm text-gray-500">
                  {selectedSale.sale_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowDetailModal(false);
                  setSelectedSale(null);
                }}
                aria-label="Cerrar detalle de venta"
                title="Cerrar"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-gray-300 bg-gray-100 text-gray-700 transition-colors hover:border-gray-400 hover:bg-gray-200 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <X className="h-6 w-6" strokeWidth={2.5} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Información general */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardContent className="pt-4">
                    <h3 className="font-semibold mb-2 text-sm text-gray-600">
                      Fecha
                    </h3>
                    <p className="text-sm">
                      {format(
                        toJsDate(selectedSale.created_at),
                        "dd 'de' MMMM 'de' yyyy, HH:mm",
                        { locale: es }
                      )}
                    </p>
                  </CardContent>
                </Card>

                {(() => {
                  const customer = selectedSale.customer;
                  const webCustomer = selectedSale.sale_number.startsWith(
                    "WEB-"
                  )
                    ? extractCustomerInfoFromNotes(selectedSale.notes || "")
                    : null;

                  if (customer || webCustomer) {
                    return (
                      <Card>
                        <CardContent className="pt-4">
                          <div className="flex justify-between items-start mb-2">
                            <h3 className="font-semibold text-sm text-gray-600">
                              Cliente
                            </h3>
                            {selectedSale.sale_number.startsWith("WEB-") && (
                              <span className="text-xs bg-brand text-white px-2 py-0.5 rounded">
                                Venta Web
                              </span>
                            )}
                          </div>
                          <p className="font-medium">
                            {customer?.name || webCustomer?.name}
                          </p>
                          {(customer?.phone || webCustomer?.phone) && (
                            <p className="text-sm text-gray-500">
                              {customer?.phone || webCustomer?.phone}
                            </p>
                          )}
                          {(customer?.email || webCustomer?.email) && (
                            <p className="text-sm text-gray-500">
                              {customer?.email || webCustomer?.email}
                            </p>
                          )}
                          {customer && (
                            <p className="text-xs text-brand mt-1">
                              {customer.loyalty_points} puntos de lealtad
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    );
                  }
                  return null;
                })()}

                <Card>
                  <CardContent className="pt-4">
                    <h3 className="font-semibold mb-2 text-sm text-gray-600">
                      Cajero
                    </h3>
                    <p className="text-sm">
                      {selectedSale.cashier_name || selectedSale.cashier?.full_name || "N/A"}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-4">
                    <h3 className="font-semibold mb-2 text-sm text-gray-600">
                      Método de Pago
                    </h3>
                    <p className="text-sm capitalize">
                      {selectedSale.payment_method}
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Productos comprados */}
              <div>
                <h3 className="font-semibold mb-3 text-lg">
                  Productos Comprados
                </h3>
                <div className="border rounded-lg overflow-x-auto">
                  <table className="w-full min-w-[500px]">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left py-3 px-4 text-sm font-semibold whitespace-nowrap">
                          Producto
                        </th>
                        <th className="text-center py-3 px-4 text-sm font-semibold whitespace-nowrap">
                          Cantidad
                        </th>
                        <th className="text-right py-3 px-4 text-sm font-semibold whitespace-nowrap">
                          Precio Unit.
                        </th>
                        <th className="text-right py-3 px-4 text-sm font-semibold whitespace-nowrap">
                          Subtotal
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedSale.items && selectedSale.items.length > 0 ? (
                        selectedSale.items.map((item: SaleItemWithProduct) => (
                          <tr key={item.id} className="border-t">
                            <td className="py-3 px-4">
                              <p className="font-medium text-sm">
                                {item.product?.name || "Producto no disponible"}
                              </p>
                              {item.product?.barcode && (
                                <p className="text-xs text-gray-500">
                                  Código: {item.product.barcode}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {item.quantity}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {formatCurrency(item.unit_price)}
                            </td>
                            <td className="py-3 px-4 text-right font-semibold">
                              {formatCurrency(item.subtotal)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-4 text-center text-gray-500 text-sm"
                          >
                            No hay productos en esta venta
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totales */}
              <div className="border-t pt-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Subtotal:</span>
                    <span>{formatCurrency(selectedSale.subtotal)}</span>
                  </div>
                  {selectedSale.discount > 0 && (
                    <div className="flex justify-between text-sm text-green-600">
                      <span>Descuento:</span>
                      <span>-{formatCurrency(selectedSale.discount)}</span>
                    </div>
                  )}
                  {selectedSale.shipping_cost !== undefined &&
                    selectedSale.shipping_cost > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">Envío a domicilio:</span>
                        <span>{formatCurrency(selectedSale.shipping_cost)}</span>
                      </div>
                    )}
                  {selectedSale.payment_reference && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Referencia de pago:</span>
                      <span className="font-mono">
                        {selectedSale.payment_reference}
                      </span>
                    </div>
                  )}
                  {(selectedSale.points_earned ?? 0) > 0 && (
                      <div className="flex justify-between text-sm text-brand">
                        <span>Puntos ganados:</span>
                        <span className="font-semibold">
                          +{selectedSale.points_earned} puntos
                        </span>
                      </div>
                    )}
                  <div className="flex justify-between text-lg font-bold pt-2 border-t">
                    <span>Total:</span>
                    <span className="text-green-600">
                      {formatCurrency(selectedSale.total)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Explicación en palabras sencillas de los datos de esta página */}
      <PageGlossary
        storageKey="sales"
        items={[
          {
            term: "Monto total",
            meaning: "Suma de lo vendido, sin restar costos.",
          },
          {
            term: "Promedio por venta",
            meaning: "Cuánto gasta un cliente por compra, en promedio.",
          },
          {
            term: "Dinero recibido",
            meaning: "Lo que entró en efectivo, Nequi y otros medios, más los abonos de fiado. No incluye lo fiado.",
          },
          {
            term: "Estado",
            meaning: "En el fiado: pendiente (no ha pagado), parcial (abonó) o pagado.",
          },
        ]}
      />
    </div>
  );
}

export default function SalesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <p className="text-gray-500">Cargando ventas...</p>
        </div>
      }
    >
      <SalesContent />
    </Suspense>
  );
}
