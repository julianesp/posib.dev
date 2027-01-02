-- Celular donde el DUEÑO recibe por WhatsApp lo que sus empleados le piden
-- autorizar. El aviso sale del número de posib (no del de la tienda: WhatsApp no
-- deja escribirse a uno mismo). Apagado hasta que el dueño lo encienda.
CREATE TABLE IF NOT EXISTS owner_whatsapp_alerts (
  user_profile_id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,             -- 57XXXXXXXXXX
  enabled INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
