import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  ProductoNoEncontradoError,
  StockCambiadoError,
} from '../../dominio/errores-inventario.js';
import { Existencia, validarCantidadVista } from '../../dominio/existencia.js';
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

export interface DatosAjustarStock {
  /** Vendedor del token (ya verificado por `@Roles('VENDEDOR')`). */
  idVendedor: string;
  idProducto: string;
  cantidad: unknown;
  /** La que veía al ajustar (`null`: sin registrar). Sin ella no se comprueba. */
  cantidadVista?: unknown;
  motivo: unknown;
  nota?: unknown;
}

/**
 * Registra o ajusta el stock de un producto (RF-INV-01, RF-INV-02, CA-07,
 * CA-08; contrato de inventario, `PUT /inventario/{idProducto}`). En una sola
 * transacción y con la fila del producto bloqueada:
 * 1. crea o actualiza la existencia;
 * 2. guarda el movimiento;
 * 3. recalcula la disponibilidad mediante `productos` (D-47, D-74);
 * 4. registra `INVENTARIO_AJUSTADO` (sin la nota).
 * Si la cantidad no cambia, no escribe ni registra nada. Si el stock ya no es el
 * que veía el Vendedor, responde 409 `STOCK_CAMBIADO` para no borrar una reserva
 * reciente (PAN-01).
 */
export class AjustarStockCasoUso {
  constructor(
    private readonly existencias: ExistenciaRepositorio,
    private readonly productos: CatalogoProductos,
    private readonly marcas: DirectorioMarcasInventario,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(datos: DatosAjustarStock): Promise<VistaExistencia> {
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
      const vista = validarCantidadVista(datos.cantidadVista);
      const actual = anterior?.cantidad ?? null;
      if (vista !== undefined && vista !== actual) {
        throw new StockCambiadoError(actual);
      }
      const ahora = this.reloj.ahora();
      const resultado = Existencia.ajustar(anterior, {
        idMovimiento: this.generadorId.generar(),
        idProducto,
        idUsuario: datos.idVendedor,
        cantidad: datos.cantidad,
        motivo: datos.motivo,
        nota: datos.nota,
        ahora,
      });

      let existencia = anterior;
      if (resultado !== null) {
        existencia = resultado.existencia;
        await this.existencias.guardar(existencia);
        await this.existencias.registrarMovimiento(resultado.movimiento);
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
            cantidadAnterior: resultado.movimiento.cantidadAnterior,
            cantidadNueva: resultado.movimiento.cantidadNueva,
            motivo: resultado.movimiento.motivo,
            disponibilidad: existencia.disponibilidad,
          },
        });
      }

      const marcas = await marcasDe([producto], this.marcas);
      return { producto, marca: marcaDe(producto, marcas), existencia };
    });
  }
}
