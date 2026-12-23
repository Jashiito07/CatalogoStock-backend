import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import request from 'supertest';
import { PlanificadorLecturasEnMemoria } from '../src/modulos/catalogos/infraestructura/lectura/planificador-lecturas.en-memoria.js';
import {
  crearPdfSetCombinacionSintetico,
  crearPdfYanbalSintetico,
} from '../src/modulos/catalogos/infraestructura/pdf/pdf-sintetico.prueba-spec.js';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e de pedidos (F6; contrato pedidos.md; D-113 a D-118) contra `catalogostock_e2e_pruebas` (D-23).
 * Pruebas obligatorias: última unidad con dos clientes (CA-23) y doble envío (RNF-07).
 * Datos ficticios y PDF sintéticos.
 */

const RUTA = '/api/v1/pedidos';
const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Pedidos2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const RAIZ_ALMACENAMIENTO = resolve(process.env.RUTA_ALMACENAMIENTO ?? '');

interface Sesion {
  tokenAcceso: string;
  usuario: { id: string };
}

interface Linea {
  id: string;
  tipo: string;
  nombre: string;
  codigos: string[];
  precioUnitario: string | null;
  cantidad: number;
  total: string;
  cantidadReservada: number | null;
  senal: string | null;
  precioAnterior: string | null;
  porcentajePromocion: number;
  descuentoPromocion: string;
}

interface CuerpoPedido {
  id: string;
  numero: string;
  estado: string;
  enRevision: boolean;
  subtotalInmediata: string;
  subtotalEncargo: string;
  total: string;
  lineas: Linea[];
  cancelacion: { por: string } | null;
  cliente?: { id: string; nombre: string | null; telefono?: string | null };
  notaRevision: string | null;
}

function inmediata(productoId: string, cantidad: number, precioVisto = '10.00') {
  return { tipo: 'INMEDIATA', productoId, cantidad, precioVisto };
}

function encargo(catalogoId: string, codigos: string[], precioVisto: string, cantidad = 1) {
  return { tipo: 'ENCARGO', catalogoId, codigos, cantidad, precioVisto };
}

describe('Pedidos (e2e): F6, RF-PED-01 a RF-PED-08', () => {
  let contexto: AppPruebas;
  let vendedor: Sesion;
  let ana: Sesion;
  let luis: Sesion;
  let crema: string;
  let labial: string;
  let yanbal: string;
  let catalogoYanbal: string;
  let catalogoAvon: string;

  const http = () => request(contexto.app.getHttpServer());
  const con = <T extends { set(c: string, v: string): T }>(s: T, sesion: Sesion) =>
    s.set('Authorization', `Bearer ${sesion.tokenAcceso}`);

  const pedir = (sesion: Sesion, lineas: object[], idCambio = randomUUID()) =>
    con(http().post(RUTA), sesion).send({
      idCambio,
      creadoEnDispositivo: new Date(Date.now() - 60_000).toISOString(),
      lineas,
    });

  async function stock(idProducto: string): Promise<number> {
    const [fila] = await contexto.fuente.query<{ cantidad: number }[]>(
      'SELECT cantidad FROM existencias WHERE id_producto = $1',
      [idProducto],
    );
    return Number(fila?.cantidad);
  }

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

  async function publicar(marcaId: string, pdf: Buffer): Promise<string> {
    const respuesta = await con(http().post('/api/v1/catalogos'), vendedor)
      .field('marcaId', marcaId)
      .field('nombre', 'Campaña 12 · 2026')
      .attach('archivo', pdf, { filename: 'catalogo.pdf', contentType: 'application/pdf' })
      .expect(201);
    await contexto.app.get(PlanificadorLecturasEnMemoria).esperarInactivo();
    return (respuesta.body as { id: string }).id;
  }

  beforeAll(async () => {
    if (!RAIZ_ALMACENAMIENTO.startsWith(resolve(tmpdir()))) {
      throw new Error('RUTA_ALMACENAMIENTO de las pruebas debe ser temporal.');
    }
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.app.get(PlanificadorLecturasEnMemoria).esperarInactivo();
    await rm(RAIZ_ALMACENAMIENTO, { recursive: true, force: true });
    await contexto.limpiar();
    await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      nombre: 'Vendedora de Prueba',
      correo: 'vendedora.pedidos@ejemplo.test',
      telefono: '0987654321',
      clave: CLAVE_VENDEDOR,
    });
    vendedor = (
      await http()
        .post('/api/v1/autenticacion/ingreso/vendedor')
        .send({ correo: 'vendedora.pedidos@ejemplo.test', clave: CLAVE_VENDEDOR })
        .expect(200)
    ).body as Sesion;
    ana = await registrarCliente('Ana Pedidos', 'ana.pedidos@ejemplo.test');
    luis = await registrarCliente('Luis Pedidos', 'luis.pedidos@ejemplo.test');
    const marca = async (nombre: string) =>
      ((await con(http().post('/api/v1/marcas'), vendedor).send({ nombre, color: '#2563EB' }).expect(201)).body as {
        id: string;
      }).id;
    yanbal = await marca('Yanbal');
    const avon = await marca('Avon');
    const producto = async (nombre: string, cantidad: number) => {
      const id = (
        (await con(http().post('/api/v1/productos'), vendedor)
          .send({ nombre, marcaId: yanbal, precio: '10.00', disponibilidad: 'DISPONIBLE' })
          .expect(201)).body as { id: string }
      ).id;
      await con(http().put(`/api/v1/inventario/${id}`), vendedor)
        .send({ cantidad, motivo: 'REPOSICION' })
        .expect(200);
      return id;
    };
    crema = await producto('Crema hidratante', 5);
    labial = await producto('Labial rojo', 1);
    catalogoYanbal = await publicar(yanbal, crearPdfYanbalSintetico());
    catalogoAvon = await publicar(avon, crearPdfSetCombinacionSintetico());
  });

  afterAll(async () => {
    await contexto.app.get(PlanificadorLecturasEnMemoria).esperarInactivo();
    await contexto.cerrar();
  });

  it('RF-PED-01: crea el pedido con nombre y precio del servidor, reserva el stock y separa las secciones', async () => {
    const respuesta = await pedir(ana, [inmediata(crema, 2), encargo(catalogoYanbal, ['43873'], '35.00')]).expect(201);
    const pedido = respuesta.body as CuerpoPedido;

    expect(pedido).toMatchObject({
      numero: 'P-000001',
      estado: 'RECIBIDO',
      enRevision: false,
      subtotalInmediata: '20.00',
      subtotalEncargo: '35.00',
      subtotal: '55.00',
      // D-173: 2 cremas de stock → 10 % en la segunda (1.00); la revista con 1 unidad no descuenta.
      descuentoPromociones: '1.00',
      total: '54.00',
    });
    expect(pedido.lineas.map((l) => [l.porcentajePromocion, l.descuentoPromocion])).toEqual([
      [10, '1.00'],
      [5, '0.00'],
    ]);
    expect(pedido.lineas.map((l) => [l.tipo, l.nombre, l.precioUnitario, l.cantidadReservada, l.senal])).toEqual([
      ['INMEDIATA', 'Crema hidratante', '10.00', 2, null],
      ['ENCARGO', 'Crema Hidratante Mani', '35.00', null, null],
    ]);
    // PA-02: la reserva baja el stock y deja su movimiento.
    expect(await stock(crema)).toBe(3);
    expect(await contar('movimientos_inventario', "motivo = 'RESERVA_PEDIDO' AND nota = 'Pedido P-000001'")).toBe(1);
    expect(await contar('auditoria', "accion = 'PEDIDO_ESTADO_CAMBIADO'")).toBe(1);
  });

  it('RNF-07: el mismo idCambio reenviado (seguido o a la vez) no duplica el pedido ni la reserva', async () => {
    const idCambio = randomUUID();
    const primero = (await pedir(ana, [inmediata(crema, 1)], idCambio).expect(201)).body as CuerpoPedido;
    const repetido = (await pedir(ana, [inmediata(crema, 1)], idCambio).expect(200)).body as CuerpoPedido;
    expect(repetido.id).toBe(primero.id);

    const otro = randomUUID();
    const [a, b] = await Promise.all([pedir(ana, [inmediata(crema, 1)], otro), pedir(ana, [inmediata(crema, 1)], otro)]);
    expect([a.status, b.status].toSorted()).toEqual([200, 201]);
    expect((a.body as CuerpoPedido).id).toBe((b.body as CuerpoPedido).id);

    expect(await contar('pedidos')).toBe(2);
    expect(await stock(crema)).toBe(3);
    // Un idCambio de otra cuenta no se reutiliza.
    await pedir(luis, [inmediata(crema, 1)], idCambio).expect(409);
  });

  it('CA-23 / RN-08: dos pedidos a la vez por la última unidad; el primero reserva y el otro queda en revisión', async () => {
    const [a, b] = await Promise.all([pedir(ana, [inmediata(labial, 1)]), pedir(luis, [inmediata(labial, 1)])]);
    const pedidos = [a.body as CuerpoPedido, b.body as CuerpoPedido];
    const reservado = pedidos.filter((p) => p.lineas[0]?.cantidadReservada === 1);
    const enRevision = pedidos.filter((p) => p.enRevision);

    expect(reservado).toHaveLength(1);
    expect(enRevision).toHaveLength(1);
    expect(enRevision[0]?.lineas[0]).toMatchObject({ senal: 'SIN_STOCK', cantidadReservada: 0 });
    expect(enRevision[0]?.estado).toBe('RECIBIDO');
    expect(await stock(labial)).toBe(0);

    const conflictos = (await con(http().get(`${RUTA}/conflictos`), vendedor).expect(200)).body as {
      elementos: { tipo: string; numero: string }[];
    };
    expect(conflictos.elementos).toEqual([expect.objectContaining({ tipo: 'STOCK', numero: enRevision[0]?.numero })]);

    // RF-PED-08: el Vendedor propone una alternativa y quita la marca; sus conflictos quedan resueltos.
    const resuelto = (
      await con(http().post(`${RUTA}/${enRevision[0]?.id}/revision`), vendedor)
        .send({ nota: 'Llega el 20 de diciembre' })
        .expect(200)
    ).body as CuerpoPedido;
    expect(resuelto).toMatchObject({ enRevision: false, notaRevision: 'Llega el 20 de diciembre' });
    // D-147: sin stock la línea sigue señalada (el Cliente elige esperar o quitarla).
    expect(resuelto.lineas[0]).toMatchObject({ senal: 'SIN_STOCK', cantidadReservada: 0 });
    expect(((await con(http().get(`${RUTA}/conflictos`), vendedor).expect(200)).body as { total: number }).total).toBe(0);
  });

  it('D-147: si el Vendedor ya repuso el stock, al resolver se aparta lo que falta y el aviso se quita', async () => {
    const pedido = (await pedir(ana, [inmediata(labial, 3)]).expect(201)).body as CuerpoPedido;
    expect(pedido.lineas[0]).toMatchObject({ senal: 'SIN_STOCK', cantidadReservada: 1 });
    await con(http().put(`/api/v1/inventario/${labial}`), vendedor).send({ cantidad: 5, motivo: 'REPOSICION' }).expect(200);
    const resuelto = (
      await con(http().post(`${RUTA}/${pedido.id}/revision`), vendedor).send({ nota: 'Ya está en stock' }).expect(200)
    ).body as CuerpoPedido;
    expect(resuelto.enRevision).toBe(false);
    expect(resuelto.lineas[0]).toMatchObject({ senal: null, cantidadReservada: 3 });
    expect(await stock(labial)).toBe(3);
  });

  it('PA-08: si el precio visto es otro, prevalece el del servidor y queda el conflicto', async () => {
    const pedido = (await pedir(ana, [inmediata(crema, 1, '9.50')]).expect(201)).body as CuerpoPedido;
    expect(pedido.lineas[0]).toMatchObject({ precioUnitario: '10.00', precioAnterior: '9.50' });
    expect(pedido.total).toBe('10.00');
    expect(pedido.enRevision).toBe(false);
    expect(await contar('conflictos_sincronizacion', "tipo = 'PRECIO'")).toBe(1);
  });

  it('D-114 / D-111: SET de combinación válido; un código que no está o una parte sola quedan señalados', async () => {
    const pedido = (
      await pedir(ana, [
        encargo(catalogoAvon, ['5104', '4683'], '19.50'),
        encargo(catalogoAvon, ['4683'], '19.50'),
        encargo(catalogoYanbal, ['99999'], '5.00'),
      ]).expect(201)
    ).body as CuerpoPedido;

    expect(pedido.lineas[0]).toMatchObject({
      nombre: expect.stringMatching(/^Set: Rímel/),
      precioUnitario: '19.50',
      senal: null,
      porcentajePromocion: 2,
    });
    expect(pedido.lineas[1]).toMatchObject({ senal: 'CODIGO_NO_VIGENTE', precioUnitario: null, total: '0.00' });
    expect(pedido.lineas[2]).toMatchObject({ senal: 'CODIGO_NO_VIGENTE', nombre: 'Código 99999 (no vigente)' });
    expect(pedido).toMatchObject({ enRevision: true, subtotalEncargo: '19.50' });
    expect(await contar('conflictos_sincronizacion', "tipo = 'CODIGO'")).toBe(2);
  });

  it('D-185 / BE-01: el Vendedor cambia o quita lo que no tiene precio; hasta entonces no resuelve la revisión', async () => {
    const pedido = (
      await pedir(ana, [
        inmediata(crema, 1),
        encargo(catalogoYanbal, ['99999'], '5.00'),
        encargo(catalogoYanbal, ['88888'], '5.00'),
      ]).expect(201)
    ).body as CuerpoPedido;
    const [, porCambiar, porQuitar] = pedido.lineas as { id: string }[];
    const linea = (id: string | undefined) => `${RUTA}/${pedido.id}/lineas/${id}`;
    const resolver = () => con(http().post(`${RUTA}/${pedido.id}/revision`), vendedor).send({ nota: 'Te cambié el producto' });

    expect((await resolver().expect(409)).body.codigo).toBe('LINEA_SIN_PRECIO');
    await con(http().delete(linea(porQuitar?.id)), ana).expect(403);
    const consulta = await con(http().post(`${linea(porCambiar?.id)}/consulta`), vendedor).send({ codigos: ['43873'] }).expect(200);
    expect(consulta.body).toMatchObject({ precioUnitario: '35.00', senal: null });

    // La campaña cambió: el catálogo del pedido quedó archivado y se usa el vigente de la misma marca.
    const nuevo = await publicar(yanbal, crearPdfYanbalSintetico());
    const cambiado = (await con(http().put(linea(porCambiar?.id)), vendedor).send({ codigos: ['43873'] }).expect(200))
      .body as CuerpoPedido;
    expect(cambiado.lineas[1]).toMatchObject({ catalogoId: nuevo, precioUnitario: '35.00', senal: null });
    expect(cambiado).toMatchObject({ enRevision: true, subtotalEncargo: '35.00' });
    const quitado = (await con(http().delete(linea(porQuitar?.id)), vendedor).expect(200)).body as CuerpoPedido;
    expect(quitado.lineas).toHaveLength(2);
    await con(http().delete(linea(porQuitar?.id)), vendedor).expect(404);
    expect(((await resolver().expect(200)).body as CuerpoPedido).enRevision).toBe(false);
  });

  it('D-116 / CA-20: modificar en Recibido recalcula total y reservas; quitar una línea devuelve su stock', async () => {
    const pedido = (await pedir(ana, [inmediata(crema, 2), inmediata(labial, 1)]).expect(201)).body as CuerpoPedido;
    const [lineaCrema, lineaLabial] = pedido.lineas;

    const modificado = (
      await con(http().patch(`${RUTA}/${pedido.id}`), ana)
        .send({ idCambio: randomUUID(), lineas: [{ id: lineaCrema?.id, cantidad: 4 }, { id: lineaLabial?.id, cantidad: 0 }] })
        .expect(200)
    ).body as CuerpoPedido;
    expect(modificado.lineas.map((l) => [l.nombre, l.cantidad, l.cantidadReservada])).toEqual([['Crema hidratante', 4, 4]]);
    // D-173: 4 cremas → 10 % solo en la 2.ª (1.00).
    expect(modificado.total).toBe('39.00');
    expect(await stock(crema)).toBe(1);
    expect(await stock(labial)).toBe(1);

    // Pedir más de lo que hay deja la línea señalada y el pedido en revisión.
    const sinStock = (
      await con(http().patch(`${RUTA}/${pedido.id}`), ana)
        .send({ idCambio: randomUUID(), lineas: [{ id: lineaCrema?.id, cantidad: 9 }] })
        .expect(200)
    ).body as CuerpoPedido;
    expect(sinStock.lineas[0]).toMatchObject({ cantidad: 9, cantidadReservada: 5, senal: 'SIN_STOCK' });
    expect(sinStock.enRevision).toBe(true);

    // Otro Cliente no lo modifica; cancelado ya no se modifica.
    await con(http().patch(`${RUTA}/${pedido.id}`), luis).send({ idCambio: randomUUID(), lineas: [{ id: lineaCrema?.id, cantidad: 1 }] }).expect(404);
    await con(http().post(`${RUTA}/${pedido.id}/cancelar`), ana).send({ idCambio: randomUUID() }).expect(200);
    await con(http().patch(`${RUTA}/${pedido.id}`), ana)
      .send({ idCambio: randomUUID(), lineas: [{ id: lineaCrema?.id, cantidad: 1 }] })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ codigo: 'PEDIDO_NO_MODIFICABLE' }));
  });

  it('CA-22 / D-115: cancelar devuelve la reserva con su movimiento; es idempotente y Cancelado es final', async () => {
    const pedido = (await pedir(ana, [inmediata(crema, 3)]).expect(201)).body as CuerpoPedido;
    expect(await stock(crema)).toBe(2);
    const idCambio = randomUUID();

    const cancelado = (
      await con(http().post(`${RUTA}/${pedido.id}/cancelar`), ana).send({ idCambio, motivo: 'Ya no lo necesito' }).expect(200)
    ).body as CuerpoPedido;
    expect(cancelado).toMatchObject({ estado: 'CANCELADO', cancelacion: { por: 'CLIENTE' } });
    expect(cancelado.lineas[0]?.cantidadReservada).toBe(0);
    expect(await stock(crema)).toBe(5);
    expect(await contar('movimientos_inventario', "motivo = 'LIBERACION_PEDIDO'")).toBe(1);

    await con(http().post(`${RUTA}/${pedido.id}/cancelar`), ana).send({ idCambio }).expect(200);
    expect(await stock(crema)).toBe(5);
    await con(http().post(`${RUTA}/${pedido.id}/cancelar`), vendedor)
      .send({ idCambio: randomUUID() })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ codigo: 'TRANSICION_NO_PERMITIDA' }));

    // El Vendedor también cancela (imposibilidad de atender).
    const otro = (await pedir(luis, [inmediata(crema, 1)]).expect(201)).body as CuerpoPedido;
    const porVendedor = (
      await con(http().post(`${RUTA}/${otro.id}/cancelar`), vendedor).send({ idCambio: randomUUID() }).expect(200)
    ).body as CuerpoPedido;
    expect(porVendedor.cancelacion?.por).toBe('VENDEDOR');
  });

  it('BE-07: al cancelar un pedido en revisión se cierran sus conflictos y se quita la marca', async () => {
    const pedido = (await pedir(ana, [inmediata(crema, 99)]).expect(201)).body as CuerpoPedido;
    expect(pedido.enRevision).toBe(true);
    const abiertos = () => contar('conflictos_sincronizacion', 'id_pedido = $1 AND resuelto_en IS NULL', [pedido.id]);
    expect(await abiertos()).toBe(1);
    const cancelado = (
      await con(http().post(`${RUTA}/${pedido.id}/cancelar`), ana).send({ idCambio: randomUUID() }).expect(200)
    ).body as CuerpoPedido;
    expect(cancelado.enRevision).toBe(false);
    expect(await abiertos()).toBe(0);
  });

  it('BE-02: al eliminar la cuenta, sus pedidos quedan sin nota, destinatario ni motivo; los de otros no cambian', async () => {
    const paraOtra = (sesion: Sesion) =>
      con(http().post(RUTA), sesion)
        .send({
          idCambio: randomUUID(),
          creadoEnDispositivo: new Date(Date.now() - 60_000).toISOString(),
          nota: 'Tocar el timbre de Rosa',
          destinatario: { nombre: 'Rosa Vera', telefono: '0981112233', ciudad: 'Calceta' },
          entrega: { tipo: 'ENCOMIENDA', destino: 'Calceta', transporte: 'Coactur' },
          lineas: [inmediata(crema, 1)],
        })
        .expect(201);
    const deAna = (await paraOtra(ana)).body as CuerpoPedido;
    const deLuis = (await paraOtra(luis)).body as CuerpoPedido;
    await contexto.fuente.query(
      `UPDATE pedidos SET estado = 'CANCELADO', cancelado_por = 'CLIENTE', cancelado_en = now(), motivo_cancelacion = 'Me mudo' WHERE id = $1`,
      [deAna.id],
    );
    await con(http().post('/api/v1/usuarios/yo/eliminacion'), ana).send({ clave: CLAVE }).expect(204);

    const datos = async (id: string) =>
      (
        await contexto.fuente.query<Record<string, unknown>[]>(
          `SELECT nota, destinatario_nombre, destinatario_telefono, destinatario_ciudad, entrega_destino, entrega_transporte, motivo_cancelacion FROM pedidos WHERE id = $1`,
          [id],
        )
      )[0];
    expect(Object.values((await datos(deAna.id)) ?? { x: 1 })).toEqual([null, null, null, null, null, null, null]);
    expect(await datos(deLuis.id)).toMatchObject({ nota: 'Tocar el timbre de Rosa', destinatario_nombre: 'Rosa Vera' });
    expect(await contar('lineas_pedido', 'id_pedido = $1', [deAna.id])).toBe(1);
  });

  it('CA-19: el Cliente ve solo sus pedidos; el Vendedor ve todos con el nombre del Cliente', async () => {
    const deAna = (await pedir(ana, [inmediata(crema, 1)]).expect(201)).body as CuerpoPedido;
    await pedir(luis, [inmediata(crema, 1)]).expect(201);

    await con(http().get(`${RUTA}/${deAna.id}`), luis).expect(404);
    const lista = (await con(http().get(RUTA), ana).expect(200)).body as { elementos: CuerpoPedido[]; total: number };
    expect(lista.total).toBe(1);
    expect(lista.elementos[0]?.cliente).toBeUndefined();

    const delVendedor = (await con(http().get(RUTA), vendedor).expect(200)).body as { elementos: CuerpoPedido[] };
    expect(delVendedor.elementos.map((p) => p.cliente?.nombre).toSorted()).toEqual(['Ana Pedidos', 'Luis Pedidos']);
    // F9 (D-144): el teléfono del Cliente (E.164) solo va en el detalle para el Vendedor, no en la lista.
    expect(delVendedor.elementos.every((p) => p.cliente?.telefono === undefined)).toBe(true);
    const detalle = (await con(http().get(`${RUTA}/${deAna.id}`), vendedor).expect(200)).body as CuerpoPedido;
    expect(detalle.cliente).toEqual({ id: expect.any(String) as string, nombre: 'Ana Pedidos', telefono: '+593991234567' });
    const propio = (await con(http().get(`${RUTA}/${deAna.id}`), ana).expect(200)).body as CuerpoPedido;
    expect(propio.cliente).toBeUndefined();
    const filtrado = (await con(http().get(RUTA).query({ enRevision: 'true' }), vendedor).expect(200)).body as {
      total: number;
    };
    expect(filtrado.total).toBe(0);

    // El Vendedor no crea pedidos; datos inválidos → 400.
    await pedir(vendedor, [inmediata(crema, 1)]).expect(403);
    await pedir(ana, []).expect(400);
    await pedir(ana, [inmediata(crema, 100)]).expect(400);
  });
});
