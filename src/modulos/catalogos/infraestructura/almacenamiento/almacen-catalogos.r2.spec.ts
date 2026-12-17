import { AlmacenObjetosEnMemoria } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.memoria.js';
import { leerCompleto } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import { AlmacenCatalogosR2 } from './almacen-catalogos.r2.js';

const ID = '00000000-0000-4000-8000-0000000000c1';
const OTRO = '00000000-0000-4000-8000-0000000000c2';

describe('AlmacenCatalogosR2 (D-65, D-119, D-150)', () => {
  let objetos: AlmacenObjetosEnMemoria;
  let almacen: AlmacenCatalogosR2;

  beforeEach(() => {
    objetos = new AlmacenObjetosEnMemoria();
    almacen = new AlmacenCatalogosR2(objetos);
  });

  it('guarda el PDF en catalogos/<uuid>.pdf y lo abre por partes con su tamaño', async () => {
    const contenido = new TextEncoder().encode('%PDF-1.4\nhola\n');
    await almacen.guardar(`${ID}.pdf`, contenido);
    expect(objetos.objetos.get(`catalogos/${ID}.pdf`)?.tipo).toBe(
      'application/pdf',
    );

    const archivo = await almacen.abrir(`${ID}.pdf`);
    expect(archivo?.tamanioBytes).toBe(contenido.length);
    expect(Buffer.from(await leerCompleto(archivo!))).toEqual(
      Buffer.from(contenido),
    );
    expect(await almacen.abrir(`${OTRO}.pdf`)).toBeNull();
  });

  it('guarda y abre páginas en catalogos/paginas/<uuid>/, y borra solo las de ese catálogo', async () => {
    await almacen.guardarPagina(ID, '1.webp', new Uint8Array([1]));
    await almacen.guardarPagina(ID, '1-m.webp', new Uint8Array([2]));
    await almacen.guardarPagina(OTRO, '1.webp', new Uint8Array([3]));
    expect(objetos.objetos.get(`catalogos/paginas/${ID}/1.webp`)?.tipo).toBe(
      'image/webp',
    );
    expect((await almacen.abrirPagina(ID, '1-m.webp'))?.tamanioBytes).toBe(1);

    await almacen.eliminarPaginas(ID);
    expect([...objetos.objetos.keys()]).toEqual([
      `catalogos/paginas/${OTRO}/1.webp`,
    ]);
  });

  it('rechaza nombres y carpetas no válidos antes de tocar R2', async () => {
    await expect(
      almacen.guardar('../x.pdf', new Uint8Array([1])),
    ).rejects.toThrow('no válido');
    await expect(
      almacen.guardarPagina('..', '1.webp', new Uint8Array([1])),
    ).rejects.toThrow('no válida');
    await expect(almacen.abrirPagina(ID, '../1.webp')).rejects.toThrow(
      'no válido',
    );
    await expect(almacen.eliminarPaginas('')).rejects.toThrow('no válida');
    expect(objetos.objetos.size).toBe(0);
  });

  it('un error al borrar el PDF o las páginas no rompe la operación', async () => {
    objetos.borrar = () => Promise.reject(new Error('sin red'));
    objetos.borrarPrefijo = () => Promise.reject(new Error('sin red'));
    await expect(almacen.eliminar(`${ID}.pdf`)).resolves.toBeUndefined();
    await expect(almacen.eliminarPaginas(ID)).resolves.toBeUndefined();
  });
});
