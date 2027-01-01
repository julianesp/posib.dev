-- Saludo automático por WhatsApp a los clientes que dejaron de venir.
--
-- Si un cliente que aceptó recibir mensajes de la tienda lleva N días (15 por
-- defecto) sin comprar, el cron le envía desde el número del tendero la
-- plantilla 'te_extranamos' (categoría MARKETING). Una sola vez por ausencia:
-- si vuelve a comprar y se vuelve a ir, se le puede escribir otra vez.

-- Permiso del cliente para saludos y ofertas por WhatsApp. Es distinto del
-- permiso de recordatorios de fiado (037): la ley de datos personales pide un
-- permiso por cada uso, y Meta trata estos mensajes como publicidad.
ALTER TABLE customers ADD COLUMN whatsapp_promo_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN whatsapp_promo_opt_in_at TEXT;
-- Cuándo pidió que no le escribieran más (constancia de la baja).
ALTER TABLE customers ADD COLUMN whatsapp_promo_opt_out_at TEXT;

-- Interruptor y ajustes del tendero (apagado hasta que él lo encienda).
ALTER TABLE whatsapp_connections ADD COLUMN comeback_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE whatsapp_connections ADD COLUMN comeback_days INTEGER NOT NULL DEFAULT 15;
-- Frase propia del tendero dentro del mensaje (null = la frase de siempre).
ALTER TABLE whatsapp_connections ADD COLUMN comeback_note TEXT;
-- Estado de la plantilla 'te_extranamos' en la cuenta del tendero.
ALTER TABLE whatsapp_connections ADD COLUMN comeback_template_status TEXT;

-- Un saludo por cliente y ausencia (last_sale_on = día de su última compra).
CREATE TABLE IF NOT EXISTS whatsapp_comeback_log (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  last_sale_on TEXT NOT NULL,      -- fecha de Colombia YYYY-MM-DD
  sent_on TEXT NOT NULL,           -- fecha de Colombia YYYY-MM-DD
  days_since INTEGER,
  status TEXT NOT NULL,            -- 'pending' (reservado) | 'sent' | 'failed'
  wa_message_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, customer_id, last_sale_on)
);
CREATE INDEX IF NOT EXISTS idx_wa_comeback_log_tenant ON whatsapp_comeback_log(tenant_id, sent_on);
