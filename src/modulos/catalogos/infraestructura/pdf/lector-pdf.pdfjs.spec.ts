import { leerCatalogo } from '../../dominio/lectura/lector-catalogo.js';
import { agruparGirados, LectorPdfPdfjs } from './lector-pdf.pdfjs.js';
import {
  crearPdfDanadoSintetico,
  crearPdfLeonisaSintetico,
  crearPdfSinTextoSintetico,
  crearPdfSintetico,
  crearPdfYanbalSintetico,
} from './pdf-sintetico.prueba-spec.js';

describe('RF-PRO-01: lector de PDF con pdfjs (PDF sintéticos)', () => {
  const lector = new LectorPdfPdfjs();

  it('extrae el texto con posición, de arriba hacia abajo, con sus tildes', async () => {
    const paginas = await lector.leer(crearPdfYanbalSintetico());

    expect(paginas).toHaveLength(1);
    expect(paginas[0]).toMatchObject({ numero: 1, ancho: 510, alto: 708 });
    const textos = paginas[0].bloques.map((b) => b.texto);
    expect(textos.slice(0, 5)).toEqual([
      'Crema Hidratante Mani',
      'OFERTA US$ 35.00',
      'P. Normal US$ 44.00',
      'CÓD. 43873',
      'Pág. 12',
    ]);
    const crema = paginas[0].bloques[0];
    expect(crema.x0).toBeCloseTo(50, 0);
    expect(crema.y1).toBeCloseTo(100, 0);
  });

  it('RF-PRO-01: el PDF sintético de Yanbal con 3 productos produce 3 borradores con las advertencias correctas', async () => {
    const lectura = leerCatalogo(await lector.leer(crearPdfYanbalSintetico()));

    expect(lectura.perfil).toBe('YANBAL');
    expect(
      lectura.borradores.map((b) => ({
        codigo: b.codigo,
        nombre: b.nombre,
        precio: b.precio,
        precioNormal: b.precioNormal,
        advertencias: b.advertencias,
      })),
    ).toEqual([
      {
        codigo: '43873',
        nombre: 'Crema Hidratante Mani',
        precio: '35.00',
        precioNormal: '44.00',
        advertencias: ['PRECIO_EN_OFERTA'],
      },
      {
        codigo: '5054',
        nombre: 'Esmalte Color Rosa',
        precio: null,
        precioNormal: null,
        advertencias: ['SIN_PRECIO'],
      },
      {
        codigo: null,
        nombre: 'Jabón Líquido Avena',
        precio: '5.50',
        precioNormal: null,
        advertencias: ['SIN_CODIGO'],
      },
    ]);
  });

  it('RF-PRO-01: el PDF sintético de Leonisa se lee con su perfil (precio, referencia y descripción)', async () => {
    const lectura = leerCatalogo(await lector.leer(crearPdfLeonisaSintetico()));

    expect(lectura.perfil).toBe('LEONISA');
    // Los productos (con su referencia) y, aparte, cada referencia extra y cada código de color
    // y talla (D-91).
    const principales = lectura.borradores.filter((b) => !b.nombre.includes(' · '));
    expect(principales.map((b) => b.codigo)).toEqual(['091183', '72323']);
    expect(
      lectura.borradores.filter((b) => b.nombre.includes(' · ')).map((b) => [b.codigo, b.nombre]),
    ).toEqual([
      ['21006', 'Magic Corset · Copa B · Blanco · Talla 32'],
      ['21014', 'Magic Corset · Copa B · Blanco · Talla 34'],
      ['091183C', 'Magic Corset · Copa C'],
      ['03525', 'Magic Corset · Copa C · Negro · Talla 36'],
      ['03533', 'Magic Corset · Copa C · Negro · Talla 36'],
    ]);
    lectura.borradores = principales;
    expect(lectura.borradores[0]).toMatchObject({
      codigo: '091183',
      nombre: 'Magic Corset',
      precio: '48.99',
      advertencias: ['VARIAS_REFERENCIAS'],
    });
    expect(lectura.borradores[0].descripcion).toBe(
      'Con arco. Varillas laterales. Multiusos: cruzado. ' +
        'Ref. 091183 / Copa B (tallas 32, 34; Blanco). ' +
        'Ref. 091183C / Copa C (tallas 36; Negro).',
    );
    expect(lectura.borradores[1]).toMatchObject({
      codigo: '72323',
      nombre: 'Panty clásico',
      precio: '12.99',
      precioNormal: '15.99',
      advertencias: ['PRECIO_EN_OFERTA'],
    });
  });

  it('D-46: un PDF dañado, o sin texto, es PDF_ILEGIBLE', async () => {
    await expect(lector.leer(crearPdfDanadoSintetico())).rejects.toMatchObject({
      codigo: 'PDF_ILEGIBLE',
    });
    await expect(lector.leer(crearPdfSinTextoSintetico())).rejects.toMatchObject({
      codigo: 'PDF_ILEGIBLE',
    });
  });

  it('el máximo de páginas se respeta: más de lo permitido es PDF_ILEGIBLE', async () => {
    const pdf = crearPdfSintetico([
      [{ texto: 'uno', x: 10, y: 10 }],
      [{ texto: 'dos', x: 10, y: 10 }],
      [{ texto: 'tres', x: 10, y: 10 }],
    ]);

    await expect(
      new LectorPdfPdfjs({ maximoPaginas: 2 }).leer(pdf),
    ).rejects.toMatchObject({ codigo: 'PDF_ILEGIBLE' });
    await expect(
      new LectorPdfPdfjs({ maximoPaginas: 3 }).leer(pdf),
    ).resolves.toHaveLength(3);
  });

  it('el tiempo máximo de análisis se respeta: sin tiempo, PDF_ILEGIBLE', async () => {
    const pdf = crearPdfSintetico([[{ texto: 'uno', x: 10, y: 10 }]]);

    // Un tiempo negativo deja el límite ya vencido: con 0 ms el resultado dependía de si
    // todo ocurría dentro del mismo milisegundo.
    await expect(
      new LectorPdfPdfjs({ tiempoMaximoMs: -1 }).leer(pdf),
    ).rejects.toMatchObject({ codigo: 'PDF_ILEGIBLE' });
  });

  it('no modifica el archivo recibido', async () => {
    const pdf = crearPdfYanbalSintetico();
    const copia = Buffer.from(pdf);

    await lector.leer(pdf);

    expect(pdf.equals(copia)).toBe(true);
  });
});

describe('D-159: texto impreso de lado (C13 p. 75)', () => {
  it('une «CÓD.» y «5442» de una misma columna, de abajo hacia arriba, y separa las columnas', () => {
    const girados = agruparGirados([
      { texto: 'Bronce', x: 159, inicio: 523, largo: 25.8, altura: 8, fuente: 'f1' },
      { texto: '5442', x: 169, inicio: 503, largo: 19, altura: 8, fuente: 'f1' },
      { texto: 'CÓD.', x: 169, inicio: 523, largo: 18.1, altura: 8, fuente: 'f1' },
      { texto: 'Sunset', x: 194, inicio: 523, largo: 25.1, altura: 8, fuente: 'f1' },
    ]);
    expect(girados.map((g) => [g.texto, g.x0, g.x1, g.girado])).toEqual([
      ['Bronce', 151, 159, true],
      ['CÓD. 5442', 161, 169, true],
      ['Sunset', 186, 194, true],
    ]);
    expect(girados[1]).toMatchObject({ y1: 523, y0: 484 });
  });
});
