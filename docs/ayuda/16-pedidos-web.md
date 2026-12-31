---
titulo: Pedidos Web
modulo: pedidos-web
ruta: /dashboard/web-orders
menu: "Menú > Vende más > Pedidos Web"
quien: "Dueño de la tienda (y empleados con permiso para manejar pedidos en línea)"
requiere: "Complemento Tienda Online (incluido gratis durante la prueba)"
---

# Pedidos Web

En **Pedidos Web** atiendes los pedidos que tus clientes hacen en tu Tienda Online: revisas que el pago llegó a tu Nequi, lo confirmas o rechazas el pedido.

## Cómo me entero de que llegó un pedido web

Cuando un cliente finaliza un pedido en tu Tienda Online, el pedido entra a Pedidos Web como pendiente.
1. Si conectaste Telegram en Configuración, te llega al instante un mensaje "Nuevo pedido web" con el cliente, los productos y el total.
2. Cuando el cliente escribe la referencia de su pago, te llega otro mensaje de Telegram con esa referencia para que la verifiques.
3. Si pusiste WhatsApp en tu Tienda Online, el cliente puede enviarte el pedido y la referencia por WhatsApp.
4. En la campana de avisos del sistema también sale "Pedidos de la tienda online" con cuántos tienes por atender.
5. La pantalla Pedidos Web se actualiza sola cada 30 segundos mientras la tienes abierta.

## Cómo entender los estados de un pedido web

Pedidos Web separa los pedidos en tres pestañas: **Pendientes**, **Completados** y **Cancelados**.
1. **Esperando referencia**: el cliente hizo el pedido pero todavía no escribió la referencia de su pago por Nequi.
2. **Por verificar**: el cliente ya escribió la referencia. Estos pedidos salen de primeros en **Pendientes** y arriba ves cuántos hay "por verificar".
3. **Confirmado**: ya verificaste el pago. El pedido pasa a **Completados**.
4. **Cancelado**: rechazaste el pedido. Pasa a **Cancelados**.

## Cómo confirmar el pago de un pedido web

Confirmar el pago en Pedidos Web es lo que cierra la venta.
1. En **Pendientes**, busca el pedido. Verás el cliente, el teléfono, la forma de entrega, los productos y el **Total a recibir en Nequi**.
2. Abre tu app de Nequi y revisa que te llegó ese valor con la referencia que muestra el pedido.
3. Toca **Confirmar Pago**. Sale el aviso **¿El pago llegó a tu Nequi?** con el detalle.
4. Toca **Sí, ya verifiqué el pago**.
5. Sale **¡Pago confirmado!**: el inventario se descuenta y la factura queda con el sello **PAGADA**.

## Cómo confirmar un pedido cuando el cliente no escribió la referencia

Si el cliente te pagó pero no registró la referencia en la Tienda Online, tú la puedes escribir en Pedidos Web.
1. Pide la referencia al cliente o tómala del comprobante que te mandó.
2. Verifícala en tu app de Nequi.
3. En el pedido toca **Registrar referencia y confirmar**.
4. Escribe la referencia (por ejemplo M1234567) y toca **Sí, ya verifiqué el pago**.

## Qué pasa con el inventario y la factura al confirmar

En Pedidos Web el inventario no se toca cuando el cliente hace el pedido; solo se descuenta cuando tú confirmas el pago.
1. Al confirmar, posib resta del stock los productos del pedido (los productos sin control de inventario no se restan).
2. Si algún producto ya no alcanza, sale un error de stock insuficiente y el pedido no se confirma.
3. Si el cliente dejó correo, la factura con sello **PAGADA** le llega sola. El aviso te dice a qué correo se envió o si falló.
4. Toca **Enviar factura por WhatsApp** para mandarla al teléfono del cliente. Desde ahí también puedes imprimirla o descargarla.
5. El cliente con cuenta en tu tienda puede descargar la factura en **Mis compras** solo después de que confirmes.

## Cómo rechazar o eliminar un pedido web

Si un pedido no se pagó o no lo puedes atender, lo rechazas desde Pedidos Web.
1. En el pedido pendiente toca **Rechazar**.
2. Confirma con **Sí, rechazar**. El pedido queda cancelado y pasa a **Cancelados**. El inventario no cambia porque nunca se había descontado.
3. Para borrar un pedido cancelado, ábrelo en **Cancelados** y toca **Eliminar**, luego **Sí, eliminar**. El inventario tampoco cambia, porque ese pedido nunca descontó nada. Esto no se puede deshacer.

## Cómo ver todos los datos de un pedido web

1. En cualquier pedido de Pedidos Web toca **Ver detalles**.
2. Verás **Información del Cliente**, **Productos y Total** (con descuentos y envío), **Pago por Nequi** con la referencia y la hora en que se registró, y el **Estado**.

## Preguntas frecuentes

### ¿Por qué no se descontó el inventario cuando llegó el pedido web?
Es a propósito. En Pedidos Web el stock solo se descuenta cuando confirmas el pago con **Confirmar Pago**. Así no se te aparta mercancía de pedidos que nadie pagó.

### ¿Puedo confirmar un pedido web sin referencia de Nequi?
No. Para confirmar el pago se necesita la referencia del comprobante, de 4 a 30 letras, números o guiones. Si el cliente no la escribió, usa **Registrar referencia y confirmar** y escríbela tú.

### Me sale "Esa referencia ya se usó en el pedido…", ¿qué hago?
Cada referencia de Nequi solo puede usarse en un pedido. Si sale ese error, revisa en tu app de Nequi que sea el pago correcto; puede que el cliente haya puesto la referencia de otro pago.

### ¿Qué pasa si no tengo stock suficiente al confirmar?
Pedidos Web no deja confirmar y muestra cuál producto no alcanza. Ajusta el stock en **Productos** o **Inventario**, o habla con el cliente y rechaza el pedido.

### ¿Cómo le mando la factura al cliente?
Si dejó correo, le llega sola al confirmar. Si no, en el aviso **¡Pago confirmado!** toca **Enviar factura por WhatsApp**; se usa el teléfono que el cliente escribió en el pedido.

### ¿Me llegan avisos de pedidos si no tengo Telegram?
El aviso al instante de un pedido nuevo llega por Telegram, si lo conectaste en **Configuración**. Sin Telegram, revisa la campana de avisos y la pantalla Pedidos Web, o espera el WhatsApp del cliente.

### ¿Quién puede ver Pedidos Web?
Pedidos Web lo ve el dueño y los empleados a quienes les diste el permiso de pedidos en línea. Además necesitas el complemento Tienda Online activo o estar en la prueba gratis.

### ¿Qué significa "Esperando referencia"?
Que el cliente hizo el pedido en tu Tienda Online pero aún no escribió la referencia de su pago por Nequi. No confirmes hasta ver el pago en tu app de Nequi.
