import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorDominio } from '../../../../compartido/dominio/errores.js';
import {
  AuditoriaFalsa,
  CatalogoRepositorioEnMemoria,
  CodigoRepositorioEnMemoria,
  ID_VENDEDOR,
  ID_YANBAL,
  INICIO,
  UnidadDeTrabajoFalsa,
} from '../../aplicacion/casos-uso/dobles.prueba-spec.js';
import { AjustarZonasCatalogoCasoUso } from '../../aplicacion/casos-uso/ajustar-zonas-catalogo.caso-uso.js';
import { CorregirCodigoCatalogoCasoUso } from '../../aplicacion/casos-uso/corregir-codigo-catalogo.caso-uso.js';
import { RecibirReplicaCasoUso, validarReplica } from '../../aplicacion/casos-uso/recibir-replica.caso-uso.js';
import { Catalogo } from '../../dominio/catalogo.js';
import { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { CABECERA_REPLICA, ReplicaCatalogosHttp } from './replica-catalogos.http.js';

const CLAVE = 'secreto-de-prueba-con-mas-de-32-caracteres';
const zona = (x: number) => ({ x, y: 40, ancho: 20, alto: 10 });

/** Un entorno con el mismo PDF; los ids son propios, como en la realidad. */
function entorno(prefijo: string) {
  const uuid = (n: number) => `${prefijo}0000000-0000-4000-8000-00000000000${n}`;
  const catalogos = new CatalogoRepositorioEnMemoria();
  const codigos = new CodigoRepositorioEnMemoria();
  const unidad = new UnidadDeTrabajoFalsa();
  const auditoria = new AuditoriaFalsa(unidad);
  const catalogo = Catalogo.crear({
    id: uuid(0),
    idVendedor: ID_VENDEDOR,
    marcaId: ID_YANBAL,
    nombre: `C13 ${prefijo}`,
    tamanioBytes: 17_393_683,
    ahora: INICIO,
  })
    .conLectura('LISTA')
    .conPaginas('LISTA', 148);
  catalogos.catalogos = [catalogo];
  codigos.codigos = ['3001', '505'].map((codigo, i) =>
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
      zona: zona(1),
      recorte: zona(1),
      ubicaciones: [{ pagina: 9, zona: zona(2), recorte: zona(2) }],
    }),
  );
  const codigo = (c: string) => codigos.codigos.find((x) => x.codigo === c) as CodigoCatalogo;
  return { catalogos, codigos, unidad, auditoria, catalogo, codigo };
}

describe('los ajustes de la revista pasan solos de Pruebas a producción (D-174)', () => {
  let pruebas: ReturnType<typeof entorno>;
  let produccion: ReturnType<typeof entorno>;
  let replica: ReplicaCatalogosHttp;
  let ajustar: AjustarZonasCatalogoCasoUso;
  let conectado: boolean;
  let envios: number;

  beforeEach(() => {
    pruebas = entorno('a');
    produccion = entorno('b');
    conectado = true;
    envios = 0;
    const recibir = new RecibirReplicaCasoUso(
      produccion.catalogos,
      produccion.codigos,
      produccion.unidad,
      produccion.auditoria,
    );
    replica = new ReplicaCatalogosHttp('https://prod.test/api/v1', CLAVE, pruebas.catalogos, pruebas.codigos, async (url, datos) => {
      if (!conectado) throw new TypeError('fetch failed');
      const clave = new Headers(datos?.headers).get(CABECERA_REPLICA);
      if (url !== 'https://prod.test/api/v1/catalogos/replica' || clave !== CLAVE) return new Response('{}', { status: 401 });
      envios++;
      try {
        return Response.json(await recibir.ejecutar(JSON.parse(datos?.body as string)));
      } catch (error) {
        return new Response('{}', { status: error instanceof ErrorDominio && error.categoria === 'CONFLICTO' ? 409 : 404 });
      }
    });
    ajustar = new AjustarZonasCatalogoCasoUso(pruebas.catalogos, pruebas.codigos, pruebas.unidad, pruebas.auditoria, replica);
  });

  const mover = (codigo: string, x: number, pagina?: number) =>
    ajustar.ejecutar({
      idVendedor: ID_VENDEDOR,
      idCatalogo: pruebas.catalogo.id,
      cambios: [
        { idCodigo: pruebas.codigo(codigo).id, zona: zona(x), recorte: zona(x), ...(pagina === undefined ? {} : { pagina }) },
      ],
    });

  it('mover un botón, también el de otra página, lo mueve en producción y queda fijo', async () => {
    await mover('505', 60);
    await mover('505', 30, 9);
    await replica.enviarPendientes();
    expect(produccion.codigo('505').aPublico()).toMatchObject({
      zona: zona(60),
      recorte: zona(60),
      botonFijo: true,
      ubicaciones: [{ pagina: 9, zona: zona(30), recorte: zona(30), botonFijo: true }],
    });
    // Lo que no se tocó en Pruebas no cambia.
    expect(produccion.codigo('3001').botonFijo).toBe(false);
    expect(replica.estado()).toMatchObject({ activa: true, pendientes: 0, problema: null });
    expect(produccion.auditoria.registradas[0]?.actividad.detalle).toEqual({ ajuste: 'DESDE_PRUEBAS', codigos: ['505'] });
  });

  it('quitar un botón y corregir nombre, precio y descripción también llegan', async () => {
    await ajustar.ejecutar({
      idVendedor: ID_VENDEDOR,
      idCatalogo: pruebas.catalogo.id,
      cambios: [{ idCodigo: pruebas.codigo('505').id, zona: null, recorte: null }],
    });
    await new CorregirCodigoCatalogoCasoUso(
      pruebas.catalogos,
      pruebas.codigos,
      pruebas.unidad,
      pruebas.auditoria,
      replica,
    ).ejecutar({
      idVendedor: ID_VENDEDOR,
      idCatalogo: pruebas.catalogo.id,
      idCodigo: pruebas.codigo('3001').id,
      cambios: { nombre: 'Ccori Rosé', precio: '8.50', precioNormal: '12.00', descripcion: 'Cont. 50 ml' },
    });
    await replica.enviarPendientes();
    expect(produccion.codigo('505').zona).toBeNull();
    expect(produccion.codigo('3001').aPublico()).toMatchObject({
      nombre: 'Ccori Rosé',
      precio: '8.50',
      precioNormal: '12.00',
      descripcion: 'Cont. 50 ml',
      corregido: true,
    });
  });

  it('sin internet guarda igual en Pruebas y lo envía después', async () => {
    conectado = false;
    await mover('505', 60);
    await replica.enviarPendientes();
    expect(pruebas.codigo('505').zona).toEqual(zona(60));
    expect(replica.estado()).toMatchObject({ pendientes: 1, problema: 'No hay conexión con producción; se reintenta solo.' });
    conectado = true;
    await replica.enviarPendientes();
    expect(produccion.codigo('505').zona).toEqual(zona(60));
    expect(replica.estado()).toMatchObject({ pendientes: 0, problema: null });
    replica.onApplicationShutdown();
  });

  it('si producción está leyendo el PDF espera, para que la lectura no pise el ajuste', async () => {
    await produccion.catalogos.actualizarPaginas(produccion.catalogo.conPaginas('PROCESANDO'));
    await mover('505', 60);
    await replica.enviarPendientes();
    expect(produccion.codigo('505').zona).toEqual(zona(1));
    expect(replica.estado().problema).toContain('leyendo el catálogo');
    await produccion.catalogos.actualizarPaginas(produccion.catalogo.conPaginas('LISTA', 148));
    await replica.enviarPendientes();
    expect(produccion.codigo('505').zona).toEqual(zona(60));
    replica.onApplicationShutdown();
  });

  it('al arrancar manda todos los ajustes; repetirlos no cambia nada', async () => {
    conectado = false;
    await mover('505', 60);
    await replica.enviarPendientes();
    conectado = true;
    await replica.enviarTodo();
    expect(envios).toBe(1);
    expect(produccion.codigo('505').zona).toEqual(zona(60));
    await replica.enviarTodo();
    expect(produccion.auditoria.registradas).toHaveLength(1);
    replica.onApplicationShutdown();
  });

  it('un catálogo que solo está en Pruebas no deja el aviso puesto; si se ajusta, sí avisa', async () => {
    produccion.catalogos.catalogos = [];
    await mover('505', 60);
    await replica.enviarPendientes();
    expect(replica.estado()).toMatchObject({ pendientes: 1, problema: 'En producción no está vigente este mismo PDF.' });
    await replica.enviarTodo();
    expect(replica.estado()).toMatchObject({ pendientes: 0, problema: null });
    replica.onApplicationShutdown();
  });

  it('la misma foto con las claves en otro orden (como las devuelve la base) no cuenta como cambio', async () => {
    const conMuestra = (e: ReturnType<typeof entorno>, muestra: ReturnType<typeof zona>) =>
      e.codigos.actualizar(e.codigo('505').conAspecto({ color: '#aa0000', muestra }));
    await conMuestra(pruebas, zona(5));
    await conMuestra(produccion, zona(5));
    produccion.codigos.codigos = produccion.codigos.codigos.map((c) =>
      c.codigo === '505' ? CodigoCatalogo.reconstituir({ ...c.aPublico(), muestra: { alto: 10, x: 5, ancho: 20, y: 40 } }) : c,
    );
    await replica.enviarTodo();
    expect(envios).toBe(1);
    expect(produccion.auditoria.registradas).toHaveLength(0);
  });

  it('rechaza un envío mal formado o con zonas fuera de la página', () => {
    const ajuste = { codigo: '505', pagina: 3, color: null, muestra: null, otras: [] };
    expect(validarReplica({ tamanioBytes: 1, ajustes: [ajuste] }).ajustes).toHaveLength(1);
    for (const malo of [
      null,
      { tamanioBytes: 1, ajustes: [] },
      { tamanioBytes: 1, ajustes: [ajuste, ajuste] },
      { tamanioBytes: 1, ajustes: [{ ...ajuste, boton: { zona: { x: 95, y: 0, ancho: 20, alto: 5 }, recorte: null } }] },
      { tamanioBytes: 1, ajustes: [{ ...ajuste, datos: { nombre: '', descripcion: null, precio: '1.00', precioNormal: null } }] },
    ]) {
      expect(() => validarReplica(malo)).toThrow(ErrorDominio);
    }
  });
});
