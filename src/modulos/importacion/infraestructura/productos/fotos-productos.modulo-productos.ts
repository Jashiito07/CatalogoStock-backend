import type { ProductosServicio } from '../../../productos/index.js';
import type { FotosProductos } from '../../aplicacion/puertos/fotos-productos.puerto.js';

/**
 * Adaptador del puerto FotosProductos con el servicio público del módulo
 * `productos` (D-64): la foto propuesta se procesa como cualquier imagen subida
 * (D-62), con la comprobación de propiedad y la bitácora `IMAGEN_AGREGADA`
 * habituales. `importacion` nunca escribe en las tablas ni en la carpeta de
 * imágenes de `productos`.
 */
export class FotosProductosModuloProductos implements FotosProductos {
  constructor(private readonly productos: ProductosServicio) {}

  agregarSiNoTiene(
    idVendedor: string,
    idProducto: string,
    contenido: Uint8Array,
  ): Promise<boolean> {
    return this.productos.agregarImagenSiNoTiene(
      idVendedor,
      idProducto,
      contenido,
    );
  }
}
