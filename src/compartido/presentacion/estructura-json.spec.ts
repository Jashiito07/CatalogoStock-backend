import {
  PROFUNDIDAD_MAXIMA_JSON,
  revisarEstructuraJson,
} from './estructura-json.js';

function anidado(niveles: number): unknown {
  let valor: unknown = 1;
  for (let i = 0; i < niveles; i++) {
    valor = { a: valor };
  }
  return valor;
}

describe('S-17 / S-22: revisarEstructuraJson', () => {
  it('acepta cuerpos normales, valores simples y arreglos', () => {
    expect(
      revisarEstructuraJson({ nombre: 'x', lineas: [{ cantidad: 1 }] }),
    ).toBeNull();
    expect(revisarEstructuraJson(undefined)).toBeNull();
    expect(revisarEstructuraJson('texto')).toBeNull();
    expect(revisarEstructuraJson(anidado(PROFUNDIDAD_MAXIMA_JSON))).toBeNull();
  });

  it('rechaza más niveles que el máximo, también con 5000 niveles y arreglos', () => {
    expect(revisarEstructuraJson(anidado(PROFUNDIDAD_MAXIMA_JSON + 1))).toBe(
      'PROFUNDIDAD',
    );
    expect(revisarEstructuraJson(anidado(5000))).toBe('PROFUNDIDAD');
    expect(
      revisarEstructuraJson(JSON.parse('['.repeat(5000) + ']'.repeat(5000))),
    ).toBe('PROFUNDIDAD');
  });

  it.each(['__proto__', 'constructor', 'prototype'])(
    'rechaza la clave %s en cualquier nivel',
    (clave) => {
      const json = '{"a":[{"' + clave + '":{"x":1}}]}';
      expect(revisarEstructuraJson(JSON.parse(json))).toBe('CLAVE_PROHIBIDA');
    },
  );
});
