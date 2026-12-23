import { readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { PlanificadorLecturasEnMemoria } from '../src/modulos/catalogos/infraestructura/lectura/planificador-lecturas.en-memoria.js';
import {
  crearPdfSetCombinacionSintetico,
  crearPdfSinTextoSintetico,
  crearPdfYanbalSintetico,
} from '../src/modulos/catalogos/infraestructura/pdf/pdf-sintetico.prueba-spec.js';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e del índice de códigos del PDF para el pedido por encargo (D-91 a D-93; contrato
 * `catalogos`) contra `catalogostock_e2e_pruebas` (D-23). Los PDF son sintéticos, generados
 * en las pruebas (nunca un catálogo real de una marca). Datos ficticios.
 */

const RUTA = '/api/v1/catalogos';
const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Catalogo2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const CORREO_VENDEDOR = 'vendedor.codigos@ejemplo.test';
const CORREO_CLIENTE = 'cliente.codigos@ejemplo.test';
const RAIZ_ALMACENAMIENTO = resolve(process.env.RUTA_ALMACENAMIENTO ?? '');

interface CuerpoSesion {
  tokenAcceso: string;
  usuario: { id: string; rol: string };
}

interface CodigoVendedor {
  id: string;
  codigo: string;
  nombre: string;
  precio: string | null;
  precioNormal: string | null;
  pagina: number;
  advertencias: string[];
  corregido: boolean;
  combinacion: { grupo: string; parte: number } | null;
}

function conToken<T extends { set(c: string, v: string): T }>(solicitud: T, token: string): T {
  return solicitud.set('Authorization', `Bearer ${token}`);
}

describe('Índice de códigos del PDF (e2e): pedido por encargo, D-91', () => {
  let contexto: AppPruebas;
  let vendedor: CuerpoSesion;
  let cliente: CuerpoSesion;
  let yanbal: string;
  let avon: string;

  const http = () => request(contexto.app.getHttpServer());
  const comoVendedor = <T extends { set(c: string, v: string): T }>(s: T) =>
    conToken(s, vendedor.tokenAcceso);
  const comoCliente = <T extends { set(c: string, v: string): T }>(s: T) =>
    conToken(s, cliente.tokenAcceso);
  const lecturas = () => contexto.app.get(PlanificadorLecturasEnMemoria);

  const ingresar = (canal: 'cliente' | 'vendedor', correo: string, clave: string) =>
    http().post(`/api/v1/autenticacion/ingreso/${canal}`).send({ correo, clave });

  const crearMarca = async (nombre: string): Promise<string> =>
    (
      await comoVendedor(http().post('/api/v1/marcas'))
        .send({ nombre, color: '#2563EB' })
        .expect(201)
    ).body.id as string;

  /** Publica el PDF y espera a que termine su lectura en segundo plano. */
  async function publicarYLeer(marcaId: string, contenido: Buffer): Promise<string> {
    const respuesta = await comoVendedor(http().post(RUTA))
      .field('marcaId', marcaId)
      .field('nombre', 'Campaña 12 · 2026')
      .attach('archivo', contenido, { filename: 'catalogo.pdf', contentType: 'application/pdf' })
      .expect(201);
    const cuerpo = respuesta.body as { id: string; lectura: { estado: string } };
    expect(cuerpo.lectura).toEqual({ estado: 'PENDIENTE', codigos: 0, sinPrecio: 0 });
    await lecturas().esperarInactivo();
    return cuerpo.id;
  }

  const indice = async (sesion: CuerpoSesion, id: string) =>
    (
      await conToken(http().get(`${RUTA}/${id}/codigos`), sesion.tokenAcceso).expect(200)
    ).body as { catalogo: { estadoLectura: string }; elementos: CodigoVendedor[] };

  beforeAll(async () => {
    if (!RAIZ_ALMACENAMIENTO.startsWith(resolve(tmpdir()))) {
      throw new Error('RUTA_ALMACENAMIENTO de las pruebas debe ser temporal.');
    }
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await lecturas().esperarInactivo();
    await rm(RAIZ_ALMACENAMIENTO, { recursive: true, force: true });
    await contexto.limpiar();
    const resultado = await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      nombre: 'Vendedor de Prueba',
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
        declaraMayorEdad: true,
        aceptaPrivacidad: true,
        fechaNacimiento: '1992-03-15',
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    await contexto.verificarCorreo();
    vendedor = (await ingresar('vendedor', CORREO_VENDEDOR, CLAVE_VENDEDOR).expect(200))
      .body as CuerpoSesion;
    cliente = (await ingresar('cliente', CORREO_CLIENTE, CLAVE).expect(200)).body as CuerpoSesion;
    yanbal = await crearMarca('Yanbal');
    avon = await crearMarca('Avon');
  });

  afterAll(async () => {
    await lecturas().esperarInactivo();
    await contexto.cerrar();
  });

  it('al publicar, lee el PDF en segundo plano: lectura LISTA con sus conteos', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const lista = (
      (await comoVendedor(http().get(RUTA)).expect(200)).body as {
        elementos: { id: string; lectura: unknown }[];
      }
    ).elementos;
    expect(lista.find((c) => c.id === id)?.lectura).toEqual({
      estado: 'LISTA',
      codigos: 2,
      sinPrecio: 1,
    });
  });

  it('el Vendedor ve todo el índice; el Cliente solo lo que puede pedir, sin datos de revisión', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const delVendedor = await indice(vendedor, id);
    expect(delVendedor.catalogo.estadoLectura).toBe('LISTA');
    expect(delVendedor.elementos.map((c) => c.codigo).toSorted()).toEqual(['43873', '5054']);
    expect(delVendedor.elementos.find((c) => c.codigo === '43873')).toMatchObject({
      nombre: 'Crema Hidratante Mani',
      precio: '35.00',
      precioNormal: '44.00',
      corregido: false,
    });

    const delCliente = await indice(cliente, id);
    expect(delCliente.elementos).toEqual([
      {
        id: expect.any(String) as string,
        codigo: '43873',
        nombre: 'Crema Hidratante Mani',
        // D-153: el PDF sintético no trae tipo, contenido ni notas del aroma.
        descripcion: null,
        precio: '35.00',
        precioNormal: '44.00',
        pagina: 1,
        dosPorUno: false,
        combinacion: null,
        // D-119: dónde está impreso en la página, en %.
        zona: {
          x: expect.any(Number) as number,
          y: expect.any(Number) as number,
          ancho: expect.any(Number) as number,
          alto: expect.any(Number) as number,
        },
        // REV2: un producto sin tono no lleva color; el recorte de la foto se calcula al dibujar.
        color: null,
        recorte: expect.objectContaining({ ancho: expect.any(Number) as number }) as unknown,
        // D-138: el código aparece en una sola página.
        ubicaciones: [],
        // D-167: nadie movió su botón todavía.
        botonFijo: false,
        // D-172: solo los tonos llevan la foto de su muestra.
        muestra: null,
        // D-187: el Vendedor no subió una foto propia.
        foto: null,
      },
    ]);
    const zona = (delCliente.elementos[0] as unknown as { zona: { x: number; y: number; ancho: number; alto: number } }).zona;
    expect(zona.ancho).toBeGreaterThan(0);
    expect(zona.alto).toBeGreaterThan(0);
    expect(zona.x + zona.ancho).toBeLessThanOrEqual(100);
    expect(zona.y + zona.alto).toBeLessThanOrEqual(100);
  });

  it('D-111: las partes de un SET de combinación llegan con su grupo, su parte y el precio del SET', async () => {
    const id = await publicarYLeer(yanbal, crearPdfSetCombinacionSintetico());
    const delVendedor = await indice(vendedor, id);
    expect(
      delVendedor.elementos
        .map((c) => [c.codigo, c.precio, c.precioNormal, c.combinacion])
        .toSorted(([a], [b]) => String(a).localeCompare(String(b))),
    ).toEqual([
      ['4683', '19.50', '39.00', { grupo: 'p1-1', parte: 1 }],
      ['5104', '19.50', '39.00', { grupo: 'p1-1', parte: 2 }],
    ]);
    expect(delVendedor.elementos.every((c) => c.advertencias.includes('SET_COMBINACION'))).toBe(true);

    // La corrección del Vendedor no rompe el SET.
    const delineador = delVendedor.elementos.find((c) => c.codigo === '5104');
    await comoVendedor(http().patch(`${RUTA}/${id}/codigos/${delineador?.id}`))
      .send({ nombre: 'Delineador Plumón Tattoo' })
      .expect(200);

    const encontrado = await comoCliente(http().get(`${RUTA}/codigos/buscar`))
      .query({ marcaId: yanbal, codigo: '5104' })
      .expect(200);
    expect(encontrado.body).toMatchObject({
      nombre: 'Delineador Plumón Tattoo',
      precio: '19.50',
      dosPorUno: false,
      combinacion: { grupo: 'p1-1', parte: 2 },
    });
  });

  it('buscar verifica el código en el catálogo vigente y devuelve nombre y precio oficiales (RN-07)', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const encontrado = await comoCliente(http().get(`${RUTA}/codigos/buscar`))
      .query({ marcaId: yanbal, codigo: ' 43873 ' })
      .expect(200);
    expect(encontrado.body).toMatchObject({
      codigo: '43873',
      nombre: 'Crema Hidratante Mani',
      precio: '35.00',
      precioNormal: '44.00',
      catalogo: { id, marcaId: yanbal },
    });

    for (const consulta of [
      { marcaId: yanbal, codigo: '99999' },
      { marcaId: avon, codigo: '43873' },
      // Sin precio en el PDF: no se puede pedir hasta que el Vendedor lo complete.
      { marcaId: yanbal, codigo: '5054' },
    ]) {
      const respuesta = await comoCliente(http().get(`${RUTA}/codigos/buscar`))
        .query(consulta)
        .expect(404);
      expect(respuesta.body).toMatchObject({ codigo: 'CODIGO_NO_ENCONTRADO' });
    }
    await comoCliente(http().get(`${RUTA}/codigos/buscar`))
      .query({ marcaId: yanbal, codigo: 'CÓD. 43873' })
      .expect(400);
    await http().get(`${RUTA}/codigos/buscar`).query({ marcaId: yanbal, codigo: '43873' }).expect(401);
  });

  it('el Vendedor corrige un precio: se puede pedir y queda CODIGO_CATALOGO_CORREGIDO en la bitácora', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const esmalte = (await indice(vendedor, id)).elementos.find((c) => c.codigo === '5054');
    expect(esmalte?.precio).toBeNull();

    await comoCliente(http().patch(`${RUTA}/${id}/codigos/${esmalte?.id}`))
      .send({ precio: '4.90' })
      .expect(403);
    await comoVendedor(http().patch(`${RUTA}/${id}/codigos/${esmalte?.id}`))
      .send({ precio: 4.9 })
      .expect(400);
    await comoVendedor(http().patch(`${RUTA}/${id}/codigos/${esmalte?.id}`))
      .send({ precio: '4.90', otro: 'x' })
      .expect(400);

    const corregido = await comoVendedor(http().patch(`${RUTA}/${id}/codigos/${esmalte?.id}`))
      .send({ nombre: 'Esmalte Color Rosa Pastel', precio: '4.90' })
      .expect(200);
    expect(corregido.body).toMatchObject({
      codigo: '5054',
      nombre: 'Esmalte Color Rosa Pastel',
      precio: '4.90',
      advertencias: [],
      corregido: true,
    });
    await comoCliente(http().get(`${RUTA}/codigos/buscar`))
      .query({ marcaId: yanbal, codigo: '5054' })
      .expect(200);

    const registros = await contexto.fuente.query<{ accion: string; detalle: Record<string, unknown> }[]>(
      `SELECT accion, detalle FROM auditoria WHERE accion = 'CODIGO_CATALOGO_CORREGIDO'`,
    );
    expect(registros).toEqual([
      {
        accion: 'CODIGO_CATALOGO_CORREGIDO',
        detalle: expect.objectContaining({
          codigo: '5054',
          precioAnterior: null,
          precioNuevo: '4.90',
        }) as Record<string, unknown>,
      },
    ]);
  });

  it('D-174: recibe los ajustes de Pruebas solo con la clave, los guarda y repetirlos no cambia nada', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const [primero] = (await indice(vendedor, id)).elementos as unknown as { codigo: string; pagina: number }[];
    const [{ tamanio_bytes: tamanioBytes }] = await contexto.fuente.query<{ tamanio_bytes: number }[]>(
      'SELECT tamanio_bytes FROM catalogos',
    );
    const zona = { x: 60, y: 30, ancho: 20, alto: 10 };
    const cuerpo = {
      tamanioBytes: Number(tamanioBytes),
      ajustes: [
        {
          codigo: primero?.codigo,
          pagina: primero?.pagina,
          color: null,
          muestra: null,
          otras: [],
          boton: { zona, recorte: zona },
          datos: { nombre: 'Nombre de Pruebas', descripcion: null, precio: '7.50', precioNormal: null },
        },
      ],
    };
    const enviar = (clave?: string) => {
      const solicitud = http().post(`${RUTA}/replica`);
      return (clave === undefined ? solicitud : solicitud.set('X-Clave-Replica', clave)).send(cuerpo);
    };
    await enviar().expect(401);
    await enviar('otra').expect(401);
    const clave = process.env['REPLICA_CLAVE'] ?? '';
    expect((await enviar(clave).expect(200)).body).toEqual({ cambiados: 1, noEncontrados: [], sinFoto: [] });
    expect((await enviar(clave).expect(200)).body).toEqual({ cambiados: 0, noEncontrados: [], sinFoto: [] });
    expect((await indice(vendedor, id)).elementos.find((c) => c.codigo === primero?.codigo)).toMatchObject({
      nombre: 'Nombre de Pruebas',
      precio: '7.50',
      zona,
      recorte: zona,
      botonFijo: true,
      corregido: true,
    });
    // El estado del envío es del Vendedor; esta API no envía a ninguna otra.
    await comoCliente(http().get(`${RUTA}/replica`)).expect(403);
    expect((await comoVendedor(http().get(`${RUTA}/replica`)).expect(200)).body).toMatchObject({ activa: false, pendientes: 0 });
  });

  it('D-119, parte F: el Vendedor mueve o quita botones de la revista; queda en la bitácora', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const elementos = (await indice(vendedor, id)).elementos;
    const [primero, segundo] = elementos;
    const zona = { x: 10.5, y: 20, ancho: 15, alto: 4 };

    await comoCliente(http().patch(`${RUTA}/${id}/zonas`))
      .send({ cambios: [{ idCodigo: primero?.id, zona }] })
      .expect(403);
    await comoVendedor(http().patch(`${RUTA}/${id}/zonas`))
      .send({ cambios: [{ idCodigo: primero?.id, zona: { ...zona, x: 95 } }] })
      .expect(400);
    await comoVendedor(http().patch(`${RUTA}/${id}/zonas`)).send({ cambios: [] }).expect(400);

    const respuesta = await comoVendedor(http().patch(`${RUTA}/${id}/zonas`))
      .send({
        cambios: [
          { idCodigo: primero?.id, zona },
          { idCodigo: segundo?.id, zona: null },
        ],
      })
      .expect(200);
    expect((respuesta.body as { elementos: { zona: unknown; corregido: boolean }[] }).elementos).toEqual([
      // D-167: mover o quitar el botón lo deja fijo.
      expect.objectContaining({ zona, corregido: false, botonFijo: true }),
      expect.objectContaining({ zona: null, corregido: false, botonFijo: true }),
    ]);
    const despues = (await indice(vendedor, id)).elementos as unknown as { id: string; zona: unknown }[];
    expect(despues.find((c) => c.id === primero?.id)?.zona).toEqual(zona);
    expect(despues.find((c) => c.id === segundo?.id)?.zona).toBeNull();

    const registros = await contexto.fuente.query<{ detalle: Record<string, unknown> }[]>(
      `SELECT detalle FROM auditoria WHERE accion = 'CODIGO_CATALOGO_CORREGIDO'`,
    );
    expect(registros).toEqual([
      {
        detalle: expect.objectContaining({
          ajuste: 'ZONA',
          zonasNuevas: ['10.5,20,15,4', 'sin zona'],
        }) as Record<string, unknown>,
      },
    ]);
  });

  it('REV2 (D-130, D-131): al dibujar las páginas cada código queda con recorte; el Vendedor corrige el color', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const elementos = (await indice(vendedor, id)).elementos as unknown as {
      id: string;
      zona: unknown;
      color: string | null;
      recorte: { x: number; y: number; ancho: number; alto: number } | null;
    }[];
    const conZona = elementos.filter((c) => c.zona !== null);
    expect(conZona.length).toBeGreaterThan(0);
    for (const c of conZona) {
      expect(c.recorte).not.toBeNull();
      expect((c.recorte?.x ?? 0) + (c.recorte?.ancho ?? 0)).toBeLessThanOrEqual(100.01);
    }
    const [primero] = conZona;
    const respuesta = await comoVendedor(http().patch(`${RUTA}/${id}/zonas`))
      .send({ cambios: [{ idCodigo: primero?.id, color: '#C0392B' }] })
      .expect(200);
    expect((respuesta.body as { elementos: { color: string }[] }).elementos[0]?.color).toBe('#c0392b');
    await comoVendedor(http().patch(`${RUTA}/${id}/zonas`))
      .send({ cambios: [{ idCodigo: primero?.id, color: 'rojo' }] })
      .expect(400);
    // El Cliente también recibe color y recorte en el índice (para la ficha de la revista).
    const delCliente = (await comoCliente(http().get(`${RUTA}/${id}/codigos`)).expect(200)).body as {
      elementos: { id: string; color: string | null; recorte: unknown }[];
    };
    expect(delCliente.elementos.find((c) => c.id === primero?.id)?.color).toBe('#c0392b');
  });

  it('D-119: dibuja las páginas en WebP después de leer y las entrega con sesión y las reglas del PDF', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    const lista = (await comoCliente(http().get(RUTA)).expect(200)).body as {
      elementos: { id: string; paginas: { estado: string; total: number | null; url: string } }[];
    };
    const paginas = lista.elementos.find((c) => c.id === id)?.paginas;
    expect(paginas?.estado).toBe('LISTA');
    const total = paginas?.total ?? 0;
    expect(total).toBeGreaterThan(0);

    const indicePaginas = (await comoCliente(http().get(`${RUTA}/${id}/paginas`)).expect(200)).body as {
      estado: string;
      total: number;
      paginas: { numero: number; url: string; urlMiniatura: string }[];
    };
    expect(indicePaginas.paginas[0]).toEqual({
      numero: 1,
      url: `${RUTA}/${id}/paginas/1`,
      urlMiniatura: `${RUTA}/${id}/paginas/1?tamanio=miniatura`,
    });
    expect(indicePaginas.paginas).toHaveLength(total);

    const grande = await comoCliente(http().get(`${RUTA}/${id}/paginas/1`)).buffer(true).expect(200);
    expect(grande.headers['content-type']).toBe('image/webp');
    expect(grande.headers['cache-control']).toBe('private, max-age=604800, immutable');
    expect(grande.headers['x-content-type-options']).toBe('nosniff');
    const bytes = Buffer.from(grande.body as Buffer);
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
    const mini = await comoCliente(http().get(`${RUTA}/${id}/paginas/1?tamanio=miniatura`)).buffer(true).expect(200);
    expect(Buffer.from(mini.body as Buffer).length).toBeLessThan(bytes.length);

    await comoVendedor(http().get(`${RUTA}/${id}/paginas/1`)).expect(200);
    await comoCliente(http().get(`${RUTA}/${id}/paginas/${total + 1}`)).expect(404);
    await comoCliente(http().get(`${RUTA}/${id}/paginas/0`)).expect(400);
    await comoCliente(http().get(`${RUTA}/${id}/paginas/1?tamanio=enorme`)).expect(400);
    await http().get(`${RUTA}/${id}/paginas/1`).expect(401);

    // Al eliminar el catálogo se borran también sus páginas.
    await comoVendedor(http().delete(`${RUTA}/${id}`)).expect(204);
    // Las páginas se borran en segundo plano después de responder (B-132).
    await expect
      .poll(() => readdir(join(RAIZ_ALMACENAMIENTO, 'catalogos', 'paginas')), { timeout: 5000 })
      .toEqual([]);
  });

  it('un PDF sin texto queda con la lectura FALLIDA y sin índice', async () => {
    const id = await publicarYLeer(yanbal, crearPdfSinTextoSintetico());
    const respuesta = await indice(vendedor, id);
    expect(respuesta.catalogo.estadoLectura).toBe('FALLIDA');
    expect(respuesta.elementos).toEqual([]);
  });

  it('al publicar la campaña nueva, la anterior archivada ya no vale para buscar', async () => {
    await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    await publicarYLeer(yanbal, crearPdfSinTextoSintetico());
    await comoCliente(http().get(`${RUTA}/codigos/buscar`))
      .query({ marcaId: yanbal, codigo: '43873' })
      .expect(404);
  });

  it('eliminar el catálogo borra su índice (cascada)', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    await comoVendedor(http().delete(`${RUTA}/${id}`)).expect(204);
    const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
      `SELECT count(*) AS total FROM catalogo_codigos`,
    );
    expect(Number(total)).toBe(0);
  });

  it('al arrancar retoma los catálogos que quedaron sin leer', async () => {
    const id = await publicarYLeer(yanbal, crearPdfYanbalSintetico());
    await contexto.fuente.query(`DELETE FROM catalogo_codigos`);
    await contexto.fuente.query(`UPDATE catalogos SET estado_lectura = 'PROCESANDO'`);
    await lecturas().retomarPendientes();
    await lecturas().esperarInactivo();
    expect((await indice(vendedor, id)).elementos).toHaveLength(2);
  });
});
