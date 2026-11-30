import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import request from 'supertest';
import {
  crearPdfLeonisaSintetico,
  crearPdfYanbalConFotosSintetico,
} from '../src/modulos/importacion/infraestructura/pdf/pdf-sintetico.prueba-spec.js';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e de las fotos propuestas (D-64, modifica D-55; contrato
 * `productos-importacion`, «Fotos propuestas») contra `catalogostock_pruebas`
 * (D-23). El PDF es sintético (una imagen JPEG de fondo con figuras de color
 * junto a cada ficha): ninguna foto real de la marca. Los recortes corren en
 * segundo plano; cada prueba espera a que terminen antes de limpiar.
 */

const RUTA = '/api/v1/productos/importaciones';
const RUTA_PRODUCTOS = '/api/v1/productos';
const RUTA_FOTOS = '/api/v1/importaciones/fotos';
const VERSION_AVISO = '2026-11-1';
const CLAVE = 'Catalogo2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const CORREO_VENDEDOR = 'vendedor.fotos@ejemplo.test';
const CORREO_CLIENTE = 'cliente.fotos@ejemplo.test';
const RAIZ_ALMACENAMIENTO = resolve(process.env.RUTA_ALMACENAMIENTO ?? '');
const CARPETA_FOTOS = join(RAIZ_ALMACENAMIENTO, 'importaciones');
const UUID_INEXISTENTE = '0f8fad5b-d9cb-469f-a165-70867728950e';

interface CuerpoSesion {
  tokenAcceso: string;
}

interface CuerpoImportacion {
  id: string;
  estado: string;
  estadoFotos: 'PROCESANDO' | 'LISTA' | 'FALLIDA' | null;
  fotosPropuestas: number | null;
}

interface CuerpoBorrador {
  id: string;
  codigo: string | null;
  estado: string;
  idProducto: string | null;
  foto: { url: string; heredada: boolean } | null;
}

interface CuerpoAprobacion {
  resultados: Array<{ id: string; estado?: string; idProducto?: string; accion?: string; error?: string }>;
  fotosAsignadas: number;
}

interface CuerpoProducto {
  id: string;
  imagenes: Array<{ id: string; url: string }>;
}

function conToken<T extends { set(c: string, v: string): T }>(solicitud: T, token: string): T {
  return solicitud.set('Authorization', `Bearer ${token}`);
}

const nombreDeUrl = (url: string) => url.slice(url.lastIndexOf('/') + 1);

describe('D-64 (e2e): fotos propuestas recortadas del PDF de la importación', () => {
  let contexto: AppPruebas;
  let vendedor: CuerpoSesion;
  let cliente: CuerpoSesion;
  let marcaId: string;

  const http = () => request(contexto.app.getHttpServer());
  const comoVendedor = <T extends { set(c: string, v: string): T }>(s: T) =>
    conToken(s, vendedor.tokenAcceso);
  const comoCliente = <T extends { set(c: string, v: string): T }>(s: T) =>
    conToken(s, cliente.tokenAcceso);

  const subir = (contenido: Buffer) =>
    comoVendedor(http().post(RUTA))
      .field('marcaId', marcaId)
      .attach('archivo', contenido, { filename: 'catalogo.pdf', contentType: 'application/pdf' });

  const recortar = (idImportacion: string, contenido: Buffer) =>
    comoVendedor(http().post(`${RUTA}/${idImportacion}/fotos`)).attach('archivo', contenido, {
      filename: 'catalogo.pdf',
      contentType: 'application/pdf',
    });

  const importar = async (contenido: Buffer): Promise<CuerpoImportacion> =>
    (await subir(contenido).expect(201)).body as CuerpoImportacion;

  const obtener = async (id: string): Promise<CuerpoImportacion> =>
    (await comoVendedor(http().get(`${RUTA}/${id}`)).expect(200)).body as CuerpoImportacion;

  /** Como el panel: consulta la importación hasta que el recorte termina (máximo 15 s). */
  async function esperarFotos(id: string): Promise<CuerpoImportacion> {
    const limite = Date.now() + 15_000;
    for (;;) {
      const importacion = await obtener(id);
      if (importacion.estadoFotos !== 'PROCESANDO') {
        return importacion;
      }
      if (Date.now() > limite) {
        throw new Error('El recorte de fotos no terminó a tiempo.');
      }
      await new Promise((resolver) => setTimeout(resolver, 100));
    }
  }

  const borradores = async (id: string, estado = 'PENDIENTE'): Promise<CuerpoBorrador[]> =>
    (
      await comoVendedor(http().get(`${RUTA}/${id}/borradores?tamanio=100&estado=${estado}`)).expect(200)
    ).body.elementos as CuerpoBorrador[];

  const porCodigo = async (id: string, codigo: string, estado = 'PENDIENTE') => {
    const encontrado = (await borradores(id, estado)).find((b) => b.codigo === codigo);
    if (encontrado === undefined) {
      throw new Error(`No hay borrador ${codigo}`);
    }
    return encontrado;
  };

  const aprobar = async (ids: string[]): Promise<CuerpoAprobacion> =>
    (await comoVendedor(http().post(`${RUTA}/borradores/aprobar`)).send({ ids }).expect(200))
      .body as CuerpoAprobacion;

  const producto = async (id: string): Promise<CuerpoProducto> =>
    (await comoVendedor(http().get(`${RUTA_PRODUCTOS}/${id}`)).expect(200)).body as CuerpoProducto;

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.limpiar();
    const resultado = await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      nombre: 'Vendedor de Fotos',
      correo: CORREO_VENDEDOR,
      telefono: '0987654321',
      clave: CLAVE_VENDEDOR,
    });
    if (!resultado.creado) {
      throw new Error('No se creó el Vendedor de prueba');
    }
    await http()
      .post('/api/v1/usuarios/registro')
      .send({
        nombre: 'Lucía Mendoza',
        correo: CORREO_CLIENTE,
        telefono: '0991234567',
        clave: CLAVE,
        aceptaPrivacidad: true,
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    vendedor = (
      await http()
        .post('/api/v1/autenticacion/ingreso/vendedor')
        .send({ correo: CORREO_VENDEDOR, clave: CLAVE_VENDEDOR })
        .expect(200)
    ).body as CuerpoSesion;
    cliente = (
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO_CLIENTE, clave: CLAVE })
        .expect(200)
    ).body as CuerpoSesion;
    marcaId = (
      await comoVendedor(http().post('/api/v1/marcas'))
        .send({ nombre: 'Yanbal', color: '#2563EB' })
        .expect(201)
    ).body.id as string;
  });

  afterEach(async () => {
    await contexto.esperarFotos();
  });

  afterAll(async () => {
    await contexto?.cerrar();
    rmSync(RAIZ_ALMACENAMIENTO, { recursive: true, force: true });
  });

  it('importar recorta en segundo plano: PROCESANDO → LISTA, cada borrador con su foto (el tono hereda con aviso) y la foto es pública, JPEG y cacheable', async () => {
    const creada = await importar(crearPdfYanbalConFotosSintetico());
    expect(creada).toMatchObject({ estadoFotos: 'PROCESANDO', fotosPropuestas: null });

    const lista = await esperarFotos(creada.id);
    expect(lista).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 4 });

    const todos = await borradores(creada.id);
    expect(todos.map((b) => [b.codigo, b.foto?.heredada])).toEqual([
      ['43873', false],
      ['11111', false],
      ['6232', false],
      ['6233', true],
    ]);
    const urls = todos.map((b) => b.foto?.url ?? '');
    expect(new Set(urls).size).toBe(4);
    for (const url of urls) {
      expect(url).toMatch(/^\/api\/v1\/importaciones\/fotos\/[0-9a-f-]{36}\.jpg$/);
      expect(existsSync(join(CARPETA_FOTOS, nombreDeUrl(url)))).toBe(true);
    }

    // Pública: sin token (D-46, D-64), como las imágenes de los productos.
    const foto = await http().get(urls[0]).expect(200);
    expect(foto.headers['content-type']).toBe('image/jpeg');
    expect(foto.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(foto.headers['x-content-type-options']).toBe('nosniff');
    expect(foto.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect([...(foto.body as Buffer).subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);

    await http().get(`${RUTA_FOTOS}/${UUID_INEXISTENTE}.jpg`).expect(404);
    await http().get(`${RUTA_FOTOS}/no-es-uuid.jpg`).expect(404);
    await http().get(`${RUTA_FOTOS}/${UUID_INEXISTENTE}.png`).expect(404);
  });

  it('aprobar pasa la foto al producto nuevo (exactamente 1 imagen); un borrador de otro catálogo para ese producto ya no agrega otra', async () => {
    const primera = await importar(crearPdfYanbalConFotosSintetico());
    await esperarFotos(primera.id);
    const crema = await porCodigo(primera.id, '43873');

    const aprobacion = await aprobar([crema.id]);
    expect(aprobacion).toMatchObject({
      resultados: [{ id: crema.id, estado: 'APROBADO', accion: 'CREADO' }],
      fotosAsignadas: 1,
    });
    const idProducto = aprobacion.resultados[0].idProducto as string;
    const conFoto = await producto(idProducto);
    expect(conFoto.imagenes).toHaveLength(1);
    // Procesada como cualquier imagen (D-62): es una imagen del producto, no la propuesta.
    expect(conFoto.imagenes[0].url).toMatch(/^\/api\/v1\/imagenes\/[0-9a-f-]{36}\.jpg$/);
    await http().get(conFoto.imagenes[0].url).expect(200);

    // El catálogo del mes siguiente (otra huella) trae el mismo código con su foto.
    const segunda = await importar(crearPdfYanbalConFotosSintetico(1));
    await esperarFotos(segunda.id);
    const otraCrema = await porCodigo(segunda.id, '43873');
    expect(otraCrema.foto).not.toBeNull();
    const otra = await aprobar([otraCrema.id]);
    expect(otra).toMatchObject({
      resultados: [{ estado: 'APROBADO', idProducto, accion: 'SIN_CAMBIO' }],
      fotosAsignadas: 0,
    });
    expect((await producto(idProducto)).imagenes).toHaveLength(1);
  });

  it('POST …/fotos: otro PDF → 422 PDF_DISTINTO; el mismo → 202 y reemplaza la propuesta (borra los archivos viejos); en curso → 409; de otro Vendedor → 404', async () => {
    const pdf = crearPdfYanbalConFotosSintetico();
    const importacion = await importar(pdf);
    await esperarFotos(importacion.id);
    const anteriores = (await borradores(importacion.id)).map((b) => nombreDeUrl(b.foto?.url ?? ''));

    const distinto = await recortar(importacion.id, crearPdfYanbalConFotosSintetico(2)).expect(422);
    expect(distinto.body).toMatchObject({
      codigo: 'PDF_DISTINTO',
      mensaje: 'El PDF no es el mismo de esta importación.',
    });

    const aceptada = await recortar(importacion.id, pdf).expect(202);
    expect(aceptada.body).toMatchObject({ id: importacion.id, estadoFotos: 'PROCESANDO', fotosPropuestas: null });
    expect(await esperarFotos(importacion.id)).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 4 });
    const nuevas = (await borradores(importacion.id)).map((b) => nombreDeUrl(b.foto?.url ?? ''));
    expect(nuevas.some((nombre) => anteriores.includes(nombre))).toBe(false);
    for (const nombre of anteriores) {
      expect(existsSync(join(CARPETA_FOTOS, nombre))).toBe(false);
    }

    await contexto.fuente.query(
      `UPDATE importaciones_producto SET estado_fotos = 'PROCESANDO' WHERE id = $1`,
      [importacion.id],
    );
    expect((await recortar(importacion.id, pdf).expect(409)).body).toMatchObject({
      codigo: 'FOTOS_EN_PROCESO',
    });

    await contexto.fuente.query(
      `UPDATE importaciones_producto
         SET estado_fotos = 'LISTA',
             id_vendedor = (SELECT id FROM usuarios WHERE correo = $2)
       WHERE id = $1`,
      [importacion.id, CORREO_CLIENTE],
    );
    expect((await recortar(importacion.id, pdf).expect(404)).body).toMatchObject({
      codigo: 'NO_ENCONTRADO',
    });
  });

  it('Leonisa: sin fotos (estadoFotos null) y POST …/fotos → 422 SIN_FOTOS_PARA_PERFIL', async () => {
    const pdf = crearPdfLeonisaSintetico();
    const importacion = await importar(pdf);
    expect(importacion).toMatchObject({ estadoFotos: null, fotosPropuestas: null });
    expect((await borradores(importacion.id)).every((b) => b.foto === null)).toBe(true);

    expect((await recortar(importacion.id, pdf).expect(422)).body).toMatchObject({
      codigo: 'SIN_FOTOS_PARA_PERFIL',
    });
    expect((await obtener(importacion.id)).estadoFotos).toBeNull();
  });

  it('POST …/fotos/asignar: da la foto a los productos aprobados que se quedaron sin imagen; repetirlo no agrega nada', async () => {
    const importacion = await importar(crearPdfYanbalConFotosSintetico());
    await esperarFotos(importacion.id);
    const crema = await porCodigo(importacion.id, '43873');
    const perfume = await porCodigo(importacion.id, '11111');
    const { resultados, fotosAsignadas } = await aprobar([crema.id, perfume.id]);
    expect(fotosAsignadas).toBe(2);
    const idCrema = resultados[0].idProducto as string;
    const [imagen] = (await producto(idCrema)).imagenes;
    await comoVendedor(http().delete(`${RUTA_PRODUCTOS}/${idCrema}/imagenes/${imagen.id}`)).expect(204);

    const asignacion = await comoVendedor(http().post(`${RUTA}/${importacion.id}/fotos/asignar`)).expect(200);
    expect(asignacion.body).toEqual({ asignadas: 1, omitidas: 1 });
    expect((await producto(idCrema)).imagenes).toHaveLength(1);

    const otra = await comoVendedor(http().post(`${RUTA}/${importacion.id}/fotos/asignar`)).expect(200);
    expect(otra.body).toEqual({ asignadas: 0, omitidas: 2 });
  });

  it('PATCH quitarFoto: quita la propuesta y borra su archivo; solo admite true y solo en un pendiente', async () => {
    const importacion = await importar(crearPdfYanbalConFotosSintetico());
    await esperarFotos(importacion.id);
    const coral = await porCodigo(importacion.id, '6233');
    const url = coral.foto?.url ?? '';

    const editado = await comoVendedor(http().patch(`${RUTA}/borradores/${coral.id}`))
      .send({ quitarFoto: true })
      .expect(200);
    expect(editado.body).toMatchObject({ id: coral.id, foto: null });
    expect(existsSync(join(CARPETA_FOTOS, nombreDeUrl(url)))).toBe(false);
    await http().get(url).expect(404);
    // La foto del tono era una copia: la de su ficha sigue.
    const rosa = await porCodigo(importacion.id, '6232');
    await http().get(rosa.foto?.url ?? '').expect(200);

    const invalido = await comoVendedor(http().patch(`${RUTA}/borradores/${rosa.id}`))
      .send({ quitarFoto: false })
      .expect(400);
    expect(invalido.body.codigo).toBe('DATOS_INVALIDOS');

    const crema = await porCodigo(importacion.id, '43873');
    await aprobar([crema.id]);
    const noEditable = await comoVendedor(http().patch(`${RUTA}/borradores/${crema.id}`))
      .send({ quitarFoto: true })
      .expect(422);
    expect(noEditable.body.codigo).toBe('BORRADOR_NO_EDITABLE');
  });

  it('DELETE de la importación borra los archivos de sus fotos (no las imágenes ya dadas a los productos)', async () => {
    const importacion = await importar(crearPdfYanbalConFotosSintetico());
    await esperarFotos(importacion.id);
    const crema = await porCodigo(importacion.id, '43873');
    const { resultados } = await aprobar([crema.id]);
    const archivos = [
      ...(await borradores(importacion.id)),
      ...(await borradores(importacion.id, 'APROBADO')),
    ].map((b) => nombreDeUrl(b.foto?.url ?? ''));
    expect(archivos).toHaveLength(4);

    await comoVendedor(http().delete(`${RUTA}/${importacion.id}`)).expect(204);

    for (const nombre of archivos) {
      expect(existsSync(join(CARPETA_FOTOS, nombre))).toBe(false);
      await http().get(`${RUTA_FOTOS}/${nombre}`).expect(404);
    }
    const [imagen] = (await producto(resultados[0].idProducto as string)).imagenes;
    await http().get(imagen.url).expect(200);
  });

  it('CA-02: el Cliente recibe 403 en las rutas nuevas del Vendedor', async () => {
    const importacion = await importar(crearPdfYanbalConFotosSintetico());
    await comoCliente(http().post(`${RUTA}/${importacion.id}/fotos`))
      .attach('archivo', crearPdfYanbalConFotosSintetico(), { filename: 'c.pdf', contentType: 'application/pdf' })
      .expect(403);
    await comoCliente(http().post(`${RUTA}/${importacion.id}/fotos/asignar`)).expect(403);
  });
});
