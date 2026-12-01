import type { Readable } from 'node:stream';

/** PDF abierto para enviarlo por partes, sin cargarlo entero en memoria. */
export interface ArchivoCatalogo {
  contenido: Readable;
  tamanioBytes: number;
}

/**
 * Puerto del almacenamiento de los PDF de catálogo (D-65): carpeta del
 * servidor fuera de Git (`<RUTA_ALMACENAMIENTO>/catalogos/`) en desarrollo y
 * Cloudflare R2 en la nube (F11.2). Los nombres son siempre `<uuid>.pdf`.
 */
export interface AlmacenCatalogos {
  /** Guarda el archivo; falla si ya existe uno con ese nombre (nunca sobrescribe). */
  guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void>;

  /** Borra el archivo; no falla si ya no existe. */
  eliminar(nombreArchivo: string): Promise<void>;

  /** Abre el archivo para leerlo por partes, o `null` si no existe. */
  abrir(nombreArchivo: string): Promise<ArchivoCatalogo | null>;
}

export const ALMACEN_CATALOGOS = Symbol('ALMACEN_CATALOGOS');
