import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { AlmacenFotosImportacionDisco } from './almacen-fotos.disco.js';

const NOMBRE = '0f8fad5b-d9cb-469f-a165-70867728950e.jpg';

describe('D-64: almacén de fotos propuestas en disco', () => {
  let raiz: string;
  let almacen: AlmacenFotosImportacionDisco;

  beforeEach(async () => {
    raiz = await mkdtemp(join(tmpdir(), 'catalogostock-fotos-'));
    almacen = new AlmacenFotosImportacionDisco(raiz);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(raiz, { recursive: true, force: true });
  });

  it('guarda en `<RUTA_ALMACENAMIENTO>/importaciones/<uuid>.jpg`, lee y borra; nunca sobrescribe', async () => {
    await almacen.guardar(NOMBRE, new Uint8Array([1, 2, 3]));
    expect(existsSync(join(raiz, 'importaciones', NOMBRE))).toBe(true);
    expect([...((await almacen.leer(NOMBRE)) ?? [])]).toEqual([1, 2, 3]);

    await expect(almacen.guardar(NOMBRE, new Uint8Array([9]))).rejects.toMatchObject({
      code: 'EEXIST',
    });

    await almacen.eliminar(NOMBRE);
    expect(await almacen.leer(NOMBRE)).toBeNull();
    // Borrar lo que ya no existe no falla.
    await expect(almacen.eliminar(NOMBRE)).resolves.toBeUndefined();
  });

  it('rechaza cualquier nombre que no sea `<uuid>.jpg` antes de tocar el disco (sin path traversal)', async () => {
    const advertencia = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    for (const nombre of [
      `../${NOMBRE}`,
      `..\\${NOMBRE}`,
      NOMBRE.replace('.jpg', '.png'),
      NOMBRE.toUpperCase(),
      `sub/${NOMBRE}`,
    ]) {
      await expect(almacen.guardar(nombre, new Uint8Array([1]))).rejects.toThrow(
        'Nombre de archivo de foto no válido.',
      );
      await expect(almacen.leer(nombre)).rejects.toThrow('Nombre de archivo de foto no válido.');
      // Borrar nunca lanza: solo deja una advertencia sin la ruta.
      await expect(almacen.eliminar(nombre)).resolves.toBeUndefined();
    }
    expect(existsSync(join(raiz, 'importaciones'))).toBe(false);
    // Las advertencias nunca llevan el nombre ni la ruta.
    expect(advertencia).toHaveBeenCalledWith(
      'No se pudo borrar el archivo de una foto propuesta (Error).',
    );
  });
});
