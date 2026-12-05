import type { Disponibilidad } from '../dominio/disponibilidad.js';
import type { ProductoPublico } from '../dominio/producto.js';
import type {
  CrearProductoCasoUso,
  DatosCrearProducto,
} from './casos-uso/crear-producto.caso-uso.js';
import type { ProductoRepositorio } from './puertos/producto.repositorio.js';

/**
 * Servicio público del módulo `productos` para los demás módulos del backend
 * (carrito, pedidos e inventario más adelante). Ningún otro módulo accede a
 * la tabla `productos`.
 */
export class ProductosServicio {
  constructor(
    private readonly productos: ProductoRepositorio,
    private readonly crearProducto: CrearProductoCasoUso,
  ) {}

  /** El producto no eliminado o `null` (un eliminado se trata como inexistente, PA-07). */
  async buscarPorId(id: string): Promise<ProductoPublico | null> {
    const producto = await this.productos.buscarPorId(id);
    return producto === null ? null : producto.aPublico();
  }

  /** Los productos no eliminados con esos ids (los demás se omiten). D-88. */
  async buscarPorIds(ids: readonly string[]): Promise<ProductoPublico[]> {
    if (ids.length === 0) {
      return [];
    }
    const productos = await this.productos.buscarPorIds(ids);
    return productos.map((producto) => producto.aPublico());
  }

  /**
   * Crea un producto con exactamente las mismas validaciones y la misma
   * bitácora (`PRODUCTO_CREADO`) que `POST /productos` (RF-PRO-01, CA-04).
   * Si se llama dentro de una unidad de trabajo, se une a su transacción. Falla
   * con `CODIGO_DUPLICADO` si el código ya existe en la marca (D-57).
   */
  async crear(datos: DatosCrearProducto): Promise<ProductoPublico> {
    const vista = await this.crearProducto.ejecutar(datos);
    return vista.producto;
  }

  /**
   * El producto no eliminado **del Vendedor**, con su fila bloqueada hasta el
   * fin de la transacción en curso; `null` si no existe o es de otro Vendedor
   * (D-60). El inventario lo usa para serializar los ajustes del mismo
   * producto (F3). Debe llamarse dentro de una unidad de trabajo.
   */
  async bloquearDelVendedor(
    id: string,
    idVendedor: string,
  ): Promise<ProductoPublico | null> {
    const producto = await this.productos.bloquearPorId(id);
    return producto === null || !producto.perteneceA(idVendedor)
      ? null
      : producto.aPublico();
  }

  /**
   * Todos los productos no eliminados del Vendedor, ordenados por nombre (F3).
   * `clave` es la de `validarBusqueda` (nombre, descripción o código).
   */
  async listarDelVendedor(
    idVendedor: string,
    filtro: { marcaId?: string; clave?: string } = {},
  ): Promise<ProductoPublico[]> {
    const productos = await this.productos.listarTodos({
      idVendedor,
      marcaIds: filtro.marcaId === undefined ? undefined : [filtro.marcaId],
      clave: filtro.clave,
    });
    return productos.map((producto) => producto.aPublico());
  }

  /**
   * Fija la disponibilidad calculada por el inventario y marca el producto
   * como automático (D-47, D-74). No registra `PRODUCTO_ACTUALIZADO`: el
   * inventario registra `INVENTARIO_AJUSTADO` en la misma transacción.
   * `null` si el producto ya no existe.
   */
  async fijarDisponibilidadAutomatica(
    id: string,
    disponibilidad: Disponibilidad,
    ahora: Date,
  ): Promise<ProductoPublico | null> {
    const actual = await this.productos.buscarPorId(id);
    if (actual === null) {
      return null;
    }
    const { producto, cambio } = actual.conDisponibilidadAutomatica(
      disponibilidad,
      ahora,
    );
    if (cambio && !(await this.productos.guardar(producto))) {
      return null;
    }
    return producto.aPublico();
  }
}
