import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../compartido/dominio/dinero.js';
import { MENSAJE_DEVOLUCION, MOTIVO_SIN_DINERO, Pago, validarResultadoDevolucion } from './pago.js';

const AHORA = new Date('2026-12-22T17:00:00Z');
const pago = () =>
  Pago.registrar({
    id: 'pago',
    idPedido: 'pedido',
    idCliente: 'cliente',
    idVendedor: 'vendedor',
    idCambio: 'cambio',
    metodo: 'TRANSFERENCIA',
    monto: Dinero.desdeTexto('10.00'),
    totalPedido: Dinero.desdeTexto('10.00'),
    fecha: '2026-12-22',
    referencia: 'ABC',
    comprobante: { nombreArchivo: 'x.png', tipo: 'image/png', tamanioBytes: 10 },
    creadoEn: AHORA,
  });

describe('D-189: devolución al cancelar un pedido pagado', () => {
  it('en revisión o confirmado queda pendiente; rechazado no debe nada', () => {
    expect(pago().devolucion).toBeNull();
    expect(pago().alCancelarPedido().devolucion).toBe('PENDIENTE');
    expect(pago().confirmar('vendedor', AHORA).alCancelarPedido()).toMatchObject({ estado: 'CONFIRMADO', devolucion: 'PENDIENTE' });
    expect(pago().rechazar('vendedor', 'No llegó', AHORA).alCancelarPedido().devolucion).toBeNull();
  });

  it('un pago en revisión queda cerrado: confirmado si se devolvió, rechazado si no llegó', () => {
    const pendiente = pago().alCancelarPedido();
    expect(pendiente.resolverDevolucion('DEVUELTO', 'vendedor', AHORA)).toMatchObject({
      estado: 'CONFIRMADO',
      devolucion: 'DEVUELTO',
      devolucionPor: 'vendedor',
      devolucionEn: AHORA,
      revisadoEn: AHORA,
    });
    expect(pendiente.resolverDevolucion('SIN_DINERO', 'vendedor', AHORA)).toMatchObject({
      estado: 'RECHAZADO',
      motivoRechazo: MOTIVO_SIN_DINERO,
      devolucion: 'SIN_DINERO',
    });
  });

  it('si el Vendedor ya confirmó el dinero, no puede decir que no llegó', () => {
    const confirmado = pago().confirmar('vendedor', AHORA).alCancelarPedido();
    expect(() => confirmado.resolverDevolucion('SIN_DINERO', 'vendedor', AHORA)).toThrow('solo puedes marcarlo como devuelto');
    expect(confirmado.resolverDevolucion('DEVUELTO', 'vendedor', AHORA).devolucion).toBe('DEVUELTO');
  });

  it('no se resuelve dos veces ni sin cancelar', () => {
    const resuelto = pago().alCancelarPedido().resolverDevolucion('DEVUELTO', 'vendedor', AHORA);
    for (const p of [pago(), resuelto]) {
      expect(() => p.resolverDevolucion('DEVUELTO', 'vendedor', AHORA)).toThrow('no tiene una devolución');
    }
    expect(() => validarResultadoDevolucion('PENDIENTE')).toThrow(MENSAJE_DEVOLUCION);
  });
});
