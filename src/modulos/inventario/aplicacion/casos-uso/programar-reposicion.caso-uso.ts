import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  ProductoNoEncontradoError,
  StockSinRegistrarError,
} from '../../dominio/errores-inventario.js';
import type {
  CatalogoProductos,
  DirectorioMarcasInventario,
} from '../puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from '../puertos/existencia.repositorio.js';
import {
  marcaDe,
  marcasDe,
  type VistaExistencia,
} from '../vista-existencia.js';

export interface DatosProgramarReposicion {
  idVendedor: string;
  idProducto: string;
  pendiente: unknown;
  fecha?: unknown;
}

/**
 * Marca o desmarca «Pendiente de reposición» con su fecha estimada
 * (RF-INV-04, RN-10, D-47; `PATCH /inventario/{idProducto}/reposicion`).
 * Exige stock registrado (409 `STOCK_SIN_REGISTRAR`). Recalcula la
 * disponibilidad y registra `INVENTARIO_AJUSTADO`; sin cambios, nada.
 */
export class ProgramarReposicionCasoUso {
  constructor(
    private readonly existencias: ExistenciaRepositorio,
    private readonly productos: CatalogoProductos,
    private readonly marcas: DirectorioMarcasInventario,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(datos: DatosProgramarReposicion): Promise<VistaExistencia> {
    return this.unidadTrabajo.ejecutar(async () => {
      const idProducto = datos.idProducto.toLowerCase();
      let producto = await this.productos.bloquearDelVendedor(
        idProducto,
        datos.idVendedor,
      );
      if (producto === null) {
        throw new ProductoNoEncontradoError();
      }
      const anterior = await this.existencias.buscar(idProducto);
      if (anterior === null) {
        throw new StockSinRegistrarError();
      }
      const ahora = this.reloj.ahora();
      const { existencia, cambio } = anterior.programarReposicion(
        datos.pendiente,
        datos.fecha,
        ahora,
      );

      if (cambio) {
        await this.existencias.guardar(existencia);
        producto = await this.productos.fijarDisponibilidad(
          idProducto,
          existencia.disponibilidad,
          ahora,
        );
        if (producto === null) {
          throw new ProductoNoEncontradoError();
        }
        await this.auditoria.registrar({
          accion: 'INVENTARIO_AJUSTADO',
          idUsuario: datos.idVendedor,
          entidad: 'PRODUCTO',
          idEntidad: idProducto,
          detalle: {
            pendienteReposicion: existencia.pendienteReposicion,
            fechaReposicion: existencia.fechaReposicion,
            disponibilidad: existencia.disponibilidad,
          },
        });
      }

      const marcas = await marcasDe([producto], this.marcas);
      return { producto, marca: marcaDe(producto, marcas), existencia };
    });
  }
}
