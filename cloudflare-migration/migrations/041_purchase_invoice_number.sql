-- Número de la factura del proveedor en la compra (factura subida por foto).
-- Sirve para avisar cuando se sube dos veces la misma factura del mismo
-- proveedor (duplicaría el inventario).
ALTER TABLE purchase_orders ADD COLUMN invoice_number TEXT;

CREATE INDEX IF NOT EXISTS idx_purchase_orders_invoice ON purchase_orders(tenant_id, supplier_id, invoice_number);
