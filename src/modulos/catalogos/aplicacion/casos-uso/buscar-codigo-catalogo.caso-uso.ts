import type { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { normalizarCodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import type { Catalogo } from '../../dominio/catalogo.js';
import {
  CodigoNoEncontradoError,
  MarcaNoEncontradaError,
} from '../../dominio/errores-catalogo.js';
import { validarMarcaIdCatalogo } from '../../dominio/catalogo.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';

export interface CodigoEncontrado {
  catalogo: Catalogo;
  codigo: CodigoCatalogo;
}

/**
 * Busca un código en el catálogo VIGENTE de una marca (D-91; `GET
 * /catalogos/codigos/buscar`). Es la verificación del servidor: el nombre y el precio que
 * devuelve son los oficiales del índice (RN-07). F6 la usará al crear el pedido.
 *
 * - 404 `MARCA_NO_ENCONTRADA` si la marca no existe o está desactivada.
 * - 404 `CODIGO_NO_ENCONTRADO` si no hay catálogo vigente con índice, el código no está o
 *   todavía no tiene precio.
 */
export class BuscarCodigoCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
  ) {}

  async ejecutar(marcaIdEntrada: unknown, codigoEntrada: unknown): Promise<CodigoEncontrado> {
    const marcaId = validarMarcaIdCatalogo(marcaIdEntrada);
    const marca = await this.marcas.buscarPorId(marcaId);
    if (marca === null || !marca.activa) {
      throw new MarcaNoEncontradaError();
    }
    const codigo = normalizarCodigoCatalogo(codigoEntrada);
    if (codigo === null) {
      throw new CodigoNoEncontradoError();
    }
    const vigentes = (await this.catalogos.listarVigentes()).filter(
      (c) => c.marcaId === marcaId && c.estadoLectura === 'LISTA',
    );
    for (const catalogo of vigentes) {
      const encontrado = await this.codigos.buscarPorCodigo(catalogo.id, codigo);
      if (encontrado?.pedible) {
        return { catalogo, codigo: encontrado };
      }
    }
    throw new CodigoNoEncontradoError();
  }
}
