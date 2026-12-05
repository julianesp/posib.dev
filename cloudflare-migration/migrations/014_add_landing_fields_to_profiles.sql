-- Campos para exponer tiendas reales (user_profiles) en la landing de posib.dev.
-- Se gestionan por tienda desde /dashboard/superadmin con dos interruptores
-- independientes: uno para mostrarla en la landing y otro para su perfil público.

-- Foto de la tienda que se muestra en la landing y en el perfil público.
ALTER TABLE user_profiles ADD COLUMN landing_image_url TEXT;
-- Interruptor 1: mostrar la tienda como tarjeta en la landing.
ALTER TABLE user_profiles ADD COLUMN landing_enabled INTEGER NOT NULL DEFAULT 0;
-- Interruptor 2: habilitar la página de perfil público (/tienda/[slug]) con
-- información extra (contacto + ubicación + Google Maps).
ALTER TABLE user_profiles ADD COLUMN landing_profile_enabled INTEGER NOT NULL DEFAULT 0;
-- Enlace de Google Maps para el botón "Cómo llegar" del perfil público.
ALTER TABLE user_profiles ADD COLUMN landing_maps_url TEXT;
-- Ubicación corta (Pueblo, Departamento) que se muestra bajo el nombre.
ALTER TABLE user_profiles ADD COLUMN landing_location TEXT;
