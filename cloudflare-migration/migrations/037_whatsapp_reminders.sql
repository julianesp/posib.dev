-- Recordatorios de fiado por WhatsApp desde el número de cada tendero.
--
-- El tendero conecta su WhatsApp (Embedded Signup de Meta, app de neurai como
-- Tech Provider) en Configuración. El cron de recordatorios de fiado envía la
-- plantilla 'recordatorio_fiado' desde ese número a los clientes que aceptaron.

-- Permiso del cliente para recibir recordatorios por WhatsApp (lo exige Meta
-- y la ley de datos personales). 0 = no ha aceptado.
ALTER TABLE customers ADD COLUMN whatsapp_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN whatsapp_opt_in_at TEXT;

-- Un WhatsApp conectado por tienda (user_profile_id = tenant).
CREATE TABLE IF NOT EXISTS whatsapp_connections (
  user_profile_id TEXT PRIMARY KEY,
  waba_id TEXT NOT NULL,
  phone_number_id TEXT NOT NULL,
  display_phone_number TEXT,
  verified_name TEXT,
  -- Token de negocio de Meta, cifrado con AES-GCM (WHATSAPP_TOKEN_KEY).
  access_token_enc TEXT NOT NULL,
  -- PIN de verificación en dos pasos que posib le pone al número al registrarlo
  -- (solo números nuevos; con coexistencia el número ya está registrado). Cifrado.
  two_step_pin_enc TEXT,
  -- 1 = el número sigue usándose en la app WhatsApp Business (coexistencia).
  coexistence INTEGER NOT NULL DEFAULT 0,
  -- Estado de la plantilla en la cuenta del tendero: APPROVED, PENDING, REJECTED...
  template_status TEXT,
  -- Interruptor del tendero para los recordatorios automáticos.
  enabled INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  connected_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Un recordatorio por cliente y día (evita duplicados si el cron se repite).
CREATE TABLE IF NOT EXISTS whatsapp_reminder_log (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  sent_on TEXT NOT NULL,           -- fecha de Colombia YYYY-MM-DD
  days_until_due INTEGER,
  status TEXT NOT NULL,            -- 'pending' (reservado) | 'sent' | 'failed'
  wa_message_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, customer_id, sent_on)
);
CREATE INDEX IF NOT EXISTS idx_wa_reminder_log_tenant ON whatsapp_reminder_log(tenant_id, sent_on);
