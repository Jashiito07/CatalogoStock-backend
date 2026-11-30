import type { FotoPropuesta } from '../dominio/foto-propuesta.js';
import type { AlmacenFotosImportacion } from './puertos/almacen-fotos.puerto.js';
import type { FotosProductos } from './puertos/fotos-productos.puerto.js';
import type { RegistroTecnico } from './puertos/registro-tecnico.puerto.js';

/**
 * Pasa la foto propuesta de un borrador aprobado a su producto (D-64), **solo
 * si el producto no tiene imágenes**. Es de mejor esfuerzo: nunca lanza. Un
 * fallo (archivo que ya no existe, imagen que `productos` rechaza, producto
 * eliminado) cuenta como «no asignada» y deja una advertencia sin datos; la
 * aprobación del borrador ya está confirmada y no se deshace.
 */
export class AsignadorFotos {
  constructor(
    private readonly almacen: AlmacenFotosImportacion,
    private readonly productos: FotosProductos,
    private readonly registro: RegistroTecnico,
  ) {}

  /** `true` si el producto recibió la foto. */
  async asignar(
    idVendedor: string,
    idProducto: string,
    foto: FotoPropuesta,
  ): Promise<boolean> {
    try {
      const contenido = await this.almacen.leer(foto.nombreArchivo);
      if (contenido === null) {
        return false;
      }
      return await this.productos.agregarSiNoTiene(
        idVendedor,
        idProducto,
        contenido,
      );
    } catch (error) {
      this.registro.advertir(
        `No se pudo asignar la foto propuesta a un producto (${error instanceof Error ? error.name : 'error'}).`,
      );
      return false;
    }
  }
}
