import { describe, expect, it } from 'vitest';
import { evaluarTexto } from './lectura-comprobante.js';

describe('D-194: qué parece la imagen que subió el Cliente', () => {
  it.each([
    'Banco Pichincha ¡Transferencia exitosa! Monto $ 19.00',
    'TRANSFERENCIA\nREALIZADA valor 25,50',
    'Depósito en cooperativa JEP',
    'DeUna! Enviaste $5 a María',
  ])('parece un comprobante: %s', (texto) => expect(evaluarTexto(texto)).toBe('PARECE'));

  it.each(['', 'Labial rojo mate $ 9.99', 'Hola, ¿cómo estás?', 'Crema 200 ml referencia 5442 valor 12.50'])(
    'no lo parece: «%s»',
    (texto) => expect(evaluarTexto(texto)).toBe('NO_PARECE'),
  );

  it('si no se pudo leer, no se acusa a nadie', () => {
    expect(evaluarTexto(null)).toBe('SIN_LEER');
  });
});
