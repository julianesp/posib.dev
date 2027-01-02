-- Respuesta del dueño a «¿Quieres recordatorios automáticos por WhatsApp?».
-- Solo mide interés: no activa ni cobra nada. Una fila por tienda.
CREATE TABLE IF NOT EXISTS whatsapp_interest (
  tenant_id TEXT PRIMARY KEY,
  answer TEXT NOT NULL CHECK (answer IN ('yes', 'no', 'closed')), -- closed = cerró sin responder
  answered_at TEXT NOT NULL DEFAULT (datetime('now'))
);
