-- Secretos que el Worker renueva solo (no caben en `wrangler secret`, que es de
-- solo lectura desde el código). Hoy: el token largo (60 días) del número de
-- prueba de Meta para la revisión de la app. Siempre cifrado con WHATSAPP_TOKEN_KEY.
CREATE TABLE IF NOT EXISTS app_secrets (
  name TEXT PRIMARY KEY,
  value_enc TEXT NOT NULL,
  expires_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
