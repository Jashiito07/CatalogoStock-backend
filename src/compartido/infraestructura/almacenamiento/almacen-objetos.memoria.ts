import { Readable } from 'node:stream';
import type { AlmacenObjetos, ObjetoLeido } from './almacen-objetos.js';

/** Almacenamiento de objetos en memoria, solo para las pruebas de los adaptadores R2. */
export class AlmacenObjetosEnMemoria implements AlmacenObjetos {
  readonly objetos = new Map<string, { contenido: Uint8Array; tipo: string }>();

  poner(
    clave: string,
    contenido: Uint8Array,
    tipoContenido: string,
  ): Promise<void> {
    this.objetos.set(clave, { contenido, tipo: tipoContenido });
    return Promise.resolve();
  }

  obtener(clave: string): Promise<ObjetoLeido | null> {
    const objeto = this.objetos.get(clave);
    return Promise.resolve(
      objeto === undefined
        ? null
        : {
            contenido: Readable.from([objeto.contenido]),
            tamanioBytes: objeto.contenido.byteLength,
          },
    );
  }

  borrar(clave: string): Promise<void> {
    this.objetos.delete(clave);
    return Promise.resolve();
  }

  borrarPrefijo(prefijo: string): Promise<void> {
    for (const clave of this.objetos.keys()) {
      if (clave.startsWith(prefijo)) {
        this.objetos.delete(clave);
      }
    }
    return Promise.resolve();
  }
}
