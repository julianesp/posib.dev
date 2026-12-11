-- Cantidad que la venta descontó del inventario, en la unidad del stock
-- (paquetes, o kg/lb en productos por peso). Difiere de `quantity` en la venta
-- por unidades sueltas: 6 huevos de una cubeta de 30 → quantity 6, stock_quantity 0,2.
-- Al borrar la venta se devuelve esto al stock. NULL en ventas viejas → se usa quantity.
ALTER TABLE sale_items ADD COLUMN stock_quantity REAL;
