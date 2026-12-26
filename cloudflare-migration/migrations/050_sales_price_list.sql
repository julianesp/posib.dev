-- Lista de precios con la que se vendió: 1 = local (precio de venta),
-- 2 = por fuera / tienda online (precio online, migración 049).
-- NULL en ventas anteriores = lista 1.
--
-- El Worker revisa si la columna existe antes de escribirla, así que se puede
-- aplicar antes o después de desplegar.

ALTER TABLE sales ADD COLUMN price_list INTEGER;
