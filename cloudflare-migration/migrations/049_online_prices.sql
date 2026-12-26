-- Precio de la tienda online distinto del precio del local.
--
-- user_profiles.store_online_markup: aumento en % que el tendero pone en
--   Tienda Online. 0 = la tienda online cobra lo mismo que el local.
-- products.online_price: precio online propio de un producto (opcional).
--   NULL = se usa el precio del local con el aumento de la tienda.
--
-- El Worker cobra el precio del local mientras estas columnas no existan, así
-- que se puede aplicar antes o después de desplegar.

ALTER TABLE user_profiles ADD COLUMN store_online_markup REAL DEFAULT 0;
ALTER TABLE products ADD COLUMN online_price REAL;
