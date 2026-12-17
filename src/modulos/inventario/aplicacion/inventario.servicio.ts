import type { GeneradorId } from '../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../compartido/aplicacion/reloj.puerto.js';
import type { CatalogoProductos } from './puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from './puertos/existencia.repositorio.js';

export interface DatosReserva {
  idProducto: string;
  /** Vendedor dueño del producto (D-60): con él se bloquea la fila del producto. */
  idVendedor: string;
  cantidad: number;
  /** Quien provoca el movimiento (el Cliente al pedir; el Cliente o el Vendedor al cancelar). */
  idUsuario: string;
  /** «Pedido P-000123». */
  nota: string;
}

/**
 * Servicio público del inventario para el módulo `pedidos` (F6). Debe llamarse **dentro de una
 * unidad de trabajo**: bloquea la fila del producto, así dos pedidos por la última unidad se
 * atienden en orden de llegada (PA-02, RN-08, CA-23). Cada cambio deja su movimiento y recalcula
 * la disponibilidad (D-47).
 */
export class InventarioServicio {
  constructor(
    private readonly existencias: ExistenciaRepositorio,
    private readonly productos: CatalogoProductos,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
  ) {}

  /**
   * Reserva hasta `cantidad` unidades y devuelve cuántas reservó (0 si no hay stock, si el producto
   * no tiene stock registrado o no es del Vendedor).
   */
  async reservar(datos: DatosReserva): Promise<number> {
    const idProducto = datos.idProducto.toLowerCase();
    if ((await this.productos.bloquearDelVendedor(idProducto, datos.idVendedor)) === null) {
      return 0;
    }
    const existencia = await this.existencias.buscar(idProducto);
    const ahora = this.reloj.ahora();
    const resultado = existencia?.reservar(datos.cantidad, {
      idMovimiento: this.generadorId.generar(),
      idUsuario: datos.idUsuario,
      nota: datos.nota,
      ahora,
    });
    if (resultado == null) {
      return 0;
    }
    await this.guardar(idProducto, resultado.existencia, resultado.movimiento, ahora);
    return resultado.reservada;
  }

  /** Devuelve unidades reservadas (CA-22). Sin existencia o sin unidades no hace nada. */
  async liberar(datos: DatosReserva): Promise<void> {
    const idProducto = datos.idProducto.toLowerCase();
    if ((await this.productos.bloquearDelVendedor(idProducto, datos.idVendedor)) === null) {
      return;
    }
    const existencia = await this.existencias.buscar(idProducto);
    const ahora = this.reloj.ahora();
    const resultado = existencia?.liberar(datos.cantidad, {
      idMovimiento: this.generadorId.generar(),
      idUsuario: datos.idUsuario,
      nota: datos.nota,
      ahora,
    });
    if (resultado == null) {
      return;
    }
    await this.guardar(idProducto, resultado.existencia, resultado.movimiento, ahora);
  }

  private async guardar(
    idProducto: string,
    existencia: Parameters<ExistenciaRepositorio['guardar']>[0],
    movimiento: Parameters<ExistenciaRepositorio['registrarMovimiento']>[0],
    ahora: Date,
  ): Promise<void> {
    await this.existencias.guardar(existencia);
    await this.existencias.registrarMovimiento(movimiento);
    await this.productos.fijarDisponibilidad(idProducto, existencia.disponibilidad, ahora);
  }
}
