import { describe, expect, it } from 'vitest';
import {
  ESTADOS_CANCELABLES,
  ESTADOS_PEDIDO,
  type EstadoPedido,
  exigirTransicion,
  puedeTransicionar,
  type ResponsableTransicion,
} from './estado-pedido.js';
import { TransicionNoPermitidaError } from './errores-pedidos.js';

/** Tabla del DERCA (sección 6), sin cancelar: [desde, hacia, responsable]. */
const PERMITIDAS: [EstadoPedido | null, EstadoPedido, ResponsableTransicion][] = [
  [null, 'PENDIENTE_SINCRONIZACION', 'SISTEMA'],
  [null, 'RECIBIDO', 'SISTEMA'],
  ['PENDIENTE_SINCRONIZACION', 'RECIBIDO', 'SISTEMA'],
  ['RECIBIDO', 'PENDIENTE_PAGO', 'CLIENTE'],
  ['PENDIENTE_PAGO', 'PAGO_EN_REVISION', 'CLIENTE'],
  ['PAGO_EN_REVISION', 'PAGO_CONFIRMADO', 'VENDEDOR'],
  ['PAGO_EN_REVISION', 'PAGO_RECHAZADO', 'VENDEDOR'],
  ['PENDIENTE_PAGO', 'PAGO_CONFIRMADO', 'SISTEMA'],
  ['PENDIENTE_PAGO', 'PAGO_RECHAZADO', 'SISTEMA'],
  ['PAGO_RECHAZADO', 'PENDIENTE_PAGO', 'CLIENTE'],
  ['PAGO_CONFIRMADO', 'CONFIRMADO', 'VENDEDOR'],
  ['CONFIRMADO', 'PREPARADO', 'VENDEDOR'],
  ['PREPARADO', 'ENTREGADO', 'VENDEDOR'],
];
const RESPONSABLES: ResponsableTransicion[] = ['SISTEMA', 'CLIENTE', 'VENDEDOR'];

function permitida(desde: EstadoPedido | null, hacia: EstadoPedido, r: ResponsableTransicion): boolean {
  return (
    PERMITIDAS.some(([d, h, rr]) => d === desde && h === hacia && rr === r) ||
    (hacia === 'CANCELADO' && desde !== null && ESTADOS_CANCELABLES.includes(desde) && r !== 'SISTEMA')
  );
}

describe('Máquina de estados del pedido (DERCA §6, RNF-15)', () => {
  it('tiene exactamente los 10 estados del DERCA', () => {
    expect(ESTADOS_PEDIDO).toHaveLength(10);
  });

  it.each(PERMITIDAS)('permite %s → %s (%s)', (desde, hacia, responsable) => {
    expect(puedeTransicionar(desde, hacia, responsable)).toBe(true);
    expect(() => exigirTransicion(desde, hacia, responsable)).not.toThrow();
  });

  it.each(ESTADOS_CANCELABLES.flatMap((desde) => (['CLIENTE', 'VENDEDOR'] as const).map((r) => [desde, r] as const)))(
    'PA-04: %s → CANCELADO por %s',
    (desde, responsable) => {
      expect(puedeTransicionar(desde, 'CANCELADO', responsable)).toBe(true);
    },
  );

  it('PA-04 / D-115: Entregado y Cancelado no se cancelan; Cancelado es final', () => {
    for (const r of RESPONSABLES) {
      expect(puedeTransicionar('ENTREGADO', 'CANCELADO', r)).toBe(false);
      expect(puedeTransicionar('CANCELADO', 'CANCELADO', r)).toBe(false);
      for (const hacia of ESTADOS_PEDIDO) {
        expect(puedeTransicionar('CANCELADO', hacia, r)).toBe(false);
      }
    }
  });

  it('rechaza todas las demás transiciones (CA-21: no se saltan estados)', () => {
    const prohibidas = [null, ...ESTADOS_PEDIDO].flatMap((desde) =>
      ESTADOS_PEDIDO.flatMap((hacia) =>
        RESPONSABLES.filter((r) => !permitida(desde, hacia, r)).map((r) => [desde, hacia, r] as const),
      ),
    );
    expect(prohibidas.length).toBeGreaterThan(300);
    expect(prohibidas.filter(([desde, hacia, r]) => puedeTransicionar(desde, hacia, r))).toEqual([]);
  });

  it('el responsable importa: el Cliente no confirma un pago ni el Vendedor salta a Entregado', () => {
    expect(puedeTransicionar('PAGO_EN_REVISION', 'PAGO_CONFIRMADO', 'CLIENTE')).toBe(false);
    expect(puedeTransicionar('PAGO_CONFIRMADO', 'ENTREGADO', 'VENDEDOR')).toBe(false);
    expect(puedeTransicionar('RECIBIDO', 'CONFIRMADO', 'VENDEDOR')).toBe(false);
  });

  it('D-191: aceptar el efectivo es la única transición que lo exige, y solo la hace el Vendedor', () => {
    const conEfectivo = [null, ...ESTADOS_PEDIDO].flatMap((desde) =>
      ESTADOS_PEDIDO.flatMap((hacia) =>
        RESPONSABLES.filter(
          (r) => puedeTransicionar(desde, hacia, r, true) && !puedeTransicionar(desde, hacia, r),
        ).map((r) => [desde, hacia, r]),
      ),
    );
    expect(conEfectivo).toEqual([['PAGO_EN_REVISION', 'CONFIRMADO', 'VENDEDOR']]);
  });

  it('una transición prohibida falla con 409 TRANSICION_NO_PERMITIDA', () => {
    expect(() => exigirTransicion('ENTREGADO', 'CANCELADO', 'VENDEDOR')).toThrow(TransicionNoPermitidaError);
    expect(() => exigirTransicion('RECIBIDO', 'ENTREGADO', 'VENDEDOR')).toThrow(
      expect.objectContaining({ codigo: 'TRANSICION_NO_PERMITIDA', categoria: 'CONFLICTO' }),
    );
  });
});
