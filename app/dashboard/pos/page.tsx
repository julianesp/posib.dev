"use client";

import HelpButton from "@/components/help/HelpButton";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { useUser } from "@clerk/nextjs";
import Image from "next/image";
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  DollarSign,
  User,
  X,
  Package,
  Scan,
  Camera,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  HandCoins,
} from "lucide-react";
// import { HelpCircle } from 'lucide-react'; // COMENTADO: Tour deshabilitado
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getProducts,
  createProduct,
  getCustomers,
  getCustomerById,
  createCustomer,
  getCategories,
  createSale,
  getUserProfile,
  getActiveOffers,
  getSelectedTenantId,
  Offer,
} from "@/lib/cloudflare-api";
import {
  Product,
  Customer,
  Category,
  Sale,
  SaleItemWithProduct,
  UserProfile,
  tracksInventory,
  isProductActive,
} from "@/lib/types";
import { cn, formatCurrency } from "@/lib/utils";
import {
  calculatePointsForPurchase,
  canRedeemDiscount,
  getPointsMilestoneMessage,
  REWARD_CONSTANTS,
} from "@/lib/loyalty-helpers";
import {
  canCustomerGetCredit,
} from "@/lib/cloudflare-credit-helpers";
import { posibLogoIconHtml } from "@/components/brand/posib-logo-html";
import Swal from "@/lib/sweetalert";
import { toast } from "sonner";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { posBeep, speakSaleTotal } from "@/lib/a11y-audio";
import { BarcodeScannerZXing } from "@/components/products/barcode-scanner-zxing";
import { InvoiceModal } from "@/components/sales/invoice-modal";
import { UnitSelectorModal } from "@/components/pos/unit-selector-modal";
import { getLastScanner, setLastScanner } from "@/lib/scanner-preference";
import { WeightSaleModal } from "@/components/pos/weight-sale-modal";
import { CashChangeModal } from "@/components/pos/cash-change-modal";
import { PriceListToggle } from "@/components/pos/price-list-toggle";
import {
  PRICE_LISTS,
  priceListsEnabled,
  productForPriceList,
  repriceCartLine,
  type PriceList,
} from "@/lib/price-lists";
import { normalizeOnlineMarkup } from "@/lib/online-price";
import { NequiQrButton } from "@/components/pos/nequi-qr-button";
import { NequiQrNotice } from "@/components/pos/nequi-qr-notice";
import { isSoldByWeight, weightUnitOf, formatWeight, lineAmount } from "@/lib/weight";
import { CashRegisterControl } from "@/components/pos/cash-register-control";
import { PosCalculator } from "@/components/pos/pos-calculator";
import { recordTool } from "@/lib/usage";
import { WHATSAPP_AUTO } from "@/lib/whatsapp-auto";
import { posProductImageUrl, posProductImageUrls } from "@/lib/product-image";
import { AccessibilityMenu } from "@/components/a11y/AccessibilityMenu";
import Link from "next/link";
import { normalizeBarcode, barcodeEquals } from "@/lib/barcode-utils";
import {
  cacheCollection,
  readCachedCollection,
  queueSale,
} from "@/lib/offline-store";
import { OfflineReadyButton } from "@/components/pos/offline-ready-button";
import { CustomerCaptureHint } from "@/components/pos/customer-capture-hint";
import { newOfflineSaleId } from "@/lib/offline-sync";
import { formatStock, plural as pluralName, sellableStock, stockQuantityOf } from "@/lib/stock-format";
import {
  cachePosPageForOffline,
  cacheProductImagesForOffline,
  isOfflineMode,
  isOfflineNow,
  requestPersistentStorage,
  useOfflineMode,
  writeOfflineReady,
} from "@/lib/offline-mode";
import { categoryInitials } from "@/lib/category-initials";

interface CartItem {
  product: Product;
  quantity: number;
  originalPrice?: number;
  discountPercentage?: number;
  hasOffer?: boolean;
  isUnitSale?: boolean; // Indica si se vende por unidades sueltas
  effectivePrice?: number; // Precio efectivo (por unidad o paquete)
}

type PosPaymentMethod =
  "efectivo" | "nequi" | "tarjeta" | "transferencia" | "credito";

// Venta en espera: cada pestaña del POS guarda su propio carrito, cliente y pago,
// para atender a varios clientes a la vez sin perder lo que ya se marcó.
interface HeldSale {
  id: string;
  number: number;
  cart: CartItem[];
  customer: Customer | null;
  paymentMethod: PosPaymentMethod;
  creditDays: number;
  canRedeem: boolean;
  applyDiscount: boolean;
  discountAmount: number;
  /** Lista de precios de esta venta (1 local, 2 por fuera). Ventas viejas: 1. */
  priceList?: PriceList;
}

const MAX_HELD_SALES = 8;

/** Tarjetas de producto que la grilla del POS dibuja por tanda. */
const PRODUCTS_PAGE = 48;

// Modo práctica (ver POSPage): claves en sessionStorage y prefijo de los
// productos temporales que se crean sin guardarse en el inventario.
const PRACTICE_MODE_KEY = "pos_practice_mode";
const PRACTICE_COUNT_KEY = "pos_practice_count";
const PRACTICE_ID_PREFIX = "practica-";
const isPracticeProduct = (p: Product) => p.id.startsWith(PRACTICE_ID_PREFIX);

/** Se muestra en el POS: activo y con stock (o sin control de inventario). */
const isSellable = (p: Product) =>
  isProductActive(p) && (p.stock > 0 || !tracksInventory(p));

const newHeldSale = (number: number, id?: string): HeldSale => ({
  id: id ?? `venta-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  number,
  cart: [],
  customer: null,
  paymentMethod: "efectivo",
  creditDays: 7,
  canRedeem: false,
  applyDiscount: false,
  discountAmount: 0,
  priceList: 1,
});

export default function POSPage() {
  const { getToken } = useAuth();

  const { user } = useUser();
  // Arrancó sin internet (corte de luz): se lee todo de la copia local.
  const offlineMode = useOfflineMode();
  const [products, setProducts] = useState<Product[]>([]);
  const [hasAnyProducts, setHasAnyProducts] = useState(true); // Track if user has ANY products
  const [cart, setCart] = useState<CartItem[]>([]);
  // En el celular el carrito es un panel lateral que se abre con un botón
  const [cartOpen, setCartOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  // El campo del lector USB NO es un estado de React: el lector "teclea" el
  // código dígito por dígito y con un estado cada dígito redibujaba el POS
  // completo (con miles de productos tardaba más de 10 s en un portátil
  // sencillo). Se lee y se limpia directamente en el input.
  const setBarcodeInput = (value: string) => {
    if (barcodeRef.current) barcodeRef.current.value = value;
  };
  const [activeOffers, setActiveOffers] = useState<Offer[]>([]);
  const [paymentMethod, setPaymentMethod] =
    useState<PosPaymentMethod>("efectivo");
  const [creditDays, setCreditDays] = useState<number>(7); // Plazo por defecto: 7 días
  const [processing, setProcessing] = useState(false);
  // Modal de cobro con QR (Nequi/Daviplata/transferencia)
  const [showQrModal, setShowQrModal] = useState(false);
  // Si el QR grande se abrió desde el carrito con otro método de pago, al
  // cancelar se vuelve a ese método.
  const qrPrevPaymentMethod = useRef<PosPaymentMethod | null>(null);
  // "¿Con cuánto paga?": ayuda para calcular el cambio en efectivo
  const [showCashChange, setShowCashChange] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null,
  );
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [canRedeem, setCanRedeem] = useState(false);
  const [applyDiscount, setApplyDiscount] = useState(false);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  // Lista de clientes desplegable: se cierra al tocar afuera o con Escape.
  const customerPickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showCustomerSearch) return;
    const close = () => {
      setShowCustomerSearch(false);
      setCustomerSearchTerm("");
      setShowNewCustomerForm(false);
    };
    const onPointer = (e: PointerEvent) => {
      if (!customerPickerRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [showCustomerSearch]);
  const [newCustomerData, setNewCustomerData] = useState({
    name: "",
    phone: "",
    email: "",
    whatsappOptIn: false,
    whatsappPromoOptIn: false,
  });
  const [scanSuccess, setScanSuccess] = useState(false);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [showBarcodeInput, setShowBarcodeInput] = useState(false); // Mostrar input para lector USB
  const [lastCameraScannedCode, setLastCameraScannedCode] =
    useState<string>("");
  const barcodeRef = useRef<HTMLInputElement>(null);

  // Al entrar se abre solo el último lector que leyó un código en este
  // dispositivo (lib/scanner-preference.ts), para no tener que tocar
  // "Lector USB" o "Cámara" en cada venta.
  useEffect(() => {
    const last = getLastScanner();
    if (last === "usb") {
      // Leer localStorage solo puede hacerse tras montar (SSR)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShowBarcodeInput(true);
      const t = setTimeout(() => barcodeRef.current?.focus(), 100);
      return () => clearTimeout(t);
    }
    if (last === "camera") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShowCameraScanner(true);
    }
  }, []);

  // Estados para la factura
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [lastSaleItems, setLastSaleItems] = useState<SaleItemWithProduct[]>([]);
  const [lastSaleCustomer, setLastSaleCustomer] = useState<Customer | null>(
    null,
  );
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  // Lista de precios con la que se vende: Lista 1 (local) por defecto; Lista 2
  // (por fuera) solo si la tienda tiene listas (migración 049).
  const [priceList, setPriceList] = useState<PriceList>(1);
  const priceListsOn = priceListsEnabled(userProfile);
  const activePriceList: PriceList = priceListsOn ? priceList : 1;
  const list2Markup = normalizeOnlineMarkup(userProfile?.store_online_markup);
  const priceForList = (product: Product): Product =>
    productForPriceList(product, activePriceList, list2Markup);

  // Estados para el modal de selección de unidades
  const [showUnitSelector, setShowUnitSelector] = useState(false);
  const [selectedProductForUnits, setSelectedProductForUnits] =
    useState<Product | null>(null);

  // Venta por peso (frutas y verduras): producto abierto en la ventana de peso
  const [weightProduct, setWeightProduct] = useState<Product | null>(null);

  // Estados para el registro rápido de un producto no encontrado
  const [showQuickRegister, setShowQuickRegister] = useState(false);
  const [quickRegisterSaving, setQuickRegisterSaving] = useState(false);
  const [quickRegisterData, setQuickRegisterData] = useState({
    barcode: "",
    name: "",
    sale_price: "",
    cost_price: "",
    stock: "",
  });
  // "Sin inventario": producto suelto (sin código) que se vende sin llevar stock
  const [quickNoInventory, setQuickNoInventory] = useState(false);

  // Estado para animación del carrito al agregar producto
  const [cartBump, setCartBump] = useState(false);
  const [floatingProducts, setFloatingProducts] = useState<Set<string>>(
    new Set(),
  );
  const cartIconRef = useRef<HTMLDivElement>(null);
  // En escritorio la tarjeta del carrito mide exactamente lo que queda de
  // pantalla debajo de su posición actual, para que "Procesar Venta" quede
  // pegado abajo y siempre visible (medido, no calculado a ojo con vh).
  const cartCardRef = useRef<HTMLDivElement>(null);
  const [cartCardHeight, setCartCardHeight] = useState<number | undefined>();
  useEffect(() => {
    const STICKY_TOP = 8; // = lg:top-2
    const update = () => {
      const el = cartCardRef.current;
      if (!el || !window.matchMedia("(min-width: 1024px)").matches) {
        setCartCardHeight(undefined);
        return;
      }
      const top = Math.max(el.getBoundingClientRect().top, STICKY_TOP);
      setCartCardHeight(
        Math.max(360, Math.floor(window.innerHeight - top - 16)),
      );
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    // El scroll ocurre dentro de <main>: no burbujea, se escucha en captura
    window.addEventListener("scroll", update, true);
    // La posición de la tarjeta también cambia sin scroll ni resize (avisos
    // que aparecen arriba, carga del catálogo, cambio de pestaña...): se
    // vuelve a medir al cambiar el tamaño del contenido y cada medio segundo.
    const main = cartCardRef.current?.closest("main");
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (main) observer?.observe(main);
    observer?.observe(document.body);
    const interval = window.setInterval(update, 500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(interval);
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, []);

  // Modo práctica: las ventas se simulan en el navegador. No se guardan en el
  // Worker, no descuentan inventario, no suman puntos ni deuda y no aparecen en
  // los reportes. Sirve para aprender a usar el POS (o enseñarle a un empleado)
  // sin tocar los datos reales. Vive en sessionStorage: al cerrar el navegador
  // vuelve el modo normal, para que nadie se quede vendiendo "de mentiras".
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceCount, setPracticeCount] = useState(0);
  useEffect(() => {
    try {
      setPracticeMode(sessionStorage.getItem(PRACTICE_MODE_KEY) === "1");
      setPracticeCount(
        Number(sessionStorage.getItem(PRACTICE_COUNT_KEY) || "0") || 0,
      );
    } catch {
      /* sin sessionStorage: modo normal */
    }
  }, []);
  const togglePracticeMode = async () => {
    const next = !practiceMode;
    if (next) {
      const result = await Swal.custom({
        title: "Modo práctica",
        html: `
          <div class="text-left space-y-2 text-sm text-gray-800">
            <p>Vende como siempre para aprender o enseñarle a alguien a usar el sistema.</p>
            <ul class="list-disc pl-5 space-y-1">
              <li>Las ventas <strong>no se guardan</strong> ni aparecen en reportes.</li>
              <li><strong>No se descuenta inventario</strong>, ni se suman puntos o fiados.</li>
              <li>Los productos que registres aquí son temporales.</li>
            </ul>
            <p class="text-xs">Recuerda salir del modo práctica antes de atender clientes de verdad.</p>
          </div>
        `,
        icon: "info",
        showCancelButton: true,
        confirmButtonText: "Empezar a practicar",
        cancelButtonText: "Cancelar",
      });
      if (!result.isConfirmed) return;
    }
    if (next) recordTool("practica");
    setPracticeMode(next);
    try {
      if (next) sessionStorage.setItem(PRACTICE_MODE_KEY, "1");
      else sessionStorage.removeItem(PRACTICE_MODE_KEY);
    } catch {
      /* ignorar */
    }
    if (!next) {
      // Al salir se vacía el carrito: puede tener productos temporales.
      setCart([]);
      setSelectedCustomer(null);
      setApplyDiscount(false);
      setDiscountAmount(0);
      setProducts((prev) => prev.filter((p) => !isPracticeProduct(p)));
      toast.success("Modo práctica desactivado: las ventas vuelven a ser reales");
    }
  };

  // Ventas en espera (pestañas). La pestaña activa vive en los estados de arriba
  // (cart, selectedCustomer, paymentMethod...); heldSales guarda las demás.
  const [heldSales, setHeldSales] = useState<HeldSale[]>(() => [
    newHeldSale(1, "venta-1"),
  ]);
  const [activeSaleId, setActiveSaleId] = useState("venta-1");
  const [heldSalesRestored, setHeldSalesRestored] = useState(false);
  const heldSalesRef = useRef(heldSales);
  const activeSaleIdRef = useRef(activeSaleId);
  useEffect(() => {
    heldSalesRef.current = heldSales;
    activeSaleIdRef.current = activeSaleId;
  }, [heldSales, activeSaleId]);
  // Stock más reciente por producto. El carrito guarda una copia del producto y,
  // con varias ventas abiertas, otra pestaña pudo vender del mismo producto.
  const latestStockRef = useRef<Map<string, number>>(new Map());

  const heldSalesStorageKey = () =>
    `pos_held_sales_${user?.id ?? "anon"}_${getSelectedTenantId() ?? "default"}`;

  const snapshotActiveSale = () => ({
    cart,
    customer: selectedCustomer,
    paymentMethod,
    creditDays,
    canRedeem,
    applyDiscount,
    discountAmount,
    priceList,
  });

  const withFreshStock = (items: CartItem[]) =>
    items.map((item) => {
      const stock = latestStockRef.current.get(item.product.id);
      return stock === undefined
        ? item
        : { ...item, product: { ...item.product, stock } };
    });

  const loadHeldSale = (sale: HeldSale) => {
    setCart(withFreshStock(sale.cart));
    setSelectedCustomer(sale.customer);
    setPaymentMethod(sale.paymentMethod);
    setCreditDays(sale.creditDays);
    setCanRedeem(sale.canRedeem);
    setApplyDiscount(sale.applyDiscount);
    setDiscountAmount(sale.discountAmount);
    setPriceList(sale.priceList === 2 ? 2 : 1);
    setActiveSaleId(sale.id);
    setShowCustomerSearch(false);
    setCustomerSearchTerm("");
    setTimeout(() => barcodeRef.current?.focus(), 50);
  };

  const switchHeldSale = (id: string) => {
    if (id === activeSaleId || processing) return;
    const target = heldSales.find((s) => s.id === id);
    if (!target) return;
    setHeldSales((prev) =>
      prev.map((s) =>
        s.id === activeSaleId ? { ...s, ...snapshotActiveSale() } : s,
      ),
    );
    loadHeldSale(target);
  };

  const addHeldSale = () => {
    if (processing) return;
    if (heldSales.length >= MAX_HELD_SALES) {
      Swal.warning(
        `Puedes tener hasta ${MAX_HELD_SALES} ventas abiertas a la vez`,
        "Demasiadas ventas abiertas",
      );
      return;
    }
    const fresh = newHeldSale(Math.max(...heldSales.map((s) => s.number)) + 1);
    setHeldSales((prev) => [
      ...prev.map((s) =>
        s.id === activeSaleId ? { ...s, ...snapshotActiveSale() } : s,
      ),
      fresh,
    ]);
    loadHeldSale(fresh);
  };

  // Quita una pestaña. Si era la activa, pasa a la vecina; si era la última, deja una vacía.
  // Usa refs porque se llama también al terminar una venta (después de un await).
  const removeHeldSale = (id: string) => {
    const current = heldSalesRef.current;
    let remaining = current.filter((s) => s.id !== id);
    // Si queda una sola venta, la numeración vuelve a empezar ("Cliente 1")
    if (remaining.length === 1) remaining = [{ ...remaining[0], number: 1 }];
    if (remaining.length === 0) {
      const fresh = newHeldSale(1);
      setHeldSales([fresh]);
      loadHeldSale(fresh);
      return;
    }
    setHeldSales(remaining);
    if (id === activeSaleIdRef.current) {
      const index = current.findIndex((s) => s.id === id);
      loadHeldSale(remaining[Math.min(index, remaining.length - 1)]);
    }
  };

  const closeHeldSale = async (id: string) => {
    if (processing) return;
    const sale = heldSales.find((s) => s.id === id);
    if (!sale) return;
    const isActive = id === activeSaleId;
    const items = isActive ? cart : sale.cart;
    const customer = isActive ? selectedCustomer : sale.customer;
    if (items.length > 0) {
      const confirmed = await Swal.confirm(
        items.length === 1
          ? "Se descartará el producto de esta venta."
          : `Se descartarán los ${items.length} productos de esta venta.`,
        `¿Cerrar la venta de ${customer?.name ?? `Cliente ${sale.number}`}?`,
        { confirmText: "Sí, cerrar" },
      );
      if (!confirmed) return;
    }
    removeHeldSale(id);
  };

  // Tira de pestañas: se desplaza de lado sin barra visible, con flechas laterales
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [tabsScroll, setTabsScroll] = useState({
    overflow: false,
    left: false,
    right: false,
  });

  const updateTabsScroll = useCallback(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const next = {
      overflow: el.scrollWidth > el.clientWidth + 1,
      left: el.scrollLeft > 1,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    };
    setTabsScroll((prev) =>
      prev.overflow === next.overflow &&
      prev.left === next.left &&
      prev.right === next.right
        ? prev
        : next,
    );
  }, []);

  const scrollTabs = (direction: -1 | 1) => {
    const el = tabsScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.7, behavior: "smooth" });
  };

  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(updateTabsScroll);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateTabsScroll]);

  // Al cambiar o abrir una venta, dejar su pestaña a la vista
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      tabsScrollRef.current
        ?.querySelector(`[data-sale-id="${activeSaleId}"]`)
        ?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "smooth",
        });
      updateTabsScroll();
    });
    return () => cancelAnimationFrame(frame);
  }, [activeSaleId, heldSales.length, updateTabsScroll]);

  // Restaurar las ventas abiertas guardadas en este navegador (por cuenta y tienda)
  useEffect(() => {
    if (!user?.id) return;
    try {
      const raw = localStorage.getItem(heldSalesStorageKey());
      if (raw) {
        const data = JSON.parse(raw) as {
          activeId?: string;
          sales?: HeldSale[];
        };
        if (Array.isArray(data.sales) && data.sales.length > 0) {
          // Restaurar desde localStorage solo puede hacerse tras montar (SSR)
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setHeldSales(data.sales);
          loadHeldSale(
            data.sales.find((s) => s.id === data.activeId) ?? data.sales[0],
          );
        }
      }
    } catch {
      // Sin acceso a localStorage: se arranca con una venta vacía
    }
    setHeldSalesRestored(true);
    // Solo al cargar la cuenta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Guardar las ventas abiertas para no perderlas si se recarga la página
  useEffect(() => {
    if (!heldSalesRestored) return;
    try {
      const sales = heldSales.map((s) =>
        s.id === activeSaleId ? { ...s, ...snapshotActiveSale() } : s,
      );
      const hasContent =
        sales.length > 1 || sales.some((s) => s.cart.length > 0 || s.customer);
      if (hasContent) {
        localStorage.setItem(
          heldSalesStorageKey(),
          JSON.stringify({ activeId: activeSaleId, sales }),
        );
      } else {
        localStorage.removeItem(heldSalesStorageKey());
      }
    } catch {
      // Sin acceso a localStorage: las ventas siguen en memoria
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    heldSalesRestored,
    heldSales,
    activeSaleId,
    cart,
    selectedCustomer,
    paymentMethod,
    creditDays,
    canRedeem,
    applyDiscount,
    discountAmount,
    priceList,
  ]);

  // Mientras se guarda una venta, el navegador pregunta antes de recargar o
  // cerrar (botón Actualizar incluido): cortar a mitad podría dejarla sin saber
  // si quedó guardada. El carrito en sí ya se guarda en este equipo (arriba).
  useEffect(() => {
    if (!processing) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [processing]);

  const handleCreateCustomer = async () => {
    // Validar nombre
    if (!newCustomerData.name.trim()) {
      Swal.warning("Debes ingresar el nombre del cliente", "Nombre requerido");
      return;
    }

    // Email y teléfono son opcionales (hay clientes sin celular);
    // si se escriben, se revisa el formato.
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (newCustomerData.email.trim() && !emailRegex.test(newCustomerData.email.trim())) {
      Swal.warning("Por favor ingresa un email válido", "Email inválido");
      return;
    }

    // Validar que el teléfono tenga al menos 7 dígitos
    const phoneDigits = newCustomerData.phone.replace(/\D/g, "");
    if (newCustomerData.phone.trim() && phoneDigits.length < 7) {
      Swal.warning(
        "El teléfono debe tener al menos 7 dígitos",
        "Teléfono inválido",
      );
      return;
    }

    try {
      const customerData: Partial<Customer> = {
        name: newCustomerData.name.trim(),
        phone: newCustomerData.phone.trim() || undefined,
        email: newCustomerData.email.trim() || undefined,
        loyalty_points: 0,
        whatsapp_opt_in: newCustomerData.whatsappOptIn ? 1 : 0,
        whatsapp_promo_opt_in: newCustomerData.whatsappPromoOptIn ? 1 : 0,
      };

      const newCustomer = await createCustomer(customerData, getToken);

      Swal.success(
        `${newCustomer.name} ha sido agregado exitosamente`,
        "Cliente creado",
      );

      // Seleccionar automáticamente el nuevo cliente
      setSelectedCustomer(newCustomer);

      // Limpiar el formulario y cerrarlo
      setNewCustomerData({ name: "", phone: "", email: "", whatsappOptIn: false, whatsappPromoOptIn: false });
      setShowNewCustomerForm(false);
      setShowCustomerSearch(false);

      // Actualizar lista de clientes
      await fetchCustomers();
    } catch (error) {
      console.error("Error creating customer:", error);
      // Mostrar el mensaje de error específico del backend
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Por favor verifica los datos ingresados";
      Swal.error(errorMessage, "Error al crear cliente");
    }
  };

  const fetchOffers = useCallback(async () => {
    try {
      if (isOfflineMode()) throw new Error("sin internet");
      const offers = await getActiveOffers(getToken);
      setActiveOffers(offers || []);
      cacheCollection("offers", offers || []);
      return true;
    } catch (error) {
      console.error("Error fetching offers:", error);
      // Sin conexión: usar las últimas ofertas guardadas (o ninguna).
      // Esto permite que el POS funcione normalmente sin ofertas
      setActiveOffers(await readCachedCollection<Offer>("offers"));
      return false;
    }
  }, [getToken]);

  const offersByProduct = React.useMemo(() => {
    const map = new Map<string, Offer>();
    for (const offer of activeOffers) {
      if (offer.is_active === 1 && !map.has(offer.product_id)) {
        map.set(offer.product_id, offer);
      }
    }
    return map;
  }, [activeOffers]);
  const getProductOffer = useCallback(
    (productId: string): Offer | undefined => offersByProduct.get(productId),
    [offersByProduct],
  );

  const getProductWithOffer = useCallback(
    (product: Product): Product => {
      const offer = getProductOffer(product.id);
      if (offer && offer.discount_percentage > 0) {
        const discountAmount =
          (product.sale_price * offer.discount_percentage) / 100;
        return {
          ...product,
          sale_price: product.sale_price - discountAmount,
        };
      }
      return product;
    },
    [getProductOffer],
  );

  const fetchProducts = useCallback(async () => {
    try {
      if (isOfflineMode()) throw new Error("sin internet");
      const raw = (await getProducts(getToken)) as Product[];

      // Normalizar sell_by_unit: SQLite devuelve 0/1, necesitamos boolean
      const data = raw.map((p) => ({ ...p, sell_by_unit: !!p.sell_by_unit }));

      // Guardar en caché para poder consultar productos sin conexión.
      cacheCollection("products", data);

      latestStockRef.current = new Map(data.map((p) => [p.id, p.stock]));

      // Verificar si hay productos en el sistema (antes de filtrar por stock)
      setHasAnyProducts(data.length > 0);

      // Productos vendibles: activos y con stock (o sin control de inventario)
      const productsInStock = data.filter(isSellable);
      // Ordenar por nombre manualmente
      productsInStock.sort((a, b) => a.name.localeCompare(b.name));
      setProducts(productsInStock);
      return data.length;
    } catch (error) {
      console.error("Error fetching products:", error);
      // Sin conexión: leer el último catálogo cacheado.
      const cached = await readCachedCollection<Product>("products");
      if (cached.length > 0) {
        const data = cached.map((p) => ({
          ...p,
          sell_by_unit: !!p.sell_by_unit,
        }));
        latestStockRef.current = new Map(data.map((p) => [p.id, p.stock]));
        setHasAnyProducts(data.length > 0);
        const productsInStock = data.filter(isSellable);
        productsInStock.sort((a, b) => a.name.localeCompare(b.name));
        setProducts(productsInStock);
      }
      return null;
    }
  }, [getToken]);

  const fetchCustomers = useCallback(async () => {
    try {
      if (isOfflineMode()) throw new Error("sin internet");
      const data = (await getCustomers(getToken)) as Customer[];
      data.sort((a, b) => a.name.localeCompare(b.name));
      cacheCollection("customers", data);
      setCustomers(data);
      return data.length;
    } catch (error) {
      console.error("Error fetching customers:", error);
      const cached = await readCachedCollection<Customer>("customers");
      if (cached.length > 0) setCustomers(cached);
      return null;
    }
  }, [getToken]);

  const fetchCategories = useCallback(async () => {
    try {
      if (isOfflineMode()) throw new Error("sin internet");
      const data = (await getCategories(getToken)) as Category[];
      data.sort((a, b) => a.name.localeCompare(b.name));
      cacheCollection("categories", data);
      setCategories(data);
      return true;
    } catch (error) {
      console.error("Error fetching categories:", error);
      const cached = await readCachedCollection<Category>("categories");
      if (cached.length > 0) setCategories(cached);
      return false;
    }
  }, [getToken]);

  // Cargar perfil de usuario
  const fetchUserProfile = useCallback(async () => {
    try {
      if (isOfflineMode()) throw new Error("sin internet");
      const profile = await getUserProfile(getToken);
      setUserProfile(profile);
    } catch (error) {
      console.error("Error fetching user profile:", error);
      // Sin internet: el perfil que guardó el layout en la última carga.
      try {
        const raw = localStorage.getItem("posib-profile-cache");
        const cached = raw ? JSON.parse(raw)?.profile : null;
        if (cached) setUserProfile(cached as UserProfile);
      } catch {
        // Sin copia del perfil: el POS sigue funcionando.
      }
    }
  }, [getToken]);

  // Deja este equipo listo para abrir el POS sin internet: guarda la página
  // (service worker) y anota cuándo se guardó el catálogo.
  const markOfflineReady = useCallback(
    async (productCount: number, customerCount: number) => {
      const pageOk = await cachePosPageForOffline();
      await requestPersistentStorage();
      // Fotos de los productos para verlas sin internet: en segundo plano y
      // solo las que falten, para no demorar el POS.
      readCachedCollection<Product>("products")
        .then((list) => cacheProductImagesForOffline(posProductImageUrls(list)))
        .catch(() => {});
      if (!pageOk) return false;
      writeOfflineReady({
        at: Date.now(),
        tenantId: getSelectedTenantId(),
        products: productCount,
        customers: customerCount,
      });
      return true;
    },
    [],
  );

  // Botón "Preparar sin internet": vuelve a bajar todo y guarda la copia.
  const prepareOffline = async () => {
    if (isOfflineNow()) return false;
    const [productCount, customerCount] = await Promise.all([
      fetchProducts(),
      fetchCustomers(),
      fetchCategories(),
      fetchOffers(),
      fetchUserProfile(),
    ]);
    if (productCount === null || customerCount === null) return false;
    return markOfflineReady(productCount, customerCount);
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchProducts(),
      fetchCustomers(),
      fetchCategories(),
      fetchOffers(),
      fetchUserProfile(),
    ]).then(([productCount, customerCount]) => {
      // Cada vez que el POS abre con internet, la copia local se actualiza sola.
      if (cancelled || isOfflineNow()) return;
      if (productCount !== null && customerCount !== null) {
        markOfflineReady(productCount, customerCount);
      }
    });
    // Auto-focus en el input de código de barras
    barcodeRef.current?.focus();
    return () => {
      cancelled = true;
    };
  }, [
    fetchOffers,
    fetchProducts,
    fetchCustomers,
    fetchCategories,
    fetchUserProfile,
    markOfflineReady,
  ]);

  // Si se detecta el arranque sin internet después de montar (las llamadas a
  // la API pudieron quedarse esperando a Clerk), se recarga desde la copia.
  useEffect(() => {
    if (!offlineMode) return;
    fetchProducts();
    fetchCustomers();
    fetchCategories();
    fetchOffers();
    fetchUserProfile();
  }, [
    offlineMode,
    fetchOffers,
    fetchProducts,
    fetchCustomers,
    fetchCategories,
    fetchUserProfile,
  ]);

  const handleBarcodeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const barcodeInput = barcodeRef.current?.value ?? "";
    if (!barcodeInput.trim()) return;

    console.log("🔍 [LECTOR USB] Código recibido:", barcodeInput);
    setLastScanner("usb");

    // 🔧 Normalizar el código de barras con la función centralizada
    const scannedBarcode = normalizeBarcode(barcodeInput);
    console.log("🔧 [LECTOR USB] Código normalizado:", scannedBarcode);

    if (!scannedBarcode) {
      posBeep("error");
      Swal.error("El código de barras no es válido", "Código inválido");
      setBarcodeInput("");
      barcodeRef.current?.focus();
      return;
    }

    // 🔧 Buscar usando comparación normalizada
    let product = products.find((p) =>
      barcodeEquals(p.barcode, scannedBarcode),
    );

    // Si no se encuentra en productos disponibles, buscar en todos los productos
    if (!product) {
      console.log(
        "⚠️ [LECTOR USB] No encontrado en productos disponibles, buscando en todos...",
      );
      try {
        const allProducts = (await getProducts(getToken)) as Product[];
        product = allProducts.find((p) =>
          barcodeEquals(p.barcode, scannedBarcode),
        );

        // Si se encuentra pero no tiene stock
        if (product && product.stock <= 0 && tracksInventory(product)) {
          console.log("❌ [LECTOR USB] Producto encontrado pero sin stock");
          posBeep("error");
          Swal.error(
            `${product.name} no tiene unidades disponibles (Stock: ${product.stock})`,
            "Producto sin stock",
          );
          setBarcodeInput("");
          barcodeRef.current?.focus();
          return;
        }
      } catch (error) {
        console.error("Error fetching all products:", error);
      }
    }

    if (product) {
      console.log("✅ [LECTOR USB] Producto encontrado:", product.name);
      // Efecto visual de éxito
      setScanSuccess(true);
      setTimeout(() => setScanSuccess(false), 500);

      addToCart(product);
      setBarcodeInput("");

      // Toast pequeño y no intrusivo
      posBeep("ok");
      Swal.productAdded(product.name, 1);
    } else {
      console.log("❌ [LECTOR USB] Producto NO encontrado en ninguna lista");
      posBeep("error");
      const result = await Swal.custom({
        title: "Producto no encontrado",
        html: `<p>El código <strong>${scannedBarcode}</strong> no está registrado.</p><p class="text-sm text-gray-800 mt-2">¿Deseas registrarlo ahora para venderlo?</p>`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Registrar producto",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#155dfc",
      });
      if (result.isConfirmed) {
        openQuickRegister({ barcode: scannedBarcode });
      }
    }
    setBarcodeInput("");
    barcodeRef.current?.focus();
  };

  const handleCameraScan = async (barcode: string) => {
    if (!barcode.trim()) return;

    console.log("📷 [CÁMARA] Código recibido:", barcode);
    setLastScanner("camera");

    // 🔧 Normalizar el código de barras con la función centralizada
    const scannedBarcode = normalizeBarcode(barcode);
    console.log("🔧 [CÁMARA] Código normalizado:", scannedBarcode);

    if (!scannedBarcode) {
      console.log("❌ [CÁMARA] Código inválido después de normalizar");
      posBeep("error");
      Swal.error("El código de barras no es válido", "Código inválido");
      setTimeout(() => setLastCameraScannedCode(""), 2000);
      return;
    }

    // Evitar procesar el mismo código dos veces seguidas
    if (scannedBarcode === lastCameraScannedCode) {
      console.log("⏭️ [CÁMARA] Código ya procesado, ignorando duplicado");
      return;
    }

    setLastCameraScannedCode(scannedBarcode);

    // 🔧 Buscar usando comparación normalizada
    console.log(
      "🔍 [CÁMARA] Productos disponibles para buscar:",
      products.length,
    );
    console.log(
      "🔍 [CÁMARA] Códigos disponibles:",
      products.map((p) => ({
        nombre: p.name,
        codigo: p.barcode,
        codigoNormalizado: normalizeBarcode(p.barcode),
      })),
    );

    let product = products.find((p) =>
      barcodeEquals(p.barcode, scannedBarcode),
    );

    // Si no se encuentra en productos disponibles, buscar en todos los productos
    if (!product) {
      console.log(
        "⚠️ [CÁMARA] No encontrado en productos disponibles, buscando en TODOS...",
      );
      try {
        const allProducts = (await getProducts(getToken)) as Product[];
        console.log(
          "🔍 [CÁMARA] Total de productos en sistema:",
          allProducts.length,
        );
        console.log(
          "🔍 [CÁMARA] Todos los códigos:",
          allProducts.map((p) => ({
            nombre: p.name,
            codigo: p.barcode,
            stock: p.stock,
            codigoNormalizado: normalizeBarcode(p.barcode),
          })),
        );

        product = allProducts.find((p) =>
          barcodeEquals(p.barcode, scannedBarcode),
        );

        // Si se encuentra pero no tiene stock
        if (product && product.stock <= 0 && tracksInventory(product)) {
          console.log(
            "❌ [CÁMARA] Producto encontrado pero sin stock:",
            product.name,
          );
          posBeep("error");
          Swal.error(
            `${product.name} no tiene unidades disponibles (Stock: ${product.stock})`,
            "Producto sin stock",
          );
          setTimeout(() => setLastCameraScannedCode(""), 2000);
          return;
        }
      } catch (error) {
        console.error("Error fetching all products:", error);
      }
    }

    if (product) {
      console.log("✅ [CÁMARA] Producto encontrado:", product.name);
      // Efecto visual de éxito
      setScanSuccess(true);
      setTimeout(() => setScanSuccess(false), 500);

      addToCart(product);

      // Toast pequeño y no intrusivo
      posBeep("ok");
      Swal.productAdded(product.name, 1);

      // Cerrar el escáner después de agregar el producto
      setTimeout(() => {
        setShowCameraScanner(false);
        // Resetear el último código escaneado después de cerrar
        setTimeout(() => setLastCameraScannedCode(""), 1000);
      }, 500);
    } else {
      console.log("❌ [CÁMARA] Producto NO encontrado en ninguna lista");
      // Cerrar el escáner para poder mostrar el formulario de registro.
      setShowCameraScanner(false);
      posBeep("error");
      const result = await Swal.custom({
        title: "Producto no encontrado",
        html: `<p>El código <strong>${scannedBarcode}</strong> no está registrado.</p><p class="text-sm text-gray-800 mt-2">¿Deseas registrarlo ahora para venderlo?</p>`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Registrar producto",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#155dfc",
      });
      if (result.isConfirmed) {
        openQuickRegister({ barcode: scannedBarcode });
      }
      // También resetear el código en caso de error
      setTimeout(() => setLastCameraScannedCode(""), 2000);
    }
  };

  const addToCart = (
    product: Product,
    quantity: number = 1,
    isUnitSale: boolean | undefined = undefined,
  ) => {
    // Precios de la lista activa (Lista 2 = por fuera). Se puede llamar con un
    // producto que ya trae esos precios: no suma el aumento dos veces.
    product = priceForList(product);
    console.log("🛒 addToCart called:", {
      product: product.name,
      quantity,
      isUnitSale,
      sell_by_unit: product.sell_by_unit,
    });

    // Si el producto se vende por unidades y no se especificó explícitamente el tipo de venta, abrir modal
    // isUnitSale === undefined significa que se llamó desde la lista de productos
    if (!!product.sell_by_unit && isUnitSale === undefined) {
      console.log("📱 Opening unit selector modal (isUnitSale not specified)");
      setSelectedProductForUnits(product);
      setShowUnitSelector(true);
      return;
    }

    // Producto por peso: preguntar cuánto (por peso o por valor)
    if (isSoldByWeight(product) && isUnitSale === undefined) {
      setWeightProduct(product);
      return;
    }

    // Si isUnitSale es undefined pero el producto no se vende por unidades, usar false por defecto
    const finalIsUnitSale = isUnitSale ?? false;

    // Disparar animación del carrito
    setCartBump(true);
    setTimeout(() => setCartBump(false), 600);

    // Partícula flotante "+1" sobre la card del producto
    setFloatingProducts((prev) => new Set(prev).add(product.id));
    setTimeout(
      () =>
        setFloatingProducts((prev) => {
          const s = new Set(prev);
          s.delete(product.id);
          return s;
        }),
      900,
    );

    console.log("➕ Adding to cart...", { finalIsUnitSale });
    setCart((prev) => {
      // Buscar si ya existe en el carrito (del mismo tipo: paquete o unidad)
      const existing = prev.find(
        (item) =>
          item.product.id === product.id && item.isUnitSale === finalIsUnitSale,
      );

      // Calcular precio efectivo y stock disponible
      const unitsPerPackage = product.units_per_package || 1;
      const pricePerUnit =
        product.price_per_unit || product.sale_price / unitsPerPackage;
      const effectivePrice = finalIsUnitSale
        ? pricePerUnit
        : product.sale_price;
      const availableStock = !tracksInventory(product)
        ? Infinity // Sin control de inventario: se vende aunque no haya stock
        : finalIsUnitSale
          ? sellableStock(product).units // Unidades disponibles
          : isSoldByWeight(product)
            ? product.stock // Kilos/libras disponibles (con decimales)
            : sellableStock(product).packages; // Paquetes completos disponibles

      if (existing) {
        const newQuantity = existing.quantity + quantity;
        if (newQuantity > availableStock) {
          Swal.warning(
            `Solo hay ${availableStock} ${pluralName(finalIsUnitSale ? product.unit_name || "unidad" : product.package_name || "paquete", availableStock)} disponibles`,
            "Cantidad insuficiente",
          );
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id && item.isUnitSale === finalIsUnitSale
            ? { ...item, quantity: newQuantity }
            : item,
        );
      }

      // Verificar si el producto tiene una oferta activa
      const offer = getProductOffer(product.id);
      const hasOffer = offer && offer.discount_percentage > 0;
      const originalPrice = product.sale_price;
      const discountPercentage = hasOffer ? offer!.discount_percentage : 0;

      // Aplicar descuento si existe
      const productWithOffer = hasOffer
        ? getProductWithOffer(product)
        : product;

      return [
        ...prev,
        {
          product: productWithOffer,
          quantity: quantity,
          originalPrice: hasOffer ? originalPrice : undefined,
          discountPercentage: hasOffer ? discountPercentage : undefined,
          hasOffer: hasOffer,
          isUnitSale: finalIsUnitSale,
          effectivePrice,
        },
      ];
    });
  };

  // Cambiar de lista recalcula los precios del carrito (los escritos a mano en
  // una venta rápida se quedan como están).
  const changePriceList = (next: PriceList) => {
    if (next === activePriceList) return;
    const from = activePriceList;
    const sourceById = new Map(products.map((p) => [p.id, p]));
    setCart((prev) =>
      prev.map((line) =>
        repriceCartLine(
          line,
          sourceById.get(line.product.id) ?? (line.hasOffer ? undefined : line.product),
          from,
          next,
          list2Markup,
          getProductWithOffer,
        ),
      ),
    );
    setPriceList(next);
    toast.info(`Vendiendo con ${PRICE_LISTS[next].name} (${PRICE_LISTS[next].short.toLowerCase()})`);
  };

  const handleUnitSelectorConfirm = (quantity: number, isUnitSale: boolean) => {
    console.log("✅ Unit selector confirmed:", {
      product: selectedProductForUnits?.name,
      quantity,
      isUnitSale,
    });

    if (selectedProductForUnits) {
      addToCart(selectedProductForUnits, quantity, isUnitSale);
      setShowUnitSelector(false);
      setSelectedProductForUnits(null);

      // Toast de confirmación
      const unitName = isUnitSale
        ? selectedProductForUnits.unit_name || "unidad"
        : selectedProductForUnits.package_name || "paquete";
      Swal.productAdded(
        `${selectedProductForUnits.name} (${quantity} ${unitName}${quantity > 1 ? "s" : ""})`,
        quantity,
      );
    }
  };

  // Ventana de peso: si el producto ya está en el carrito se cambia el peso,
  // si no, se agrega con ese peso.
  const weightCartItem = weightProduct
    ? cart.find((i) => i.product.id === weightProduct.id && !i.isUnitSale)
    : undefined;
  const handleWeightConfirm = (weight: number) => {
    if (!weightProduct) return;
    if (weightCartItem) {
      setDirectQuantity(weightProduct.id, weight, false);
    } else {
      addToCart(weightProduct, weight, false);
    }
    setWeightProduct(null);
  };

  // Abre el modal de registro rápido, precargando el código de barras
  // (cuando viene del escáner) o el nombre (cuando viene de la búsqueda).
  const openQuickRegister = (
    opts: { barcode?: string; name?: string; noInventory?: boolean } = {},
  ) => {
    setQuickNoInventory(!!opts.noInventory);
    setQuickRegisterData({
      barcode: opts.barcode || "",
      name: opts.name || "",
      sale_price: "",
      cost_price: "",
      stock: "",
    });
    setShowQuickRegister(true);
  };

  // Crea el producto no registrado en el momento de la venta y lo agrega al
  // carrito para poder continuar la venta sin salir del POS.
  const handleQuickRegister = async () => {
    const name = quickRegisterData.name.trim();
    const salePrice = parseFloat(quickRegisterData.sale_price);
    const costPrice = quickRegisterData.cost_price.trim()
      ? parseFloat(quickRegisterData.cost_price)
      : 0;
    const noInventory = quickNoInventory;
    const stock = noInventory
      ? 0
      : quickRegisterData.stock.trim()
        ? parseFloat(quickRegisterData.stock)
        : 1;

    if (!name) {
      Swal.warning("Ingresa el nombre del producto", "Nombre requerido");
      return;
    }
    if (isNaN(salePrice) || salePrice <= 0) {
      Swal.warning(
        "Ingresa un precio de venta mayor a cero",
        "Precio inválido",
      );
      return;
    }
    if (isNaN(costPrice) || costPrice < 0) {
      Swal.warning(
        "El precio de costo no puede ser negativo",
        "Costo inválido",
      );
      return;
    }
    if (!noInventory && (isNaN(stock) || stock <= 0)) {
      Swal.warning("La cantidad debe ser mayor a cero", "Stock inválido");
      return;
    }

    // Venta rápida: si ya existe un producto sin inventario con ese nombre se
    // reutiliza, para no llenar el catálogo de duplicados ("mecato", "mecato"...).
    if (noInventory) {
      const existing = products.find(
        (p) =>
          !tracksInventory(p) &&
          !p.barcode &&
          p.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (existing) {
        // El precio escrito hoy manda sobre el guardado
        addToCart(existing, 1, false);
        setCart((prev) =>
          prev.map((i) =>
            i.product.id === existing.id && !i.isUnitSale
              ? { ...i, effectivePrice: salePrice }
              : i,
          ),
        );
        setShowQuickRegister(false);
        barcodeRef.current?.focus();
        return;
      }
    }

    // En modo práctica el producto es temporal: solo vive en esta pantalla.
    if (practiceMode) {
      const now = new Date().toISOString();
      const temp = {
        id: `${PRACTICE_ID_PREFIX}${Date.now()}`,
        barcode: quickRegisterData.barcode.trim() || undefined,
        name,
        sale_price: salePrice,
        cost_price: costPrice,
        stock,
        min_stock: 0,
        sell_by_unit: false,
        ...(noInventory ? { track_inventory: false } : {}),
        created_at: now,
        updated_at: now,
      } as unknown as Product;
      setProducts((prev) => [temp, ...prev]);
      addToCart(temp, 1, false);
      setShowQuickRegister(false);
      toast.info(`${name} se agregó solo para practicar (no se guardó)`);
      barcodeRef.current?.focus();
      return;
    }

    setQuickRegisterSaving(true);
    try {
      const barcode = quickRegisterData.barcode.trim()
        ? normalizeBarcode(quickRegisterData.barcode)
        : undefined;

      const newProduct = (await createProduct(
        {
          barcode: barcode || undefined,
          name,
          sale_price: salePrice,
          cost_price: costPrice,
          stock,
          min_stock: noInventory ? 0 : 5,
          ...(noInventory ? { track_inventory: false } : {}),
        },
        getToken,
      )) as unknown as Product;

      // Normalizar sell_by_unit igual que en fetchProducts.
      const created: Product = {
        ...newProduct,
        sell_by_unit: !!newProduct.sell_by_unit,
      };

      // Refrescar el catálogo para que el producto aparezca en la lista.
      await fetchProducts();

      // Agregarlo directamente al carrito (venta por paquete).
      addToCart(created, 1, false);

      setShowQuickRegister(false);
      Swal.success(
        `${created.name} se creó y se agregó al carrito`,
        "Producto registrado",
      );
      barcodeRef.current?.focus();
    } catch (error) {
      console.error("Error registrando producto rápido:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Intenta de nuevo";
      Swal.error(errorMessage, "No se pudo registrar el producto");
    } finally {
      setQuickRegisterSaving(false);
    }
  };

  const updateQuantity = (
    productId: string,
    delta: number,
    isUnitSale: boolean = false,
  ) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id === productId && item.isUnitSale === isUnitSale) {
          const newQuantity = item.quantity + delta;
          if (newQuantity <= 0) return item;

          // Calcular stock disponible según el tipo de venta
          const availableStock = !tracksInventory(item.product)
            ? Infinity
            : item.isUnitSale
              ? sellableStock(item.product).units
              : isSoldByWeight(item.product)
                ? item.product.stock
                : sellableStock(item.product).packages;

          if (newQuantity > availableStock) {
            const unitLabel = pluralName(
              item.isUnitSale
                ? item.product.unit_name || "unidad"
                : item.product.package_name || "paquete",
              availableStock,
            );
            Swal.warning(
              `Solo hay ${availableStock} ${unitLabel} disponibles`,
              "Cantidad insuficiente",
            );
            return item;
          }
          return { ...item, quantity: newQuantity };
        }
        return item;
      }),
    );
  };

  const setDirectQuantity = (
    productId: string,
    quantity: number,
    isUnitSale: boolean = false,
  ) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id === productId && item.isUnitSale === isUnitSale) {
          if (quantity <= 0) {
            Swal.warning("La cantidad debe ser mayor a 0", "Cantidad inválida");
            return item;
          }

          // Calcular stock disponible según el tipo de venta
          const availableStock = !tracksInventory(item.product)
            ? Infinity
            : item.isUnitSale
              ? sellableStock(item.product).units
              : isSoldByWeight(item.product)
                ? item.product.stock
                : sellableStock(item.product).packages;

          if (quantity > availableStock && isSoldByWeight(item.product)) {
            Swal.warning(
              `Solo hay ${formatWeight(Math.max(0, availableStock), weightUnitOf(item.product))} disponibles`,
              "Cantidad insuficiente",
            );
            return item;
          }
          if (quantity > availableStock) {
            const unitLabel = pluralName(
              item.isUnitSale
                ? item.product.unit_name || "unidad"
                : item.product.package_name || "paquete",
              availableStock,
            );
            Swal.warning(
              `Solo hay ${availableStock} ${unitLabel} disponibles`,
              "Cantidad insuficiente",
            );
            return { ...item, quantity: availableStock };
          }
          return { ...item, quantity };
        }
        return item;
      }),
    );
  };

  const removeFromCart = (productId: string, isUnitSale: boolean = false) => {
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(item.product.id === productId && item.isUnitSale === isUnitSale),
      ),
    );
  };

  // Productos distintos (no unidades: los que se venden por peso llevan decimales)
  const cartItemCount = cart.length;

  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCartOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cartOpen]);

  // Abre el QR grande desde el carrito: el cliente va a pagar con Nequi.
  const openQrFromCart = () => {
    if (paymentMethod !== "nequi" && paymentMethod !== "transferencia") {
      qrPrevPaymentMethod.current = paymentMethod;
      setPaymentMethod("nequi");
    } else {
      qrPrevPaymentMethod.current = null;
    }
    setShowQrModal(true);
  };

  // Cerrar el QR grande sin cobrar
  const cancelQrModal = () => {
    setShowQrModal(false);
    if (qrPrevPaymentMethod.current) {
      setPaymentMethod(qrPrevPaymentMethod.current);
      qrPrevPaymentMethod.current = null;
    }
  };

  const calculateTotal = () => {
    const subtotal = cart.reduce((sum, item) => {
      const price = item.effectivePrice || item.product.sale_price;
      return sum + lineAmount(price, item.quantity);
    }, 0);
    return subtotal - discountAmount;
  };

  // Procesa una venta cuando NO hay conexión: la encola en IndexedDB para
  // sincronizarla luego y descuenta el stock localmente.
  const processSaleOffline = async () => {
    if (paymentMethod === "credito") {
      Swal.warning(
        "Las ventas a crédito requieren internet. Usa efectivo, tarjeta o transferencia.",
        "Crédito no disponible sin conexión",
      );
      return;
    }

    setProcessing(true);
    try {
      const subtotal = cart.reduce((sum, item) => {
        const price = item.effectivePrice || item.product.sale_price;
        return sum + lineAmount(price, item.quantity);
      }, 0);
      const total = subtotal;

      const itemsPayload = cart.map((cartItem) => {
        const price = cartItem.effectivePrice || cartItem.product.sale_price;
        return {
          product_id: cartItem.product.id,
          quantity: cartItem.quantity,
          stock_quantity: stockQuantityOf(cartItem),
          unit_price: price,
          discount: 0,
          subtotal: lineAmount(price, cartItem.quantity),
        };
      });

      // El id local viaja como client_sale_id: si la venta se sube dos veces,
      // el servidor la reconoce. sold_at guarda la hora real de la venta.
      const createdAt = Date.now();
      const localId = newOfflineSaleId(createdAt);

      const payload = {
        client_sale_id: localId,
        sold_at: new Date(createdAt).toISOString(),
        customer_id: selectedCustomer?.id ?? undefined,
        subtotal,
        tax: 0,
        discount: 0,
        total,
        payment_method: paymentMethod,
        status: "completada" as const,
        points_earned: 0,
        items: itemsPayload,
        ...(priceListsOn ? { price_list: activePriceList } : {}),
      };

      await queueSale({
        localId,
        payload,
        tenantId: getSelectedTenantId(),
        createdAt,
        // Con nombres, para listar lo vendido cuando vuelva el internet.
        summary: {
          paymentMethod,
          total,
          items: cart.map((cartItem) => {
            const price = cartItem.effectivePrice || cartItem.product.sale_price;
            return {
              name: cartItem.product.name,
              quantity: cartItem.quantity,
              unitPrice: price,
              subtotal: lineAmount(price, cartItem.quantity),
            };
          }),
        },
      });

      // Descontar stock localmente y refrescar la caché de productos.
      const cached = await readCachedCollection<Product>("products");
      if (cached.length > 0) {
        const updated = cached.map((p) => {
          const cartItem = cart.find((c) => c.product.id === p.id);
          if (!cartItem) return p;
          return { ...p, stock: p.stock - stockQuantityOf(cartItem) };
        });
        await cacheCollection("products", updated);
      }

      await Swal.custom({
        title: "Venta guardada sin conexión",
        html: `
          <p class="text-lg mb-2">Total: ${formatCurrency(total)}</p>
          <div class="bg-brand-light border border-brand/30 rounded-lg p-3 text-sm text-gray-800">
            📴 Esta venta se guardó localmente y se sincronizará automáticamente
            cuando recuperes la conexión a internet.
          </div>
        `,
        icon: "success",
        confirmButtonText: "Aceptar",
      });

      // Limpiar el carrito y estados.
      setCart([]);
      setSelectedCustomer(null);
      setCanRedeem(false);
      setApplyDiscount(false);
      setDiscountAmount(0);
      removeHeldSale(activeSaleIdRef.current); // La venta terminó: cerrar su pestaña
      fetchProducts(); // Recargar desde caché (ya con stock descontado)
      barcodeRef.current?.focus();
    } catch (error) {
      console.error("Error processing offline sale:", error);
      Swal.error(
        error instanceof Error ? error.message : "Error desconocido",
        "No se pudo guardar la venta offline",
      );
    } finally {
      setProcessing(false);
    }
  };

  // Venta de práctica: misma experiencia que una venta real (resumen y
  // factura de ejemplo) pero sin ninguna llamada al Worker.
  const processPracticeSale = async () => {
    if (paymentMethod === "credito" && !selectedCustomer) {
      Swal.warning(
        "Para vender fiado hay que escoger un cliente. En la práctica no se le suma la deuda.",
        "Cliente requerido",
      );
      return;
    }

    const subtotal = cart.reduce((sum, item) => {
      const price = item.effectivePrice || item.product.sale_price;
      return sum + lineAmount(price, item.quantity);
    }, 0);
    const total = subtotal;
    const count = practiceCount + 1;
    setPracticeCount(count);
    try {
      sessionStorage.setItem(PRACTICE_COUNT_KEY, String(count));
    } catch {
      /* ignorar */
    }

    const now = new Date().toISOString();
    const sale: Sale = {
      id: `${PRACTICE_ID_PREFIX}venta-${Date.now()}`,
      sale_number: `PRUEBA-${count}`,
      customer_id: selectedCustomer?.id,
      cashier_id: "",
      subtotal,
      tax: 0,
      discount: 0,
      total,
      payment_method: paymentMethod as Sale["payment_method"],
      status: paymentMethod === "credito" ? "pendiente" : "completada",
      notes: "Venta de práctica: no se guardó",
      created_at: now,
      updated_at: now,
    };
    const items: SaleItemWithProduct[] = cart.map((cartItem) => {
      const price = cartItem.effectivePrice || cartItem.product.sale_price;
      return {
        id: "",
        sale_id: sale.id,
        product_id: cartItem.product.id,
        quantity: cartItem.quantity,
        unit_price: price,
        discount: 0,
        subtotal: lineAmount(price, cartItem.quantity),
        created_at: now,
        product: cartItem.product,
      };
    });
    const customer = selectedCustomer;

    // Limpiar antes del resumen, igual que tras una venta real.
    setCart([]);
    setSelectedCustomer(null);
    setCanRedeem(false);
    setApplyDiscount(false);
    setDiscountAmount(0);
    removeHeldSale(activeSaleIdRef.current);

    speakSaleTotal(total, true);
    await Swal.custom({
      title: "Venta de práctica lista",
      html: `
        <p class="text-sm text-gray-800 mb-1">Venta de práctica #${count}</p>
        <p class="text-xl font-bold text-brand mb-2">Total: ${formatCurrency(total)}</p>
        ${customer ? `<p class="text-sm text-gray-800 mb-2">Cliente: <strong>${customer.name}</strong></p>` : ""}
        <div class="bg-brand-light border border-brand/30 rounded-lg p-3 text-sm text-gray-800 text-left">
          🎓 Así se ve una venta. Como es de práctica, <strong>no se guardó</strong> ni se descontó del inventario.
        </div>
        <div class="mt-3 pt-3 border-t border-gray-200">
          <button id="practice-invoice-btn" class="w-full bg-brand hover:bg-brand-hover text-white font-semibold py-2 px-4 rounded flex items-center justify-center gap-2">
            📄 Ver factura de ejemplo
          </button>
        </div>
      `,
      icon: "success",
      confirmButtonText: "Seguir practicando",
      didOpen: () => {
        document
          .getElementById("practice-invoice-btn")
          ?.addEventListener("click", () => {
            Swal.close();
            setLastSale(sale);
            setLastSaleItems(items);
            setLastSaleCustomer(customer);
            setShowInvoiceModal(true);
          });
      },
    });
    barcodeRef.current?.focus();
  };

  const processSale = async () => {
    if (cart.length === 0) {
      Swal.warning(
        "Agrega productos antes de procesar la venta",
        "El carrito está vacío",
      );
      return;
    }

    if (practiceMode) {
      await processPracticeSale();
      return;
    }

    // Un producto temporal de práctica no existe en el inventario real.
    if (cart.some((i) => isPracticeProduct(i.product))) {
      Swal.warning(
        "Quítalos o vuelve a activar el modo práctica para terminar esa venta.",
        "Hay productos de práctica en el carrito",
      );
      return;
    }

    // ── Venta sin conexión ───────────────────────────────────────────────
    // Si no hay internet, encolamos la venta localmente y descontamos el
    // stock en la caché. Las ventas a crédito y los puntos requieren
    // validación del servidor, así que no se permiten offline.
    if (isOfflineNow()) {
      await processSaleOffline();
      return;
    }

    // Validar venta a crédito
    if (paymentMethod === "credito") {
      if (!selectedCustomer) {
        Swal.warning(
          "Debes seleccionar un cliente para vender a crédito",
          "Cliente requerido",
        );
        return;
      }

      const total = calculateTotal();
      const creditCheck = await canCustomerGetCredit(
        selectedCustomer.id,
        total,
        getToken,
      );

      if (!creditCheck.canGetCredit) {
        Swal.error(
          creditCheck.message || "Este cliente no puede recibir más crédito",
          "Crédito no disponible",
        );
        return;
      }
    }

    setProcessing(true);
    try {
      // Obtener user_profile del usuario actual
      let userProfile = null;
      try {
        userProfile = await getUserProfile(getToken);
      } catch (error) {
        console.error("User profile not found:", error);
        Swal.error(
          "Perfil de usuario no encontrado. Asegúrate de haber iniciado sesión correctamente.",
          "Error",
        );
        setProcessing(false);
        return;
      }

      if (!userProfile || !userProfile.id) {
        Swal.error(
          "No se pudo obtener información del usuario autenticado.",
          "Perfil inválido",
        );
        setProcessing(false);
        return;
      }

      const subtotal = cart.reduce((sum, item) => {
        const price = item.effectivePrice || item.product.sale_price;
        return sum + lineAmount(price, item.quantity);
      }, 0);
      // El número de venta se genera automáticamente en la API de Cloudflare

      // Canjear puntos por descuento si aplica
      let appliedDiscount = 0;
      let pointsRedeemed = 0;
      // El servidor descuenta los puntos al guardar la venta (points_redeemed);
      // aquí solo se calcula el descuento para mostrarlo y enviarlo.
      if (selectedCustomer && applyDiscount) {
        if ((selectedCustomer.loyalty_points || 0) < REWARD_CONSTANTS.POINTS_FOR_DISCOUNT) {
          Swal.warning(
            `El cliente necesita ${REWARD_CONSTANTS.POINTS_FOR_DISCOUNT} puntos para el descuento.`,
            "Puntos insuficientes",
          );
          setProcessing(false);
          return;
        }
        appliedDiscount = Math.round(
          subtotal * (REWARD_CONSTANTS.DISCOUNT_PERCENTAGE / 100),
        );
        pointsRedeemed = REWARD_CONSTANTS.POINTS_FOR_DISCOUNT;
      }

      const total = subtotal - appliedDiscount;

      // Calcular puntos si hay un cliente seleccionado (después de aplicar descuento)
      // NOTA: En ventas a crédito, los puntos NO se asignan hasta que se pague completamente
      let pointsEarned = 0;
      let pointsToAssignNow = 0;

      if (selectedCustomer) {
        // Calcular puntos basados en el total de la compra
        pointsEarned = await calculatePointsForPurchase(userProfile.id, total);

        // Solo asignar puntos inmediatamente si NO es venta a crédito
        if (paymentMethod !== "credito") {
          pointsToAssignNow = pointsEarned;
        } else {
          // En ventas a crédito, guardamos los puntos en la venta
          // pero NO los asignamos al cliente hasta que se pague completamente
          pointsToAssignNow = 0;
        }
      }

      // Crear la venta
      type SaleItemCreate = {
        product_id: string;
        quantity: number;
        stock_quantity: number;
        unit_price: number;
        discount: number;
        subtotal: number;
      };

      type SalePayload = Partial<Sale> & {
        items?: SaleItemCreate[];
        points_redeemed?: number;
        price_list?: PriceList;
      };

      const saleData: SalePayload = {
        // sale_number se genera automáticamente en la API
        cashier_id: userProfile.id,
        customer_id: selectedCustomer?.id ?? undefined,
        subtotal: subtotal,
        tax: 0,
        discount: appliedDiscount,
        total: total,
        payment_method: paymentMethod,
        status: paymentMethod === "credito" ? "pendiente" : "completada",
        points_earned: pointsEarned || 0,
        notes: undefined,
        ...(pointsRedeemed ? { points_redeemed: pointsRedeemed } : {}),
        // Lista de precios con la que se vendió (los precios ya van en cada línea).
        ...(priceListsOn ? { price_list: activePriceList } : {}),
      };

      // Campos específicos para ventas a crédito
      if (paymentMethod === "credito") {
        saleData.payment_status = "pendiente";
        saleData.amount_paid = 0;
        saleData.amount_pending = total;
        // Fecha de vencimiento: según días acordados
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + creditDays);
        saleData.due_date = dueDate.toISOString();
      } else {
        saleData.payment_status = undefined;
        saleData.amount_paid = undefined;
        saleData.amount_pending = undefined;
        saleData.due_date = undefined;
      }

      // Agregar items a la venta (la API de Cloudflare los crea automáticamente)
      const itemsPayload = cart.map((cartItem) => {
        // Calcular el descuento por oferta si existe
        const price = cartItem.effectivePrice || cartItem.product.sale_price;
        const itemDiscount =
          cartItem.hasOffer && cartItem.originalPrice
            ? (cartItem.originalPrice - price) * cartItem.quantity
            : 0;

        // IMPORTANTE: Guardar la cantidad REAL vendida (8 unidades o 2 paquetes)
        // NO convertir a paquetes aquí, eso se hace solo para el descuento de inventario
        return {
          product_id: cartItem.product.id,
          quantity: cartItem.quantity, // Cantidad real vendida
          stock_quantity: stockQuantityOf(cartItem), // Lo que se descuenta del inventario
          unit_price: price,
          discount: itemDiscount,
          subtotal: lineAmount(price, cartItem.quantity),
        };
      });
      saleData.items = itemsPayload;

      // Validación básica antes de enviar al API para evitar errores de D1 por valores undefined
      if (
        !saleData.total ||
        !saleData.payment_method ||
        !Array.isArray(saleData.items) ||
        saleData.items!.length === 0
      ) {
        Swal.error(
          "Faltan campos requeridos (total, payment_method o items)",
          "Datos de venta inválidos",
        );
        setProcessing(false);
        return;
      }

      for (const item of saleData.items!) {
        if (
          !item.product_id ||
          typeof item.quantity !== "number" ||
          item.quantity <= 0 ||
          typeof item.unit_price !== "number" ||
          typeof item.subtotal !== "number"
        ) {
          Swal.error(
            "Revisa los productos en el carrito (id, cantidad o precio inválidos)",
            "Datos de producto inválidos",
          );
          setProcessing(false);
          return;
        }
      }

      const sale = await createSale(
        saleData as unknown as Partial<Sale>,
        getToken,
      );

      // El Worker ya descontó el stock de forma atómica en la misma transacción
      // de la venta. Aquí NO se escribe el stock absoluto: con dos dispositivos
      // vendiendo a la vez, esa escritura pisaba la venta del otro. Solo se
      // actualiza la copia local (ventas en espera) hasta que fetchProducts()
      // traiga el stock real del servidor.
      for (const cartItem of cart) {
        const currentStock =
          latestStockRef.current.get(cartItem.product.id) ??
          cartItem.product.stock;
        latestStockRef.current.set(
          cartItem.product.id,
          currentStock - stockQuantityOf(cartItem),
        );
      }

      // Asignar puntos al cliente si aplica (solo para ventas NO a crédito)
      let customerReachedRewardThreshold = false;
      let customerNewPoints = 0;

      // Los puntos ya los sumó el servidor al guardar la venta (routes/sales.ts).
      if (selectedCustomer && pointsToAssignNow > 0) {
        // Verificar si el cliente alcanzó el umbral para obtener descuento
        const updatedCustomer = await getCustomerById(
          selectedCustomer.id,
          getToken,
        );
        customerNewPoints = updatedCustomer.loyalty_points || 0;

        // Si el cliente ahora tiene >= 100 puntos y antes tenía < 100, alcanzó el umbral
        const previousPoints = selectedCustomer.loyalty_points || 0;
        const REWARD_THRESHOLD = REWARD_CONSTANTS.POINTS_FOR_DISCOUNT;

        if (
          previousPoints < REWARD_THRESHOLD &&
          customerNewPoints >= REWARD_THRESHOLD
        ) {
          customerReachedRewardThreshold = true;
        }
      }

      // La deuda del fiado también la suma el servidor al guardar la venta.

      // Mostrar notificación especial si el cliente alcanzó el umbral de recompensa
      if (customerReachedRewardThreshold && selectedCustomer) {
        await Swal.custom({
          icon: "success",
          title: "🎉 ¡Cliente Alcanzó Recompensa!",
          html: `
            <div class="text-left space-y-3">
              <div class="bg-brand-light/50 border border-brand/40 rounded-lg p-4 mb-3">
                <p class="text-lg font-bold text-brand mb-2">
                  🏆 ${selectedCustomer.name}
                </p>
                <p class="text-sm text-gray-900 mb-2">
                  Ahora tiene <strong class="text-brand">${customerNewPoints} puntos acumulados</strong>
                </p>
                <p class="text-sm text-brand font-semibold">
                  ✓ Ya puede canjear un descuento del ${REWARD_CONSTANTS.DISCOUNT_PERCENTAGE}% en su próxima compra
                </p>
              </div>
              <div class="bg-brand-light/50 border border-brand/40 rounded-lg p-3 text-xs text-gray-800">
                <p><strong>Recuerda:</strong> El cliente puede canjear ${REWARD_CONSTANTS.POINTS_FOR_DISCOUNT} puntos por un ${REWARD_CONSTANTS.DISCOUNT_PERCENTAGE}% de descuento en su próxima compra.</p>
              </div>
            </div>
          `,
          confirmButtonText: "Entendido",
          confirmButtonColor: "#EAB308",
          timer: 8000,
          timerProgressBar: true,
        });
      }

      // Verificar si hay productos con descuento por oferta
      const itemsWithOffer = cart.filter((item) => item.hasOffer);
      const totalOfferDiscount = itemsWithOffer.reduce((sum, item) => {
        if (item.originalPrice) {
          return (
            sum + (item.originalPrice - item.product.sale_price) * item.quantity
          );
        }
        return sum;
      }, 0);

      // Mostrar mensaje personalizado - SIEMPRE con opción de factura
      let htmlContent = `
        <p class="text-sm text-gray-800 mb-1">Venta #${sale.sale_number}</p>
      `;

      // Mostrar información de productos con ofertas
      if (itemsWithOffer.length > 0) {
        htmlContent += `
          <div class="bg-brand-light/50 border-2 border-brand/60 rounded-lg p-3 mb-3">
            <p class="text-sm font-bold text-brand mb-2">🏷️ Descuentos Aplicados</p>
            <div class="space-y-1">
        `;
        itemsWithOffer.forEach((item) => {
          const itemDiscount = item.originalPrice
            ? (item.originalPrice - item.product.sale_price) * item.quantity
            : 0;
          htmlContent += `
            <div class="flex justify-between items-center text-xs">
              <span class="text-gray-900">
                ${item.product.name} <span class="font-semibold text-brand">(-${item.discountPercentage}%)</span>
              </span>
              <span class="text-brand font-semibold">-${formatCurrency(itemDiscount)}</span>
            </div>
          `;
        });
        htmlContent += `
            </div>
            <div class="mt-2 pt-2 border-t border-brand/40 flex justify-between text-sm font-bold">
              <span class="text-brand">Total Ahorrado:</span>
              <span class="text-brand">${formatCurrency(totalOfferDiscount)}</span>
            </div>
          </div>
        `;
      }

      // Agregar información de cliente si existe
      if (selectedCustomer) {
        htmlContent += `
          ${
            appliedDiscount > 0
              ? `
            <div class="bg-gray-50 p-2 rounded mb-2 text-sm">
              <p class="text-gray-800">Subtotal: ${formatCurrency(subtotal)}</p>
              <p class="text-brand font-semibold">Descuento (${
                REWARD_CONSTANTS.DISCOUNT_PERCENTAGE
              }%): -${formatCurrency(appliedDiscount)}</p>
              <p class="text-xs text-gray-800 mt-1">Se canjearon ${pointsRedeemed} puntos</p>
            </div>
          `
              : ""
          }
          <p class="text-xl font-bold text-brand mb-2">Total: ${formatCurrency(
            total,
          )}</p>
          <div class="bg-brand-light/50 border border-brand/40 rounded-lg px-3 py-2 mb-2">
            <p class="text-sm text-gray-800">Cliente: <strong>${
              selectedCustomer.name
            }</strong></p>
          </div>
        `;

        if (pointsEarned > 0) {
          if (paymentMethod === "credito") {
            // Para ventas a crédito, mostrar que los puntos se asignarán al pagar
            htmlContent += `
              <div class="bg-brand-light/50 border border-brand/40 rounded-lg p-3 mb-2">
                <p class="text-sm font-bold text-brand">⏳ ${pointsEarned} puntos pendientes</p>
                <p class="text-xs text-gray-800 mt-1">Se asignarán cuando se complete el pago</p>
              </div>
            `;
          } else {
            // Para ventas normales, mostrar que los puntos ya se asignaron
            htmlContent += `
              <div class="bg-brand-light/50 border border-brand/40 rounded-lg p-3 mb-2">
                <p class="text-lg font-bold text-brand">+${pointsEarned} puntos ganados</p>
              </div>
            `;

            // Agregar mensaje de hito si aplica
            const milestoneMessage = getPointsMilestoneMessage(pointsEarned);
            if (milestoneMessage) {
              htmlContent += `
                <div class="bg-brand-light/50 border border-brand/40 rounded-lg p-3 text-sm">
                  <p class="text-brand">${milestoneMessage}</p>
                </div>
              `;
            }
          }
        }

        // Agregar mensaje especial para ventas a crédito
        if (paymentMethod === "credito") {
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + creditDays);
          htmlContent += `
            <div class="bg-brand-light/50 border border-brand/40 rounded-lg px-3 py-2">
              <p class="text-sm font-semibold text-brand">💳 Venta a Crédito (${creditDays} ${creditDays === 1 ? "día" : "días"})</p>
              <p class="text-xs text-gray-800 mt-0.5">Fecha de vencimiento: ${dueDate.toLocaleDateString(
                "es-CO",
              )}</p>
            </div>
          `;
        }
      } else {
        // Sin cliente seleccionado
        htmlContent += `
          <p class="text-xl font-bold text-brand mb-2">Total: ${formatCurrency(
            total,
          )}</p>
        `;
      }

      // Agregar botón para generar factura (PARA TODAS LAS VENTAS)
      htmlContent += `
        <div class="mt-3 pt-3 border-t border-gray-200">
          <button id="generate-invoice-btn" class="w-full bg-brand hover:bg-brand-hover text-white font-semibold py-2 px-4 rounded flex items-center justify-center gap-2">
            📄 Generar Factura
          </button>
        </div>
      `;

      speakSaleTotal(total);
      await Swal.custom({
        title:
          paymentMethod === "credito"
            ? "Venta a Crédito Registrada"
            : "Venta Completada",
        html: htmlContent,
        icon: "success",
        iconHtml: posibLogoIconHtml(72, "is-entering is-pulsing"),
        confirmButtonText: "Aceptar",
        customClass: { popup: "swal-sale-popup", icon: "swal-posib-icon" },
        didOpen: () => {
          // Agregar evento al botón de factura
          const invoiceBtn = document.getElementById("generate-invoice-btn");
          if (invoiceBtn) {
            invoiceBtn.addEventListener("click", () => {
              // Cerrar el SweetAlert y abrir el modal de factura
              Swal.close();
              // Guardar la información de la venta para la factura
              setLastSale(sale);
              // Construir los items con la información del producto
              const saleItemsWithProducts: SaleItemWithProduct[] = cart.map(
                (cartItem) => {
                  const price =
                    cartItem.effectivePrice || cartItem.product.sale_price;
                  return {
                    id: "", // Se genera en la API
                    user_profile_id: (sale as Sale).user_profile_id,
                    sale_id: sale.id,
                    product_id: cartItem.product.id,
                    quantity: cartItem.quantity,
                    unit_price: price,
                    discount: 0,
                    subtotal: lineAmount(price, cartItem.quantity),
                    created_at: new Date().toISOString(),
                    product: cartItem.product,
                  };
                },
              );
              setLastSaleItems(saleItemsWithProducts);
              setLastSaleCustomer(selectedCustomer);
              setShowInvoiceModal(true);
            });
          }
        },
      });

      // Limpiar el carrito y estados
      setCart([]);
      setSelectedCustomer(null);
      setCanRedeem(false);
      setApplyDiscount(false);
      setDiscountAmount(0);
      removeHeldSale(activeSaleIdRef.current); // La venta terminó: cerrar su pestaña
      fetchProducts(); // Actualizar inventario
      barcodeRef.current?.focus();
    } catch (error) {
      console.error("Error processing sale:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Error al procesar la venta";
      Swal.error(errorMessage, "Error en la venta");
    } finally {
      setProcessing(false);
    }
  };

  // La grilla dibuja los productos por tandas: con miles de productos,
  // dibujarlos todos hacía lento cada cambio de la pantalla. Al bajar en la
  // lista se agregan más; buscar o cambiar de categoría vuelve a empezar.
  const listKey = `${searchTerm}|${selectedCategory}`;
  const [productsPage, setProductsPage] = useState({ key: listKey, count: PRODUCTS_PAGE });
  const visibleCount = productsPage.key === listKey ? productsPage.count : PRODUCTS_PAGE;
  const showMoreProducts = () =>
    setProductsPage({ key: listKey, count: visibleCount + PRODUCTS_PAGE });

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    const matchesCategory =
      selectedCategory === "all" || p.category_id === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  // Modal cuando NO hay productos en el sistema (no solo sin stock)
  if (!hasAnyProducts) {
    return (
      <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-2xl max-w-md w-full p-8 text-center shadow-2xl">
          <div className="mb-6">
            <div className="mx-auto w-20 h-20 bg-brand-light rounded-full flex items-center justify-center mb-4">
              <Package className="h-10 w-10 text-brand" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              ¡Bienvenido al Punto de Venta!
            </h2>
            <p className="text-gray-800">
              Para comenzar a vender, primero necesitas agregar productos a tu
              inventario.
            </p>
          </div>

          <div className="space-y-3">
            <Link
              href="/dashboard/products/new"
              className="block w-full bg-brand hover:bg-brand-hover text-white font-medium py-3 px-4 rounded-lg transition-colors"
            >
              <Plus className="inline-block h-5 w-5 mr-2 -mt-1" />
              Crear Mi Primer Producto
            </Link>

            <button
              onClick={async () => {
                const response = await fetch("/api/seed-products", {
                  method: "POST",
                });
                const data = await response.json();
                if (response.ok) {
                  Swal.success(data.message, "¡Productos creados!");
                  fetchProducts();
                } else {
                  Swal.error(
                    data.error || "No se pudieron crear productos de ejemplo",
                    "Error",
                  );
                }
              }}
              className="block w-full bg-brand hover:bg-brand-hover text-white font-medium py-3 px-4 rounded-lg transition-colors"
            >
              <Package className="inline-block h-5 w-5 mr-2 -mt-1" />
              Crear Productos de Ejemplo
            </button>

            <Link
              href="/dashboard/products"
              className="block w-full bg-gray-100 hover:bg-gray-200 text-gray-900 font-medium py-3 px-4 rounded-lg transition-colors"
            >
              Ver Todos los Productos
            </Link>
          </div>

          <div className="mt-6 pt-6 border-t border-gray-200">
            <p className="text-sm text-gray-800">
              💡 <strong>Consejo:</strong> Puedes crear productos de ejemplo
              para probar el sistema rápidamente.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Modal del escáner de cámara */}
      {showCameraScanner && (
        <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl">
            <BarcodeScannerZXing
              onDetected={handleCameraScan}
              onClose={() => setShowCameraScanner(false)}
            />
          </div>
        </div>
      )}

      {/* Modal de registro rápido de producto no encontrado */}
      {showQuickRegister && (
        <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="p-2 bg-brand rounded-lg">
                    <Plus className="h-5 w-5 text-white" />
                  </div>
                  {quickNoInventory ? "Producto sin código" : "Registrar producto"}
                </CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0"
                  onClick={() => setShowQuickRegister(false)}
                  disabled={quickRegisterSaving}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-xs text-gray-800 mt-1">
                {quickNoInventory
                  ? "Escribe qué es y cuánto vale: se agrega a la venta y queda guardado para buscarlo la próxima vez."
                  : "Complétalo para venderlo ahora. Podrás editar el resto de detalles luego en Productos."}
              </p>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleQuickRegister();
                }}
                className="space-y-3"
              >
                {quickRegisterData.barcode && (
                  <div>
                    <label className="text-xs font-medium text-gray-800">
                      Código de barras
                    </label>
                    <Input
                      value={quickRegisterData.barcode}
                      readOnly
                      className="mt-1 font-mono bg-gray-50"
                    />
                  </div>
                )}
                <div>
                  <label className="text-xs font-medium text-gray-800">
                    Nombre <span className="text-red-500">*</span>
                  </label>
                  <Input
                    autoFocus
                    value={quickRegisterData.name}
                    onChange={(e) =>
                      setQuickRegisterData((prev) => ({
                        ...prev,
                        name: e.target.value,
                      }))
                    }
                    placeholder="Ej: Gaseosa 350ml"
                    className="mt-1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-gray-800">
                      Precio de venta <span className="text-red-500">*</span>
                    </label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      value={quickRegisterData.sale_price}
                      onChange={(e) =>
                        setQuickRegisterData((prev) => ({
                          ...prev,
                          sale_price: e.target.value,
                        }))
                      }
                      placeholder="$ 0"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-800">
                      Precio de costo
                    </label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      value={quickRegisterData.cost_price}
                      onChange={(e) =>
                        setQuickRegisterData((prev) => ({
                          ...prev,
                          cost_price: e.target.value,
                        }))
                      }
                      placeholder="$ 0"
                      className="mt-1"
                    />
                  </div>
                </div>
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-900">
                  <input
                    type="checkbox"
                    checked={quickNoInventory}
                    onChange={(e) => setQuickNoInventory(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--brand,#155dfc)]"
                  />
                  <span>
                    <span className="font-medium">No llevar inventario</span>{" "}
                    (mecatos, productos sueltos sin código): se vende siempre,
                    sin contar unidades.
                  </span>
                </label>
                {!quickNoInventory && (
                <div>
                  <label className="text-xs font-medium text-gray-800">
                    Stock inicial <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={quickRegisterData.stock}
                    onChange={(e) =>
                      setQuickRegisterData((prev) => ({
                        ...prev,
                        stock: e.target.value,
                      }))
                    }
                    placeholder="1"
                    className="mt-1"
                  />
                </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setShowQuickRegister(false)}
                    disabled={quickRegisterSaving}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    className="flex-1 bg-brand hover:bg-brand-hover text-white"
                    disabled={quickRegisterSaving}
                  >
                    {quickRegisterSaving
                      ? "Guardando..."
                      : "Crear y agregar al carrito"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modo práctica: aviso fijo mientras está activo; si no, un botón discreto */}
      <div className="flex items-start justify-end gap-2">
      {practiceMode ? (
        <div className="flex flex-1 flex-wrap items-center gap-3 rounded-xl border-2 border-dashed border-brand/60 bg-brand-light/50 px-4 py-3 text-gray-900">
          <GraduationCap className="h-6 w-6 shrink-0" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-bold">Estás en modo práctica</p>
            <p>
              Las ventas no se guardan ni descuentan inventario
              {practiceCount > 0
                ? ` · ${practiceCount} ${practiceCount === 1 ? "venta" : "ventas"} de práctica`
                : ""}
              .
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={togglePracticeMode}
            className="shrink-0 bg-brand text-white hover:bg-brand-hover"
          >
            Salir de la práctica
          </Button>
        </div>
      ) : (
          <button
            type="button"
            onClick={togglePracticeMode}
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:border-brand/50 hover:bg-brand-light"
            title="Vende de mentiras para aprender, sin tocar inventario ni reportes"
          >
            <GraduationCap className="h-4 w-4" />
            Modo práctica
          </button>
      )}
        {/* En escritorio el POS no tiene la barra superior: Actualizar y el
            menú de accesibilidad (sonidos al escanear, total en voz alta) van
            aquí. En celular Actualizar ya está en la barra de arriba. */}
        <RefreshButton className="hidden md:inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-white text-gray-800 hover:border-brand hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:cursor-wait" />
        <AccessibilityMenu
          showPosOptions
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-800 hover:border-brand hover:text-brand"
        />
        {/* En celular las ayudas ya están en la barra de arriba. */}
        <HelpButton
          iconOnly
          className="hidden h-8 w-8 min-w-8 rounded-full border border-gray-300 bg-white px-0 text-gray-800 hover:border-brand hover:bg-white hover:text-brand md:inline-flex"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
        {/* Panel izquierdo - Productos */}
        <div className="space-y-4 order-2 lg:order-1">
          {/* Búsqueda por código de barras */}
          <Card
            data-guide="pos-scan"
            className={`border-2 shadow-lg transition-all duration-300 ${
              scanSuccess
                ? "border-brand bg-brand-light/50"
                : "border-brand bg-linear-to-r from-brand-light/50 to-white"
            }`}
          >
            <CardContent className="p-3">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-brand">
                    <Scan className="h-5 w-5 text-white" />
                  </div>
                  <h4 className="flex-1 min-w-0 truncate font-bold text-base text-gray-900">
                    {scanSuccess ? "✓ Producto Agregado" : "Escanear Producto"}
                  </h4>

                  {/* Botones de selección de método de escaneo (ícono + texto en línea) */}
                  {!showBarcodeInput && !showCameraScanner && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setShowBarcodeInput(true);
                          // Auto-enfocar el input después de un pequeño delay
                          setTimeout(() => barcodeRef.current?.focus(), 100);
                        }}
                        className="h-9 gap-1.5 bg-brand hover:bg-brand-hover transition-colors cursor-pointer"
                        title="Escanear con lector USB"
                        aria-label="Escanear con lector USB"
                      >
                        <Scan className="h-4 w-4" />
                        Lector USB
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          recordTool("camara");
                          setShowCameraScanner(true);
                        }}
                        className="h-9 gap-1.5 bg-brand hover:bg-brand-hover transition-colors cursor-pointer"
                        title="Escanear con cámara"
                        aria-label="Escanear con cámara"
                      >
                        <Camera className="h-4 w-4" />
                        Cámara
                      </Button>
                    </div>
                  )}
                </div>

                {/* Formulario de escaneo con lector USB */}
                {showBarcodeInput && (
                  <form onSubmit={handleBarcodeSearch} className="space-y-3">
                    {/* Input de código de barras */}
                    <div className="relative">
                      <Input
                        ref={barcodeRef}
                        defaultValue=""
                        placeholder="Escanea aquí el código de barras..."
                        className={`h-12 md:h-14 text-xs md:text-sm font-mono tracking-wider border-2 focus:ring-2 pl-10 md:pl-12 transition-colors ${
                          scanSuccess
                            ? "border-brand/60 focus:border-brand focus:ring-brand/40"
                            : "border-brand/60 focus:border-brand focus:ring-brand/40"
                        }`}
                        autoComplete="off"
                      />
                      <div className="absolute left-3 top-1/2 transform -translate-y-1/2 pointer-events-none">
                        <Scan
                          className={`h-5 w-5 md:h-6 md:w-6 ${
                            scanSuccess
                              ? "text-brand"
                              : "text-brand animate-pulse"
                          }`}
                        />
                      </div>
                    </div>

                    {/* Botones de acción */}
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="lg"
                        variant="outline"
                        onClick={() => {
                          setShowBarcodeInput(false);
                          setBarcodeInput("");
                        }}
                        className="flex-1 h-11 md:h-14"
                      >
                        <X className="h-5 w-5 mr-2" />
                        <span className="text-sm md:text-base">Cancelar</span>
                      </Button>
                      <Button
                        type="submit"
                        size="lg"
                        className={`flex-1 h-11 md:h-14 transition-colors ${
                          scanSuccess
                            ? "bg-brand hover:bg-brand-hover"
                            : "bg-brand hover:bg-brand-hover"
                        }`}
                      >
                        <Search className="h-5 w-5 mr-2" />
                        <span className="text-sm md:text-base">Agregar</span>
                      </Button>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-800">
                      <div
                        className={`h-1.5 w-1.5 rounded-full ${
                          scanSuccess ? "bg-brand animate-ping" : "bg-brand"
                        }`}
                      ></div>
                      <span>
                        {scanSuccess
                          ? "Producto agregado al carrito"
                          : "Listo para escanear - Presiona Enter o click en Agregar"}
                      </span>
                    </div>
                  </form>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Búsqueda de productos */}
          <Card data-guide="pos-search">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar productos..."
                    className="pl-10 text-sm md:text-base"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    openQuickRegister({
                      name: searchTerm.trim(),
                      noInventory: true,
                    })
                  }
                  title="Vender algo que no tiene código de barras ni está registrado"
                  className="shrink-0 border-brand text-brand hover:bg-brand-light/50 cursor-pointer"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Sin código
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {/* Filtros de categoría */}
              <div className="mb-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  onClick={() => setSelectedCategory("all")}
                  className={`shrink-0 h-8 px-3 inline-flex items-center justify-center cursor-pointer rounded-full text-xs md:text-sm font-semibold transition-colors ${
                    selectedCategory === "all"
                      ? "bg-brand text-white"
                      : "bg-gray-100 text-gray-900 hover:bg-brand hover:text-white"
                  }`}
                >
                  Todos
                </button>
                {(() => {
                  const initials = categoryInitials(
                    categories.map((c) => c.name),
                  );
                  // Categorías con al menos un producto en el POS: las demás
                  // se ven tenues para no hacer clic en una letra vacía.
                  const withProducts = new Set(
                    products.map((p) => p.category_id),
                  );
                  return categories.map((category, i) => {
                    const empty = !withProducts.has(category.id);
                    return (
                    <button
                      key={category.id}
                      onClick={() => setSelectedCategory(category.id)}
                      title={
                        empty
                          ? `${category.name} (sin productos)`
                          : category.name
                      }
                      aria-label={category.name}
                      className={`shrink-0 h-8 min-w-8 px-2 inline-flex items-center justify-center cursor-pointer rounded-full text-xs md:text-sm font-semibold transition-colors ${
                        selectedCategory === category.id
                          ? "bg-brand text-white"
                          : "bg-gray-100 text-gray-900 hover:bg-brand hover:text-white"
                      } ${empty && selectedCategory !== category.id ? "opacity-40" : ""}`}
                    >
                      {initials[i]}
                    </button>
                    );
                  });
                })()}
              </div>

              <div
                className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2 md:gap-3 max-h-[400px] md:max-h-[500px] overflow-y-auto"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (
                    visibleCount < filteredProducts.length &&
                    el.scrollTop + el.clientHeight >= el.scrollHeight - 300
                  ) {
                    showMoreProducts();
                  }
                }}
              >
                {filteredProducts.length > 0 ? (
                  <>
                  {filteredProducts.slice(0, visibleCount).map((listedProduct) => {
                    const product = priceForList(listedProduct);
                    const offer = getProductOffer(product.id);
                    const hasOffer = offer && offer.discount_percentage > 0;
                    const originalPrice = product.sale_price;
                    const discountedPrice = hasOffer
                      ? product.sale_price -
                        (product.sale_price * offer.discount_percentage) / 100
                      : product.sale_price;

                    return (
                      <Card
                        key={product.id}
                        className={`flex flex-col cursor-pointer hover:border-brand transition-colors relative overflow-hidden ${hasOffer ? "border-2 border-brand/80" : ""}`}
                        onClick={() => addToCart(product)}
                      >
                        {floatingProducts.has(product.id) && (
                          <div
                            className="floating-plus-one-card"
                            aria-hidden="true"
                          >
                            +1
                          </div>
                        )}
                        <CardContent className="flex flex-1 flex-col p-0">
                          {/* Imagen del producto: de borde a borde de la tarjeta */}
                          <div className="relative w-full aspect-square bg-gray-50 overflow-hidden">
                            {hasOffer && (
                              <div className="absolute top-0 right-0 z-10 bg-brand text-white text-xs font-bold px-2 py-1 rounded-bl-md">
                                -{offer.discount_percentage}%
                              </div>
                            )}
                            {product.images && product.images.length > 0 ? (
                              <Image
                                src={posProductImageUrl(product.images[0])}
                                alt={product.name}
                                fill
                                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                                className="object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Package className="h-8 w-8 md:h-12 md:w-12 text-gray-300" />
                              </div>
                            )}
                          </div>
                          {/* Texto pegado abajo de la tarjeta (mt-auto) */}
                          <div className="mt-auto px-2 pb-2 pt-1.5 md:px-2.5">
                            <h4 className="font-semibold text-[11px] md:text-xs leading-tight mb-0.5 line-clamp-2 text-gray-950">
                              {product.name}
                            </h4>
                            <div>
                              {hasOffer ? (
                                <>
                                  <p className="text-[11px] text-gray-900 line-through leading-tight">
                                    {formatCurrency(originalPrice)}
                                  </p>
                                  <p className="font-num text-sm md:text-base font-bold leading-tight text-gray-950">
                                    {formatCurrency(discountedPrice)}
                                  </p>
                                </>
                              ) : (
                                <p className="font-num text-sm md:text-base font-bold leading-tight text-gray-950">
                                  {formatCurrency(product.sale_price)}
                                  {isSoldByWeight(product) && (
                                    <span className="text-[11px] font-medium text-gray-700">/{weightUnitOf(product)}</span>
                                  )}
                                </p>
                              )}
                            </div>
                            <p className="text-[11px] md:text-xs leading-tight font-medium text-gray-900">
                              Disponible:{" "}
                              {isSoldByWeight(product)
                                ? formatWeight(product.stock, weightUnitOf(product))
                                : product.sell_by_unit
                                  ? formatStock(product)
                                  : `${Math.round(product.stock)} ${product.package_name || "unidades"}`}
                            </p>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                  {visibleCount < filteredProducts.length && (
                    <button
                      type="button"
                      onClick={showMoreProducts}
                      className="col-span-full rounded-lg border border-dashed border-gray-300 py-2 text-xs font-medium text-gray-800 hover:border-brand hover:text-brand"
                    >
                      Ver más productos ({filteredProducts.length - visibleCount} más)
                    </button>
                  )}
                  </>
                ) : (
                  <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
                    <Package className="h-16 w-16 text-gray-300 mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                      No hay productos disponibles
                    </h3>
                    <p className="text-sm text-gray-800 mb-4">
                      {searchTerm || selectedCategory !== "all"
                        ? "Intenta cambiar los filtros de búsqueda"
                        : "Todos tus productos están sin stock"}
                    </p>
                    {searchTerm.trim() && (
                      <Button
                        onClick={() =>
                          openQuickRegister({ name: searchTerm.trim() })
                        }
                        className="bg-brand hover:bg-brand-hover text-white"
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Registrar &quot;{searchTerm.trim()}&quot;
                      </Button>
                    )}
                    {!searchTerm && selectedCategory === "all" && (
                      <Link
                        href="/dashboard/products"
                        className="text-brand hover:text-brand text-sm font-medium underline"
                      >
                        Ver todos los productos
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Panel derecho - Carrito. En escritorio sube hasta el borde
            superior (en el POS no hay bandeja de campana/tema/perfil). En el
            celular es un panel que entra desde la derecha (botón lateral). */}
        <div
          id="pos-cart-panel"
          className={cn(
            "space-y-4 order-1 lg:order-2",
            "max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:z-50 max-md:m-0 max-md:w-[92vw] max-md:max-w-md max-md:overflow-y-auto max-md:bg-[var(--shell-canvas)] max-md:px-3 max-md:pb-8 max-md:pt-5 max-md:shadow-2xl max-md:transition-[transform,visibility] max-md:duration-300 max-md:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            !cartOpen && "max-md:invisible max-md:translate-x-full",
          )}
        >
          {/* En escritorio la tarjeta no pasa del alto de la pantalla: la lista de
              productos tiene su propio scroll y el total con "Procesar Venta"
              queda siempre a la vista. En pantallas grandes la tarjeta ocupa todo
              el alto disponible: el cobro queda pegado abajo y la lista gana espacio. */}
          <Card
            ref={cartCardRef}
            data-guide="pos-cart"
            style={cartCardHeight ? { height: cartCardHeight } : undefined}
            className="receipt-edge relative rounded-b-none border-b-0 md:flex md:flex-col md:max-h-[calc(100dvh-9rem)] lg:sticky! lg:top-2 lg:max-h-none"
          >
            {/* Nuevo cliente (nueva venta en espera): en la esquina de la tarjeta para dejar la fila a las pestañas */}
            <button
              type="button"
              onClick={addHeldSale}
              disabled={processing}
              aria-label="Nuevo cliente"
              title="Nuevo cliente"
              className="absolute -top-2.5 -right-2.5 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-md ring-2 ring-white transition-transform hover:scale-110 hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
            >
              <Plus className="h-5 w-5" strokeWidth={2.5} />
            </button>
            <CardHeader className="pb-3 shrink-0">
              {/* Ventas en espera: una pestaña por cliente */}
              {/* Las flechas van en el margen de la tarjeta para dejar todo el ancho a las pestañas */}
              <div className="relative pb-3 mb-1 border-b border-dashed border-gray-300">
                {tabsScroll.overflow && (
                  <button
                    type="button"
                    onClick={() => scrollTabs(-1)}
                    disabled={!tabsScroll.left}
                    aria-label="Ver ventas anteriores"
                    title="Ver ventas anteriores"
                    className="absolute top-[calc(50%-0.375rem)] -translate-y-1/2 -left-5 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-brand bg-white text-brand shadow-sm hover:bg-brand-light disabled:border-gray-200 disabled:text-gray-300 disabled:shadow-none disabled:hover:bg-white"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" strokeWidth={3} />
                  </button>
                )}
                <div
                  ref={tabsScrollRef}
                  role="tablist"
                  aria-label="Ventas abiertas"
                  onScroll={updateTabsScroll}
                  className="flex w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {heldSales.map((sale) => {
                    const isActive = sale.id === activeSaleId;
                    const items = isActive ? cart : sale.cart;
                    const customer = isActive
                      ? selectedCustomer
                      : sale.customer;
                    const count = items.reduce((n, i) => n + (isSoldByWeight(i.product) ? 1 : i.quantity), 0);
                    const fullLabel =
                      customer?.name ?? `Cliente ${sale.number}`;
                    const canClose =
                      heldSales.length > 1 || items.length > 0 || !!customer;
                    return (
                      <div
                        key={sale.id}
                        data-sale-id={sale.id}
                        className={`flex items-center shrink-0 rounded-lg border text-xs md:text-sm transition-colors ${
                          isActive
                            ? "bg-brand border-brand text-white"
                            : "bg-white border-gray-300 text-gray-900 hover:border-brand"
                        }`}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => switchHeldSale(sale.id)}
                          disabled={processing}
                          title={fullLabel}
                          className={`flex items-center gap-1.5 py-1.5 pl-2.5 ${canClose ? "pr-1" : "pr-2.5"} max-w-36 disabled:cursor-not-allowed`}
                        >
                          <span className="truncate font-medium">
                            {customer ? customer.name.split(" ")[0] : fullLabel}
                          </span>
                          {count > 0 && (
                            <span
                              className={`rounded-full px-1.5 text-[10px] font-bold leading-4 ${
                                isActive
                                  ? "bg-white/25 text-white"
                                  : "bg-brand-light text-brand"
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </button>
                        {canClose && (
                          <button
                            type="button"
                            onClick={() => closeHeldSale(sale.id)}
                            disabled={processing}
                            aria-label={`Cerrar venta de ${fullLabel}`}
                            title="Cerrar esta venta"
                            className={`mr-1 rounded p-0.5 disabled:cursor-not-allowed ${
                              isActive
                                ? "hover:bg-white/20"
                                : "hover:bg-gray-100"
                            }`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {tabsScroll.overflow && (
                  <button
                    type="button"
                    onClick={() => scrollTabs(1)}
                    disabled={!tabsScroll.right}
                    aria-label="Ver más ventas"
                    title="Ver más ventas"
                    className="absolute top-[calc(50%-0.375rem)] -translate-y-1/2 -right-5 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-brand bg-white text-brand shadow-sm hover:bg-brand-light disabled:border-gray-200 disabled:text-gray-300 disabled:shadow-none disabled:hover:bg-white"
                  >
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={3} />
                  </button>
                )}
              </div>
              {/* Caja: debajo de las pestañas de ventas (y del botón "+"), con el
                  detalle de la sesión integrado. Sin permiso de caja no se ve. */}
              {!offlineMode && <CashRegisterControl compact />}
              {/* "¿Con cuánto paga?" como botón redondo debajo de "+" y la caja,
                  junto a la calculadora, en todos los tamaños de pantalla: el
                  carrito usa su espacio solo en los productos (pedido del
                  tendero: no ponerlo de nuevo dentro del carrito). */}
              {paymentMethod === "efectivo" && (
                <button
                  type="button"
                  onClick={() => {
                    recordTool("con-cuanto-paga");
                    setShowCashChange(true);
                  }}
                  aria-label="¿Con cuánto paga? Calcular el cambio"
                  title="¿Con cuánto paga? Calcular el cambio"
                  className={cn(
                    "absolute -right-2.5 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-md ring-2 ring-white transition-transform hover:scale-110 hover:bg-brand-hover",
                    offlineMode ? "top-9" : "top-[5.125rem]",
                  )}
                >
                  <HandCoins className="h-5 w-5" />
                </button>
              )}
              {/* Calculadora básica: el siguiente botón redondo de la columna
                  (debajo de la caja y de "¿Con cuánto paga?" cuando se paga en efectivo). */}
              <PosCalculator
                slot={paymentMethod === "efectivo" ? (offlineMode ? 2 : 3) : offlineMode ? 1 : 2}
              />
              <OfflineReadyButton onPrepare={prepareOffline} />
              <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                <div ref={cartIconRef} className="relative">
                  <ShoppingCart
                    className="h-4 w-4 md:h-5 md:w-5"
                    style={
                      cartBump
                        ? {
                            animation: "cartBump 0.5s ease forwards",
                            color: "#155dfc",
                          }
                        : {}
                    }
                  />
                  {cart.length > 0 && (
                    <span
                      className={`absolute -top-2 -right-2 bg-brand text-white text-[10px] font-bold rounded-full h-4 w-4 flex items-center justify-center ${cartBump ? "animate-ping-once" : ""}`}
                    >
                      {cart.reduce((sum, i) => sum + (isSoldByWeight(i.product) ? 1 : i.quantity), 0)}
                    </span>
                  )}
                </div>
                Carrito ({cart.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="md:flex md:flex-col md:flex-1 md:min-h-0">
              {/* Lista de precios: Lista 1 (local) o Lista 2 (por fuera) */}
              {priceListsOn && (
                <div className="mb-3 shrink-0">
                  <PriceListToggle
                    value={activePriceList}
                    onChange={changePriceList}
                    disabled={processing}
                  />
                </div>
              )}
              {/* Selector de Cliente */}
              <div data-guide="pos-customer" className="mb-3 pb-3 border-b border-dashed border-gray-300 shrink-0">
                {selectedCustomer ? (
                  <div className="space-y-2">
                    <div className="bg-brand-light/50 border border-brand/40 rounded-lg px-3 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <User className="h-4 w-4 shrink-0 text-brand" />
                          <p className="truncate text-sm font-medium text-brand">
                            {selectedCustomer.name}
                          </p>
                          <span className="shrink-0 text-xs text-brand/80">
                            {selectedCustomer.loyalty_points} pts
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedCustomer(null);
                            setCanRedeem(false);
                            setApplyDiscount(false);
                            setDiscountAmount(0);
                          }}
                          className="h-7 w-7 p-0"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Opción de canjear puntos */}
                    {canRedeem && (
                      <div className="bg-brand-light/50 border border-brand/40 rounded-lg p-3">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applyDiscount}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setApplyDiscount(checked);

                              if (checked) {
                                const total = cart.reduce((sum, item) => {
                                  const price =
                                    item.effectivePrice ||
                                    item.product.sale_price;
                                  return sum + lineAmount(price, item.quantity);
                                }, 0);
                                const discount = Math.round(
                                  total *
                                    (REWARD_CONSTANTS.DISCOUNT_PERCENTAGE /
                                      100),
                                );
                                setDiscountAmount(discount);
                              } else {
                                setDiscountAmount(0);
                              }
                            }}
                            className="w-4 h-4 text-brand rounded focus:ring-brand"
                          />
                          <div className="flex-1">
                            <p className="text-sm font-medium text-brand">
                              Canjear {REWARD_CONSTANTS.POINTS_FOR_DISCOUNT}{" "}
                              puntos por {REWARD_CONSTANTS.DISCOUNT_PERCENTAGE}%
                              de descuento
                            </p>
                            <p className="text-xs text-brand">
                              {applyDiscount
                                ? `Descuento: ${formatCurrency(discountAmount)}`
                                : "Marca para aplicar descuento"}
                            </p>
                          </div>
                        </label>
                      </div>
                    )}
                  </div>
                ) : (
                  <div ref={customerPickerRef} className="relative">
                    {/* Una sola fila: el cliente es opcional y no debe robarle
                        espacio a la lista de productos. */}
                    <button
                      type="button"
                      onClick={() => setShowCustomerSearch(!showCustomerSearch)}
                      aria-expanded={showCustomerSearch}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed border-brand/60 px-3 py-2 text-left transition-colors hover:bg-brand-light/50"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand">
                        <User className="h-4 w-4" />
                      </span>
                      <span className="flex-1 text-sm font-medium text-gray-800">
                        Cliente <span className="font-normal text-gray-800">(opcional)</span>
                      </span>
                      <span className="text-xs font-semibold text-brand">
                        {showCustomerSearch ? "Cerrar" : "Elegir"}
                      </span>
                    </button>

                    {/* Lista de clientes: se despliega justo debajo de "Cliente",
                        flotando sobre los productos (no los empuja), con su
                        propio fondo desenfocado. */}
                    {showCustomerSearch && (
                      <div className="absolute inset-x-0 top-full z-30 mt-2 space-y-2 rounded-xl border border-brand/30 bg-[var(--shell-canvas)]/20 p-3 shadow-xl backdrop-blur-sm">
                        <Input
                          autoFocus
                          placeholder="Buscar cliente..."
                          value={customerSearchTerm}
                          onChange={(e) =>
                            setCustomerSearchTerm(e.target.value)
                          }
                          className="text-sm"
                        />

                        {/* Botón para crear nuevo cliente */}
                        {!showNewCustomerForm && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full text-xs"
                            onClick={() => setShowNewCustomerForm(true)}
                          >
                            <Plus className="h-3 w-3 mr-1" />
                            Crear Nuevo Cliente
                          </Button>
                        )}

                        {/* Formulario de creación de cliente */}
                        {showNewCustomerForm && (
                          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-2">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-xs font-semibold text-gray-900">
                                Nuevo Cliente
                              </p>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setShowNewCustomerForm(false);
                                  setNewCustomerData({
                                    name: "",
                                    phone: "",
                                    email: "",
                                    whatsappOptIn: false,
                                    whatsappPromoOptIn: false,
                                  });
                                }}
                                className="h-6 w-6 p-0"
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                            <Input
                              placeholder="Nombre *"
                              value={newCustomerData.name}
                              onChange={(e) =>
                                setNewCustomerData({
                                  ...newCustomerData,
                                  name: e.target.value,
                                })
                              }
                              className="text-xs h-8"
                            />
                            <Input
                              placeholder="Celular para WhatsApp (opcional)"
                              type="tel"
                              inputMode="numeric"
                              value={newCustomerData.phone}
                              onChange={(e) =>
                                setNewCustomerData({
                                  ...newCustomerData,
                                  phone: e.target.value,
                                })
                              }
                              className="text-xs h-8"
                            />
                            <Input
                              placeholder="Email (opcional)"
                              type="email"
                              value={newCustomerData.email}
                              onChange={(e) =>
                                setNewCustomerData({
                                  ...newCustomerData,
                                  email: e.target.value,
                                })
                              }
                              className="text-xs h-8"
                            />
                            {WHATSAPP_AUTO && (<>
                            {/* Permiso para recordatorios de fiado por WhatsApp (Meta y la ley lo exigen) */}
                            <label className="flex cursor-pointer items-start gap-2 text-xs">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 accent-[#25D366]"
                                checked={newCustomerData.whatsappOptIn}
                                onChange={(e) =>
                                  setNewCustomerData({
                                    ...newCustomerData,
                                    whatsappOptIn: e.target.checked,
                                  })
                                }
                              />
                              <span>Acepta recordatorios de fiado por WhatsApp</span>
                            </label>
                            {/* Permiso para saludos como "te extrañamos" (otro uso, otro permiso) */}
                            <label className="flex cursor-pointer items-start gap-2 text-xs">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 accent-[#25D366]"
                                checked={newCustomerData.whatsappPromoOptIn}
                                onChange={(e) =>
                                  setNewCustomerData({
                                    ...newCustomerData,
                                    whatsappPromoOptIn: e.target.checked,
                                  })
                                }
                              />
                              <span>Acepta saludos de la tienda por WhatsApp</span>
                            </label>
                            </>)}
                            <Button
                              size="sm"
                              className="w-full text-xs h-8"
                              onClick={handleCreateCustomer}
                            >
                              Crear Cliente
                            </Button>
                          </div>
                        )}

                        {/* Lista de clientes */}
                        <div className="max-h-64 overflow-y-auto space-y-1">
                          {customers
                            .filter(
                              (c) =>
                                c.name
                                  .toLowerCase()
                                  .includes(customerSearchTerm.toLowerCase()) ||
                                c.phone?.includes(customerSearchTerm) ||
                                c.email
                                  ?.toLowerCase()
                                  .includes(customerSearchTerm.toLowerCase()),
                            )
                            .slice(0, 10)
                            .map((customer) => (
                              <button
                                key={customer.id}
                                onClick={async () => {
                                  setSelectedCustomer(customer);
                                  setShowCustomerSearch(false);
                                  setCustomerSearchTerm("");
                                  setShowNewCustomerForm(false);

                                  // Verificar si el cliente puede canjear puntos
                                  const eligible = await canRedeemDiscount(
                                    customer.id,
                                    getToken,
                                  );
                                  setCanRedeem(eligible);
                                  setApplyDiscount(false);
                                  setDiscountAmount(0);
                                }}
                                className="w-full text-left p-2 hover:bg-gray-100 rounded text-xs"
                              >
                                <p className="font-medium">{customer.name}</p>
                                <p className="text-gray-800">
                                  {customer.phone || customer.email}
                                </p>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Aviso: guardar la venta con su cliente para poder
                        retenerlo (saber si deja de venir y escribirle). */}
                    {cart.length > 0 && !showCustomerSearch && (
                      <CustomerCaptureHint onPick={() => setShowCustomerSearch(true)} />
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1 max-h-[300px] md:max-h-none md:flex-1 md:min-h-[7rem] overflow-y-auto mb-3 md:-mr-2 md:pr-2">
                {cart.length === 0 ? (
                  <p className="text-center text-gray-800 py-6 text-sm">
                    Carrito vacío
                  </p>
                ) : (
                  cart.map((item) => {
                    const price =
                      item.effectivePrice || item.product.sale_price;
                    const unitLabel = item.isUnitSale
                      ? item.product.unit_name || "unidad"
                      : item.product.package_name || "paquete";

                    return (
                      <div
                        key={`${item.product.id}-${item.isUnitSale ? "unit" : "package"}`}
                        className={cn(
                          "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2 py-1 md:flex-nowrap",
                          item.hasOffer
                            ? "bg-brand-light/50 border-brand/60"
                            : "border-gray-300",
                          // Cantidad mayor a 1: resalta para notar un escaneo doble
                          item.quantity > 1 &&
                            !isSoldByWeight(item.product) &&
                            "bg-brand-light/40 border-brand/50",
                        )}
                      >
                        <p
                          className="w-full min-w-0 text-sm font-medium leading-snug md:w-auto md:flex-1 md:truncate"
                          title={item.product.name}
                        >
                          {item.product.name}
                          {item.isUnitSale && (
                            <span className="ml-1 text-[10px] text-brand">
                              ({unitLabel})
                            </span>
                          )}
                        </p>
                        <span className="hidden xl:inline font-num text-xs text-gray-800 whitespace-nowrap">
                          {formatCurrency(price)}
                        </span>
                        {isSoldByWeight(item.product) ? (
                          <button
                            type="button"
                            aria-label={`Cambiar peso de ${item.product.name}`}
                            onClick={() => setWeightProduct(item.product)}
                            className="flex h-9 md:h-7 shrink-0 items-center gap-1 rounded-md border border-brand/60 bg-brand-light/40 px-2 text-sm font-bold font-num text-brand cursor-pointer"
                          >
                            {formatWeight(item.quantity, weightUnitOf(item.product))}
                            <span className="text-[10px] font-medium">cambiar</span>
                          </button>
                        ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label="Quitar uno"
                            onClick={() =>
                              updateQuantity(item.product.id, -1, item.isUnitSale)
                            }
                            className="flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-md bg-brand text-white hover:bg-brand-hover cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`Cantidad de ${item.product.name}`}
                            value={item.quantity === 0 ? "" : item.quantity}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const value = e.target.value;
                              if (value !== "" && !/^\d+$/.test(value)) return;
                              if (value === "") {
                                // Campo vacío mientras se escribe
                                setCart((prev) =>
                                  prev.map((c) =>
                                    c.product.id === item.product.id &&
                                    c.isUnitSale === item.isUnitSale
                                      ? { ...c, quantity: 0 }
                                      : c,
                                  ),
                                );
                              } else {
                                setDirectQuantity(
                                  item.product.id,
                                  parseInt(value),
                                  item.isUnitSale,
                                );
                              }
                            }}
                            onBlur={(e) => {
                              if (
                                e.target.value === "" ||
                                parseInt(e.target.value) === 0
                              ) {
                                setDirectQuantity(
                                  item.product.id,
                                  1,
                                  item.isUnitSale,
                                );
                              }
                            }}
                            className={cn(
                              "h-9 md:h-7 w-10 rounded-md border border-gray-300 text-center text-[16px] md:text-sm font-bold font-num p-0",
                              item.quantity > 1 &&
                                "border-brand text-brand",
                            )}
                          />
                          <button
                            type="button"
                            aria-label="Agregar uno"
                            onClick={() =>
                              updateQuantity(item.product.id, 1, item.isUnitSale)
                            }
                            className="flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-md bg-brand text-white hover:bg-brand-hover cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        )}
                        <span className="flex-1 text-right font-num text-sm font-bold text-brand whitespace-nowrap md:w-20 md:flex-none">
                          {formatCurrency(lineAmount(price, item.quantity))}
                        </span>
                        <button
                          type="button"
                          aria-label="Eliminar del carrito"
                          onClick={() =>
                            removeFromCart(item.product.id, item.isUnitSale)
                          }
                          className="flex h-9 w-9 md:h-7 md:w-7 shrink-0 items-center justify-center rounded-md hover:bg-brand-light/50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4 text-brand" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {cart.length > 0 && (
                <>
                  <div className="shrink-0 border-t border-dashed border-gray-300 pt-3 space-y-2">
                    {discountAmount > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-sm text-gray-800">
                          <span>Subtotal:</span>
                          <span>
                            {formatCurrency(
                              cart.reduce((sum, item) => {
                                const price =
                                  item.effectivePrice ||
                                  item.product.sale_price;
                                return sum + lineAmount(price, item.quantity);
                              }, 0),
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm text-brand font-semibold">
                          <span>
                            Descuento ({REWARD_CONSTANTS.DISCOUNT_PERCENTAGE}%):
                          </span>
                          <span>-{formatCurrency(discountAmount)}</span>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-base md:text-lg font-bold">
                      <span className="flex items-center gap-3">
                        Total
                        {/* Nequi a un lado del total desde el primer producto
                            escaneado: al tocarlo se abre el QR en grande (o,
                            si la tienda no tiene QR, cómo registrarlo) */}
                        {userProfile && (
                          <NequiQrButton onOpen={openQrFromCart} />
                        )}
                      </span>
                      <span className="font-num text-2xl md:text-3xl text-brand">
                        {formatCurrency(calculateTotal())}
                      </span>
                    </div>

                    {/* Aviso a las tiendas de que la N sirve para cobrar con Nequi */}
                    {userProfile && !practiceMode && (
                      <NequiQrNotice hasQr={!!userProfile.payment_qr_url} />
                    )}

                    <div data-guide="pos-payment" className="flex items-center gap-2">
                      <label htmlFor="pos-payment-method" className="shrink-0 text-xs md:text-sm font-medium">
                        Pago:
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          setPaymentMethod(
                            e.target.value as
                              | "efectivo"
                              | "nequi"
                              | "tarjeta"
                              | "transferencia"
                              | "credito",
                          )
                        }
                        id="pos-payment-method"
                        className="flex-1 min-w-0 h-9 rounded-md border border-gray-300 px-3 text-sm"
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="nequi">Nequi</option>
                        {/* <option value="tarjeta">Tarjeta</option> */}
                        {/* <option value="transferencia">Transferencia</option> */}
                        <option value="credito" disabled={!selectedCustomer}>
                          Crédito {!selectedCustomer && "(Requiere cliente)"}
                        </option>
                      </select>
                    </div>

                    {/* Selector de plazo de crédito - solo visible cuando se selecciona crédito */}
                    {paymentMethod === "credito" && (
                      <div className="space-y-1.5 md:space-y-2">
                        <label className="text-xs md:text-sm font-medium">
                          Plazo de Pago:
                        </label>
                        <select
                          value={creditDays}
                          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                            setCreditDays(Number(e.target.value))
                          }
                          className="w-full h-9 md:h-10 rounded-md border border-gray-300 px-3 text-sm"
                        >
                          <option value={7}>7 días</option>
                          <option value={15}>15 días</option>
                          <option value={30}>30 días</option>
                          <option value={45}>45 días</option>
                          <option value={60}>60 días</option>
                        </select>
                      </div>
                    )}

                    <Button
                      data-guide="pos-checkout"
                      className="w-full text-sm md:text-base"
                      size="lg"
                      onClick={() => {
                        // Con Nequi/transferencia, primero mostrar el QR de
                        // pago para que el cliente pague; la venta se procesa
                        // cuando el tendero confirma que recibió el pago.
                        if (
                          paymentMethod === "nequi" ||
                          paymentMethod === "transferencia"
                        ) {
                          setShowQrModal(true);
                        } else {
                          processSale();
                        }
                      }}
                      disabled={processing}
                    >
                      <DollarSign className="mr-2 h-4 w-4 md:h-5 md:w-5" />
                      {processing
                        ? "Procesando..."
                        : practiceMode
                          ? "Procesar venta de práctica"
                          : "Procesar Venta"}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Celular: fondo oscuro detrás del carrito abierto */}
      {cartOpen && (
        <div
          className="cart-overlay-in fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={() => setCartOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Celular: X pequeña en la esquina superior izquierda del carrito (sobre su
          borde) para cerrarlo y seguir agregando. Va fuera del panel porque el
          panel se desliza con translate y eso rompería el "fixed"; el "right"
          sigue el ancho del panel (92vw, máximo 28rem). */}
      {cartOpen && (
        <button
          type="button"
          onClick={() => setCartOpen(false)}
          aria-label="Cerrar carrito"
          title="Cerrar carrito"
          style={{ right: "calc(min(92vw, 28rem) - 1.125rem)" }}
          className="fixed top-3 z-[60] flex h-9 w-9 touch-manipulation items-center justify-center rounded-full bg-brand text-white shadow-lg ring-2 ring-[var(--shell-canvas)] md:hidden"
        >
          <X className="h-5 w-5" strokeWidth={2.5} />
        </button>
      )}

      {/* Celular: botón lateral que abre el carrito, con cantidad y total */}
      {!cartOpen && (
        <button
          type="button"
          data-guide="pos-cart"
          onClick={() => setCartOpen(true)}
          aria-controls="pos-cart-panel"
          aria-expanded={cartOpen}
          aria-label={`Ver carrito: ${cartItemCount} ${cartItemCount === 1 ? "producto" : "productos"}, ${formatCurrency(calculateTotal())}`}
          className="cart-side-tab fixed right-0 top-1/2 z-40 flex min-w-12 touch-manipulation flex-col items-center gap-1.5 rounded-l-2xl bg-brand py-4 pl-3.5 pr-2.5 text-white shadow-lg md:hidden"
        >
          {/* La key reinicia la animación de "salto" cada vez que cambia la cantidad */}
          <span key={cartItemCount} className={cartItemCount > 0 ? "cart-tab-bump flex flex-col items-center gap-1.5" : "flex flex-col items-center gap-1.5"}>
            <ShoppingCart className="h-5 w-5" />
            {cartItemCount > 0 && (
              <span className="min-w-5 rounded-full bg-white px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-brand">
                {cartItemCount}
              </span>
            )}
          </span>
          <span className="font-num text-[11px] font-semibold leading-none [writing-mode:vertical-rl] rotate-180">
            {cartItemCount > 0 ? formatCurrency(calculateTotal()) : "Carrito"}
          </span>
        </button>
      )}

      {/* ¿Con cuánto paga? Cambio en efectivo con billetes */}
      {showCashChange && (
        <CashChangeModal
          isOpen
          total={calculateTotal()}
          onClose={() => setShowCashChange(false)}
          onCharge={() => {
            setShowCashChange(false);
            processSale();
          }}
        />
      )}

      {/* Modal de cobro con QR (Nequi/Daviplata/transferencia) */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 modal-backdrop flex items-center justify-center p-4"
          onClick={cancelQrModal}
        >
          <div
            className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {userProfile?.payment_qr_url ? (
              <>
                <div className="text-center">
                  <h3 className="text-lg font-bold">Cobrar con QR</h3>
                  <p className="text-sm text-gray-800">
                    Muéstrale este código al cliente
                  </p>
                </div>
                <div className="flex justify-center">
                  <Image
                    src={userProfile.payment_qr_url}
                    alt="QR de pago"
                    width={280}
                    height={280}
                    className="rounded-lg border"
                  />
                </div>
                <div className="text-center bg-brand-light/50 border border-brand/40 rounded-lg py-3">
                  <p className="text-sm text-brand font-medium">
                    El cliente debe pagar
                  </p>
                  <p className="text-3xl font-bold text-brand">
                    {formatCurrency(calculateTotal())}
                  </p>
                </div>
                <Button
                  className="w-full"
                  size="lg"
                  disabled={processing}
                  onClick={() => {
                    setShowQrModal(false);
                    qrPrevPaymentMethod.current = null;
                    processSale();
                  }}
                >
                  ✓ El cliente ya pagó — Procesar venta
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={cancelQrModal}
                >
                  Cancelar
                </Button>
              </>
            ) : (
              <>
                <div className="text-center">
                  <h3 className="text-lg font-bold">
                    No has registrado tu QR de pagos
                  </h3>
                  <p className="text-sm text-gray-800 mt-2">
                    Registra el QR de tu Nequi, Daviplata o cuenta bancaria para
                    mostrárselo al cliente al momento de cobrar. Lo encuentras
                    en la app de tu banco o billetera.
                  </p>
                </div>
                <div className="text-center bg-gray-50 border rounded-lg py-3">
                  <p className="text-sm text-gray-800">Total a cobrar</p>
                  <p className="text-2xl font-bold">
                    {formatCurrency(calculateTotal())}
                  </p>
                </div>
                <Link href="/dashboard/config">
                  <Button className="w-full" size="lg">
                    Ir a Configuración y agregar mi QR
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={processing}
                  onClick={() => {
                    setShowQrModal(false);
                    qrPrevPaymentMethod.current = null;
                    processSale();
                  }}
                >
                  Procesar sin QR (el cliente ya pagó)
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal de Factura */}
      {userProfile && lastSale && (
        <InvoiceModal
          open={showInvoiceModal}
          onOpenChange={setShowInvoiceModal}
          sale={lastSale}
          saleItems={lastSaleItems}
          customer={lastSaleCustomer}
          storeInfo={userProfile}
          cashierName={user?.fullName || undefined}
        />
      )}

      {/* Venta por peso (frutas y verduras) */}
      <WeightSaleModal
        key={weightProduct?.id ?? "none"}
        product={weightProduct}
        isOpen={!!weightProduct}
        pricePerUnit={
          weightCartItem
            ? weightCartItem.effectivePrice || weightCartItem.product.sale_price
            : weightProduct?.sale_price || 0
        }
        initialWeight={weightCartItem?.quantity}
        availableStock={
          weightProduct && tracksInventory(weightProduct)
            ? weightProduct.stock
            : Infinity
        }
        onClose={() => setWeightProduct(null)}
        onConfirm={handleWeightConfirm}
      />

      {/* Modal de Selección de Unidades */}
      {selectedProductForUnits && (
        <UnitSelectorModal
          product={selectedProductForUnits}
          cartUnits={cart
            .filter((i) => i.product.id === selectedProductForUnits.id)
            .reduce((n, i) => n + (i.isUnitSale ? i.quantity : i.quantity * (i.product.units_per_package || 1)), 0)}
          isOpen={showUnitSelector}
          onClose={() => {
            setShowUnitSelector(false);
            setSelectedProductForUnits(null);
          }}
          onConfirm={handleUnitSelectorConfirm}
        />
      )}

      <style>{`
        @keyframes cartBump {
          0%   { transform: scale(1); }
          30%  { transform: scale(1.6) rotate(-12deg); }
          60%  { transform: scale(1.3) rotate(8deg); }
          100% { transform: scale(1) rotate(0deg); }
        }
        @keyframes floatUpCard {
          0%   { opacity: 1; transform: translate(-50%, 0) scale(1.1); }
          70%  { opacity: 1; transform: translate(-50%, -55px) scale(1.3); }
          100% { opacity: 0; transform: translate(-50%, -75px) scale(0.9); }
        }
        .floating-plus-one-card {
          position: absolute;
          bottom: 30%;
          left: 50%;
          animation: floatUpCard 0.85s ease-out forwards;
          font-size: 1.6rem;
          font-weight: 900;
          color: #155dfc;
          text-shadow: 0 0 12px rgba(21,93,252,0.5), 0 2px 4px rgba(0,0,0,0.15);
          pointer-events: none;
          z-index: 50;
          user-select: none;
          white-space: nowrap;
        }
      `}</style>
    </div>
  );
}
