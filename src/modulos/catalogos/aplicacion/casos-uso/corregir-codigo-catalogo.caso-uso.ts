import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import type {
  CambiosCodigoCatalogo,
  CodigoCatalogo,
} from '../../dominio/codigo-catalogo.js';
import {
  CatalogoNoEncontradoError,
  CodigoNoEncontradoError,
} from '../../dominio/errores-catalogo.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import { type ReplicaCatalogos, SIN_REPLICA } from '../puertos/replica-catalogos.puerto.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';

export interface DatosCorregirCodigo {
  idVendedor: string;
  idCatalogo: string;
  idCodigo: string;
  cambios: CambiosCodigoCatalogo;
}

/**
 * El Vendedor corrige el nombre o los precios que se leyeron mal del PDF (D-91; `PATCH
 * /catalogos/{id}/codigos/{idCodigo}`). Solo en sus catálogos (D-60); registra
 * `CODIGO_CATALOGO_CORREGIDO` con los valores anteriores y nuevos.
 */
export class CorregirCodigoCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
    private readonly replica: ReplicaCatalogos = SIN_REPLICA,
  ) {}

  async ejecutar(datos: DatosCorregirCodigo): Promise<CodigoCatalogo> {
    const catalogo = await this.catalogos.buscarPorId(datos.idCatalogo);
    if (catalogo === null || !catalogo.perteneceA(datos.idVendedor)) {
      throw new CatalogoNoEncontradoError();
    }
    const guardado = await this.unidadTrabajo.ejecutar(async () => {
      const actual = await this.codigos.buscarPorId(catalogo.id, datos.idCodigo);
      if (actual === null) {
        throw new CodigoNoEncontradoError();
      }
      const corregido = actual.corregir(datos.cambios);
      await this.codigos.actualizar(corregido);
      await this.auditoria.registrar({
        accion: 'CODIGO_CATALOGO_CORREGIDO',
        idUsuario: datos.idVendedor,
        entidad: 'CATALOGO',
        idEntidad: catalogo.id,
        detalle: {
          codigo: actual.codigo,
          nombreAnterior: actual.nombre,
          nombreNuevo: corregido.nombre,
          precioAnterior: actual.precio,
          precioNuevo: corregido.precio,
          precioNormalAnterior: actual.precioNormal,
          precioNormalNuevo: corregido.precioNormal,
        },
      });
      return corregido;
    });
    // D-174: ya guardado, se lleva a producción en segundo plano.
    this.replica.programar(catalogo.id, [guardado.id]);
    return guardado;
  }
}
