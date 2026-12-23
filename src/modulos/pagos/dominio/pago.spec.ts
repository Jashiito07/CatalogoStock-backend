import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../compartido/dominio/dinero.js';
import {
  detectarTipoComprobante,
  exigirVerificado,
  MENSAJE_FECHA_ANTERIOR,
  MENSAJE_FECHA_FUTURA,
  MENSAJE_MONTO,
  MENSAJE_MOTIVO,
  MENSAJE_REFERENCIA,
  MENSAJE_VERIFICADO,
  Pago,
  validarFechaTransferencia,
  validarMetodo,
  validarMonto,
  validarMotivoRechazo,
  validarReferencia,
} from './pago.js';

const AHORA = new Date('2026-12-08T20:00:00.000Z'); // 15:00 en Ecuador
const CREADO = new Date('2026-12-06T15:00:00.000Z');

function pago(monto = '25.00', total = '25.00'): Pago {
  return Pago.registrar({
    id: 'pago',
    idPedido: 'pedido',
    idCliente: 'cliente',
    idVendedor: 'vendedor',
    idCambio: 'cambio',
    metodo: 'TRANSFERENCIA',
    monto: Dinero.desdeTexto(monto),
    totalPedido: Dinero.desdeTexto(total),
    fecha: '2026-12-08',
    referencia: '123456',
    comprobante: { nombreArchivo: 'x.jpg', tipo: 'image/jpeg', tamanioBytes: 10 },
    creadoEn: AHORA,
  });
}

describe('Pago (F7, contrato pagos.md)', () => {
  it('RN-01: un pago nace en revisión, nunca confirmado', () => {
    expect(pago().estado).toBe('EN_REVISION');
    expect(pago().revisadoEn).toBeNull();
  });

  it('RN-02 / CA-26: el Vendedor confirma o rechaza una sola vez', () => {
    const confirmado = pago().confirmar('vendedor', AHORA);
    expect(confirmado).toMatchObject({ estado: 'CONFIRMADO', revisadoPor: 'vendedor', revisadoEn: AHORA });
    expect(() => confirmado.rechazar('vendedor', 'No llegó', AHORA)).toThrow('Este pago ya fue revisado.');
    const rechazado = pago().rechazar('vendedor', 'No llegó', AHORA);
    expect(rechazado).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'No llegó' });
    expect(() => rechazado.confirmar('vendedor', AHORA)).toThrow('Este pago ya fue revisado.');
  });

  it('D-123: marca si el monto no coincide con el total', () => {
    expect(pago().montoCoincide).toBe(true);
    expect(pago('24.99').montoCoincide).toBe(false);
  });

  it('RNF-04: solo lo ven el Cliente dueño y el Vendedor', () => {
    expect(pago().puedeVerlo('cliente')).toBe(true);
    expect(pago().puedeVerlo('vendedor')).toBe(true);
    expect(pago().puedeVerlo('otro')).toBe(false);
  });

  it('PA-13: detecta JPG, PNG y PDF por su contenido, no por el nombre', () => {
    expect(detectarTipoComprobante(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectarTipoComprobante(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectarTipoComprobante(new TextEncoder().encode('%PDF-1.7'))).toBe('application/pdf');
    expect(detectarTipoComprobante(new TextEncoder().encode('GIF89a'))).toBeNull();
    expect(detectarTipoComprobante(new Uint8Array())).toBeNull();
  });

  it('valida método, monto, referencia y motivo', () => {
    expect(validarMetodo('TRANSFERENCIA')).toBe('TRANSFERENCIA');
    expect(() => validarMetodo('PAYPHONE')).toThrow('El método de pago debe ser TRANSFERENCIA, EFECTIVO o MIXTO.');
    expect(validarMonto(' 25.5 ').aTexto()).toBe('25.50');
    for (const malo of ['0', '0.00', '-1', '100000', '12,50', 12.5]) {
      expect(() => validarMonto(malo)).toThrow(MENSAJE_MONTO);
    }
    expect(validarMetodo('EFECTIVO')).toBe('EFECTIVO');
    expect(validarReferencia(' 0012-34/5 ')).toBe('0012-34/5');
    // D-193: opcional.
    for (const vacia of [undefined, null, '', '   ']) {
      expect(validarReferencia(vacia)).toBeNull();
    }
    expect(() => validarReferencia('ab')).toThrow(MENSAJE_REFERENCIA);
    expect(() => validarReferencia('con espacio')).toThrow(MENSAJE_REFERENCIA);
    expect(validarMotivoRechazo('  No  llegó  ')).toBe('No llegó');
    expect(() => validarMotivoRechazo('no')).toThrow(MENSAJE_MOTIVO);
  });

  it('la fecha no es futura (hora de Ecuador) ni anterior al pedido', () => {
    expect(validarFechaTransferencia('2026-12-08', CREADO, AHORA)).toBe('2026-12-08');
    expect(validarFechaTransferencia('2026-12-06', CREADO, AHORA)).toBe('2026-12-06');
    expect(() => validarFechaTransferencia('2026-12-09', CREADO, AHORA)).toThrow(MENSAJE_FECHA_FUTURA);
    expect(() => validarFechaTransferencia('2026-12-05', CREADO, AHORA)).toThrow(MENSAJE_FECHA_ANTERIOR);
    expect(() => validarFechaTransferencia('2026-02-30', CREADO, AHORA)).toThrow('Escribe la fecha de la transferencia (AAAA-MM-DD).');
    // 23:30 del 8 en Ecuador ya es el 9 en UTC: el 9 todavía es futuro.
    expect(() =>
      validarFechaTransferencia('2026-12-09', CREADO, new Date('2026-12-09T04:30:00.000Z')),
    ).toThrow(MENSAJE_FECHA_FUTURA);
  });

  it('RN-02: confirmar exige declarar la verificación', () => {
    expect(() => exigirVerificado(true)).not.toThrow();
    expect(() => exigirVerificado('true')).toThrow(MENSAJE_VERIFICADO);
  });
});
