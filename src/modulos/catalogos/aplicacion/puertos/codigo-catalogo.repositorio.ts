import type { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';

/** Cuántos códigos tiene el índice de un catálogo y cuántos todavía sin precio. */
export interface ConteoCodigos {
  codigos: number;
  sinPrecio: number;
}

/**
 * Puerto del índice de códigos del PDF de cada campaña (tabla `catalogo_codigos`, D-91,
 * D-92). Un código aparece una sola vez por catálogo.
 */
export interface CodigoCatalogoRepositorio {
  /** Reemplaza todo el índice del catálogo (una relectura no deja códigos viejos). */
  reemplazar(idCatalogo: string, codigos: readonly CodigoCatalogo[]): Promise<void>;

  /** El índice del catálogo en el orden del PDF. */
  listar(idCatalogo: string): Promise<CodigoCatalogo[]>;

  /** El código (ya normalizado) en el catálogo, o `null`. */
  buscarPorCodigo(idCatalogo: string, codigo: string): Promise<CodigoCatalogo | null>;

  /** El código con ese id dentro del catálogo, o `null`. */
  buscarPorId(idCatalogo: string, id: string): Promise<CodigoCatalogo | null>;

  /** Guarda nombre, precios, advertencias, `corregido` y la zona del botón «Pedir». */
  actualizar(codigo: CodigoCatalogo): Promise<void>;

  /** Conteos por catálogo; un catálogo sin índice no aparece en el mapa. */
  contar(idsCatalogo: readonly string[]): Promise<Map<string, ConteoCodigos>>;
}

export const CODIGO_CATALOGO_REPOSITORIO = Symbol('CODIGO_CATALOGO_REPOSITORIO');
