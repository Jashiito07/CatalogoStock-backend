/**
 * Fotos propuestas de los borradores (D-64, modifica D-55). Al importar un
 * catálogo de Yanbal, el servidor recorta en segundo plano una foto por
 * borrador a partir de las imágenes de las páginas del PDF y la **propone** en
 * la lista de revisión. La foto solo pasa al producto al aprobar el borrador
 * (o con la acción de asignar) y entonces se procesa como cualquier imagen
 * (D-62). TypeScript puro.
 */

/**
 * Estado del recorte de las fotos de una importación. `null` (sin estado)
 * significa que nunca se procesó: importaciones de Leonisa o anteriores a D-64.
 */
export const ESTADOS_FOTOS = ['PROCESANDO', 'LISTA', 'FALLIDA'] as const;

export type EstadoFotos = (typeof ESTADOS_FOTOS)[number];

export function esEstadoFotos(valor: unknown): valor is EstadoFotos {
  return (
    typeof valor === 'string' &&
    (ESTADOS_FOTOS as readonly string[]).includes(valor)
  );
}

/** Carpeta de las fotos propuestas dentro de `RUTA_ALMACENAMIENTO` (fuera de Git). */
export const CARPETA_FOTOS_IMPORTACION = 'importaciones';

/**
 * Único nombre de archivo admitido: `<uuid>.jpg` en minúsculas. Cualquier otro
 * (rutas, separadores, otras extensiones) se rechaza antes de tocar el disco.
 */
export const FORMATO_NOMBRE_FOTO =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

/** Una foto recortada nunca mide más de 800 px por lado (como el detalle de D-62). */
export const LADO_MAXIMO_FOTO = 800;

/** Calidad JPEG de la foto recortada. */
export const CALIDAD_FOTO = 82;

export function esNombreFotoValido(nombre: unknown): nombre is string {
  return typeof nombre === 'string' && FORMATO_NOMBRE_FOTO.test(nombre);
}

/** Nombre del archivo de una foto a partir de un UUID generado en el servidor. */
export function nombreFotoDe(id: string): string {
  const nombre = `${id.toLowerCase()}.jpg`;
  if (!esNombreFotoValido(nombre)) {
    throw new Error('El identificador de la foto no es un UUID.');
  }
  return nombre;
}

/** Ruta relativa que se guarda en `borradores_producto.ruta_foto`: `importaciones/<uuid>.jpg`. */
export function rutaDeFoto(nombreArchivo: string): string {
  return `${CARPETA_FOTOS_IMPORTACION}/${nombreArchivo}`;
}

/** Nombre del archivo a partir de la ruta guardada; `null` si la ruta no tiene el formato esperado. */
export function nombreDeRutaFoto(ruta: string): string | null {
  const prefijo = `${CARPETA_FOTOS_IMPORTACION}/`;
  if (!ruta.startsWith(prefijo)) {
    return null;
  }
  const nombre = ruta.slice(prefijo.length);
  return esNombreFotoValido(nombre) ? nombre : null;
}

/** Foto propuesta de un borrador. */
export interface FotoPropuesta {
  /** `<uuid>.jpg`: cada borrador tiene su propio archivo (quitar uno nunca rompe otro). */
  nombreArchivo: string;
  /** `true` si es la foto de su ficha (variante o tono): se avisa al Vendedor (D-64). */
  heredada: boolean;
}
