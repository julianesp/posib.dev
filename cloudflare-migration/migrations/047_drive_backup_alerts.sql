-- Respaldo diario a Google Drive: avisos al tendero (Drive lleno, permiso perdido)
-- y espacio del Drive.
--
-- Las dos tablas del respaldo se crearon a mano en producción (no había
-- migración en el repo). Se dejan aquí con IF NOT EXISTS para que una base
-- nueva (o la de las pruebas) las tenga; en producción no cambian nada.

CREATE TABLE IF NOT EXISTS drive_backup_settings (
  user_profile_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  backup_time TEXT NOT NULL DEFAULT '22:00',
  google_email TEXT,
  google_refresh_token TEXT,
  drive_folder_id TEXT,
  connected_at TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS drive_backups (
  id TEXT PRIMARY KEY,
  user_profile_id TEXT NOT NULL,
  backup_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  drive_file_id TEXT,
  drive_file_link TEXT,
  sales_count INTEGER DEFAULT 0,
  attempts INTEGER DEFAULT 0,
  last_error TEXT,
  uploaded_at TEXT,
  created_at TEXT,
  updated_at TEXT,
  UNIQUE (user_profile_id, backup_date)
);

-- Aviso vigente para el tendero: 'storage_full' (Drive lleno), 'storage_low'
-- (queda poco espacio) o 'reconnect' (Google quitó el permiso). NULL = sin aviso.
ALTER TABLE drive_backup_settings ADD COLUMN alert_code TEXT;
ALTER TABLE drive_backup_settings ADD COLUMN alert_at TEXT;
-- Última vez que se le avisó por Telegram/correo (para no repetir cada hora).
ALTER TABLE drive_backup_settings ADD COLUMN alert_notified_at TEXT;
-- Espacio del Drive leído en la última copia (bytes). limit NULL = sin límite.
ALTER TABLE drive_backup_settings ADD COLUMN storage_limit_bytes INTEGER;
ALTER TABLE drive_backup_settings ADD COLUMN storage_usage_bytes INTEGER;
ALTER TABLE drive_backup_settings ADD COLUMN storage_checked_at TEXT;

-- Motivo del fallo de una copia: 'storage_full', 'reconnect' o 'system'.
ALTER TABLE drive_backups ADD COLUMN error_code TEXT;
