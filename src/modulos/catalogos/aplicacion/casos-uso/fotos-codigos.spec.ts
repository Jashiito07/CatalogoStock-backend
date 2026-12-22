import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorDominio } from '../../../../compartido/dominio/errores.js';
import { cabeceraPng, ProcesadorImagenesFalso } from '../../../productos/aplicacion/casos-uso/dobles-imagen.prueba-spec.js';
import { FotosServicio } from '../../../productos/index.js';
import { Catalogo } from '../../dominio/catalogo.js';
import { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { ReplicaCatalogosHttp } from '../../infraestructura/replica/replica-catalogos.http.js';
import {
  AlmacenEnMemoria,
  AuditoriaFalsa,
  CatalogoRepositorioEnMemoria,
  CodigoRepositorioEnMemoria,
  generadorIdSecuencial,
  ID_OTRO_VENDEDOR,
  ID_VENDEDOR,
  ID_YANBAL,
  INICIO,
  UnidadDeTrabajoFalsa,
} from './dobles.prueba-spec.js';
import { EliminarCatalogoCasoUso } from './eliminar-catalogo.caso-uso.js';
import { FotosCodigosCasoUso } from './fotos-codigos.caso-uso.js';
import { RecibirReplicaCasoUso } from './recibir-replica.caso-uso.js';

/** Un entorno con el mismo PDF: dos tonos de un producto y un perfume. */
function entorno(prefijo: string) {
  const uuid = (n: number) => `${prefijo}0000000-0000-4000-8000-00000000000${n}`;
  const archivos = new Map<string, Uint8Array>();
  const fotos = new FotosServicio(
    {
      guardar: async (n, c) => {
        if (archivos.has(n)) throw new Error('EEXIST');
        archivos.set(n, c);
      },
      eliminar: async (n) => void archivos.delete(n),
      leer: async (n) => archivos.get(n) ?? null,
    },
    new ProcesadorImagenesFalso(),
    generadorIdSecuencial(),
  );
  const catalogos = new CatalogoRepositorioEnMemoria();
  const codigos = new CodigoRepositorioEnMemoria();
  const unidad = new UnidadDeTrabajoFalsa();
  const auditoria = new AuditoriaFalsa(unidad);
  const catalogo = Catalogo.crear({
    id: uuid(0),
    idVendedor: ID_VENDEDOR,
    marcaId: ID_YANBAL,
    nombre: 'C13',
    tamanioBytes: 17_393_683,
    ahora: INICIO,
  })
    .conLectura('LISTA')
    .conPaginas('LISTA', 148);
  catalogos.catalogos = [catalogo];
  codigos.codigos = ['6232', '6233', '2037'].map((codigo, i) =>
    CodigoCatalogo.reconstituir({
      id: uuid(i + 1),
      idCatalogo: catalogo.id,
      codigo,
      nombre: `Producto ${codigo}`,
      precio: '10.00',
      precioNormal: null,
      pagina: 3,
      advertencias: [],
      corregido: false,
    }),
  );
  const codigo = (c: string) => codigos.codigos.find((x) => x.codigo === c) as CodigoCatalogo;
  return { archivos, fotos, catalogos, codigos, unidad, auditoria, catalogo, codigo, uuid };
}

describe('foto propia de un producto de la revista (D-187)', () => {
  let e: ReturnType<typeof entorno>;
  let caso: FotosCodigosCasoUso;
  const datos = (...numeros: number[]) => ({
    idVendedor: ID_VENDEDOR,
    idCatalogo: e.catalogo.id,
    codigos: numeros.map(e.uuid).join(','),
  });

  beforeEach(() => {
    e = entorno('a');
    caso = new FotosCodigosCasoUso(e.catalogos, e.codigos, e.fotos, e.unidad, e.auditoria);
  });

  it('la comparten los tonos del botón, sin contar como revisión, y queda en la bitácora', async () => {
    const [uno, dos] = await caso.poner({ ...datos(1, 2), contenido: cabeceraPng() });
    expect(uno.foto).not.toBeNull();
    expect(dos.foto).toBe(uno.foto);
    expect(uno.corregido).toBe(false);
    expect(e.codigo('2037').foto).toBeNull();
    expect([...e.archivos.keys()].toSorted()).toEqual([`${uno.foto}-m.webp`, `${uno.foto}.webp`]);
    expect(e.auditoria.registradas).toEqual([
      expect.objectContaining({
        enTransaccion: true,
        actividad: expect.objectContaining({ detalle: { ajuste: 'FOTO', codigos: ['6232', '6233'] } }),
      }),
    ]);
  });

  it('al cambiarla borra la anterior solo cuando ningún código la usa', async () => {
    const [{ foto: primera }] = await caso.poner({ ...datos(1, 2), contenido: cabeceraPng() });
    await caso.poner({ ...datos(1), contenido: cabeceraPng() });
    expect(e.archivos.has(`${primera}.webp`)).toBe(true);
    await caso.quitar(datos(2));
    expect(e.archivos.has(`${primera}.webp`)).toBe(false);
    expect(e.codigo('6233').foto).toBeNull();
    expect(e.codigo('6232').foto).not.toBeNull();
  });

  it('se conserva al releer el PDF y se borra al eliminar el catálogo', async () => {
    const [anterior] = await caso.poner({ ...datos(1), contenido: cabeceraPng() });
    const leido = CodigoCatalogo.reconstituir({ ...anterior.aPublico(), foto: null });
    expect(leido.conAjustesDe(anterior).foto).toBe(anterior.foto);
    await new EliminarCatalogoCasoUso(
      e.catalogos,
      new AlmacenEnMemoria(),
      e.unidad,
      e.auditoria,
      e.codigos,
      e.fotos,
    ).ejecutar({ idVendedor: ID_VENDEDOR, idCatalogo: e.catalogo.id });
    await new Promise((r) => setTimeout(r));
    expect(e.archivos.size).toBe(0);
  });

  it('rechaza el catálogo de otro Vendedor, códigos ajenos o mal escritos y archivos que no son fotos', async () => {
    const contenido = cabeceraPng();
    const pdf = new TextEncoder().encode('%PDF-1.7');
    await expect(caso.poner({ ...datos(1), idVendedor: ID_OTRO_VENDEDOR, contenido })).rejects.toThrow(ErrorDominio);
    await expect(caso.poner({ ...datos(1, 9), contenido })).rejects.toThrow(ErrorDominio);
    await expect(caso.poner({ ...datos(1), contenido: pdf })).rejects.toThrow(ErrorDominio);
    for (const codigos of ['', '../x', undefined, `${e.uuid(1)},${e.uuid(1)}`]) {
      await expect(caso.poner({ ...datos(1), codigos, contenido })).rejects.toThrow(ErrorDominio);
    }
    expect(e.archivos.size).toBe(0);
    expect(e.auditoria.registradas).toHaveLength(0);
  });

  it('si la base falla, no deja el archivo suelto', async () => {
    e.auditoria.registrar = () => Promise.reject(new Error('base caída'));
    await expect(caso.poner({ ...datos(1), contenido: cabeceraPng() })).rejects.toThrow('base caída');
    expect(e.archivos.size).toBe(0);
  });

  it('la foto subida en Pruebas llega a producción una sola vez; quitarla en Pruebas no la borra allá (D-174)', async () => {
    const p = entorno('b');
    const recibirAjustes = new RecibirReplicaCasoUso(p.catalogos, p.codigos, p.unidad, p.auditoria);
    const recibirFotos = new FotosCodigosCasoUso(p.catalogos, p.codigos, p.fotos, p.unidad, p.auditoria);
    let fotosEnviadas = 0;
    // El almacén de prueba guarda un texto: para el viaje se entrega una cabecera de imagen válida.
    const leer = async (id: string) => ((await e.fotos.leer(id)) === null ? null : cabeceraPng());
    const replica = new ReplicaCatalogosHttp('https://prod.test', 'clave', e.catalogos, e.codigos, async (url, pedido) => {
      if (url === 'https://prod.test/catalogos/replica') {
        return Response.json(await recibirAjustes.ejecutar(JSON.parse(pedido?.body as string)));
      }
      fotosEnviadas++;
      const f = pedido?.body as FormData;
      return Response.json(
        await recibirFotos.recibir({
          tamanioBytes: f.get('tamanioBytes'),
          foto: f.get('foto'),
          codigos: f.get('codigos'),
          contenido: new Uint8Array(await (f.get('archivo') as Blob).arrayBuffer()),
        }),
      );
    }, { leer });
    caso = new FotosCodigosCasoUso(e.catalogos, e.codigos, e.fotos, e.unidad, e.auditoria, replica);
    await caso.poner({ ...datos(1, 2), contenido: cabeceraPng() });
    await replica.enviarPendientes();
    expect(replica.estado().problema).toBeNull();
    expect(p.codigo('6232').foto).toBe(e.codigo('6232').foto);
    expect(p.codigo('6233').foto).toBe(e.codigo('6232').foto);
    expect(p.archivos.size).toBe(2);
    await replica.enviarTodo();
    expect(fotosEnviadas).toBe(1);
    await caso.quitar(datos(1, 2));
    await replica.enviarTodo();
    expect(p.codigo('6232').foto).not.toBeNull();
    replica.onApplicationShutdown();
  });
});
