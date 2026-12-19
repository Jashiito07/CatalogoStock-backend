/**
 * Entrada del lector del catálogo (RF-PRO-01, D-49): el texto de cada página
 * con su posición. TypeScript puro: no depende de pdfjs ni de ninguna
 * librería de PDF; el adaptador de infraestructura traduce a esta forma.
 *
 * Las coordenadas están en puntos con el origen **arriba a la izquierda**:
 * `y0` es el borde superior y `y1` el inferior (crece hacia abajo).
 */
export interface BloqueTexto {
  /** Texto de una línea ya normalizado (espacios simples, sin caracteres invisibles). */
  texto: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Alto de la letra en puntos (sirve para distinguir títulos de texto corriente). */
  altura: number;
  /**
   * D-159: la línea partida por fuente, en orden. En Yanbal el nombre va en negrita (la misma fuente
   * que «CÓD.») y la descripción en letra normal, a veces en la misma línea. Opcional: sin él, el
   * lector sigue como antes.
   */
  tramos?: readonly TramoTexto[];
  /**
   * D-159: la línea está impresa de lado (girada 90°, se lee de abajo hacia arriba). Su caja es la
   * real en la página: angosta y alta. Las líneas siguientes del texto girado van a la derecha.
   */
  girado?: boolean;
}

/** D-159: un pedazo de línea escrito con una sola fuente. */
export interface TramoTexto {
  texto: string;
  /** Identificador de la fuente en el PDF; solo sirve para comparar dos tramos. */
  fuente: string;
  /** Dónde empieza el tramo (puntos), si se conoce. */
  x0?: number;
}

export interface PaginaTexto {
  /** Número de página del PDF, desde 1. */
  numero: number;
  ancho: number;
  alto: number;
  bloques: readonly BloqueTexto[];
  /**
   * D-159: el texto impreso de lado, unido por columnas (`girado: true`). Los `bloques` lo traen
   * también, como siempre; esto es para leer los códigos que así no se entienden (C13 p. 75).
   */
  girados?: readonly BloqueTexto[];
}

/**
 * D-119 (revista interactiva): zona de la página donde está impreso un producto, en
 * **porcentaje** del ancho y del alto (0 a 100, con dos decimales), con el origen arriba a la
 * izquierda. Así sirve para la imagen de la página a cualquier tamaño.
 */
export interface ZonaPagina {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

const redondear = (valor: number): number => Math.round(valor * 100) / 100;
const acotar = (valor: number): number => Math.min(100, Math.max(0, valor));

/**
 * La zona que encierra las líneas dadas (el código y su nombre), o `null` si no hay líneas o la
 * página no tiene tamaño. Se recorta a los bordes de la página.
 */
export function zonaDeLineas(
  lineas: readonly Pick<BloqueTexto, 'x0' | 'y0' | 'x1' | 'y1'>[],
  pagina: Pick<PaginaTexto, 'ancho' | 'alto'>,
): ZonaPagina | null {
  if (lineas.length === 0 || !(pagina.ancho > 0) || !(pagina.alto > 0)) {
    return null;
  }
  const x0 = acotar((Math.min(...lineas.map((l) => l.x0)) / pagina.ancho) * 100);
  const y0 = acotar((Math.min(...lineas.map((l) => l.y0)) / pagina.alto) * 100);
  const x1 = acotar((Math.max(...lineas.map((l) => l.x1)) / pagina.ancho) * 100);
  const y1 = acotar((Math.max(...lineas.map((l) => l.y1)) / pagina.alto) * 100);
  if (x1 <= x0 || y1 <= y0) {
    return null;
  }
  return { x: redondear(x0), y: redondear(y0), ancho: redondear(x1 - x0), alto: redondear(y1 - y0) };
}

/** D-139: las zonas de texto de cada página (en %), para ubicar la foto del producto. */
export function textosPorPagina(paginas: readonly PaginaTexto[]): Map<number, ZonaPagina[]> {
  return new Map(
    paginas.map((p) => [
      p.numero,
      p.bloques.map((b) => zonaDeLineas([b], p)).filter((z): z is ZonaPagina => z !== null),
    ]),
  );
}
