# Guías de ayuda de posib

Guías cortas para tenderos, una por módulo de posib. Están escritas desde el código de `main` del 31 de diciembre de 2026 y son la base del futuro asistente de ayuda (búsqueda por pedazos).

## Formato

Cada guía es un archivo markdown con este encabezado:

```
---
titulo: Título de la guía
modulo: slug-del-modulo
ruta: /dashboard/...
menu: Cómo se llega desde el menú
quien: Quién la ve (dueño, empleados con tal permiso)
requiere: Complemento, conexión o "Nada"
---
```

Después vienen secciones `##`, una por tarea ("Cómo hacer X"), con pasos numerados y los nombres de botones en **negrita** tal como salen en la app, y al final `## Preguntas frecuentes` con una pregunta por `###`. Cada sección nombra su módulo para que se entienda sola cuando se corte en pedazos.

## Reglas al actualizarlas

- Describir solo lo que la app hace hoy en `main`. Nada de funciones ocultas (facturación electrónica) ni de PR sin fusionar.
- Si cambia el texto de un botón en el código, cambiarlo también aquí.
- Español sencillo, de "tú", sin palabras técnicas.
- Después de editar, correr `node scripts/gen-ayuda.mjs`: genera `lib/ayuda/guias.generated.json`, que es lo que muestra el botón **¿Dudas?** y lo único que puede usar la IA para responder.

## Guías
- [Primeros pasos: el panel de control y el menú](01-primeros-pasos.md)
- [Punto de Venta: cómo vender y cobrar](02-punto-de-venta.md)
- [Caja: abrir con base, sacar efectivo y cuadrar al cerrar](03-cierre-de-caja.md)
- [Vender sin internet](04-sin-internet.md)
- [Productos](05-productos.md)
- [Importar productos desde Siigo u otro sistema](06-importar-productos.md)
- [Inventario](07-inventario.md)
- [Listas de precios (Lista 1 y Lista 2)](08-listas-de-precio.md)
- [Clientes](09-clientes.md)
- [Deudores y fiados](10-deudores.md)
- [Por pagar (deudas con proveedores)](11-por-pagar.md)
- [Ventas (historial de ventas)](12-ventas.md)
- [Importar ventas de Siigo](13-importar-ventas.md)
- [Rentabilidad](14-rentabilidad.md)
- [Tienda Online](15-tienda-online.md)
- [Pedidos Web](16-pedidos-web.md)
- [Publicidad](17-publicidad.md)
- [Email Marketing y Análisis IA](18-email-marketing-e-ia.md)
- [Configuración](19-configuracion.md)
- [Copia de seguridad en Google Drive](20-respaldo-drive.md)
- [Equipo y Autorizaciones](21-equipo-y-autorizaciones.md)
- [Tu plan y suscripción](22-suscripcion.md)
