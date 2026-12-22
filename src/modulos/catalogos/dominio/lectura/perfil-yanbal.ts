import {
  advertenciasDe,
  type BorradorExtraido,
} from './borrador-extraido.js';
import {
  esNombreDudoso,
  LONGITUD_MAXIMA_NOMBRE_CONFIABLE,
  PREFIJO_NOMBRE_NO_LEIDO,
} from './advertencias.js';
import {
  LONGITUD_MAXIMA_DESCRIPCION_LECTOR as LONGITUD_MAXIMA_DESCRIPCION,
  nombreDeBorrador,
  partirNombreLargo,
} from './nombre-borrador.js';
import {
  componerDescripcion,
  limpiarNombreFragancia,
  PATRON_NOTAS,
} from './descripcion-producto.js';
import { INICIO_DESCRIPCION_SET, nombreDeSet } from './nombre-set.js';
import { normalizarPrecio } from './precio-catalogo.js';
import { type BloqueTexto, type PaginaTexto, type TramoTexto, zonaDeLineas } from './texto-pagina.js';

/**
 * Lector del catálogo (RF-PRO-01, D-49): convierte el texto con posición de
 * cada página en **borradores** de producto. TypeScript puro, sin pdfjs.
 *
 * Es aproximado y conservador (RN-13, RN-14): ante la duda deja el campo
 * vacío y añade una advertencia; nunca inventa un precio ni un código.
 *
 * Reglas (contrato de importación, «Extracción»):
 * - Un producto se reconoce por una línea con `CÓD.` seguido de dígitos. Los
 *   productos sin código se reconocen solo por un precio de oferta suelto con
 *   un nombre pegado encima (advertencia `SIN_CODIGO`).
 * - El precio es el `US$` más cercano en la misma columna, hacia arriba, sin
 *   cruzar otro código ni una referencia «Pág.». Si hay `P. Normal US$` se
 *   guarda como precio normal y el vigente es el otro.
 * - El nombre es el texto pegado al precio (por encima) o, si no hay, el que
 *   queda entre el precio y el código; no son nombre los precios, porcentajes,
 *   «OFERTA», «GRATIS», etiquetas ni números de página.
 */

/** Hasta dónde (en puntos) se busca el precio por encima del código. */
const DISTANCIA_MAXIMA_PRECIO = 120;
/** Un salto entre líneas mayor que este múltiplo de la letra corta una pila de texto. */
const FACTOR_SALTO = 1.8;
/** Idem, para el primer salto: del bloque de precio a la primera línea del nombre. */
const FACTOR_SALTO_INICIAL = 3;
/** D-159: idem, después de saltar una etiqueta entre el precio y el nombre («A TAN SOLO»). */
const FACTOR_SALTO_TRAS_ETIQUETA = 5;
/** Cuántas líneas de ruido (precio, oferta, etc.) se atraviesan antes del nombre. */
const RUIDO_MAXIMO_ANTES_NOMBRE = 8;

const PATRON_CODIGO = /C[ÓO]D\.?\s*[:.]?\s*(\d{1,12})(?!\d)/i;
const PATRON_CODIGOS_TODOS = /C[ÓO]D\.?\s*[:.]?\s*\d{1,12}(?!\d)/gi;
const PATRON_PRECIO =
  /(P\.?\s*Normal\s*)?US\$\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d{1,5}(?:[.,]\d{1,2})?)/gi;
const PATRON_PAGINA = /^P[áa]gs?\.?\s*\d/i;
const PATRON_SOLO_NUMEROS = /^[\d\s.,/+-]*$/;
const PATRON_ETIQUETA_FICHA = /^[A-Z]?\d{1,2}[A-Z]?$/;
const PATRON_PORCENTAJE = /^\d{1,3}\s*%/;
const PATRON_ESPECIFICACION =
  /^(Cont\.|Largo\b|Ancho\b|Alto\b|Medidas?\b|Di[áa]metro\b|Dimensiones\b|Con pasador|Tama[ñn]o\b|Peso\b)/i;
/** «Hidratante Cont. 30 g»: el contenido pegado al nombre en la misma línea pasa a la descripción. */
const CONTENIDO_EN_LINEA = /\s+(?=Cont\.\s*\d)/i;
/** D-155: el contenido impreso («Cont. 30 g», «Cont. 2.50 ml»). */
const PATRON_CONTENIDO = /\bCont\.\s*\d/i;

/** Etiquetas sueltas del catálogo que acompañan al producto pero no son su nombre. */
const ETIQUETAS =
  // D-168: también «¡NUEVO!» y «EDICIÓN ESPECIAL».
  /^¡?(NUEVOS?|NOVEDAD(ES)?|EDICI[ÓO]N (?:LIMITADA|ESPECIAL)|COMPRA ESPECIAL|A TAN SOLO|DESDE|DESTACADOS?|OFERTA TOP|OFERTA|TOP)!?$/i;
const ETIQUETA_AL_INICIO =
  /^¡?(NUEVOS?|NOVEDAD(ES)?|EDICI[ÓO]N (?:LIMITADA|ESPECIAL)|COMPRA ESPECIAL|A TAN SOLO)!?\s+/i;

interface PrecioEnLinea {
  valor: string;
  normal: boolean;
  /** Posición horizontal estimada del precio dentro de la línea. */
  x: number;
}

interface Linea extends BloqueTexto {
  /** Código reconocido (una sola mención de «CÓD.» en la línea). */
  codigo: string | null;
  /** La línea menciona algún «CÓD.» (aunque no se reconozca): corta toda búsqueda. */
  conCodigo: boolean;
  precios: PrecioEnLinea[];
  /** D-168: la segunda línea del título de la oferta («OFERTA / MILLONARIA», «OFERTA DE / LANZAMIENTO»). */
  encabezado?: boolean;
  /** D-170: los códigos por letra de la ficha («CÓD. A 43231, B 43232…»); el primero es `codigo`. */
  letras?: readonly CodigoDeLetra[];
}

interface CodigoDeLetra {
  letra: string;
  codigo: string;
}

interface Precio {
  vigente: string;
  normal: string | null;
  /** La línea de precio más alta usada (para buscar el nombre por encima). */
  tope: Linea;
  lineas: Linea[];
}

interface Pila {
  /** Líneas de arriba hacia abajo. */
  lineas: Linea[];
  /** D-159: la fuente de «CÓD.» de su código (la del nombre, en negrita), si se conoce. */
  fuenteNombre?: string;
}

function extraerPrecios(bloque: BloqueTexto): PrecioEnLinea[] {
  const precios: PrecioEnLinea[] = [];
  const longitud = Math.max(1, bloque.texto.length);
  for (const coincidencia of bloque.texto.matchAll(PATRON_PRECIO)) {
    const valor = normalizarPrecio(coincidencia[2]);
    if (valor !== null) {
      precios.push({
        valor,
        normal: coincidencia[1] !== undefined,
        x: bloque.x0 + (coincidencia.index / longitud) * (bloque.x1 - bloque.x0),
      });
    }
  }
  return precios;
}

function analizar(bloque: BloqueTexto): Linea {
  const coincidencia = PATRON_CODIGO.exec(bloque.texto);
  // Una línea con varios «CÓD.» (listas de tonos en una fila) no permite saber
  // a qué nombre pertenece cada uno: no se reconoce ninguno (el Vendedor los agrega a mano).
  const varios = (bloque.texto.match(PATRON_CODIGOS_TODOS) ?? []).length > 1;
  return {
    ...bloque,
    codigo: coincidencia === null || varios ? null : coincidencia[1],
    conCodigo: coincidencia !== null,
    precios: extraerPrecios(bloque),
  };
}

function esLineaDePagina(linea: Linea): boolean {
  return PATRON_PAGINA.test(linea.texto);
}

/** Texto que nunca es el nombre de un producto: precios, ofertas, porcentajes, etiquetas, números. */
function esRuido(linea: Linea): boolean {
  const texto = linea.texto.trim();
  return (
    linea.encabezado === true ||
    linea.precios.length > 0 ||
    /US\$/i.test(texto) ||
    /^OFERTA\b/i.test(texto) ||
    /\bdscto\b/i.test(texto) ||
    PATRON_PORCENTAJE.test(texto) ||
    /GRATIS/i.test(texto) ||
    /^c\/u\.?$/i.test(texto) ||
    /^[+*]+$/.test(texto) ||
    // Encabezados de promoción: «2 X 1», «SET», «SET AL».
    /^\d\s*x\s*\d$/i.test(texto) ||
    /^SET(\s+AL)?$/i.test(texto) ||
    PATRON_SOLO_NUMEROS.test(texto) ||
    PATRON_ETIQUETA_FICHA.test(texto) ||
    [...texto].length < 2
  );
}

/** Etiquetas como «EDICIÓN LIMITADA»: cortan la pila y no forman parte del nombre. */
function esEtiqueta(linea: Linea): boolean {
  return ETIQUETAS.test(linea.texto.trim());
}

/** Dos líneas están en la misma columna si se superponen y empiezan cerca. */
function mismaColumna(a: Linea, b: Linea): boolean {
  const superposicion = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const menorAncho = Math.max(1, Math.min(a.x1 - a.x0, b.x1 - b.x0));
  return superposicion >= 0.4 * menorAncho && Math.abs(a.x0 - b.x0) <= 40;
}

function saltoMaximo(a: Linea, b: Linea, factor: number): number {
  return factor * Math.max(a.altura, b.altura) + 1;
}

/** La línea más cercana por encima de `desde` (misma columna que `columna`). */
function siguienteArriba(
  lineas: readonly Linea[],
  desde: Linea,
  columna: Linea,
): Linea | null {
  let mejor: Linea | null = null;
  for (const linea of lineas) {
    if (linea === desde || linea.y1 >= desde.y1 - 0.5) {
      continue;
    }
    if (!mismaColumna(linea, columna)) {
      continue;
    }
    if (mejor === null || linea.y1 > mejor.y1) {
      mejor = linea;
    }
  }
  return mejor;
}

/** D-159: el tono impreso justo encima de un código («Natural», «Black Cherry»), o `null`. */
function tonoSobreElCodigo(codigo: Linea, lineas: readonly Linea[]): string | null {
  const arriba = siguienteArriba(lineas, codigo, codigo);
  if (
    arriba === null ||
    codigo.y1 - arriba.y1 > 4 * Math.max(codigo.altura, arriba.altura) + 1 ||
    arriba.conCodigo ||
    esRuido(arriba) ||
    esEtiqueta(arriba) ||
    !/\p{L}{2}/u.test(arriba.texto) ||
    arriba.texto.trim().split(/\s+/).length > 3
  ) {
    return null;
  }
  return arriba.texto.trim().replace(/[.,;:]+$/, '');
}

/** D-159: el nombre impreso justo debajo de un precio («US$ 7.00 c/u» / «BB Lips» / «Cont. 3.80 g»). */
function pilaBajoElPrecio(precio: Pick<Precio, 'tope' | 'lineas'>, lineas: readonly Linea[]): Pila {
  let actual = precio.lineas.reduce((a, b) => (b.y1 > a.y1 ? b : a), precio.tope);
  const pila: Linea[] = [];
  for (let paso = 0; paso < 8; paso++) {
    const siguiente = siguienteAbajo(lineas, actual, precio.tope);
    // «P. Normal US$ 14.00» todavía es parte del precio.
    if (siguiente !== null && pila.length === 0 && esRuido(siguiente) && siguiente.y1 - actual.y1 <= 2 * siguiente.altura + 4) {
      actual = siguiente;
      continue;
    }
    if (
      siguiente === null ||
      siguiente.y1 - actual.y1 > saltoMaximo(actual, siguiente, FACTOR_SALTO_INICIAL) ||
      siguiente.conCodigo ||
      esRuido(siguiente) ||
      esEtiqueta(siguiente)
    ) {
      break;
    }
    pila.push(siguiente);
    actual = siguiente;
    if (PATRON_CONTENIDO.test(siguiente.texto)) break;
  }
  return { lineas: pila };
}

/** D-159: el único precio «c/u» de la página (la oferta que comparten sus tonos), o `null`. */
function precioCompartidoDeLaPagina(lineas: readonly Linea[]): Pick<Precio, 'tope' | 'lineas'> | null {
  const compartidos = lineas.filter((l) => l.precios.some((p) => !p.normal) && /c\/u/i.test(l.texto));
  return compartidos.length === 1 ? { tope: compartidos[0], lineas: [compartidos[0]] } : null;
}

/**
 * D-159 (C13 p. 75): tonos y códigos impresos de lado, en columnas («Sunset» | «Bronzer» |
 * «CÓD. 6261»). El tono son las columnas pegadas a la izquierda del código; el producto y el precio,
 * los de la oferta «c/u» de la página («US$ 9.50 c/u» / «Ya! Barra Multiusos»). Sin esa oferta no
 * se inventa nada: el código no se lee.
 */
function codigosDeLado(deLado: readonly Linea[], lineas: readonly Linea[]): Candidato[] {
  const codigos = deLado.filter((l) => l.codigo !== null);
  const compartido = precioCompartidoDeLaPagina(lineas);
  if (codigos.length === 0 || compartido === null) return [];
  const producto = pilaBajoElPrecio(compartido, lineas);
  const nombreProducto = producto.lineas.length > 0 ? aNombreYDescripcion(producto).nombre : '';
  const vigente = compartido.tope.precios.find((p) => !p.normal)?.valor;
  if (nombreProducto === '' || esNombreDudoso(nombreProducto) || vigente === undefined) return [];
  const debajo = siguienteAbajo(lineas, compartido.tope, compartido.tope);
  const normal =
    debajo !== null && debajo.y1 - compartido.tope.y1 <= 2 * compartido.tope.altura
      ? (debajo.precios.find((p) => p.normal)?.valor ?? null)
      : null;
  const precio: Precio = { vigente, normal, tope: compartido.tope, lineas: [compartido.tope] };
  const candidatos: Candidato[] = [];
  for (const codigo of codigos) {
    const tono: string[] = [];
    let derecha = codigo;
    for (let paso = 0; paso < 4; paso++) {
      const vecina = deLado.find(
        (l) =>
          l !== derecha &&
          l.codigo === null &&
          !l.conCodigo &&
          derecha.x0 - l.x1 >= -0.5 &&
          derecha.x0 - l.x1 <= 0.6 * derecha.altura &&
          Math.abs(l.y1 - derecha.y1) <= derecha.altura,
      );
      if (vecina === undefined) break;
      tono.unshift(vecina.texto.trim());
      derecha = vecina;
    }
    if (tono.length === 0) continue;
    candidatos.push({
      ancla: codigo,
      codigo: codigo.codigo,
      precio,
      pila: producto,
      pilaLejana: true,
      compartido: true,
      nombreFijo: `${nombreProducto}${SEPARADOR_FICHA}${tono.join(' ')}`,
    });
  }
  return candidatos;
}

/**
 * D-159: suma los códigos leídos de lado que faltaban y reemplaza los que el lector normal dejó sin
 * nombre; los que ya tenían nombre no se tocan (C12 p. 59 se leía bien así).
 */
function conCodigosDeLado(candidatos: readonly Candidato[], deLado: readonly Candidato[]): Candidato[] {
  const resultado = [...candidatos];
  for (const nuevo of deLado) {
    const indice = resultado.findIndex((c) => c.codigo === nuevo.codigo);
    if (indice < 0) {
      resultado.push(nuevo);
    } else if (resultado[indice].nombreFijo === undefined && resultado[indice].pila.lineas.length === 0) {
      resultado[indice] = nuevo;
    }
  }
  return resultado;
}

/** D-164: medidas impresas en el nombre («18 x 26 x 7 cm», «20.5 × 6.95 × 2.9 cm»). */
const MEDIDAS_EN_NOMBRE = /\s*\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?)?\s*cm\.?/i;

/** Palabras que no cuentan para saber si un aroma ya trae el nombre general. */
const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'con', 'para', 'en', '&']);

/** «Lociones de Seda» → «Loción de Seda»: la primera palabra de un nombre general, en singular. */
function enSingular(nombre: string): string {
  return nombre.replace(/^(\p{L}+)/u, (palabra) => {
    if (/iones$/i.test(palabra)) return `${palabra.slice(0, -5)}ión`;
    if (/[aeo]s$/i.test(palabra) && palabra.length > 4) return palabra.slice(0, -1);
    return palabra;
  });
}

/**
 * D-164 (C13 p. 3 y 4): una lista con nombre general y aromas, como la imprime Yanbal en las
 * páginas de destacados:
 *
 *   «Piel luminosa / y perfumada, / ¡el toque final / para celebrar!»   ← frase (descripción)
 *   «EDICIÓN LIMITADA»                                                  ← etiqueta
 *   «Lociones de Seda»                                                  ← nombre general
 *   «OFERTA US$ 10.50»                                                  ← precio de todos
 *   «Magnolia y Vainilla» / «CÓD. 864» · «Ámbar y Miel» / «CÓD. 862»…   ← cada aroma
 *   «Pág. 111»
 *
 * Cada código se llama «tipo + aroma» («Loción de Seda Magnolia y Vainilla»; si el aroma ya trae el
 * nombre, como «Te Deseo Felicidad», se deja así) y lleva la frase como descripción. Solo con dos
 * códigos o más bajo un mismo precio «OFERTA».
 */
function aplicarListasConAromas(candidatos: readonly Candidato[], lineas: readonly Linea[]): Candidato[] {
  const enColumna = (base: Linea) =>
    lineas.filter((l) => Math.abs(l.x0 - base.x0) <= 6).toSorted((a, b) => a.y1 - b.y1);
  const resultado = [...candidatos];
  const vistos = new Set<Linea>();
  for (const candidato of candidatos) {
    const ancla = candidato.ancla;
    if (ancla.codigo === null || vistos.has(ancla) || candidato.combinacion !== undefined) continue;
    const columna = enColumna(ancla);
    const indice = columna.indexOf(ancla);
    // Hacia arriba: los aromas con su código, hasta el precio «OFERTA».
    let precio = -1;
    for (let i = indice - 1; i >= 0 && indice - i <= 12; i--) {
      if (columna[i + 1].y1 - columna[i].y1 > 3 * Math.max(columna[i].altura, 8)) break;
      if (/^OFERTA\b/i.test(columna[i].texto.trim()) && columna[i].precios.length > 0) {
        precio = i;
        break;
      }
    }
    if (precio < 1) continue;
    // Los códigos de la lista: desde el precio hasta «Pág.» o un salto grande.
    const codigos: Linea[] = [];
    let fin = precio;
    for (let i = precio + 1; i < columna.length; i++) {
      if (columna[i].y1 - columna[i - 1].y1 > 3 * Math.max(columna[i].altura, 8)) break;
      if (esLineaDePagina(columna[i]) || columna[i].precios.some((p) => !p.normal)) break;
      if (columna[i].codigo !== null) codigos.push(columna[i]);
      fin = i;
    }
    if (codigos.length < 2) continue;
    // El nombre general: una o dos líneas sobre el precio, debajo de la etiqueta o la frase.
    const general: Linea[] = [];
    let i = precio - 1;
    while (i >= 0 && general.length < 2 && !esEtiqueta(columna[i]) && !esRuido(columna[i]) && !columna[i].conCodigo) {
      if (columna[i + 1].y1 - columna[i].y1 > 1.6 * Math.max(columna[i].altura, 8)) break;
      general.unshift(columna[i]);
      i--;
    }
    if (general.length === 0 || i < 0 || !esEtiqueta(columna[i])) continue;
    const nombreGeneral = limpiarNombre(general.map((l) => l.texto).join(' '));
    // La frase: las líneas seguidas sobre la etiqueta.
    const frase: Linea[] = [];
    for (let j = i - 1; j >= 0 && frase.length < 5; j--) {
      const debajo = frase[0] ?? columna[i];
      // Entre la frase y la etiqueta hay más aire que entre las líneas de la frase.
      const factor = frase.length === 0 ? 3 : 1.8;
      if (debajo.y1 - columna[j].y1 > factor * Math.max(columna[j].altura, 8) || columna[j].conCodigo || esRuido(columna[j])) break;
      frase.unshift(columna[j]);
    }
    const descripcion = frase.length > 0 ? frase.map((l) => l.texto.trim()).join(' ').replace(/\s+/g, ' ') : null;
    const palabrasGenerales = new Set(nombreGeneral.toLocaleLowerCase('es').split(/\s+/));
    for (const codigo of codigos) {
      vistos.add(codigo);
      const posicion = resultado.findIndex((c) => c.ancla === codigo);
      if (posicion < 0) continue;
      const enLinea = textoAntesDelCodigo(codigo);
      const indiceCodigo = columna.indexOf(codigo);
      const arriba = columna[indiceCodigo - 1];
      const aroma =
        enLinea !== ''
          ? enLinea
          : arriba !== undefined && arriba.codigo === null && !arriba.conCodigo && !esRuido(arriba) && columna.indexOf(arriba) > precio
            ? arriba.texto.trim()
            : '';
      if (aroma === '') continue;
      // «Te Deseo Felicidad» ya dice de qué es; «Magnolia y Vainilla» necesita el tipo delante.
      const comparte = aroma
        .toLocaleLowerCase('es')
        .split(/\s+/)
        .some((p) => p.length >= 2 && !PALABRAS_VACIAS.has(p) && palabrasGenerales.has(p));
      const nombre = comparte ? aroma : `${enSingular(nombreGeneral)} ${aroma}`;
      resultado[posicion] = {
        ...resultado[posicion],
        nombreFijo: limpiarNombre(nombre),
        ...(descripcion === null ? {} : { descripcionFija: descripcion }),
      };
    }
    void fin;
  }
  return resultado;
}

/** «TALLA 6 CÓD. 43846»: la talla de una línea de código. */
const TALLA_EN_LINEA = /^TALLA\s+(\S+)\s+C[ÓO]D/i;

/** Cuánto más arriba del precio puede empezar el nombre de la columna de la izquierda (en puntos). */
const ALTURA_MAXIMA_BLOQUE_IZQUIERDA = 120;

/** La fuente con que está escrito «CÓD.» en la línea del código (la del nombre, en negrita). */
function fuenteDelCodigo(linea: Linea): string | null {
  return linea.tramos?.find((t) => PATRON_CODIGO.test(t.texto) || /C[ÓO]D/i.test(t.texto))?.fuente ?? null;
}

/**
 * D-159: algunas páginas ponen el nombre y la descripción en una columna y el precio con el código
 * a la derecha («Óleo Reparación Intensa» / descripción / «Cont. 30 ml» | «OFERTA US$ 35.70 CÓD. 161»).
 * Se toma el bloque más cercano a la izquierda que empieza con una línea en la fuente de «CÓD.» y
 * sigue con su descripción justo debajo. Vacío si no hay uno claro.
 */
function pilaALaIzquierda(codigo: Linea, tope: Linea, lineas: readonly Linea[]): Pila {
  const fuente = fuenteDelCodigo(codigo);
  if (fuente === null) return { lineas: [] };
  const bajar = (inicio: Linea): Linea[] => {
    const bloque = [inicio];
    let actual = inicio;
    for (let paso = 0; paso < 12; paso++) {
      // El bloque termina en el contenido («Cont. 30 ml»); «Alto poder antiedad…» no es una medida.
      if (PATRON_CONTENIDO.test(actual.texto)) break;
      const siguiente = siguienteAbajo(lineas, actual, inicio);
      if (
        siguiente === null ||
        siguiente.y1 - actual.y1 > saltoMaximo(actual, siguiente, FACTOR_SALTO) ||
        siguiente.conCodigo ||
        esRuido(siguiente) ||
        siguiente.altura / Math.max(1, inicio.altura) > 1.4
      ) {
        break;
      }
      bloque.push(siguiente);
      actual = siguiente;
    }
    return bloque;
  };
  let mejor: Linea[] | null = null;
  for (const linea of lineas) {
    if (
      linea.x0 > tope.x0 - 20 ||
      linea.y1 > codigo.y1 + 2 ||
      linea.y1 < tope.y1 - ALTURA_MAXIMA_BLOQUE_IZQUIERDA ||
      linea.tramos?.[0]?.fuente !== fuente ||
      linea.conCodigo ||
      esRuido(linea) ||
      esEtiqueta(linea) ||
      esLineaDePagina(linea) ||
      // «3. Collar Brilia» es el nombre de su propio código en una lista numerada.
      /^\d{1,2}\s*[.)]\s/.test(linea.texto.trim()) ||
      !/\p{L}{2}/u.test(linea.texto)
    ) {
      continue;
    }
    const bloque = bajar(linea);
    // Un producto de esta forma lleva descripción y termina en su contenido («Cont. 30 ml»); así no
    // se toma un titular ni «Antes» / «Después» sobre una foto.
    // También vale un bloque que empieza a la altura del precio («Set de Brochas x 4 incluye:» y su lista).
    const alLado = linea.y1 >= tope.y0 - 5;
    if (bloque.length < 2 || (!alLado && !PATRON_CONTENIDO.test(bloque.at(-1)?.texto ?? ''))) continue;
    if (mejor === null || linea.x0 > mejor[0].x0) mejor = bloque;
  }
  return { lineas: mejor ?? [] };
}

/** La línea más cercana por debajo de `desde` (misma columna que `columna`). */
function siguienteAbajo(
  lineas: readonly Linea[],
  desde: Linea,
  columna: Linea,
): Linea | null {
  let mejor: Linea | null = null;
  for (const linea of lineas) {
    if (linea === desde || linea.y1 <= desde.y1 + 0.5) {
      continue;
    }
    if (!mismaColumna(linea, columna)) {
      continue;
    }
    if (mejor === null || linea.y1 < mejor.y1) {
      mejor = linea;
    }
  }
  return mejor;
}

/**
 * Precio de un código: el de su misma línea o el `US$` más cercano por encima
 * (misma columna). Se detiene en otro código, en una referencia «Pág.» o a
 * más de `DISTANCIA_MAXIMA_PRECIO` puntos.
 */
function buscarPrecio(
  codigo: Linea,
  lineas: readonly Linea[],
  reclamadas: ReadonlySet<Linea>,
): Precio | null {
  const estado: {
    vigente: string | null;
    normal: string | null;
    tope: Linea | null;
  } = { vigente: null, normal: null, tope: null };
  const usadas: Linea[] = [];

  // Si una línea trae varios precios del mismo tipo (columnas pegadas), se
  // toma el que está más cerca del borde izquierdo del código.
  const masCercano = (linea: Linea, normal: boolean): PrecioEnLinea | null => {
    const candidatos = linea.precios.filter((p) => p.normal === normal);
    return (
      candidatos.toSorted(
        (a, b) => Math.abs(a.x - codigo.x0) - Math.abs(b.x - codigo.x0),
      )[0] ?? null
    );
  };

  const tomar = (linea: Linea): void => {
    let uso = false;
    if (estado.normal === null) {
      const normal = masCercano(linea, true);
      if (normal !== null) {
        estado.normal = normal.valor;
        uso = true;
      }
    }
    if (estado.vigente === null) {
      const vigente = masCercano(linea, false);
      if (vigente !== null) {
        estado.vigente = vigente.valor;
        uso = true;
      }
    }
    if (uso) {
      usadas.push(linea);
      if (estado.tope === null || linea.y1 < estado.tope.y1) {
        estado.tope = linea;
      }
    }
  };

  tomar(codigo);
  let actual = codigo;
  let extra = 0;
  for (
    let paso = 0;
    paso < 40 && (estado.vigente === null || estado.normal === null);
    paso++
  ) {
    const siguiente = siguienteArriba(lineas, actual, codigo);
    if (siguiente === null) {
      break;
    }
    if (codigo.y1 - siguiente.y1 > DISTANCIA_MAXIMA_PRECIO) {
      break;
    }
    if (siguiente.conCodigo || esLineaDePagina(siguiente)) {
      break;
    }
    if (estado.vigente !== null) {
      // Ya hay precio vigente: solo se busca el normal, pegado al bloque de precio.
      extra++;
      if (
        extra > 3 ||
        (estado.tope !== null && estado.tope.y1 - siguiente.y1 > 30)
      ) {
        break;
      }
    }
    if (!reclamadas.has(siguiente)) {
      tomar(siguiente);
    }
    actual = siguiente;
  }
  if (estado.vigente === null || estado.tope === null) {
    return null;
  }
  return {
    vigente: estado.vigente,
    normal: estado.normal,
    tope: estado.tope,
    lineas: usadas,
  };
}

/**
 * Pila de líneas de nombre justo por encima de `desde`: salta primero el
 * ruido pegado (precio, «OFERTA», etc.) y luego junta las líneas de texto
 * seguidas y del mismo tamaño. Se corta en códigos, referencias «Pág.»,
 * etiquetas, ruido y saltos grandes.
 */
function pilaDeNombre(
  desde: Linea,
  columna: Linea,
  lineas: readonly Linea[],
  saltarEtiqueta = false,
): Pila {
  const pila: Linea[] = [];
  let actual = desde;
  let ruidoSaltado = 0;
  let trasEtiqueta = false;
  for (let paso = 0; paso < 40; paso++) {
    const siguiente = siguienteArriba(lineas, actual, columna);
    if (siguiente === null) {
      break;
    }
    // Entre el bloque de precio y la primera línea del nombre se admite un
    // espacio mayor que entre las líneas de un mismo texto. D-159: tras saltar una etiqueta
    // («A TAN SOLO») el nombre puede quedar algo más arriba (C12 p. 146).
    const factor =
      pila.length === 0 ? (trasEtiqueta ? FACTOR_SALTO_TRAS_ETIQUETA : FACTOR_SALTO_INICIAL) : FACTOR_SALTO;
    if (
      actual.y1 - siguiente.y1 >
      saltoMaximo(actual, siguiente, factor)
    ) {
      break;
    }
    if (siguiente.conCodigo || esLineaDePagina(siguiente)) {
      break;
    }
    // D-159: con `saltarEtiqueta`, una etiqueta entre el precio y el nombre («A TAN SOLO») se salta
    // como el ruido; encima del nombre, en cambio, lo termina.
    if (esRuido(siguiente) || (saltarEtiqueta && pila.length === 0 && esEtiqueta(siguiente))) {
      if (pila.length > 0) {
        break;
      }
      ruidoSaltado++;
      if (ruidoSaltado > RUIDO_MAXIMO_ANTES_NOMBRE) {
        break;
      }
      trasEtiqueta = esEtiqueta(siguiente);
      actual = siguiente;
      continue;
    }
    if (esEtiqueta(siguiente)) {
      break;
    }
    if (pila.length > 0) {
      const razon = siguiente.altura / Math.max(1, pila[0].altura);
      if (razon < 0.7 || razon > 1.4) {
        break;
      }
    }
    pila.unshift(siguiente);
    actual = siguiente;
  }
  return { lineas: pila };
}

interface NombreYDescripcion {
  nombre: string;
  descripcion: string | null;
  /** El lector tuvo que cortar un texto largo para obtener el nombre. */
  recortado: boolean;
}

function limpiarNombre(texto: string): string {
  return texto
    .replace(ETIQUETA_AL_INICIO, '')
    // «Set de Brochas x 4 incluye:»: lo que sigue es la lista de lo que trae.
    .replace(/\s+incluye:?\s*$/i, '')
    .replace(/^\d{1,2}\s*[.)]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Los tramos de una línea si cuadran con su texto (una línea recortada por el lector ya no cuadra). */
function tramosConfiables(linea: Linea): readonly TramoTexto[] | null {
  const tramos = linea.tramos;
  if (tramos === undefined || tramos.length === 0) return null;
  const unido = tramos.map((t) => t.texto).join('').replace(/\s+/g, '');
  return unido === linea.texto.replace(/\s+/g, '') ? tramos : null;
}

/**
 * D-159: en Yanbal el nombre va en negrita y la descripción en letra normal, a veces en la misma
 * línea («Intensivo SPF 20 Efecto reafirmante…»). El nombre son los tramos del comienzo con la fuente
 * de la primera palabra; desde el primer tramo con otra fuente, todo es descripción. `null` si no se
 * puede saber (sin fuentes, o todo con la misma fuente): entonces sigue la regla de antes.
 */
/** Une tramos en un texto con espacios simples. */
const unirTramos = (partes: readonly TramoTexto[]) => partes.map((t) => t.texto).join('').replace(/\s+/g, ' ').trim();
const tramoConLetras = (t: TramoTexto) => /\p{L}/u.test(t.texto);

function partirPorFuente(
  lineas: readonly Linea[],
  fuenteCodigo?: string,
): { nombre: string; resto: string } | null {
  const tramos: TramoTexto[] = [];
  for (const linea of lineas) {
    const deLaLinea = tramosConfiables(linea);
    if (deLaLinea === null) return null;
    // Entre líneas va un espacio; dentro de la línea, el tramo ya trae el suyo.
    tramos.push(...deLaLinea.map((t, i) => (i === 0 ? { ...t, texto: ` ${t.texto}` } : t)));
  }
  const unir = unirTramos;
  const conLetras = tramoConLetras;
  // C13 p. 77: la pila empieza con viñetas de descripción y el nombre («Ya! Rímel a Prueba de Agua»)
  // va después, en la fuente de «CÓD.». Entonces el nombre es ese tramo seguido y lo demás, descripción.
  const primero = tramos.findIndex(conLetras);
  if (fuenteCodigo !== undefined && primero >= 0 && tramos[primero].fuente !== fuenteCodigo) {
    const inicio = tramos.findIndex((t) => t.fuente === fuenteCodigo && conLetras(t));
    if (inicio > 0) {
      let fin = inicio;
      while (fin + 1 < tramos.length && (tramos[fin + 1].fuente === fuenteCodigo || !conLetras(tramos[fin + 1]))) fin++;
      const nombre = unir(tramos.slice(inicio, fin + 1));
      if (/\p{L}{2}/u.test(limpiarNombre(nombre))) {
        return { nombre, resto: unir([...tramos.slice(0, inicio), ...tramos.slice(fin + 1)]) };
      }
    }
  }
  const fuenteNombre = tramos[0]?.fuente;
  // El tipo de fragancia («Parfum», «Eau de Toilette») va en letra normal pero es del nombre.
  const corte = tramos.findIndex(
    (t) => t.fuente !== fuenteNombre && /\p{L}/u.test(t.texto) && !TIPO_FRAGANCIA_SUELTO.test(t.texto.trim()),
  );
  if (fuenteNombre === undefined || corte <= 0) return null;
  const nombre = unir(tramos.slice(0, corte));
  if (!/\p{L}{2}/u.test(limpiarNombre(nombre))) return null;
  return { nombre, resto: unir(tramos.slice(corte)) };
}

/** «Parfum», «Eau de Parfum», «Eau de Toilette», «Colonia» solos en su tramo. */
const TIPO_FRAGANCIA_SUELTO = /^(?:Eau de (?:Parfum|Toilette|Cologne)|Parfum|Perfume|Colonia|Fragancia)$/i;

/** Las líneas de la pila pasan a nombre hasta la primera especificación («Cont. 50 ml»); el resto, a la descripción. */
function aNombreYDescripcion(pila: Pila): NombreYDescripcion {
  const comoAntes = nombreYDescripcionPorTexto(pila);
  // D-159: solo si el nombre salió recortado (dudoso) se separa por la negrita. En los recuadros,
  // «Parfum», «Wood Essence» o «Colonia» van en letra normal y siguen siendo parte del nombre.
  // También si el nombre trae frases de descripción («Baño Líquido Limpia sin resecar.»).
  const conFrases = /[.!?](\s+\p{Lu}|\s*$)/u.test(comoAntes.nombre);
  const porFuente = comoAntes.recortado || conFrases ? partirPorFuente(pila.lineas, pila.fuenteNombre) : null;
  if (porFuente === null) return comoAntes;
  {
    const [textoNombre = '', ...contenido] = porFuente.nombre.split(CONTENIDO_EN_LINEA);
    const descripcion = [...contenido, porFuente.resto].join(' ').replace(/\s+/g, ' ').trim();
    return {
      // «¡Arma tu pack ideal para regalar! Caja Especial…»: la frase de promoción no es el nombre.
      nombre: limpiarNombre(textoNombre.replace(/^¡[^!]*!\s*/u, '')),
      recortado: false,
      descripcion: descripcion === '' ? null : [...descripcion].slice(0, LONGITUD_MAXIMA_DESCRIPCION).join(''),
    };
  }
}

/** La regla de antes: nombre hasta la primera especificación y, si es muy largo, recortado. */
function nombreYDescripcionPorTexto(pila: Pila): NombreYDescripcion {
  const indiceEspecificacion = pila.lineas.findIndex((linea) =>
    PATRON_ESPECIFICACION.test(linea.texto.trim()),
  );
  const lineasNombre =
    indiceEspecificacion < 0
      ? pila.lineas
      : pila.lineas.slice(0, indiceEspecificacion);
  const lineasDescripcion =
    indiceEspecificacion < 0 ? [] : pila.lineas.slice(indiceEspecificacion);
  const [textoNombreBruto, ...contenidoEnLinea] = lineasNombre
    .map((l) => l.texto)
    .join(' ')
    .split(CONTENIDO_EN_LINEA);
  const { nombre, resto, recortado } = partirNombreLargo(
    limpiarNombre(textoNombreBruto),
  );
  const descripcion = [
    resto,
    ...contenidoEnLinea,
    ...lineasDescripcion.map((l) => l.texto),
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    nombre,
    recortado,
    descripcion:
      descripcion === ''
        ? null
        : [...descripcion].slice(0, LONGITUD_MAXIMA_DESCRIPCION).join(''),
  };
}

/**
 * Texto de la línea que va antes de «CÓD.», sin precios ni «OFERTA»; vacío si
 * no queda un texto con letras o es una variante («TALLA 6»), que no es un nombre.
 */
function textoAntesDelCodigo(linea: Linea): string {
  const indice = linea.texto.search(PATRON_CODIGO);
  if (indice <= 0) {
    return '';
  }
  const previo = linea.texto
    .slice(0, indice)
    .replace(PATRON_PRECIO, ' ')
    .replace(/\bP\.?\s*Normal\b/gi, ' ')
    .replace(/\bOFERTA( TOP)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(TALLA|TONO)\b/i.test(previo) || !/\p{L}{2}/u.test(previo)) {
    return '';
  }
  return previo;
}

interface Candidato {
  ancla: Linea;
  codigo: string | null;
  precio: Precio | null;
  pila: Pila;
  /** El precio no es del propio código: viene del bloque de precio de la ficha (`PRECIO_HEREDADO`). */
  heredado?: boolean;
  /** Título real de la ficha de la que se heredó el precio, para componer el nombre de la variante. */
  tituloFicha?: string | null;
  /** D-104: el precio es el de una oferta «c/u» compartida por varios códigos de la página. */
  compartido?: boolean;
  /** El precio es de una oferta «2 X 1»: se cobra por unidad y se combina con la oferta (D-109). */
  dosPorUno?: boolean;
  /** D-111: el código es una parte de un SET de combinación (se pide junto con la otra parte). */
  combinacion?: { grupo: string; parte: 1 | 2; nombreParte: string };
  /** Nombre ya armado (set, D-103, o elemento numerado de su propia línea): no se recompone. */
  nombreFijo?: string;
  /** D-159: el nombre del producto sin la talla, para las tallas que siguen debajo. */
  nombreBase?: string;
  /** D-159: la pila (el producto) está lejos del código: no cuenta para la zona del botón. */
  pilaLejana?: boolean;
  /** D-155: descripción armada desde la ficha principal (tono o color y contenido). */
  descripcionFija?: string | null;
  /** D-165: el tono leído en una tira de tonos, que va al inicio de la descripción. */
  tonoDeTira?: string;
  /** D-168: el contenido de la ficha de una lista numerada («Cont. 150 ml»), al final de la descripción. */
  detalleDeLista?: string;
  /** D-175: el tipo del producto cuando no va en el nombre («Desodorante Perfumado»), al inicio de la descripción. */
  tipoDeLista?: string;
  /** D-170: la letra de este código («Collar Inicial Dorezzi – A»). */
  letra?: string;
}

/** Texto de un artículo promocional (bolsa, caja, regalo): su precio no es el de una ficha de variantes. */
const PATRON_PROMOCIONAL =
  /material promocional|bolsa de regalo|caja (?:especial|de regalo)|por la compra|compra especial|\bgratis\b|obsequio/i;
/** «2 X 1»: el precio es el de cada unidad de la oferta; se combina con cualquier código de ella (D-109). */
const PATRON_DOS_POR_UNO = /^\d\s*x\s*\d$/i;
/** Cuánto por encima y por debajo de su bloque de precio se mira si la ficha es promocional. */
const VENTANA_PROMOCIONAL_ARRIBA = 40;
const VENTANA_PROMOCIONAL_ABAJO = 90;
/** Hasta dónde, por debajo del precio, se busca el «+» que marca un set. */
const VENTANA_SET = 200;
/** Hasta dónde, por debajo del precio, se busca el «P. Normal» del bloque. */
const DISTANCIA_PRECIO_NORMAL = 40;
/** Una variante («Tono 1», «Burgundy») es corta: hasta 3 palabras y 40 caracteres. */
const PALABRAS_MAXIMAS_VARIANTE = 3;
const LONGITUD_MAXIMA_VARIANTE = 40;
/** Las palabras de enlace no cuentan para el largo de una variante («Rosa de mis Sueños»). */
const PALABRAS_DE_ENLACE = /^(de|del|la|las|los|el|mi|mis|tu|y|e)$/i;
/** Un título de ficha más largo describe varios productos a la vez: no se antepone a la variante. */
const LONGITUD_MAXIMA_TITULO = 50;
/** D-170 (C13 p. 106): sin comas es un solo producto y puede ser algo más largo. */
const LONGITUD_MAXIMA_TITULO_SIMPLE = 60;
const SEPARADOR_FICHA = ' – ';

/** Hasta dónde, por encima del código, se buscan las partes de un set y su precio (D-103). */
const VENTANA_SET_ARRIBA = 320;
/** «US$ 48.10 c/u»: el precio vale para cada uno de los productos de la oferta (D-104). */
const PATRON_CADA_UNO = /\bc\/u\b/i;

/** «Con neroli, sándalo y musk.», «Aroma frutal»: la línea describe, no es parte del nombre. */
function esDescripcion(linea: Linea | undefined): boolean {
  return (
    linea !== undefined &&
    /^(Con|Para|Sin|De|Aroma|Ideal|Hasta)\b|^\p{Ll}/u.test(linea.texto.trim())
  );
}

/** Una línea es el inicio de otro elemento numerado («2. Base Líquida»). */
function esElementoNumerado(linea: Linea): boolean {
  return /^\d{1,2}\s*[.)]\s+\S/.test(linea.texto.trim());
}

/**
 * Título real de la ficha: el texto pegado por debajo de su bloque de precio
 * («Jabones Perfumados en Barra»). Se detiene en el primer dato técnico
 * («Cont. 90 g»), en un código, en otro elemento numerado y en un salto
 * grande. Devuelve `null` si no hay un título limpio (no se inventa texto).
 */
function tituloDeFicha(
  bloque: Linea,
  ultimaLineaDelBloque: Linea,
  lineas: readonly Linea[],
): string | null {
  const pila: Linea[] = [];
  let actual = ultimaLineaDelBloque;
  let ruido = 0;
  for (let paso = 0; paso < 12; paso++) {
    const siguiente = siguienteAbajo(lineas, actual, bloque);
    if (siguiente === null) {
      break;
    }
    const factor = pila.length === 0 ? FACTOR_SALTO_INICIAL : FACTOR_SALTO;
    if (siguiente.y1 - actual.y1 > saltoMaximo(actual, siguiente, factor)) {
      break;
    }
    if (
      siguiente.conCodigo ||
      esLineaDePagina(siguiente) ||
      esEtiqueta(siguiente) ||
      PATRON_ESPECIFICACION.test(siguiente.texto.trim()) ||
      (pila.length > 0 && esElementoNumerado(siguiente))
    ) {
      break;
    }
    if (esRuido(siguiente)) {
      if (pila.length > 0 || ++ruido > 4) {
        break;
      }
      actual = siguiente;
      continue;
    }
    if (pila.length > 0) {
      const razon = siguiente.altura / Math.max(1, pila[0].altura);
      if (razon < 0.7 || razon > 1.4) {
        break;
      }
    }
    pila.push(siguiente);
    actual = siguiente;
  }
  if (pila.length === 0) {
    return null;
  }
  const { nombre, recortado } = aNombreYDescripcion({ lineas: pila });
  return recortado || !/\p{L}{3}/u.test(nombre) ? null : nombre;
}

/** Título pegado por **encima** del bloque de precio (el precio va debajo del nombre). */
function tituloSobreElPrecio(
  bloque: Linea,
  lineas: readonly Linea[],
): string | null {
  const { lineas: pila } = pilaDeNombre(bloque, bloque, lineas);
  if (pila.length === 0) {
    return null;
  }
  const { nombre, recortado } = aNombreYDescripcion({ lineas: pila });
  return recortado || !/\p{L}{3}/u.test(nombre) ? null : nombre;
}

/**
 * Herencia del precio de la ficha (D-xx, `PRECIO_HEREDADO`). En muchas páginas
 * el precio está en el encabezado de la ficha («OFERTA US$ 5.50 c/u») y las
 * variantes (tonos, aromas) llevan solo su «CÓD.» más abajo. Se hereda SOLO si:
 * - los códigos sin precio propio existen en la página;
 * - la página tiene exactamente **un** precio vigente sin dueño (ni de un
 *   código ni de un producto sin código): con varios candidatos no se sabe
 *   cuál es;
 * - ese bloque no es de un artículo promocional (bolsa, caja, «material promocional»);
 * - el código queda por debajo del bloque.
 * El resto sigue en `SIN_PRECIO` (RN-13, RN-14).
 */
function heredarPrecioDeFicha(
  candidatos: readonly Candidato[],
  lineas: readonly Linea[],
  reclamadas: ReadonlySet<Linea>,
): Candidato[] {
  const sinPrecio = candidatos.filter(
    (c) => c.codigo !== null && c.precio === null,
  );
  if (sinPrecio.length === 0) {
    return [...candidatos];
  }
  const anclasDeProducto = new Set(candidatos.map((c) => c.ancla));
  const hayVecina = (bloque: Linea, patron: RegExp): boolean =>
    lineas.some(
      (linea) =>
        !linea.conCodigo &&
        mismaColumna(linea, bloque) &&
        linea.y1 >= bloque.y1 - VENTANA_PROMOCIONAL_ARRIBA &&
        linea.y1 <= bloque.y1 + VENTANA_PROMOCIONAL_ABAJO &&
        patron.test(linea.texto.trim()),
    );
  // Un artículo promocional con código propio (bolsa, caja) no comparte su precio
  // con las variantes ni cuenta como «otro» precio de la página.
  const esArticuloPromocional = (bloque: Linea): boolean =>
    reclamadas.has(bloque) && hayVecina(bloque, PATRON_PROMOCIONAL);
  // Todo precio vigente de la página, de cualquier dueño: si hay más de un bloque
  // no se sabe a cuál pertenece cada variante. Los precios que van en la misma
  // línea que un «CÓD.» son de ese código y no compiten.
  // Un precio que ya es el propio de otro producto (su código lo tomó y no es «c/u»)
  // no compite (D-104): p. ej., la esponja con su precio junto a la oferta de las bases.
  const esPrecioPropio = (linea: Linea): boolean =>
    reclamadas.has(linea) && !esCadaUno(linea, lineas);
  const bloques = lineas.filter(
    (linea) =>
      !linea.conCodigo &&
      linea.precios.some((p) => !p.normal) &&
      !esArticuloPromocional(linea) &&
      !esPrecioPropio(linea) &&
      !esCombinacion(linea, lineas),
  );
  // D-104: «US$ 48.10 c/u» vale para todos los códigos de la oferta, aunque el primero
  // de la lista ya lo haya tomado como suyo.
  const cadaUno = (linea: Linea): boolean => esCadaUno(linea, lineas);
  const reclamadoPorUnCodigoDe = (bloque: Linea): boolean =>
    candidatos.some((c) => c.codigo !== null && c.precio?.lineas.includes(bloque) === true);
  const totalPreciosDe = (lista: readonly Linea[]): number =>
    lista.reduce((suma, linea) => suma + linea.precios.filter((p) => !p.normal).length, 0);
  // Página con un único precio impreso que un código tomó como suyo (p. 72: «US$ 10.80»
  // sobre la cuadrícula de tonos): es la oferta de toda la página (D-104, regla del autor).
  const preciosDeLaPagina = lineas.filter(
    (linea) =>
      !linea.conCodigo && linea.precios.some((p) => !p.normal) && !esArticuloPromocional(linea),
  );
  const unicoDeLaPagina =
    bloques.length === 0 &&
    preciosDeLaPagina.length === 1 &&
    preciosDeLaPagina[0].precios.filter((p) => !p.normal).length === 1 &&
    !esCombinacion(preciosDeLaPagina[0], lineas) &&
    candidatos.some(
      (c) => c.codigo !== null && c.precio?.lineas.includes(preciosDeLaPagina[0]) === true,
    );
  if (unicoDeLaPagina) {
    bloques.push(preciosDeLaPagina[0]);
  }
  if (
    bloques.length !== 1 ||
    totalPreciosDe(bloques) !== 1 ||
    anclasDeProducto.has(bloques[0]) ||
    (reclamadas.has(bloques[0]) &&
      !unicoDeLaPagina &&
      !(cadaUno(bloques[0]) && reclamadoPorUnCodigoDe(bloques[0])))
  ) {
    return compartirPorColumna(candidatos, lineas, bloques.filter(cadaUno));
  }
  const bloque = bloques[0];
  const compartido = reclamadas.has(bloque);
  const vigente = bloque.precios.find((p) => !p.normal);
  // Un bloque promocional: el precio no es el de cada variante.
  if (vigente === undefined || hayVecina(bloque, PATRON_PROMOCIONAL)) {
    return [...candidatos];
  }
  // D-109: «2 X 1» es el precio de cada unidad; los códigos de la oferta se combinan.
  const dosPorUno = hayVecina(bloque, PATRON_DOS_POR_UNO);

  // «P. Normal»: en la misma línea o en la que sigue, pegada al precio.
  const normalEnLinea = bloque.precios.find((p) => p.normal);
  const lineaNormal = normalEnLinea
    ? bloque
    : lineas
        .filter(
          (linea) =>
            (compartido || !reclamadas.has(linea)) &&
            linea.precios.some((p) => p.normal) &&
            mismaColumna(linea, bloque) &&
            linea.y1 > bloque.y1 &&
            linea.y1 - bloque.y1 <= DISTANCIA_PRECIO_NORMAL,
        )
        .toSorted((a, b) => a.y1 - b.y1)[0];
  const normal =
    normalEnLinea?.valor ??
    lineaNormal?.precios.find((p) => p.normal)?.valor ??
    null;
  const ultimaLineaDelBloque =
    lineaNormal !== undefined && lineaNormal.y1 > bloque.y1 ? lineaNormal : bloque;
  // Un set («Ccori Parfum + Loción + Desodorante») no tiene un título de variante.
  const esSet = lineas.some(
    (linea) =>
      linea.texto.trim() === '+' &&
      mismaColumna(linea, bloque) &&
      linea.y1 > bloque.y1 &&
      linea.y1 <= bloque.y1 + VENTANA_SET,
  );
  const titulo = esSet
    ? null
    : (tituloDeFicha(bloque, ultimaLineaDelBloque, lineas) ??
      tituloSobreElPrecio(bloque, lineas));

  return candidatos.map((candidato) => {
    if (compartido && candidato.precio?.lineas.includes(bloque) === true) {
      // El código que tomó el precio «c/u» también lo comparte (D-104).
      // En un «2 X 1» también lleva el título de la ficha, como el resto de tonos (D-109).
      return dosPorUno
        ? { ...candidato, compartido: true, dosPorUno, heredado: true, tituloFicha: titulo }
        : { ...candidato, compartido: true };
    }
    // Un código por encima del precio solo lo toma si la oferta dice «c/u» (D-104).
    if (
      candidato.codigo === null ||
      candidato.precio !== null ||
      (candidato.ancla.y1 <= bloque.y1 && !cadaUno(bloque))
    ) {
      return candidato;
    }
    return {
      ...candidato,
      heredado: true,
      compartido,
      dosPorUno,
      tituloFicha: titulo,
      precio: {
        vigente: vigente.valor,
        normal,
        tope: bloque,
        lineas: [bloque],
      },
    };
  });
}

/** Hasta dónde, por encima del código, se busca la oferta «c/u» de su columna. */
const DISTANCIA_MAXIMA_CADA_UNO = 400;

/** Margen vertical de la fila de una lista de códigos al buscar su oferta al lado (D-104). */
const FILA_ARRIBA = 30;
const FILA_ABAJO = 60;

/**
 * Lista de códigos con su oferta «c/u» al lado (D-104; p. ej., los roll-on «1. Clinical
 * CÓD. 516 · 2. Sensitive CÓD. 613» con «US$ 4.00 c/u» a la izquierda, un poco más abajo).
 * La lista son los códigos sin precio seguidos en la misma columna; su fila va de la primera
 * a la última línea, con un margen. Se toma la oferta de esa fila más cercana en horizontal.
 */
function ofertaAlLado(
  candidato: Candidato,
  candidatos: readonly Candidato[],
  ofertas: readonly Linea[],
): Linea | undefined {
  const lista = candidatos
    .filter(
      (c) =>
        c.codigo !== null &&
        c.precio === null &&
        Math.abs(c.ancla.x0 - candidato.ancla.x0) <= 12,
    )
    .toSorted((a, b) => a.ancla.y1 - b.ancla.y1);
  // Solo los códigos pegados (sin un salto grande) al candidato forman su lista.
  const indice = lista.indexOf(candidato);
  let inicio = indice;
  let fin = indice;
  while (inicio > 0 && lista[inicio].ancla.y1 - lista[inicio - 1].ancla.y1 <= 35) {
    inicio--;
  }
  while (fin < lista.length - 1 && lista[fin + 1].ancla.y1 - lista[fin].ancla.y1 <= 35) {
    fin++;
  }
  const arriba = lista[inicio].ancla.y1 - FILA_ARRIBA;
  const abajo = lista[fin].ancla.y1 + FILA_ABAJO;
  const separacion = (o: Linea): number =>
    Math.max(0, o.x0 - candidato.ancla.x1, candidato.ancla.x0 - o.x1);
  return ofertas
    .filter((o) => o.y1 >= arriba && o.y1 <= abajo)
    .toSorted((a, b) => separacion(a) - separacion(b))[0];
}

/**
 * El precio de la oferta «c/u»: si la línea trae varios («US$ 83.00 US$ 34.00 c/u», columnas
 * pegadas), el que va justo antes de «c/u»; si no, el único vigente.
 */
function precioCadaUno(linea: Linea): PrecioEnLinea | null {
  const vigentes = linea.precios.filter((p) => !p.normal);
  if (vigentes.length <= 1) {
    return vigentes[0] ?? null;
  }
  const indice = linea.texto.search(PATRON_CADA_UNO);
  if (indice < 0) {
    return null;
  }
  const xCadaUno =
    linea.x0 + (indice / Math.max(1, linea.texto.length)) * (linea.x1 - linea.x0);
  return vigentes.filter((p) => p.x < xCadaUno).toSorted((a, b) => b.x - a.x)[0] ?? null;
}

/**
 * La línea de precio es de una oferta «c/u» (D-104): lo dice en la misma línea, en la
 * misma fila a la derecha, o en la línea de abajo («US$ 3.50» / «c/u»).
 */
function esCadaUno(linea: Linea, lineas: readonly Linea[]): boolean {
  return (
    PATRON_CADA_UNO.test(linea.texto) ||
    lineas.some(
      (vecina) =>
        vecina !== linea &&
        /^c\/u\.?$/i.test(vecina.texto.trim()) &&
        ((Math.abs(vecina.y1 - linea.y1) <= 6 && vecina.x0 >= linea.x0) ||
          (vecina.y1 > linea.y1 &&
            vecina.y1 - linea.y1 <= 20 &&
            Math.abs(vecina.x0 - linea.x0) <= 12)),
    )
  );
}

/** Hasta dónde, por encima del precio, se busca el «SET» de una oferta de combinación. */
const VENTANA_COMBINACION = 40;

/**
 * Oferta de combinación sin código propio («SET US$ 24.00 · BB Cream + BB Lips · Cualquier
 * combinación es posible»): el precio es el de varios productos juntos, no el de cada uno.
 * No se reparte entre los códigos (pendiente de una regla propia).
 */
function esCombinacion(linea: Linea, lineas: readonly Linea[]): boolean {
  return lineas.some(
    (vecina) =>
      /^SET$/i.test(vecina.texto.trim()) &&
      vecina.y1 < linea.y1 &&
      linea.y1 - vecina.y1 <= VENTANA_COMBINACION &&
      columnaCompartida(vecina, linea),
  );
}

/** Dos líneas comparten columna si se superponen horizontalmente o empiezan cerca. */
function columnaCompartida(a: Linea, b: Linea): boolean {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 0 || Math.abs(a.x0 - b.x0) <= 40;
}

/**
 * Varias ofertas «c/u» en la página (D-104): un código sin precio toma la oferta «c/u»
 * más cercana por encima, en su misma columna y sin otro código con precio propio en
 * medio. Si no hay una oferta así, queda sin precio (el Vendedor lo completa).
 */
function compartirPorColumna(
  candidatos: readonly Candidato[],
  lineas: readonly Linea[],
  ofertas: readonly Linea[],
): Candidato[] {
  if (ofertas.length === 0) {
    return [...candidatos];
  }
  // El «P. Normal» más cercano (en horizontal) al precio «c/u», en la línea o justo debajo.
  const normalDe = (oferta: Linea, x: number): string | null => {
    const masCercano = (linea: Linea) =>
      linea.precios
        .filter((p) => p.normal)
        .toSorted((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]?.valor ?? null;
    const debajo = lineas
      .filter(
        (linea) =>
          linea.precios.some((p) => p.normal) &&
          columnaCompartida(linea, oferta) &&
          linea.y1 > oferta.y1 &&
          linea.y1 - oferta.y1 <= DISTANCIA_PRECIO_NORMAL,
      )
      .toSorted((a, b) => a.y1 - b.y1)[0];
    return masCercano(oferta) ?? (debajo === undefined ? null : masCercano(debajo));
  };
  return candidatos.map((candidato) => {
    if (candidato.codigo === null || candidato.precio !== null) {
      return candidato;
    }
    const oferta =
      ofertas
        .filter(
          (o) =>
            o.y1 < candidato.ancla.y1 &&
            candidato.ancla.y1 - o.y1 <= DISTANCIA_MAXIMA_CADA_UNO &&
            columnaCompartida(o, candidato.ancla),
        )
        .toSorted((a, b) => b.y1 - a.y1)[0] ??
      ofertaAlLado(candidato, candidatos, ofertas);
    if (oferta === undefined) {
      return candidato;
    }
    // Otro producto con precio propio entre la oferta y el código: la oferta es de ese otro.
    const hayOtroEnMedio = candidatos.some(
      (otro) =>
        otro !== candidato &&
        otro.precio !== null &&
        !otro.precio.lineas.includes(oferta) &&
        otro.ancla.y1 > oferta.y1 &&
        otro.ancla.y1 < candidato.ancla.y1 &&
        columnaCompartida(otro.ancla, candidato.ancla),
    );
    const vigente = precioCadaUno(oferta);
    if (hayOtroEnMedio || vigente === null) {
      return candidato;
    }
    return {
      ...candidato,
      compartido: true,
      precio: {
        vigente: vigente.valor,
        normal: normalDe(oferta, vigente.x),
        tope: oferta,
        lineas: [oferta],
      },
    };
  });
}

/**
 * «Tono 1» → «Jabones Perfumados en Barra – Tono 1»: solo si el nombre es una
 * variante corta y el título es el real de la ficha. Si el resultado fuera
 * demasiado largo, queda el nombre de la variante sin cambios.
 */
function nombreConFicha(nombre: string, titulo: string | null | undefined): string {
  if (titulo === null || titulo === undefined || titulo === '') {
    return nombre;
  }
  const palabras = nombre.split(/\s+/).filter((p) => p !== '');
  if (
    [...titulo].length > (titulo.includes(',') ? LONGITUD_MAXIMA_TITULO : LONGITUD_MAXIMA_TITULO_SIMPLE) ||
    palabras[0]?.toLowerCase() === titulo.split(/\s+/)[0].toLowerCase() ||
    palabras.length === 0 ||
    palabras.filter((p) => !PALABRAS_DE_ENLACE.test(p)).length > PALABRAS_MAXIMAS_VARIANTE ||
    [...nombre].length > LONGITUD_MAXIMA_VARIANTE ||
    titulo.toLowerCase().includes(nombre.toLowerCase()) ||
    nombre.toLowerCase().includes(titulo.toLowerCase()) ||
    nombre.startsWith(PREFIJO_NOMBRE_NO_LEIDO)
  ) {
    return nombre;
  }
  const compuesto = `${titulo}${SEPARADOR_FICHA}${nombre}`;
  return [...compuesto].length > LONGITUD_MAXIMA_NOMBRE_CONFIABLE
    ? nombre
    : compuesto;
}

/** «SPF 50+»: ese «+» es del factor de protección, no une dos partes de un set. */
const FACTOR_CON_MAS = /\bSPF\s*\d+\s*\+$/i;
/** La línea termina en el «+» que une dos partes de un set. */
const terminaConMas = (texto: string): boolean => texto.endsWith('+') && !FACTOR_CON_MAS.test(texto);

/** La línea abre o cierra una parte de un set con «+» («+ Loción», «Cont. 400 ml +»). */
function conMas(texto: string): boolean {
  return texto.startsWith('+') || terminaConMas(texto);
}

/**
 * Set con un solo código (D-103): por encima del «CÓD.», en la misma columna, hay
 * varias partes separadas por «+» («Ccori Parfum Cont. 50 ml + Loción Perfumada
 * Cont. 200 ml + Desodorante Perfumado Cont. 50 g») y, encima de ellas, el precio.
 * Devuelve el nombre corto del set, lo que incluye (D-175) y su precio, o `null` si no es un set.
 */
function leerSet(
  codigo: Linea,
  lineas: readonly Linea[],
  reclamadas: ReadonlySet<Linea>,
  setsPrevios: ReadonlyMap<Linea, Precio> = new Map(),
): { nombre: string; descripcion: string | null; precio: Precio } | null {
  const tramo: Linea[] = [];
  const usadas: Linea[] = [];
  let vigente: string | null = null;
  let normal: string | null = null;
  let deOtroSet: Precio | null = null;
  let actual = codigo;
  for (let paso = 0; paso < 40; paso++) {
    const siguiente = siguienteArriba(lineas, actual, codigo);
    // «1. Dulce Amistad … CÓD. 81123 / 2. Dulce Vanidad … CÓD. 81122» bajo un mismo precio:
    // el segundo set de la lista comparte el precio del primero (D-103, D-104).
    const previo = siguiente === null ? undefined : setsPrevios.get(siguiente);
    if (previo !== undefined) {
      deOtroSet = previo;
      vigente = previo.vigente;
      normal = previo.normal;
      break;
    }
    if (
      siguiente === null ||
      codigo.y1 - siguiente.y1 > VENTANA_SET_ARRIBA ||
      siguiente.conCodigo ||
      esLineaDePagina(siguiente) ||
      reclamadas.has(siguiente)
    ) {
      break;
    }
    actual = siguiente;
    if (siguiente.precios.length > 0) {
      usadas.push(siguiente);
      normal ??= siguiente.precios.find((p) => p.normal)?.valor ?? null;
      const precioVigente = siguiente.precios.find((p) => !p.normal);
      if (precioVigente !== undefined) {
        vigente = precioVigente.valor;
        break;
      }
      continue;
    }
    tramo.unshift(siguiente);
  }
  if (vigente === null || !tramo.some((l) => conMas(l.texto.trim()))) {
    return null;
  }
  // «Apple Batido + Colonia» justo sobre el código: el set tiene variantes (aromas) y cada
  // código lleva el nombre de la suya.
  const ultima = tramo[tramo.length - 1]?.texto.trim() ?? '';
  const variante = /\S\s\+\s\S/.test(ultima) && !conMas(ultima) ? limpiarNombre(ultima) : null;
  const partes: string[][] = [[]];
  for (const linea of variante === null ? tramo : tramo.slice(0, -1)) {
    let texto = linea.texto.trim();
    if (texto.startsWith('+')) {
      partes.push([]);
      texto = texto.slice(1).trim();
    }
    const cierra = terminaConMas(texto);
    if (cierra) {
      texto = texto.slice(0, -1).trim();
    }
    if (texto !== '' && !esRuido({ ...linea, texto }) && !esEtiqueta(linea)) {
      partes[partes.length - 1].push(texto);
    }
    if (cierra) {
      partes.push([]);
    }
  }
  const textos = partes
    .map((parte) =>
      limpiarNombre(parte.join(' ').replace(/\bCont\.\s*/gi, '')),
    )
    .filter((texto) => /\p{L}{2}/u.test(texto));
  if (textos.length < 2) {
    return null;
  }
  const set = nombreDeSet(textos);
  return {
    nombre: variante ?? set.nombre,
    // El nombre de la variante ya dice qué trae («Apple Batido + Colonia»).
    descripcion: variante === null ? set.descripcion : null,
    precio: deOtroSet ?? {
      vigente,
      normal,
      tope: usadas[usadas.length - 1],
      lineas: usadas,
    },
  };
}

interface PaginaLeida {
  candidatos: Candidato[];
  /** La página tiene algún precio vigente impreso. */
  conPrecios: boolean;
  /** Ofertas de la página que no son el precio propio de ningún producto (para la vecina). */
  libres: Precio[];
  /** D-111: SET de combinación de la página. */
  combinaciones: SetCombinacion[];
  lineas: Linea[];
}

/** D-111: «SET US$ 19.50 · 1. Rímel + 2. Delineador»: dos productos con sus propios códigos. */
interface SetCombinacion {
  grupo: string;
  precio: Precio;
  partes: [string, string];
  /** D-156: líneas «1. …» y «2. …» del recuadro, para ubicar los códigos impresos dentro. */
  inicios: [Linea, Linea];
}

/** Hasta dónde, por debajo del precio, se buscan las partes «1. … + 2. …» del SET. */
const VENTANA_PARTES_SET = 120;
/** D-156: hasta dónde, por debajo del precio, van los códigos impresos dentro del recuadro del SET. */
const VENTANA_CODIGOS_SET = 200;
/** Hasta dónde, por encima del código, se busca el título de su producto. */
const VENTANA_TITULO_COMBINACION = 50;
/** Hasta dónde, por encima del código, se busca la ficha numerada («2. Delineados»). */
const VENTANA_FICHA_COMBINACION = 80;
const PALABRAS_SIN_PESO = new Set(['cont', 'para', 'cada', 'tono', 'tonos', 'desde']);

/** Palabras con peso de un texto, sin tildes y en minúsculas. */
function palabrasDe(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((p) => p.length >= 4 && !PALABRAS_SIN_PESO.has(p));
}

/** Dos palabras se parecen si son iguales o comparten sus 6 primeras letras («delineados», «delineador»). */
function sePareceA(a: string, b: string): boolean {
  return a === b || (a.length >= 6 && b.length >= 6 && a.slice(0, 6) === b.slice(0, 6));
}

function coincide(texto: string, parte: string): boolean {
  const deLaParte = palabrasDe(parte);
  return palabrasDe(texto).some((p) => deLaParte.some((q) => sePareceA(p, q)));
}

/** Nombre de una parte: «1. Delineador Plumón», «Tattoo Cont. 0.80 ml» → «Delineador Plumón Tattoo». */
function textoDeParte(lineas: readonly Linea[]): string {
  return lineas
    .map((l) => l.texto.trim().replace(/\s*Cont\..*$/i, ''))
    .join(' ')
    .replace(/^\d\.\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** La línea cierra el nombre de una parte: dato técnico, descripción o instrucción del SET. */
function cierraParte(linea: Linea): boolean {
  const texto = linea.texto.trim();
  return /^Cont\./i.test(texto) || esDescripcion(linea) || /^(Elige|Cualquier)\b/i.test(texto);
}

/**
 * D-111: lee los SET de combinación de la página: un encabezado «SET», su precio y
 * exactamente dos partes numeradas unidas por «+». Si algo no cuadra, no hay combinación.
 */
function leerCombinaciones(lineas: readonly Linea[], numero: number): SetCombinacion[] {
  const resultado: SetCombinacion[] = [];
  for (const encabezado of lineas.filter((l) => /^SET$/i.test(l.texto.trim()))) {
    const debajo = lineas
      .filter(
        (l) =>
          l !== encabezado &&
          l.y1 > encabezado.y1 &&
          columnaCompartida(l, encabezado) &&
          !l.conCodigo,
      )
      .toSorted((a, b) => a.y1 - b.y1);
    const lineaPrecio = debajo.find(
      (l) => l.y1 - encabezado.y1 <= VENTANA_COMBINACION && l.precios.some((p) => !p.normal),
    );
    const vigente = lineaPrecio?.precios.find((p) => !p.normal);
    if (lineaPrecio === undefined || vigente === undefined) {
      continue;
    }
    const lineaNormal = debajo.find(
      (l) =>
        l.y1 > lineaPrecio.y1 &&
        l.y1 - lineaPrecio.y1 <= DISTANCIA_PRECIO_NORMAL &&
        l.precios.some((p) => p.normal),
    );
    const zona = debajo.filter(
      (l) => l.y1 > lineaPrecio.y1 && l.y1 - lineaPrecio.y1 <= VENTANA_PARTES_SET,
    );
    const inicio1 = zona.findIndex((l) => /^1\.\s*\S/.test(l.texto.trim()));
    const mas = zona.findIndex((l, i) => i > inicio1 && l.texto.trim() === '+');
    const inicio2 = mas + 1;
    if (inicio1 < 0 || mas < 0 || !/^2\.\s*\S/.test(zona[inicio2]?.texto.trim() ?? '')) {
      continue;
    }
    const fin2 = zona.findIndex((l, i) => i > inicio2 && cierraParte(l));
    // D-156: «Crecimiento Cont. 11 g» cierra la parte, pero su primera palabra es del nombre.
    const conContenido = zona.findIndex((l, i) => i > inicio2 && /\sCont\./i.test(l.texto.trim()));
    const finParte2 =
      conContenido >= 0 && (fin2 < 0 || conContenido <= fin2)
        ? conContenido + 1
        : fin2 < 0
          ? inicio2 + 2
          : fin2;
    const parte1 = textoDeParte(zona.slice(inicio1, mas).filter((l) => !/^Cont\./i.test(l.texto.trim())));
    const parte2 = textoDeParte(zona.slice(inicio2, finParte2));
    if (!/\p{L}{3}/u.test(parte1) || !/\p{L}{3}/u.test(parte2)) {
      continue;
    }
    resultado.push({
      grupo: `p${numero}-${resultado.length + 1}`,
      partes: [parte1, parte2],
      inicios: [zona[inicio1], zona[inicio2]],
      precio: {
        vigente: vigente.valor,
        normal: lineaNormal?.precios.find((p) => p.normal)?.valor ?? null,
        tope: lineaPrecio,
        lineas: lineaNormal ? [lineaPrecio, lineaNormal] : [lineaPrecio],
      },
    });
  }
  return resultado;
}

/** Líneas de texto (sin código) justo por encima de un código, en su columna; la más cercana primero. */
function encimaDe(ancla: Linea, lineas: readonly Linea[], alto: number): Linea[] {
  return lineas
    .filter(
      (l) =>
        !l.conCodigo &&
        l.y1 < ancla.y1 &&
        ancla.y1 - l.y1 <= alto &&
        l.x1 >= ancla.x0 - 20 &&
        l.x0 <= ancla.x1 + 60,
    )
    .toSorted((a, b) => b.y1 - a.y1);
}

interface Asignacion {
  parte: 1 | 2;
  titulo: string | null;
  /** D-156: código impreso dentro del recuadro del SET, con su opción en la línea de arriba. */
  opcion?: string;
}

/**
 * D-156: código impreso dentro del recuadro del SET («2. Crece Extreme Rímel … · Rímel Fácil
 * Retirado CÓD. 4681 · Rímel a Prueba de Agua CÓD. 6249»). Ya tomó el precio del SET como suyo;
 * es de la parte numerada que tiene más cerca por arriba y su opción es la línea de encima.
 */
function dentroDelRecuadro(
  candidato: Candidato,
  lineas: readonly Linea[],
  set: SetCombinacion,
): Asignacion | null {
  const { ancla } = candidato;
  const [uno, dos] = set.inicios;
  if (
    candidato.precio?.vigente !== set.precio.vigente ||
    !columnaCompartida(ancla, set.precio.tope) ||
    ancla.y1 <= uno.y1 ||
    ancla.y1 - set.precio.tope.y1 > VENTANA_CODIGOS_SET
  ) {
    return null;
  }
  const [encima] = encimaDe(ancla, lineas, VENTANA_TITULO_COMBINACION);
  const opcion = encima?.texto.trim() ?? '';
  if (!/^\p{Lu}/u.test(opcion) || /\bCont\./i.test(opcion) || [...opcion].length > LONGITUD_MAXIMA_TITULO) {
    return null;
  }
  return { parte: ancla.y1 > dos.y1 ? 2 : 1, titulo: null, opcion };
}

/** Parte de un código por el título de su producto o por su ficha numerada; `null` si no se sabe. */
function parteDelCodigo(
  candidato: Candidato,
  lineas: readonly Linea[],
  set: SetCombinacion,
): Asignacion | null {
  const cerca = encimaDe(candidato.ancla, lineas, VENTANA_TITULO_COMBINACION);
  const porPalabras = ([1, 2] as const).filter((n) =>
    cerca.some((l) => coincide(l.texto, set.partes[n - 1])),
  );
  if (porPalabras.length === 1) {
    const [parte] = porPalabras;
    const titulo = cerca.find((l) => coincide(l.texto, set.partes[parte - 1]));
    return { parte, titulo: titulo?.texto.trim().replace(/^\d\.\s*/, '') ?? null };
  }
  const ficha = encimaDe(candidato.ancla, lineas, VENTANA_FICHA_COMBINACION)
    .map((l) => /^([12])\.\s*\S/.exec(l.texto.trim()))
    .find((m) => m !== null);
  return ficha ? { parte: ficha[1] === '1' ? 1 : 2, titulo: null } : null;
}

/**
 * D-111: reparte los códigos sin precio de la página del SET y de su vecina del pliego entre
 * las dos partes. Primero por el título de su producto (palabras de la parte), luego por la
 * ficha numerada («2. Delineados») y, al final, por descarte: si una sola parte quedó sin
 * códigos, los que faltan son de ella. Si alguna parte queda vacía, no se asigna nada.
 */
function asignarCombinaciones(leidas: ReadonlyMap<number, PaginaLeida>): void {
  for (const [numero, leida] of leidas) {
    if (leida.combinaciones.length !== 1) {
      continue;
    }
    const [set] = leida.combinaciones;
    const paginas = [numero, numeroVecina(numero)]
      .map((n) => leidas.get(n))
      .filter((p): p is PaginaLeida => p !== undefined);
    const asignados = new Map<Candidato, Asignacion>();
    const pendientes: Candidato[] = [];
    for (const c of leida.candidatos.filter((x) => x.codigo !== null && x.precio !== null)) {
      const asignacion = dentroDelRecuadro(c, leida.lineas, set);
      if (asignacion !== null) {
        asignados.set(c, asignacion);
      }
    }
    for (const pagina of paginas) {
      for (const c of pagina.candidatos.filter((x) => x.codigo !== null && x.precio === null)) {
        const asignacion = parteDelCodigo(c, pagina.lineas, set);
        if (asignacion === null) {
          pendientes.push(c);
        } else {
          asignados.set(c, asignacion);
        }
      }
    }
    const conCodigos = new Set([...asignados.values()].map((a) => a.parte));
    if (pendientes.length > 0 && conCodigos.size === 1) {
      const parte = conCodigos.has(1) ? 2 : 1;
      for (const c of pendientes) {
        asignados.set(c, { parte, titulo: null });
      }
    }
    if (new Set([...asignados.values()].map((a) => a.parte)).size !== 2) {
      continue;
    }
    for (const pagina of paginas) {
      pagina.candidatos = pagina.candidatos.map((leido) => {
        const asignado = asignados.get(leido);
        if (asignado === undefined) {
          return leido;
        }
        // D-175: es una parte del SET, no el set entero: no lleva «Incluye: …».
        const { descripcionFija, ...resto } = leido;
        const c: Candidato = descripcionFija?.startsWith(INICIO_DESCRIPCION_SET) ? resto : leido;
        // El título de la ficha solo precisa una parte con opciones («BB Cream Hidratante o
        // Matificante» → «BB Cream Matificante»); si no, manda el nombre de la parte del SET.
        const parte = set.partes[asignado.parte - 1];
        if (asignado.opcion !== undefined) {
          // D-156: «Crece Extreme Rímel Acelerador de Crecimiento – Rímel Fácil Retirado».
          return {
            ...c,
            precio: set.precio,
            nombreFijo: asignado.opcion,
            combinacion: {
              grupo: set.grupo,
              parte: asignado.parte,
              nombreParte: `${parte}${SEPARADOR_FICHA}${asignado.opcion}`,
            },
          };
        }
        const nombreParte =
          asignado.titulo !== null &&
          /\so\s/i.test(parte) &&
          [...asignado.titulo].length <= LONGITUD_MAXIMA_TITULO
            ? asignado.titulo
            : parte;
        return {
          ...c,
          precio: set.precio,
          combinacion: { grupo: set.grupo, parte: asignado.parte, nombreParte },
        };
      });
    }
  }
}

/**
 * «Uniquecil Extra XL Rímel Alargador – Marrón». Si el tono repite la parte, no parece un tono
 * (una descripción en minúsculas, un texto largo) o no se leyó, queda solo la parte.
 */
function nombreDeCombinacion(tono: string, parte: string): string {
  const limpio = tono.trim();
  const palabras = limpio.split(/\s+/).filter((p) => p !== '' && !PALABRAS_DE_ENLACE.test(p));
  if (
    limpio === '' ||
    coincide(limpio, parte) ||
    limpio.startsWith(PREFIJO_NOMBRE_NO_LEIDO) ||
    !/^\p{Lu}/u.test(limpio) ||
    palabras.length > PALABRAS_MAXIMAS_VARIANTE ||
    [...limpio].length > LONGITUD_MAXIMA_VARIANTE
  ) {
    return parte;
  }
  return `${parte}${SEPARADOR_FICHA}${limpio}`;
}

/** Si el precio empieza a más de esto del borde de su línea, el texto de antes es de otra columna. */
const SEPARACION_COLUMNAS = 60;

/**
 * «control de grasa y brillo***. US$ 10.40»: el PDF juntó en una línea el final de un texto
 * de otra columna y un precio. Se separan en dos bloques para que el precio quede en su columna.
 */
function separarPrecioDeOtraColumna(bloque: BloqueTexto): BloqueTexto[] {
  const indice = bloque.texto.search(/(P\.?\s*Normal\s*)?US\$/i);
  if (indice <= 0) {
    return [bloque];
  }
  const antes = bloque.texto.slice(0, indice).trim();
  const ancho = bloque.x1 - bloque.x0;
  const x = bloque.x0 + (indice / Math.max(1, bloque.texto.length)) * ancho;
  // Solo una frase larga de otra columna (no «OFERTA», «A TAN SOLO» ni un nombre corto).
  if (
    x - bloque.x0 < SEPARACION_COLUMNAS ||
    [...antes].length < 15 ||
    /OFERTA|TAN SOLO|DESDE/i.test(antes) ||
    PATRON_CODIGO.test(bloque.texto)
  ) {
    return [bloque];
  }
  return [
    { ...bloque, texto: antes, x1: x - 2 },
    { ...bloque, texto: bloque.texto.slice(indice).trim(), x0: x },
  ];
}

/**
 * «US$ 38.00 US$ 14.00»: el PDF juntó en una línea los precios de dos fichas vecinas (p. 41,
 * pulsera y argollas). Si la línea tiene solo dos precios vigentes y el segundo empieza en otra
 * columna, se separan para que cada uno quede sobre su código.
 */
function separarDosPrecios(bloque: BloqueTexto): BloqueTexto[] {
  const partes = /^(US\$\s*\d+(?:[.,]\d{2})?)\s+(US\$\s*\d+(?:[.,]\d{2})?)$/i.exec(bloque.texto.trim());
  if (partes === null) {
    return [bloque];
  }
  const texto = bloque.texto.trim();
  const indice = texto.lastIndexOf(partes[2]);
  const x = bloque.x0 + (indice / Math.max(1, texto.length)) * (bloque.x1 - bloque.x0);
  if (x - bloque.x0 < SEPARACION_COLUMNAS) {
    return [bloque];
  }
  return [
    { ...bloque, texto: partes[1], x1: x - 2 },
    { ...bloque, texto: partes[2], x0: x },
  ];
}

/** D-168: «1. Clinical CÓD. 733»: un elemento numerado con su código en la misma línea. */
const NUMERADO_CON_CODIGO = /^\d{1,2}\s*[.)]\s+(.+?)\s+C[ÓO]D\.\s*\S+\s*$/i;
/** D-168: salto máximo (puntos) entre dos elementos de la lista. */
const SALTO_LISTA = 20;
/** D-168: salto máximo al buscar su título (el bloque de precio deja más aire: C13 p. 116). */
const SALTO_TITULO_LISTA = 26;

/** D-168: el bloque de precio de una ficha («OFERTA», «US$ 17.40 c/u», «40% dscto.», «P. Normal…»). */
const esDelPrecio = (linea: Linea): boolean =>
  esRuido(linea) || esEtiqueta(linea) || /P\.\s*Normal/i.test(linea.texto);

/** D-168: separa «Roll on Cont. 50 g» en título y contenido. */
function partirContenido(texto: string, titulo: string[], contenido: string[]): void {
  const [antes = '', ...cont] = texto.split(CONTENIDO_EN_LINEA);
  if (PATRON_CONTENIDO.test(antes)) {
    contenido.push(antes.trim());
  } else if (antes.trim() !== '') {
    titulo.push(antes.trim());
  }
  contenido.push(...cont.map((c) => c.trim()));
}

/** D-168: las líneas seguidas de una columna desde `inicio` hacia `sentido`, hasta un salto o un código. */
function seguidas(inicio: Linea, lineas: readonly Linea[], sentido: 1 | -1, incluirInicio: boolean): Linea[] {
  const columna = lineas
    .filter((l) => Math.abs(l.x0 - inicio.x0) <= 6 && (sentido === 1 ? l.y1 > inicio.y1 : l.y1 < inicio.y1))
    .toSorted((a, b) => sentido * (a.y1 - b.y1));
  const resultado: Linea[] = incluirInicio ? [inicio] : [];
  let anterior = inicio;
  for (const linea of columna) {
    if (Math.abs(linea.y1 - anterior.y1) > SALTO_TITULO_LISTA || linea.conCodigo) break;
    resultado.push(linea);
    anterior = linea;
  }
  return resultado;
}

/**
 * D-168: el tipo de producto de una lista numerada y el contenido de su ficha. Se busca encima de la
 * lista (saltando el bloque de precio), debajo (C13 p. 114) o a su izquierda, en la misma altura que
 * el primer elemento (C13 p. 121: «Desodorante Roll on / Cont. 50 g»). Ante la duda, nada (RN-13).
 */
function tituloDeLista(anclas: readonly Linea[], lineas: readonly Linea[]): { titulo: string[]; contenido: string | null } | null {
  const primera = anclas[0];
  const ultima = anclas[anclas.length - 1];
  const leer = (candidatas: readonly Linea[], haciaArriba: boolean): { titulo: string[]; contenido: string | null } | null => {
    const titulo: string[] = [];
    const contenido: string[] = [];
    let precioVisto = false;
    for (const linea of candidatas) {
      if (esDelPrecio(linea)) {
        // El bloque de precio se salta una vez, antes del título (encima: «Crema para Cuerpo / Cont. /
        // OFERTA / US$…»); después del título, corta.
        if (titulo.length > 0 || contenido.length > 0 || (precioVisto && !haciaArriba)) break;
        precioVisto = true;
        continue;
      }
      if (precioVisto && !haciaArriba) break;
      const partes: string[] = [];
      partirContenido(linea.texto.trim(), partes, contenido);
      if (haciaArriba) titulo.unshift(...partes);
      else titulo.push(...partes);
    }
    const unido = titulo.join(' ').trim();
    if (unido === '' || unido.split(/\s+/).length > 6 || /[.!?:]$/.test(unido) || /^\d/.test(unido)) return null;
    return { titulo, contenido: contenido[0] ?? null };
  };
  const arriba = leer(seguidas(primera, lineas, -1, false), true);
  if (arriba !== null) return arriba;
  const abajo = leer(seguidas(ultima, lineas, 1, false), false);
  if (abajo !== null) return abajo;
  const izquierda = lineas
    .filter((l) => !l.conCodigo && Math.abs(l.y1 - primera.y1) <= 3 && l.x0 < primera.x0 && primera.x0 - l.x0 <= 130)
    .toSorted((a, b) => b.x0 - a.x0)[0];
  return izquierda === undefined ? null : leer(seguidas(izquierda, lineas, 1, true), false);
}

/**
 * D-168: «Desodorantes Perfumados» → «Desodorante Perfumado»: si la primera palabra va en plural,
 * también los adjetivos que la acompañan («-os», «-as»).
 */
function tipoEnSingular(tipo: string): string {
  const singular = enSingular(tipo);
  if (singular === tipo) return tipo;
  const [primeraPalabra = '', ...resto] = singular.split(' ');
  return [primeraPalabra, ...resto.map((p) => (/^\p{Ll}*\p{L}{3,}[ao]s$/u.test(p) && !/^(de|del|las|los)$/i.test(p) ? p.slice(0, -1) : p))].join(' ');
}

/**
 * D-175 (C13 p. 28 y 140): el desodorante perfumado lleva el nombre de su fragancia («Ohm», «Arom
 * Absolute») y su tipo va en la descripción. «Clinical» u «Original» sí necesitan su tipo.
 */
const TIPO_EN_LA_DESCRIPCION = /^Desodorante\s+Perfumado\b/i;
const VARIANTE_SIN_FRAGANCIA = /^(?:Clinical|Sensitive|Original|Aclarante)\b/i;

/**
 * D-168 (C13 p. 121, 116, 143): ficha con su tipo arriba y una lista numerada de variantes
 * («Desodorante Aerosol / Cont. 150 ml / 1. Clinical CÓD. 733 / 2. Aclarante CÓD. 732»). Cada código
 * se llama «tipo + variante» («Desodorante Aerosol Clinical») y lleva el contenido de la ficha. Solo
 * con dos variantes o más y un título corto justo encima, sin cruzar un precio.
 */
function listasNumeradasConTitulo(candidatos: readonly Candidato[], lineas: readonly Linea[]): Candidato[] {
  const numerados = candidatos.filter(
    (c) => c.codigo !== null && c.combinacion === undefined && NUMERADO_CON_CODIGO.test(c.ancla.texto.trim()),
  );
  const resultado = [...candidatos];
  const vistos = new Set<Candidato>();
  for (const primero of numerados.toSorted((a, b) => a.ancla.y1 - b.ancla.y1)) {
    if (vistos.has(primero)) continue;
    const grupo = [primero];
    for (;;) {
      const ultimo = grupo[grupo.length - 1];
      const siguiente = numerados.find(
        (c) => !grupo.includes(c) && Math.abs(c.ancla.x0 - ultimo.ancla.x0) <= 6 && c.ancla.y1 > ultimo.ancla.y1 && c.ancla.y1 - ultimo.ancla.y1 <= SALTO_LISTA,
      );
      if (siguiente === undefined) break;
      grupo.push(siguiente);
    }
    grupo.forEach((c) => vistos.add(c));
    if (grupo.length < 2) continue;
    // D-170 (C13 p. 28 y 140): si la lista está lejos, su tipo es el título de la oferta que da el precio.
    const deLaOferta = grupo.map((c) => c.tituloFicha).find((t) => t !== undefined && t !== null);
    const encontrado =
      tituloDeLista(grupo.map((c) => c.ancla), lineas) ??
      (deLaOferta === undefined || deLaOferta === null ? null : { titulo: [deLaOferta], contenido: null });
    if (encontrado === null) continue;
    const { titulo, contenido } = encontrado;
    const tipo = tipoEnSingular(limpiarNombre(titulo.join(' ')));
    if (tipo === '' || tipo.split(/\s+/).length > 6 || /[.!?]$/.test(tipo)) continue;
    for (const c of grupo) {
      const variante = limpiarNombre(NUMERADO_CON_CODIGO.exec(c.ancla.texto.trim())?.[1] ?? '');
      if (variante === '') continue;
      const conTipoAparte = TIPO_EN_LA_DESCRIPCION.test(tipo) && !VARIANTE_SIN_FRAGANCIA.test(variante);
      const nombre = conTipoAparte || primera(variante) === primera(tipo) ? variante : `${tipo} ${variante}`;
      const i = resultado.indexOf(c);
      resultado[i] = {
        ...resultado[i],
        nombreFijo: nombre,
        ...(contenido === null ? {} : { detalleDeLista: contenido }),
        ...(conTipoAparte ? { tipoDeLista: tipo } : {}),
      };
    }
  }
  return resultado;
}

/** D-168: «OFERTA» o «OFERTA DE», primera línea del título de una oferta. */
const INICIO_TITULO_OFERTA = /^OFERTA(?:\s+DE)?$/i;

/**
 * D-168: la palabra en mayúsculas justo debajo de «OFERTA» / «OFERTA DE» («MILLONARIA»,
 * «LANZAMIENTO») es parte del título de la oferta, no el nombre del producto.
 */
function marcarEncabezadosDeOferta(lineas: readonly Linea[]): void {
  for (const inicio of lineas.filter((l) => INICIO_TITULO_OFERTA.test(l.texto.trim()))) {
    const debajo = lineas
      .filter((l) => Math.abs(l.x0 - inicio.x0) <= 6 && l.y1 > inicio.y1 && l.y1 - inicio.y1 <= 20)
      .toSorted((a, b) => a.y1 - b.y1)[0];
    const texto = debajo?.texto.trim() ?? '';
    if (debajo !== undefined && texto.split(/\s+/).length <= 3 && /\p{Lu}/u.test(texto) && texto === texto.toLocaleUpperCase('es')) {
      debajo.encabezado = true;
    }
  }
}

/** D-170: «A 43231, B 43232,»: letras con su código, separadas por comas. */
const LISTA_DE_LETRAS = /^(?:[A-ZÑ]\s+\d{4,6}\s*[,.]?\s*)+$/;
const LETRA_CON_CODIGO = /([A-ZÑ])\s+(\d{4,6})/g;
const CODIGO_AL_INICIO = /^C[ÓO]D\.?\s*/i;
/** D-170: aire máximo entre dos renglones seguidos de la misma lista. */
const SALTO_RENGLON = 14;
/** D-170: «4. Ccori Rosé 505»: un elemento numerado que termina en un código sin «CÓD.». */
const NUMERADO_SIN_COD = /^(\d{1,2}\s*[.)]\s+\p{L}.*?\p{L})\s+(\d{3,6})$/u;

const seguidoDe = (a: BloqueTexto, b: BloqueTexto, salto: number): boolean =>
  Math.abs(a.x0 - b.x0) <= 6 && b.y1 > a.y1 && b.y1 - a.y1 <= salto;

/**
 * D-170 (C13 p. 47 y 48): «CÓD. A 43231, B 43232,» / «C 43233, D 43234,»…: cada letra es una opción
 * del mismo producto. La lista queda en un solo renglón con el primer código y todas sus letras.
 */
function juntarLetras(lineas: readonly Linea[]): Linea[] {
  const usadas = new Set<Linea>();
  const juntas = new Map<Linea, Linea>();
  for (const inicio of lineas) {
    const lista = inicio.texto.trim().replace(CODIGO_AL_INICIO, '');
    if (lista === inicio.texto.trim() || !LISTA_DE_LETRAS.test(lista)) continue;
    const renglones = [lista];
    let ultima = inicio;
    for (;;) {
      const anterior = ultima;
      const siguiente = lineas.find(
        (l) => !usadas.has(l) && seguidoDe(anterior, l, SALTO_RENGLON) && LISTA_DE_LETRAS.test(l.texto.trim()),
      );
      if (siguiente === undefined) break;
      renglones.push(siguiente.texto.trim());
      usadas.add(siguiente);
      ultima = siguiente;
    }
    const letras = [...renglones.join(' ').matchAll(LETRA_CON_CODIGO)].map((m) => ({ letra: m[1], codigo: m[2] }));
    juntas.set(inicio, { ...inicio, texto: `CÓD. ${letras[0].codigo}`, codigo: letras[0].codigo, conCodigo: true, letras });
  }
  return lineas.filter((l) => !usadas.has(l)).map((l) => juntas.get(l) ?? l);
}

/**
 * D-170 (C13 p. 28): en una lista numerada donde los demás llevan «CÓD.», el número final del que no
 * lo trae («4. Ccori Rosé 505») también es su código. Con dos vecinos o más, para no inventar.
 */
function completarCodigosDeLista(bloques: readonly BloqueTexto[]): BloqueTexto[] {
  return bloques.map((bloque) => {
    const partes = NUMERADO_SIN_COD.exec(bloque.texto.trim());
    if (partes === null) return bloque;
    const vecinos = bloques.filter(
      (b) =>
        Math.abs(b.x0 - bloque.x0) <= 6 &&
        Math.abs(b.y1 - bloque.y1) <= 2 * SALTO_LISTA &&
        NUMERADO_CON_CODIGO.test(b.texto.trim()),
    );
    return vecinos.length < 2 ? bloque : { ...bloque, texto: `${partes[1]} CÓD. ${partes[2]}` };
  });
}

/**
 * D-175 (C13 p. 140): «1. Arom Absolute» / «CÓD. 507»: el código cae en el renglón de abajo mientras
 * los demás de la lista lo llevan en el suyo («2. Ohm CÓD. 392»). Se une en uno solo.
 */
function unirCodigosPartidos(bloques: readonly BloqueTexto[]): BloqueTexto[] {
  const usados = new Set<BloqueTexto>();
  const unidos = bloques.map((bloque) => {
    const texto = bloque.texto.trim();
    if (!/^C[ÓO]D\.\s*\d+$/i.test(texto)) return bloque;
    const arriba = bloques.find(
      (b) => seguidoDe(b, bloque, SALTO_RENGLON) && /^\d{1,2}\s*[.)]\s+\p{L}/u.test(b.texto.trim()) && !PATRON_CODIGO.test(b.texto),
    );
    const enLista = bloques.some(
      (b) => Math.abs(b.x0 - bloque.x0) <= 6 && Math.abs(b.y1 - bloque.y1) <= SALTO_LISTA && NUMERADO_CON_CODIGO.test(b.texto.trim()),
    );
    if (arriba === undefined || !enLista) return bloque;
    usados.add(arriba);
    return { ...bloque, texto: `${arriba.texto.trim()} ${texto}`, x1: Math.max(arriba.x1, bloque.x1), y0: arriba.y0 };
  });
  return unidos.filter((b) => !usados.has(b));
}

/**
 * D-170 (C13 p. 27): «1. Mix & Chic Mango» / «Tonic CÓD. 2190»: el nombre numerado sigue en el
 * renglón del código. Se une en uno solo.
 */
function unirNombresPartidos(bloques: readonly BloqueTexto[]): BloqueTexto[] {
  const usados = new Set<BloqueTexto>();
  const unidos = bloques.map((bloque) => {
    const texto = bloque.texto.trim();
    if (!/^\p{L}[^.:]*\s+C[ÓO]D\.\s*\d+$/u.test(texto) || CODIGO_AL_INICIO.test(texto)) return bloque;
    const arriba = bloques.find(
      (b) => seguidoDe(b, bloque, SALTO_RENGLON) && /^\d{1,2}\s*[.)]\s+\S/.test(b.texto.trim()) && !PATRON_CODIGO.test(b.texto),
    );
    if (arriba === undefined) return bloque;
    usados.add(arriba);
    return { ...bloque, texto: `${arriba.texto.trim()} ${texto}`, x1: Math.max(arriba.x1, bloque.x1), y0: arriba.y0 };
  });
  return unidos.filter((b) => !usados.has(b));
}

/**
 * D-170 (C13 p. 78): el PDF pega el título impreso de lado con el precio que le sigue («Comienza a
 * MaquiYArteUS$ 6.00»). Se quita el título y el precio vuelve a la columna de su «OFERTA».
 */
function separarTituloDeLado(bloques: readonly BloqueTexto[], girados: readonly BloqueTexto[]): BloqueTexto[] {
  return bloques.map((bloque) => {
    const texto = bloque.texto.trim();
    const titulo = girados.map((g) => g.texto.trim()).find((g) => g.length >= 4 && texto.startsWith(g) && /^\s*US\$/.test(texto.slice(g.length)));
    if (titulo === undefined) return bloque;
    const oferta = bloques
      .filter((b) => /^OFERTA\b/i.test(b.texto.trim()) && b.y1 < bloque.y1 && bloque.y1 - b.y1 <= 20 && b.x0 >= bloque.x0)
      .toSorted((a, b) => b.y1 - a.y1)[0];
    if (oferta === undefined) return bloque;
    const precio = texto.slice(titulo.length).trim();
    const altura = 14;
    return {
      ...bloque,
      texto: precio,
      x0: oferta.x0,
      x1: oferta.x0 + precio.length * altura * 0.55,
      y0: bloque.y1 - altura,
      altura,
      tramos: [{ texto: precio, fuente: bloque.tramos?.[0]?.fuente ?? '', x0: oferta.x0 }],
    };
  });
}

/** D-170: una cuadrícula de tonos: códigos en la misma fila o en la fila siguiente. */
const FILA_CUADRICULA = 3;
const SALTO_CUADRICULA = 75;
const ANCHO_CUADRICULA = 220;

/**
 * D-170 (C13 p. 78): dos fichas con su cuadrícula de tonos en la misma página, una «c/u» arriba y otra
 * con su propia oferta. Los tonos sin precio de la cuadrícula de la segunda toman el precio de su
 * ficha (el del código que ya lo tiene), no el «c/u» de la primera.
 */
function compartirEnLaCuadricula(candidatos: readonly Candidato[], lineas: readonly Linea[]): Candidato[] {
  if (!lineas.some((l) => l.precios.some((p) => !p.normal) && esCadaUno(l, lineas))) return [...candidatos];
  const resultado = [...candidatos];
  for (const dueno of candidatos) {
    const precio = dueno.precio;
    if (dueno.codigo === null || precio === null || precio.lineas.some((l) => esCadaUno(l, lineas))) continue;
    const cerca = candidatos.filter(
      (c) => c.codigo !== null && c.precio === null && c.combinacion === undefined && Math.abs(c.ancla.x0 - dueno.ancla.x0) <= ANCHO_CUADRICULA,
    );
    const fila = cerca.filter((c) => Math.abs(c.ancla.y1 - dueno.ancla.y1) <= FILA_CUADRICULA);
    if (fila.length < 2 || !fila.every((c) => tonoSobreElCodigo(c.ancla, lineas) !== null)) continue;
    const debajo = cerca.filter(
      (c) => c.ancla.y1 - dueno.ancla.y1 > FILA_CUADRICULA && c.ancla.y1 - dueno.ancla.y1 <= SALTO_CUADRICULA && tonoSobreElCodigo(c.ancla, lineas) !== null,
    );
    const producto = aNombreYDescripcion(dueno.pila);
    if (producto.nombre === '' || esNombreDudoso(producto.nombre)) continue;
    for (const c of [dueno, ...fila, ...debajo]) {
      const tono = tonoSobreElCodigo(c.ancla, lineas);
      if (tono === null) continue;
      resultado[resultado.indexOf(c)] = {
        ...c,
        precio,
        compartido: true,
        pilaLejana: true,
        nombreFijo: producto.nombre,
        tonoDeTira: `Tono: ${tono}`,
        descripcionFija: producto.descripcion,
      };
    }
  }
  return resultado;
}

/** D-170: un candidato por letra, con el mismo producto y el mismo precio. */
function repartirLetras(candidatos: readonly Candidato[]): Candidato[] {
  return candidatos.flatMap((c) =>
    c.ancla.letras === undefined ? [c] : c.ancla.letras.map(({ letra, codigo }) => ({ ...c, codigo, letra })),
  );
}

/**
 * D-170: el código lleva la nota «2 X 1» si su precio está justo debajo de ese título, también
 * cuando el precio es el suyo («2 X 1» / «US$ 50.00» / «Musk» / «CÓD. 216» / «Pide 1, recibe 2.»).
 */
function marcarDosPorUno(candidatos: readonly Candidato[], lineas: readonly Linea[]): Candidato[] {
  const titulos = lineas.filter((l) => PATRON_DOS_POR_UNO.test(l.texto.trim()));
  if (titulos.length === 0) return [...candidatos];
  return candidatos.map((c) => {
    const precios = c.precio?.lineas.filter((l) => l.precios.some((p) => !p.normal)) ?? [];
    const enOferta = precios.some((p) =>
      titulos.some((t) => t.y1 < p.y1 && p.y1 - t.y1 <= VENTANA_ENCABEZADO && columnaCompartida(t, p)),
    );
    return c.codigo !== null && c.combinacion === undefined && enOferta ? { ...c, dosPorUno: true } : c;
  });
}

function leerPagina(pagina: PaginaTexto): PaginaLeida {
  const bloques = separarTituloDeLado(
    pagina.bloques.filter((bloque) => bloque.texto.trim() !== ''),
    pagina.girados ?? [],
  )
    .flatMap(separarPrecioDeOtraColumna)
    .flatMap(separarDosPrecios);
  const lineas = juntarLetras(
    unirCodigosPartidos(unirNombresPartidos(completarCodigosDeLista(bloques)))
      .map(analizar)
      .toSorted((a, b) => a.y1 - b.y1 || a.x0 - b.x0),
  );
  marcarEncabezadosDeOferta(lineas);
  // D-159: el texto impreso de lado, bien unido, para los códigos que así no se entienden.
  const deLado = (pagina.girados ?? []).map(analizar);
  const reclamadas = new Set<Linea>();
  const candidatos: Candidato[] = [];

  const setsLeidos = new Map<Linea, Precio>();
  for (const linea of lineas.filter((l) => l.codigo !== null)) {
    const set = leerSet(linea, lineas, reclamadas, setsLeidos);
    if (set !== null) {
      setsLeidos.set(linea, set.precio);
      for (const usada of set.precio.lineas) {
        reclamadas.add(usada);
      }
      candidatos.push({
        ancla: linea,
        codigo: linea.codigo,
        precio: set.precio,
        pila: { lineas: [] },
        nombreFijo: set.nombre,
        ...(set.descripcion === null ? {} : { descripcionFija: set.descripcion }),
      });
      continue;
    }
    const precio = buscarPrecio(linea, lineas, reclamadas);
    if (precio !== null) {
      for (const usada of precio.lineas) {
        reclamadas.add(usada);
      }
    }
    // Primero el texto pegado por encima del bloque de precio; si no hay
    // (precio arriba y nombre entre el precio y el código), el más cercano al código.
    let pila: Pila = { lineas: [] };
    if (precio !== null) {
      pila = pilaDeNombre(precio.tope, linea, lineas);
    }
    if (pila.lineas.length === 0) {
      pila = pilaDeNombre(linea, linea, lineas);
    }
    if (pila.lineas.length === 0 && precio !== null) {
      // D-159 (C13 p. 7): «2. Aretes Ccori» / descripción / «A TAN SOLO» / precio / código.
      pila = pilaDeNombre(precio.tope, linea, lineas, true);
    }
    if (pila.lineas.length === 0 && textoAntesDelCodigo(linea) === '') {
      // D-159 (C13 p. 86 y 92): el nombre y su descripción en la columna de la izquierda del precio.
      // No si el código ya trae su nombre en la línea («2. Aclarante CÓD. 732»).
      pila = pilaALaIzquierda(linea, precio?.tope ?? linea, lineas);
    }
    if (pila.lineas.length === 0) {
      // «1. Gaïa CÓD. 354»: el nombre puede ir en la misma línea, antes del código.
      const previo = textoAntesDelCodigo(linea);
      if (previo !== '') {
        pila = { lineas: [{ ...linea, texto: previo }] };
      }
    }
    // «1. Gaïa Elixir CÓD. 2197»: en una lista numerada el nombre es el de su propia línea,
    // no el texto que está sobre el precio de la oferta. Si el número va en la primera línea
    // del nombre («1. Soy Sexy» / descripción / «CÓD. 2219»), el nombre es solo esa línea.
    const primeraDelNombre = pila.lineas[0];
    const nombreDeLinea = esElementoNumerado(linea)
      ? textoAntesDelCodigo(linea)
      : primeraDelNombre !== undefined &&
          esElementoNumerado(primeraDelNombre) &&
          esDescripcion(pila.lineas[1])
        ? primeraDelNombre.texto
        : '';
    // D-159 (C13 p. 98): el tono va sobre su código («Natural» / «CÓD. 170») y el producto, debajo
    // del precio compartido («US$ 7.00 c/u» / «BB Lips» / «Cont. 3.80 g»): «BB Lips – Natural».
    const precioDelProducto = precio ?? precioCompartidoDeLaPagina(lineas);
    if (pila.lineas.length === 0 && precioDelProducto !== null && nombreDeLinea === '') {
      const tono = tonoSobreElCodigo(linea, lineas);
      const producto = pilaBajoElPrecio(precioDelProducto, lineas);
      const nombreProducto = producto.lineas.length > 0 ? aNombreYDescripcion(producto).nombre : '';
      if (tono !== null && nombreProducto !== '' && !esNombreDudoso(nombreProducto)) {
        candidatos.push({
          ancla: linea,
          codigo: linea.codigo,
          precio,
          pila: producto,
          pilaLejana: true,
          nombreFijo: `${nombreProducto}${SEPARADOR_FICHA}${tono}`,
        });
        continue;
      }
    }
    // D-159 (C12 p. 43): «TALLA 6 CÓD. 43846» / «TALLA 7 CÓD. 43847»…: cada talla es una opción del
    // mismo producto; las de abajo no tienen nombre propio y toman el de la talla de arriba.
    const talla = TALLA_EN_LINEA.exec(linea.texto.trim());
    if (talla !== null && nombreDeLinea === '') {
      const anterior = candidatos.findLast(
        (c) => TALLA_EN_LINEA.test(c.ancla.texto.trim()) && mismaColumna(c.ancla, linea) && c.ancla.y1 < linea.y1,
      );
      const base =
        pila.lineas.length > 0
          ? aNombreYDescripcion(pila).nombre
          : anterior === undefined
            ? ''
            : (anterior.nombreBase ?? anterior.nombreFijo ?? aNombreYDescripcion(anterior.pila).nombre);
      if (base !== '') {
        candidatos.push({
          ancla: linea,
          codigo: linea.codigo,
          precio: precio ?? anterior?.precio ?? null,
          pila: pila.lineas.length > 0 ? pila : (anterior?.pila ?? pila),
          nombreBase: base,
          nombreFijo: `${base}${SEPARADOR_FICHA}Talla ${talla[1]}`,
        });
        continue;
      }
    }
    const fuenteNombre = fuenteDelCodigo(linea);
    candidatos.push({
      ancla: linea,
      codigo: linea.codigo,
      precio,
      pila: fuenteNombre === null ? pila : { ...pila, fuenteNombre },
      ...(nombreDeLinea === '' ? {} : { nombreFijo: limpiarNombre(nombreDeLinea) }),
    });
  }

  // Productos sin código: un precio de oferta suelto con un nombre pegado encima.
  for (const linea of lineas) {
    if (reclamadas.has(linea) || linea.conCodigo) {
      continue;
    }
    const vigente = linea.precios.find((precio) => !precio.normal);
    if (vigente === undefined || !/^OFERTA\b/i.test(linea.texto)) {
      continue;
    }
    const pila = pilaDeNombre(linea, linea, lineas);
    if (pila.lineas.length === 0) {
      continue;
    }
    const normal = linea.precios.find((precio) => precio.normal);
    reclamadas.add(linea);
    candidatos.push({
      ancla: linea,
      codigo: null,
      precio: {
        vigente: vigente.valor,
        normal: normal?.valor ?? null,
        tope: linea,
        lineas: [linea],
      },
      pila,
    });
  }

  const leidos = listasNumeradasConTitulo(tonosDeFichaSinCodigo(tonosDeLaTira(aplicarListasConAromas(conCodigosDeLado(
    heredarDeFichaPrincipal(
      heredarDeLaLista(
        heredarPrecioDeFicha(compartirEnLaCuadricula(heredarDeLaLista(candidatos, lineas), lineas), lineas, reclamadas),
        lineas,
      ),
      lineas,
      pagina,
    ),
    codigosDeLado(deLado, lineas),
  ), lineas), lineas), lineas), lineas).toSorted((a, b) => a.ancla.y1 - b.ancla.y1 || a.ancla.x0 - b.ancla.x0);
  const finales = repartirLetras(marcarDosPorUno(leidos, lineas));
  return {
    candidatos: finales,
    conPrecios: lineas.some((linea) => linea.precios.some((p) => !p.normal)),
    libres: ofertasLibres(lineas, reclamadas),
    combinaciones: leerCombinaciones(lineas, pagina.numero),
    lineas,
  };
}

/** Cuánto por encima del precio se mira si es un «2 X 1» o una promoción. */
const VENTANA_ENCABEZADO = 40;

/**
 * Ofertas de la página que no son el precio propio de un producto (ni de un set, ni de un
 * artículo promocional, ni «2 X 1», ni una combinación «SET»): las que pueden valer para las
 * variantes de la página vecina (D-104).
 */
function ofertasLibres(lineas: readonly Linea[], reclamadas: ReadonlySet<Linea>): Precio[] {
  const libres: Precio[] = [];
  for (const linea of lineas) {
    if (linea.conCodigo || reclamadas.has(linea) || esCombinacion(linea, lineas)) {
      continue;
    }
    const vigente = precioCadaUno(linea);
    if (vigente === null) {
      continue;
    }
    const cerca = lineas.filter(
      (vecina) =>
        columnaCompartida(vecina, linea) &&
        vecina.y1 >= linea.y1 - VENTANA_ENCABEZADO &&
        vecina.y1 <= linea.y1 + VENTANA_PROMOCIONAL_ABAJO,
    );
    if (
      cerca.some(
        (vecina) =>
          PATRON_DOS_POR_UNO.test(vecina.texto.trim()) ||
          PATRON_PROMOCIONAL.test(vecina.texto.trim()),
      )
    ) {
      continue;
    }
    const lineaNormal = lineas
      .filter(
        (vecina) =>
          vecina.precios.some((p) => p.normal) &&
          columnaCompartida(vecina, linea) &&
          vecina.y1 >= linea.y1 &&
          vecina.y1 - linea.y1 <= DISTANCIA_PRECIO_NORMAL,
      )
      .toSorted((a, b) => a.y1 - b.y1)[0];
    libres.push({
      vigente: vigente.valor,
      normal: lineaNormal?.precios.find((p) => p.normal)?.valor ?? null,
      tope: linea,
      lineas: [linea],
    });
  }
  return libres;
}

/** Página vecina del mismo pliego: las pares van a la izquierda y las impares a la derecha. */
function numeroVecina(numero: number): number {
  return numero % 2 === 0 ? numero + 1 : numero - 1;
}

/**
 * Variantes cuyo precio está en la página de al lado (D-104, regla del autor): si una página
 * no tiene ningún precio impreso y su vecina del pliego tiene **una sola** oferta libre, esa
 * oferta vale para los códigos sin precio (mismo producto, distinto color o aroma).
 */
function completarConLaVecina(leidas: ReadonlyMap<number, PaginaLeida>): void {
  for (const [numero, leida] of leidas) {
    if (leida.conPrecios || !leida.candidatos.some((c) => c.codigo !== null && c.precio === null)) {
      continue;
    }
    const libres = leidas.get(numeroVecina(numero))?.libres ?? [];
    if (libres.length !== 1) {
      continue;
    }
    const [oferta] = libres;
    leida.candidatos = leida.candidatos.map((c) =>
      c.codigo !== null && c.precio === null ? { ...c, compartido: true, precio: oferta } : c,
    );
  }
}

/** Hasta qué distancia vertical un código sigue la lista del de arriba (D-104). */
const DISTANCIA_LISTA = 40;

/**
 * Lista de códigos de la misma oferta (D-104; p. ej., «Apple / Berry / Mango Batido +
 * Colonia» bajo un solo precio): un código sin precio que sigue, en la misma columna y sin
 * otro precio en medio, a un código con precio toma ese precio.
 */
function heredarDeLaLista(
  candidatos: readonly Candidato[],
  lineas: readonly Linea[],
): Candidato[] {
  const resultado = [...candidatos];
  const orden = resultado
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.codigo !== null)
    .toSorted((a, b) => a.c.ancla.y1 - b.c.ancla.y1);
  for (const { c, i } of orden) {
    if (c.precio !== null) {
      continue;
    }
    const previo = orden
      .map(({ c: otro, i: j }) => ({ otro: resultado[j] ?? otro }))
      .filter(
        ({ otro }) =>
          otro !== c &&
          otro.ancla.y1 < c.ancla.y1 &&
          c.ancla.y1 - otro.ancla.y1 <= DISTANCIA_LISTA &&
          Math.abs(otro.ancla.x0 - c.ancla.x0) <= 12,
      )
      .toSorted((a, b) => b.otro.ancla.y1 - a.otro.ancla.y1)[0]?.otro;
    if (previo?.precio == null) {
      continue;
    }
    const hayPrecioEnMedio = lineas.some(
      (linea) =>
        linea.precios.some((p) => !p.normal) &&
        linea.y1 > previo.ancla.y1 &&
        linea.y1 < c.ancla.y1 &&
        columnaCompartida(linea, c.ancla),
    );
    if (!hayPrecioEnMedio) {
      resultado[i] = { ...c, compartido: true, precio: previo.precio };
      // El código que reparte su precio con la lista también lo comparte.
      const j = resultado.indexOf(previo);
      if (j >= 0) {
        resultado[j] = { ...previo, compartido: true };
      }
    }
  }
  return resultado;
}

/** D-153: cuántas líneas como máximo se juntan en un párrafo de notas del aroma. */
const LINEAS_MAXIMAS_NOTAS = 3;
/** D-153: distancia máxima (fracción del lado mayor de la página) entre las notas y su producto. */
const DISTANCIA_MAXIMA_NOTAS = 0.3;

const centro = (b: BloqueTexto): { x: number; y: number } => ({
  x: (b.x0 + b.x1) / 2,
  y: (b.y0 + b.y1) / 2,
});

/** D-153: productos que llevan notas de aroma (perfumes, colonias, lociones, sets de fragancia). */
const ES_FRAGANCIA =
  /\b(?:parfum|toilette|cologne|colonia|perfum\w*|fragancia|loci[oó]n|body\s+mist|splash|elixir)\b/i;

/** La primera palabra del nombre limpio, para reconocer los productos de la misma línea. */
const familia = (nombre: string): string =>
  (limpiarNombreFragancia(nombre).nombre.split(' ')[0] ?? '').toLowerCase();

/**
 * D-153: párrafos que describen el aroma («Con notas de rosa blanca, canela…», «Aroma floral») y a
 * qué productos de la página van: al más cercano (si está cerca) y a los de su misma línea de
 * fragancia (misma primera palabra). Solo se usa texto impreso en la página (DEC-105).
 */
function notasDeLaPagina(
  lineas: readonly Linea[],
  candidatos: readonly Candidato[],
  nombres: readonly string[],
  pagina: PaginaTexto,
): Map<number, string> {
  const resultado = new Map<number, string>();
  const usadas = new Set<Linea>();
  const ladoMayor = Math.max(pagina.ancho, pagina.alto);
  for (const linea of lineas) {
    if (usadas.has(linea) || linea.conCodigo || linea.precios.length > 0 || !PATRON_NOTAS.test(linea.texto.trim())) {
      continue;
    }
    const parrafo = [linea];
    usadas.add(linea);
    for (const siguiente of lineas) {
      const previa = parrafo[parrafo.length - 1];
      if (parrafo.length >= LINEAS_MAXIMAS_NOTAS || /[.!?]$/.test(previa.texto.trim())) {
        break;
      }
      if (
        usadas.has(siguiente) ||
        siguiente.conCodigo ||
        siguiente.precios.length > 0 ||
        siguiente.y0 < previa.y1 - 1 ||
        siguiente.y0 - previa.y1 > previa.altura * 0.9 ||
        Math.abs(siguiente.x0 - previa.x0) > 4
      ) {
        continue;
      }
      parrafo.push(siguiente);
      usadas.add(siguiente);
    }
    // «Intensidad ●●●●●» es una etiqueta del catálogo, no parte de las notas.
    const texto = parrafo
      .map((l) => l.texto.trim())
      .join(' ')
      .replace(/\s*\bIntensidad\b.*$/i, '')
      .trim();
    // «AROMA» sola es un título de la página, no las notas del perfume (C13 p. 113).
    if (!/\s/.test(texto)) continue;
    const donde = centro(linea);
    let mejor = -1;
    let distanciaMejor = Number.POSITIVE_INFINITY;
    candidatos.forEach((c, i) => {
      if (!ES_FRAGANCIA.test(nombres[i])) {
        return;
      }
      const { x, y } = centro(c.ancla);
      const distancia = Math.hypot(x - donde.x, y - donde.y);
      if (distancia < distanciaMejor) {
        distanciaMejor = distancia;
        mejor = i;
      }
    });
    if (mejor < 0 || ladoMayor <= 0 || distanciaMejor > ladoMayor * DISTANCIA_MAXIMA_NOTAS) {
      continue;
    }
    const suFamilia = familia(nombres[mejor]);
    nombres.forEach((nombre, i) => {
      const mismaLinea = suFamilia.length >= 3 && familia(nombre) === suFamilia;
      if ((i === mejor || mismaLinea) && !resultado.has(i)) {
        resultado.set(i, texto);
      }
    });
  }
  return resultado;
}

/** D-155: colores con los que una variante se nombra sola («Negro CÓD. 4683»). */
const COLOR_VARIANTE =
  /^(?:negro|marr[oó]n|caf[eé]|azul|rojo|rosa(?:do)?|nude|blanco|dorado|plateado|plata|oro|verde|morado|violeta|lila|gris|beige|vino|coral|fucsia|transparente|chocolate|bronce|cobre|champagne|turquesa|celeste|amarillo|naranja|burdeos|malva)(?:\s+(?:mate|intenso|brillante|claro|oscuro|profundo|met[aá]lico|perlado))?$/i;
/** D-155: etiqueta de tono de una lista («1N», «3C», «10W»). */
const PATRON_TONO = /^[A-Z]?\d{1,2}[A-Z]{1,2}$/;
/** D-155: encabezado de un grupo de tonos («N: Tonos Neutros»). */
const PATRON_GRUPO_TONOS = /^[A-Z]{1,2}\s*:\s*(Tonos?\s+\p{L}+(?:\s+\p{L}+)?)$/u;
/** D-155: hasta dónde, por debajo del título de la ficha, se busca su precio. */
const DISTANCIA_TITULO_PRECIO = 140;
/** D-155: hasta dónde (fracción del lado mayor de la página) una variante de color busca su ficha. */
const DISTANCIA_MAXIMA_FICHA_COLOR = 0.3;
/** D-155: hasta dónde, por encima del código, se busca su etiqueta de tono y su grupo. */
const DISTANCIA_TONO = 80;
const DISTANCIA_GRUPO_TONOS = 400;

/** D-155: el producto principal del que una variante toma nombre, precio y contenido. */
interface Ficha {
  nombre: string;
  descripcion: string | null;
  precio: Precio;
}

/** El texto propio de un código, sin la ficha: el de su línea o el de su pila. */
function etiquetaPropia(candidato: Candidato): string {
  const enLinea = textoAntesDelCodigo(candidato.ancla);
  return (enLinea !== '' ? enLinea : candidato.pila.lineas.map((l) => l.texto).join(' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** D-155: una línea que es solo el bloque de precio («US$ 20.40», «OFERTA US$ 12.00»). */
const LINEA_DE_PRECIO = /^(?:OFERTA\s+)?US\$/i;

/**
 * Precio (vigente y normal) de la ficha que empieza en `desde`: la primera línea de precio por
 * debajo o, si no hay, por encima, en su misma columna y sin cruzar un código.
 */
function precioDeLaFicha(desde: Linea, lineas: readonly Linea[], sentido: 'abajo' | 'arriba'): Precio | null {
  let vigente: Linea | null = null;
  let actual = desde;
  for (let paso = 0; paso < 20; paso++) {
    const siguiente =
      sentido === 'abajo' ? siguienteAbajo(lineas, actual, desde) : siguienteArriba(lineas, actual, desde);
    if (
      siguiente === null ||
      Math.abs(siguiente.y1 - desde.y1) > DISTANCIA_TITULO_PRECIO ||
      siguiente.conCodigo
    ) {
      break;
    }
    if (LINEA_DE_PRECIO.test(siguiente.texto.trim()) && siguiente.precios.some((p) => !p.normal)) {
      vigente = siguiente;
      break;
    }
    actual = siguiente;
  }
  const valor = vigente?.precios.find((p) => !p.normal)?.valor;
  if (vigente === null || valor === undefined) {
    return null;
  }
  const lineaNormal = lineas
    .filter(
      (l) =>
        l.precios.some((p) => p.normal) &&
        mismaColumna(l, vigente) &&
        l.y1 >= vigente.y1 &&
        l.y1 - vigente.y1 <= DISTANCIA_PRECIO_NORMAL,
    )
    .toSorted((x, y) => x.y1 - y.y1)[0];
  return {
    vigente: valor,
    normal: lineaNormal?.precios.find((p) => p.normal)?.valor ?? null,
    tope: vigente,
    lineas: [vigente],
  };
}

/**
 * D-155: ficha cuyo título nombra la variante («Hidratante» → «1. Base Hidratante» con su
 * precio cerca). Si el número va en la línea de arriba («1. Base Líquida» / «Hidratante
 * Cont. 30 g»), el título junta las dos. La descripción son el detalle hasta el contenido.
 */
function fichaPorTitulo(etiqueta: string, lineas: readonly Linea[], excluir?: Linea): Ficha | null {
  const palabra = new RegExp(`(?:^|\\s)${etiqueta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`, 'iu');
  const fichas: Ficha[] = [];
  for (const linea of lineas) {
    const texto = linea.texto.trim();
    if (
      linea.conCodigo ||
      linea.precios.length > 0 ||
      !palabra.test(texto) ||
      texto.split(/\s+/).length > 6 ||
      // D-165: un encabezado de la tira busca la ficha que se llama igual, salvo él mismo.
      (excluir === undefined ? texto.toLowerCase() === etiqueta.toLowerCase() : linea === excluir)
    ) {
      continue;
    }
    const encima = siguienteArriba(lineas, linea, linea);
    const conNumeroArriba =
      !esElementoNumerado(linea) &&
      encima !== null &&
      esElementoNumerado(encima) &&
      linea.y1 - encima.y1 <= saltoMaximo(encima, linea, FACTOR_SALTO);
    const inicio = conNumeroArriba && encima !== null ? encima : linea;
    const [titulo = '', ...contenidoEnTitulo] = (conNumeroArriba && encima !== null
      ? `${encima.texto.trim()} ${texto}`
      : texto
    ).split(CONTENIDO_EN_LINEA);
    const precio = precioDeLaFicha(linea, lineas, 'abajo') ?? precioDeLaFicha(inicio, lineas, 'arriba');
    if (precio === null) {
      continue;
    }
    const debajo: string[] = [];
    let actual = linea;
    for (let paso = 0; paso < 6 && contenidoEnTitulo.length === 0; paso++) {
      const siguiente = siguienteAbajo(lineas, actual, linea);
      if (
        siguiente === null ||
        (precio.tope.y1 > linea.y1 && siguiente.y1 >= precio.tope.y1) ||
        esRuido(siguiente) ||
        siguiente.conCodigo ||
        esElementoNumerado(siguiente) ||
        siguiente.y1 - actual.y1 > saltoMaximo(actual, siguiente, FACTOR_SALTO)
      ) {
        break;
      }
      debajo.push(siguiente.texto.trim());
      actual = siguiente;
      if (PATRON_CONTENIDO.test(siguiente.texto)) {
        break;
      }
    }
    const detalle = contenidoEnTitulo.length > 0 ? contenidoEnTitulo : debajo;
    // Sin el contenido impreso, el detalle podría ser texto publicitario: no se usa.
    const conContenido = detalle.some((d) => PATRON_CONTENIDO.test(d));
    fichas.push({
      nombre: limpiarNombre(titulo),
      descripcion: conContenido ? detalle.join(' ') : null,
      precio,
    });
  }
  // Ante dos fichas posibles no se adivina (RN-13).
  return fichas.length === 1 ? fichas[0] : null;
}

/**
 * D-155: ficha más cercana para una variante de color («Negro CÓD. 4683» junto a «Uniquecil
 * Extra XL / Rímel Alargador / Cont. 9 g / US$ 12.00»). Solo valen las ofertas que no son el
 * precio de otro producto con nombre propio.
 */
function fichaCercana(
  variante: Candidato,
  candidatos: readonly Candidato[],
  esVariante: (c: Candidato) => boolean,
  lineas: readonly Linea[],
  pagina: PaginaTexto,
): Ficha | null {
  const propias = new Set(
    candidatos
      .filter((c) => !esVariante(c) && c.precio !== null)
      .flatMap((c) => c.precio?.lineas ?? []),
  );
  const donde = centro(variante.ancla);
  const ladoMayor = Math.max(pagina.ancho, pagina.alto);
  let mejor: { linea: Linea; distancia: number } | null = null;
  for (const linea of lineas) {
    if (linea.conCodigo || propias.has(linea) || !linea.precios.some((p) => !p.normal)) {
      continue;
    }
    if (esCombinacion(linea, lineas)) {
      continue;
    }
    const { x, y } = centro(linea);
    const distancia = Math.hypot(x - donde.x, y - donde.y);
    if (distancia <= ladoMayor * DISTANCIA_MAXIMA_FICHA_COLOR && (mejor === null || distancia < mejor.distancia)) {
      mejor = { linea, distancia };
    }
  }
  if (mejor === null) {
    return null;
  }
  const vigente = mejor.linea.precios.find((p) => !p.normal)?.valor;
  if (vigente === undefined) {
    return null;
  }
  const { nombre, descripcion, recortado } = aNombreYDescripcion(
    pilaDeNombre(mejor.linea, mejor.linea, lineas),
  );
  if (nombre === '' || recortado || COLOR_VARIANTE.test(nombre)) {
    return null;
  }
  const lineaNormal = lineas
    .filter(
      (l) =>
        l.precios.some((p) => p.normal) &&
        mismaColumna(l, mejor.linea) &&
        l.y1 >= mejor.linea.y1 &&
        l.y1 - mejor.linea.y1 <= DISTANCIA_PRECIO_NORMAL,
    )
    .toSorted((a, b) => a.y1 - b.y1)[0];
  return {
    nombre,
    descripcion,
    precio: {
      vigente,
      normal: lineaNormal?.precios.find((p) => p.normal)?.valor ?? null,
      tope: mejor.linea,
      lineas: [mejor.linea],
    },
  };
}

/** D-155: «Tono 1N (Tonos Neutros)»: la etiqueta de tono y su grupo, por encima del código. */
function tonoDe(ancla: Linea, lineas: readonly Linea[]): string | null {
  const arriba = lineas
    .filter((l) => l.y1 < ancla.y1 && Math.abs(l.x0 - ancla.x0) <= 12)
    .toSorted((a, b) => b.y1 - a.y1);
  const tono = arriba.find(
    (l) => PATRON_TONO.test(l.texto.trim()) && ancla.y1 - l.y1 <= DISTANCIA_TONO,
  );
  if (tono === undefined) {
    return null;
  }
  const grupo =
    arriba
      .filter((l) => l.y1 <= tono.y1 && tono.y1 - l.y1 <= DISTANCIA_GRUPO_TONOS)
      .map((l) => PATRON_GRUPO_TONOS.exec(l.texto.trim()))
      .find((m) => m !== null) ?? grupoPorLetra(tono, lineas);
  return grupo ? `Tono: ${tono.texto.trim()} (${grupo[1]})` : `Tono: ${tono.texto.trim()}`;
}

/** D-165: códigos en la misma fila (diferencia de altura en puntos) y cuántos hacen una tira de tonos. */
const MISMA_FILA_TIRA = 3;
const MINIMO_TIRA = 3;
/** D-165: la etiqueta de tono va justo encima de su código, alineada a su izquierda. */
const DISTANCIA_ETIQUETA_TIRA = 14;
const DESVIO_ETIQUETA_TIRA = 8;
/** D-165: el encabezado de producto («BB Cream Matificante») va poco encima de las etiquetas. */
const DISTANCIA_ENCABEZADO_TIRA = 40;
/** D-165: la descripción ya empieza con su tono o color. */
const CON_TONO = /^(?:Tono|Color):/;

/** D-165: la etiqueta corta impresa justo encima del código («Golden Wish», «Claro»). */
function etiquetaEncima(ancla: Linea, lineas: readonly Linea[]): Linea | null {
  return (
    lineas
      .filter(
        (l) =>
          !l.conCodigo &&
          l.precios.length === 0 &&
          Math.abs(l.x0 - ancla.x0) <= DESVIO_ETIQUETA_TIRA &&
          ancla.y1 - l.y1 > 0 &&
          ancla.y1 - l.y1 <= DISTANCIA_ETIQUETA_TIRA &&
          esCorta(l.texto.trim()),
      )
      .toSorted((a, b) => b.y1 - a.y1)[0] ?? null
  );
}

/**
 * D-165: el encabezado de producto de una tira con varios productos (C13 p. 99: «BB Cream
 * Matificante · BB Cream Hidratante · BB Cream Antiedad», y debajo «Claro / CÓD. 176»…). Es una
 * fila de dos títulos o más sobre las etiquetas; cada código va con el más cercano y toma la ficha
 * que se llama igual en la página, con su precio. Ante la duda, nada (RN-13).
 */
function fichaDelEncabezado(etiqueta: Linea, ancla: Linea, lineas: readonly Linea[]): Ficha | null {
  const encabezados = lineas.filter(
    (l) =>
      !l.conCodigo &&
      l.precios.length === 0 &&
      !PATRON_TONO.test(l.texto.trim()) &&
      etiqueta.y1 - l.y1 > DISTANCIA_ETIQUETA_TIRA / 2 &&
      etiqueta.y1 - l.y1 <= DISTANCIA_ENCABEZADO_TIRA,
  );
  const enFila = encabezados.filter(
    (l) => encabezados.filter((o) => Math.abs(o.y1 - l.y1) <= MISMA_FILA_TIRA).length >= 2,
  );
  const cercano = enFila.toSorted((a, b) => Math.abs(a.x0 - ancla.x0) - Math.abs(b.x0 - ancla.x0))[0];
  if (cercano === undefined) {
    return null;
  }
  const ficha = fichaPorTitulo(cercano.texto.trim(), lineas, cercano);
  return ficha !== null && ficha.nombre.toLowerCase() === limpiarNombre(cercano.texto.trim()).toLowerCase()
    ? ficha
    : null;
}

/** D-165: cuántos colores sueltos hacen una ficha de tonos sin código. */
const MINIMO_TONOS_SUELTOS = 4;

/**
 * D-165: ficha numerada que no tiene código propio («2. Esmalte / de Uñas / Cont. 8 ml»): su
 * nombre y su contenido. Se recorre hacia abajo en su columna; si aparece un código, es de ella.
 */
function fichaSinCodigo(numerada: Linea, lineas: readonly Linea[]): { nombre: string; contenido: string | null } | null {
  const titulo = [numerada.texto.trim()];
  let contenido: string | null = null;
  let actual = numerada;
  for (let paso = 0; paso < 6; paso++) {
    const siguiente = siguienteAbajo(lineas, actual, numerada);
    if (siguiente === null || siguiente.y1 - actual.y1 > saltoMaximo(actual, siguiente, FACTOR_SALTO)) {
      break;
    }
    if (siguiente.conCodigo || siguiente.precios.length > 0) {
      return null;
    }
    if (esElementoNumerado(siguiente) || esRuido(siguiente)) {
      break;
    }
    if (PATRON_CONTENIDO.test(siguiente.texto)) {
      contenido = siguiente.texto.trim();
      // Un código justo debajo del contenido es el de la ficha.
      const despues = siguienteAbajo(lineas, siguiente, numerada);
      if (despues !== null && despues.conCodigo && despues.y1 - siguiente.y1 <= saltoMaximo(siguiente, despues, FACTOR_SALTO)) {
        return null;
      }
      break;
    }
    titulo.push(siguiente.texto.trim());
    actual = siguiente;
  }
  const nombre = limpiarNombre(titulo.join(' '));
  return contenido === null || nombre.split(' ').length < 2 ? null : { nombre, contenido };
}

/**
 * D-165 (C13 p. 73): página de colores sueltos («Pasión / CÓD. 4729», «Arena / CÓD. 5057»…) de
 * la única ficha numerada sin código («2. Esmalte de Uñas, Cont. 8 ml»). Cada color se llama
 * como la ficha y lleva su color como tono. Solo con una ficha así y cuatro colores o más.
 */
function tonosDeFichaSinCodigo(candidatos: readonly Candidato[], lineas: readonly Linea[]): Candidato[] {
  const fichas = lineas
    .filter((l) => esElementoNumerado(l) && !l.conCodigo && l.precios.length === 0)
    .map((l) => fichaSinCodigo(l, lineas))
    .filter((f) => f !== null);
  if (fichas.length !== 1) {
    return [...candidatos];
  }
  const [ficha] = fichas;
  const esColorSuelto = (c: Candidato): boolean =>
    c.codigo !== null &&
    c.combinacion === undefined &&
    c.descripcionFija === undefined &&
    (c.nombreFijo === undefined || c.nombreFijo === etiquetaPropia(c)) &&
    // «Iconic 67» y «Lila & Rosé» también son colores: el número del final y el «&» no cuentan.
    esCorta(etiquetaPropia(c).replace(/\s\d{1,3}$/, '').replace(/\s&\s/g, ' y ')) &&
    primera(etiquetaPropia(c)) !== primera(ficha.nombre);
  const sueltos = candidatos.filter(esColorSuelto);
  if (sueltos.length < MINIMO_TONOS_SUELTOS) {
    return [...candidatos];
  }
  return candidatos.map((c) =>
    sueltos.includes(c)
      ? {
          ...c,
          nombreFijo: ficha.nombre,
          descripcionFija: componerDescripcion([`Tono: ${etiquetaPropia(c)}`, ficha.contenido]),
        }
      : c,
  );
}

/**
 * D-165: tira de tonos. Yanbal imprime al pie de la ficha una fila de códigos, cada uno con su tono
 * justo encima («Pure Gold / CÓD. 787 · Golden Wish / CÓD. 788…»). Cada código de la fila lleva su
 * tono en la descripción, aunque el lector lo haya tomado por el producto principal (el código que
 * cae bajo el precio). Si sobre las etiquetas hay una fila de títulos, el código toma el producto
 * y el precio de su título. Una etiqueta de grupo («1N», D-155) también cuenta como tono.
 */
function tonosDeLaTira(candidatos: readonly Candidato[], lineas: readonly Linea[]): Candidato[] {
  const conCodigo = candidatos.filter((c) => c.codigo !== null && c.combinacion === undefined);
  return candidatos.map((c) => {
    if (c.codigo === null || c.combinacion !== undefined) {
      return c;
    }
    const fila = conCodigo.filter((o) => Math.abs(o.ancla.y1 - c.ancla.y1) <= MISMA_FILA_TIRA);
    if (fila.length < MINIMO_TIRA) {
      return c;
    }
    const etiqueta = etiquetaEncima(c.ancla, lineas);
    const ficha = etiqueta === null ? null : fichaDelEncabezado(etiqueta, c.ancla, lineas);
    if (etiqueta !== null && ficha !== null) {
      return {
        ...c,
        precio: ficha.precio,
        compartido: true,
        nombreFijo: ficha.nombre,
        descripcionFija: componerDescripcion([`Tono: ${etiqueta.texto.trim()}`, ficha.descripcion]),
      };
    }
    if (CON_TONO.test(c.descripcionFija ?? '')) {
      return c;
    }
    // Una etiqueta de grupo («1N (Tonos Neutros)»), aunque el código se nombre por su tipo.
    const deGrupo = tonoDe(c.ancla, lineas);
    if (deGrupo !== null) {
      const propia = etiquetaPropia(c);
      const completo =
        c.nombreFijo === undefined && /^\p{Lu}\p{L}+$/u.test(propia) ? nombreDelTitulo(propia, lineas) : null;
      return { ...c, tonoDeTira: deGrupo, ...(completo === null ? {} : { nombreFijo: completo }) };
    }
    // Las demás de la fila ya tienen su tono: a esta le faltó porque cayó bajo el precio.
    const hermanas = fila.filter((o) => o !== c && CON_TONO.test(o.descripcionFija ?? ''));
    if (etiqueta === null || hermanas.length < 2 || etiquetaPropia(c) === etiqueta.texto.trim()) {
      return c;
    }
    const tipo = hermanas.every((o) => (o.descripcionFija ?? '').startsWith('Color:')) ? 'Color' : 'Tono';
    return { ...c, tonoDeTira: `${tipo}: ${etiqueta.texto.trim()}` };
  });
}

/**
 * D-165: el grupo de un tono por su letra, aunque no esté en su columna («2N» → «N: Tonos
 * Neutros», impreso una sola vez al inicio de la tira). Solo si hay uno con esa letra.
 */
function grupoPorLetra(tono: Linea, lineas: readonly Linea[]): RegExpExecArray | null {
  const letra = /[A-Z]{1,2}$/.exec(tono.texto.trim())?.[0];
  const grupos = lineas
    .filter((l) => l.y1 <= tono.y1 && tono.y1 - l.y1 <= DISTANCIA_GRUPO_TONOS)
    .map((l) => PATRON_GRUPO_TONOS.exec(l.texto.trim()))
    .filter((m): m is RegExpExecArray => m !== null && m[0].split(':')[0].trim() === letra);
  return grupos.length === 1 ? grupos[0] : null;
}

/**
 * D-165: «Hidratante» bajo un título que lo nombra completo («Base Hidratante y Base
 * Matificante»): el nombre es «Base Hidratante». Solo si el título lo nombra una vez.
 */
function nombreDelTitulo(palabra: string, lineas: readonly Linea[]): string | null {
  const patron = new RegExp(`(?:^|\\s)(\\p{Lu}[\\p{L}-]*)\\s+${palabra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,.])`, 'u');
  const nombres = new Set(
    lineas
      .filter((l) => !l.conCodigo && l.precios.length === 0)
      .map((l) => patron.exec(l.texto.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => `${m[1]} ${palabra}`),
  );
  return nombres.size === 1 ? [...nombres][0] : null;
}

// D-155, como en las variantes de ficha (D-104): hasta 3 palabras con peso («Rosa de mis Sueños»).
const esCorta = (texto: string): boolean =>
  texto !== '' &&
  [...texto].length <= LONGITUD_MAXIMA_VARIANTE &&
  texto.split(' ').filter((p) => !PALABRAS_DE_ENLACE.test(p)).length <= PALABRAS_MAXIMAS_VARIANTE &&
  /^[\p{L}\s]+$/u.test(texto);
/** D-155: primera palabra, en minúsculas. */
const primera = (texto: string): string => (texto.split(/\s+/)[0] ?? '').toLowerCase();

/**
 * D-155 (regla del autor): una variante que solo se nombra por su tipo o su color
 * («Hidratante CÓD. 5187», «Negro CÓD. 4683») es el mismo producto que su ficha: toma el
 * nombre y el precio de la ficha, y su tono o color va a la descripción junto con el
 * contenido. Ante la duda no se toca (RN-13).
 */
function heredarDeFichaPrincipal(
  candidatos: readonly Candidato[],
  lineas: readonly Linea[],
  pagina: PaginaTexto,
): Candidato[] {
  const etiquetas = candidatos.map(etiquetaPropia);
  const esColor = (i: number): boolean => COLOR_VARIANTE.test(etiquetas[i]);
  // De una ficha con título (D-104): «Delineador en Gel» con sus colores o tonos.
  const deFichaConTitulo = (c: Candidato): boolean =>
    c.heredado === true && (c.tituloFicha ?? '') !== '';
  const esVariante = (c: Candidato): boolean => {
    const i = candidatos.indexOf(c);
    return (
      i >= 0 &&
      c.codigo !== null &&
      esCorta(etiquetas[i]) &&
      (esColor(i) || c.precio === null || deFichaConTitulo(c))
    );
  };
  return candidatos.map((c, i) => {
    if (c.codigo === null || c.combinacion !== undefined || c.nombreFijo !== undefined || !esVariante(c)) {
      return c;
    }
    const etiqueta = etiquetas[i];
    // Primero la ficha que la nombra («Base Hidratante»); si no, la de su precio o la más cercana.
    const ficha =
      fichaPorTitulo(etiqueta, lineas) ??
      (c.precio !== null
        ? fichaDeSuPrecio(c, c.precio, lineas)
        : esColor(i)
          ? fichaCercana(c, candidatos, esVariante, lineas, pagina)
          : null);
    // «Totalist Crema Aclarante» bajo «Totalist Crema SPF 30» ya es un nombre propio, no un tono.
    if (ficha === null || primera(etiqueta) === primera(ficha.nombre)) {
      return c;
    }
    const detalle =
      tonoDe(c.ancla, lineas) ??
      (esColor(i) ? `Color: ${etiqueta}` : deFichaConTitulo(c) ? `Tono: ${etiqueta}` : null);
    return {
      ...c,
      precio: ficha.precio,
      compartido: true,
      nombreFijo: ficha.nombre,
      descripcionFija: componerDescripcion([detalle, ficha.descripcion]),
    };
  });
}

/**
 * D-155: la ficha de una variante que ya tiene precio es la del bloque de ese precio: su
 * nombre es el texto sobre el precio (o el título de la ficha, si se heredó) y su contenido.
 */
function fichaDeSuPrecio(c: Candidato, precio: Precio, lineas: readonly Linea[]): Ficha | null {
  const fuenteNombre = fuenteDelCodigo(c.ancla);
  const pila = pilaDeNombre(precio.tope, precio.tope, lineas);
  const { nombre, descripcion, recortado } = aNombreYDescripcion(
    fuenteNombre === null ? pila : { ...pila, fuenteNombre },
  );
  const titulo = (c.tituloFicha ?? '').trim();
  // Un título demasiado largo (promoción de varios productos) o recortado no es confiable.
  const elegido = titulo !== '' ? (titulo.length <= LONGITUD_MAXIMA_TITULO ? titulo : '') : recortado ? '' : nombre;
  if (elegido === '' || COLOR_VARIANTE.test(elegido) || elegido.split(' ').length < 2) {
    return null;
  }
  return { nombre: elegido, descripcion, precio };
}

/** D-166: el encabezado del regalo («¡GRATIS!», «GRATIS»). */
const PATRON_GRATIS = /^¡?\s*gratis\s*!?$/i;
/** D-166: salto máximo (puntos) entre dos líneas del bloque del regalo. */
const SALTO_REGALO = 24;
/** D-166: hasta dónde, por encima del «¡GRATIS!», se busca el código del producto que lo trae. */
const DISTANCIA_REGALO_CODIGO = 160;

/** D-166: un producto gratis («¡GRATIS! / Loción Perfumada / Cont. 200 ml / Por la compra de cada Ccori Parfum.»). */
interface Regalo {
  inicio: Linea;
  /** Texto para la descripción: «¡GRATIS! Loción Perfumada. Cont. 200 ml. Por la compra de cada Ccori Parfum.» */
  descripcion: string;
  /** Lo que hay que comprar («Ccori Parfum»), si la revista lo dice. */
  compraDe: string | null;
  /** «Gratis Loción Perfumada» dentro de la ficha: el código va justo debajo. */
  enLinea?: boolean;
}

/** D-166: «Gratis Loción Perfumada» en la misma línea. */
const GRATIS_EN_LINEA = /^¡?\s*gratis\s*!?\s+(\p{Lu}.{2,60})$/iu;
/** D-166: palabras que no cuentan para reconocer el producto que se compra («SPF», «50+»). */
const PALABRA_TECNICA = /\d|^spf$/i;

/** D-166: los bloques «¡GRATIS!» de la página, con el producto que se regala. */
function regalosDeLaPagina(lineas: readonly Linea[]): Regalo[] {
  const regalos: Regalo[] = [];
  // «Gratis Loción Perfumada» en una sola línea, dentro de la ficha (C13 p. 2).
  for (const linea of lineas) {
    const enLinea = GRATIS_EN_LINEA.exec(linea.texto.trim());
    if (enLinea !== null && !linea.conCodigo && linea.precios.length === 0) {
      regalos.push({ inicio: linea, descripcion: `¡GRATIS! ${limpiarNombre(enLinea[1])}.`, compraDe: null, enLinea: true });
    }
  }
  for (const inicio of lineas.filter((l) => PATRON_GRATIS.test(l.texto.trim()))) {
    const columna = lineas
      .filter((l) => Math.abs(l.x0 - inicio.x0) <= 6 && l.y1 > inicio.y1)
      .toSorted((a, b) => a.y1 - b.y1);
    const partes: string[] = [];
    let anterior = inicio;
    for (const linea of columna) {
      const texto = linea.texto.trim();
      if (
        linea.y1 - anterior.y1 > SALTO_REGALO ||
        linea.conCodigo ||
        linea.precios.length > 0 ||
        esLineaDePagina(linea) ||
        PATRON_GRATIS.test(texto)
      ) {
        break;
      }
      partes.push(texto);
      anterior = linea;
      if (texto.endsWith('.') && partes.some((p) => /\bpor la compra\b/i.test(p))) {
        break;
      }
    }
    const texto = partes.join(' ').replace(/\s+/g, ' ').trim();
    if (texto === '') {
      continue;
    }
    const corte = texto.search(/\bpor la compra\b/i);
    const producto = limpiarNombre(corte < 0 ? texto : texto.slice(0, corte));
    const compra = corte < 0 ? null : texto.slice(corte).trim();
    const [nombre = '', ...contenido] = producto.split(CONTENIDO_EN_LINEA);
    if (nombre.trim() === '') {
      continue;
    }
    regalos.push({
      inicio,
      descripcion: componerDescripcion(['¡GRATIS!', nombre.trim(), ...contenido, compra]) ?? '',
      compraDe:
        compra === null
          ? null
          : compra
              .replace(/^por la compra de\s+(?:cada\s+)?/i, '')
              .replace(/\.$/, '')
              .trim(),
    });
  }
  return regalos;
}

const palabrasDelRegalo = (texto: string): string[] =>
  texto
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}\p{N}+]+/u)
    .filter((p) => p.length > 2);

/**
 * D-166: a qué códigos va un regalo. Primero los que nombra «Por la compra de cada …» (todas las
 * palabras de su nombre están en esa frase); si no, el código más cercano por encima del
 * «¡GRATIS!» en su columna. Ante la duda, a ninguno (RN-13).
 */
function destinosDelRegalo(
  regalo: Regalo,
  borradores: readonly { nombre: string; codigo: string | null; ancla: Linea; tope: Linea | null }[],
): number[] {
  const conCodigo = borradores.map((b, i) => ({ b, i })).filter(({ b }) => b.codigo !== null);
  const enColumna = (l: Linea) => Math.abs(l.x0 - regalo.inicio.x0) <= 6;
  if (regalo.enLinea === true) {
    const debajo = conCodigo
      .filter(({ b }) => enColumna(b.ancla) && b.ancla.y1 >= regalo.inicio.y1 && b.ancla.y1 - regalo.inicio.y1 <= SALTO_REGALO)
      .toSorted((x, y) => x.b.ancla.y1 - y.b.ancla.y1);
    return debajo.length > 0 ? [debajo[0].i] : [];
  }
  if (regalo.compraDe !== null) {
    const compra = new Set(palabrasDelRegalo(regalo.compraDe));
    const nombrados = conCodigo
      .filter(({ b }) => {
        const propias = palabrasDelRegalo(b.nombre).filter((p) => !PALABRA_TECNICA.test(p));
        return propias.length > 0 && propias.every((p) => compra.has(p));
      })
      .map(({ i }) => i);
    if (nombrados.length > 0) {
      return nombrados;
    }
  }
  const arriba = (l: Linea) => enColumna(l) && l.y1 < regalo.inicio.y1 && regalo.inicio.y1 - l.y1 <= DISTANCIA_REGALO_CODIGO;
  // El precio de la ficha justo encima («US$ 11.90» del Shampoo): todos los códigos de ese precio.
  const precios = conCodigo
    .map(({ b }) => b.tope)
    .filter((t): t is Linea => t !== null && arriba(t))
    .toSorted((x, y) => y.y1 - x.y1);
  if (precios.length > 0) {
    return conCodigo.filter(({ b }) => b.tope === precios[0]).map(({ i }) => i);
  }
  const codigos = conCodigo.filter(({ b }) => arriba(b.ancla)).toSorted((x, y) => y.b.ancla.y1 - x.b.ancla.y1);
  return codigos.length > 0 ? [codigos[0].i] : [];
}

/**
 * D-166: «Un aroma inolvidable para celebrar. Ícono»: la frase de la revista va a la descripción y
 * el nombre es lo que sigue («Ícono»). Solo si la frase tiene tres palabras o más.
 */
const FRASE_ANTES_DEL_NOMBRE = /^((?:\S+\s+){2,}\S+[.!?])\s+(\p{Lu}.*)$/u;


/** D-168: una medida entre paréntesis en el nombre («(largo aprox. 41 a 47 cm, dije 1.6 cm)»). */
const MEDIDAS_ENTRE_PARENTESIS = /\s*\([^()]*\d[^()]*\b(?:cm|mm|ml|g)\b[^()]*\)/gi;

/**
 * D-168: la descripción de una joya cuyo nombre traía medidas: el texto completo de la revista
 * («Collar (largo aprox. 41 a 47 cm, dije 1.6 cm) y aretes con pasador (aprox. 2.8 cm)»), sin el
 * nombre de la colección.
 */
function textoDeLaJoya(nombreConMedidas: string, descripcion: string | null | undefined): string {
  const sinColeccion = nombreConMedidas.replace(/^Colecci[óo]n\s+\p{Lu}\p{L}*(?:\s+\p{Lu}\p{L}*)?\s+(?=\p{Lu})/u, '');
  const resto = (descripcion ?? '').trim();
  // La descripción sigue la frase del nombre («… y aretes» + «con pasador (aprox. 2.8 cm).»).
  return /^\p{Ll}/u.test(resto) ? `${sinColeccion} ${resto}` : componerDescripcion([sinColeccion, resto]) ?? sinColeccion;
}

/**
 * Perfil Yanbal (`CÓD. 43873`, precios `US$ 35.00`): extrae los borradores de
 * todas las páginas. Los productos se reconocen por su «CÓD.»; el precio y el
 * nombre salen de las líneas vecinas en la misma columna.
 */
export function extraerBorradoresYanbal(
  paginas: readonly PaginaTexto[],
): BorradorExtraido[] {
  const resultado: BorradorExtraido[] = [];
  const leidas = new Map(paginas.map((pagina) => [pagina.numero, leerPagina(pagina)]));
  completarConLaVecina(leidas);
  asignarCombinaciones(leidas);
  for (const pagina of paginas) {
    const leida = leidas.get(pagina.numero);
    const candidatosPagina = leida?.candidatos ?? [];
    const separados = candidatosPagina.map((c) => aNombreYDescripcion(c.pila));
    const notas = notasDeLaPagina(
      leida?.lineas ?? [],
      candidatosPagina,
      separados.map((s, i) => candidatosPagina[i].nombreFijo ?? s.nombre),
      pagina,
    );
    const desde = resultado.length;
    candidatosPagina.forEach((candidato, posicion) => {
      const {
        nombre: textoNombre,
        descripcion: descripcionLeida,
        recortado,
      } = separados[posicion];
      const nombreCompleto = nombreDeBorrador(
        (candidato.combinacion !== undefined
          ? nombreDeCombinacion(
              candidato.nombreFijo ?? textoNombre,
              candidato.combinacion.nombreParte,
            )
          : undefined) ??
          candidato.nombreFijo ??
          (candidato.heredado === true
            ? nombreConFicha(textoNombre, candidato.tituloFicha)
            : textoNombre),
        candidato.codigo,
      );
      // D-153: el nombre sin «Eau de Parfum»; el tipo, el contenido y las notas, a la descripción.
      const { nombre: nombreLimpio, tipo } = limpiarNombreFragancia(nombreCompleto);
      // D-155: el contenido («Cont. 30 g») nunca queda en el nombre.
      const [nombreSinContenido = '', ...contenido] = nombreLimpio.split(CONTENIDO_EN_LINEA);
      // D-164: las medidas («18 x 26 x 7 cm» de una bolsa) van a la descripción, no al nombre.
      const medidas = MEDIDAS_EN_NOMBRE.exec(nombreSinContenido);
      const sinMedidas = (medidas === null ? nombreSinContenido : nombreSinContenido.replace(medidas[0], ' '))
        .replace(/\s+/g, ' ')
        .trim();
      // D-166: la frase publicitaria antes del nombre («Un aroma inolvidable para celebrar. Ícono»).
      const frase = FRASE_ANTES_DEL_NOMBRE.exec(sinMedidas);
      const conNotas = frase === null ? sinMedidas : frase[2].trim();
      // D-168: los asteriscos de nota («Esponja*», «Tierra de Rosas***») no son parte del nombre, y
      // las medidas entre paréntesis («Collar (largo aprox. 41 a 47 cm, dije 1.6 cm) y aretes») van a
      // la descripción con el texto completo.
      const medidasEntreParentesis = MEDIDAS_ENTRE_PARENTESIS.test(conNotas);
      const nombreBase = conNotas
        .replace(MEDIDAS_ENTRE_PARENTESIS, ' ')
        .replace(/\s*\*+(?=\s|$)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      // D-170: la letra es la opción del producto («Collar Inicial Dorezzi – A»).
      const nombre = candidato.letra === undefined ? nombreBase : `${nombreBase}${SEPARADOR_FICHA}${candidato.letra}`;
      const descripcion = componerDescripcion([
        frase?.[1],
        medidasEntreParentesis ? textoDeLaJoya(conNotas, candidato.descripcionFija !== undefined ? candidato.descripcionFija : descripcionLeida) : undefined,
        candidato.tonoDeTira,
        tipo,
        medidasEntreParentesis ? undefined : candidato.descripcionFija !== undefined ? candidato.descripcionFija : descripcionLeida,
        medidas?.[0].trim(),
        ...contenido,
        notas.get(posicion),
      ]);
      // D-168: el contenido de la ficha de la lista numerada, si no lo tiene ya.
      const conDetalle =
        candidato.detalleDeLista !== undefined && !(descripcion ?? '').includes(candidato.detalleDeLista)
          ? componerDescripcion([descripcion, candidato.detalleDeLista])
          : descripcion;
      const descripcionFinal =
        candidato.tipoDeLista === undefined ? conDetalle : componerDescripcion([candidato.tipoDeLista, conDetalle]);
      const precio = candidato.precio?.vigente ?? null;
      const precioNormal = candidato.precio?.normal ?? null;
      const persistentes: (
        | 'NOMBRE_DUDOSO'
        | 'PRECIO_HEREDADO'
        | 'OFERTA_DOS_POR_UNO'
        | 'SET_COMBINACION'
      )[] = [];
      if (recortado && candidato.nombreFijo === undefined) {
        persistentes.push('NOMBRE_DUDOSO');
      }
      // D-104: un precio heredado o compartido de la oferta se marca igual.
      // D-109: la oferta «2 X 1» se avisa con su propia nota, no como precio compartido.
      if (candidato.combinacion !== undefined) {
        persistentes.push('SET_COMBINACION');
      } else if (candidato.dosPorUno === true) {
        persistentes.push('OFERTA_DOS_POR_UNO');
      } else if (candidato.heredado === true || candidato.compartido === true) {
        persistentes.push('PRECIO_HEREDADO');
      }
      resultado.push({
        pagina: pagina.numero,
        posicion,
        codigo: candidato.codigo,
        nombre,
        descripcion: descripcionFinal,
        precio,
        precioNormal,
        advertencias: advertenciasDe(
          candidato.codigo,
          nombre,
          precio,
          precioNormal,
          persistentes,
        ),
        ...(candidato.combinacion
          ? { combinacion: { grupo: candidato.combinacion.grupo, parte: candidato.combinacion.parte } }
          : {}),
        // D-119: el botón «Pedir» de la revista va sobre el código y su nombre.
        // D-159: si el nombre salió de otra parte de la página (el producto bajo el precio
        // compartido), el botón va solo sobre el código y su tono.
        zona: zonaDeLineas(candidato.pilaLejana === true ? [candidato.ancla] : [candidato.ancla, ...candidato.pila.lineas], pagina),
      });
    });
    // D-166: el producto que se regala va en la descripción del que lo trae.
    const dePagina = resultado
      .slice(desde)
      .map((b, i) => ({ ...b, ancla: candidatosPagina[i].ancla, tope: candidatosPagina[i].precio?.tope ?? null }));
    for (const regalo of regalosDeLaPagina(leida?.lineas ?? [])) {
      for (const i of destinosDelRegalo(regalo, dePagina)) {
        const borrador = resultado[desde + i];
        if (!(borrador.descripcion ?? '').includes(regalo.descripcion)) {
          resultado[desde + i] = {
            ...borrador,
            descripcion: componerDescripcion([borrador.descripcion, regalo.descripcion]),
          };
        }
      }
    }
  }
  return resultado;
}
