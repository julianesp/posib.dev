-- "Mostrar mi tienda en posib.dev": el tendero lo pide desde Configuración y el
-- superadmin lo aprueba (llega aviso por Telegram). Ver routes/landing-listings.ts.
--
-- Reusa las columnas de la migración 014 (landing_enabled = aprobada y visible,
-- landing_location, landing_image_url) y agrega el estado de la solicitud.
ALTER TABLE user_profiles ADD COLUMN landing_status TEXT;        -- NULL | 'pending' | 'approved' | 'rejected'
ALTER TABLE user_profiles ADD COLUMN landing_requested_at TEXT;
