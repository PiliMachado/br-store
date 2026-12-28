# br.store

Tienda con catálogo, carrito que manda el pedido por WhatsApp y administración con cuentas.

## Probarla en la computadora

Con Node 20 o más nuevo:

```
npm install
ADMIN_EMAIL=vos@correo.com ADMIN_PASSWORD='una clave larga' npm start
```

La tienda queda en http://localhost:3000 y la administración en http://localhost:3000/admin.

## Publicarla en Netlify

1. Subí esta carpeta a un repositorio de GitHub.
2. En Netlify, elegí "Add new project", "Import an existing project" y ese repositorio. La configuración ya está en `netlify.toml`.
3. En "Environment variables" agregá:
   - `ADMIN_EMAIL`: el correo de la cuenta principal.
   - `ADMIN_PASSWORD`: una contraseña larga que no uses en otro lado.
4. Publicá. Si agregaste las variables después, volvé a publicar para que se apliquen.

Los productos, las cuentas y las fotos que se suben quedan en Netlify Blobs, así que no hace falta otra base de datos. Volver a publicar no los borra.

## GitHub Pages, sin administración

GitHub Pages publica la rama `main` y muestra el `index.html` de la raíz. Ahí funcionan el catálogo y el carrito, pero no el panel, porque no corre servidores. Los productos y precios se cambian en `lib/catalogo-inicial.mjs`. GitHub no permite usar Pages para tiendas, así que conviene solo para mostrarla mientras se pasa a otro hosting.

## Planilla de Google

La página puede tomar de una planilla de Google el precio, los talles, si el producto se muestra y si es un nuevo ingreso. Une cada fila con su producto por la columna Código.

1. En la planilla, tocá Compartir y elegí "Cualquier persona con el enlace" como lector. Todo lo que tenga la planilla queda a la vista de quien consiga el enlace.
2. Pegá el enlace en `PLANILLA`, en `public/planilla.js`.

Los cambios se ven al recargar la página, en alrededor de un minuto. Lo que está completo en la planilla manda sobre la administración, y lo vacío queda como se cargó ahí. Las fotos y los productos se agregan desde la administración.

## Administrar

En `/admin`, la cuenta principal carga productos, precios, talles, colores y fotos, y crea cuentas para otras personas. Esas cuentas cargan productos pero no manejan cuentas. Para cambiar la contraseña principal, cambiá `ADMIN_PASSWORD` en Netlify y volvé a publicar.

Los productos se editan y se eliminan desde la lista. Las fotos subidas con su fondo tienen un botón para quitarlo después.

Al subir una foto, la página le quita el fondo en el mismo teléfono o computadora y le pone el color elegido. La primera vez baja unos 60 MB, así que conviene hacerlo con wifi.

## Archivos

- `public/config.js`: número de WhatsApp y colores de fondo.
- `public/tienda.js`, `public/admin.js`, `public/estilos.css`: la página.
- `public/fotos.js`: achica las fotos y quita el fondo.
- `lib/catalogo-inicial.mjs`: catálogo con el que arranca la tienda.
- `lib/api.mjs`: servidor. `npm test` corre sus pruebas.

## Programas de terceros

`public/vendor` incluye ONNX Runtime Web (licencia MIT) y Silueta, una versión reducida del modelo U²-Net (licencia Apache 2.0).
