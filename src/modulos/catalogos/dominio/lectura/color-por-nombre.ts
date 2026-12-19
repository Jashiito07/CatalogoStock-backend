/**
 * D-157: el círculo de una opción va del color que dice su nombre («Delineador – Azul», «Brasier –
 * Rosa Palid – Talla 34»). Solo cuando el nombre no dice un color conocido (p. ej. «Tono 3N») se usa
 * el color sacado de la foto (D-131). El Vendedor puede corregirlo en el panel (D-134).
 *
 * Los catálogos recortan los nombres («Azul Oscur», «Morado Cla», «Verde Medi»), por eso una palabra
 * de 3 letras o más vale si es el comienzo del color o del modificador.
 */

type Rgb = readonly [number, number, number];

/** Colores base (el tono típico con que el catálogo nombra cada color). */
const COLORES: Readonly<Record<string, Rgb>> = {
  negro: [26, 26, 26],
  blanco: [250, 250, 250],
  azul: [37, 70, 190],
  celeste: [125, 190, 235],
  turquesa: [40, 190, 190],
  petroleo: [20, 85, 105],
  marino: [25, 35, 90],
  rojo: [200, 25, 35],
  vino: [115, 20, 45],
  borgona: [110, 25, 40],
  cereza: [160, 20, 50],
  coral: [245, 110, 90],
  salmon: [245, 140, 115],
  durazno: [250, 180, 140],
  mandarina: [245, 125, 35],
  naranja: [245, 130, 30],
  amarillo: [245, 205, 40],
  mostaza: [210, 165, 40],
  dorado: [205, 165, 60],
  verde: [40, 140, 70],
  oliva: [110, 120, 50],
  jade: [0, 160, 110],
  menta: [150, 220, 180],
  rosa: [240, 140, 175],
  rosado: [240, 140, 175],
  fucsia: [215, 30, 130],
  magenta: [200, 30, 120],
  lila: [195, 160, 215],
  lavanda: [180, 165, 225],
  morado: [110, 50, 145],
  purpura: [115, 40, 135],
  violeta: [130, 70, 180],
  uva: [90, 30, 85],
  berenjena: [75, 30, 65],
  gris: [140, 140, 145],
  plateado: [190, 190, 195],
  plata: [190, 190, 195],
  cafe: [110, 70, 45],
  marron: [115, 70, 40],
  chocolate: [85, 50, 30],
  choco: [85, 50, 30],
  habano: [160, 110, 70],
  mocca: [130, 95, 75],
  moca: [130, 95, 75],
  camel: [190, 140, 90],
  terracota: [190, 90, 60],
  cobre: [185, 105, 60],
  bronce: [170, 120, 60],
  taupe: [140, 125, 110],
  beige: [225, 205, 175],
  crema: [245, 235, 210],
  marfil: [245, 238, 220],
  perla: [235, 230, 225],
  arena: [215, 190, 155],
  nude: [225, 180, 155],
};

/** «Palo de rosa» se nombra con tres palabras («Palo De Ro»). */
const PALO_DE_ROSA: Rgb = [200, 130, 135];

type Modificador = 'claro' | 'palido' | 'oscuro' | 'viejo' | 'mate' | 'igual';

const MODIFICADORES: Readonly<Record<string, Modificador>> = {
  claro: 'claro',
  palido: 'palido',
  oscuro: 'oscuro',
  viejo: 'viejo',
  vieja: 'viejo',
  mate: 'mate',
  medio: 'igual',
  mediano: 'igual',
};

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-zñ\s]/g, ' ');

/** La clave cuyo nombre completo es la palabra, o empieza por ella si la palabra está recortada. */
function buscar<T>(tabla: Readonly<Record<string, T>>, palabra: string): T | null {
  if (palabra.length < 3) return null;
  if (palabra in tabla) return tabla[palabra];
  const clave = Object.keys(tabla).find((k) => k.startsWith(palabra) || palabra.startsWith(k));
  return clave === undefined ? null : tabla[clave];
}

const mezclar = (a: Rgb, b: Rgb, peso: number): Rgb =>
  [0, 1, 2].map((i) => Math.round(a[i] * (1 - peso) + b[i] * peso)) as unknown as Rgb;

const BLANCO: Rgb = [255, 255, 255];
const NEGRO: Rgb = [0, 0, 0];
const GRIS: Rgb = [140, 140, 145];

function aplicar(color: Rgb, modificador: Modificador): Rgb {
  switch (modificador) {
    case 'claro':
      return mezclar(color, BLANCO, 0.45);
    case 'palido':
      return mezclar(color, BLANCO, 0.6);
    case 'oscuro':
      return mezclar(color, NEGRO, 0.4);
    case 'viejo':
      return mezclar(color, GRIS, 0.35);
    case 'mate':
      return mezclar(color, GRIS, 0.15);
    case 'igual':
      return color;
  }
}

const aHex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/**
 * El color de la opción según su nombre, como `#rrggbb`, o `null` si el nombre no dice un color.
 * Recibe solo la opción («Azul Oscur», «Copa B – Rosa Palid – Talla 34»), sin el nombre del producto.
 */
export function colorPorNombre(opcion: string): string | null {
  const palabras = normalizar(opcion).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return null;
  let base: Rgb | null = null;
  let indice = -1;
  for (let i = 0; i < palabras.length; i++) {
    if (palabras[i] === 'palo' && palabras[i + 2]?.startsWith('ro')) {
      base = PALO_DE_ROSA;
      indice = i + 2;
      break;
    }
    const color = buscar(COLORES, palabras[i]);
    if (color !== null) {
      base = color;
      indice = i;
      break;
    }
  }
  if (base === null) return null;
  let color = base;
  // Lo que sigue al color lo matiza: «Azul Oscur», «Rosa Vieja», «Verde Gris», «Negro Mate».
  for (const palabra of palabras.slice(indice + 1, indice + 3)) {
    const modificador = buscar(MODIFICADORES, palabra);
    if (modificador !== null) {
      color = aplicar(color, modificador);
      continue;
    }
    const otro = buscar(COLORES, palabra);
    if (otro !== null) {
      color = mezclar(color, otro, 0.5);
    }
  }
  return aHex(color);
}
