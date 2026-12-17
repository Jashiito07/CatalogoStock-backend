import type { MarcaPublica, MarcasServicio } from '../../../marcas/index.js';
import type { DirectorioMarcasCatalogos } from '../../aplicacion/puertos/directorio-marcas.puerto.js';

/**
 * Adaptador del puerto DirectorioMarcasCatalogos con el servicio público del
 * módulo `marcas` (catalogos nunca lee la tabla `marcas`).
 */
export class DirectorioMarcasModuloMarcas implements DirectorioMarcasCatalogos {
  constructor(private readonly marcas: MarcasServicio) {}

  buscarPorId(id: string): Promise<MarcaPublica | null> {
    return this.marcas.buscarPorId(id);
  }

  buscarPorIds(ids: readonly string[]): Promise<MarcaPublica[]> {
    return this.marcas.buscarPorIds(ids);
  }
}
