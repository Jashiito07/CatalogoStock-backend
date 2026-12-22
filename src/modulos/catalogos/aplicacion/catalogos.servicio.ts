import type { DirectorioMarcasCatalogos } from './puertos/directorio-marcas.puerto.js';
import type { CatalogoRepositorio } from './puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from './puertos/codigo-catalogo.repositorio.js';
import type { Catalogo } from '../dominio/catalogo.js';
import type { CodigoCatalogoPublico } from '../dominio/codigo-catalogo.js';

/** Un catálogo vigente con los códigos pedidos que siguen en su índice (con precio). */
export interface CodigosParaPedido {
  catalogoId: string;
  idVendedor: string;
  marcaId: string;
  /** Solo los códigos encontrados y pedibles, en el orden pedido. */
  codigos: CodigoCatalogoPublico[];
}

/**
 * Servicio público de `catalogos` para los demás módulos (F6). Los pedidos verifican aquí los
 * códigos por encargo: nombre y precio oficiales del índice (RN-07, D-114). Nadie más lee las
 * tablas `catalogos` ni `catalogo_codigos`.
 */
export class CatalogosServicio {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
  ) {}

  /**
   * Los códigos (ya normalizados) del catálogo si está VIGENTE, con lectura `LISTA` y de una marca
   * activa; `null` si el catálogo no se puede usar para pedir.
   */
  async codigosParaPedido(catalogoId: string, codigos: readonly string[]): Promise<CodigosParaPedido | null> {
    return this.buscarCodigos(await this.catalogos.buscarPorId(catalogoId), codigos);
  }

  /** D-185: igual, pero en el catálogo VIGENTE de la misma marca y Vendedor que `catalogoId`. */
  async codigosVigentes(catalogoId: string, codigos: readonly string[]): Promise<CodigosParaPedido | null> {
    const original = await this.catalogos.buscarPorId(catalogoId);
    if (original === null) {
      return null;
    }
    return this.buscarCodigos(await this.catalogos.buscarVigente(original.idVendedor, original.marcaId), codigos);
  }

  private async buscarCodigos(
    catalogo: Catalogo | null,
    codigos: readonly string[],
  ): Promise<CodigosParaPedido | null> {
    if (catalogo === null || !catalogo.vigente || catalogo.estadoLectura !== 'LISTA') {
      return null;
    }
    const marca = await this.marcas.buscarPorId(catalogo.marcaId);
    if (marca === null || !marca.activa) {
      return null;
    }
    const encontrados: CodigoCatalogoPublico[] = [];
    for (const codigo of codigos) {
      const encontrado = await this.codigos.buscarPorCodigo(catalogo.id, codigo);
      if (encontrado?.pedible) {
        encontrados.push(encontrado.aPublico());
      }
    }
    return { catalogoId: catalogo.id, idVendedor: catalogo.idVendedor, marcaId: catalogo.marcaId, codigos: encontrados };
  }
}
