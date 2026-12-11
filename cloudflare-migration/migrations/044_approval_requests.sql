-- Solicitudes de autorización: un empleado pide hacer algo que su rol no le
-- permite (anular una venta, cambiar un precio, fiar por encima del cupo…).
-- Se guarda la petición EXACTA (método, ruta, cuerpo) y un resumen legible
-- hecho por el servidor; solo se ejecuta si el dueño la aprueba.
CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  team_member_id TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  body TEXT,
  summary TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'failed', 'cancelled')),
  result TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant ON approval_requests(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_approval_requests_member ON approval_requests(team_member_id, created_at);
