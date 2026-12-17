import type { Readable } from 'node:stream';

/** Un objeto leído del almacenamiento: su contenido por partes y su tamaño. */
export interface ObjetoLeido {
  contenido: Readable;
  tamanioBytes: number;
}

/**
 * Almacenamiento de objetos por clave (D-148, D-150): lo usan los adaptadores R2 de imágenes,
 * catálogos y comprobantes. Es un detalle de infraestructura: los casos de uso siguen hablando
 * con sus puertos (`AlmacenImagenes`, `AlmacenCatalogos`, `AlmacenComprobantes`).
 *
 * Las claves las arma cada adaptador después de validar el nombre del archivo; aquí nunca llega
 * un nombre que venga directo del cliente.
 */
export interface AlmacenObjetos {
  poner(
    clave: string,
    contenido: Uint8Array,
    tipoContenido: string,
  ): Promise<void>;
  /** `null` si la clave no existe. */
  obtener(clave: string): Promise<ObjetoLeido | null>;
  /** No falla si la clave no existe. */
  borrar(clave: string): Promise<void>;
  /** Borra todas las claves que empiezan con el prefijo. */
  borrarPrefijo(prefijo: string): Promise<void>;
}

/** Tipo de contenido según la extensión del nombre (para que R2 lo guarde con su tipo). */
export function tipoContenidoDe(nombreArchivo: string): string {
  const extension = nombreArchivo
    .slice(nombreArchivo.lastIndexOf('.') + 1)
    .toLowerCase();
  switch (extension) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'pdf':
      return 'application/pdf';
    default:
      return 'application/octet-stream';
  }
}

/** Lee todo el contenido de un objeto (para archivos pequeños, como las fotos de productos). */
export async function leerCompleto(objeto: ObjetoLeido): Promise<Uint8Array> {
  const partes: Uint8Array[] = [];
  for await (const parte of objeto.contenido) {
    partes.push(
      typeof parte === 'string' ? Buffer.from(parte) : (parte as Uint8Array),
    );
  }
  return Buffer.concat(partes);
}
