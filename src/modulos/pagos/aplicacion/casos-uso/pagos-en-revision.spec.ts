import { describe, expect, it } from 'vitest';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import { Pedido } from '../../../pedidos/dominio/pedido.js';
import type { EstadoPedido } from '../../../pedidos/index.js';
import type { Pago } from '../../dominio/pago.js';
import { PagosCasoUso } from './pagos.caso-uso.js';

const AHORA = new Date('2026-12-22T17:00:00Z');
const CLIENTE = { id: 'cliente', rol: 'CLIENTE' } as ActorAutenticado;
const VENDEDOR = { id: 'vendedor', rol: 'VENDEDOR' } as ActorAutenticado;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const ENTRADA = {
  idCambio: '6f1c8e2a-1b2c-4d3e-8f90-0a1b2c3d4e5f',
  monto: '10.00',
  fecha: '2026-12-22',
  referencia: 'ABC-123',
  contenido: PNG,
};

function preparar(enRevision: boolean, estado: EstadoPedido = 'PENDIENTE_PAGO', previo: Partial<Pago> | null = null) {
  const pedido = Pedido.reconstituir({
    id: 'pedido',
    numero: 1,
    idCliente: 'cliente',
    idVendedor: 'vendedor',
    estado,
    enRevision,
    nota: null,
    notaRevision: null,
    creadoEnDispositivo: AHORA,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    cancelacion: null,
    idPremioFidelidad: null,
    lineas: [],
  });
  const archivos = new Set<string>();
  const pagos: Pago[] = [];
  const caso = new PagosCasoUso(
    {
      buscar: async () => pedido,
      bloquear: async () => pedido,
      cambiarEstado: async (p: Pedido, hacia: EstadoPedido) => p.transicionar(hacia, 'CLIENTE', AHORA),
    } as never,
    {
      buscarPorIdCambio: async () => previo,
      guardar: async (p: Pago) => void pagos.push(p),
      buscarRepetido: async () => null,
      guardarLectura: async () => undefined,
    } as never,
    { listar: async () => [{ banco: 'Banco' }] } as never,
    { guardar: async (n: string) => void archivos.add(n), eliminar: async (n: string) => void archivos.delete(n) } as never,
    { generar: () => 'pago' },
    { ahora: () => AHORA },
    { ejecutar: (tarea: () => Promise<unknown>) => tarea() } as never,
    { registrar: async () => undefined } as never,
    { leer: async () => null },
  );
  return { caso, pagos, archivos };
}

const EN_REVISION = { codigo: 'PEDIDO_EN_REVISION' };

describe('D-124 / BE-05: un pedido en revisión no recibe pagos', () => {
  it('rechaza el comprobante y no deja guardado el archivo', async () => {
    const { caso, pagos, archivos } = preparar(true);
    await expect(caso.registrar(CLIENTE, 'pedido', ENTRADA)).rejects.toMatchObject(EN_REVISION);
    expect(pagos).toEqual([]);
    expect(archivos.size).toBe(0);
  });

  it('sin revisión lo acepta y queda en Pago en revisión (RN-01)', async () => {
    const { caso, pagos } = preparar(false);
    const { pedido } = await caso.registrar(CLIENTE, 'pedido', ENTRADA);
    expect(pedido.estado).toBe('PAGO_EN_REVISION');
    expect(pagos).toHaveLength(1);
  });

  it('reenviar un comprobante ya recibido devuelve el mismo pago (RNF-07)', async () => {
    const { caso } = preparar(true, 'PAGO_EN_REVISION', { id: 'pago', idCliente: 'cliente', idPedido: 'pedido' });
    expect(await caso.registrar(CLIENTE, 'pedido', ENTRADA)).toMatchObject({ creado: false, pago: { id: 'pago' } });
  });

  it('tampoco elige método ni ve las cuentas; el Vendedor sí las ve', async () => {
    const { caso } = preparar(true);
    await expect(caso.elegirMetodo(CLIENTE, 'pedido', ENTRADA.idCambio, 'TRANSFERENCIA')).rejects.toMatchObject(EN_REVISION);
    await expect(caso.transferencia(CLIENTE, 'pedido')).rejects.toMatchObject(EN_REVISION);
    expect((await caso.transferencia(VENDEDOR, 'pedido')).cuentas).toHaveLength(1);
  });

  it('con el comprobante ya enviado, el Cliente sigue viendo los datos de su pago', async () => {
    const { caso } = preparar(true, 'PAGO_EN_REVISION');
    expect((await caso.transferencia(CLIENTE, 'pedido')).cuentas).toHaveLength(1);
  });
});
