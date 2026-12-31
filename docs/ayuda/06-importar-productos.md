---
titulo: Importar productos desde Siigo u otro sistema
modulo: importar-productos
ruta: /dashboard/products/import
menu: "Menú > Productos > Más funciones > Importar productos"
quien: "Solo el dueño de la tienda"
requiere: "Internet y un archivo de Excel (.xlsx) o CSV con tus productos"
---

# Importar productos desde Siigo u otro sistema

Importar productos sirve para pasar a posib, de una sola vez, el catálogo que tenías en Siigo, en otro sistema o en una hoja de Excel. Se pasan códigos, nombres, categorías, precios, IVA y unidades.

## Cómo sacar el archivo de Siigo o de otro sistema
Para importar productos a posib primero necesitas el archivo de tu sistema anterior.
1. En Siigo entra a Inventario, luego Productos, y usa Exportar a Excel.
2. En otros sistemas busca "Exportar productos" o "Exportar inventario".
3. También sirve un Excel hecho a mano. Debe tener al menos una columna de nombre y otra de código o de precio, con títulos como "Código de barras", "Nombre", "Precio venta", "Existencias", "Costo", "Categoría" o "% IVA".
4. La lista de productos debe estar en la primera hoja del archivo.

## Cómo subir el archivo de productos
En Productos, toca el botón **Más** del borde derecho y luego **Importar productos**.
1. Toca la zona que dice **Haz clic o arrastra aquí el archivo de productos**, o arrastra el archivo encima.
2. Elige un archivo .xlsx o .csv.
3. posib lee el archivo y te dice cuántos productos reconoció. Todavía no se guarda nada.

## Qué muestran el resumen y las gráficas de la importación
Al importar productos, posib muestra primero un resumen del archivo.
- Arriba ves cuántos **Productos**, **Categorías**, productos **Con IVA** y **Con unidades** trae.
- **Productos por categoría** muestra cuántos hay en cada categoría. Las categorías que no existan en posib se crean solas.
- **Para revisar antes de importar** muestra cuántos tienen **Precio en miles**, **IVA sin incluir**, están **Inactivos** o están **Sin unidades**. Cada barra tiene su opción en **Antes de importar**.
- Si todo se ve bien, sale un aviso de que no hay nada que corregir.

## Cómo elegir las opciones antes de importar
En la importación de productos, la parte **Antes de importar** tiene casillas para corregir el archivo mientras entra.
1. **Vender sin controlar inventario**: márcala si en tu sistema anterior no llevabas las cantidades. Así todos los productos se pueden vender aunque no tengan unidades cargadas. Después puedes activar el control producto por producto. posib la deja marcada sola cuando casi ningún producto trae unidades.
2. La casilla que dice que algunos precios "parecen estar escritos en miles" aparece si hay productos de menos de $100 (ej. 2 en vez de 2.000). Marcada, esos precios se multiplican por 1.000. Sin marcar, entran como están y los corriges después en Productos, en **Precios por revisar**.
3. La casilla "Sumar el IVA al precio de" (con el número de productos) aparece si hay productos con el IVA "no incluido". En posib el precio de venta es lo que paga el cliente, con IVA. Debajo ves cómo queda cada precio.
4. **Actualizar los productos que ya existen en posib**: márcala si quieres que los productos que ya tienes reciban el nombre, precio, categoría e IVA del archivo. La cantidad y el costo no se tocan. Sin marcar, esos productos se dejan igual.
Si hay filas con problemas, sale una tarjeta de avisos con el número de fila y el motivo.

## Cómo revisar los productos e importarlos
En la importación de productos, la **Previsualización** muestra los productos tal como van a quedar.
1. Usa el buscador de la **Previsualización** para buscar por nombre, código o categoría. Confirma que el precio sea el que cobras. La tabla muestra hasta 100, pero se importan todos.
2. Toca el botón **Revisar** que muestra cuántos productos trae el archivo (por ejemplo "Revisar 850 productos"). posib revisa sin guardar y te muestra cuántos son **Productos nuevos (se crean)**, cuántos **Ya están en posib** y cuántos fueron **Reconocidos por nombre**.
3. Si quieres cambiar algo, toca **Cambiar opciones**.
4. Toca **Importar ahora**. Se suben por tandas y el botón muestra el avance.
5. Al final sale **Importación terminada** con los productos creados, actualizados, los que ya existían y las categorías creadas. Toca **Ver productos** o **Importar otro archivo**.

## Cómo ver un informe del catálogo antes de importar
En la importación de productos, la tarjeta **Revisión para el tendero** arma un informe corto con lo que está bien y lo que conviene arreglar.
1. Toca **Ver revisión**.
2. Puedes tocar **Copiar resumen para WhatsApp** o **Descargar PDF**.

## Preguntas frecuentes

### ¿Qué pasa si se va el internet mientras importo productos?
Lo que alcanzó a subir queda guardado. Vuelve a importar el mismo archivo: los productos que ya se crearon se reconocen por el código y no se repiten.

### ¿Si importo el mismo archivo dos veces se duplican los productos?
No. posib reconoce los productos que ya tienes por el código de barras. Si la casilla **Actualizar los productos que ya existen en posib** está sin marcar, esos productos se dejan igual; si está marcada, se actualizan.

### Tenía productos creados a mano sin código. ¿Quedan repetidos al importar?
posib intenta reconocerlos por el nombre cuando a uno de los dos le falta el código. Si lo reconoce, no crea otro y le pone el código del archivo. Si en posib hay varios productos con ese mismo nombre, no adivina: lo crea aparte y luego puedes unirlos en Productos, **Más funciones**, **Productos repetidos**.

### ¿Al actualizar productos con la importación se cambian mis cantidades?
No. Al actualizar productos que ya existían, la cantidad disponible y el precio de compra se quedan como los tenías. La cantidad y el costo del archivo solo se usan en los productos nuevos.

### Me sale "No se encontraron las columnas del nombre y el código (o el precio)". ¿Qué hago?
posib no encontró los títulos de las columnas. Revisa que la primera hoja del archivo sea la lista de productos y que tenga una columna de nombre y otra de código o de precio.

### ¿Por qué algunos productos entran con cantidad 0 o con precio $0?
Si el archivo trae una existencia negativa, el producto entra con 0. Si no trae precio de venta, entra en $0 y luego aparece en **Precios por revisar**. Ambos casos salen en la tarjeta de avisos.

### Un código aparece dos veces en mi archivo. ¿Qué pasa?
posib importa solo la primera fila con ese código y omite las demás. Lo ves en los avisos como código repetido.

### Mis productos de Siigo dicen "KILO". ¿Quedan vendiéndose por peso?
No. La presentación del archivo (caja, paca, bulto, kilo) se guarda como nombre del paquete, porque en muchas tiendas "kilo" es una bolsa cerrada. Si el producto de verdad se vende por peso, ábrelo en Productos y elige **Por peso**.

### ¿Un empleado puede importar productos?
No. Importar productos solo lo puede hacer el dueño de la tienda, y no se puede pedir como autorización.

### ¿Qué pasa con los productos inactivos o "no inventariables" del archivo?
Los inactivos entran a posib pero no salen en la caja. Los "no inventariables" entran sin control de inventario, así que se venden sin contar unidades.
