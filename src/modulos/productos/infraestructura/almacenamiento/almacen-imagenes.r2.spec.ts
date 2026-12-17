import { AlmacenObjetosEnMemoria } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.memoria.js';
import { AlmacenImagenesR2 } from './almacen-imagenes.r2.js';

const NOMBRE = '00000000-0000-4000-8000-0000000000a1.jpg';

describe('AlmacenImagenesR2 (D-46, D-150)', () => {
  let objetos: AlmacenObjetosEnMemoria;
  let almacen: AlmacenImagenesR2;

  beforeEach(() => {
    objetos = new AlmacenObjetosEnMemoria();
    almacen = new AlmacenImagenesR2(objetos);
  });

  it('guarda en productos/<uuid>.jpg como JPEG, lo lee y lo borra', async () => {
    await almacen.guardar(NOMBRE, new Uint8Array([1, 2, 3]));
    expect(objetos.objetos.get(`productos/${NOMBRE}`)?.tipo).toBe('image/jpeg');
    expect([...((await almacen.leer(NOMBRE)) ?? [])]).toEqual([1, 2, 3]);
    await almacen.eliminar(NOMBRE);
    expect(await almacen.leer(NOMBRE)).toBeNull();
  });

  it('rechaza nombres que no son <uuid>.<ext> (sin path traversal)', async () => {
    await expect(
      almacen.guardar('../comprobantes/x.jpg', new Uint8Array([1])),
    ).rejects.toThrow('no válido');
    await expect(almacen.leer('foto.jpg')).rejects.toThrow('no válido');
    expect(objetos.objetos.size).toBe(0);
  });

  it('un error al borrar no rompe la operación', async () => {
    objetos.borrar = () => Promise.reject(new Error('sin red'));
    await expect(almacen.eliminar(NOMBRE)).resolves.toBeUndefined();
  });
});
