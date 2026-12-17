/** D-119: subcarpeta de las páginas dentro de `catalogos/`. */
export const CARPETA_PAGINAS = 'paginas';

/** La carpeta de páginas de un catálogo es su UUID. */
export const FORMATO_CARPETA_PAGINAS =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `<n>.webp` (página) o `<n>-m.webp` (miniatura). */
export const FORMATO_NOMBRE_PAGINA = /^[1-9]\d{0,3}(-m)?\.webp$/;
