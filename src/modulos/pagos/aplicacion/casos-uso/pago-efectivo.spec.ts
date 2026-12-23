import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import { type Destinatario, Pedido } from '../../../pedidos/dominio/pedido.js';
import type { Entrega } from '../../../pedidos/dominio/entrega.js';
import type { EstadoPedido } from '../../../pedidos/index.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { LecturaComprobante } from '../../dominio/lectura-comprobante.js';
import type { Pago } from '../../dominio/pago.js';
import type { BusquedaRepetido } from '../puertos/pagos.puertos.js';
import { PagosCasoUso } from './pagos.caso-uso.js';

const AHORA = new Date('2026-12-22T17:00:00Z');
const CLIENTE = { id: 'cliente', rol: 'CLIENTE' } as ActorAutenticado;
const VENDEDOR = { id: 'vendedor', rol: 'VENDEDOR' } as ActorAutenticado;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const cambio = (n: number) => `6f1c8e2a-1b2c-4d3e-8f90-0a1b2c3d4e${String(n).padStart(2, '0')}`;
const comprobante = (n: number) => ({ idCambio: cambio(n), monto: '10.00', fecha: '2026-12-22', referencia: '', contenido: PNG });

/** Pedidos y pagos en memoria, con la máquina de estados real. */
function preparar(opciones: { estado?: EstadoPedido; destinatario?: Destinatario; entrega?: Entrega; texto?: string | null } = {}) {
  const pedidos = new Map<string, Pedido>();
  const agregar = (id: string, numero: number, estado: EstadoPedido) =>
    pedidos.set(
      id,
      Pedido.reconstituir({
        id,
        numero,
        idCliente: 'cliente',
        idVendedor: 'vendedor',
        estado,
        enRevision: false,
        nota: null,
        destinatario: opciones.destinatario ?? null,
        entrega: opciones.entrega ?? null,
        notaRevision: null,
        creadoEnDispositivo: AHORA,
        creadoEn: AHORA,
        actualizadoEn: AHORA,
        cancelacion: null,
        idPremioFidelidad: null,
        lineas: [
          {
            id: 'linea',
            posicion: 0,
            tipo: 'INMEDIATA',
            productoId: 'producto',
            catalogoId: null,
            codigos: [],
            nombre: 'Crema',
            precioUnitario: Dinero.desdeTexto('10.00'),
            cantidad: 1,
            cantidadReservada: 1,
            senal: null,
            precioAnterior: null,
            porcentajePromocion: 0,
          },
        ],
      }),
    );
  agregar('pedido', 1, opciones.estado ?? 'RECIBIDO');
  agregar('otro', 2, 'PENDIENTE_PAGO');
  const pagos = new Map<string, Pago>();
  const lecturas: LecturaComprobante[] = [];
  let leidas = 0;
  let siguiente = 0;
  const mover = (p: Pedido, hacia: EstadoPedido, quien: 'CLIENTE' | 'VENDEDOR', efectivo = false) => {
    const nuevo = p.transicionar(hacia, quien, AHORA, efectivo);
    pedidos.set(p.id, nuevo);
    return nuevo;
  };
  const caso = new PagosCasoUso(
    {
      buscar: async (id) => pedidos.get(id) ?? null,
      bloquear: async (id) => pedidos.get(id) ?? null,
      cambiarEstado: async (p, hacia, quien) => mover(p, hacia, quien),
      aceptarEfectivo: async (_actor, id) => mover(pedidos.get(id)!, 'CONFIRMADO', 'VENDEDOR', true),
    },
    {
      buscarPorIdCambio: async (id: string) => [...pagos.values()].find((p) => p.idCambio === id) ?? null,
      buscarPorId: async (id: string) => pagos.get(id) ?? null,
      bloquearPorId: async (id: string) => pagos.get(id) ?? null,
      listarDelPedido: async (id: string) => [...pagos.values()].filter((p) => p.idPedido === id),
      guardar: async (p: Pago) => void pagos.set(p.id, p),
      buscarRepetido: async (d: BusquedaRepetido) =>
        [...pagos.values()].find((p) => p.comprobante?.huella === d.huella && p.idPedido !== d.idPedido) ?? null,
      guardarLectura: async (_id: string, l: LecturaComprobante) => void lecturas.push(l),
    } as never,
    { listar: async () => [] } as never,
    { guardar: async () => undefined, eliminar: async () => undefined } as never,
    { generar: () => `pago${++siguiente}` },
    { ahora: () => AHORA },
    { ejecutar: (tarea: () => Promise<unknown>) => tarea() } as never,
    { registrar: async () => undefined } as never,
    {
      leer: async () => {
        leidas++;
        if (opciones.texto === undefined) throw new Error('sin lector');
        return opciones.texto;
      },
    },
  );
  const elegir = (n = 1) => caso.elegirMetodo(CLIENTE, 'pedido', cambio(n), 'EFECTIVO');
  return { caso, pagos, lecturas, elegir, leidas: () => leidas };
}

describe('D-191: pagar en efectivo al recibir', () => {
  it('el Cliente lo pide y queda esperando al Vendedor, aunque no haya cuentas bancarias', async () => {
    const { elegir, pagos } = preparar();
    expect((await elegir()).pedido.estado).toBe('PAGO_EN_REVISION');
    const [pago] = pagos.values();
    expect(pago).toMatchObject({ metodo: 'EFECTIVO', estado: 'EN_REVISION', comprobante: null, referencia: null, porCobrar: false });
    expect(pago.monto.aTexto()).toBe('10.00');
  });

  it('reenviar el mismo cambio no crea otro pago (RNF-07)', async () => {
    const { elegir, pagos } = preparar();
    await elegir();
    expect((await elegir()).pedido.estado).toBe('PAGO_EN_REVISION');
    expect(pagos.size).toBe(1);
  });

  it('aceptar lo deja Confirmado y por cobrar; sin cobrar no se entrega (RN-17)', async () => {
    const { caso, elegir } = preparar();
    await elegir();
    await expect(caso.confirmar(VENDEDOR, 'pago1', true)).rejects.toMatchObject({ codigo: 'METODO_DEL_PAGO' });
    await expect(caso.cobrarEfectivo(VENDEDOR, 'pago1')).rejects.toMatchObject({ codigo: 'EFECTIVO_NO_COBRABLE' });
    const { pedido, pago } = await caso.aceptarEfectivo(VENDEDOR, 'pago1');
    expect(pedido.estado).toBe('CONFIRMADO');
    expect(pago.porCobrar).toBe(true);
    await expect(caso.antesDeEntregar('pedido')).rejects.toMatchObject({ codigo: 'EFECTIVO_POR_COBRAR' });

    const cobrado = await caso.cobrarEfectivo(VENDEDOR, 'pago1');
    expect(cobrado.pago).toMatchObject({ porCobrar: false, cobradoPor: 'vendedor', cobradoEn: AHORA });
    expect((await caso.cobrarEfectivo(VENDEDOR, 'pago1')).pago).toBe(cobrado.pago);
    await expect(caso.antesDeEntregar('pedido')).resolves.toBeUndefined();
  });

  it('solo el Vendedor del pedido acepta y cobra', async () => {
    const { caso, elegir } = preparar();
    await elegir();
    for (const actor of [CLIENTE, { id: 'ajeno', rol: 'VENDEDOR' } as ActorAutenticado]) {
      await expect(caso.aceptarEfectivo(actor, 'pago1')).rejects.toMatchObject({ codigo: 'PAGO_NO_ENCONTRADO' });
      await expect(caso.cobrarEfectivo(actor, 'pago1')).rejects.toMatchObject({ codigo: 'PAGO_NO_ENCONTRADO' });
    }
  });

  it('«Pedir transferencia» lo rechaza y el Cliente vuelve a elegir (PA-05)', async () => {
    const { caso, elegir, pagos } = preparar();
    await elegir();
    expect((await caso.rechazar(VENDEDOR, 'pago1', 'Prefiero una transferencia')).pedido.estado).toBe('PAGO_RECHAZADO');
    expect((await elegir(2)).pedido.estado).toBe('PAGO_EN_REVISION');
    expect(pagos.size).toBe(2);
  });

  it('D-189: al cancelar solo hay algo que devolver si ya se cobró', async () => {
    const { caso, elegir, pagos } = preparar();
    await elegir();
    await caso.alCancelarPedido('pedido');
    await caso.aceptarEfectivo(VENDEDOR, 'pago1');
    await caso.alCancelarPedido('pedido');
    expect(pagos.get('pago1')?.devolucion).toBeNull();
    await caso.cobrarEfectivo(VENDEDOR, 'pago1');
    await caso.alCancelarPedido('pedido');
    expect(pagos.get('pago1')?.devolucion).toBe('PENDIENTE');
  });

  it('D-192: un pedido para otra persona no se paga en efectivo', async () => {
    const { elegir, pagos } = preparar({ destinatario: { nombre: 'Ana', telefono: '+593991234567', ciudad: 'Quito' } as Destinatario });
    await expect(elegir()).rejects.toMatchObject({ codigo: 'EFECTIVO_OTRA_PERSONA' });
    expect(pagos.size).toBe(0);
  });

  it('un pago en efectivo no tiene comprobante que abrir', async () => {
    const { caso, elegir } = preparar();
    await elegir();
    await expect(caso.comprobante(VENDEDOR, 'pago1')).rejects.toMatchObject({ codigo: 'PAGO_NO_ENCONTRADO' });
  });
});

const mixto = (n: number, monto = '6.00') => ({ ...comprobante(n), metodo: 'MIXTO', monto });

describe('D-196 y D-198: una parte por transferencia y el resto en efectivo', () => {
  const ana = { nombre: 'Ana', telefono: '+593991234567', ciudad: 'Quito' } as Destinatario;
  const encomienda: Entrega = {
    tipo: 'ENCOMIENDA',
    direccion: null,
    ubicacionPorWhatsapp: false,
    destino: 'Loja',
    transporte: null,
    costo: Dinero.CERO,
    costoEncomienda: null,
  };
  it('el resto lo calcula el servidor; se verifica la transferencia y no se entrega sin cobrar', async () => {
    const { caso } = preparar({ estado: 'PENDIENTE_PAGO', texto: '' });
    const { pago } = await caso.registrar(CLIENTE, 'pedido', mixto(1));
    expect(pago).toMatchObject({ metodo: 'MIXTO', estado: 'EN_REVISION', montoCoincide: true, porCobrar: false });
    expect([pago.monto.aTexto(), pago.efectivo.aTexto()]).toEqual(['6.00', '4.00']);
    expect(() => caso.confirmar(VENDEDOR, 'pago1', false)).toThrow('revisaste en tu cuenta');
    const confirmado = await caso.confirmar(VENDEDOR, 'pago1', true);
    expect([confirmado.pedido.estado, confirmado.pago.porCobrar]).toEqual(['PAGO_CONFIRMADO', true]);
    await expect(caso.antesDeEntregar('pedido')).rejects.toThrow('$4.00');
    // Todavía no está Confirmado: el efectivo se recibe al entregar.
    await expect(caso.cobrarEfectivo(VENDEDOR, 'pago1')).rejects.toMatchObject({ codigo: 'EFECTIVO_NO_COBRABLE' });
  });

  it('transferir todo o más no es un pago mixto', async () => {
    const { caso, pagos } = preparar({ estado: 'PENDIENTE_PAGO', texto: '' });
    for (const monto of ['10.00', '12.00']) {
      await expect(caso.registrar(CLIENTE, 'pedido', mixto(1, monto))).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    }
    await expect(caso.registrar(CLIENTE, 'pedido', { ...mixto(1), metodo: 'EFECTIVO' })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    expect(pagos.size).toBe(0);
  });

  it('vale para otra persona y para encomienda; todo en efectivo, no', async () => {
    for (const opciones of [{ destinatario: ana }, { entrega: encomienda }]) {
      const { caso } = preparar({ ...opciones, estado: 'PENDIENTE_PAGO', texto: '' });
      expect((await caso.registrar(CLIENTE, 'pedido', mixto(1))).pago.metodo).toBe('MIXTO');
    }
    await expect(preparar({ entrega: encomienda }).elegir()).rejects.toMatchObject({ codigo: 'EFECTIVO_ENCOMIENDA' });
  });

  it('D-189: al cancelar se devuelve lo transferido, y el efectivo solo si se recibió', async () => {
    const { caso, pagos } = preparar({ estado: 'PENDIENTE_PAGO', texto: '' });
    const { pago } = await caso.registrar(CLIENTE, 'pedido', mixto(1));
    const confirmado = pago.confirmar('vendedor', AHORA);
    expect(confirmado.alCancelarPedido()).toMatchObject({ devolucion: 'PENDIENTE', porCobrar: false });
    expect(confirmado.alCancelarPedido().montoRecibido.aTexto()).toBe('6.00');
    expect(() => confirmado.alCancelarPedido().cobrarEfectivo('vendedor', AHORA)).toThrow('efectivo por cobrar');
    const cobrado = confirmado.cobrarEfectivo('vendedor', AHORA);
    expect(cobrado.alCancelarPedido().montoRecibido.aTexto()).toBe('10.00');
    await caso.alCancelarPedido('pedido');
    expect(pagos.get('pago1')?.devolucion).toBe('PENDIENTE');
    expect(pago.alCancelarPedido().resolverDevolucion('SIN_DINERO', 'vendedor', AHORA).estado).toBe('RECHAZADO');
  });
});

describe('D-193 y D-194: referencia opcional y avisos del comprobante', () => {
  it('sin referencia se registra; la lectura se anota y no bloquea (RN-01)', async () => {
    const { caso, lecturas, leidas } = preparar({ estado: 'PENDIENTE_PAGO', texto: 'Labial rojo' });
    expect(await caso.revisarComprobante(CLIENTE, 'pedido', PNG)).toEqual({ lectura: 'NO_PARECE', repetido: false });
    const { pedido, pago } = await caso.registrar(CLIENTE, 'pedido', comprobante(1));
    expect(pedido.estado).toBe('PAGO_EN_REVISION');
    expect(pago.referencia).toBeNull();
    await expect.poll(() => lecturas).toEqual(['NO_PARECE']);
    // La misma imagen se lee una sola vez.
    expect(leidas()).toBe(1);
  });

  it('si el lector falla, el pago entra igual y no se acusa al Cliente', async () => {
    const { caso, lecturas } = preparar({ estado: 'PENDIENTE_PAGO' });
    expect((await caso.registrar(CLIENTE, 'pedido', comprobante(1))).creado).toBe(true);
    await expect.poll(() => lecturas).toEqual(['SIN_LEER']);
  });

  it('avisa si la misma imagen ya se usó en otro pedido', async () => {
    const { caso } = preparar({ estado: 'PENDIENTE_PAGO', texto: 'Banco: transferencia $10.00' });
    expect((await caso.registrar(CLIENTE, 'pedido', comprobante(1))).pago.comprobante?.repetidoEn).toBeNull();
    expect(await caso.revisarComprobante(CLIENTE, 'otro', PNG)).toEqual({ lectura: 'PARECE', repetido: true });
    expect((await caso.registrar(CLIENTE, 'otro', comprobante(2))).pago.comprobante?.repetidoEn).toBe(1);
  });

  it('solo el Cliente dueño revisa una imagen', async () => {
    const { caso } = preparar({ texto: '' });
    await expect(caso.revisarComprobante({ id: 'otra', rol: 'CLIENTE' } as ActorAutenticado, 'pedido', PNG)).rejects.toMatchObject({
      codigo: 'PEDIDO_NO_ENCONTRADO',
    });
  });
});
