import type {
  Pagina,
  Paginacion,
} from '../../../../compartido/dominio/paginacion.js';
import type { Existencia, Movimiento } from '../../dominio/existencia.js';

/**
 * Puerto de persistencia del inventario (tablas `existencias` y
 * `movimientos_inventario`, D-77). Solo el módulo `inventario` las usa.
 */
export interface ExistenciaRepositorio {
  /** La existencia del producto o `null` si está «sin registrar» (D-74). */
  buscar(idProducto: string): Promise<Existencia | null>;

  /** Las existencias de esos productos (los sin registrar se omiten). */
  buscarPorProductos(idsProducto: readonly string[]): Promise<Existencia[]>;

  /** Crea o reemplaza la existencia del producto. */
  guardar(existencia: Existencia): Promise<void>;

  registrarMovimiento(movimiento: Movimiento): Promise<void>;

  /** Movimientos del producto, del más reciente al más antiguo (RF-INV-05). */
  listarMovimientos(
    idProducto: string,
    paginacion: Paginacion,
  ): Promise<Pagina<Movimiento>>;
}

export const EXISTENCIA_REPOSITORIO = Symbol('EXISTENCIA_REPOSITORIO');
