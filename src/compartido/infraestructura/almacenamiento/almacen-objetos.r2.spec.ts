import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { leerCompleto, tipoContenidoDe } from './almacen-objetos.js';
import { AlmacenObjetosR2, type ClienteS3 } from './almacen-objetos.r2.js';

/** Cliente S3 falso: guarda en memoria y responde como R2 (sin red). */
class ClienteFalso implements ClienteS3 {
  readonly objetos = new Map<string, Uint8Array>();
  readonly comandos: unknown[] = [];

  send(comando: unknown): Promise<unknown> {
    this.comandos.push(comando);
    if (comando instanceof PutObjectCommand) {
      this.objetos.set(
        comando.input.Key ?? '',
        comando.input.Body as Uint8Array,
      );
      return Promise.resolve({});
    }
    if (comando instanceof GetObjectCommand) {
      const datos = this.objetos.get(comando.input.Key ?? '');
      if (datos === undefined) {
        return Promise.reject(
          Object.assign(new Error('no existe'), { name: 'NoSuchKey' }),
        );
      }
      return Promise.resolve({
        Body: Readable.from([datos]),
        ContentLength: datos.byteLength,
      });
    }
    if (comando instanceof DeleteObjectCommand) {
      this.objetos.delete(comando.input.Key ?? '');
      return Promise.resolve({});
    }
    if (comando instanceof ListObjectsV2Command) {
      // Responde de a dos claves para probar la paginación.
      const claves = [...this.objetos.keys()]
        .filter((clave) => clave.startsWith(comando.input.Prefix ?? ''))
        .toSorted();
      const desde = Number(comando.input.ContinuationToken ?? '0');
      const pagina = claves.slice(desde, desde + 2);
      const sigue = desde + 2 < claves.length;
      return Promise.resolve({
        Contents: pagina.map((Key) => ({ Key })),
        IsTruncated: sigue,
        NextContinuationToken: sigue ? String(desde + 2) : undefined,
      });
    }
    return Promise.reject(new Error('Comando no esperado'));
  }
}

describe('AlmacenObjetosR2 (D-148, D-150)', () => {
  let cliente: ClienteFalso;
  let almacen: AlmacenObjetosR2;

  beforeEach(() => {
    cliente = new ClienteFalso();
    almacen = new AlmacenObjetosR2(cliente, 'catalogostock-archivos');
  });

  it('guarda en el bucket con su tipo y lo lee completo con su tamaño', async () => {
    const contenido = new TextEncoder().encode('hola');
    await almacen.poner('productos/a.jpg', contenido, 'image/jpeg');

    const puesto = cliente.comandos[0] as PutObjectCommand;
    expect(puesto.input).toMatchObject({
      Bucket: 'catalogostock-archivos',
      Key: 'productos/a.jpg',
      ContentType: 'image/jpeg',
      ContentLength: 4,
    });
    const objeto = await almacen.obtener('productos/a.jpg');
    expect(objeto?.tamanioBytes).toBe(4);
    expect(Buffer.from(await leerCompleto(objeto!))).toEqual(
      Buffer.from(contenido),
    );
  });

  it('devuelve null si la clave no existe (NoSuchKey o 404)', async () => {
    expect(await almacen.obtener('productos/no-existe.jpg')).toBeNull();
    const con404 = new AlmacenObjetosR2(
      {
        send: () =>
          Promise.reject(
            Object.assign(new Error('x'), {
              $metadata: { httpStatusCode: 404 },
            }),
          ),
      },
      'b',
    );
    expect(await con404.obtener('x')).toBeNull();
  });

  it('propaga otros errores al leer (por ejemplo, sin permiso)', async () => {
    const sinPermiso = new AlmacenObjetosR2(
      {
        send: () =>
          Promise.reject(
            Object.assign(new Error('denegado'), { name: 'AccessDenied' }),
          ),
      },
      'b',
    );
    await expect(sinPermiso.obtener('x')).rejects.toThrow('denegado');
  });

  it('borra todas las claves de un prefijo, aunque vengan en varias páginas, y nada más', async () => {
    for (const clave of [
      'p/c1/1.webp',
      'p/c1/1-m.webp',
      'p/c1/2.webp',
      'p/c1/2-m.webp',
      'p/c2/1.webp',
    ]) {
      await almacen.poner(clave, new Uint8Array([1]), 'image/webp');
    }
    await almacen.borrarPrefijo('p/c1/');
    expect([...cliente.objetos.keys()]).toEqual(['p/c2/1.webp']);
  });

  it('vacía una carpeta con más objetos que los que se borran a la vez (lotes en paralelo)', async () => {
    const claves = Array.from({ length: 40 }, (_, i) => `p/c3/${i}.webp`);
    for (const clave of claves) {
      await almacen.poner(clave, new Uint8Array([1]), 'image/webp');
    }
    await almacen.poner('p/c4/1.webp', new Uint8Array([1]), 'image/webp');
    await almacen.borrarPrefijo('p/c3/');
    expect([...cliente.objetos.keys()]).toEqual(['p/c4/1.webp']);
  });

  it('borrar una clave inexistente no falla', async () => {
    await expect(almacen.borrar('productos/nada.jpg')).resolves.toBeUndefined();
  });
});

describe('tipoContenidoDe', () => {
  it('reconoce jpg, png, webp y pdf; lo demás es binario', () => {
    expect(tipoContenidoDe('a.JPG')).toBe('image/jpeg');
    expect(tipoContenidoDe('a.png')).toBe('image/png');
    expect(tipoContenidoDe('1-m.webp')).toBe('image/webp');
    expect(tipoContenidoDe('c.pdf')).toBe('application/pdf');
    expect(tipoContenidoDe('x.bin')).toBe('application/octet-stream');
  });
});
