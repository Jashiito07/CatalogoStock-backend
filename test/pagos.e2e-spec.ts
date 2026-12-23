import { randomUUID } from 'node:crypto';
import { readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e de pagos por transferencia y cierre del ciclo (F7; contrato pagos.md; D-120 a D-124) contra
 * `catalogostock_e2e_pruebas` (D-23). Prueba obligatoria: **el comprobante no confirma el pago** (RN-01).
 * Datos ficticios; los comprobantes son bytes sintéticos.
 */

const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Pagos2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const RAIZ_ALMACENAMIENTO = resolve(process.env.RUTA_ALMACENAMIENTO ?? '');

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PDF = Buffer.from('%PDF-1.7\n%comprobante de prueba\n');
const GIF = Buffer.from('GIF89a-no-admitido');

const CUENTA = {
  banco: 'Banco Pichincha',
  tipo: 'AHORROS',
  numero: '2200123456',
  titular: 'Vendedora de Prueba',
  identificacion: '1312345678',
};

interface Sesion {
  tokenAcceso: string;
  usuario: { id: string };
}

interface CuerpoPedido {
  id: string;
  estado: string;
  enRevision: boolean;
  total: string;
  lineas?: { senal: string | null; cantidad: number; cantidadReservada: number }[];
}

interface CuerpoPago {
  id: string;
  estado: string;
  monto: string;
  totalPedido: string;
  montoCoincide: boolean;
  fecha: string;
  referencia: string | null;
  porCobrar: boolean;
  repetidoEn: string | null;
  motivoRechazo: string | null;
  comprobante: { tipo: string; tamanioBytes: number };
}

interface CuerpoInforme {
  resumen: { pedidos: number; ventas: string; delivery: string };
  cobrado: { transferencia: string; efectivo: string };
  marcas: { marca: string | null }[];
}

/** Hoy en Ecuador (UTC−5), `AAAA-MM-DD`. */
function hoyEnEcuador(): string {
  return new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe('Pagos (e2e): F7, RF-PAG-01 a RF-PAG-06 y RF-PED-06', () => {
  let contexto: AppPruebas;
  let vendedor: Sesion;
  let ana: Sesion;
  let luis: Sesion;
  let crema: string;
  let labial: string;

  const http = () => request(contexto.app.getHttpServer());
  const con = <T extends { set(c: string, v: string): T }>(s: T, sesion: Sesion) =>
    s.set('Authorization', `Bearer ${sesion.tokenAcceso}`);

  // D-173: 2 unidades de 10.00 en stock pagan 19.00 (10 % en la segunda).
  const pedir = async (sesion: Sesion, productoId: string, cantidad = 2, entrega?: object): Promise<CuerpoPedido> =>
    (
      await con(http().post('/api/v1/pedidos'), sesion)
        .send({
          idCambio: randomUUID(),
          entrega,
          creadoEnDispositivo: new Date(Date.now() - 60_000).toISOString(),
          lineas: [{ tipo: 'INMEDIATA', productoId, cantidad, precioVisto: '10.00' }],
        })
        .expect(201)
    ).body as CuerpoPedido;

  const elegir = (sesion: Sesion, idPedido: string, idCambio = randomUUID()) =>
    con(http().post(`/api/v1/pedidos/${idPedido}/metodo-pago`), sesion).send({ idCambio, metodo: 'TRANSFERENCIA' });

  const registrar = (
    sesion: Sesion,
    idPedido: string,
    datos: { monto?: string; fecha?: string; referencia?: string; archivo?: Buffer; idCambio?: string; metodo?: string } = {},
  ) =>
    con(http().post(`/api/v1/pedidos/${idPedido}/pagos`), sesion)
      .field(datos.metodo === undefined ? {} : { metodo: datos.metodo })
      .field('idCambio', datos.idCambio ?? randomUUID())
      .field('monto', datos.monto ?? '19.00')
      .field('fecha', datos.fecha ?? hoyEnEcuador())
      .field('referencia', datos.referencia ?? 'REF-0012345')
      .attach('comprobante', datos.archivo ?? JPG, { filename: 'comprobante.jpg', contentType: 'image/jpeg' });

  const guardarCuentas = (cuentas: object[]) =>
    con(http().put('/api/v1/vendedor/cuentas-bancarias'), vendedor).send({ cuentas });

  async function contar(tabla: string, donde = 'true', parametros: unknown[] = []): Promise<number> {
    const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
      `SELECT count(*) AS total FROM ${tabla} WHERE ${donde}`,
      parametros,
    );
    return Number(total);
  }

  async function registrarCliente(nombre: string, correo: string): Promise<Sesion> {
    await http()
      .post('/api/v1/usuarios/registro')
      .send({
        nombre,
        correo,
        telefono: '0991234567',
        clave: CLAVE,
        fechaNacimiento: '1992-03-15',
        declaraMayorEdad: true,
        aceptaPrivacidad: true,
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    await contexto.verificarCorreo();
    return (await http().post('/api/v1/autenticacion/ingreso/cliente').send({ correo, clave: CLAVE }).expect(200))
      .body as Sesion;
  }

  /** Pedido de Ana ya en Pago en revisión, con su pago. */
  async function pedidoEnRevisionDePago(): Promise<{ pedido: CuerpoPedido; pago: CuerpoPago }> {
    await guardarCuentas([CUENTA]).expect(200);
    const pedido = await pedir(ana, crema);
    await elegir(ana, pedido.id).expect(200);
    const respuesta = (await registrar(ana, pedido.id).expect(201)).body as { pedido: CuerpoPedido; pago: CuerpoPago };
    return respuesta;
  }

  beforeAll(async () => {
    if (!RAIZ_ALMACENAMIENTO.startsWith(resolve(tmpdir()))) {
      throw new Error('RUTA_ALMACENAMIENTO de las pruebas debe ser temporal.');
    }
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await rm(RAIZ_ALMACENAMIENTO, { recursive: true, force: true });
    await contexto.limpiar();
    await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      nombre: 'Vendedora de Prueba',
      correo: 'vendedora.pagos@ejemplo.test',
      telefono: '0987654321',
      clave: CLAVE_VENDEDOR,
    });
    vendedor = (
      await http()
        .post('/api/v1/autenticacion/ingreso/vendedor')
        .send({ correo: 'vendedora.pagos@ejemplo.test', clave: CLAVE_VENDEDOR })
        .expect(200)
    ).body as Sesion;
    ana = await registrarCliente('Ana Pagos', 'ana.pagos@ejemplo.test');
    luis = await registrarCliente('Luis Pagos', 'luis.pagos@ejemplo.test');
    const marca = (
      (await con(http().post('/api/v1/marcas'), vendedor).send({ nombre: 'Yanbal', color: '#2563EB' }).expect(201))
        .body as { id: string }
    ).id;
    const producto = async (nombre: string, cantidad: number) => {
      const id = (
        (await con(http().post('/api/v1/productos'), vendedor)
          .send({ nombre, marcaId: marca, precio: '10.00', disponibilidad: 'DISPONIBLE' })
          .expect(201)).body as { id: string }
      ).id;
      await con(http().put(`/api/v1/inventario/${id}`), vendedor).send({ cantidad, motivo: 'REPOSICION' }).expect(200);
      return id;
    };
    crema = await producto('Crema hidratante', 20);
    labial = await producto('Labial rojo', 1);
  });

  afterAll(async () => {
    await contexto.cerrar();
  });

  it('D-120: el Vendedor guarda hasta 3 cuentas; la bitácora no guarda números ni bancos', async () => {
    await con(http().get('/api/v1/vendedor/cuentas-bancarias'), vendedor).expect(200, { elementos: [] });
    const guardadas = (await guardarCuentas([CUENTA, { ...CUENTA, tipo: 'CORRIENTE', numero: '3300987654' }]).expect(200))
      .body as { elementos: { numero: string; tipo: string }[] };
    expect(guardadas.elementos.map((c) => [c.tipo, c.numero])).toEqual([
      ['AHORROS', '2200123456'],
      ['CORRIENTE', '3300987654'],
    ]);
    const invalido = await guardarCuentas([{ ...CUENTA, numero: '12' }]).expect(400);
    expect(JSON.stringify(invalido.body)).toContain('cuentas[0].numero');
    await guardarCuentas([CUENTA, CUENTA, CUENTA, CUENTA]).expect(400);
    // Un Cliente no las edita.
    await con(http().put('/api/v1/vendedor/cuentas-bancarias'), ana).send({ cuentas: [] }).expect(403);

    const [registro] = await contexto.fuente.query<{ detalle: object }[]>(
      "SELECT detalle FROM auditoria WHERE accion = 'PERFIL_VENDEDOR_ACTUALIZADO' ORDER BY fecha DESC LIMIT 1",
    );
    expect(registro?.detalle).toEqual({ campos: ['cuentas'], cuentas: 2 });
    expect(await contar('auditoria', "detalle::text LIKE '%2200123456%' OR detalle::text LIKE '%Pichincha%'")).toBe(0);
  });

  it('CA-24 / D-124: elegir transferencia pasa a Pendiente de pago con las cuentas; no sin cuentas ni en revisión', async () => {
    const pedido = await pedir(ana, crema);
    const sinCuentas = await elegir(ana, pedido.id).expect(409);
    expect((sinCuentas.body as { codigo: string }).codigo).toBe('SIN_CUENTAS_BANCARIAS');

    await guardarCuentas([CUENTA]).expect(200);
    const respuesta = (await elegir(ana, pedido.id).expect(200)).body as {
      pedido: CuerpoPedido;
      cuentas: { banco: string; numero: string }[];
    };
    expect(respuesta.pedido.estado).toBe('PENDIENTE_PAGO');
    expect(respuesta.cuentas).toMatchObject([{ banco: 'Banco Pichincha', numero: '2200123456' }]);
    // Elegirlo otra vez no cambia nada (idempotente).
    expect(((await elegir(ana, pedido.id).expect(200)).body as { pedido: CuerpoPedido }).pedido.estado).toBe('PENDIENTE_PAGO');
    // RF-PAG-02: datos para transferir.
    await con(http().get(`/api/v1/pedidos/${pedido.id}/transferencia`), ana)
      .expect(200)
      .expect((r) => expect(r.body).toMatchObject({ total: '19.00', cuentas: [{ titular: 'Vendedora de Prueba' }] }));
    // Un pedido ajeno no existe para Luis.
    await elegir(luis, pedido.id).expect(404);
    await con(http().get(`/api/v1/pedidos/${pedido.id}/transferencia`), luis).expect(404);

    // D-124: con el pedido en revisión (faltó stock) no se elige método.
    const enRevision = await pedir(ana, labial, 2);
    expect(enRevision.enRevision).toBe(true);
    const bloqueado = await elegir(ana, enRevision.id).expect(409);
    expect((bloqueado.body as { codigo: string }).codigo).toBe('PEDIDO_EN_REVISION');

    // BE-05: si entra en revisión cuando ya esperaba el pago, tampoco ve las cuentas ni envía el comprobante.
    await contexto.fuente.query('UPDATE pedidos SET en_revision = true WHERE id = $1', [pedido.id]);
    await con(http().get(`/api/v1/pedidos/${pedido.id}/transferencia`), ana).expect(409);
    const comprobante = await registrar(ana, pedido.id).expect(409);
    expect((comprobante.body as { codigo: string }).codigo).toBe('PEDIDO_EN_REVISION');
  });

  it('RN-01 / CA-25: el comprobante deja el pedido en Pago en revisión, nunca confirmado; idempotente', async () => {
    await guardarCuentas([CUENTA]).expect(200);
    const pedido = await pedir(ana, crema);
    // Sin elegir método todavía no se puede registrar.
    await registrar(ana, pedido.id).expect(409);
    await elegir(ana, pedido.id).expect(200);

    const idCambio = randomUUID();
    const creado = (await registrar(ana, pedido.id, { idCambio, monto: '19.50' }).expect(201)).body as {
      pedido: CuerpoPedido;
      pago: CuerpoPago;
    };
    expect(creado.pedido.estado).toBe('PAGO_EN_REVISION');
    expect(creado.pago).toMatchObject({
      estado: 'EN_REVISION',
      monto: '19.50',
      totalPedido: '19.00',
      // D-123: monto distinto, aceptado con aviso.
      montoCoincide: false,
      referencia: 'REF-0012345',
      comprobante: { tipo: 'image/jpeg', tamanioBytes: JPG.length },
    });
    // RNF-07: reenviar el mismo idCambio devuelve el mismo pago.
    const repetido = (await registrar(ana, pedido.id, { idCambio }).expect(200)).body as { pago: CuerpoPago };
    expect(repetido.pago.id).toBe(creado.pago.id);
    expect(await contar('pagos')).toBe(1);
    expect(await readdir(join(RAIZ_ALMACENAMIENTO, 'comprobantes'))).toEqual([`${creado.pago.id}.jpg`]);
    // Ya está en revisión: otro pago no entra.
    await registrar(ana, pedido.id).expect(409);
    // La bitácora no guarda la referencia ni el monto.
    expect(await contar('auditoria', "detalle::text LIKE '%REF-0012345%' OR detalle::text LIKE '%19.50%'")).toBe(0);
  });

  it('PA-13: rechaza formatos no admitidos, archivos de más de 5 MB y datos inválidos sin guardar nada', async () => {
    await guardarCuentas([CUENTA]).expect(200);
    const pedido = await pedir(ana, crema);
    await elegir(ana, pedido.id).expect(200);

    const formato = await registrar(ana, pedido.id, { archivo: GIF }).expect(415);
    expect((formato.body as { codigo: string }).codigo).toBe('TIPO_NO_ADMITIDO');
    await registrar(ana, pedido.id, { archivo: Buffer.concat([JPG, Buffer.alloc(5 * 1024 * 1024)]) }).expect(413);
    const manana = new Date(Date.now() - 5 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await registrar(ana, pedido.id, { fecha: manana }).expect(400);
    await registrar(ana, pedido.id, { monto: '0' }).expect(400);
    await registrar(ana, pedido.id, { referencia: 'x' }).expect(400);
    // Luis no paga el pedido de Ana.
    await registrar(luis, pedido.id).expect(404);

    expect(await contar('pagos')).toBe(0);
    const archivos = await readdir(join(RAIZ_ALMACENAMIENTO, 'comprobantes')).catch(() => []);
    expect(archivos).toEqual([]);
    // Un PDF sí se acepta.
    const pdf = (await registrar(ana, pedido.id, { archivo: PDF }).expect(201)).body as { pago: CuerpoPago };
    expect(pdf.pago.comprobante.tipo).toBe('application/pdf');
  });

  it('RNF-04: el comprobante solo lo abren el Cliente dueño y el Vendedor', async () => {
    const { pago } = await pedidoEnRevisionDePago();
    const ruta = `/api/v1/pagos/${pago.id}/comprobante`;

    const propio = await con(http().get(ruta), ana).buffer(true).expect(200);
    expect(propio.headers['content-type']).toBe('image/jpeg');
    expect(propio.headers['cache-control']).toBe('private, no-store');
    expect(propio.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(propio.body as Buffer).equals(JPG)).toBe(true);
    await con(http().get(ruta), vendedor).expect(200);
    await con(http().get(ruta), luis).expect(404);
    await http().get(ruta).expect(401);
  });

  it('CA-26 / CA-03 / PA-05: el Vendedor rechaza, el Cliente reintenta y el Vendedor confirma; queda auditado', async () => {
    const { pedido, pago } = await pedidoEnRevisionDePago();
    // Solo el Vendedor revisa (RN-02).
    await con(http().post(`/api/v1/pagos/${pago.id}/confirmar`), ana).send({ verificado: true }).expect(403);
    await con(http().post(`/api/v1/pagos/${pago.id}/rechazar`), vendedor).send({ motivo: 'no' }).expect(400);

    const rechazado = (
      await con(http().post(`/api/v1/pagos/${pago.id}/rechazar`), vendedor)
        .send({ motivo: 'La transferencia no aparece en mi cuenta' })
        .expect(200)
    ).body as { pedido: CuerpoPedido; pago: CuerpoPago };
    expect(rechazado.pedido.estado).toBe('PAGO_RECHAZADO');
    expect(rechazado.pago).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'La transferencia no aparece en mi cuenta' });

    // PA-05: reintenta con otro pago; el historial se conserva.
    await elegir(ana, pedido.id).expect(200);
    const segundo = ((await registrar(ana, pedido.id, { referencia: 'REF-2' }).expect(201)).body as { pago: CuerpoPago })
      .pago;
    await con(http().post(`/api/v1/pagos/${segundo.id}/confirmar`), vendedor).send({}).expect(400);
    const confirmado = (
      await con(http().post(`/api/v1/pagos/${segundo.id}/confirmar`), vendedor).send({ verificado: true }).expect(200)
    ).body as { pedido: CuerpoPedido; pago: CuerpoPago };
    expect(confirmado.pedido.estado).toBe('PAGO_CONFIRMADO');
    expect(confirmado.pago.estado).toBe('CONFIRMADO');
    const otraVez = await con(http().post(`/api/v1/pagos/${segundo.id}/confirmar`), vendedor)
      .send({ verificado: true })
      .expect(409);
    expect((otraVez.body as { codigo: string }).codigo).toBe('PAGO_YA_REVISADO');

    const historial = (await con(http().get(`/api/v1/pedidos/${pedido.id}/pagos`), ana).expect(200)).body as {
      elementos: CuerpoPago[];
    };
    expect(historial.elementos.map((p) => [p.referencia, p.estado])).toEqual([
      ['REF-2', 'CONFIRMADO'],
      ['REF-0012345', 'RECHAZADO'],
    ]);
    await con(http().get(`/api/v1/pedidos/${pedido.id}/pagos`), luis).expect(404);

    // CA-03: usuario, acción, pedido y fecha; sin motivo ni referencia.
    const registros = await contexto.fuente.query<{ id_usuario: string; detalle: { idPedido: string; resultado: string } }[]>(
      "SELECT id_usuario, detalle FROM auditoria WHERE accion = 'PAGO_VERIFICADO' ORDER BY fecha",
    );
    expect(registros.map((r) => [r.id_usuario, r.detalle.idPedido, r.detalle.resultado])).toEqual([
      [vendedor.usuario.id, pedido.id, 'RECHAZADO'],
      [vendedor.usuario.id, pedido.id, 'CONFIRMADO'],
    ]);
    expect(await contar('auditoria', "detalle::text LIKE '%no aparece%' OR detalle::text LIKE '%REF-2%'")).toBe(0);
  });

  it('D-189: al cancelar con un pago, queda por resolver la devolución y solo el Vendedor la cierra', async () => {
    const { pedido, pago } = await pedidoEnRevisionDePago();
    const pendientes = async () =>
      ((await con(http().get('/api/v1/vendedor/devoluciones'), vendedor).expect(200)).body as { elementos: unknown[] })
        .elementos;
    const resolver = (sesion: Sesion, resultado: string) =>
      con(http().post(`/api/v1/pagos/${pago.id}/devolucion`), sesion).send({ resultado });
    expect(await pendientes()).toEqual([]);
    await resolver(vendedor, 'DEVUELTO').expect(409);

    await con(http().post(`/api/v1/pedidos/${pedido.id}/cancelar`), ana).send({ idCambio: randomUUID() }).expect(200);
    expect(await pendientes()).toEqual([expect.objectContaining({ pagoId: pago.id, pedidoId: pedido.id })]);
    await con(http().get('/api/v1/vendedor/devoluciones'), ana).expect(403);
    await resolver(ana, 'DEVUELTO').expect(403);
    await resolver(vendedor, 'OTRO').expect(400);

    const resuelto = (await resolver(vendedor, 'DEVUELTO').expect(200)).body as { pedido: CuerpoPedido; pago: CuerpoPago };
    expect(resuelto.pedido.estado).toBe('CANCELADO');
    expect(resuelto.pago).toMatchObject({ estado: 'CONFIRMADO', devolucion: 'DEVUELTO' });
    await resolver(vendedor, 'DEVUELTO').expect(409);
    expect(await pendientes()).toEqual([]);
    // El Cliente ve el resultado en su historial.
    const historial = (await con(http().get(`/api/v1/pedidos/${pedido.id}/pagos`), ana).expect(200)).body as {
      elementos: unknown[];
    };
    expect(historial.elementos).toEqual([expect.objectContaining({ devolucion: 'DEVUELTO' })]);
  });

  it('D-191 / D-193 / D-194: efectivo de punta a punta, referencia opcional e imagen repetida', async () => {
    // Sin cuentas bancarias también se puede pagar en efectivo.
    const pedido = await pedir(ana, crema);
    const idCambio = randomUUID();
    const efectivo = () =>
      con(http().post(`/api/v1/pedidos/${pedido.id}/metodo-pago`), ana).send({ idCambio, metodo: 'EFECTIVO' }).expect(200);
    await efectivo();
    expect(((await efectivo()).body as { pedido: CuerpoPedido }).pedido.estado).toBe('PAGO_EN_REVISION');
    const pagos = async (sesion: Sesion, id: string) =>
      ((await con(http().get(`/api/v1/pedidos/${id}/pagos`), sesion).expect(200)).body as { elementos: CuerpoPago[] }).elementos;
    const [pago] = await pagos(ana, pedido.id);
    expect(await pagos(ana, pedido.id)).toHaveLength(1);
    expect(pago).toMatchObject({ metodo: 'EFECTIVO', monto: '19.00', referencia: null, comprobante: null });

    const accion = (nombre: string, sesion = vendedor) => con(http().post(`/api/v1/pagos/${pago?.id}/${nombre}`), sesion).send({});
    const avanzar = (estado: string) =>
      con(http().post(`/api/v1/pedidos/${pedido.id}/avanzar`), vendedor).send({ estado });
    await accion('aceptar-efectivo', ana).expect(403);
    await avanzar('CONFIRMADO').expect(409);
    const aceptado = (await accion('aceptar-efectivo').expect(200)).body as { pedido: CuerpoPedido; pago: CuerpoPago };
    expect(aceptado.pedido.estado).toBe('CONFIRMADO');
    expect(aceptado.pago.porCobrar).toBe(true);
    await avanzar('PREPARADO').expect(200);
    expect(((await avanzar('ENTREGADO').expect(409)).body as { codigo: string }).codigo).toBe('EFECTIVO_POR_COBRAR');
    await accion('cobrar-efectivo').expect(200);
    expect(((await avanzar('ENTREGADO').expect(200)).body as CuerpoPedido).estado).toBe('ENTREGADO');

    // La misma imagen en dos pedidos: el Vendedor ve en cuál se usó; al Cliente se le avisa antes de enviar.
    await guardarCuentas([CUENTA]).expect(200);
    const primero = await pedir(ana, crema, 1);
    const segundo = await pedir(ana, crema, 1);
    for (const p of [primero, segundo]) {
      await elegir(ana, p.id).expect(200);
      await registrar(ana, p.id, { referencia: '' }).expect(201);
    }
    const revision = await con(http().post(`/api/v1/pedidos/${segundo.id}/comprobante/revision`), ana)
      .attach('comprobante', JPG, { filename: 'c.jpg', contentType: 'image/jpeg' })
      .expect(200);
    expect(revision.body).toEqual({ lectura: 'SIN_LEER', repetido: true });
    expect((await pagos(vendedor, primero.id))[0]).toMatchObject({ referencia: null, repetidoEn: null });
    expect((await pagos(vendedor, segundo.id))[0]?.repetidoEn).toMatch(/^P-\d{6}$/);
    expect((await pagos(ana, segundo.id))[0]?.repetidoEn).toBeNull();
  });

  it('D-195 / D-196: delivery dentro del total y pago mixto de punta a punta', async () => {
    await guardarCuentas([CUENTA]).expect(200);
    const informe = async () => (await con(http().get('/api/v1/informes/ventas'), vendedor).expect(200)).body as CuerpoInforme;
    const antes = await informe();
    const pedido = await pedir(ana, crema, 2, { tipo: 'DELIVERY', direccion: 'Calle Olmedo 12', ubicacionPorWhatsapp: false });
    expect(pedido).toMatchObject({ total: '20.50', costoEnvio: '1.50', entrega: { tipo: 'DELIVERY', direccion: 'Calle Olmedo 12' } });
    await elegir(ana, pedido.id).expect(200);
    await registrar(ana, pedido.id, { metodo: 'MIXTO', monto: '20.50' }).expect(400);
    const { pago } = (await registrar(ana, pedido.id, { metodo: 'MIXTO', monto: '12.00' }).expect(201)).body as { pago: CuerpoPago };
    expect(pago).toMatchObject({ metodo: 'MIXTO', monto: '12.00', montoEfectivo: '8.50', montoCoincide: true });

    const accion = (nombre: string, cuerpo = {}) => con(http().post(`/api/v1/pagos/${pago.id}/${nombre}`), vendedor).send(cuerpo);
    const avanzar = (estado: string) => con(http().post(`/api/v1/pedidos/${pedido.id}/avanzar`), vendedor).send({ estado });
    const confirmado = (await accion('confirmar', { verificado: true }).expect(200)).body as { pedido: CuerpoPedido; pago: CuerpoPago };
    expect([confirmado.pedido.estado, confirmado.pago.porCobrar]).toEqual(['PAGO_CONFIRMADO', true]);
    await avanzar('CONFIRMADO').expect(200);
    await avanzar('PREPARADO').expect(200);
    await avanzar('ENTREGADO').expect(409);
    await accion('cobrar-efectivo').expect(200);
    expect((await informe()).resumen.pedidos).toBe(antes.resumen.pedidos);
    await avanzar('ENTREGADO').expect(200);

    // D-200: cuenta al entregarse, con el delivery aparte, la marca del producto y el pago mixto repartido.
    const despues = await informe();
    const suben = (de: (i: CuerpoInforme) => string) => (Number(de(despues)) - Number(de(antes))).toFixed(2);
    expect(despues.resumen.pedidos - antes.resumen.pedidos).toBe(1);
    expect([suben((i) => i.resumen.ventas), suben((i) => i.resumen.delivery)]).toEqual(['19.00', '1.50']);
    expect([suben((i) => i.cobrado.transferencia), suben((i) => i.cobrado.efectivo)]).toEqual(['12.00', '8.50']);
    expect(despues.marcas.every((m) => m.marca !== null)).toBe(true);
    await con(http().get('/api/v1/informes/ventas'), ana).expect(403);
    await http().get('/api/v1/informes/ventas').expect(401);
    await con(http().get('/api/v1/informes/ventas?mes=2099-01'), vendedor).expect(400);
  });

  it('D-197 / D-198: la encomienda se paga aparte y no admite todo en efectivo', async () => {
    const pedido = await pedir(ana, crema, 2, { tipo: 'ENCOMIENDA', destino: 'Loja' });
    expect(pedido.total).toBe('19.00');
    const efectivo = con(http().post(`/api/v1/pedidos/${pedido.id}/metodo-pago`), ana).send({ idCambio: randomUUID(), metodo: 'EFECTIVO' });
    expect(((await efectivo.expect(409)).body as { codigo: string }).codigo).toBe('EFECTIVO_ENCOMIENDA');
    const anotar = (sesion: Sesion, costo: string | null) =>
      con(http().put(`/api/v1/pedidos/${pedido.id}/costo-encomienda`), sesion).send({ costo });
    await anotar(ana, '4.50').expect(403);
    await anotar(vendedor, '0').expect(400);
    expect((await anotar(vendedor, '4.50').expect(200)).body).toMatchObject({ total: '19.00', entrega: { costoEncomienda: '4.50' } });
    expect((await anotar(vendedor, null).expect(200)).body).toMatchObject({ entrega: { costoEncomienda: null } });
  });

  it('CA-21 / RN-17: el Vendedor avanza en orden hasta Entregado; sin pago no hay Confirmado', async () => {
    const recibido = await pedir(ana, crema);
    const sinPago = await con(http().post(`/api/v1/pedidos/${recibido.id}/avanzar`), vendedor)
      .send({ estado: 'CONFIRMADO' })
      .expect(409);
    expect((sinPago.body as { codigo: string }).codigo).toBe('TRANSICION_NO_PERMITIDA');

    const { pedido, pago } = await pedidoEnRevisionDePago();
    await con(http().post(`/api/v1/pagos/${pago.id}/confirmar`), vendedor).send({ verificado: true }).expect(200);
    const avanzar = (estado: string, sesion = vendedor) =>
      con(http().post(`/api/v1/pedidos/${pedido.id}/avanzar`), sesion).send({ estado });

    await avanzar('PREPARADO').expect(409);
    await avanzar('CONFIRMADO', ana).expect(403);
    await avanzar('PAGADO').expect(400);
    for (const estado of ['CONFIRMADO', 'PREPARADO', 'ENTREGADO']) {
      expect(((await avanzar(estado).expect(200)).body as CuerpoPedido).estado).toBe(estado);
    }
    // Entregado es final para cancelar (PA-04).
    await con(http().post(`/api/v1/pedidos/${pedido.id}/cancelar`), ana).send({ idCambio: randomUUID() }).expect(409);
    expect(await contar('auditoria', "accion = 'PEDIDO_ESTADO_CAMBIADO' AND id_entidad = $1", [pedido.id])).toBe(7);
  });

  it('D-147 / RN-17: con unidades sin apartar no hay Confirmado; al reponer, se apartan y el aviso se quita', async () => {
    await guardarCuentas([CUENTA]).expect(200);
    // Hay 1 labial y Ana pide 2: queda 1 apartado, la línea sin stock y el pedido en revisión.
    const pedido = await pedir(ana, labial);
    expect(pedido.lineas?.[0]).toMatchObject({ senal: 'SIN_STOCK', cantidadReservada: 1 });
    // El Vendedor propone esperar: no hay stock, así que el aviso sigue y Ana puede pagar.
    const resuelto = (
      await con(http().post(`/api/v1/pedidos/${pedido.id}/revision`), vendedor)
        .send({ nota: 'Llega el 20 de diciembre' })
        .expect(200)
    ).body as CuerpoPedido;
    expect(resuelto.enRevision).toBe(false);
    expect(resuelto.lineas?.[0]).toMatchObject({ senal: 'SIN_STOCK', cantidadReservada: 1 });
    await elegir(ana, pedido.id).expect(200);
    const { pago } = (await registrar(ana, pedido.id).expect(201)).body as { pago: CuerpoPago };
    await con(http().post(`/api/v1/pagos/${pago.id}/confirmar`), vendedor).send({ verificado: true }).expect(200);

    const avanzar = () =>
      con(http().post(`/api/v1/pedidos/${pedido.id}/avanzar`), vendedor).send({ estado: 'CONFIRMADO' });
    const sinStock = await avanzar().expect(409);
    expect((sinStock.body as { codigo: string; mensaje: string }).codigo).toBe('FALTA_STOCK');
    expect((sinStock.body as { mensaje: string }).mensaje).toContain('1 de «Labial rojo»');

    // Llega la mercadería: el Vendedor suma 1 y ya puede confirmar; la línea queda completa.
    await con(http().put(`/api/v1/inventario/${labial}`), vendedor).send({ cantidad: 1, motivo: 'REPOSICION' }).expect(200);
    const confirmado = (await avanzar().expect(200)).body as CuerpoPedido;
    expect(confirmado.estado).toBe('CONFIRMADO');
    expect(confirmado.lineas?.[0]).toMatchObject({ senal: null, cantidadReservada: 2 });
    const [existencia] = await contexto.fuente.query<{ cantidad: number }[]>(
      'SELECT cantidad FROM existencias WHERE id_producto = $1',
      [labial],
    );
    expect(Number(existencia?.cantidad)).toBe(0);
  });
});
