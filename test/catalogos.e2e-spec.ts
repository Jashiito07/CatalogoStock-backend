import { readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e de los catálogos en PDF (RF-CAT-01, D-65; contrato `catalogos`) contra
 * `catalogostock_e2e_pruebas` (D-23). Los PDF son sintéticos y mínimos, generados
 * aquí (nunca un catálogo real de una marca). Datos ficticios.
 */

const RUTA = '/api/v1/catalogos';
const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Catalogo2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const CORREO_VENDEDOR = 'vendedor.catalogos@ejemplo.test';
const CORREO_SEGUNDO = 'segundo.catalogos@ejemplo.test';
const CORREO_CLIENTE = 'maria.zambrano@ejemplo.test';
const ID_SEGUNDO = '00000000-0000-4000-8000-0000000000ab';
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000999';
const RAIZ_ALMACENAMIENTO = resolve(process.env.RUTA_ALMACENAMIENTO ?? '');
const CARPETA_CATALOGOS = join(RAIZ_ALMACENAMIENTO, 'catalogos');
const SESENTA_MB = 60 * 1024 * 1024;

const NO_AUTORIZADO = {
  codigo: 'NO_AUTORIZADO',
  mensaje: 'No tiene permiso para realizar esta acción.',
  detalles: {},
};

interface CuerpoSesion {
  tokenAcceso: string;
  usuario: { id: string; rol: string };
}

interface CuerpoCatalogo {
  id: string;
  nombre: string;
  marca: { id: string; nombre: string; color: string; textoSobreColor: string };
  tamanioBytes: number;
  estado: 'VIGENTE' | 'ARCHIVADO';
  lectura: { estado: string; codigos: number; sinPrecio: number };
  urlArchivo: string;
  creadoEn: string;
  archivadoEn: string | null;
}

interface FilaAuditoria {
  accion: string;
  id_usuario: string | null;
  entidad: string | null;
  id_entidad: string | null;
  detalle: Record<string, unknown>;
}

/** PDF sintético mínimo (solo la firma y un cuerpo de relleno). */
function pdf(texto = 'Campaña de prueba', relleno = 0): Buffer {
  return Buffer.concat([
    Buffer.from(`%PDF-1.4\n% ${texto}\n`, 'utf8'),
    Buffer.alloc(relleno, 0x20),
    Buffer.from('\n%%EOF\n', 'utf8'),
  ]);
}

async function archivosEnDisco(): Promise<string[]> {
  try {
    // Solo los PDF: las páginas de la revista (D-119) van en la subcarpeta `paginas/`.
    return (await readdir(CARPETA_CATALOGOS)).filter((nombre) => nombre.endsWith('.pdf')).toSorted();
  } catch {
    return [];
  }
}

function conToken<T extends { set(c: string, v: string): T }>(
  solicitud: T,
  token: string,
): T {
  return solicitud.set('Authorization', `Bearer ${token}`);
}

describe('Catálogos en PDF (e2e): RF-CAT-01, D-65', () => {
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

  const ingresar = (
    canal: 'cliente' | 'vendedor',
    correo: string,
    clave: string,
  ) =>
    http()
      .post(`/api/v1/autenticacion/ingreso/${canal}`)
      .send({ correo, clave });

  const crearMarca = async (nombre: string): Promise<string> =>
    (
      await comoVendedor(http().post('/api/v1/marcas'))
        .send({ nombre, color: '#2563EB' })
        .expect(201)
    ).body.id as string;

  const publicar = (
    sesion: CuerpoSesion,
    marcaId: string,
    nombre: string,
    contenido: Buffer = pdf(nombre),
  ) =>
    conToken(http().post(RUTA), sesion.tokenAcceso)
      .field('marcaId', marcaId)
      .field('nombre', nombre)
      .attach('archivo', contenido, {
        filename: 'catalogo.pdf',
        contentType: 'application/pdf',
      });

  const publicarOk = async (
    marcaId: string,
    nombre: string,
    contenido?: Buffer,
  ): Promise<CuerpoCatalogo> =>
    (await publicar(vendedor, marcaId, nombre, contenido).expect(201))
      .body as CuerpoCatalogo;

  const listar = async (sesion: CuerpoSesion): Promise<CuerpoCatalogo[]> =>
    (
      (await conToken(http().get(RUTA), sesion.tokenAcceso).expect(200))
        .body as { elementos: CuerpoCatalogo[] }
    ).elementos;

  const descargar = (sesion: CuerpoSesion, id: string) =>
    conToken(http().get(`${RUTA}/${id}/archivo`), sesion.tokenAcceso)
      .buffer(true)
      .parse((respuesta, listo) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      });

  async function filas(): Promise<{ id: string; estado: string; ruta_archivo: string }[]> {
    return contexto.fuente.query(
      `SELECT id, estado, ruta_archivo FROM catalogos ORDER BY creado_en, id`,
    );
  }

  async function auditoria(accion: string): Promise<FilaAuditoria[]> {
    return contexto.fuente.query<FilaAuditoria[]>(
      `SELECT accion, id_usuario, entidad, id_entidad, detalle FROM auditoria
       WHERE accion = $1 ORDER BY fecha, id`,
      [accion],
    );
  }

  beforeAll(async () => {
    // Defensa: las pruebas solo pueden escribir bajo la carpeta temporal.
    if (!RAIZ_ALMACENAMIENTO.startsWith(resolve(tmpdir()))) {
      throw new Error('RUTA_ALMACENAMIENTO de las pruebas debe ser temporal.');
    }
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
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
        nombre: 'María Zambrano',
        correo: CORREO_CLIENTE,
        telefono: '0991234567',
        clave: CLAVE,
        declaraMayorEdad: true,
        aceptaPrivacidad: true,
        fechaNacimiento: '1990-05-10',
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    await contexto.verificarCorreo();
    vendedor = (
      await ingresar('vendedor', CORREO_VENDEDOR, CLAVE_VENDEDOR).expect(200)
    ).body as CuerpoSesion;
    cliente = (await ingresar('cliente', CORREO_CLIENTE, CLAVE).expect(200))
      .body as CuerpoSesion;
    yanbal = await crearMarca('Yanbal');
    avon = await crearMarca('Avon');
  });

  afterAll(async () => {
    await rm(RAIZ_ALMACENAMIENTO, { recursive: true, force: true });
    await contexto?.cerrar();
  });

  describe('POST /catalogos', () => {
    it('publica → 201 con el formato del contrato; el archivo se guarda como <uuid>.pdf y la bitácora registra CATALOGO_PUBLICADO sin el PDF', async () => {
      const contenido = pdf('Campaña 12', 1000);
      const respuesta = await publicar(
        vendedor,
        yanbal,
        '  Campaña 12 · 2026 ',
        contenido,
      ).expect(201);

      const cuerpo = respuesta.body as CuerpoCatalogo;
      expect(cuerpo).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        nombre: 'Campaña 12 · 2026',
        marca: {
          id: yanbal,
          nombre: 'Yanbal',
          // Yanbal es una marca conocida: el servidor le asigna su color fijo.
          color: expect.stringMatching(/^#[0-9A-F]{6}$/),
          textoSobreColor: expect.stringMatching(/^#[0-9A-F]{6}$/),
        },
        tamanioBytes: contenido.length,
        estado: 'VIGENTE',
        // D-119: las páginas se dibujan después de leer, también en segundo plano.
        paginas: { estado: 'PENDIENTE', total: null, url: `${RUTA}/${cuerpo.id}/paginas` },
        // D-91: la lectura del PDF corre después, en segundo plano.
        lectura: { estado: 'PENDIENTE', codigos: 0, sinPrecio: 0 },
        urlArchivo: `${RUTA}/${cuerpo.id}/archivo`,
        creadoEn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
        archivadoEn: null,
      });
      expect(JSON.stringify(cuerpo)).not.toMatch(/idVendedor|id_vendedor|ruta/);
      expect(await archivosEnDisco()).toEqual([`${cuerpo.id}.pdf`]);
      expect(await filas()).toEqual([
        {
          id: cuerpo.id,
          estado: 'VIGENTE',
          ruta_archivo: `catalogos/${cuerpo.id}.pdf`,
        },
      ]);
      expect(await auditoria('CATALOGO_PUBLICADO')).toEqual([
        {
          accion: 'CATALOGO_PUBLICADO',
          id_usuario: vendedor.usuario.id,
          entidad: 'CATALOGO',
          id_entidad: cuerpo.id,
          detalle: { marcaId: yanbal, tamanioBytes: contenido.length },
        },
      ]);
    });

    it('publicar uno nuevo de la misma marca archiva el anterior (con archivadoEn); otra marca no se toca', async () => {
      const primero = await publicarOk(yanbal, 'Campaña 11');
      const deAvon = await publicarOk(avon, 'Campaña Avon');
      const segundo = await publicarOk(yanbal, 'Campaña 12');

      const lista = await listar(vendedor);
      const porId = Object.fromEntries(lista.map((c) => [c.id, c]));
      expect(porId[primero.id]).toMatchObject({ estado: 'ARCHIVADO' });
      expect(porId[primero.id].archivadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
      expect(porId[segundo.id]).toMatchObject({
        estado: 'VIGENTE',
        archivadoEn: null,
      });
      expect(porId[deAvon.id]).toMatchObject({ estado: 'VIGENTE' });
      // Cada PDF tiene su archivo: nunca se sobrescribe.
      expect(await archivosEnDisco()).toHaveLength(3);
      const [{ vigentes }] = await contexto.fuente.query<{ vigentes: number }[]>(
        `SELECT count(*)::int AS vigentes FROM catalogos WHERE marca_id = $1 AND estado = 'VIGENTE'`,
        [yanbal],
      );
      expect(vigentes).toBe(1);
    });

    it('dos publicaciones simultáneas de la misma marca dejan un solo VIGENTE', async () => {
      const respuestas = await Promise.all([
        publicar(vendedor, yanbal, 'Campaña A'),
        publicar(vendedor, yanbal, 'Campaña B'),
      ]);
      expect(respuestas.map((r) => r.status)).toEqual([201, 201]);
      const estados = (await filas()).map((f) => f.estado).toSorted();
      expect(estados).toEqual(['ARCHIVADO', 'VIGENTE']);
    });

    it('un archivo que no empieza por %PDF- → 415 TIPO_NO_ADMITIDO aunque diga .pdf; nada se guarda', async () => {
      const respuesta = await publicar(
        vendedor,
        yanbal,
        'Falso',
        Buffer.from('<html>no soy un PDF</html>'),
      ).expect(415);
      expect(respuesta.body.codigo).toBe('TIPO_NO_ADMITIDO');
      expect(await filas()).toEqual([]);
      expect(await archivosEnDisco()).toEqual([]);
      expect(await auditoria('CATALOGO_PUBLICADO')).toEqual([]);
    });

    it('más de 60 MB → 413 ARCHIVO_DEMASIADO_GRANDE y nada se guarda', async () => {
      const respuesta = await publicar(
        vendedor,
        yanbal,
        'Enorme',
        pdf('Enorme', SESENTA_MB),
      ).expect(413);
      expect(respuesta.body.codigo).toBe('ARCHIVO_DEMASIADO_GRANDE');
      expect(await filas()).toEqual([]);
      expect(await archivosEnDisco()).toEqual([]);
    });

    it('sin archivo, con nombre inválido o marcaId que no es UUID → 400 DATOS_INVALIDOS; marca inexistente → 404 MARCA_NO_ENCONTRADA', async () => {
      const sinArchivo = await comoVendedor(http().post(RUTA))
        .field('marcaId', yanbal)
        .field('nombre', 'Campaña')
        .expect(400);
      expect(sinArchivo.body.codigo).toBe('DATOS_INVALIDOS');

      for (const nombre of ['A', 'x'.repeat(81)]) {
        const respuesta = await publicar(vendedor, yanbal, nombre).expect(400);
        expect(respuesta.body.codigo).toBe('DATOS_INVALIDOS');
      }
      const marcaMala = await publicar(vendedor, 'abc', 'Campaña').expect(400);
      expect(marcaMala.body.codigo).toBe('DATOS_INVALIDOS');

      const inexistente = await publicar(
        vendedor,
        ID_INEXISTENTE,
        'Campaña',
      ).expect(404);
      expect(inexistente.body.codigo).toBe('MARCA_NO_ENCONTRADA');
      expect(await filas()).toEqual([]);
      expect(await archivosEnDisco()).toEqual([]);
    });

    it('CA-02: un Cliente recibe 403 y queda ACCESO_DENEGADO; sin sesión → 401', async () => {
      const respuesta = await publicar(cliente, yanbal, 'Campaña').expect(403);
      expect(respuesta.body).toEqual(NO_AUTORIZADO);
      expect(await auditoria('ACCESO_DENEGADO')).toHaveLength(1);
      await http()
        .post(RUTA)
        .field('marcaId', yanbal)
        .field('nombre', 'Campaña')
        .attach('archivo', pdf(), 'c.pdf')
        .expect(401);
      expect(await filas()).toEqual([]);
    });
  });

  describe('GET /catalogos', () => {
    it('el Cliente solo recibe los VIGENTE de marcas activas; el Vendedor, todos los suyos; orden por marca y luego por fecha', async () => {
      const yanbalViejo = await publicarOk(yanbal, 'Yanbal 11');
      const yanbalNuevo = await publicarOk(yanbal, 'Yanbal 12');
      const deAvon = await publicarOk(avon, 'Avon 12');

      // Orden de marcas por `orden` (Yanbal se creó primero) y, dentro de la
      // marca, el más reciente primero.
      expect((await listar(vendedor)).map((c) => c.id)).toEqual([
        yanbalNuevo.id,
        yanbalViejo.id,
        deAvon.id,
      ]);
      expect((await listar(cliente)).map((c) => c.id)).toEqual([
        yanbalNuevo.id,
        deAvon.id,
      ]);

      await comoVendedor(http().patch(`/api/v1/marcas/${avon}`))
        .send({ activa: false })
        .expect(200);
      expect((await listar(cliente)).map((c) => c.id)).toEqual([
        yanbalNuevo.id,
      ]);
      expect(await listar(vendedor)).toHaveLength(3);
    });

    it('sin sesión → 401', async () => {
      await http().get(RUTA).expect(401);
    });
  });

  describe('GET /catalogos/{id}/archivo', () => {
    it('envía el PDF con las cabeceras del contrato (Vendedor y Cliente)', async () => {
      const contenido = pdf('Descarga', 5000);
      const catalogo = await publicarOk(yanbal, 'Campaña 12', contenido);

      for (const sesion of [vendedor, cliente]) {
        const respuesta = await descargar(sesion, catalogo.id).expect(200);
        expect(respuesta.headers['content-type']).toBe('application/pdf');
        expect(respuesta.headers['content-length']).toBe(
          String(contenido.length),
        );
        expect(respuesta.headers['content-disposition']).toBe(
          `inline; filename="catalogo-${catalogo.id}.pdf"`,
        );
        expect(respuesta.headers['cache-control']).toBe(
          'private, max-age=86400',
        );
        expect(respuesta.headers['x-content-type-options']).toBe('nosniff');
        expect(Buffer.compare(respuesta.body as Buffer, contenido)).toBe(0);
      }
    });

    it('el Cliente recibe 404 CATALOGO_NO_ENCONTRADO en un ARCHIVADO o de marca inactiva; el Vendedor sí lo descarga', async () => {
      const archivado = await publicarOk(yanbal, 'Campaña 11');
      await publicarOk(yanbal, 'Campaña 12');
      const deAvon = await publicarOk(avon, 'Avon 12');
      await comoVendedor(http().patch(`/api/v1/marcas/${avon}`))
        .send({ activa: false })
        .expect(200);

      for (const id of [archivado.id, deAvon.id]) {
        const respuesta = await comoCliente(
          http().get(`${RUTA}/${id}/archivo`),
        ).expect(404);
        expect(respuesta.body.codigo).toBe('CATALOGO_NO_ENCONTRADO');
        await descargar(vendedor, id).expect(200);
      }
    });

    it('404 si no existe o si falta el archivo; 400 si el id no es UUID; 401 sin sesión', async () => {
      const catalogo = await publicarOk(yanbal, 'Campaña 12');
      await rm(join(CARPETA_CATALOGOS, `${catalogo.id}.pdf`));
      const sinArchivo = await comoVendedor(
        http().get(`${RUTA}/${catalogo.id}/archivo`),
      ).expect(404);
      expect(sinArchivo.body.codigo).toBe('CATALOGO_NO_ENCONTRADO');
      await comoVendedor(
        http().get(`${RUTA}/${ID_INEXISTENTE}/archivo`),
      ).expect(404);
      await comoVendedor(http().get(`${RUTA}/..%2F..%2Fetc/archivo`)).expect(
        400,
      );
      await http().get(`${RUTA}/${catalogo.id}/archivo`).expect(401);
    });
  });

  describe('DELETE /catalogos/{id}', () => {
    it('borra la fila y el archivo → 204; si era el VIGENTE no se reactiva ningún archivado; un segundo intento → 404', async () => {
      const archivado = await publicarOk(yanbal, 'Campaña 11');
      const vigente = await publicarOk(yanbal, 'Campaña 12');

      await comoVendedor(http().delete(`${RUTA}/${vigente.id}`)).expect(204);

      expect(await filas()).toEqual([
        {
          id: archivado.id,
          estado: 'ARCHIVADO',
          ruta_archivo: `catalogos/${archivado.id}.pdf`,
        },
      ]);
      expect(await archivosEnDisco()).toEqual([`${archivado.id}.pdf`]);
      expect(await listar(cliente)).toEqual([]);
      expect(await auditoria('CATALOGO_ELIMINADO')).toEqual([
        {
          accion: 'CATALOGO_ELIMINADO',
          id_usuario: vendedor.usuario.id,
          entidad: 'CATALOGO',
          id_entidad: vigente.id,
          detalle: {},
        },
      ]);
      const otra = await comoVendedor(
        http().delete(`${RUTA}/${vigente.id}`),
      ).expect(404);
      expect(otra.body.codigo).toBe('CATALOGO_NO_ENCONTRADO');
    });

    it('CA-02: un Cliente recibe 403 y el catálogo sigue', async () => {
      const catalogo = await publicarOk(yanbal, 'Campaña 12');
      const respuesta = await comoCliente(
        http().delete(`${RUTA}/${catalogo.id}`),
      ).expect(403);
      expect(respuesta.body).toEqual(NO_AUTORIZADO);
      expect(await filas()).toHaveLength(1);
      expect(await archivosEnDisco()).toHaveLength(1);
    });
  });

  describe('D-60: un segundo Vendedor', () => {
    let segundo: CuerpoSesion;

    beforeEach(async () => {
      // La base solo admite un Vendedor (D-21): en la base de pruebas se quita
      // el índice, se inserta el segundo y, al terminar, se restituye.
      await contexto.fuente.query(`DROP INDEX IF EXISTS uq_usuarios_un_vendedor`);
      await contexto.fuente.query(
        `INSERT INTO usuarios (id, nombre, correo, telefono, hash_clave, rol)
         SELECT $1, 'Segundo Vendedor', $2, '+593981112223', hash_clave, 'VENDEDOR'
         FROM usuarios WHERE correo = $3`,
        [ID_SEGUNDO, CORREO_SEGUNDO, CORREO_VENDEDOR],
      );
      segundo = (
        await ingresar('vendedor', CORREO_SEGUNDO, CLAVE_VENDEDOR).expect(200)
      ).body as CuerpoSesion;
    });

    afterEach(async () => {
      await contexto.limpiar();
      await contexto.fuente.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS uq_usuarios_un_vendedor ON usuarios (rol) WHERE rol = 'VENDEDOR'`,
      );
    });

    it('no ve, no descarga ni elimina los catálogos del primero (404), y su publicación no archiva la del primero', async () => {
      const delPrimero = await publicarOk(yanbal, 'Campaña del primero');

      expect(await listar(segundo)).toEqual([]);
      await descargar(segundo, delPrimero.id).expect(404);
      await conToken(
        http().delete(`${RUTA}/${delPrimero.id}`),
        segundo.tokenAcceso,
      ).expect(404);

      const delSegundo = (
        await publicar(segundo, yanbal, 'Campaña del segundo').expect(201)
      ).body as CuerpoCatalogo;
      expect((await listar(segundo)).map((c) => c.id)).toEqual([delSegundo.id]);
      expect((await listar(vendedor)).map((c) => c.estado)).toEqual(['VIGENTE']);
      const [{ id_vendedor: dueno }] = await contexto.fuente.query<
        { id_vendedor: string }[]
      >(`SELECT id_vendedor FROM catalogos WHERE id = $1`, [delSegundo.id]);
      expect(dueno).toBe(ID_SEGUNDO);
    });
  });
});
