---
titulo: Deudores y fiados
modulo: deudores
ruta: /dashboard/debtors
menu: "Menú > Deudores"
quien: "Dueño y empleados con permiso para ver deudores (registrar abonos pide el permiso de recibir pagos de crédito)"
requiere: "Internet. Los recordatorios automáticos por WhatsApp necesitan conectar el WhatsApp de la tienda"
---

# Deudores y fiados

En Deudores llevas las cuentas de lo que te fían, sin cuaderno. Ves cuánto te deben en total, quién te debe, cada venta fiada, y registras los pagos y abonos. También puedes recordarle la deuda al cliente por WhatsApp o por correo.

## Cómo fiar una venta
Un fiado se crea en el Punto de Venta cuando cobras con crédito. Siempre necesita un cliente.
1. En el Punto de Venta agrega los productos al carrito.
2. Toca **Cliente (opcional)**, luego **Elegir**, y escoge al cliente. Si no existe, créalo con **Crear Nuevo Cliente**.
3. En **Pago:** escoge **Crédito**. Sin cliente esta opción aparece como **Crédito (Requiere cliente)** y no se puede escoger.
4. En **Plazo de Pago:** escoge 7, 15, 30, 45 o 60 días. Si no lo cambias, queda en 7 días.
5. Toca **Procesar Venta**. Te aparece la fecha de vencimiento y la deuda se le suma al cliente.

## Qué muestra el resumen de Deudores
Arriba en el módulo Deudores ves tres números que se actualizan con cada fiado y cada abono.
1. **Deuda Total**: todo lo que te deben entre todos los clientes.
2. **Clientes con Deuda**: cuántos clientes te deben algo.
3. **Deuda Promedio**: lo que debe cada cliente, en promedio.
La lista de abajo muestra primero al cliente que más debe. Solo aparecen los clientes con deuda mayor a cero.

## Cómo buscar a un cliente que te debe
En Deudores hay un buscador encima de la lista. Escribe en **Buscar cliente por nombre, teléfono o email...** y la lista se filtra mientras escribes.

## Cómo ver el detalle de lo que debe un cliente
En el detalle del deudor ves cada venta fiada con sus productos y sus abonos.
1. En Deudores toca **Ver Detalle** (en el celular, **Ver Detalle y Pagos**).
2. Arriba ves **Límite de Crédito**, **Deuda Actual** (con el porcentaje del límite) y **Crédito Disponible**.
3. En **Ventas a Crédito Pendientes** está cada venta fiada con fecha, fecha de vencimiento ("Vence:"), **Total**, **Pagado** y **Pendiente**, sus productos y los abonos con fecha.
4. Cada venta dice **Pendiente** si no ha abonado nada o **Pago Parcial** si ya abonó una parte.
5. En **Ventas a Crédito Pagadas** quedan las ventas ya saldadas, con la fecha en que se fió y la fecha en que se terminó de pagar. Si hay más de 5, toca **Ver todas**.

## Cómo registrar un abono
Un abono es cuando el cliente paga solo una parte de una venta fiada. Se registra en el detalle del deudor.
1. En Deudores toca **Ver Detalle** en el cliente.
2. Busca la venta en **Ventas a Crédito Pendientes** y toca **Abonar**.
3. En **¿Cuánto abona?** escribe lo que te entregó. Debajo verás "Quedaría debiendo".
4. Escoge el **Método de Pago**: **Efectivo**, **Tarjeta** o **Transferencia**.
5. Si quieres, escribe algo en **Notas (opcional)**.
6. Toca **Registrar Abono**. La deuda del cliente baja en ese valor.

## Cómo registrar que el cliente pagó todo
Si el cliente paga completa una venta fiada, usa el botón de pago total en el detalle del deudor.
1. En el detalle del cliente busca la venta y toca **Registrar Pago**.
2. En **Monto a Pagar** ya viene el saldo completo de esa venta.
3. Escoge el **Método de Pago** y toca **Registrar Pago**.
4. La venta pasa a **Ventas a Crédito Pagadas**. Si la venta tenía puntos pendientes, se le suman al cliente en ese momento.

## Cómo cambiar el cupo de fiado de un cliente
El cupo es lo máximo que le fías. Se cambia en el detalle del deudor.
1. En el detalle del cliente, en la tarjeta **Límite de Crédito**, toca **Modificar límite**.
2. Escribe el valor en **Nuevo Límite de Crédito** y toca **Actualizar**.
3. Si el cupo es 0, el cliente no tiene límite.
Cuando la deuda llega al 90% del cupo o más, aparece el aviso **Crédito Crítico**. Si una venta nueva pasa el cupo, el Punto de Venta no deja fiarla y muestra "Crédito no disponible".

## Cómo recordarle la deuda por WhatsApp
Desde la lista de Deudores puedes mandar un recordatorio desde tu propio WhatsApp. Necesita que el cliente tenga teléfono.
1. En Deudores busca al cliente.
2. Toca el botón de WhatsApp (en el celular dice **WhatsApp**).
3. Se abre WhatsApp con un mensaje listo que saluda al cliente, dice el nombre de tu tienda y el saldo pendiente.
4. Revisa el mensaje y envíalo tú.
Si el botón está apagado es porque el cliente no tiene teléfono registrado.

## Cómo recordarle la deuda por correo
Desde la lista de Deudores también puedes escribirle un correo. Necesita que el cliente tenga correo.
1. Toca el botón de correo (en el celular dice **Email**).
2. En el computador se abre Gmail en otra pestaña. En el celular se abre la aplicación de correo.
3. El correo ya viene con el asunto "Recordatorio de pago" y el valor que debe. Revísalo y envíalo.

## Cómo activar los recordatorios automáticos por correo
posib puede mandar solo los recordatorios por correo a tus clientes. Se configura en Configuración.
1. Entra a **Configuración** y abre **Recordatorios de fiado**.
2. Deja prendido **Avisar a mis clientes por correo**. Viene prendido.
3. Cada mañana a las 8 am posib revisa los plazos. Al cliente le llega un correo 3 días antes de que venza, el día que vence y, si no ha pagado, uno por semana.
4. Solo les llega a los clientes que tienen correo registrado, y que tengan un fiado con fecha de vencimiento (la que pone el **Plazo de Pago** al fiar).
5. Los recordatorios automáticos solo salen mientras tu plan esté activo o en periodo de prueba.
A ti siempre te llega un aviso por correo, y por Telegram si lo tienes conectado, con los clientes a los que se les vence el fiado en 3 días o ese mismo día.

## Cómo activar los recordatorios automáticos por WhatsApp
posib puede mandar los recordatorios desde el número de WhatsApp de tu tienda. Se configura en Configuración, en **Recordatorios de fiado por WhatsApp**.
1. Si esa tarjeta dice **Muy pronto**, todavía no está disponible para tu tienda. Mientras tanto, ve marcando en la ficha de cada cliente si acepta recibir recordatorios por WhatsApp.
2. Si está disponible, toca **Ya uso WhatsApp Business** o **Usar un número nuevo**. Se abre una ventana de Facebook donde entras con tu cuenta, eliges tu número y escribes el código que te llega.
3. Cuando quede conectado, prende **Enviar recordatorios automáticos**.
4. Salen 3 días antes del plazo, el día que vence y, si no han pagado, uno por semana. Nunca los domingos.
5. Solo les llegan a los clientes que tienen marcada la casilla **Acepta recordatorios de fiado por WhatsApp**.
WhatsApp cobra cada recordatorio enviado a la tarjeta que registraste en Meta al conectar. Para dejar de usarlo toca **Desconectar WhatsApp**.

## Cómo descargar la lista de deudores
En Deudores puedes sacar todo a Excel.
1. Toca **Exportar a Excel**.
2. El archivo trae dos hojas: **Detalle de Deudas** (cada venta fiada con sus productos, lo pagado y lo pendiente) y **Resumen por Cliente** (deuda, cupo, crédito disponible y estado).

## Preguntas frecuentes

### ¿Puedo fiar sin internet?
No. En el Punto de Venta, las ventas a crédito necesitan internet. Sin conexión verás "Crédito no disponible sin conexión" y solo puedes cobrar en efectivo o con los otros medios.

### ¿Por qué no me deja escoger Crédito en el Punto de Venta?
Porque no has escogido un cliente. Un fiado siempre necesita un cliente: primero toca **Cliente (opcional)** y escógelo, y luego escoge **Crédito**.

### ¿Por qué me sale "Crédito no disponible" al fiar?
Porque con esa venta el cliente pasaría el cupo que le pusiste. Puedes subir el cupo en Deudores con **Modificar límite**, o cobrar de otra forma.

### ¿Puedo registrar un abono más grande que lo que debe?
No. En Deudores el abono no puede ser mayor al saldo pendiente de esa venta, ni ser cero. Si el cliente paga varias ventas, registra el abono en cada una.

### ¿Los abonos en efectivo cuentan en el cuadre de caja?
Sí. Los abonos que registras como **Efectivo** se suman a lo que debería haber en el cajón cuando cuadras la caja del turno.

### ¿Cuándo se le suman los puntos a un cliente que compró fiado?
Los puntos de una venta fiada quedan pendientes. Se le suman al cliente cuando termina de pagar esa venta por completo.

### ¿Por qué un cliente no aparece en Deudores?
En Deudores solo salen los clientes que te deben más de cero. Si ya pagó todo, o si nunca le has fiado, no aparece. Lo encuentras en el módulo Clientes.

### ¿Por qué el botón de WhatsApp o de correo está apagado?
Porque al cliente le falta el teléfono o el correo. Agrégalo en Clientes con **Editar**. Si el teléfono está mal escrito, posib te avisa que no es válido para WhatsApp.

### ¿Quién puede ver Deudores y registrar abonos?
El dueño siempre. Un empleado necesita el permiso de ver deudores para entrar y el de recibir pagos de crédito para registrar abonos.
