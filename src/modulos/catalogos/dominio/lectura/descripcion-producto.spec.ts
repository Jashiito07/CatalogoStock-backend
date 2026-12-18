import { componerDescripcion, limpiarNombreFragancia, PATRON_NOTAS } from './descripcion-producto.js';

describe('D-153: nombre sin el tipo de fragancia', () => {
  it.each([
    ['Pasión Parfum', 'Pasión', 'Perfume (Parfum)'],
    ['Osadía Infinita Eau de Parfum', 'Osadía Infinita', 'Perfume (Eau de Parfum)'],
    ['Xiss Active Eau de Toilette', 'Xiss Active', 'Fragancia (Eau de Toilette)'],
    ['Cielo EDL Eau de Parfum', 'Cielo', 'Perfume (Eau de Parfum), Edición limitada'],
    ['Solo EDL Parfum', 'Solo', 'Perfume (Parfum), Edición limitada'],
    ['Colonia L’Essence Orquídea Exótica EDL', 'Colonia L’Essence Orquídea Exótica', 'Edición limitada'],
  ])('«%s» → «%s» (%s)', (entrada, nombre, tipo) => {
    expect(limpiarNombreFragancia(entrada)).toEqual({ nombre, tipo });
  });

  it('deja igual los sets, los nombres sin tipo y lo que quedaría vacío', () => {
    const set = 'Set: Temptation Eau de Parfum 50 ml + Jabón Perfumado en Barra 50 g';
    expect(limpiarNombreFragancia(set)).toEqual({ nombre: set, tipo: null });
    expect(limpiarNombreFragancia('Eau Vitale Té Verde')).toEqual({ nombre: 'Eau Vitale Té Verde', tipo: null });
    expect(limpiarNombreFragancia('Yanbal Kids Colonia Niños').tipo).toBeNull();
    expect(limpiarNombreFragancia('Parfum')).toEqual({ nombre: 'Parfum', tipo: null });
  });
});

describe('D-153: descripción breve', () => {
  it('une tipo, contenido y notas sin repetir, con punto final', () => {
    expect(
      componerDescripcion(['Perfume (Eau de Parfum)', 'Cont. 50 ml', 'Con notas de rosa blanca, canela dulce y chocolate.']),
    ).toBe('Perfume (Eau de Parfum). Cont. 50 ml. Con notas de rosa blanca, canela dulce y chocolate.');
    expect(componerDescripcion(['Cont. 50 ml', 'cont. 50 ml', null, ''])).toBe('Cont. 50 ml.');
  });

  it('sin partes devuelve null y nunca pasa de 300 caracteres', () => {
    expect(componerDescripcion([null, undefined, ' '])).toBeNull();
    expect([...(componerDescripcion(['a'.repeat(400)]) ?? '')].length).toBe(300);
  });

  it('reconoce las líneas de notas del aroma', () => {
    expect(PATRON_NOTAS.test('Con notas de rosa blanca')).toBe(true);
    expect(PATRON_NOTAS.test('Aroma ambarado floral')).toBe(true);
    expect(PATRON_NOTAS.test('Familia olfativa: oriental')).toBe(true);
    expect(PATRON_NOTAS.test('Conjunto de regalo')).toBe(false);
  });
});
