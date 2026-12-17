import type { ActorAutenticado } from '../../../usuarios/index.js';
import { CatalogoNoEncontradoError } from '../../dominio/errores-catalogo.js';
import type {
  AlmacenCatalogos,
  ArchivoCatalogo,
} from '../puertos/almacen-catalogos.puerto.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';

/** PDF listo para enviarse, con el id para el nombre de la descarga. */
export interface DescargaCatalogo extends ArchivoCatalogo {
  id: string;
}

/**
 * Abre el PDF de un catálogo para enviarlo por partes (RF-CAT-01, D-65;
 * contrato de catálogos, `GET /catalogos/{id}/archivo`).
 *
 * Responde 404 `CATALOGO_NO_ENCONTRADO` si no existe, si falta el archivo, si
 * quien pide es un Vendedor y el catálogo es de otro (D-60), o si quien pide
 * es un Cliente y el catálogo está ARCHIVADO o su marca está inactiva.
 */
export class ObtenerArchivoCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
    private readonly almacen: AlmacenCatalogos,
  ) {}

  async ejecutar(
    actor: ActorAutenticado,
    idCatalogo: string,
  ): Promise<DescargaCatalogo> {
    const catalogo = await this.catalogos.buscarPorId(idCatalogo.toLowerCase());
    if (catalogo === null) {
      throw new CatalogoNoEncontradoError();
    }
    if (actor.rol === 'VENDEDOR') {
      if (!catalogo.perteneceA(actor.id)) {
        throw new CatalogoNoEncontradoError();
      }
    } else {
      const marca = await this.marcas.buscarPorId(catalogo.marcaId);
      if (marca === null || !catalogo.visibleParaCliente(marca.activa)) {
        throw new CatalogoNoEncontradoError();
      }
    }
    const archivo = await this.almacen.abrir(catalogo.nombreArchivo);
    if (archivo === null) {
      throw new CatalogoNoEncontradoError();
    }
    return { id: catalogo.id, ...archivo };
  }
}
