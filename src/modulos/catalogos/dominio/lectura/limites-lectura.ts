/**
 * Límites de la lectura del PDF de la campaña (D-91). La lectura corre en segundo plano,
 * después de publicar el catálogo, así que el tiempo máximo es más amplio que el de una
 * solicitud.
 */
export const MAXIMO_PAGINAS_PDF = 400;
export const TIEMPO_MAXIMO_LECTURA_MS = 180_000;
