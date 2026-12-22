import { Dinero } from '../../../compartido/dominio/dinero.js';
import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';
import type { BorradorExtraido } from './lectura/borrador-extraido.js';
import type { ZonaPagina } from './lectura/texto-pagina.js';
import { nombreDelProducto, recorteDeProducto, textosFueraDeLaFoto, unirZonas } from './lectura/aspecto-revista.js';

/**
 * Código del PDF de una campaña (D-91 a D-93): lo que el Cliente pide **por encargo**
 * escribiendo el «CÓD.» (Yanbal) o la «Ref.» (Leonisa) que ve en el catálogo. TypeScript
 * puro: sin NestJS ni TypeORM.
 *
 * - El nombre y el precio salen de la lectura del PDF; el Vendedor puede corregirlos.
 * - Vale el precio de oferta (`precio`); el normal (`precioNormal`) es solo referencia
 *   (D-93). Dinero exacto en texto decimal, nunca `number`.
 * - Sin precio no se puede pedir (RN-07: el precio lo decide el servidor, nunca se adivina).
 */

export const LONGITUD_MAXIMA_CODIGO = 20;
export const LONGITUD_MINIMA_NOMBRE_CODIGO = 2;
export const LONGITUD_MAXIMA_NOMBRE_CODIGO = 160;

const FORMATO_CODIGO = /^[A-Z0-9]{1,20}$/;
const FORMATO_PRECIO = /^\d{1,5}(\.\d{1,2})?$/;

export const MENSAJE_CODIGO_INVALIDO =
  'El código debe tener de 1 a 20 letras o dígitos, sin espacios ni símbolos.';
export const MENSAJE_NOMBRE_CODIGO_INVALIDO =
  'El nombre debe tener de 2 a 160 caracteres.';
export const MENSAJE_PRECIO_CODIGO_INVALIDO =
  'El precio debe ser un texto decimal mayor que 0, hasta 99999.99 y con 2 decimales como máximo (ej.: "12.50").';
export const MENSAJE_PRECIO_NORMAL_INVALIDO =
  'El precio normal debe ser mayor que el precio de oferta, o vacío si no hay oferta.';
export const MENSAJE_ZONA_INVALIDA =
  'La zona debe ser { x, y, ancho, alto } en porcentaje de la página (0 a 100), con ancho y alto mayores que 0 y dentro de la página, o null para quitar el botón.';

const redondearZona = (valor: number): number => Math.round(valor * 100) / 100;
const esNumeroFinito = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);

/**
 * D-119, parte F: zona del botón «Pedir» que el Vendedor ajusta en el panel. Porcentaje de la
 * página (origen arriba a la izquierda) con dos decimales; debe quedar dentro de la página (la
 * misma regla que el CHECK `ck_catalogo_codigos_zona`).
 */
export function validarZona(entrada: unknown): ZonaPagina {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) {
    throw errorDeCampo('zona', MENSAJE_ZONA_INVALIDA);
  }
  const z = entrada as Record<string, unknown>;
  const valores = [z['x'], z['y'], z['ancho'], z['alto']];
  if (!valores.every(esNumeroFinito)) {
    throw errorDeCampo('zona', MENSAJE_ZONA_INVALIDA);
  }
  const [x, y, ancho, alto] = valores.map(redondearZona);
  const dentro =
    x >= 0 && y >= 0 && ancho > 0 && alto > 0 && x + ancho <= 100.01 && y + alto <= 100.01;
  if (!dentro) {
    throw errorDeCampo('zona', MENSAJE_ZONA_INVALIDA);
  }
  return { x, y, ancho, alto };
}

export const MENSAJE_COLOR_INVALIDO = 'El color debe ser #rrggbb (por ejemplo, #C0392B) o null.';
const FORMATO_COLOR = /^#[0-9a-f]{6}$/i;

/** REV2 (D-131): color de un tono para la cuadrícula de la ficha, en minúsculas. */
export function validarColor(entrada: unknown): string {
  if (typeof entrada !== 'string' || !FORMATO_COLOR.test(entrada.trim())) {
    throw errorDeCampo('color', MENSAJE_COLOR_INVALIDO);
  }
  return entrada.trim().toLowerCase();
}

/** Zona para la bitácora: «x,y,ancho,alto» o «sin zona». */
export function zonaEnTexto(zona: ZonaPagina | null): string {
  return zona === null ? 'sin zona' : `${zona.x},${zona.y},${zona.ancho},${zona.alto}`;
}

/** Advertencias que el Vendedor revisa en el panel (salen del lector del PDF). */
export type AdvertenciaCodigo = string;

/**
 * Código tal como se busca: sin espacios y en mayúsculas («cód. 2037» no, «2037» sí).
 * `null` si no tiene la forma de un código.
 */
export function normalizarCodigoCatalogo(entrada: unknown): string | null {
  if (typeof entrada !== 'string') {
    return null;
  }
  const limpio = entrada.replace(/\s+/g, '').toUpperCase();
  return FORMATO_CODIGO.test(limpio) ? limpio : null;
}

/** Igual que `normalizarCodigoCatalogo`, pero falla con 400 en el campo `codigo`. */
export function validarCodigoCatalogo(entrada: unknown): string {
  const codigo = normalizarCodigoCatalogo(entrada);
  if (codigo === null) {
    throw errorDeCampo('codigo', MENSAJE_CODIGO_INVALIDO);
  }
  return codigo;
}

/** D-153: largo máximo de la descripción breve de un producto del catálogo. */
export const LONGITUD_MAXIMA_DESCRIPCION_CODIGO = 300;
export const MENSAJE_DESCRIPCION_CODIGO_INVALIDA =
  'La descripción debe tener como máximo 300 caracteres.';

/** D-153: descripción de hasta 300 caracteres; vacía o `null` la quita. */
export function validarDescripcionCodigo(entrada: unknown): string | null {
  if (entrada === null) {
    return null;
  }
  if (typeof entrada !== 'string') {
    throw errorDeCampo('descripcion', MENSAJE_DESCRIPCION_CODIGO_INVALIDA);
  }
  const limpia = entrada.trim().replace(/\s+/g, ' ');
  if ([...limpia].length > LONGITUD_MAXIMA_DESCRIPCION_CODIGO) {
    throw errorDeCampo('descripcion', MENSAJE_DESCRIPCION_CODIGO_INVALIDA);
  }
  return limpia === '' ? null : limpia;
}

/** Nombre de 2 a 160 caracteres tras recortar y unir espacios repetidos. */
export function validarNombreCodigo(entrada: unknown): string {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('nombre', MENSAJE_NOMBRE_CODIGO_INVALIDO);
  }
  const limpio = entrada.trim().replace(/\s+/g, ' ');
  const largo = [...limpio].length;
  if (largo < LONGITUD_MINIMA_NOMBRE_CODIGO || largo > LONGITUD_MAXIMA_NOMBRE_CODIGO) {
    throw errorDeCampo('nombre', MENSAJE_NOMBRE_CODIGO_INVALIDO);
  }
  return limpio;
}

/** Precio en texto decimal (`"39"` → `"39.00"`), mayor que 0; falla con 400 en `campo`. */
export function validarPrecioCodigo(
  entrada: unknown,
  campo: 'precio' | 'precioNormal' = 'precio',
): string {
  const mensaje =
    campo === 'precio' ? MENSAJE_PRECIO_CODIGO_INVALIDO : MENSAJE_PRECIO_NORMAL_INVALIDO;
  if (typeof entrada !== 'string' || !FORMATO_PRECIO.test(entrada.trim())) {
    throw errorDeCampo(campo, mensaje);
  }
  const dinero = Dinero.desdeTexto(entrada.trim());
  if (!dinero.esMayorQue(Dinero.CERO)) {
    throw errorDeCampo(campo, mensaje);
  }
  return dinero.aTexto();
}

/** D-111: el código es la parte 1 o 2 de un SET de combinación (`grupo`, único en el catálogo). */
/**
 * D-138: otra página donde aparece el mismo código (p. ej. el resumen de ofertas y su página
 * propia). La aparición principal es `pagina`/`zona`/`recorte` del código.
 */
export interface UbicacionCodigo {
  pagina: number;
  zona: ZonaPagina | null;
  recorte: ZonaPagina | null;
  /** D-169: el Vendedor movió el botón en esta página; ausente si no (así no cambia la respuesta). */
  botonFijo?: true;
}

const PATRON_ID_FOTO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** D-187: identificador de una foto guardada (UUID en minúsculas). */
export const esIdFoto = (valor: unknown): valor is string => typeof valor === 'string' && PATRON_ID_FOTO.test(valor);

/** D-169: la zona o el recorte que envía el Vendedor; `null` lo quita. */
const zonaNueva = (valor: unknown): ZonaPagina | null => (valor === null ? null : validarZona(valor));

const copiarUbicacion = (u: UbicacionCodigo): UbicacionCodigo => ({
  pagina: u.pagina,
  zona: u.zona ? { ...u.zona } : null,
  recorte: u.recorte ? { ...u.recorte } : null,
  ...(u.botonFijo === true ? { botonFijo: true as const } : {}),
});

/** D-174: los ajustes del Vendedor sobre un código que viajan de Pruebas a producción. */
export interface AjusteReplica {
  codigo: string;
  pagina: number;
  color: string | null;
  muestra: ZonaPagina | null;
  /** Solo si el botón de su página principal está fijo (D-167); `zona: null` = botón quitado. */
  boton?: { zona: ZonaPagina | null; recorte: ZonaPagina | null };
  /** Solo si el Vendedor corrigió el código. */
  datos?: { nombre: string; descripcion: string | null; precio: string | null; precioNormal: string | null };
  /** Los botones fijos de otras páginas donde aparece (D-169). */
  otras: { pagina: number; zona: ZonaPagina | null; recorte: ZonaPagina | null }[];
  /** D-187: la foto que subió el Vendedor; ausente si no hay (no quita la del otro entorno). */
  foto?: string;
}

export interface CombinacionCodigo {
  grupo: string;
  parte: 1 | 2;
}

/** Vista pública de un código (sin el Vendedor). */
export interface CodigoCatalogoPublico {
  id: string;
  idCatalogo: string;
  codigo: string;
  nombre: string;
  /** D-153: descripción breve (tipo, contenido y notas del PDF; editable). `null` si no hay. */
  descripcion: string | null;
  precio: string | null;
  precioNormal: string | null;
  pagina: number;
  advertencias: AdvertenciaCodigo[];
  corregido: boolean;
  /** D-111: se pide junto con un código de la otra parte del mismo grupo, al precio del SET. */
  combinacion: CombinacionCodigo | null;
  /** D-119: dónde está impreso en la página (en %), para el botón «Pedir» de la revista. */
  zona: ZonaPagina | null;
  /** REV2 (D-131): color del tono (#rrggbb) para la cuadrícula de la ficha; `null` sin color. */
  color: string | null;
  /** REV2 (D-130): recuadro de la foto del producto en la página (en %); `null` sin recorte. */
  recorte: ZonaPagina | null;
  /** D-138: las otras páginas donde aparece (sin la principal). */
  ubicaciones: UbicacionCodigo[];
  /** D-167: el Vendedor movió el botón «Pedir» a mano: no se acomoda solo ni cambia al releer. */
  botonFijo: boolean;
  /** D-172: la foto del tono (uña, labio, base) en su página, en %; `null` si no se encontró. */
  muestra: ZonaPagina | null;
  /** D-187: id de la foto que subió el Vendedor; `null` = se usa el recorte de la página. */
  foto: string | null;
}

export interface DatosCodigoCatalogo {
  id: string;
  idCatalogo: string;
  codigo: string;
  nombre: string;
  precio: string | null;
  precioNormal: string | null;
  pagina: number;
  advertencias: AdvertenciaCodigo[];
  corregido: boolean;
  /** D-153: `null` o ausente en catálogos leídos antes de esta versión. */
  descripcion?: string | null;
  combinacion?: CombinacionCodigo | null;
  /** D-119: `null` si el lector no la obtuvo (catálogos leídos antes de esta versión). */
  zona?: ZonaPagina | null;
  /** REV2: se calculan al dibujar las páginas y el Vendedor los corrige (D-130, D-131, D-134). */
  color?: string | null;
  recorte?: ZonaPagina | null;
  /** D-138: vacío en catálogos leídos antes de esta versión. */
  ubicaciones?: UbicacionCodigo[];
  /** D-167: `false` o ausente si el botón no se movió a mano. */
  botonFijo?: boolean;
  /** D-172: se calcula al dibujar las páginas. */
  muestra?: ZonaPagina | null;
  /** D-187: `null` o ausente si el Vendedor no subió una foto. */
  foto?: string | null;
}

export interface CambiosCodigoCatalogo {
  nombre?: unknown;
  precio?: unknown;
  /** `null` quita el precio normal (no hay oferta). */
  precioNormal?: unknown;
  /** D-153: `null` o texto vacío quita la descripción. */
  descripcion?: unknown;
}

/** El precio normal solo tiene sentido si es mayor que el de oferta. */
function precioNormalCoherente(precio: string | null, precioNormal: string | null): string | null {
  if (precio === null || precioNormal === null) {
    return precioNormal;
  }
  return Dinero.desdeTexto(precioNormal).esMayorQue(Dinero.desdeTexto(precio))
    ? precioNormal
    : null;
}

/** Notas de la oferta que no son un problema del lector: sobreviven a la corrección. */
const NOTAS_DE_OFERTA: ReadonlySet<string> = new Set(['OFERTA_DOS_POR_UNO', 'SET_COMBINACION']);

/** D-181: la otra página de la revista abierta (la portada va sola; después, 2-3, 4-5…). */
const paginaDeEnfrente = (pagina: number): number => (pagina % 2 === 0 ? pagina + 1 : pagina - 1);

const enOrden = (ubicaciones: readonly UbicacionCodigo[]): UbicacionCodigo[] =>
  ubicaciones.toSorted((a, b) => a.pagina - b.pagina);

export class CodigoCatalogo {
  private constructor(private readonly datos: DatosCodigoCatalogo) {}

  static reconstituir(datos: DatosCodigoCatalogo): CodigoCatalogo {
    return new CodigoCatalogo({
      ...datos,
      advertencias: [...datos.advertencias],
      ubicaciones: (datos.ubicaciones ?? []).map(copiarUbicacion),
    });
  }

  get id(): string {
    return this.datos.id;
  }
  get idCatalogo(): string {
    return this.datos.idCatalogo;
  }
  get codigo(): string {
    return this.datos.codigo;
  }
  get nombre(): string {
    return this.datos.nombre;
  }
  get descripcion(): string | null {
    return this.datos.descripcion ?? null;
  }
  get precio(): string | null {
    return this.datos.precio;
  }
  get precioNormal(): string | null {
    return this.datos.precioNormal;
  }
  get pagina(): number {
    return this.datos.pagina;
  }
  get advertencias(): AdvertenciaCodigo[] {
    return [...this.datos.advertencias];
  }
  get corregido(): boolean {
    return this.datos.corregido;
  }
  get zona(): ZonaPagina | null {
    return this.datos.zona ? { ...this.datos.zona } : null;
  }
  get color(): string | null {
    return this.datos.color ?? null;
  }
  get recorte(): ZonaPagina | null {
    return this.datos.recorte ? { ...this.datos.recorte } : null;
  }
  /** D-138: las otras páginas donde aparece el código. */
  get ubicaciones(): UbicacionCodigo[] {
    return (this.datos.ubicaciones ?? []).map(copiarUbicacion);
  }
  get combinacion(): CombinacionCodigo | null {
    return this.datos.combinacion ? { ...this.datos.combinacion } : null;
  }
  /** D-167: el Vendedor dejó el botón «Pedir» donde quiere. */
  get botonFijo(): boolean {
    return this.datos.botonFijo === true;
  }

  /** D-172: la foto del tono en su página principal. */
  get muestra(): ZonaPagina | null {
    return this.datos.muestra ? { ...this.datos.muestra } : null;
  }

  /** D-187: la foto que subió el Vendedor, o `null`. */
  get foto(): string | null {
    return this.datos.foto ?? null;
  }

  /** D-187: pone o quita (`null`) la foto propia. No cuenta como revisión. Instancia nueva. */
  conFoto(foto: string | null): CodigoCatalogo {
    return new CodigoCatalogo({ ...this.datos, advertencias: [...this.datos.advertencias], foto });
  }

  /** D-167: el botón queda fijo donde lo dejó el Vendedor. Instancia nueva. */
  conBotonFijo(): CodigoCatalogo {
    return new CodigoCatalogo({ ...this.datos, advertencias: [...this.datos.advertencias], botonFijo: true });
  }

  /**
   * D-167: al releer el PDF, este código (recién leído) conserva lo que el Vendedor ajustó en la
   * lectura anterior del mismo código: el lugar del botón si lo fijó, y el nombre, la descripción y
   * los precios si los corrigió. Lo demás (página, combinación, ubicaciones) es lo nuevo. Instancia nueva.
   */
  conAjustesDe(anterior: CodigoCatalogo): CodigoCatalogo {
    const datos: DatosCodigoCatalogo = { ...this.datos, advertencias: [...this.datos.advertencias] };
    // D-187: la foto que subió no depende de la lectura.
    datos.foto = anterior.foto;
    if (anterior.botonFijo) {
      datos.zona = anterior.zona;
      datos.recorte = anterior.recorte;
      datos.botonFijo = true;
    }
    // D-169: también los botones que fijó en las otras páginas donde aparece el código.
    datos.ubicaciones = this.ubicaciones.map((u) => {
      const fija = anterior.ubicaciones.find((a) => a.pagina === u.pagina && a.botonFijo === true);
      return fija ?? u;
    });
    // D-181: y los que puso en la página de enfrente, donde el PDF no tiene impreso el código.
    datos.ubicaciones = enOrden([
      ...datos.ubicaciones,
      ...anterior.ubicaciones.filter((a) => a.botonFijo === true && !this.apareceEn(a.pagina)),
    ]);
    if (anterior.corregido) {
      datos.nombre = anterior.nombre;
      datos.descripcion = anterior.descripcion;
      datos.precio = anterior.precio;
      datos.precioNormal = anterior.precioNormal;
      datos.advertencias = anterior.advertencias;
      datos.corregido = true;
    }
    return new CodigoCatalogo(datos);
  }

  /** D-91: solo se puede pedir por encargo si tiene precio (RN-07). */
  get pedible(): boolean {
    return this.datos.precio !== null;
  }

  /**
   * El Vendedor corrige el nombre o los precios leídos del PDF. Queda `corregido` y sin
   * advertencias (ya lo revisó una persona), salvo las notas de la oferta que ve el Cliente
   * («2 X 1», D-109; SET de combinación, D-111). Devuelve una instancia nueva.
   */
  corregir(cambios: CambiosCodigoCatalogo): CodigoCatalogo {
    const nombre =
      cambios.nombre === undefined ? this.datos.nombre : validarNombreCodigo(cambios.nombre);
    const precio =
      cambios.precio === undefined ? this.datos.precio : validarPrecioCodigo(cambios.precio);
    let precioNormal = this.datos.precioNormal;
    if (cambios.precioNormal === null) {
      precioNormal = null;
    } else if (cambios.precioNormal !== undefined) {
      precioNormal = validarPrecioCodigo(cambios.precioNormal, 'precioNormal');
      if (precioNormalCoherente(precio, precioNormal) === null) {
        throw errorDeCampo('precioNormal', MENSAJE_PRECIO_NORMAL_INVALIDO);
      }
    }
    const descripcion =
      cambios.descripcion === undefined
        ? this.descripcion
        : validarDescripcionCodigo(cambios.descripcion);
    return new CodigoCatalogo({
      ...this.datos,
      nombre,
      descripcion,
      precio,
      // Si se baja el precio normal por debajo del nuevo precio, deja de ser oferta.
      precioNormal: precioNormalCoherente(precio, precioNormal),
      advertencias: this.datos.advertencias.filter((a) => NOTAS_DE_OFERTA.has(a)),
      corregido: true,
    });
  }

  /**
   * D-119, parte F: el Vendedor mueve o quita (`null`) el botón «Pedir» de este código en la
   * revista. No toca nombre, precios ni advertencias: no cuenta como revisión. Instancia nueva.
   */
  /**
   * REV2: cambia el color del tono y el recorte de la foto (D-130, D-131). `undefined` deja el valor
   * actual; `null` lo quita. No cuenta como revisión. Instancia nueva.
   */
  conAspecto(cambios: { color?: unknown; recorte?: unknown; muestra?: ZonaPagina | null }): CodigoCatalogo {
    const color = cambios.color === undefined ? this.color : cambios.color === null ? null : validarColor(cambios.color);
    // D-172: si el Vendedor corrige el color, el círculo muestra ese color y no la foto.
    const muestra = cambios.muestra === undefined ? (color === this.color ? this.muestra : null) : cambios.muestra;
    return new CodigoCatalogo({
      ...this.datos,
      advertencias: [...this.datos.advertencias],
      color,
      recorte:
        cambios.recorte === undefined
          ? this.recorte
          : cambios.recorte === null
            ? null
            : validarZona(cambios.recorte),
      muestra: muestra === null ? null : validarZona(muestra),
    });
  }

  /** D-169: el código aparece en esa página (la principal o una de sus ubicaciones). */
  apareceEn(pagina: number): boolean {
    return pagina === this.datos.pagina || this.ubicaciones.some((u) => u.pagina === pagina);
  }

  /**
   * D-181: el botón puede ir en esa página: donde está impreso el código o la de enfrente en la
   * revista abierta (el frasco en la izquierda y su código en la derecha, C13 p. 26 y 27).
   */
  admiteBotonEn(pagina: number): boolean {
    return this.apareceEn(pagina) || (pagina > 1 && this.apareceEn(paginaDeEnfrente(pagina)));
  }

  /**
   * D-169: el Vendedor mueve (`zona`/`recorte`) o quita (`zona: null`) el botón «Pedir» de este
   * código en otra página donde aparece; ese botón queda fijo allí. `undefined` no cambia el valor.
   * D-181: en la página de enfrente, donde no está impreso, se agrega. Instancia nueva.
   */
  conAjusteEn(pagina: number, cambios: { zona?: unknown; recorte?: unknown }): CodigoCatalogo {
    const ubicaciones = this.apareceEn(pagina)
      ? this.ubicaciones
      : enOrden([...this.ubicaciones, { pagina, zona: null, recorte: null }]);
    return new CodigoCatalogo({
      ...this.datos,
      advertencias: [...this.datos.advertencias],
      ubicaciones: ubicaciones.map((u) =>
        u.pagina === pagina
          ? {
              ...u,
              zona: cambios.zona === undefined ? u.zona : zonaNueva(cambios.zona),
              recorte: cambios.recorte === undefined ? u.recorte : zonaNueva(cambios.recorte),
              botonFijo: true,
            }
          : u,
      ),
    });
  }

  /** D-138/D-139: el recorte de la foto en otra página donde aparece. Instancia nueva. */
  conRecorteEn(pagina: number, recorte: ZonaPagina | null): CodigoCatalogo {
    return new CodigoCatalogo({
      ...this.datos,
      advertencias: [...this.datos.advertencias],
      ubicaciones: this.ubicaciones.map((u) => (u.pagina === pagina ? { ...u, recorte: recorte ? validarZona(recorte) : null } : u)),
    });
  }

  conZona(zona: unknown): CodigoCatalogo {
    return new CodigoCatalogo({
      ...this.datos,
      advertencias: [...this.datos.advertencias],
      zona: zona === null ? null : validarZona(zona),
    });
  }

  /**
   * D-174: este código con lo que el Vendedor ajustó en el otro entorno (Pruebas): el botón y su foto,
   * el color, y el nombre y los precios si los corrigió. Lo que no ajustó no cambia. Instancia nueva.
   */
  conReplica(ajuste: AjusteReplica): CodigoCatalogo {
    let nuevo = this as CodigoCatalogo;
    if (ajuste.datos !== undefined) {
      const { nombre, descripcion, precio, precioNormal } = ajuste.datos;
      nuevo = nuevo.corregir({ nombre, descripcion, precioNormal, ...(precio === null ? {} : { precio }) });
    }
    if (ajuste.boton !== undefined && ajuste.pagina === this.pagina) {
      nuevo = nuevo.conZona(ajuste.boton.zona).conAspecto({ recorte: ajuste.boton.recorte }).conBotonFijo();
    }
    for (const { pagina, zona, recorte } of ajuste.otras) {
      if (pagina !== this.pagina && nuevo.admiteBotonEn(pagina)) nuevo = nuevo.conAjusteEn(pagina, { zona, recorte });
    }
    return nuevo.conAspecto({ color: ajuste.color, muestra: ajuste.pagina === this.pagina ? ajuste.muestra : undefined });
  }

  /** D-174: lo que el Vendedor ajustó en este código, para llevarlo al otro entorno. */
  aReplica(): AjusteReplica {
    return {
      codigo: this.codigo,
      pagina: this.pagina,
      color: this.color,
      muestra: this.muestra,
      ...(this.botonFijo ? { boton: { zona: this.zona, recorte: this.recorte } } : {}),
      ...(this.corregido
        ? {
            datos: {
              nombre: this.nombre,
              descripcion: this.descripcion,
              precio: this.precio,
              precioNormal: this.precioNormal,
            },
          }
        : {}),
      otras: this.ubicaciones
        .filter((u) => u.botonFijo === true)
        .map(({ pagina, zona, recorte }) => ({ pagina, zona, recorte })),
      ...(this.foto === null ? {} : { foto: this.foto }),
    };
  }

  aPublico(): CodigoCatalogoPublico {
    return {
      ...this.datos,
      descripcion: this.descripcion,
      advertencias: [...this.datos.advertencias],
      combinacion: this.combinacion,
      zona: this.zona,
      color: this.color,
      recorte: this.recorte,
      ubicaciones: this.ubicaciones,
      botonFijo: this.botonFijo,
      muestra: this.muestra,
      foto: this.foto,
    };
  }
}

const ADVERTENCIAS_DESCARTADAS: ReadonlySet<string> = new Set([
  'CODIGO_REPETIDO',
  'YA_IMPORTADO',
  'EMPAREJADO_POR_NOMBRE',
  'EMPAREJAMIENTO_AMBIGUO',
]);

/** Prioridad al elegir entre dos lecturas del mismo código: con precio y con menos dudas. */
function mejorQue(a: BorradorExtraido, b: BorradorExtraido): boolean {
  if ((a.precio !== null) !== (b.precio !== null)) {
    return a.precio !== null;
  }
  return a.advertencias.length < b.advertencias.length;
}

/**
 * Convierte lo que leyó el lector del PDF en el índice de la campaña (D-91):
 *
 * - descarta lo que no tiene código válido (el Cliente pide por código);
 * - un código repetido en el PDF (tonos, páginas de oferta) queda **una sola vez**: la
 *   lectura con precio y con menos advertencias, y conserva `CODIGO_REPETIDO` para que
 *   el Vendedor lo revise;
 * - el orden es el del PDF (página y posición).
 */
export function codigosDesdeLectura(
  idCatalogo: string,
  borradores: readonly BorradorExtraido[],
  generarId: () => string,
  /** D-139: zonas de texto de cada página, para ubicar la foto del producto. */
  textosPorPagina: ReadonlyMap<number, readonly ZonaPagina[]> = new Map(),
): CodigoCatalogo[] {
  return conRecortes(indiceDesdeLectura(idCatalogo, borradores, generarId), textosPorPagina);
}

const PREFIJO_SET = 'set:';

/**
 * D-139: el recorte de la foto de cada producto en cada página donde aparece: el área sin texto más
 * cercana a sus códigos. Los tonos de un producto (mismo nombre y precio) comparten el recorte.
 */
function conRecortes(
  codigos: CodigoCatalogo[],
  textosPorPagina: ReadonlyMap<number, readonly ZonaPagina[]>,
): CodigoCatalogo[] {
  const recortes = new Map<string, ZonaPagina>();
  const grupos = new Map<string, ZonaPagina[]>();
  // D-158: las dos partes de un SET «Elige 1 + 1» comparten la foto del SET completo.
  const clave = (pagina: number, c: CodigoCatalogo) =>
    `${pagina}|${c.combinacion ? `${PREFIJO_SET}${c.combinacion.grupo}` : nombreDelProducto(c.nombre)}|${c.precio ?? ''}`;
  const apariciones = (c: CodigoCatalogo) => [
    { pagina: c.pagina, zona: c.zona },
    ...c.ubicaciones.map((u) => ({ pagina: u.pagina, zona: u.zona })),
  ];
  for (const c of codigos) {
    for (const a of apariciones(c)) {
      if (a.zona !== null && textosPorPagina.has(a.pagina)) {
        grupos.set(clave(a.pagina, c), [...(grupos.get(clave(a.pagina, c)) ?? []), a.zona]);
      }
    }
  }
  for (const [k, zonas] of grupos) {
    const pagina = Number(k.slice(0, k.indexOf('|')));
    const textos = textosPorPagina.get(pagina) ?? [];
    const esSet = k.slice(k.indexOf('|') + 1).startsWith(PREFIJO_SET);
    recortes.set(k, recorteDeProducto(unirZonas(zonas), esSet ? textosFueraDeLaFoto(textos) : textos));
  }
  repartirRecortesCompartidos(recortes, grupos);
  return codigos.map((c) => {
    let resultado = c;
    for (const a of apariciones(c)) {
      const recorte = recortes.get(clave(a.pagina, c));
      if (recorte === undefined) continue;
      resultado = a.pagina === c.pagina ? resultado.conAspecto({ recorte }) : resultado.conRecorteEn(a.pagina, recorte);
    }
    return resultado;
  });
}

/**
 * D-139: si varios productos de una página quedaron con la misma área libre (una sola foto con
 * varios productos), se reparte en franjas verticales en el orden de sus códigos de izquierda a
 * derecha, para que sus botones no queden uno encima del otro.
 */
function repartirRecortesCompartidos(recortes: Map<string, ZonaPagina>, grupos: ReadonlyMap<string, ZonaPagina[]>): void {
  const compartidos = new Map<string, string[]>();
  for (const [k, r] of recortes) {
    const igual = `${k.slice(0, k.indexOf('|'))}|${r.x}|${r.y}|${r.ancho}|${r.alto}`;
    compartidos.set(igual, [...(compartidos.get(igual) ?? []), k]);
  }
  for (const claves of compartidos.values()) {
    if (claves.length < 2) continue;
    const centro = (k: string) => {
      const z = unirZonas(grupos.get(k) ?? []);
      return z.x + z.ancho / 2;
    };
    const ordenadas = claves.toSorted((a, b) => centro(a) - centro(b));
    ordenadas.forEach((k, i) => {
      const r = recortes.get(k) as ZonaPagina;
      const ancho = r.ancho / ordenadas.length;
      recortes.set(k, { ...r, x: Math.round((r.x + ancho * i) * 100) / 100, ancho: Math.round(ancho * 100) / 100 });
    });
  }
}

function indiceDesdeLectura(
  idCatalogo: string,
  borradores: readonly BorradorExtraido[],
  generarId: () => string,
): CodigoCatalogo[] {
  const elegidos = new Map<string, BorradorExtraido>();
  const repetidos = new Set<string>();
  /** D-138: todas las apariciones de cada código, para el botón en cada página. */
  const apariciones = new Map<string, BorradorExtraido[]>();
  for (const borrador of borradores) {
    const codigo = normalizarCodigoCatalogo(borrador.codigo);
    if (codigo === null) {
      continue;
    }
    apariciones.set(codigo, [...(apariciones.get(codigo) ?? []), borrador]);
    const actual = elegidos.get(codigo);
    if (actual === undefined) {
      elegidos.set(codigo, borrador);
      continue;
    }
    repetidos.add(codigo);
    if (mejorQue(borrador, actual)) {
      elegidos.set(codigo, borrador);
    }
  }
  return [...elegidos.entries()]
    .toSorted(([, a], [, b]) => a.pagina - b.pagina || a.posicion - b.posicion)
    .map(([codigo, borrador]) => {
      // Las advertencias de la importación retirada (D-65) no aplican al índice.
      // D-104/D-105: el precio de la oferta compartido por varios códigos es informativo.
      const advertencias = new Set<string>(
        borrador.advertencias
          .filter((a) => !ADVERTENCIAS_DESCARTADAS.has(a))
          .map((a) => (a === 'PRECIO_HEREDADO' ? 'PRECIO_COMPARTIDO' : a)),
      );
      if (repetidos.has(codigo)) {
        advertencias.add('CODIGO_REPETIDO');
      }
      const nombre = nombreMasCompleto(borrador, apariciones.get(codigo) ?? [])
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, LONGITUD_MAXIMA_NOMBRE_CODIGO);
      return CodigoCatalogo.reconstituir({
        id: generarId(),
        idCatalogo,
        codigo,
        nombre: nombre.length >= LONGITUD_MINIMA_NOMBRE_CODIGO ? nombre : `Código ${codigo}`,
        descripcion: borrador.descripcion
          ? [...borrador.descripcion].slice(0, LONGITUD_MAXIMA_DESCRIPCION_CODIGO).join('')
          : null,
        precio: borrador.precio,
        precioNormal: precioNormalCoherente(borrador.precio, borrador.precioNormal),
        pagina: borrador.pagina,
        advertencias: [...advertencias],
        corregido: false,
        combinacion: borrador.combinacion ? { ...borrador.combinacion } : null,
        zona: borrador.zona ? { ...borrador.zona } : null,
        ubicaciones: otrasUbicaciones(borrador, apariciones.get(codigo) ?? []),
      });
    });
}

/**
 * D-159: si el mismo código sale en otra página con un nombre que **empieza** igual pero dice más
 * («Jabón Perfumado» y, en la lista, «Jabón Perfumado en Barra – Osadía Hombre»), se usa el más completo.
 */
function nombreMasCompleto(elegido: BorradorExtraido, todas: readonly BorradorExtraido[]): string {
  const base = elegido.nombre.trim().replace(/\s+/g, ' ');
  const minusculas = base.toLowerCase();
  let mejor = base;
  for (const otra of todas) {
    const nombre = otra.nombre.trim().replace(/\s+/g, ' ');
    const extra = nombre.slice(base.length);
    // Lo que se agrega es parte del nombre, no una frase («¡Siente la felicidad!»).
    if (nombre.length > mejor.length && nombre.toLowerCase().startsWith(`${minusculas} `) && !/[¡!¿?.:;]/.test(extra)) {
      mejor = nombre;
    }
  }
  return mejor;
}

/** D-138: una ubicación por cada otra página donde aparece (la primera aparición de esa página). */
function otrasUbicaciones(principal: BorradorExtraido, todas: readonly BorradorExtraido[]): UbicacionCodigo[] {
  const porPagina = new Map<number, UbicacionCodigo>();
  for (const b of todas) {
    if (b.pagina !== principal.pagina && !porPagina.has(b.pagina)) {
      porPagina.set(b.pagina, { pagina: b.pagina, zona: b.zona ? { ...b.zona } : null, recorte: null });
    }
  }
  return [...porPagina.values()].toSorted((a, b) => a.pagina - b.pagina);
}
