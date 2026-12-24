-- Limpieza de cuentas inactivas (utils/inactive-accounts.ts).
-- Cuentas de prueba o vencidas con 30 días sin entrar ni vender reciben un correo
-- para eliminarla ellas mismas o conservarla; si en 3 días no vuelven, el cron la
-- elimina por completo (datos en posib + usuario de Clerk).
--
-- Sin FOREIGN KEY a user_profiles a propósito: la fila queda como registro de lo
-- que pasó después de borrar la cuenta (incluidos los pagos que hizo a posib,
-- que son contabilidad de posib y se borran en cascada con el perfil).
CREATE TABLE IF NOT EXISTS inactive_account_notices (
  id TEXT PRIMARY KEY,
  user_profile_id TEXT NOT NULL,
  clerk_user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  store_name TEXT,
  -- SHA-256 del token del enlace del correo (el token en claro solo viaja en el correo).
  token_hash TEXT NOT NULL UNIQUE,
  notified_at TEXT NOT NULL,
  delete_after TEXT NOT NULL,
  -- pending: esperando | kept: volvió o pidió conservarla | deleted: la borró el cron |
  -- self_deleted: la borró la persona desde el correo
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'kept', 'deleted', 'self_deleted')),
  resolved_at TEXT,
  -- Resumen de lo borrado y pagos que había hecho a posib (JSON).
  deleted_summary TEXT
);

CREATE INDEX IF NOT EXISTS idx_inactive_notices_profile ON inactive_account_notices(user_profile_id);
CREATE INDEX IF NOT EXISTS idx_inactive_notices_status ON inactive_account_notices(status, delete_after);
