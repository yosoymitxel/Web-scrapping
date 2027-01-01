# Panel

**https://yosoymitxel.github.io/Web-scrapping/**

Portada que cuenta qué hace: `acerca.html` (el nombre de la app está solo en el bloque NOMBRE de su `<head>`; la imagen para compartir es `acerca.jpg`).

| Pestaña | Qué hace | Fuente |
|---|---|---|
| Asphalt | Códigos vigentes; «Canjear» copia y abre el canje | PocketGamer → Gameloft |
| Juegos · Gratis | Juegos gratis de PC, Steam y Epic primero | GamerPower |
| Juegos · Deseados | Lista de deseados con precio Steam (región PY) y la tienda más barata; filtros por oferta, mínimo de EE. UU. y precio | Steam + CheapShark |
| Juegos · Bundles | Bundles de juegos activos | Humble Bundle |
| Tarjetas | Buscador por comercio, banco, tarjeta, categoría y cuotas; filtros por entidad y beneficio, actualización manual y wishlist/avisos por comercio | [PromoScraper](https://yosoymitxel.github.io/promociones-tarjetas-bancos-paraguay-py/) |
| Cabecera | Dólar en ₲ y conversor; todos los precios usan esa cotización | open.er-api.com |

Datos: `scripts/update.mjs`, que corre en Actions → **update** cada 6 h (o «Run workflow»).
Lo canjeado y las búsquedas recientes quedan en el navegador.


La wishlist de productos se sincroniza por cuenta entre dispositivos. Los avisos push por dispositivo se registran en Supabase y la función `notify` revisa precios y posibles bajadas cada 3 horas junto con las actualizaciones programadas.


La sección «¿Dónde comprás?» permite seguir comercios por cuenta y por un período configurable. `notify` revisa las promociones publicadas en PromoPY cada 3 horas y avisa solo cuando aparece un descuento directo; las cuotas sin interés y el cashback no disparan alertas.

Juegos guarda la búsqueda y los filtros en la dirección (`?juego=&gratis=&oferta=1&minimo=1&hasta=20&ordenar=precio#juegos`). Con `&steam=usuario` muestra los deseados públicos de esa persona sin tocar el perfil de quien mira.

Cada juego compartido tiene su ficha dentro del panel: `#juego/nombre-ID` (ID de Steam), `#gratis/nombre-tienda` y `#bundle/nombre`. El precio de `#juego` sale de la función `steam-wishlist?app=ID`, que no se despliega con el push.

## Ecosistema

Cuatro apps enlazadas entre sí (botón de apps arriba a la derecha en cada una, definido en `Web-scrapping/apps.js`):

| App | Para qué | Enlaces que recibe |
|---|---|---|
| [Panel](https://yosoymitxel.github.io/Web-scrapping/) | Precios en tiendas, seguimiento, juegos, cartelera | `?q=producto#compras`, `?area=promos&local=X#compras` |
| [Compra](https://yosoymitxel.github.io/calculadora-para-descuentos/) | Lista y calculadora con descuentos | `?producto=&precio=&cant=&lugar=#calculadora` |
| [Promos](https://yosoymitxel.github.io/promociones-tarjetas-bancos-paraguay-py/) | Descuentos con tarjeta por banco | `?q=local`, `#p=id` |
| [Cines](https://yosoymitxel.github.io/cines.com.py/) | Cartelera, salas y horarios | `/pelicula/slug/`, `/cine/slug/` |
