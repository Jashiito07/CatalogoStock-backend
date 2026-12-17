import type { MarcaPublica } from '../../../marcas/index.js';

/**
 * Puerto con lo que `catalogos` necesita de `marcas`. El adaptador usa el
 * servicio público de ese módulo: `catalogos` nunca lee la tabla `marcas`.
 */
export interface DirectorioMarcasCatalogos {
  /** La marca (activa o inactiva) o `null` si no existe. */
  buscarPorId(id: string): Promise<MarcaPublica | null>;

  /** Las marcas que existen entre los ids dados. */
  buscarPorIds(ids: readonly string[]): Promise<MarcaPublica[]>;
}

export const DIRECTORIO_MARCAS_CATALOGOS = Symbol(
  'DIRECTORIO_MARCAS_CATALOGOS',
);
