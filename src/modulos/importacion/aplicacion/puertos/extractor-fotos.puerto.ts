import type { PlanFoto } from '../../dominio/fotos-borradores.js';

/**
 * Puerto que recorta las fotos propuestas de los borradores a partir de las
 * imágenes de las páginas del PDF (D-64). Recibe el plan del dominio (dónde
 * buscar cada foto) y devuelve, por id de borrador, un JPEG de 800 px como
 * máximo por lado; solo para los planes que no heredan (`heredaDe = null`) y
 * en los que encontró la foto. Un borrador sin foto encontrada no aparece.
 *
 * El adaptador no ejecuta JavaScript del PDF, no usa recursos remotos y tiene
 * un tiempo máximo; falla con un error si el PDF no se puede leer.
 */
export interface ExtractorFotosPdf {
  recortar(
    contenido: Uint8Array,
    planes: readonly PlanFoto[],
  ): Promise<Map<string, Uint8Array>>;
}

export const EXTRACTOR_FOTOS_PDF = Symbol('EXTRACTOR_FOTOS_PDF');
