/**
 * Puerto del almacenamiento de las fotos propuestas (D-64): carpeta del
 * servidor fuera de Git (`RUTA_ALMACENAMIENTO/importaciones`). Los nombres son
 * siempre `<uuid>.jpg`, generados en el servidor y validados por el dominio.
 */
export interface AlmacenFotosImportacion {
  /** Guarda el archivo; falla si ya existe un archivo con ese nombre. */
  guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void>;

  /** Borra el archivo; no falla si ya no existe. */
  eliminar(nombreArchivo: string): Promise<void>;

  /** Contenido del archivo o `null` si no existe. */
  leer(nombreArchivo: string): Promise<Uint8Array | null>;
}

export const ALMACEN_FOTOS_IMPORTACION = Symbol('ALMACEN_FOTOS_IMPORTACION');
