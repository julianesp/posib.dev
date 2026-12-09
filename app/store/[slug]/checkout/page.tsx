"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  getStoreConfig,
  StoreConfig,
  createOrder,
  CreateOrderData,
  calculateDiscountedPrice,
  calculateLineTotals,
  getStoreShippingZones,
  ShippingZonePublic,
  submitPaymentReference,
} from "@/lib/storefront-api";
import { allowedDeliveryMethods } from "@/lib/storefront-delivery";
import { hasValidNequiNumber } from "@/lib/store-readiness";
import { useStorefrontUser } from "@/lib/storefront-user-context";
import { detectNequiPlatform, nequiAppLink } from "@/lib/nequi-app-link";
import { formatCurrency } from "@/lib/utils";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import {
  clearPendingOrder,
  readCart,
  readPendingOrder,
  writeCart,
  writePendingOrder,
  type PendingOrder,
  type StoreCartItem,
} from "@/lib/storefront-cart";
import {
  ArrowDown,
  ArrowLeft,
  ShoppingCart,
  User,
  Loader2,
  Store,
  Truck,
  MessageSquare,
  Download,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { isDemoStore, DEMO_STORE_MESSAGE } from "@/lib/storefront-demo";

import { storeTheme } from "@/lib/store-theme";
// El dispositivo del cliente no cambia mientras está en la página.
const noopSubscribe = () => () => {};

type CartItem = StoreCartItem;

export default function CheckoutPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const demoStore = isDemoStore(slug);

  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [shippingZones, setShippingZones] = useState<ShippingZonePublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [orderCompleted, setOrderCompleted] = useState(false);

  // Datos del formulario
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  // Cliente con cuenta: sus datos se llenan solos y el pedido queda en "Mis compras".
  const { user: account, token: sessionToken } = useStorefrontUser();
  const [prefilledFor, setPrefilledFor] = useState<string | null>(null);
  if (account && prefilledFor !== account.id) {
    setPrefilledFor(account.id);
    if (!customerName) setCustomerName(account.name);
    if (!customerPhone && account.phone) setCustomerPhone(account.phone);
    if (!customerEmail) setCustomerEmail(account.email);
  }
  const [deliveryMethod, setDeliveryMethod] = useState<"pickup" | "shipping">(
    "pickup"
  );
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [selectedZoneId, setSelectedZoneId] = useState("");
  const [notes, setNotes] = useState("");

  // Datos del pedido completado
  const [orderNumber, setOrderNumber] = useState("");
  const [orderTotal, setOrderTotal] = useState(0);
  const [storeWhatsApp, setStoreWhatsApp] = useState("");
  const [storeNequiNumber, setStoreNequiNumber] = useState("");
  // Celular del cliente (Android / iPhone) para el botón "Abrir Nequi"; en el
  // servidor y en computador no hay botón.
  const nequiPlatform = useSyncExternalStore(
    noopSubscribe,
    () => detectNequiPlatform(navigator.userAgent, navigator.maxTouchPoints),
    () => "desktop" as const,
  );
  const nequiLink = nequiAppLink(nequiPlatform);
  // Items del pedido confirmado, preservados para el PDF (el carrito se vacía)
  const [orderItems, setOrderItems] = useState<CartItem[]>([]);
  const [orderShippingCost, setOrderShippingCost] = useState(0);

  // Referencia de pago de Nequi: el pedido no se factura como pagado hasta que
  // el cliente la registra y el tendero la verifica en su app.
  const [orderToken, setOrderToken] = useState("");
  const [referenceInput, setReferenceInput] = useState("");
  const [referenceSent, setReferenceSent] = useState<string | null>(null);
  const [editingReference, setEditingReference] = useState(false);
  const [submittingReference, setSubmittingReference] = useState(false);

  useEffect(() => {
    loadConfigAndCart();
  }, [slug]);

  const restorePendingOrder = (pending: PendingOrder, nequiNumber: string) => {
    setOrderNumber(pending.orderNumber);
    setOrderToken(pending.token);
    setOrderTotal(pending.total);
    setOrderShippingCost(pending.shippingCost);
    setStoreWhatsApp(pending.storeWhatsApp);
    setStoreNequiNumber(nequiNumber);
    setOrderItems(pending.items);
    setCustomerName(pending.customerName);
    setCustomerPhone(pending.customerPhone);
    setDeliveryMethod(pending.deliveryMethod);
    setDeliveryAddress(pending.deliveryAddress);
    setNotes(pending.notes);
    setReferenceSent(pending.paymentReference);
    setOrderCompleted(true);
  };

  const loadConfigAndCart = async () => {
    try {
      setLoading(true);
      const [configData, zonesData] = await Promise.all([
        getStoreConfig(slug),
        getStoreShippingZones(slug),
      ]);
      setConfig(configData);
      setShippingZones(zonesData);

      // Método de entrega por defecto: el único que ofrezca la tienda.
      const delivery = allowedDeliveryMethods(configData);
      if (!delivery.shipping) {
        setDeliveryMethod("pickup");
      } else if (!delivery.pickup) {
        setDeliveryMethod("shipping");
      }

      // Cargar carrito desde localStorage
      const parsedCart = readCart(slug);
      if (parsedCart.length === 0) {
        // Carrito vacío: si hay un pedido esperando el pago (recarga o regreso
        // del cliente), se retoma; si no, se vuelve al carrito.
        const pending = readPendingOrder(slug);
        if (pending) {
          restorePendingOrder(pending, configData.store_nequi_number || "");
          return;
        }
        router.push(`/store/${slug}/cart`);
        return;
      }
      setCart(parsedCart);
    } catch (err) {
      console.error("Error loading checkout:", err);
      toast.error("Error al cargar el checkout");
    } finally {
      setLoading(false);
    }
  };

  // Mensaje para el WhatsApp del tendero: pedido, productos, total y la
  // referencia de Nequi (código único con el que identifica quién le pagó).
  const buildOrderWhatsAppUrl = (reference: string | null): string | null => {
    if (!storeWhatsApp) return null;

    let message = reference
      ? `Hola! Pagué por Nequi el pedido *${orderNumber}* por ${formatCurrency(orderTotal)}.\n*Referencia Nequi:* ${reference}\n`
      : `Hola! Acabo de realizar el pedido *${orderNumber}* por ${formatCurrency(orderTotal)}.\n`;
    message += `Mi nombre es ${customerName}.\n\n`;

    // Detalle de los productos pedidos con su precio, más envío y total, para
    // que el tendero pueda contrastarlo con el pago que le llegó a Nequi.
    message += `*Productos:*\n`;
    orderItems.forEach((item) => {
      const line = calculateLineTotals(
        item.price,
        item.quantity,
        item.discount_percentage
      );
      message += `• ${item.name} x${item.quantity} - ${formatCurrency(line.net)}\n`;
    });
    if (orderShippingCost > 0) {
      message += `• Envío a domicilio - ${formatCurrency(orderShippingCost)}\n`;
    }
    message += `*Total pagado:* ${formatCurrency(orderTotal)}\n\n`;

    message +=
      deliveryMethod === "pickup"
        ? "Recogeré el pedido en la tienda."
        : `Entrega a domicilio: ${deliveryAddress}.`;
    message += reference
      ? `\nAdjunto el comprobante. 📎`
      : `\nPagaré por Nequi.`;

    return buildWhatsAppLink(storeWhatsApp, message);
  };

  const sendOrderByWhatsApp = () => {
    const url = buildOrderWhatsAppUrl(referenceSent);
    if (url) window.open(url, "_blank");
  };

  // Descarga la imagen del QR de Nequi de la tienda, útil para quien paga
  // desde el mismo celular y no puede escanear su propia pantalla.
  const handleDownloadQr = async () => {
    if (!config?.payment_qr_url) return;
    try {
      const res = await fetch(config.payment_qr_url);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `QR-Nequi-${config.store_name || "tienda"}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Error descargando el QR:", err);
      toast.error("No se pudo descargar el QR");
    }
  };

  const calculateItemTotal = (item: CartItem): number =>
    calculateLineTotals(item.price, item.quantity, item.discount_percentage)
      .net;

  // Subtotal SIN descuentos (precio original) y total de descuentos, con el
  // mismo redondeo que el servidor
  const subtotalOriginal = cart.reduce(
    (sum, item) =>
      sum +
      calculateLineTotals(item.price, item.quantity, item.discount_percentage)
        .gross,
    0
  );
  const totalDiscount = cart.reduce(
    (sum, item) =>
      sum +
      calculateLineTotals(item.price, item.quantity, item.discount_percentage)
        .discount,
    0
  );

  // Subtotal con descuentos aplicados
  const subtotal = subtotalOriginal - totalDiscount;

  const selectedZone = shippingZones.find((z) => z.id === selectedZoneId);
  const shippingAmount =
    deliveryMethod === "shipping" && selectedZone
      ? selectedZone.shipping_cost
      : 0;
  const total = subtotal + shippingAmount;

  // ¿Están todos los datos obligatorios listos para confirmar el pedido?
  // Mientras esto sea false, el botón "Confirmar Pedido" queda deshabilitado
  // (gris); cuando se completa todo, se habilita (azul).
  // Solo se ofrecen las formas de entrega que la tienda tiene activas.
  const deliveryOptions = allowedDeliveryMethods(config ?? {});
  const meetsMinOrder = !(
    config?.store_min_order &&
    config.store_min_order > 0 &&
    subtotal < config.store_min_order
  );
  const shippingDataReady =
    deliveryMethod === "pickup" ||
    (deliveryAddress.trim().length > 0 && Boolean(selectedZoneId));
  const isFormValid =
    customerName.trim().length > 0 &&
    customerPhone.trim().length > 0 &&
    shippingDataReady &&
    meetsMinOrder;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (demoStore) {
      toast.error(DEMO_STORE_MESSAGE);
      return;
    }

    // Validaciones
    if (!customerName.trim()) {
      toast.error("Por favor ingresa tu nombre");
      return;
    }

    if (!customerPhone.trim()) {
      toast.error("Por favor ingresa tu teléfono");
      return;
    }

    if (deliveryMethod === "shipping") {
      if (!deliveryAddress.trim()) {
        toast.error("Por favor ingresa la dirección de entrega");
        return;
      }
      if (!selectedZoneId) {
        toast.error("Por favor selecciona una zona de envío");
        return;
      }
    }

    // Validar pedido mínimo solo si está configurado (sobre el subtotal de
    // productos: el costo de envío no debe "completar" el mínimo)
    if (config?.store_min_order && config.store_min_order > 0 && subtotal < config.store_min_order) {
      toast.error(
        `El pedido mínimo es de ${formatCurrency(config.store_min_order)}`
      );
      return;
    }

    try {
      setSubmitting(true);

      // Preparar datos del pedido
      const orderData: CreateOrderData = {
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_email: customerEmail.trim() || undefined,
        delivery_method: deliveryMethod,
        delivery_address:
          deliveryMethod === "shipping" ? deliveryAddress.trim() : undefined,
        shipping_zone_id:
          deliveryMethod === "shipping" ? selectedZoneId : undefined,
        notes: notes.trim() || undefined,
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
      };

      // Crear pedido (el servidor calcula precios, ofertas y envío)
      const response = await createOrder(slug, orderData, sessionToken);
      const whatsapp = response.store_whatsapp || config?.store_whatsapp || "";

      // Guardar datos del pedido
      setOrderNumber(response.order_number);
      setOrderToken(response.order_token);
      setOrderTotal(response.total);
      setStoreWhatsApp(whatsapp);
      setStoreNequiNumber(config?.store_nequi_number || "");

      // Preservar los items y el envío para el PDF antes de vaciar el carrito
      setOrderItems(cart);
      setOrderShippingCost(response.shipping_cost);

      // Guardar el pedido pendiente: si el cliente recarga, puede seguir
      // ingresando la referencia de su pago
      writePendingOrder(slug, {
        orderNumber: response.order_number,
        token: response.order_token,
        total: response.total,
        shippingCost: response.shipping_cost,
        storeWhatsApp: whatsapp,
        items: cart,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryMethod,
        deliveryAddress: deliveryMethod === "shipping" ? deliveryAddress.trim() : "",
        notes: notes.trim(),
        paymentReference: null,
        createdAt: Date.now(),
      });

      // Limpiar carrito
      writeCart(slug, []);
      setCart([]);

      // Marcar como completado. Sin aviso verde de "éxito": el pedido aún no
      // está pagado y la pantalla ya dice "Falta pagar" con los pasos.
      setOrderCompleted(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      console.error("Error creating order:", err);
      toast.error(err instanceof Error ? err.message : "Error al crear el pedido");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReference = async (e: React.FormEvent) => {
    if (demoStore) {
      e.preventDefault();
      toast.error(DEMO_STORE_MESSAGE);
      return;
    }
    e.preventDefault();

    const reference = referenceInput.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{3,29}$/.test(reference)) {
      toast.error(
        "Revisa el código de referencia: son de 4 a 30 letras o números, como aparece en tu comprobante de Nequi"
      );
      return;
    }

    // La pestaña se abre ya, dentro del toque: si se abriera después de esperar
    // al servidor, el navegador la bloquearía. Al guardar se le pone la
    // dirección de WhatsApp; si falla, se cierra.
    const waWindow = storeWhatsApp ? window.open("", "_blank") : null;
    if (waWindow) waWindow.opener = null;

    try {
      setSubmittingReference(true);
      const result = await submitPaymentReference(
        slug,
        orderNumber,
        orderToken,
        reference
      );

      setReferenceSent(result.payment_reference);
      setEditingReference(false);
      setReferenceInput("");

      const pending = readPendingOrder(slug);
      if (pending && pending.orderNumber === orderNumber) {
        writePendingOrder(slug, {
          ...pending,
          paymentReference: result.payment_reference,
        });
      }

      const waUrl = buildOrderWhatsAppUrl(result.payment_reference);
      if (waWindow && waUrl) {
        waWindow.location.href = waUrl;
        toast.success("Referencia guardada. Envía el mensaje en WhatsApp para avisarle a la tienda.");
      } else {
        waWindow?.close();
        toast.success("Referencia enviada. La tienda verificará tu pago.");
      }
    } catch (err) {
      waWindow?.close();
      console.error("Error enviando la referencia:", err);
      toast.error(
        err instanceof Error ? err.message : "No se pudo enviar la referencia"
      );
    } finally {
      setSubmittingReference(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand mx-auto mb-4"></div>
          <p className="text-black">Cargando checkout...</p>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md p-8">
          <ShoppingCart className="h-16 w-16 text-gray-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-800 mb-2">
            Tienda no encontrada
          </h1>
          <Link href="/">
            <Button>Volver al inicio</Button>
          </Link>
        </div>
      </div>
    );
  }

  const primaryColor = storeTheme(config).primary;
  const secondaryColor = storeTheme(config).hover;

  // Vista de pedido completado: pagar por Nequi y escribir la referencia.
  // En el computador va el QR a un lado y los pasos al otro; en el celular no
  // hay QR (no se escanea la propia pantalla): botón que abre Nequi y número.
  if (orderCompleted) {
    const isPhone = Boolean(nequiLink);
    const showQr = Boolean(config.payment_qr_url) && !isPhone;

    const referenceForm = (!referenceSent || editingReference) && (
      <form onSubmit={handleSubmitReference} className="space-y-2">
        {/* El paso "2. Escribe la referencia" ya lo dice: etiqueta solo para lectores de pantalla. */}
        <Label htmlFor="payment-reference" className="sr-only">
          Referencia del pago
        </Label>
        <p className="text-xs text-gray-600">
          Sale en el comprobante de Nequi, por ejemplo M1234567.
          {storeWhatsApp && " Al enviarla se abre el WhatsApp de la tienda con tu referencia."}
        </p>
        <div className="flex gap-2">
          <Input
            id="payment-reference"
            value={referenceInput}
            onChange={(e) => setReferenceInput(e.target.value)}
            placeholder="M1234567"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={40}
            className="h-11 font-mono uppercase"
          />
          <Button
            type="submit"
            disabled={submittingReference || !referenceInput.trim()}
            className="h-11 shrink-0 bg-brand text-white hover:bg-brand-hover"
          >
            {submittingReference && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {editingReference ? "Corregir" : "Enviar"}
          </Button>
        </div>
      </form>
    );

    const nequiNumberRow = storeNequiNumber && (
      <div className="flex items-center justify-between rounded-lg border bg-white px-4 py-3">
        <div>
          <p className="text-xs text-gray-500">Nequi</p>
          <p className="text-lg font-bold text-gray-900">{storeNequiNumber}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            navigator.clipboard.writeText(storeNequiNumber);
            toast.success("Número copiado");
          }}
          className="h-9 border border-brand px-4 font-semibold text-brand hover:bg-brand-light"
        >
          Copiar
        </Button>
      </div>
    );

    return (
      <div className="min-h-screen bg-gray-50">
        <div className="mx-auto max-w-4xl px-4 py-6 md:py-10">
          {/* Resumen: número, total y estado (una sola vez) */}
          <div className="rounded-xl border bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-gray-500">Pedido {orderNumber}</p>
                <p className="text-3xl font-bold text-gray-900">{formatCurrency(orderTotal)}</p>
              </div>
              {referenceSent ? (
                <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                  Pago en verificación
                </span>
              ) : (
                /* Lleva a los pasos de pago y pone el cursor en la referencia. */
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById("pasos-pago")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    window.setTimeout(() => document.getElementById("payment-reference")?.focus({ preventScroll: true }), 400);
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-hover"
                >
                  Falta pagar
                  <ArrowDown className="h-4 w-4" />
                </button>
              )}
            </div>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-gray-600">
                Ver productos ({orderItems.length})
              </summary>
              <div className="mt-2 space-y-1 border-t pt-2">
                {orderItems.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3">
                    <span className="text-gray-800">
                      {item.name} x{item.quantity}
                    </span>
                    <span className="whitespace-nowrap text-gray-900">
                      {formatCurrency(calculateItemTotal(item))}
                    </span>
                  </div>
                ))}
                {orderShippingCost > 0 && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-800">Envío a domicilio</span>
                    <span className="whitespace-nowrap text-gray-900">{formatCurrency(orderShippingCost)}</span>
                  </div>
                )}
              </div>
            </details>
          </div>

          {referenceSent && !editingReference ? (
            /* Ya envió la referencia: solo falta que el tendero confirme */
            <div className="mt-4 space-y-3 rounded-xl border bg-white p-5">
              <p className="text-sm text-gray-800">
                Recibimos la referencia <span className="font-mono font-semibold">{referenceSent}</span>. La tienda
                revisa que llegó tu pago y confirma tu pedido
                {deliveryMethod === "pickup" ? "; luego puedes pasar a recogerlo." : "; luego coordina la entrega."}
              </p>
              {storeWhatsApp && (
                <Button
                  type="button"
                  className="h-11 w-full bg-brand text-white hover:bg-brand-hover"
                  onClick={sendOrderByWhatsApp}
                >
                  <MessageSquare className="mr-2 h-5 w-5" />
                  Abrir de nuevo el WhatsApp de la tienda
                </Button>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <button
                  type="button"
                  className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-brand px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-light"
                  onClick={() => setEditingReference(true)}
                >
                  Corregir la referencia
                </button>
                {sessionToken && (
                  <Link href={`/store/${slug}/mis-compras`} className="font-medium text-brand underline-offset-2 hover:underline">
                    Ver en Mis compras
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className={`mt-4 grid gap-4 ${showQr ? "md:grid-cols-[auto_1fr]" : ""}`}>
              {/* Computador: QR de Nequi a un lado */}
              {showQr && (
                <div className="flex flex-col items-center rounded-xl border bg-white p-5">
                  <p className="mb-3 text-sm font-semibold text-gray-900">Escanea con Nequi</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={config.payment_qr_url!}
                    alt="Código QR de Nequi para pagar"
                    className="h-52 w-52 rounded-lg border bg-white object-contain p-2"
                  />
                  {/* Descargarlo sirve para pagar desde la galería en Nequi
                      (en la app o PWA no se puede escanear la propia pantalla). */}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadQr}
                    className="mt-3 border-2 border-brand font-semibold text-brand hover:bg-brand-light"
                  >
                    <Download className="mr-1.5 h-4 w-4" />
                    Descargar QR
                  </Button>
                </div>
              )}

              {/* Pasos */}
              <div id="pasos-pago" className="scroll-mt-24 space-y-5 rounded-xl border bg-white p-5">
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-gray-900">
                    1. Paga {formatCurrency(orderTotal)} por Nequi
                  </p>
                  {isPhone && storeNequiNumber && (
                    <a
                      href={nequiLink!}
                      onClick={() => {
                        navigator.clipboard?.writeText(storeNequiNumber).catch(() => {});
                        toast.success("Número copiado. En Nequi: Enviar plata y pégalo", { duration: 6000 });
                      }}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand font-semibold text-white hover:bg-brand-hover"
                    >
                      <Smartphone className="h-5 w-5" />
                      Abrir Nequi
                    </a>
                  )}
                  {nequiNumberRow}
                  {isPhone && config.payment_qr_url && (
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-brand bg-white text-sm font-semibold text-brand transition-colors hover:bg-brand-light"
                    >
                      <Download className="h-4 w-4" />
                      Descargar QR (pagar desde la galería)
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-semibold text-gray-900">2. Escribe la referencia</p>
                  {referenceForm}
                </div>

                <p className="text-sm text-gray-600">
                  3. La tienda confirma tu pago y te avisa.
                </p>
              </div>
            </div>
          )}

          <div className="mt-6 text-center">
            <Link
              href={`/store/${slug}`}
              onClick={() => {
                if (referenceSent) clearPendingOrder(slug);
              }}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-brand bg-white px-6 text-sm font-semibold text-brand transition-colors hover:bg-brand-light"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver a la tienda
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Formulario de checkout
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header contextual: debajo del navbar del layout (h-16), no encima */}
      <header
        className="sticky top-16 z-40 bg-white shadow-md"
        style={{ borderBottom: `4px solid ${primaryColor}` }}
      >
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <Link href={`/store/${slug}/cart`}>
              <Button variant="ghost" className="gap-2">
                <ArrowLeft className="h-5 w-5 text-black" />
                <p className="text-black">Volver al carrito</p>
              </Button>
            </Link>

            <h1 className="text-xl text-black font-bold">Finalizar Pedido</h1>

            <div className="w-32"></div>
          </div>
        </div>
      </header>

      {/* Sin número de Nequi la tienda no recibe pagos en línea: en vez de
          dejar hacer un pedido que no se puede pagar, se lleva al WhatsApp. */}
      {!hasValidNequiNumber(config.store_nequi_number) ? (
        <div className="mx-auto max-w-lg px-4 py-12">
          <Card>
            <CardContent className="space-y-4 pt-6 text-center">
              <Store className="mx-auto h-12 w-12 text-gray-400" />
              <h2 className="text-xl font-bold text-black">
                Esta tienda todavía no recibe pagos en línea
              </h2>
              <p className="text-gray-700">
                Escríbele por WhatsApp para hacer tu pedido y acordar el pago.
              </p>
              {config.store_whatsapp && (
                <a
                  href={
                    buildWhatsAppLink(
                      config.store_whatsapp,
                      `Hola, quiero hacer un pedido en ${config.store_name || "tu tienda"}.`,
                    ) ?? undefined
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-hover"
                >
                  <MessageSquare className="h-5 w-5" />
                  Escribir por WhatsApp
                </a>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
      <form onSubmit={handleSubmit}>
        <div className="max-w-7xl mx-auto px-4 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Formulario */}
            <div className="lg:col-span-2 space-y-6">
              {/* Datos del cliente */}
              <Card>
                <CardContent className="pt-6">
                  <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                    <User className="h-5 w-5" style={{ color: primaryColor }} />
                    Tus Datos
                  </h2>

                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="name">Nombre completo *</Label>
                      <Input
                        id="name"
                        type="text"
                        placeholder="Ej: Nicola Tesla"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="phone">Teléfono *</Label>
                      <Input
                        id="phone"
                        type="tel"
                        inputMode="numeric"
                        placeholder="Ej: 3001234567"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="email">Email (opcional)</Label>
                      <Input
                        id="email"
                        type="email"
                        placeholder="Ej: correo@ejemplo.com"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                      />
                      <p className="mt-1 text-xs text-gray-600">
                        Ahí te llega tu factura cuando la tienda confirme el pago.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Método de entrega */}
              <Card>
                <CardContent className="pt-6">
                  <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                    <Truck
                      className="h-5 w-5"
                      style={{ color: primaryColor }}
                    />
                    Método de Entrega
                  </h2>

                  <RadioGroup
                    value={deliveryMethod}
                    onValueChange={(value) =>
                      setDeliveryMethod(value as "pickup" | "shipping")
                    }
                  >
                    {deliveryOptions.pickup && (
                    <div className={`flex items-center space-x-3 p-4 border rounded-lg ${deliveryMethod === "pickup" ? "border-brand bg-brand-light/50" : ""}`}>
                      <RadioGroupItem value="pickup" id="pickup" />
                      <Label htmlFor="pickup" className="flex-1 cursor-pointer">
                        <div className="flex items-center gap-2">
                          <Store className="h-5 w-5" />
                          <div>
                            <p className="font-semibold">Recogida en tienda</p>
                            <p className="text-sm text-black">
                              Recoge tu pedido en la tienda
                            </p>
                            {config.store_address && (
                              <p className="text-xs text-black mt-1">
                                {config.store_address}
                              </p>
                            )}
                          </div>
                        </div>
                      </Label>
                    </div>
                    )}

                    {deliveryOptions.shipping && (
                    <div className={`flex items-center space-x-3 p-4 border rounded-lg ${deliveryMethod === "shipping" ? "border-brand bg-brand-light/50" : ""}`}>
                      <RadioGroupItem value="shipping" id="shipping" />
                      <Label
                        htmlFor="shipping"
                        className="flex-1 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Truck className="h-5 w-5" />
                          <div>
                            <p className="font-semibold">Envío a domicilio</p>
                            <p className="text-sm text-black">
                              Te lo enviamos a tu dirección (costo adicional)
                            </p>
                          </div>
                        </div>
                      </Label>
                    </div>
                    )}
                  </RadioGroup>

                  {deliveryMethod === "shipping" && (
                    <div className="mt-4 space-y-4">
                      <div>
                        <Label htmlFor="address">Dirección de entrega *</Label>
                        <Textarea
                          id="address"
                          placeholder="Ej: Calle 123 #45-67, Barrio Centro, Apartamento 301"
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          required={deliveryMethod === "shipping"}
                          rows={3}
                        />
                        <p className="text-xs text-black mt-1">
                          Incluye todos los detalles necesarios para la entrega
                        </p>
                      </div>

                      <div>
                        <Label htmlFor="shipping-zone">Zona de envío *</Label>
                        {shippingZones.length > 0 ? (
                          <Select
                            value={selectedZoneId}
                            onValueChange={setSelectedZoneId}
                          >
                            <SelectTrigger className="bg-white text-black">
                              <SelectValue placeholder="Selecciona tu zona" />
                            </SelectTrigger>
                            <SelectContent className="bg-white text-black">
                              {shippingZones.map((zone) => (
                                <SelectItem
                                  key={zone.id}
                                  value={zone.id}
                                  className="bg-white cursor-pointer text-black"
                                >
                                  {zone.zone_name} -{" "}
                                  {formatCurrency(zone.shipping_cost)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="p-4 bg-gray-50 border rounded-lg">
                            <p className="text-sm text-gray-800">
                              No hay zonas de envío configuradas. Contacta a la
                              tienda por WhatsApp.
                            </p>
                          </div>
                        )}
                        <p className="text-xs text-black mt-1">
                          El costo de envío se agregará al total de tu pedido
                        </p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Notas adicionales */}
              <Card>
                <CardContent className="pt-6">
                  <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                    <MessageSquare
                      className="h-5 w-5"
                      style={{ color: primaryColor }}
                    />
                    Notas Adicionales
                  </h2>

                  <Textarea
                    placeholder="¿Alguna indicación especial para tu pedido?"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                  />
                </CardContent>
              </Card>
            </div>

            {/* Resumen del pedido */}
            <div className="lg:col-span-1">
              {/* Resumen + botón de confirmar debajo; en pantallas grandes los dos
                  quedan a la vista (sticky) mientras se llenan los datos. */}
              <div className="sticky top-24 space-y-3">
              <Card>
                <CardContent className="pt-6">
                  <h2 className="text-xl font-bold mb-4">Resumen del Pedido</h2>

                  {/* Productos */}
                  <div className="space-y-3 mb-4 max-h-64 overflow-y-auto">
                    {cart.map((item) => {
                      const hasOffer = Boolean(
                        item.discount_percentage &&
                        item.discount_percentage > 0
                      );
                      const finalPrice = hasOffer
                        ? calculateDiscountedPrice(
                            item.price,
                            item.discount_percentage!
                          )
                        : item.price;

                      return (
                        <div
                          key={item.id}
                          className="flex justify-between text-sm"
                        >
                          <div className="flex-1">
                            <p className="font-medium">{item.name}</p>
                            <p className="text-black">
                              {item.quantity} x {formatCurrency(finalPrice)}
                              {hasOffer && (
                                <span className="ml-2 text-xs italic line-through text-gray-400">
                                  {formatCurrency(item.price)}
                                </span>
                              )}
                            </p>
                            {hasOffer && (
                              <span
                                className="text-xs font-bold"
                                style={{ color: secondaryColor }}
                              >
                                {item.discount_percentage}% OFF
                              </span>
                            )}
                          </div>
                          <p className="font-semibold">
                            {formatCurrency(calculateItemTotal(item))}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t pt-4 space-y-2">
                    {totalDiscount > 0 ? (
                      <>
                        <div className="flex justify-between text-black">
                          <span>Subtotal:</span>
                          <span>{formatCurrency(subtotalOriginal)}</span>
                        </div>
                        {totalDiscount > 0 && (
                          <div
                            className="flex justify-between font-semibold"
                            style={{ color: secondaryColor }}
                          >
                            <span>Descuentos:</span>
                            <span>-{formatCurrency(totalDiscount)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-black font-medium">
                          <span>Subtotal con descuentos:</span>
                          <span>{formatCurrency(subtotal)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between text-black">
                        <span>Subtotal:</span>
                        <span>{formatCurrency(subtotal)}</span>
                      </div>
                    )}

                    {shippingAmount > 0 && (
                      <div className="flex justify-between text-black">
                        <span>Envío:</span>
                        <span>{formatCurrency(shippingAmount)}</span>
                      </div>
                    )}

                    <div className="border-t pt-2">
                      <div className="flex justify-between text-xl font-bold">
                        <span>Total:</span>
                        <span style={{ color: primaryColor }}>
                          {formatCurrency(total)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {config.store_min_order && config.store_min_order > 0 && (
                    <div className="mt-4 p-3 bg-brand-light/50 rounded-lg">
                      <p className="text-sm text-black">
                        Pedido mínimo: {formatCurrency(config.store_min_order)}
                      </p>
                      {subtotal < config.store_min_order && (
                        <p className="text-sm font-semibold text-brand mt-1">
                          Faltan{" "}
                          {formatCurrency(config.store_min_order - subtotal)}
                        </p>
                      )}
                    </div>
                  )}

                  {demoStore && (
                    <p className="mt-4 rounded-md bg-gray-900 px-3 py-2 text-center text-sm font-medium text-white">
                      {DEMO_STORE_MESSAGE}
                    </p>
                  )}
                  <p className="text-xs text-black text-center mt-4">
                    Al confirmar, se creará tu pedido y podrás pagar con Nequi y
                    enviar tu comprobante por WhatsApp
                  </p>
                </CardContent>
              </Card>
              {/* Gris y deshabilitado mientras falten datos; con el color de la tienda al completarlos. */}
              <Button
                type="submit"
                size="lg"
                className="w-full text-lg transition-colors disabled:opacity-100 disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed"
                style={
                  isFormValid && !submitting && !demoStore
                    ? { backgroundColor: primaryColor }
                    : undefined
                }
                disabled={submitting || !isFormValid || demoStore}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                    Procesando...
                  </>
                ) : (
                  <>
                    <ShoppingCart className="h-5 w-5 mr-2" />
                    {demoStore
                      ? "Página de ejemplo: sin pedidos"
                      : isFormValid
                        ? "Confirmar Pedido"
                        : "Completa tus datos"}
                  </>
                )}
              </Button>
              </div>
            </div>
          </div>
        </div>

      </form>
      )}
    </div>
  );
}
