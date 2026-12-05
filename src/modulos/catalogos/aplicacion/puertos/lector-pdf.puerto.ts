import type { PaginaTexto } from '../../dominio/lectura/texto-pagina.js';

/**
 * Puerto que extrae el texto de un PDF con su posición (D-91; antes D-49). El
 * adaptador no ejecuta JavaScript del PDF, no usa recursos remotos y respeta
 * el máximo de páginas y de tiempo.
 *
 * Error: `PdfIlegibleError` (cifrado, dañado, sin texto, demasiadas páginas o
 * fuera de tiempo).
 */
export interface LectorPdf {
  leer(contenido: Uint8Array): Promise<PaginaTexto[]>;
}

export const LECTOR_PDF = Symbol('LECTOR_PDF');
