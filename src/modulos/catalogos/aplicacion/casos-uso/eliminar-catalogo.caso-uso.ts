import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { CatalogoNoEncontradoError } from '../../dominio/errores-catalogo.js';
import type { AlmacenCatalogos } from '../puertos/almacen-catalogos.puerto.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';
import type { FotosCodigos } from '../puertos/fotos-codigos.puerto.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';

export interface DatosEliminarCatalogo {
  /** Vendedor del token (ya verificado por `@Roles('VENDEDOR')`). */
  idVendedor: string;
  idCatalogo: string;
}

/**
 * Elimina un catálogo (D-65; contrato de catálogos, `DELETE /catalogos/{id}`):
 * borra la fila y el archivo. Si era el VIGENTE, la marca queda sin catálogo
 * vigente: no se reactiva ningún archivado. `CATALOGO_ELIMINADO` se registra
 * en la misma transacción. Si no existe o es de otro Vendedor (D-60), 404.
 *
 * El archivo se borra después de confirmar la transacción: si la base
 * fallara, el catálogo seguiría completo.
 */
export class EliminarCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly almacen: AlmacenCatalogos,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
    private readonly codigos?: CodigoCatalogoRepositorio,
    private readonly fotos?: FotosCodigos,
  ) {}

  async ejecutar(datos: DatosEliminarCatalogo): Promise<void> {
    const { nombreArchivo, carpetaPaginas, fotos } = await this.unidadTrabajo.ejecutar(async () => {
      const catalogo = await this.catalogos.buscarPorId(
        datos.idCatalogo.toLowerCase(),
      );
      // D-187: se leen antes, porque los códigos se borran con el catálogo.
      const codigos = catalogo === null ? [] : ((await this.codigos?.listar(catalogo.id)) ?? []);
      if (
        catalogo === null ||
        !catalogo.perteneceA(datos.idVendedor) ||
        !(await this.catalogos.eliminar(catalogo.id))
      ) {
        throw new CatalogoNoEncontradoError();
      }
      await this.auditoria.registrar({
        accion: 'CATALOGO_ELIMINADO',
        idUsuario: datos.idVendedor,
        entidad: 'CATALOGO',
        idEntidad: catalogo.id,
        detalle: {},
      });
      return { nombreArchivo: catalogo.nombreArchivo, carpetaPaginas: catalogo.carpetaPaginas, fotos: new Set(codigos.map((c) => c.foto)) };
    });
    await this.almacen.eliminar(nombreArchivo);
    // D-119: también las imágenes de sus páginas. Son cientos de archivos: en R2 tardan más que
    // la espera del panel (30 s), así que se borran en segundo plano y se responde enseguida.
    // El catálogo ya no existe en la base; un error aquí solo deja archivos huérfanos.
    void this.almacen.eliminarPaginas(carpetaPaginas).catch(() => undefined);
    // D-187: y las fotos que el Vendedor subió para sus códigos.
    for (const foto of fotos) {
      if (foto !== null) void this.fotos?.eliminar(foto).catch(() => undefined);
    }
  }
}
