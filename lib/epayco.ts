import crypto from 'crypto';
import { BUSINESS_TYPES } from './business-types';
import { STORE_ADDON_PRICE } from './store-addon-price';
import { FE_ANNUAL_PLAN_ID, FE_ANNUAL_PRICE } from './fe-annual-plan';

export { STORE_ADDON_PRICE, STORE_ADDON_PRICE_WITH_FE, storeAddonPrice } from './store-addon-price';

// Funcionalidades incluidas en todo plan de tipo de negocio (todo incluido).
const INCLUDED_FEATURES = [
  'Gestión completa de inventario',
  'Punto de venta (POS)',
  'Gestión de clientes',
  'Reportes y estadísticas básicas',
  'Soporte técnico por email',
  'Actualizaciones automáticas',
];

// Planes de suscripción por tipo de negocio (derivados de lib/business-types.ts).
// Cada tipo de negocio es un plan distinto con su propio precio.
const BUSINESS_PLANS = BUSINESS_TYPES.map((t) => ({
  id: t.planId,
  name: `Plan ${t.name}`,
  price: t.price,
  businessType: t.id,
  isAddon: false,
  features: INCLUDED_FEATURES,
}));

// Planes de suscripción disponibles.
// - Los planes de tipo de negocio se generan desde business-types.ts.
// - 'basic-monthly' se conserva como ALIAS legacy de abarrotes para no romper
//   cuentas ni links de pago anteriores a la clasificación de tiendas.
// - 'ai-addon-monthly' se conserva por compatibilidad histórica.
export const SUBSCRIPTION_PLANS = [
  ...BUSINESS_PLANS,
  {
    id: 'basic-monthly',
    name: 'Plan básico',
    price: 24900,
    popular: true,
    features: INCLUDED_FEATURES,
  },
  {
    // Plan anual con facturación electrónica DIAN: se paga el año completo de
    // una sola vez. El Worker lo activa por 12 meses; la facturación electrónica
    // se enciende después, cuando el superadmin verifica los documentos.
    id: FE_ANNUAL_PLAN_ID,
    name: 'Plan anual con facturación electrónica',
    price: FE_ANNUAL_PRICE,
    features: [
      ...INCLUDED_FEATURES,
      'Facturación electrónica DIAN',
      'Pago único por 12 meses',
    ],
  },
  {
    id: 'ai-addon-monthly',
    name: 'Agregar análisis IA',
    price: 5000,
    isAddon: true,
    features: [
      'Análisis predictivo de ventas',
      'Recomendaciones inteligentes',
      'Detección de patrones de compra',
      'Optimización automática de inventario',
      'Alertas inteligentes',
      'Panel de control con insights IA',
    ],
  },
  {
    // Único complemento de pago: la Tienda Online. IA y Email Marketing van
    // incluidos en el plan base. El webhook activa has_store_addon al pagar.
    id: 'addon-store-monthly',
    name: 'Tienda Online',
    price: STORE_ADDON_PRICE, // con facturación electrónica: storeAddonPrice()
    isAddon: true,
    features: [
      'Tienda online personalizable (vende 24/7)',
      'Catálogo público con búsqueda y categorías',
      'Carrito y checkout para tus clientes',
      'Pago por Nequi (QR) con comprobante en PDF',
      'Pedidos recibidos por WhatsApp y Telegram',
      'Zonas de envío configurables',
    ],
  },
];

// Configuración de ePayco
const EPAYCO_CONFIG = {
  p_cust_id_cliente: process.env.EPAYCO_P_CUST_ID_CLIENTE!,
  p_key: process.env.EPAYCO_P_KEY!,
  publicKey: process.env.NEXT_PUBLIC_EPAYCO_PUBLIC_KEY!,
  privateKey: process.env.EPAYCO_PRIVATE_KEY!,
  test: process.env.NEXT_PUBLIC_EPAYCO_ENV === 'test',
};

// Tipos
export interface EPaycoPaymentLink {
  success: boolean;
  checkoutUrl: string;
  referenceCode: string;
}

export interface EPaycoConfirmation {
  x_cust_id_cliente: string;
  x_ref_payco: string;
  x_id_invoice: string;
  x_transaction_id: string;
  x_amount: string;
  x_currency_code: string;
  x_transaction_date: string;
  x_transaction_state: string;
  x_approval_code: string;
  x_response: string;
  x_response_reason_text: string;
  x_signature: string;
  x_extra1?: string; // userProfileId
  x_extra2?: string; // planId
  x_extra3?: string; // hasAIAddon
}

/**
 * Genera la firma para validar la respuesta de ePayco
 * Formato según documentación: SHA256(p_cust_id_cliente^p_key^x_ref_payco^x_transaction_id^x_amount^x_currency_code)
 */
export function generateResponseSignature(
  cust_id_cliente: string,
  ref_payco: string,
  transaction_id: string,
  amount: string,
  currency: string
): string {
  const p_key = EPAYCO_CONFIG.p_key;
  const signatureString = `${cust_id_cliente}^${p_key}^${ref_payco}^${transaction_id}^${amount}^${currency}`;
  return crypto.createHash('sha256').update(signatureString).digest('hex');
}

/**
 * Verifica la firma de una confirmación de pago
 */
export function verifyEPaycoSignature(confirmation: EPaycoConfirmation): boolean {
  const expectedSignature = generateResponseSignature(
    confirmation.x_cust_id_cliente,
    confirmation.x_ref_payco,
    confirmation.x_transaction_id,
    confirmation.x_amount,
    confirmation.x_currency_code
  );

  console.log('🔐 Verificación de firma:', {
    expected: expectedSignature,
    received: confirmation.x_signature,
    match: expectedSignature === confirmation.x_signature,
  });

  return expectedSignature === confirmation.x_signature;
}

/**
 * Crea una sesión de pago con ePayco Smart Checkout v2
 */
export async function createEPaycoCheckout(
  planId: string,
  userProfileId: string,
  userEmail: string,
  userName: string,
  userPhone?: string,
  // Precio editado desde el panel superadmin (lib/cloudflare-api.ts →
  // getBusinessTypePrices). Si no se pasa, se usa el precio estático de plan.price.
  livePrice?: number
): Promise<EPaycoPaymentLink & { sessionId?: string }> {
  const plan = SUBSCRIPTION_PLANS.find(p => p.id === planId);

  if (!plan) {
    throw new Error('Plan no encontrado');
  }

  const effectivePrice = livePrice ?? plan.price;

  // Generar referencia única
  const referenceCode = `SUB-${userProfileId}-${Date.now()}`;

  // URL de confirmación y respuesta
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_URL || 'https://posib.dev';

  console.log('🔍 ePayco Debug:', {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_URL: process.env.NEXT_PUBLIC_URL,
    baseUrl,
  });

  const confirmationUrl = `${baseUrl}/api/webhooks/epayco`;
  const responseUrl = `${baseUrl}/dashboard/subscription/payment-response`;

  try {
    // Paso 1: Autenticar con Apify y obtener token
    // Limpiar las keys de cualquier salto de línea o espacios
    const publicKey = EPAYCO_CONFIG.publicKey?.trim().replace(/\n/g, ''); // La PUBLIC_KEY para Apify
    const privateKey = EPAYCO_CONFIG.privateKey?.trim().replace(/\n/g, ''); // La PRIVATE_KEY

    console.log('🔐 Iniciando autenticación con ePayco Apify...');
    // No registramos los valores de las llaves: quedarían en los logs de Vercel.
    console.log('🔍 Debug - Public Key exists:', !!publicKey, 'len:', publicKey?.length);
    console.log('🔍 Debug - Private Key exists:', !!privateKey, 'len:', privateKey?.length);

    if (!publicKey || !privateKey) {
      console.error('❌ Faltan credenciales de ePayco');
      throw new Error('Credenciales de ePayco no configuradas correctamente');
    }

    const authString = Buffer.from(`${publicKey}:${privateKey}`).toString('base64');

    const authResponse = await fetch('https://apify.epayco.co/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${authString}`,
      },
    });

    console.log('🔍 Auth Response Status:', authResponse.status);

    if (!authResponse.ok) {
      const errorText = await authResponse.text();
      console.error('❌ Error en autenticación ePayco:', errorText);
      console.error('❌ Status:', authResponse.status);
      console.error('❌ Headers:', Object.fromEntries(authResponse.headers.entries()));
      throw new Error(`Error de autenticación con ePayco: ${authResponse.status}`);
    }

    const authData = await authResponse.json();
    console.log('🔍 Auth Data:', authData);

    const apifyToken = authData.token;

    if (!apifyToken) {
      console.error('❌ No se recibió token de Apify');
      throw new Error('No se recibió token de autenticación de ePayco');
    }

    console.log('✓ Token de Apify obtenido:', apifyToken.substring(0, 20) + '...');

    // Paso 2: Crear sesión de checkout
    console.log('📝 Creando sesión de checkout...');

    // ePayco Smart Checkout v2 valida amount/tax/tax_base/tax_ico como NÚMEROS.
    // Si van como string, la API responde "Amount must be a number" /
    // "TaxBase must be a number" y no devuelve sessionId. COP no usa decimales,
    // así que redondeamos a entero. Productos sin IVA → tax 0, base = monto total.
    const amountNum = Math.round(effectivePrice);

    const sessionPayload = {
      // Información básica de la transacción (snake_case según documentación oficial)
      checkout_version: "2",
      name: `Suscripción ${plan.name} - Tienda POS`,
      description: `Suscripción ${plan.name}`,
      currency: "COP",
      amount: amountNum,

      // Desglose de impuestos (productos sin IVA → tax 0, base = monto total)
      tax: 0,
      tax_base: amountNum,
      tax_ico: 0,

      // Configuración regional
      lang: "ES",
      country: "CO",

      // URLs de confirmación y respuesta
      response: responseUrl,
      confirmation: confirmationUrl,
      method: "POST", // Método de confirmación

      // Información del comprador para autocompletar formularios
      billing: {
        email: userEmail,
        name: userName,
        ...(userPhone && {
          callingCode: "+57",
          mobilePhone: userPhone,
        }),
      },

      // Información adicional
      extras: {
        extra1: userProfileId,
        extra2: planId,
        extra3: plan.isAddon ? 'true' : 'false',
      },
    };

    console.log('📤 Request payload:', JSON.stringify(sessionPayload, null, 2));

    const sessionResponse = await fetch('https://apify.epayco.co/payment/session/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apifyToken}`,
      },
      body: JSON.stringify(sessionPayload),
    });

    console.log('🔍 Session Response Status:', sessionResponse.status);

    if (!sessionResponse.ok) {
      const errorText = await sessionResponse.text();
      console.error('❌ Error creando sesión:', errorText);
      console.error('❌ Status:', sessionResponse.status);
      throw new Error(`Error al crear sesión de pago: ${sessionResponse.status}`);
    }

    const sessionData = await sessionResponse.json();
    console.log('🔍 Session Data completo:', JSON.stringify(sessionData, null, 2));
    console.log('🔍 Session Data keys:', Object.keys(sessionData));
    console.log('🔍 Session Data.data:', sessionData.data);
    console.log('🔍 Session Data.data keys:', sessionData.data ? Object.keys(sessionData.data) : 'N/A');

    const sessionId = sessionData.sessionId || sessionData.data?.sessionId || sessionData.data?.session_id;

    if (!sessionId) {
      console.error('❌ No se recibió sessionId');
      console.error('❌ Respuesta completa:', JSON.stringify(sessionData, null, 2));
      console.error('❌ Intenté buscar en: sessionData.sessionId, sessionData.data.sessionId, sessionData.data.session_id');

      // Si ePayco devolvió un error, incluirlo en el mensaje
      const errorDetail = sessionData.textResponse || sessionData.message || sessionData.error || 'Sin detalles';
      throw new Error(`No se recibió sessionId de ePayco. Error: ${errorDetail}. Respuesta completa: ${JSON.stringify(sessionData)}`);
    }

    console.log('✓ Sesión de checkout creada:', sessionId);

    // Retornar sessionId para abrir el checkout en el frontend
    return {
      success: true,
      checkoutUrl: '', // No se usa en Smart Checkout
      referenceCode,
      sessionId,
    };
  } catch (error) {
    console.error('❌ Error en createEPaycoCheckout:', error);
    console.error('❌ Error stack:', error instanceof Error ? error.stack : 'N/A');
    throw error;
  }
}

/**
 * Obtiene el estado de una transacción desde ePayco
 */
export async function getTransactionStatus(transactionId: string) {
  try {
    const response = await fetch(
      `https://secure.epayco.co/validation/v1/reference/${transactionId}`,
      {
        headers: {
          'Authorization': `Bearer ${EPAYCO_CONFIG.privateKey}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error('Error al consultar transacción');
    }

    return await response.json();
  } catch (error) {
    console.error('Error getting transaction status:', error);
    throw error;
  }
}
