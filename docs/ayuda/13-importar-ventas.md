---
titulo: Importar ventas de Siigo
modulo: importar-ventas
ruta: /dashboard/sales/import
menu: "Menú > Ventas > Opciones > Importar de Siigo"
quien: "Solo el dueño puede importar. Los empleados pueden abrir la pantalla, pero al importar les sale que solo el dueño puede hacerlo."
requiere: "Internet y un reporte de ventas exportado desde Siigo (.xlsx o .csv)."
---

# Importar ventas de Siigo

Importar ventas de Siigo pasa tus facturas anteriores de Siigo a posib para que no pierdas el historial. Las ventas entran como historial: no tocan tu inventario.

## Cómo sacar el archivo de ventas en Siigo

Para importar ventas de Siigo a posib, primero necesitas el reporte de ventas en Excel.

1. En Siigo, busca el reporte de ventas con el detalle de productos: una fila por cada producto vendido.
2. Elige el rango de fechas que quieres traer.
3. Descárgalo en Excel (.xlsx) o en .csv.
4. El archivo debe tener, como mínimo, la columna del número de documento (o factura) y la del producto. Si trae fecha, cliente, cédula/NIT, forma de pago, cantidad, precio, descuento e IVA, posib también los usa.

## Cómo subir el archivo de Siigo

En la pantalla Importar ventas desde Siigo subes el reporte y posib lo lee antes de guardar nada.

1. Entra a **Menú > Ventas**, toca **Opciones** y luego **Importar de Siigo**.
2. Toca la zona punteada **Haz clic o arrastra el archivo de Siigo aquí**, o arrastra el archivo encima.
3. Espera mientras dice "Leyendo archivo…".
4. posib junta solas las filas de una misma factura. Si tu reporte trae prefijo, la factura queda como prefijo y número (por ejemplo FV-1234).
5. En **Columnas reconocidas** ves qué columnas del archivo entendió posib.
6. Si alguna fila no se pudo leer, sale un cuadro con las filas omitidas y el motivo, por ejemplo "Sin número de documento".

## Cómo revisar que el archivo de Siigo sea el correcto

Antes de importar ventas de Siigo, posib te muestra gráficas para que confirmes que el reporte está completo.

1. Mira el cuadro **¿Es el archivo correcto?**. Arriba dice de qué fecha a qué fecha van las ventas.
2. La gráfica **Vendido por mes** muestra el total de cada mes. Si todo el archivo es de un solo mes, sale **Vendido por día**.
3. La gráfica **Vendido por forma de pago** muestra cuánto fue en efectivo, Nequi, tarjeta, crédito, etc.
4. Si falta un mes o un total no se parece a lo que vendiste, el reporte de Siigo está incompleto: revísalo en Siigo antes de importar.
5. En **Previsualización** ves cada factura con su documento, fecha, cliente, pago, ítems, IVA y total, tal como quedará en posib. Se muestran las primeras 100, pero se importan todas.

## Cómo importar las ventas de Siigo

Cuando revisaste el archivo, terminas la importación de ventas de Siigo con un botón.

1. En **Previsualización**, toca **Importar** (el botón dice cuántas ventas, por ejemplo **Importar 250 venta(s)**).
2. Espera mientras dice "Importando…".
3. Al terminar sale **Importación completada** con cuatro números: **Ventas importadas**, **Omitidas (duplicadas)**, **Productos creados** y **Clientes creados**.
4. Si alguna factura falló, aparece la lista con el documento y el error.
5. Toca **Ver ventas** para ir al historial o **Importar otro archivo** para subir otro reporte.

## Qué pasa con los productos, los clientes y el inventario al importar

Al importar ventas de Siigo, posib busca tus productos y clientes; si no existen, los crea.

1. Productos: posib busca primero por el código del producto en Siigo (lo compara con el código de barras en posib) y después por el nombre exacto. Si no lo encuentra, crea el producto con la descripción "Importado desde Siigo", el precio de la factura como precio de venta, **sin precio de costo** y con 0 unidades.
2. Clientes: posib busca por cédula/NIT y después por el nombre exacto. Si no lo encuentra, lo crea. Las facturas sin cliente quedan como venta sin cliente (en la previsualización salen como "Cliente ocasional").
3. Inventario: las ventas importadas no descuentan unidades, porque son ventas pasadas.
4. Las ventas quedan con un número que empieza por IMP- y con la fecha de la factura de Siigo.

## Preguntas frecuentes

### ¿Si subo el mismo archivo de Siigo dos veces se duplican las ventas?
No. posib recuerda el número de cada factura importada. Si la vuelves a subir, la cuenta en **Omitidas (duplicadas)** y no la crea otra vez. Así puedes importar un reporte que se cruza con uno que ya subiste.

### ¿Importar ventas de Siigo me descuenta el inventario?
No. Las ventas de Siigo entran como historial y no tocan las unidades de tus productos. Si quieres cuadrar el inventario, hazlo desde Productos o Inventario.

### Me sale "No se reconoció el formato del archivo de Siigo", ¿qué hago?
posib no encontró las columnas de número de documento y de producto. Revisa que exportaste el reporte de ventas con el detalle de productos (una fila por producto) y no un resumen por factura.

### ¿Por qué todas mis ventas importadas salen en efectivo?
posib toma la forma de pago de la columna del reporte. Si dice crédito, Nequi, Daviplata, tarjeta o transferencia, la respeta. Lo que Siigo no trae así ("Contado", "Caja" o vacío) queda como efectivo.

### ¿Mis cajeros pueden importar ventas de Siigo?
No. Importar ventas es solo para el dueño de la tienda. Si un empleado lo intenta, le sale "Solo el dueño de la tienda puede hacer esto" y no se puede pedir autorización.

### ¿Por qué después de importar mi Rentabilidad sale rara?
Los productos que la importación crea quedan sin precio de costo. Sin ese precio, posib calcula que no te costaron nada y la ganancia sale más alta de lo real. Entra a Productos y ponle el precio de costo a esos productos.

### ¿Se importan las retenciones y el IVA de Siigo?
El IVA (y el INC) sí se guarda en cada venta. Las retenciones (ReteFuente, ReteIVA, ReteICA) no se importan.

### ¿Las ventas a crédito de Siigo quedan como fiado?
Las ventas que en Siigo dicen crédito quedan en Ventas con estado pendiente y todo el valor por pagar. La importación no le suma esa plata a la deuda que tiene el cliente en posib.

### ¿Por qué una cantidad con decimales quedó redondeada?
Al importar, posib guarda la cantidad de cada producto como número entero, y como mínimo 1. Si vendías por peso con decimales en Siigo, la cantidad puede quedar redondeada.
