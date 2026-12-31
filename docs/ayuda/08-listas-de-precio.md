---
titulo: Listas de precios (Lista 1 y Lista 2)
modulo: listas-de-precio
ruta: /dashboard/config#listas-precios
menu: "Menú > Configuración > Listas de precios"
quien: "El dueño configura el aumento de la Lista 2. Quien vende en el Punto de Venta elige con cuál lista cobra."
requiere: "Nada para la Lista 1 y la Lista 2 en el local. La tienda online necesita el complemento Tienda Online."
---

# Listas de precios (Lista 1 y Lista 2)

Las listas de precios te dejan tener dos precios para el mismo producto: uno para el local y otro para lo que vendes por fuera y en la tienda online.

## Qué son la Lista 1 y la Lista 2
En posib hay dos listas de precios.
- **Lista 1 · Local**: es el **Precio de Venta** de cada producto. Es la que usa la caja siempre que no elijas otra.
- **Lista 2 · Por fuera**: es para ventas por fuera del local (por ejemplo domicilios o pedidos especiales) y para la tienda online. Es el precio de venta más un aumento en porcentaje, o un precio propio que le pongas a un producto.
La tienda online siempre cobra la Lista 2.

## Cómo poner el aumento de la Lista 2
El aumento de la Lista 2 se pone una sola vez para todos los productos, en Configuración.
1. Entra a **Configuración** y abre la tarjeta **Listas de precios**.
2. En **Lista 2: aumento sobre el precio de venta (%)** escribe el porcentaje, por ejemplo 10.
3. Mira **Así quedan los precios:**, que muestra dos ejemplos de cómo cambia un precio de la Lista 1 a la Lista 2.
4. Toca **Guardar Lista 2**. Sale el mensaje "Lista 2 guardada".
Si dejas el aumento en 0, la Lista 2 cuesta lo mismo que la Lista 1. El precio con aumento se redondea a los $100 más cercanos y nunca queda por debajo del precio de la Lista 1.

## Cómo ponerle a un producto un precio propio en la Lista 2
Si un producto necesita otro precio en la Lista 2, se lo pones en el formulario del producto, en Productos.
1. En Productos abre el producto con el lápiz o toca **Producto nuevo**.
2. Debajo de los precios abre **Lista 2: por fuera y tienda online**.
3. En **Precio en la Lista 2** ves cuánto quedaría con el aumento de la tienda.
4. Si quieres otro precio, escríbelo en **Precio Lista 2 propio (opcional)**. Si el producto se vende por peso, ese precio es por kilo o por libra.
5. Guarda con **Crear Producto** o **Actualizar Producto**.
Si dejas el campo vacío, el producto usa el aumento de la Lista 2. Cuando tiene precio propio, la sección dice "Precio propio de este producto".

## Cómo vender con la Lista 2 en el Punto de Venta
En el Punto de Venta, arriba del carrito y antes de elegir el cliente, hay dos botones: **Lista 1** (Local) y **Lista 2** (Por fuera).
1. Toca **Lista 2** antes o después de agregar productos.
2. posib cambia los precios de todo el carrito y muestra el aviso "Vendiendo con Lista 2 (por fuera)".
3. Cobra como siempre.
4. Para volver a los precios del local, toca **Lista 1**.
Al abrir el Punto de Venta, la caja empieza en Lista 1. Revisa cuál está marcada antes de cobrar. Mientras se procesa una venta no se puede cambiar de lista.

## Preguntas frecuentes

### No veo la tarjeta Listas de precios en Configuración. ¿Por qué?
Las listas de precios vienen activas para todas las tiendas; no hay nada que prender. Si la tarjeta **Listas de precios** no aparece, casi siempre es porque la página no terminó de cargar tus datos, por ejemplo sin internet: recarga la página. Si sigue sin salir, al servidor de posib le falta una actualización que ya no depende de ti. Sin la tarjeta tampoco verás los botones de Lista 1 y Lista 2 en el Punto de Venta ni la sección de Lista 2 en los productos.

### ¿Cuál es el aumento máximo de la Lista 2?
El aumento máximo es 100%. Si escribes más, posib avisa y guarda 100%.

### ¿Cómo se redondea el precio de la Lista 2?
Con aumento, el precio se redondea a los $100 más cercanos. Por ejemplo, un producto de $2.500 con 10% queda en $2.800 ($2.750 redondeado). Un precio propio de la Lista 2 no se redondea: queda tal cual lo escribiste.

### ¿Puedo poner en la Lista 2 un precio más barato que en la Lista 1?
Sí, con un precio propio en el producto. posib te avisa "Este precio es menor que el de la Lista 1" para que confirmes que no es un error, pero igual lo deja guardar.

### Si cambio a Lista 2 con productos ya en el carrito, ¿se cambian los precios?
Sí. Al cambiar de lista, posib recalcula todos los productos del carrito. Los precios que escribiste a mano en una venta rápida se quedan como estaban.

### ¿Cómo sé después si una venta se hizo con la Lista 2?
La factura de la venta hecha con la Lista 2 muestra "Precios: Lista 2 (por fuera)". Las ventas con Lista 1 no muestran esa línea.

### ¿Qué pasa con los productos que vendo por unidades sueltas en la Lista 2?
Si el producto tiene un precio propio por unidad suelta, en la Lista 2 sube en la misma proporción que el paquete, redondeado a los $50. Si no lo tiene, la unidad sale de dividir el precio del paquete de la Lista 2 entre las unidades.

### Mi archivo de Siigo traía "Precio de venta 2". ¿Ese es la Lista 2?
No. El segundo precio que trae el archivo de Siigo se guarda aparte y no se usa como Lista 2. La Lista 2 sale del aumento de Configuración o del precio propio que escribas en cada producto.

### ¿La tienda online puede cobrar la Lista 1?
No. La tienda online siempre cobra la Lista 2. Si quieres que cobre lo mismo que el local, deja el aumento de la Lista 2 en 0 y no pongas precios propios. Para tener tienda online necesitas el complemento Tienda Online.

### ¿Un cajero puede cambiar el aumento de la Lista 2?
No. El aumento se cambia en **Configuración** y lo maneja el dueño; el cajero no tiene permiso para cambiar la configuración de la tienda. El cajero sí puede elegir **Lista 1** o **Lista 2** en el Punto de Venta al cobrar.
