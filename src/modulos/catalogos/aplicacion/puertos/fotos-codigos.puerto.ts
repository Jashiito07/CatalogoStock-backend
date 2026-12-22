/** D-187: dónde se guardan las fotos propias de los códigos (módulo productos, `FotosServicio`). */
export interface FotosCodigos {
  /** Valida, reduce y guarda; devuelve el id. Con `id`, repetirlo no duplica. */
  guardar(contenido: Uint8Array, id?: string): Promise<string>;
  leer(id: string): Promise<Uint8Array | null>;
  eliminar(id: string): Promise<void>;
}

export const FOTOS_CODIGOS = Symbol('FOTOS_CODIGOS');
