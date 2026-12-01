import { createCanvas, loadImage } from '@napi-rs/canvas';
import {
  type BorradorParaFoto,
  planificarFotos,
} from '../../dominio/fotos-borradores.js';
import { leerCatalogo } from '../../dominio/lector-catalogo.js';
import { ExtractorFotosPdfjs } from './extractor-fotos.pdfjs.js';
import { LectorPdfPdfjs } from './lector-pdf.pdfjs.js';
import {
  crearPdfDanadoSintetico,
  crearPdfYanbalConFotosSintetico,
  crearPdfYanbalSintetico,
  FIGURAS_YANBAL_CON_FOTOS,
} from './pdf-sintetico.prueba-spec.js';

/** Lee el PDF como lo hace la importación y arma los planes de sus borradores. */
async function planesDe(pdf: Buffer) {
  const paginas = await new LectorPdfPdfjs().leer(pdf);
  const borradores: BorradorParaFoto[] = leerCatalogo(paginas).borradores.map(
    (b) => ({
      id: `cod-${b.codigo ?? 'sin'}`,
      pagina: b.pagina,
      posicion: b.posicion,
      codigo: b.codigo,
      precio: b.precio,
      advertencias: b.advertencias,
    }),
  );
  return planificarFotos(paginas, borradores);
}

/** Color del píxel central de un JPEG. */
async function colorCentral(
  jpeg: Uint8Array,
): Promise<{ r: number; g: number; b: number; ancho: number; alto: number }> {
  const imagen = await loadImage(Buffer.from(jpeg));
  const lienzo = createCanvas(imagen.width, imagen.height);
  const contexto = lienzo.getContext('2d');
  contexto.drawImage(imagen, 0, 0);
  const [r, g, b] = contexto.getImageData(
    Math.floor(imagen.width / 2),
    Math.floor(imagen.height / 2),
    1,
    1,
  ).data;
  return { r, g, b, ancho: imagen.width, alto: imagen.height };
}

describe('D-64: recorte de las fotos con pdfjs y canvas (PDF sintético real)', () => {
  it('recorta un JPEG por ficha (la variante hereda y no se recorta), centrado en la figura de cada producto', async () => {
    const pdf = crearPdfYanbalConFotosSintetico();
    const planes = await planesDe(pdf);
    expect(planes.map((p) => [p.idBorrador, p.heredaDe])).toEqual([
      ['cod-43873', null],
      ['cod-11111', null],
      ['cod-6232', null],
      ['cod-6233', 'cod-6232'],
    ]);

    const fotos = await new ExtractorFotosPdfjs().recortar(pdf, planes);

    expect([...fotos.keys()].toSorted()).toEqual(['cod-11111', 'cod-43873', 'cod-6232']);
    for (const jpeg of fotos.values()) {
      expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    }
    const crema = await colorCentral(fotos.get('cod-43873')!);
    const perfume = await colorCentral(fotos.get('cod-11111')!);
    const esmaltes = await colorCentral(fotos.get('cod-6232')!);
    // Rojo, azul y verde: cada recorte es la figura de su ficha.
    expect(crema.r).toBeGreaterThan(180);
    expect(crema.g).toBeLessThan(90);
    expect(perfume.b).toBeGreaterThan(180);
    expect(perfume.r).toBeLessThan(90);
    expect(esmaltes.g).toBeGreaterThan(120);
    expect(esmaltes.r).toBeLessThan(90);
    for (const foto of [crema, perfume, esmaltes]) {
      expect(Math.max(foto.ancho, foto.alto)).toBeLessThanOrEqual(800);
    }
    // El rectángulo rojo mide 300 × 260 px en la imagen: el recorte lo contiene con poco margen.
    expect(crema.ancho).toBeGreaterThanOrEqual(300);
    expect(crema.ancho).toBeLessThan(500);
  });

  it('P-032: si el objeto de una ficha es una tira fina (un borde del diseño), ese borrador queda sin foto', async () => {
    // La «foto» de la crema es una franja de 4 × 130 puntos (en la app sería una raya);
    // el perfume conserva su círculo y los esmaltes no tienen figura.
    const [, perfume] = FIGURAS_YANBAL_CON_FOTOS;
    const figuras = [
      { forma: 'rectangulo' as const, x0: 40, y0: 150, x1: 44, y1: 280, color: '#DC2626' },
      perfume,
    ];
    const pdf = crearPdfYanbalConFotosSintetico(0, figuras);

    const fotos = await new ExtractorFotosPdfjs().recortar(pdf, await planesDe(pdf));

    expect([...fotos.keys()]).toEqual(['cod-11111']);
  });

  it('una página sin imagen no da fotos; sin planes que recortar ni siquiera abre el PDF', async () => {
    const pdf = crearPdfYanbalSintetico();
    const planes = await planesDe(pdf);
    expect(planes.length).toBeGreaterThan(0);
    expect((await new ExtractorFotosPdfjs().recortar(pdf, planes)).size).toBe(0);

    const soloHeredados = planes.map((p) => ({ ...p, heredaDe: 'otro' }));
    expect(
      (await new ExtractorFotosPdfjs().recortar(new Uint8Array([1, 2, 3]), soloHeredados)).size,
    ).toBe(0);
  });

  it('un PDF dañado falla y el tiempo máximo corta el trabajo', async () => {
    const planes = await planesDe(crearPdfYanbalConFotosSintetico());
    await expect(
      new ExtractorFotosPdfjs().recortar(crearPdfDanadoSintetico(), planes),
    ).rejects.toBeInstanceOf(Error);
    await expect(
      new ExtractorFotosPdfjs({ tiempoMaximoMs: -1000 }).recortar(
        crearPdfYanbalConFotosSintetico(),
        planes,
      ),
    ).rejects.toMatchObject({ name: 'TiempoAgotadoError' });
  });
});
