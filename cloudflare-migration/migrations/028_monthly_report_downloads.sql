-- Informes mensuales de ventas ya descargados por la tienda (uno por mes).
-- El aviso al abrir el sistema deja de salir cuando hay fila para ese mes,
-- en cualquier dispositivo. month = 'YYYY-MM' (mes del informe, hora Colombia).
CREATE TABLE IF NOT EXISTS monthly_report_downloads (
  tenant_id TEXT NOT NULL,
  month TEXT NOT NULL,
  downloaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (tenant_id, month)
);
