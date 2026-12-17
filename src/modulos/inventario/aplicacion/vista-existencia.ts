import type { MarcaPublica } from '../../marcas/index.js';
import type { Existencia } from '../dominio/existencia.js';
import type {
  DirectorioMarcasInventario,
  ProductoInventario,
} from './puertos/directorios.puerto.js';

/** Un producto con su marca y su existencia (`null`: «sin registrar», D-74). */
export interface VistaExistencia {
  producto: ProductoInventario;
  marca: MarcaPublica;
  existencia: Existencia | null;
}

/** Marcas de esos productos por id, con una sola consulta. */
export async function marcasDe(
  productos: readonly ProductoInventario[],
  marcas: DirectorioMarcasInventario,
): Promise<Map<string, MarcaPublica>> {
  if (productos.length === 0) {
    return new Map();
  }
  const ids = [...new Set(productos.map((producto) => producto.marcaId))];
  return new Map(
    (await marcas.buscarPorIds(ids)).map((marca) => [marca.id, marca]),
  );
}

/** La marca del producto; falta solo si se rompe la clave foránea. */
export function marcaDe(
  producto: ProductoInventario,
  porId: ReadonlyMap<string, MarcaPublica>,
): MarcaPublica {
  const marca = porId.get(producto.marcaId);
  if (marca === undefined) {
    throw new Error('Un producto apunta a una marca que no existe.');
  }
  return marca;
}
