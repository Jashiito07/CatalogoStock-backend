/**
 * Puerto con lo que `importacion` necesita de `productos` para las fotos
 * propuestas (D-64): agregar la foto de un borrador aprobado a su producto
 * **solo si el producto todavía no tiene imágenes**. El adaptador usa el
 * servicio público de `productos`, que la procesa como cualquier imagen subida
 * (D-62: JPEG de 800 px y miniatura de 320 px, sin EXIF), comprueba que el
 * producto sea del Vendedor y registra `IMAGEN_AGREGADA`.
 */
export interface FotosProductos {
  /** `true` si agregó la foto; `false` si el producto ya tenía al menos una imagen. */
  agregarSiNoTiene(
    idVendedor: string,
    idProducto: string,
    contenido: Uint8Array,
  ): Promise<boolean>;
}

export const FOTOS_PRODUCTOS = Symbol('FOTOS_PRODUCTOS');
