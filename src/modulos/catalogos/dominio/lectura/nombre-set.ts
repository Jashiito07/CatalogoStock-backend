import { limpiarNombreFragancia } from './descripcion-producto.js';

/**
 * D-175: cómo se llama un set y qué va en su descripción.
 *
 * - Dos productos: los dos nombres, sin medidas («Ohm Black + Desodorante Perfumado»).
 * - Tres o más: el aroma y qué es cada producto («Ccori Rosé: Perfume + Loción + Desodorante»), para
 *   que dos sets no se llamen igual. Sin perfume no hay aroma («Desodorante + Shampoo + Jabón»).
 * - Todo lo que trae, con ml y gramos, va en la descripción («Incluye: …»).
 */
export const INICIO_DESCRIPCION_SET = 'Incluye: ';

export interface NombreDeSet {
  nombre: string;
  descripcion: string;
}

/** «50 ml», «90 g», «4.2 ml» al final del nombre de una parte. */
const MEDIDA_FINAL = /\s+\d+(?:[.,]\d+)?\s*(?:ml|g|gr|kg|l|oz)\.?$/i;

/** Tipos de producto que se entienden con su primera palabra. */
const TIPOS_CORTOS =
  /^(?:Acondicionador|Aretes|Brillo|Champú|Colonia|Collar|Crema|Delineador|Desodorante|Esmalte|Exfoliante|Gel|Hidratante|Jabón|Labial|Limpiador|Loción|Mascarilla|Pulsera|Rímel|Sérum|Shampoo|Suero|Talco|Tónico)(?=\s|$)/iu;

const sinMedida = (parte: string): string => parte.replace(MEDIDA_FINAL, '').trim();

export function nombreDeSet(partes: readonly string[]): NombreDeSet {
  const descripcion = `${INICIO_DESCRIPCION_SET}${partes.join(' + ')}`;
  const limpias = partes.map((parte) => limpiarNombreFragancia(sinMedida(parte)));
  const completos = limpias.map((l) => l.nombre);
  if (partes.length < 3) {
    return { nombre: completos.join(' + '), descripcion };
  }
  const perfume = limpias.findIndex((l) => l.tipo !== null);
  const cortos = limpias.map((l, i) => (i === perfume ? 'Perfume' : (TIPOS_CORTOS.exec(l.nombre)?.[0] ?? l.nombre)));
  // Dos cremas distintas no se resumen a «Crema + Crema»: cada una conserva su nombre.
  const nombres = cortos.map((corto, i) => (cortos.filter((c) => c === corto).length > 1 ? completos[i] : corto));
  const aroma = perfume < 0 ? '' : `${completos[perfume]}: `;
  return { nombre: `${aroma}${nombres.join(' + ')}`, descripcion };
}
