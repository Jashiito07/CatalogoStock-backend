import type { ActorAutenticado } from '../../../usuarios/index.js';
import { ProductoNoEncontradoError } from '../../dominio/errores-producto.js';
import type { DirectorioMarcas } from '../puertos/directorio-marcas.puerto.js';
import type { ProductoRepositorio } from '../puertos/producto.repositorio.js';
import type { VistaProducto } from '../vista-producto.js';

/**
 * Detalle de un producto (RF-PRO-01). 404 si no existe, está eliminado (PA-07)
 * o es de otro Vendedor (D-60). Al Cliente también responde 404 si la marca
 * está inactiva o si el producto no está `DISPONIBLE` (D-65, modifica
 * RF-INV-03).
 */
export class ObtenerProductoCasoUso {
  constructor(
    private readonly productos: ProductoRepositorio,
    private readonly marcas: DirectorioMarcas,
  ) {}

  async ejecutar(
    actor: ActorAutenticado,
    idProducto: string,
  ): Promise<VistaProducto> {
    const producto = await this.productos.buscarPorId(idProducto);
    // D-60: el Vendedor solo consulta sus productos; los de otro responden 404.
    if (
      producto === null ||
      (actor.rol === 'VENDEDOR' && !producto.perteneceA(actor.id)) ||
      // D-65: el Cliente no ve los agotados ni los pendientes de reposición.
      (actor.rol === 'CLIENTE' && producto.disponibilidad !== 'DISPONIBLE')
    ) {
      throw new ProductoNoEncontradoError();
    }
    const marca = await this.marcas.buscarPorId(producto.marcaId);
    if (marca === null || (actor.rol === 'CLIENTE' && !marca.activa)) {
      throw new ProductoNoEncontradoError();
    }
    return { producto: producto.aPublico(), marca };
  }
}
