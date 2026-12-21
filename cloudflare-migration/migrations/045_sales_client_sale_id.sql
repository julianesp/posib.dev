-- Ventas hechas sin internet: cada una lleva un id que pone el equipo donde se
-- vendió (client_sale_id). Si la sincronización reenvía la misma venta (se cortó
-- la conexión justo después de guardarla), el Worker la reconoce y no la duplica
-- ni descuenta el stock dos veces.
ALTER TABLE sales ADD COLUMN client_sale_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_client_sale_id
  ON sales(tenant_id, client_sale_id)
  WHERE client_sale_id IS NOT NULL;
