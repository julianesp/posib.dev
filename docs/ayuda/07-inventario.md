---
titulo: Inventario
modulo: inventario
ruta: /dashboard/inventory
menu: "Menú > Inventario"
quien: "Dueño y empleados con permiso para ver inventario. Ajustar cantidades necesita permiso; si el empleado no lo tiene, puede pedir autorización al dueño."
requiere: "Internet para guardar ajustes"
---

# Inventario

En Inventario ves qué tienes en la tienda, cuánto vale, qué se está acabando y qué está por vencer. También corriges cantidades cuando contaste y no cuadra.

## Qué muestran las tarjetas de arriba del Inventario
El Inventario empieza con cuatro tarjetas.
- **Total Productos**: cuántos productos tienes. Tócala para ver todos.
- **Valor Total**: cuánta plata tienes invertida en lo que hay: unidades por precio de compra.
- **Cantidad Baja**: productos que tienen su cantidad mínima o menos. Tócala para ver solo esos y otra vez para quitar el filtro.
- **Por Vencer**: productos que vencen en 30 días o menos, o que ya vencieron. Tócala para ver solo esos.
Las tarjetas cambian si buscas o eliges una categoría, pero no cambian al tocar los filtros de cantidad baja o por vencer.

## Cómo buscar y filtrar productos en el Inventario
En Inventario, la tarjeta de filtros te ayuda a ver solo lo que necesita atención.
1. Escribe en **Buscar por nombre o código de barras...**.
2. Elige una categoría en la lista **Todas las categorías**.
3. Marca **Mostrar solo productos con cantidad baja** para saber qué pedir.
4. Marca **Mostrar solo productos próximos a vencer** para sacar a tiempo lo que se va a vencer.
5. Para volver a ver todo, toca **Quitar filtros**.
Abajo de la tabla dice cuántos productos estás viendo del total.

## Cómo leer la tabla de Productos en Inventario
En Inventario, la tabla **Productos en Inventario** muestra cada producto con su foto, categoría y código.
- **Disponible**: cuántas hay y el mínimo (**mín.**). Si está en el mínimo o menos, la fila sale en naranja y dice "Bajo".
- **Costo** y **Venta**: precio de compra y de venta. Debajo dice "Ganas $... c/u" o "Pierdes $... c/u". En verde ganas bien, en ámbar ganas poco y en rojo casi nada o pierdes.
- **Valor total**: unidades por costo de ese producto.
- **Vencimiento**: solo aparece si algún producto tiene fecha. Muestra "Vencido", "Vence hoy" o "Vence en ... días".
Al final de la página hay una ayuda que explica estas palabras.

## Cómo ajustar la cantidad de un producto (Ajustar Stock)
En Inventario, **Ajustar** sirve para cambiar la cantidad sin hacer una venta: llegó mercancía, contaste y no cuadra, o algo se dañó.
1. Busca el producto y toca **Ajustar**.
2. En la ventana **Ajustar Stock** ves el **Stock actual**.
3. Usa los botones de **Ajuste rápido** (−10, −1, +1, +10) o escribe la cantidad en **Nuevo stock**. Si el producto se vende por peso, la cantidad va en kilos o libras y puedes escribir decimales, por ejemplo 1,5.
4. posib te muestra cuántas unidades sumas o restas y cómo queda. Si queda en el mínimo o menos, avisa "Stock por debajo del mínimo".
5. Toca **Actualizar Stock**. Para salir sin cambiar, toca **Cancelar**.
El botón **Actualizar Stock** solo se activa si la cantidad nueva es distinta a la actual.

## Cómo cambiar el precio o el mínimo desde el Inventario
En Inventario, al lado de **Ajustar** hay un lápiz. Tócalo para abrir el producto y cambiar precio, categoría, mínimo o lo que necesites. Allí guardas con **Actualizar Producto**.

## Cómo corregir nombres repetidos desde el Inventario
Si en Inventario aparece el botón **Nombres repetidos** con un número, tienes productos distintos que se llaman igual. Tócalo, escribe un nombre nuevo en cada uno (por ejemplo con el tamaño) y toca **Guardar**.

## Preguntas frecuentes

### ¿Cómo sabe posib que un producto tiene cantidad baja?
Un producto sale con cantidad baja cuando lo que tienes es igual o menor a su **Mínimo Disponible**. Ese mínimo se pone al crear o editar el producto en Productos. Los productos que se venden sin controlar inventario nunca salen como cantidad baja.

### ¿Qué cuenta como "Por vencer" en el Inventario?
Los productos que vencen en 30 días o menos y los que ya vencieron. Si un producto está marcado como "No vence", no aparece aquí.

### ¿El Valor Total del inventario es lo que voy a ganar?
No. El **Valor Total** es lo que te costó la mercancía que tienes: unidades por precio de compra. Si un producto no tiene precio de compra, no suma. Para saber lo que ganas por unidad mira "Ganas $... c/u" en la tabla.

### ¿Puedo ajustar con decimales un producto que vendo por peso?
Sí. En la ventana **Ajustar Stock**, un producto por peso muestra **Nuevo stock (kg)** o **Nuevo stock (lb)** y acepta decimales con coma o punto, por ejemplo 1,5 o 2.75. Los demás productos se ajustan en unidades enteras.

### ¿Cuál es la diferencia entre Ajustar y registrar merma?
**Ajustar** solo cambia la cantidad. La merma, que se registra en Productos, **Precios y merma**, botón **Se dañó**, también descuenta la cantidad pero guarda el motivo y cuánto perdiste a precio de compra. Usa la merma cuando algo se dañó y quieres saber cuánto te costó.

### Soy cajero y al ajustar me sale "Necesita autorización del dueño". ¿Qué hago?
Tu usuario no tiene permiso para cambiar cantidades. Escribe el motivo y toca **Pedir autorización**. Cuando el dueño apruebe, el cambio se hace solo. Puedes ver cómo va en **Autorizaciones**.

### ¿Cada venta descuenta del inventario?
Sí, cuando el producto tiene marcada la casilla **Controlar inventario**, cada venta en la caja resta de la cantidad. Si el producto se vende sin control, posib no cuenta sus unidades.

### ¿Puedo descargar el inventario en Excel?
La pantalla de Inventario no tiene botón para descargar. Ve a Productos, toca el botón **Más** del borde derecho y elige **Exportar a Excel** o **Exportar a CSV**.

### ¿Por qué no veo Inventario en el menú?
Inventario solo aparece para el dueño y para los empleados que tienen permiso de ver inventario. Pídele al dueño que te dé ese permiso.
