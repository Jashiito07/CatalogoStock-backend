import { AlmacenObjetosEnMemoria } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.memoria.js';
import { AlmacenComprobantesR2 } from './almacen-comprobantes.r2.js';

const NOMBRE = '00000000-0000-4000-8000-0000000000b1.pdf';

describe('AlmacenComprobantesR2 (PA-13, D-122, D-150)', () => {
  let objetos: AlmacenObjetosEnMemoria;
  let almacen: AlmacenComprobantesR2;

  beforeEach(() => {
    objetos = new AlmacenObjetosEnMemoria();
    almacen = new AlmacenComprobantesR2(objetos);
  });

  it('guarda en comprobantes/<uuid>.pdf, lo abre con su tamaño y lo borra', async () => {
    await almacen.guardar(NOMBRE, new Uint8Array([7, 7]));
    expect(objetos.objetos.get(`comprobantes/${NOMBRE}`)?.tipo).toBe(
      'application/pdf',
    );
    expect((await almacen.abrir(NOMBRE))?.tamanioBytes).toBe(2);
    await almacen.eliminar(NOMBRE);
    expect(await almacen.abrir(NOMBRE)).toBeNull();
  });

  it('rechaza nombres no válidos (sin path traversal hacia otras carpetas)', async () => {
    await expect(almacen.abrir('../productos/x.jpg')).rejects.toThrow(
      'no válido',
    );
    await expect(
      almacen.guardar('comprobante.webp', new Uint8Array([1])),
    ).rejects.toThrow('no válido');
  });

  it('un error al borrar no rompe la operación', async () => {
    objetos.borrar = () => Promise.reject(new Error('sin red'));
    await expect(almacen.eliminar(NOMBRE)).resolves.toBeUndefined();
  });
});
