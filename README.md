# Mbovypa

Busca un producto en más de 20 tiendas de Paraguay a la vez y ordena los resultados por precio en guaraníes. Podés seguir un producto y recibir un aviso cuando baja.

**[Abrir la web](https://yosoymitxel.github.io/Web-scrapping/)** · [APK para Android](https://github.com/yosoymitxel/Web-scrapping/releases/latest/download/panel.apk)

![Resultados de una búsqueda de monitores](https://raw.githubusercontent.com/yosoymitxel/yosoymitxel/main/capturas/panel.webp)

## Qué tiene

- **Compras:** buscador con filtros por tienda, precio y categoría, lector de código de barras y promos con tarjeta de cada local.
- **Precios que sigo:** historial, precio objetivo, avisos al teléfono y lista para compartir.
- **Juegos:** gratis, bundles y tus deseados de Steam con la tienda más barata.
- **Cine:** cartelera por cadena y sala.
- **Dólar:** cotización y conversor.

Los datos se actualizan solos cada tres horas con GitHub Actions. Para leerlos desde un programa o una IA, las direcciones están en [llms.txt](llms.txt).

## Correrlo en tu máquina

No se compila. Cualquier servidor estático sirve:

```bash
git clone https://github.com/yosoymitxel/Web-scrapping
cd Web-scrapping
python3 -m http.server 8080
```

`node scripts/update.mjs` vuelve a bajar los datos de `data/`.

## Con qué está hecho

HTML, CSS y JavaScript sin framework. Cuentas, avisos y búsqueda de precios en Supabase (base de datos y funciones). Publicado en GitHub Pages.

Los enlaces con filtros y el resto del detalle técnico están en [docs/desarrollo.md](docs/desarrollo.md). Se conecta con [Hoy con Tarjeta](https://github.com/yosoymitxel/promociones-tarjetas-bancos-paraguay-py), [Compra](https://github.com/yosoymitxel/calculadora-para-descuentos) y [Cines PY](https://github.com/yosoymitxel/cines.com.py).
