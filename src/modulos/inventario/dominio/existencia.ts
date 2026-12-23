import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';

/**
 * Inventario de un producto (RF-INV-01 a RF-INV-05, D-47, D-74 a D-76;
 * contrato de inventario). TypeScript puro.
 */

/** Disponibilidad que el inventario calcula (mismos valores que `productos`). */
export type DisponibilidadCalculada =
  'DISPONIBLE' | 'AGOTADO' | 'PENDIENTE_REPOSICION';

/** Estado del inventario para filtrar la lista (contrato: `estado`). */
export const ESTADOS_INVENTARIO = [
  'SIN_REGISTRAR',
  'DISPONIBLE',
  'AGOTADO',
  'PENDIENTE_REPOSICION',
] as const;
export type EstadoInventario = (typeof ESTADOS_INVENTARIO)[number];

/** Motivos de un ajuste (D-76). */
export const MOTIVOS_AJUSTE = [
  'REPOSICION',
  'CORRECCION_CONTEO',
  'DANADO_VENCIDO',
  'OTRO',
] as const;
export type MotivoAjuste = (typeof MOTIVOS_AJUSTE)[number];

/**
 * Motivos de los movimientos que deja un pedido (F6, D-118): reservar al recibirlo (PA-02) y
 * devolver al cancelarlo o bajar su cantidad (CA-22). No se eligen a mano en el ajuste.
 */
export const MOTIVOS_PEDIDO = ['RESERVA_PEDIDO', 'LIBERACION_PEDIDO'] as const;
export type MotivoPedido = (typeof MOTIVOS_PEDIDO)[number];
export type MotivoMovimiento = MotivoAjuste | MotivoPedido;

export const CANTIDAD_MAXIMA = 99_999;
export const NOTA_MINIMA = 3;
export const NOTA_MAXIMA = 200;
/** La fecha de reposición puede estar como máximo a un año (contrato). */
export const DIAS_MAXIMOS_REPOSICION = 366;

export const MENSAJE_CANTIDAD_INVALIDA = `La cantidad debe ser un número entero de 0 a ${CANTIDAD_MAXIMA}.`;
export const MENSAJE_MOTIVO_INVALIDO =
  'Elige un motivo: REPOSICION, CORRECCION_CONTEO, DANADO_VENCIDO u OTRO.';
export const MENSAJE_NOTA_OBLIGATORIA = `Con el motivo «Otro», escribe una nota de ${NOTA_MINIMA} a ${NOTA_MAXIMA} caracteres.`;
export const MENSAJE_NOTA_INVALIDA = `La nota debe tener de ${NOTA_MINIMA} a ${NOTA_MAXIMA} caracteres.`;
export const MENSAJE_FECHA_INVALIDA =
  'La fecha de reposición debe ser AAAA-MM-DD, desde hoy y hasta un año.';
export const MENSAJE_FECHA_SIN_PENDIENTE =
  'Solo puedes poner una fecha si marcas «Pendiente de reposición».';
export const MENSAJE_PENDIENTE_INVALIDO =
  'Indica si el producto está pendiente de reposición (true o false).';

export function validarCantidad(entrada: unknown): number {
  if (
    typeof entrada !== 'number' ||
    !Number.isInteger(entrada) ||
    entrada < 0 ||
    entrada > CANTIDAD_MAXIMA
  ) {
    throw errorDeCampo('cantidad', MENSAJE_CANTIDAD_INVALIDA);
  }
  return entrada;
}

/** PAN-01: la cantidad que veía el Vendedor; `null` si estaba sin registrar. Opcional. */
export function validarCantidadVista(entrada: unknown): number | null | undefined {
  if (entrada === undefined || entrada === null) {
    return entrada;
  }
  try {
    return validarCantidad(entrada);
  } catch {
    throw errorDeCampo('cantidadVista', MENSAJE_CANTIDAD_INVALIDA);
  }
}

export function validarMotivo(entrada: unknown): MotivoAjuste {
  if (
    typeof entrada !== 'string' ||
    !(MOTIVOS_AJUSTE as readonly string[]).includes(entrada)
  ) {
    throw errorDeCampo('motivo', MENSAJE_MOTIVO_INVALIDO);
  }
  return entrada as MotivoAjuste;
}

/** Nota recortada (`null` si no hay). Obligatoria con `OTRO` (D-76). */
export function validarNota(
  entrada: unknown,
  motivo: MotivoAjuste,
): string | null {
  if (entrada === undefined || entrada === null) {
    if (motivo === 'OTRO') {
      throw errorDeCampo('nota', MENSAJE_NOTA_OBLIGATORIA);
    }
    return null;
  }
  if (typeof entrada !== 'string') {
    throw errorDeCampo('nota', MENSAJE_NOTA_INVALIDA);
  }
  const recortada = entrada.trim().replace(/\s+/g, ' ');
  if (recortada === '' && motivo !== 'OTRO') {
    return null;
  }
  const longitud = [...recortada].length;
  if (longitud < NOTA_MINIMA || longitud > NOTA_MAXIMA) {
    throw errorDeCampo(
      'nota',
      motivo === 'OTRO' ? MENSAJE_NOTA_OBLIGATORIA : MENSAJE_NOTA_INVALIDA,
    );
  }
  return recortada;
}

/** Ecuador continental: UTC−5 todo el año. */
const DESFASE_ECUADOR_MS = -5 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;
const FORMATO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Días desde 1970-01-01 de la fecha del calendario en Ecuador. */
function diaEnEcuador(instante: Date): number {
  return Math.floor((instante.getTime() + DESFASE_ECUADOR_MS) / DIA_MS);
}

/** Valida `AAAA-MM-DD` como fecha real (sin desbordes como 2026-02-30). */
function diaDeTexto(texto: string): number | null {
  const partes = FORMATO_FECHA.exec(texto);
  if (partes === null) {
    return null;
  }
  const [anio, mes, dia] = [partes[1], partes[2], partes[3]].map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) {
    return null;
  }
  return fecha.getTime() / DIA_MS;
}

/** Fecha estimada de reposición: hoy (Ecuador) o futura, hasta un año (RF-INV-04). */
export function validarFechaReposicion(entrada: unknown, ahora: Date): string {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('fecha', MENSAJE_FECHA_INVALIDA);
  }
  const dia = diaDeTexto(entrada);
  const hoy = diaEnEcuador(ahora);
  if (dia === null || dia < hoy || dia > hoy + DIAS_MAXIMOS_REPOSICION) {
    throw errorDeCampo('fecha', MENSAJE_FECHA_INVALIDA);
  }
  return entrada;
}

/** Regla de D-47 y D-74: la disponibilidad sale del stock y de la marca de reposición. */
export function calcularDisponibilidad(
  cantidad: number,
  pendienteReposicion: boolean,
): DisponibilidadCalculada {
  if (cantidad > 0) {
    return 'DISPONIBLE';
  }
  return pendienteReposicion ? 'PENDIENTE_REPOSICION' : 'AGOTADO';
}

export interface DatosExistencia {
  idProducto: string;
  cantidad: number;
  pendienteReposicion: boolean;
  /** `AAAA-MM-DD` o `null`; solo con `pendienteReposicion`. */
  fechaReposicion: string | null;
  actualizadoEn: Date;
}

/** Movimiento que deja un ajuste (RF-INV-05, CA-08). */
export interface Movimiento {
  id: string;
  idProducto: string;
  cantidadAnterior: number | null;
  cantidadNueva: number;
  motivo: MotivoMovimiento;
  nota: string | null;
  idUsuario: string;
  creadoEn: Date;
}

/** Datos de un movimiento que deja un pedido (F6). */
export interface DatosMovimientoPedido {
  idMovimiento: string;
  idUsuario: string;
  /** «Pedido P-000123». */
  nota: string;
  ahora: Date;
}

export interface DatosAjuste {
  idMovimiento: string;
  idProducto: string;
  idUsuario: string;
  cantidad: unknown;
  motivo: unknown;
  nota?: unknown;
  ahora: Date;
}

/**
 * Stock registrado de un producto. Inmutable: los cambios devuelven una
 * instancia nueva. Sin existencia, el producto está «sin registrar» (D-74).
 */
export class Existencia {
  private constructor(private readonly datos: DatosExistencia) {}

  static reconstituir(datos: DatosExistencia): Existencia {
    return new Existencia({ ...datos });
  }

  get idProducto(): string {
    return this.datos.idProducto;
  }
  get cantidad(): number {
    return this.datos.cantidad;
  }
  get pendienteReposicion(): boolean {
    return this.datos.pendienteReposicion;
  }
  get fechaReposicion(): string | null {
    return this.datos.fechaReposicion;
  }
  get actualizadoEn(): Date {
    return this.datos.actualizadoEn;
  }
  get disponibilidad(): DisponibilidadCalculada {
    return calcularDisponibilidad(
      this.datos.cantidad,
      this.datos.pendienteReposicion,
    );
  }

  /**
   * Registra o ajusta el stock (RF-INV-01, RF-INV-02). `anterior` es la
   * existencia actual o `null` si estaba sin registrar. Devuelve `null` si la
   * cantidad no cambia (no hay movimiento). Una `REPOSICION` que deja stock
   * desmarca la reposición pendiente y borra su fecha (RN-10, contrato).
   */
  static ajustar(
    anterior: Existencia | null,
    datos: DatosAjuste,
  ): { existencia: Existencia; movimiento: Movimiento } | null {
    const cantidad = validarCantidad(datos.cantidad);
    const motivo = validarMotivo(datos.motivo);
    const nota = validarNota(datos.nota, motivo);
    if (anterior !== null && anterior.cantidad === cantidad) {
      return null;
    }
    const llegoReposicion = motivo === 'REPOSICION' && cantidad > 0;
    const pendiente =
      !llegoReposicion && (anterior?.pendienteReposicion ?? false);
    const existencia = new Existencia({
      idProducto: datos.idProducto,
      cantidad,
      pendienteReposicion: pendiente,
      fechaReposicion: pendiente ? (anterior?.fechaReposicion ?? null) : null,
      actualizadoEn: datos.ahora,
    });
    return {
      existencia,
      movimiento: {
        id: datos.idMovimiento,
        idProducto: datos.idProducto,
        cantidadAnterior: anterior?.cantidad ?? null,
        cantidadNueva: cantidad,
        motivo,
        nota,
        idUsuario: datos.idUsuario,
        creadoEn: datos.ahora,
      },
    };
  }

  /**
   * F6 / PA-02 / D-113: reserva hasta `solicitada` unidades para un pedido, por orden de llegada.
   * Baja el stock con el movimiento `RESERVA_PEDIDO` y devuelve cuántas reservó; con stock en
   * cero no reserva nada (devuelve `null`). Si llega a cero, el producto queda Agotado (D-47).
   */
  reservar(
    solicitada: number,
    datos: DatosMovimientoPedido,
  ): { existencia: Existencia; movimiento: Movimiento; reservada: number } | null {
    const reservada = Math.min(Math.max(0, Math.trunc(solicitada)), this.datos.cantidad);
    if (reservada === 0) {
      return null;
    }
    return { ...this.moverPorPedido(this.datos.cantidad - reservada, 'RESERVA_PEDIDO', datos), reservada };
  }

  /** F6 / CA-22: devuelve unidades reservadas con el movimiento `LIBERACION_PEDIDO`. */
  liberar(
    cantidad: number,
    datos: DatosMovimientoPedido,
  ): { existencia: Existencia; movimiento: Movimiento } | null {
    const devueltas = Math.max(0, Math.trunc(cantidad));
    if (devueltas === 0) {
      return null;
    }
    return this.moverPorPedido(this.datos.cantidad + devueltas, 'LIBERACION_PEDIDO', datos);
  }

  private moverPorPedido(
    cantidadNueva: number,
    motivo: MotivoPedido,
    datos: DatosMovimientoPedido,
  ): { existencia: Existencia; movimiento: Movimiento } {
    return {
      existencia: new Existencia({ ...this.datos, cantidad: cantidadNueva, actualizadoEn: datos.ahora }),
      movimiento: {
        id: datos.idMovimiento,
        idProducto: this.datos.idProducto,
        cantidadAnterior: this.datos.cantidad,
        cantidadNueva,
        motivo,
        nota: datos.nota,
        idUsuario: datos.idUsuario,
        creadoEn: datos.ahora,
      },
    };
  }

  /**
   * Marca o desmarca «Pendiente de reposición» con su fecha opcional
   * (RF-INV-04, RN-10). `pendiente: false` borra la fecha; una fecha sin
   * `pendiente: true` es un error. `cambio` es `false` si nada cambia.
   */
  programarReposicion(
    pendienteEntrada: unknown,
    fechaEntrada: unknown,
    ahora: Date,
  ): { existencia: Existencia; cambio: boolean } {
    if (typeof pendienteEntrada !== 'boolean') {
      throw errorDeCampo('pendiente', MENSAJE_PENDIENTE_INVALIDO);
    }
    let fecha: string | null = null;
    if (fechaEntrada !== undefined && fechaEntrada !== null) {
      if (!pendienteEntrada) {
        throw errorDeCampo('fecha', MENSAJE_FECHA_SIN_PENDIENTE);
      }
      fecha = validarFechaReposicion(fechaEntrada, ahora);
    }
    if (
      pendienteEntrada === this.datos.pendienteReposicion &&
      fecha === this.datos.fechaReposicion
    ) {
      return { existencia: this, cambio: false };
    }
    return {
      existencia: new Existencia({
        ...this.datos,
        pendienteReposicion: pendienteEntrada,
        fechaReposicion: fecha,
        actualizadoEn: ahora,
      }),
      cambio: true,
    };
  }
}

/** Estado de la lista para un producto con o sin existencia (contrato: `estado`). */
export function estadoInventario(
  existencia: Existencia | null,
): EstadoInventario {
  return existencia === null ? 'SIN_REGISTRAR' : existencia.disponibilidad;
}
