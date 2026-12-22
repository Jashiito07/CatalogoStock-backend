import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import { type LineaPedido, Pedido } from '../../dominio/pedido.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import type { Conflicto } from '../puertos/pedidos.puertos.js';
import { OyentesCancelacion } from '../oyentes-cancelacion.js';
import { CambiarPedidoCasoUso } from './cambiar-pedido.caso-uso.js';

const AHORA = new Date('2026-12-22T17:00:00Z');
const CLIENTE = { id: 'cliente', rol: 'CLIENTE' } as ActorAutenticado;
const VENDEDOR = { id: 'vendedor', rol: 'VENDEDOR' } as ActorAutenticado;
const PEDIDO = '6f1c8e2a-1b2c-4d3e-8f90-0a1b2c3d4e5f';
const CORTA = '7a2d9f3b-2c3d-4e4f-9a01-1b2c3d4e5f60';
const OTRA = '8b3e0a4c-3d4e-4f50-8b12-2c3d4e5f6071';

const linea = (id: string, extra: Partial<LineaPedido> = {}): LineaPedido => ({
  id,
  posicion: 0,
  tipo: 'INMEDIATA',
  productoId: id,
  catalogoId: null,
  codigos: [],
  nombre: 'Crema',
  precioUnitario: Dinero.desdeTexto('10.00'),
  cantidad: 1,
  cantidadReservada: 1,
  senal: null,
  precioAnterior: null,
  porcentajePromocion: 0,
  ...extra,
});

/** Un pedido con una línea a la que le faltan 2 unidades, sin más stock en el inventario. */
function preparar(enRevision: boolean, estado: EstadoPedido = 'RECIBIDO', completo = false) {
  const pedido = Pedido.reconstituir({
    id: PEDIDO,
    numero: 1,
    idCliente: 'cliente',
    idVendedor: 'vendedor',
    estado,
    enRevision,
    nota: null,
    notaRevision: enRevision ? null : 'Llega el viernes',
    creadoEnDispositivo: AHORA,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    cancelacion: null,
    idPremioFidelidad: null,
    lineas: [linea(CORTA, completo ? {} : { cantidad: 3, senal: 'SIN_STOCK' }), linea(OTRA, { posicion: 1 })],
  });
  const conflictos: Conflicto[] = [];
  const cerrados: string[] = [];
  const avisados: string[] = [];
  const oyentes = new OyentesCancelacion();
  oyentes.registrar({ alCancelarPedido: async (id) => void avisados.push(id),
    antesDeEntregar: async () => {
      throw new Error('Efectivo por cobrar');
    },
  });
  const caso = new CambiarPedidoCasoUso(
    { buscarPorId: async () => pedido, bloquearPorId: async () => pedido, guardar: async () => undefined } as never,
    { buscar: async () => null, registrar: async () => undefined } as never,
    {
      registrar: async (c: Conflicto[]) => void conflictos.push(...c),
      resolverDelPedido: async (id: string) => void cerrados.push(id),
    } as never,
    { liberar: async () => undefined, reservar: async () => 0 } as never,
    { generar: () => 'conflicto' },
    { ahora: () => AHORA },
    { ejecutar: (tarea: () => Promise<unknown>) => tarea() } as never,
    { registrar: async () => undefined } as never,
    undefined,
    oyentes,
  );
  return { caso, conflictos, cerrados, avisados };
}

describe('cambiar un pedido (BE-05, BE-07)', () => {
  it('quitar otro producto no reabre la revisión ni crea un conflicto', async () => {
    const { caso, conflictos } = preparar(false);
    const pedido = await caso.modificar(CLIENTE, PEDIDO, PEDIDO, [{ id: OTRA, cantidad: 0 }]);
    expect(pedido.lineas).toHaveLength(1);
    expect(pedido.enRevision).toBe(false);
    expect(conflictos).toEqual([]);
  });

  it('pedir más unidades de lo que falta vuelve a revisión con su conflicto (RN-12)', async () => {
    const { caso, conflictos } = preparar(false);
    const pedido = await caso.modificar(CLIENTE, PEDIDO, PEDIDO, [{ id: CORTA, cantidad: 5 }]);
    expect(pedido.enRevision).toBe(true);
    expect(conflictos).toMatchObject([{ tipo: 'STOCK', detalle: { solicitada: 5, reservada: 1 } }]);
  });

  it('cancelar quita la marca, devuelve lo apartado y cierra los conflictos', async () => {
    const { caso, cerrados, avisados } = preparar(true);
    const pedido = await caso.cancelar(CLIENTE, PEDIDO, PEDIDO, null);
    expect(pedido).toMatchObject({ estado: 'CANCELADO', enRevision: false });
    expect(pedido.lineas.every((l) => l.cantidadReservada === 0)).toBe(true);
    expect(cerrados).toEqual([PEDIDO]);
    // D-189: el módulo de pagos se entera en la misma transacción.
    expect(avisados).toEqual([PEDIDO]);
  });
});

describe('D-191: pedidos en efectivo', () => {
  it('aceptar el efectivo exige lo mismo que confirmar: sin revisión y con todo apartado (RN-17)', async () => {
    await expect(preparar(true, 'PAGO_EN_REVISION', true).caso.aceptarEfectivo(VENDEDOR, PEDIDO)).rejects.toMatchObject({
      codigo: 'PEDIDO_EN_REVISION',
    });
    await expect(preparar(false, 'PAGO_EN_REVISION').caso.aceptarEfectivo(VENDEDOR, PEDIDO)).rejects.toMatchObject({
      codigo: 'FALTA_STOCK',
    });
    expect((await preparar(false, 'PAGO_EN_REVISION', true).caso.aceptarEfectivo(VENDEDOR, PEDIDO)).estado).toBe('CONFIRMADO');
  });

  it('«avanzar» no salta el pago: una transferencia en revisión sigue sin poder confirmarse', async () => {
    await expect(preparar(false, 'PAGO_EN_REVISION', true).caso.avanzar(VENDEDOR, PEDIDO, 'CONFIRMADO')).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
  });

  it('si el efectivo no se cobró, no pasa a Entregado; a Preparado sí', async () => {
    await expect(preparar(false, 'PREPARADO', true).caso.avanzar(VENDEDOR, PEDIDO, 'ENTREGADO')).rejects.toThrow('por cobrar');
    expect((await preparar(false, 'CONFIRMADO', true).caso.avanzar(VENDEDOR, PEDIDO, 'PREPARADO')).estado).toBe('PREPARADO');
  });
});
