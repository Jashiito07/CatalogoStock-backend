import type { MarcaPublica } from '../../../marcas/index.js';
import type { DisponibilidadCalculada } from '../../dominio/existencia.js';

/** Lo que el inventario necesita de un producto (sin precio ni descripción). */
export interface ProductoInventario {
  id: string;
  codigo: string | null;
  nombre: string;
  marcaId: string;
  disponibilidad: DisponibilidadCalculada;
  disponibilidadAutomatica: boolean;
}

/**
 * Puerto con lo que `inventario` necesita de `productos`. El adaptador usa
 * `ProductosServicio`: el inventario nunca lee ni escribe la tabla `productos`.
 * Todas las consultas son de un Vendedor (D-60): un producto de otro Vendedor
 * se trata como inexistente.
 */
export interface CatalogoProductos {
  /** Bloquea la fila hasta el fin de la transacción (serializa los ajustes). */
  bloquearDelVendedor(
    idProducto: string,
    idVendedor: string,
  ): Promise<ProductoInventario | null>;

  buscarDelVendedor(
    idProducto: string,
    idVendedor: string,
  ): Promise<ProductoInventario | null>;

  /** Ordenados por nombre; `clave` ya normalizada con `validarBusqueda`. */
  listarDelVendedor(
    idVendedor: string,
    filtro: { marcaId?: string; clave?: string },
  ): Promise<ProductoInventario[]>;

  /**
   * Productos no eliminados con esos ids, de cualquier Vendedor (D-88: el
   * Cliente consulta los de su carrito). Los que no existen se omiten.
   */
  buscarPorIds(ids: readonly string[]): Promise<ProductoInventario[]>;

  /** Fija la disponibilidad calculada (D-47, D-74) y devuelve el producto. */
  fijarDisponibilidad(
    idProducto: string,
    disponibilidad: DisponibilidadCalculada,
    ahora: Date,
  ): Promise<ProductoInventario | null>;
}

/** Marcas por id, mediante el servicio público de `marcas`. */
export interface DirectorioMarcasInventario {
  buscarPorIds(ids: readonly string[]): Promise<MarcaPublica[]>;
}

/** Nombres de usuarios por id para el historial (CA-08), mediante `usuarios`. */
export interface DirectorioUsuariosInventario {
  nombres(ids: readonly string[]): Promise<Map<string, string>>;
}

export const CATALOGO_PRODUCTOS = Symbol('CATALOGO_PRODUCTOS');
export const DIRECTORIO_MARCAS_INVENTARIO = Symbol(
  'DIRECTORIO_MARCAS_INVENTARIO',
);
export const DIRECTORIO_USUARIOS_INVENTARIO = Symbol(
  'DIRECTORIO_USUARIOS_INVENTARIO',
);
