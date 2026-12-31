---
titulo: Productos
modulo: productos
ruta: /dashboard/products
menu: "Menú > Productos"
quien: "Dueño y empleados con permiso para ver productos. Crear, editar y borrar necesita permiso; si el empleado no lo tiene, puede pedir autorización al dueño."
requiere: "Internet para guardar cambios. La sección Lista 2 aparece solo si tu tienda tiene listas de precios."
---

# Productos

En Productos guardas tu catálogo: nombre, código, precios, cantidad, categoría, vencimiento y fotos. Lo que guardas aquí es lo que sale en el Punto de Venta.

## Cómo crear un producto nuevo
En Productos, cada producto se crea con un formulario.
1. Toca **Producto nuevo**.
2. En **Código de Barras** pasa el lector o toca **Escanear Código** y elige **Lector USB** o **Cámara**. El código es opcional.
3. Escribe el **Nombre de producto**. Es el único dato de texto obligatorio.
4. Si quieres, escribe la **Descripción** y elige **Categoría** y **Proveedor**. Con el botón **+** al lado creas una categoría o un proveedor nuevo sin salir.
5. En **¿Cómo se vende?** elige **Por unidad** o **Por peso**.
6. Escribe el **Precio de Compra** y el **Precio de Venta**.
7. Escribe la **Cantidad Disponible** (puedes usar los botones **−** y **+**) y el **Mínimo Disponible**. Cuando quedan esas unidades o menos, el producto sale como cantidad baja.
8. En **Fecha de Vencimiento** elige la fecha, o toca **Marcar como "No vence"**.
9. Toca **Crear Producto**. Para salir sin guardar toca **Cancelar**.

## Cómo vender un producto por peso (frutas, verduras, granos)
En el formulario de Productos puedes marcar que un producto se vende por kilo o por libra.
1. En **¿Cómo se vende?** toca **Por peso**.
2. Elige **Kilo** o **Libra**.
3. Los precios quedan por kilo o por libra, y la cantidad acepta decimales (por ejemplo 12,5 kilos).
4. En **Código corto (opcional)** ponle un número fácil, como 101 para tomate. En la caja lo escribes y el producto aparece.

## Cómo vender por paquete y también por unidades sueltas
En el formulario de Productos, la sección **Venta por Unidades (Opcional)** sirve para cosas como huevos o gaseosas que vendes por paquete o sueltas.
1. Abre **Venta por Unidades (Opcional)** y marca **Permitir venta por unidades sueltas**.
2. Llena **Nombre del Paquete** (ej. cubeta), **Nombre de la Unidad** (ej. huevo) y **Unidades por Paquete** (ej. 30).
3. **Precio por Unidad Suelta** es opcional. Si lo dejas vacío, posib divide el precio del paquete entre las unidades.
4. Mira la **Vista Previa** para confirmar los dos precios.
Esta sección no aparece en productos que se venden por peso.

## Cómo vender sin contar unidades o dejar de vender un producto
En el formulario de Productos hay dos casillas.
- **Controlar inventario**: marcado, posib resta cada venta de la cantidad. Sin marcar, vendes sin contar (sirve para pan o hielo) y en la lista sale "Sin control".
- **Producto activo**: sin marcar, el producto ya no sale en la caja, pero no se borra y sus ventas de antes se guardan.

## Cómo agregarle fotos a un producto
En el formulario de Productos, la parte **Imágenes del Producto** guarda hasta 4 fotos.
1. Toca **Tomar Foto** para usar la cámara, o **Galería** para elegir fotos guardadas.
2. Cada foto puede pesar máximo 5 MB.
3. Si tienes varias, toca la estrella de una foto para dejarla como **Imagen Principal**.

## Cómo agregar productos rápido con la cámara
En Productos, **Agregar rápido** crea productos solo con el código, para completarlos después.
1. Toca **Agregar rápido**.
2. Toca **Abrir Cámara para Escanear**, o **Subir foto del código** para leer el código de una foto, o escribe el código en **Opción 2: Ingresar Manualmente** y toca **Agregar Código**.
3. Cada código nuevo crea un producto con un nombre temporal ("Producto" y los últimos 6 números del código), precio $0 y cantidad 0.
4. En **Productos Escaneados** toca **Completar** en cada uno para ponerle nombre, precio y cantidad. Si el código ya existía, sale **Ya existía** y el botón **Ver**.

## Cómo buscar o escanear un producto para editarlo
En Productos, el buscador sirve para nombre o código.
1. Escribe parte del nombre o el código en el buscador. Con Enter, si queda un solo producto, se abre para editar.
2. En el computador puedes pasar el lector de códigos sin tocar el buscador: el producto se abre solo.
3. Toca **Escanear código** para abrir **Escanear para editar**, y ahí **Usar cámara** si no tienes lector.
4. Si el código no está registrado, sale **Código no registrado**. Toca **Crear producto** y el formulario se abre con ese código.
Las letras de arriba de la lista son las categorías: toca una para ver solo esa, o **Todos**.

## Cómo ver los productos agotados
En Productos, el botón **Agotados** muestra los productos con cantidad 0 que tienen control de inventario. El número rojo dice cuántos hay. Tócalo otra vez para ver todos.

## Cómo cambiar muchos precios a la vez y anotar lo que se dañó
En Productos, **Precios y merma** abre **Precios del día y merma**.
1. Cambia **Compra** y **Venta** de los productos que quieras. Si tienes productos por peso, arriba eliges **Por peso** o **Todos**.
2. Abajo aparece cuántos precios cambiaste. Toca **Guardar precios** o **Descartar**.
3. Si algo se dañó, toca **Se dañó**, escribe cuánto, elige el motivo (**Se pudrió**, **Se golpeó**, **Se maduró** u **Otro**) y toca **Registrar merma**. Se descuenta del inventario y se ve cuánto pierdes a precio de compra.
4. En **Merma de los últimos 30 días** ves el total y puedes deshacer una merma.

## Qué hay en el botón Más funciones
En Productos, el botón **Más** del borde derecho abre **Más funciones**. Si hay cosas por revisar, muestra un número.
- **Categorías**: crea, edita y elimina categorías con **Nueva Categoría**.
- **Productos repetidos**: une productos registrados dos veces. Eliges cuál se conserva y tocas **Agrupar**. La cantidad se suma y el historial de ventas se conserva.
- **Nombres repetidos**: productos distintos que se llaman igual. Escribe el nombre nuevo y toca **Guardar**.
- **Precios por revisar**: solo aparece si hay productos con precio menor a $100. Filtra la lista para corregirlos.
- **Revisar catálogo**: un informe de precios, unidades, repetidos y categorías, con **Revisar categorías con IA**, **Copiar resumen para WhatsApp** y **Descargar PDF**.
- **Subir factura con foto**: abre la pantalla de Por pagar para sumar al inventario lo de la factura del proveedor.
- **Importar productos**: trae tu catálogo desde Siigo u otro sistema.
- **Exportar a Excel** y **Exportar a CSV**: descargan la lista de productos.

## Cómo eliminar un producto
En Productos, toca el ícono de la caneca del producto y confirma. Esto no se puede deshacer. Si el producto ya tiene ventas, posib no deja borrarlo para cuidar el historial.

## Preguntas frecuentes

### ¿Por qué no puedo borrar un producto en posib?
Porque ya tiene ventas registradas. posib muestra **No se puede eliminar** y te ofrece **Editar Producto**. Ahí puedes poner la cantidad en 0 o quitar la marca de **Producto activo** para que no salga en la caja.

### Me sale "Este código de barras ya está registrado". ¿Qué hago?
Al crear un producto nuevo, posib revisa que el código no lo tenga otro producto. Si ya existe, borra el código del campo y te dice en qué producto está. Busca ese producto y edítalo en vez de crear otro.

### ¿Qué significa el aviso "Este nombre ya existe" al guardar un producto?
Ya tienes otro producto con el mismo nombre y en la caja se pueden confundir. Toca **Corregir el nombre** para agregar la marca o el tamaño (ej. "Arroz 500 g"), o **Guardar así** si de verdad lo quieres igual.

### ¿Por qué un producto me aparece en "Precios por revisar"?
Porque su precio de venta es menor a $100. Casi siempre es un precio escrito sin los ceros (2 en vez de 2.000) o un producto creado con **Agregar rápido** que todavía no tiene precio.

### ¿Un cajero puede crear o editar productos?
El cajero solo ve productos, a menos que el dueño le dé permiso. Si intenta crear, editar o borrar sin permiso, posib le ofrece **Pedir autorización**: escribe el motivo y, cuando el dueño apruebe, el cambio se hace solo. Unir **Productos repetidos** solo lo puede hacer el dueño.

### ¿Puedo crear o editar productos sin internet?
Para guardar un producto nuevo o un cambio necesitas internet, porque se guarda en tu cuenta en ese momento. Si se cae la conexión, sale un error y debes volver a guardar cuando vuelva.

### La cámara no abre para escanear o tomar la foto. ¿Qué hago?
El navegador necesita permiso de cámara. Toca el candado de la barra de direcciones, busca **Cámara**, elige **Permitir** y recarga la página. Para fotos también puedes usar **Galería**.
