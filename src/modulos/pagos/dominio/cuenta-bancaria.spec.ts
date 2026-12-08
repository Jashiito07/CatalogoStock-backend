import { describe, expect, it } from 'vitest';
import {
  MENSAJE_BANCO,
  MENSAJE_CUENTA_REPETIDA,
  MENSAJE_CUENTAS,
  MENSAJE_IDENTIFICACION,
  MENSAJE_NUMERO,
  MENSAJE_TIPO,
  MENSAJE_TITULAR,
  validarCuentas,
} from './cuenta-bancaria.js';

const CUENTA = {
  banco: '  Banco  Pichincha ',
  tipo: 'AHORROS',
  numero: '2200-123 456',
  titular: 'Carina Quintero',
  identificacion: '1312345678',
};

describe('Cuentas bancarias (D-120)', () => {
  it('limpia y acepta de 0 a 3 cuentas', () => {
    expect(validarCuentas([])).toEqual([]);
    expect(validarCuentas([CUENTA])).toEqual([
      { banco: 'Banco Pichincha', tipo: 'AHORROS', numero: '2200123456', titular: 'Carina Quintero', identificacion: '1312345678' },
    ]);
    const tres = [CUENTA, { ...CUENTA, numero: '111111' }, { ...CUENTA, numero: '222222', identificacion: '1312345678001' }];
    expect(validarCuentas(tres)).toHaveLength(3);
    expect(() => validarCuentas([...tres, { ...CUENTA, numero: '333333' }])).toThrow(MENSAJE_CUENTAS);
    expect(() => validarCuentas('cuenta')).toThrow(MENSAJE_CUENTAS);
  });

  it('valida cada campo e indica cuál', () => {
    expect(() => validarCuentas([{ ...CUENTA, banco: 'B' }])).toThrow(MENSAJE_BANCO);
    expect(() => validarCuentas([{ ...CUENTA, tipo: 'NOMINA' }])).toThrow(MENSAJE_TIPO);
    expect(() => validarCuentas([{ ...CUENTA, numero: '12A45' }])).toThrow(MENSAJE_NUMERO);
    expect(() => validarCuentas([{ ...CUENTA, titular: 'Al' }])).toThrow(MENSAJE_TITULAR);
    expect(() => validarCuentas([{ ...CUENTA, identificacion: '12345' }])).toThrow(MENSAJE_IDENTIFICACION);
  });

  it('no repite el mismo banco y número', () => {
    expect(() => validarCuentas([CUENTA, { ...CUENTA, banco: 'banco pichincha' }])).toThrow(MENSAJE_CUENTA_REPETIDA);
  });
});
