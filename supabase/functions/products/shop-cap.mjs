// Tope de espera por tienda: si una no contesta, la búsqueda sigue con las demás y la tienda queda en x-errors.
// 40 s alcanza para las que piden varias páginas (cada pedido ya se corta solo a los 8-15 s).
export const DEFAULT_CAP = 40000;
// Contimarket hace dos intentos seguidos; con 10 s entra en los 15 s que espera la revisión de precios (notify).
export const CAPS = { Contimarket: 10000 };

export function withCap(name, run, ms = CAPS[name] ?? DEFAULT_CAP) {
  let timer;
  const cap = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('sin respuesta en ' + ms / 1000 + ' s')), ms);
  });
  return Promise.race([run(), cap]).finally(() => clearTimeout(timer));
}
