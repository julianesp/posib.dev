-- Verdulerías / fruver: productos que se venden por peso y registro de merma.
--
-- sold_by_weight = 1: el precio de venta (sale_price) y el costo (cost_price) son
-- POR kilo o POR libra (weight_unit), y el stock y la cantidad vendida se guardan
-- en esa unidad con decimales (ej. 1.35 kg). SQLite guarda el decimal aunque la
-- columna sea INTEGER (afinidad), así que products.stock y sale_items.quantity
-- no se tocan.
ALTER TABLE products ADD COLUMN sold_by_weight INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN weight_unit TEXT DEFAULT 'kg';  -- 'kg' | 'lb'

-- Merma: lo que se daña, se pudre o se bota. Descuenta stock y guarda lo que
-- costó, para que el inventario y la ganancia no salgan inflados.
-- Ver routes/product-losses.ts.
CREATE TABLE IF NOT EXISTS product_losses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity REAL NOT NULL,          -- en la unidad del producto (kg, lb o unidades)
  unit_cost REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_product_losses_tenant_date ON product_losses(tenant_id, created_at);
