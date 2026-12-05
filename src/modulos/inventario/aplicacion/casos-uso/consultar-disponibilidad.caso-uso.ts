import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import type {
  CatalogoProductos,
  DirectorioMarcasInventario,
} from '../puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from '../puertos/existencia.repositorio.js';

/** Estado público de un producto del carrito o de guardados (D-88). */
export type DisponibilidadPublica =
  | 'DISPONIBLE'
  | 'AGOTADO'
  | 'PENDIENTE_REPOSICION'
  | 'NO_DISPONIBLE';

export interface EstadoProductoPublico {
  id: string;
  disponibilidad: DisponibilidadPublica;
  /** `AAAA-MM-DD` solo si está «Pendiente de reposición» con fecha (RN-10, CA-09). */
  fechaReposicion: string | null;
}

export const MAXIMO_IDS_DISPONIBILIDAD = 100;
export const MENSAJE_IDS_INVALIDOS =
  'Envía de 1 a 100 identificadores de producto válidos, separados por coma.';

const FORMATO_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Valida `?ids=a,b,c`: de 1 a 100 UUID; los repetidos se quitan conservando el
 * orden. Cualquier otro valor → 400 `DATOS_INVALIDOS` en el campo `ids`.
 */
export function validarIdsDisponibilidad(entrada: unknown): string[] {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('ids', MENSAJE_IDS_INVALIDOS);
  }
  const partes = entrada.split(',').map((parte) => parte.trim().toLowerCase());
  const unicos = [...new Set(partes)];
  if (
    unicos.length === 0 ||
    unicos.length > MAXIMO_IDS_DISPONIBILIDAD ||
    !unicos.every((id) => FORMATO_UUID.test(id))
  ) {
    throw errorDeCampo('ids', MENSAJE_IDS_INVALIDOS);
  }
  return unicos;
}

/**
 * Disponibilidad de los productos que el Cliente tiene en el carrito o en
 * guardados y que ya no están en su catálogo guardado (D-88; contrato
 * carrito.md). Solo lectura. Nunca devuelve el stock ni el precio. Un producto
 * eliminado, inexistente o de una marca inactiva sale como `NO_DISPONIBLE`,
 * sin decir cuál de los tres es.
 */
export class ConsultarDisponibilidadCasoUso {
  constructor(
    private readonly productos: CatalogoProductos,
    private readonly marcas: DirectorioMarcasInventario,
    private readonly existencias: ExistenciaRepositorio,
  ) {}

  async ejecutar(ids: readonly string[]): Promise<EstadoProductoPublico[]> {
    const productos = await this.productos.buscarPorIds(ids);
    const marcasActivas = new Set(
      (await this.marcas.buscarPorIds([...new Set(productos.map((p) => p.marcaId))]))
        .filter((marca) => marca.activa)
        .map((marca) => marca.id),
    );
    const visibles = new Map(
      productos
        .filter((producto) => marcasActivas.has(producto.marcaId))
        .map((producto) => [producto.id, producto]),
    );
    const pendientes = [...visibles.values()]
      .filter((p) => p.disponibilidad === 'PENDIENTE_REPOSICION')
      .map((p) => p.id);
    const fechas = new Map(
      (pendientes.length === 0
        ? []
        : await this.existencias.buscarPorProductos(pendientes)
      ).map((existencia) => [existencia.idProducto, existencia.fechaReposicion]),
    );
    return ids.map((id) => {
      const producto = visibles.get(id);
      if (producto === undefined) {
        return { id, disponibilidad: 'NO_DISPONIBLE', fechaReposicion: null };
      }
      return {
        id,
        disponibilidad: producto.disponibilidad,
        fechaReposicion:
          producto.disponibilidad === 'PENDIENTE_REPOSICION'
            ? (fechas.get(id) ?? null)
            : null,
      };
    });
  }
}
