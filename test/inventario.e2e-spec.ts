import request from 'supertest';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';
import { revertirHasta } from './preparacion/migraciones.js';

/**
 * e2e de F3 (RF-INV-01 a RF-INV-05, CA-07, CA-08, D-74 a D-77; contrato de
 * inventario, «Pruebas mínimas») y de la migración CrearTablasInventario,
 * contra `catalogostock_e2e_pruebas` (D-23). Datos ficticios.
 */

const RUTA = '/api/v1/inventario';
const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Catalogo2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const CORREO_VENDEDOR = 'vendedor.inventario@ejemplo.test';
const CORREO_CLIENTE = 'clienta.inventario@ejemplo.test';
const MIGRACION = 'CrearTablasInventario1795600000001';
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000999';

interface CuerpoSesion {
  tokenAcceso: string;
  usuario: { id: string };
}

interface CuerpoExistencia {
  producto: { id: string; nombre: string; marca: { nombre: string } };
  cantidad: number | null;
  pendienteReposicion: boolean;
  fechaReposicion: string | null;
  disponibilidad: string;
  automatica: boolean;
  actualizadoEn: string | null;
}

interface CuerpoLista {
  elementos: CuerpoExistencia[];
  total: number;
  resumen: Record<string, number>;
}

/** Fecha AAAA-MM-DD en Ecuador (UTC−5) dentro de `dias` días. */
function fechaEcuador(dias: number): string {
  const instante = new Date(Date.now() - 5 * 60 * 60 * 1000);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}

describe('F3 (e2e): inventario (RF-INV-01 a RF-INV-05)', () => {
  let contexto: AppPruebas;
  let vendedor: CuerpoSesion;
  let cliente: CuerpoSesion;
  let marcaId: string;
  let crema: string;
  let labial: string;

  const http = () => request(contexto.app.getHttpServer());
  const comoVendedor = <T extends { set(c: string, v: string): T }>(s: T) =>
    s.set('Authorization', `Bearer ${vendedor.tokenAcceso}`);
  const comoCliente = <T extends { set(c: string, v: string): T }>(s: T) =>
    s.set('Authorization', `Bearer ${cliente.tokenAcceso}`);

  const ajustar = (idProducto: string, cuerpo: object) =>
    comoVendedor(http().put(`${RUTA}/${idProducto}`)).send(cuerpo);
  const reposicion = (idProducto: string, cuerpo: object) =>
    comoVendedor(http().patch(`${RUTA}/${idProducto}/reposicion`)).send(cuerpo);
  const consultarDisponibilidad = (ids: string) =>
    comoCliente(http().get(`${RUTA}/disponibilidad`).query({ ids }));

  async function contar(tabla: string, donde = 'true'): Promise<number> {
    const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
      `SELECT count(*) AS total FROM ${tabla} WHERE ${donde}`,
    );
    return Number(total);
  }

  async function prepararDatos(): Promise<void> {
    await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      correo: CORREO_VENDEDOR,
      nombre: 'Vendedora Inventario',
      telefono: '0991112233',
      clave: CLAVE_VENDEDOR,
    });
    vendedor = (
      await http()
        .post('/api/v1/autenticacion/ingreso/vendedor')
        .send({ correo: CORREO_VENDEDOR, clave: CLAVE_VENDEDOR })
        .expect(200)
    ).body as CuerpoSesion;
    await http()
      .post('/api/v1/usuarios/registro')
      .send({
        nombre: 'Clienta Inventario',
        correo: CORREO_CLIENTE,
        telefono: '0994445566',
        clave: CLAVE,
        fechaNacimiento: '1990-01-01',
        declaraMayorEdad: true,
        aceptaPrivacidad: true,
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    await contexto.verificarCorreo();
    cliente = (
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO_CLIENTE, clave: CLAVE })
        .expect(200)
    ).body as CuerpoSesion;
    marcaId = (
      (
        await comoVendedor(http().post('/api/v1/marcas'))
          .send({ nombre: 'Marca Inventario', color: '#2563EB' })
          .expect(201)
      ).body as { id: string }
    ).id;
    const crearProducto = async (nombre: string, disponibilidad: string) =>
      (
        (
          await comoVendedor(http().post('/api/v1/productos'))
            .send({ nombre, marcaId, precio: '10.00', disponibilidad })
            .expect(201)
        ).body as { id: string }
      ).id;
    crema = await crearProducto('Crema hidratante', 'DISPONIBLE');
    labial = await crearProducto('Labial rojo', 'PENDIENTE_REPOSICION');
  }

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.limpiar();
    await prepararDatos();
  });

  afterAll(async () => {
    await contexto?.cerrar();
  });

  describe('D-74: productos «sin registrar»', () => {
    it('aparecen con cantidad null y conservan su disponibilidad manual', async () => {
      const respuesta = await comoVendedor(http().get(RUTA)).expect(200);
      const cuerpo = respuesta.body as CuerpoLista;
      expect(cuerpo.total).toBe(2);
      expect(cuerpo.resumen).toEqual({
        sinRegistrar: 2,
        disponibles: 0,
        agotados: 0,
        pendientes: 0,
      });
      const fila = cuerpo.elementos.find((e) => e.producto.id === labial);
      expect(fila).toMatchObject({
        cantidad: null,
        disponibilidad: 'PENDIENTE_REPOSICION',
        automatica: false,
        actualizadoEn: null,
      });
      // Sin stock registrado, PATCH /productos sigue cambiando la disponibilidad.
      await comoVendedor(http().patch(`/api/v1/productos/${labial}`))
        .send({ disponibilidad: 'AGOTADO' })
        .expect(200);
    });
  });

  describe('RF-INV-01 / RF-INV-02 / CA-07 / CA-08: ajustar el stock', () => {
    it('primer registro → automática; CA-07: a 0 queda AGOTADO y el Cliente deja de verlo', async () => {
      const primero = await ajustar(crema, {
        cantidad: 5,
        motivo: 'REPOSICION',
      }).expect(200);
      expect(primero.body).toMatchObject({
        cantidad: 5,
        disponibilidad: 'DISPONIBLE',
        automatica: true,
      });
      await comoCliente(http().get(`/api/v1/productos/${crema}`)).expect(200);

      const agotado = await ajustar(crema, {
        cantidad: 0,
        motivo: 'DANADO_VENCIDO',
      }).expect(200);
      expect(agotado.body).toMatchObject({
        cantidad: 0,
        disponibilidad: 'AGOTADO',
      });
      // D-65 / D-75: el Cliente solo ve los DISPONIBLE.
      await comoCliente(http().get(`/api/v1/productos/${crema}`)).expect(404);
      const producto = await comoVendedor(
        http().get(`/api/v1/productos/${crema}`),
      ).expect(200);
      expect(producto.body).toMatchObject({
        disponibilidad: 'AGOTADO',
        disponibilidadAutomatica: true,
      });
    });

    it('CA-08: el historial muestra anterior, nueva, motivo, nota, usuario y fecha, del más reciente al más antiguo', async () => {
      await ajustar(crema, { cantidad: 5, motivo: 'REPOSICION' }).expect(200);
      await ajustar(crema, {
        cantidad: 4,
        motivo: 'OTRO',
        nota: 'Muestra para una clienta',
      }).expect(200);

      const respuesta = await comoVendedor(
        http().get(`${RUTA}/${crema}/movimientos`),
      ).expect(200);
      expect(respuesta.body.total).toBe(2);
      expect(respuesta.body.elementos).toEqual([
        expect.objectContaining({
          cantidadAnterior: 5,
          cantidadNueva: 4,
          motivo: 'OTRO',
          nota: 'Muestra para una clienta',
          usuario: { id: vendedor.usuario.id, nombre: 'Vendedora Inventario' },
        }),
        expect.objectContaining({
          cantidadAnterior: null,
          cantidadNueva: 5,
          motivo: 'REPOSICION',
          nota: null,
        }),
      ]);
      expect(
        Number.isNaN(Date.parse(respuesta.body.elementos[0].creadoEn)),
      ).toBe(false);
    });

    it('queda INVENTARIO_AJUSTADO sin la nota; la misma cantidad no deja movimiento ni registro', async () => {
      await ajustar(crema, {
        cantidad: 3,
        motivo: 'OTRO',
        nota: 'Conteo de fin de mes',
      }).expect(200);
      await ajustar(crema, { cantidad: 3, motivo: 'REPOSICION' }).expect(200);

      const filas = await contexto.fuente.query<
        { entidad: string; id_entidad: string; detalle: unknown }[]
      >(
        `SELECT entidad, id_entidad, detalle FROM auditoria WHERE accion = 'INVENTARIO_AJUSTADO'`,
      );
      expect(filas).toEqual([
        {
          entidad: 'PRODUCTO',
          id_entidad: crema,
          detalle: {
            cantidadAnterior: null,
            cantidadNueva: 3,
            motivo: 'OTRO',
            disponibilidad: 'DISPONIBLE',
          },
        },
      ]);
      expect(await contar('movimientos_inventario')).toBe(1);
    });

    it('D-74: con stock registrado, PATCH /productos con otra disponibilidad → 409 y no cambia; la misma sí se admite', async () => {
      await ajustar(crema, { cantidad: 2, motivo: 'REPOSICION' }).expect(200);
      const respuesta = await comoVendedor(
        http().patch(`/api/v1/productos/${crema}`),
      )
        .send({ disponibilidad: 'AGOTADO' })
        .expect(409);
      expect(respuesta.body.codigo).toBe('DISPONIBILIDAD_AUTOMATICA');
      await comoVendedor(http().patch(`/api/v1/productos/${crema}`))
        .send({ disponibilidad: 'DISPONIBLE', precio: '12.00' })
        .expect(200);
      expect(
        await contar(
          'productos',
          `id = '${crema}' AND disponibilidad = 'DISPONIBLE'`,
        ),
      ).toBe(1);
    });

    it.each([
      [{ cantidad: -1, motivo: 'REPOSICION' }, 'cantidad'],
      [{ cantidad: 1.5, motivo: 'REPOSICION' }, 'cantidad'],
      [{ cantidad: '5', motivo: 'REPOSICION' }, 'cantidad'],
      [{ cantidad: 5, motivo: 'VENTA' }, 'motivo'],
      [{ cantidad: 5, motivo: 'OTRO' }, 'nota'],
      [{ cantidad: 5, motivo: 'REPOSICION', extra: true }, 'extra'],
    ])('D-76: cuerpo %j → 400 en %s y nada cambia', async (cuerpo, campo) => {
      const respuesta = await ajustar(crema, cuerpo).expect(400);
      expect(respuesta.body.codigo).toBe('DATOS_INVALIDOS');
      expect(
        (respuesta.body.detalles.errores as { campo: string }[]).map(
          (e) => e.campo,
        ),
      ).toContain(campo);
      expect(await contar('existencias')).toBe(0);
    });

    it('producto inexistente → 404; id que no es UUID → 400', async () => {
      await ajustar(ID_INEXISTENTE, {
        cantidad: 1,
        motivo: 'REPOSICION',
      }).expect(404);
      await ajustar('abc', { cantidad: 1, motivo: 'REPOSICION' }).expect(400);
    });

    it('dos ajustes simultáneos del mismo producto dejan dos movimientos encadenados', async () => {
      await ajustar(crema, { cantidad: 10, motivo: 'REPOSICION' }).expect(200);
      await Promise.all([
        ajustar(crema, { cantidad: 7, motivo: 'CORRECCION_CONTEO' }).expect(
          200,
        ),
        ajustar(crema, { cantidad: 3, motivo: 'CORRECCION_CONTEO' }).expect(
          200,
        ),
      ]);
      const filas = await contexto.fuente.query<
        { cantidad_anterior: number | null; cantidad_nueva: number }[]
      >(
        `SELECT cantidad_anterior, cantidad_nueva FROM movimientos_inventario ORDER BY creado_en, id`,
      );
      expect(filas).toHaveLength(3);
      // El segundo ajuste parte de lo que dejó el primero (la fila estaba bloqueada).
      expect(filas[2]?.cantidad_anterior).toBe(filas[1]?.cantidad_nueva);
    });
  });

  describe('RF-INV-04 / RN-10: reposición', () => {
    it('sin stock registrado → 409 STOCK_SIN_REGISTRAR', async () => {
      const respuesta = await reposicion(crema, { pendiente: true }).expect(
        409,
      );
      expect(respuesta.body.codigo).toBe('STOCK_SIN_REGISTRAR');
    });

    it('stock 0 + pendiente con fecha → PENDIENTE_REPOSICION; una REPOSICION lo desmarca', async () => {
      const fecha = fechaEcuador(10);
      await ajustar(crema, { cantidad: 0, motivo: 'CORRECCION_CONTEO' }).expect(
        200,
      );
      const marcado = await reposicion(crema, {
        pendiente: true,
        fecha,
      }).expect(200);
      expect(marcado.body).toMatchObject({
        pendienteReposicion: true,
        fechaReposicion: fecha,
        disponibilidad: 'PENDIENTE_REPOSICION',
      });

      const repuesto = await ajustar(crema, {
        cantidad: 6,
        motivo: 'REPOSICION',
      }).expect(200);
      expect(repuesto.body).toMatchObject({
        pendienteReposicion: false,
        fechaReposicion: null,
        disponibilidad: 'DISPONIBLE',
      });
    });

    it('fecha pasada, fecha sin pendiente o pendiente no booleano → 400', async () => {
      await ajustar(crema, { cantidad: 0, motivo: 'CORRECCION_CONTEO' }).expect(
        200,
      );
      await reposicion(crema, {
        pendiente: true,
        fecha: fechaEcuador(-1),
      }).expect(400);
      await reposicion(crema, {
        pendiente: false,
        fecha: fechaEcuador(3),
      }).expect(400);
      await reposicion(crema, { pendiente: 'si' }).expect(400);
      expect(await contar('existencias', 'pendiente_reposicion')).toBe(0);
    });
  });

  describe('Filtros de la lista', () => {
    it('por estado, búsqueda y marca, con el resumen de la búsqueda', async () => {
      await ajustar(crema, { cantidad: 0, motivo: 'CORRECCION_CONTEO' }).expect(
        200,
      );
      const agotados = await comoVendedor(
        http().get(`${RUTA}?estado=AGOTADO`),
      ).expect(200);
      expect(
        (agotados.body as CuerpoLista).elementos.map((e) => e.producto.id),
      ).toEqual([crema]);
      expect((agotados.body as CuerpoLista).resumen).toEqual({
        sinRegistrar: 1,
        disponibles: 0,
        agotados: 1,
        pendientes: 0,
      });

      const busqueda = await comoVendedor(
        http().get(`${RUTA}?busqueda=LABIAL&marcaId=${marcaId}`),
      ).expect(200);
      expect(
        (busqueda.body as CuerpoLista).elementos.map((e) => e.producto.id),
      ).toEqual([labial]);

      await comoVendedor(http().get(`${RUTA}?estado=OTRO`)).expect(400);
      await comoVendedor(http().get(`${RUTA}?marcaId=abc`)).expect(400);
    });
  });

  describe('D-88: GET /inventario/disponibilidad (carrito y guardados)', () => {
    it('el Cliente ve el estado y la fecha de reposición, sin stock ni precio; un id desconocido → NO_DISPONIBLE', async () => {
      const fecha = fechaEcuador(10);
      await ajustar(crema, { cantidad: 0, motivo: 'CORRECCION_CONTEO' }).expect(200);
      await reposicion(crema, { pendiente: true, fecha }).expect(200);
      const desconocido = '00000000-0000-4000-8000-000000000999';

      const respuesta = await consultarDisponibilidad(`${crema},${labial},${desconocido}`).expect(200);

      expect(respuesta.body).toEqual({
        elementos: [
          { id: crema, disponibilidad: 'PENDIENTE_REPOSICION', fechaReposicion: fecha },
          { id: labial, disponibilidad: 'PENDIENTE_REPOSICION', fechaReposicion: null },
          { id: desconocido, disponibilidad: 'NO_DISPONIBLE', fechaReposicion: null },
        ],
      });
    });

    it('un producto eliminado o de una marca inactiva → NO_DISPONIBLE', async () => {
      await comoVendedor(http().delete(`/api/v1/productos/${crema}`)).expect(204);
      await comoVendedor(http().patch(`/api/v1/marcas/${marcaId}`))
        .send({ activa: false })
        .expect(200);

      const respuesta = await consultarDisponibilidad(`${crema},${labial}`).expect(200);

      expect(
        (respuesta.body.elementos as { disponibilidad: string }[]).map((e) => e.disponibilidad),
      ).toEqual(['NO_DISPONIBLE', 'NO_DISPONIBLE']);
    });

    it('ids inválidos o más de 100 → 400 en «ids»; sin token → 401; el Vendedor también puede consultar', async () => {
      const invalida = await consultarDisponibilidad('no-es-uuid').expect(400);
      expect(invalida.body.detalles.errores[0].campo).toBe('ids');
      const muchos = Array.from(
        { length: 101 },
        (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      ).join(',');
      await consultarDisponibilidad(muchos).expect(400);
      await comoCliente(http().get(`${RUTA}/disponibilidad`)).expect(400);
      await http().get(`${RUTA}/disponibilidad`).query({ ids: crema }).expect(401);
      await comoVendedor(http().get(`${RUTA}/disponibilidad`).query({ ids: crema })).expect(200);
    });
  });

  describe('CA-02: solo el Vendedor', () => {
    it('el Cliente recibe 403 en todas las rutas y nada cambia', async () => {
      await comoCliente(http().get(RUTA)).expect(403);
      await comoCliente(http().put(`${RUTA}/${crema}`))
        .send({ cantidad: 1, motivo: 'REPOSICION' })
        .expect(403);
      await comoCliente(http().patch(`${RUTA}/${crema}/reposicion`))
        .send({ pendiente: true })
        .expect(403);
      await comoCliente(http().get(`${RUTA}/${crema}/movimientos`)).expect(403);
      expect(await contar('existencias')).toBe(0);
    });

    it('sin token → 401', async () => {
      await http().get(RUTA).expect(401);
    });
  });
});

describe('Migración CrearTablasInventario (e2e): dryrun, reversión y reaplicación', () => {
  let contexto: AppPruebas;

  async function diferenciasDeEsquema(): Promise<string[]> {
    const sql = await contexto.fuente.driver.createSchemaBuilder().log();
    return sql.upQueries.map((consulta) => consulta.query);
  }

  async function tablas(): Promise<string[]> {
    const filas = await contexto.fuente.query<{ tablename: string }[]>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    return filas.map((fila) => fila.tablename);
  }

  async function acciones(): Promise<string[]> {
    const filas = await contexto.fuente.query<{ valor: string }[]>(
      `SELECT unnest(enum_range(NULL::accion_auditoria))::text AS valor`,
    );
    return filas.map((fila) => fila.valor);
  }

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.limpiar();
  });

  afterAll(async () => {
    // Deja la base con todas las migraciones, como la encontró.
    await contexto.fuente.runMigrations({ transaction: 'each' });
    await contexto?.cerrar();
  });

  it('dryrun sin diferencias; existen las tablas, la columna y la acción en su lugar', async () => {
    expect(await diferenciasDeEsquema()).toEqual([]);
    expect(await tablas()).toEqual(
      expect.arrayContaining(['existencias', 'movimientos_inventario']),
    );
    const lista = await acciones();
    expect(lista.indexOf('INVENTARIO_AJUSTADO')).toBe(
      lista.indexOf('PAGO_VERIFICADO') - 1,
    );
  });

  it('revertir quita todo; volver a aplicar deja el esquema sin diferencias', async () => {
    await revertirHasta(contexto.fuente, MIGRACION);
    expect(await tablas()).not.toContain('existencias');
    expect(await tablas()).not.toContain('movimientos_inventario');
    expect(await acciones()).not.toContain('INVENTARIO_AJUSTADO');
    const columnas = await contexto.fuente.query<{ column_name: string }[]>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'productos' AND column_name = 'disponibilidad_automatica'`,
    );
    expect(columnas).toEqual([]);

    await contexto.fuente.runMigrations({ transaction: 'each' });
    expect(await diferenciasDeEsquema()).toEqual([]);
  });

  it('no se puede revertir si ya hay stock registrado (nunca borra datos) y nada cambia', async () => {
    await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      correo: 'vendedor.migracion@ejemplo.test',
      nombre: 'Vendedor Migración',
      telefono: '0997778899',
      clave: CLAVE_VENDEDOR,
    });
    const [{ id: idVendedor }] = await contexto.fuente.query<{ id: string }[]>(
      `SELECT id FROM usuarios LIMIT 1`,
    );
    const [{ id: idMarca }] = await contexto.fuente.query<{ id: string }[]>(
      `INSERT INTO marcas (nombre, nombre_busqueda, color) VALUES ('Marca M', 'marca m', '#2563EB') RETURNING id`,
    );
    const [{ id: idProducto }] = await contexto.fuente.query<{ id: string }[]>(
      `INSERT INTO productos (nombre, nombre_busqueda, id_vendedor, id_marca, precio)
       VALUES ('Producto M', 'producto m', $1, $2, 5) RETURNING id`,
      [idVendedor, idMarca],
    );
    await contexto.fuente.query(
      `INSERT INTO existencias (id_producto, cantidad, actualizado_en) VALUES ($1, 3, now())`,
      [idProducto],
    );

    await expect(
      revertirHasta(contexto.fuente, MIGRACION),
    ).rejects.toThrowError(/No se puede revertir/);
    expect(await tablas()).toContain('existencias');
    // Las migraciones posteriores sí se revirtieron (no tenían datos): se
    // vuelven a aplicar y el esquema queda igual que antes.
    await contexto.fuente.runMigrations({ transaction: 'each' });
    expect(await diferenciasDeEsquema()).toEqual([]);
  });
});
