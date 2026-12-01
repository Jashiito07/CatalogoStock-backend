import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlmacenCatalogosDisco } from './almacen-catalogos.disco.js';

const ID = '00000000-0000-4000-8000-0000000000c1';

async function leerTodo(flujo: NodeJS.ReadableStream): Promise<Buffer> {
  const partes: Buffer[] = [];
  for await (const parte of flujo) {
    partes.push(Buffer.from(parte as Uint8Array));
  }
  return Buffer.concat(partes);
}

describe('AlmacenCatalogosDisco (D-65)', () => {
  let raiz: string;
  let almacen: AlmacenCatalogosDisco;

  beforeEach(async () => {
    raiz = await mkdtemp(join(tmpdir(), 'catalogos-'));
    almacen = new AlmacenCatalogosDisco(raiz);
  });

  afterEach(async () => {
    await rm(raiz, { recursive: true, force: true });
  });

  it('guarda en <raíz>/catalogos/<uuid>.pdf, lo abre por partes con su tamaño y lo borra', async () => {
    const contenido = new TextEncoder().encode('%PDF-1.4\nhola\n');
    await almacen.guardar(`${ID}.pdf`, contenido);
    expect(await readdir(join(raiz, 'catalogos'))).toEqual([`${ID}.pdf`]);

    const archivo = await almacen.abrir(`${ID}.pdf`);
    if (archivo === null) {
      throw new Error('No se abrió el archivo.');
    }
    expect(archivo.tamanioBytes).toBe(contenido.length);
    expect(await leerTodo(archivo.contenido)).toEqual(Buffer.from(contenido));

    await almacen.eliminar(`${ID}.pdf`);
    expect(await almacen.abrir(`${ID}.pdf`)).toBeNull();
    // Borrar otra vez no falla.
    await expect(almacen.eliminar(`${ID}.pdf`)).resolves.toBeUndefined();
  });

  it('nunca sobrescribe un archivo existente', async () => {
    await almacen.guardar(`${ID}.pdf`, new Uint8Array([1]));
    await expect(
      almacen.guardar(`${ID}.pdf`, new Uint8Array([2])),
    ).rejects.toMatchObject({ code: 'EEXIST' });
  });

  it('rechaza cualquier nombre que no sea <uuid>.pdf (sin path traversal)', async () => {
    for (const nombre of [`../${ID}.pdf`, '..\\x.pdf', 'catalogo.pdf', `${ID}.jpg`]) {
      await expect(almacen.guardar(nombre, new Uint8Array([1]))).rejects.toThrow(
        'Nombre de archivo de catálogo no válido.',
      );
      await expect(almacen.abrir(nombre)).rejects.toThrow(
        'Nombre de archivo de catálogo no válido.',
      );
    }
  });
});
