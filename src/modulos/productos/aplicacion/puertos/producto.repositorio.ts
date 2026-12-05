import type {
  Pagina,
  Paginacion,
} from '../../../../compartido/dominio/paginacion.js';
import type { Disponibilidad } from '../../dominio/disponibilidad.js';
import type { Producto } from '../../dominio/producto.js';

export interface FiltroProductos {
  /** Solo los productos de este Vendedor (D-60); sin él, los de todos (la lista del Cliente). */
  idVendedor?: string;
  /** Solo productos de estas marcas (lista vacía: ninguno). */
  marcaIds?: readonly string[];
  /** Clave de búsqueda (sin tildes ni mayúsculas) sobre nombre y descripción. */
  clave?: string;
  disponibilidad?: Disponibilidad;
}

/**
 * Puerto de persistencia de productos (tabla `productos`). Todas las consultas
 * ignoran los productos eliminados (eliminación lógica, PA-07).
 */
export interface ProductoRepositorio {
  /** El producto no eliminado o `null`. */
  buscarPorId(id: string): Promise<Producto | null>;

  /** Los productos no eliminados con esos ids, en cualquier orden. */
  buscarPorIds(ids: readonly string[]): Promise<Producto[]>;

  /**
   * Como `buscarPorId`, pero bloquea la fila hasta el fin de la transacción en
   * curso (`SELECT … FOR UPDATE`): serializa las altas de imágenes del mismo
   * producto para que nunca superen el límite (D-46).
   */
  bloquearPorId(id: string): Promise<Producto | null>;

  /** Ordenados por nombre (sin tildes ni mayúsculas) y luego por id. */
  listar(
    filtro: FiltroProductos,
    paginacion: Paginacion,
  ): Promise<Pagina<Producto>>;

  /**
   * Todos los productos que cumplen el filtro, sin paginar, en el mismo orden
   * que `listar`. Lo usa el inventario (F3), que cruza cada producto con su
   * existencia; un Vendedor tiene a lo sumo unos cientos de productos.
   */
  listarTodos(filtro: FiltroProductos): Promise<Producto[]>;

  /** Falla con `CodigoDuplicadoError` si el código ya existe en la marca (D-57). */
  crear(producto: Producto): Promise<void>;

  /**
   * `false` si el producto ya no existe o está eliminado. Falla con
   * `CodigoDuplicadoError` si el código ya existe en la marca (D-57).
   */
  guardar(producto: Producto): Promise<boolean>;

  /**
   * Marca el producto **del Vendedor** como eliminado; `false` si no existe,
   * es de otro Vendedor o ya estaba eliminado (D-60).
   */
  marcarEliminado(
    id: string,
    idVendedor: string,
    ahora: Date,
  ): Promise<boolean>;
}

export const PRODUCTO_REPOSITORIO = Symbol('PRODUCTO_REPOSITORIO');
