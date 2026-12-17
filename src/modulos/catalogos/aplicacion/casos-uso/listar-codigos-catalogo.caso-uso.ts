import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { CatalogoNoEncontradoError } from '../../dominio/errores-catalogo.js';
import type { Catalogo } from '../../dominio/catalogo.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';

export interface IndiceCatalogo {
  catalogo: Catalogo;
  codigos: CodigoCatalogo[];
}

/**
 * El índice de códigos de un catálogo (D-91; `GET /catalogos/{id}/codigos`).
 *
 * - Vendedor: el de sus catálogos (VIGENTE o ARCHIVADO), con todo, para revisarlo.
 * - Cliente: solo el de catálogos VIGENTE de marcas activas, y solo los códigos con precio
 *   (los que puede pedir). La app lo descarga para buscar sin conexión.
 *
 * Un catálogo ajeno o invisible responde 404 `CATALOGO_NO_ENCONTRADO` (no se revela).
 */
export class ListarCodigosCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
  ) {}

  async ejecutar(actor: ActorAutenticado, idCatalogo: string): Promise<IndiceCatalogo> {
    const catalogo = await this.catalogos.buscarPorId(idCatalogo);
    if (catalogo === null) {
      throw new CatalogoNoEncontradoError();
    }
    if (actor.rol === 'VENDEDOR') {
      if (!catalogo.perteneceA(actor.id)) {
        throw new CatalogoNoEncontradoError();
      }
      return { catalogo, codigos: await this.codigos.listar(catalogo.id) };
    }
    const marca = await this.marcas.buscarPorId(catalogo.marcaId);
    if (marca === null || !catalogo.visibleParaCliente(marca.activa)) {
      throw new CatalogoNoEncontradoError();
    }
    const codigos = await this.codigos.listar(catalogo.id);
    return { catalogo, codigos: codigos.filter((c) => c.pedible) };
  }
}
