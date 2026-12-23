import { describe, expect, it } from 'vitest';
import { DatosInvalidosError } from '../../../compartido/dominio/errores.js';
import { Mes } from './mes.js';

const AHORA = new Date('2026-12-23T12:00:00Z');

describe('Mes (D-200)', () => {
  it('empieza y termina a la medianoche de Ecuador', () => {
    const mes = Mes.validar('2026-12', AHORA);
    expect(mes.desde.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(mes.hasta.toISOString()).toBe('2027-01-01T05:00:00.000Z');
  });

  it('la noche del 30 de noviembre en Ecuador sigue siendo noviembre aunque en UTC ya sea diciembre', () => {
    expect(Mes.de(new Date('2026-12-01T03:00:00Z')).aTexto()).toBe('2026-11');
    expect(Mes.de(new Date('2026-12-01T05:00:00Z')).aTexto()).toBe('2026-12');
  });

  it('el anterior a enero es diciembre del otro año', () => {
    expect(Mes.validar('2026-01', AHORA).anterior().aTexto()).toBe('2025-12');
  });

  it('sin dato usa el mes actual', () => {
    expect(Mes.validar(undefined, AHORA).aTexto()).toBe('2026-12');
  });

  it.each(['2027-01', '2026-13', '2026-1', 'diciembre', '', ['2026-12'], 202612])('rechaza %j', (entrada) => {
    expect(() => Mes.validar(entrada, AHORA)).toThrow(DatosInvalidosError);
  });
});
