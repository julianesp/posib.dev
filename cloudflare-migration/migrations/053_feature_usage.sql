-- Qué páginas y herramientas usa cada tienda (panel del superadmin).
-- Una fila por tienda, día de Colombia, sección y tipo de persona: no se guarda
-- quién fue, ni qué vio, ni a qué hora.
CREATE TABLE IF NOT EXISTS feature_usage (
  tenant_id TEXT NOT NULL,
  day TEXT NOT NULL,               -- YYYY-MM-DD en hora de Colombia
  section TEXT NOT NULL,           -- clave de utils/feature-usage.ts
  is_team INTEGER NOT NULL DEFAULT 0, -- 1 = empleado, 0 = dueño
  opens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, day, section, is_team)
);
CREATE INDEX IF NOT EXISTS idx_feature_usage_day ON feature_usage(day);
