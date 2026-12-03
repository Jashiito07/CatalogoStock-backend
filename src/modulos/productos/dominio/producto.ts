import { Dinero } from '../../../compartido/dominio/dinero.js';
import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';
import { DisponibilidadAutomaticaError } from './errores-producto.js';
import { claveDeBusqueda } from './busqueda.js';
import {
  DISPONIBILIDAD_POR_DEFECTO,
  type Disponibilidad,
  validarDisponibilidad,
} from './disponibilidad.js';

export const LONGITUD_MINIMA_NOMBRE = 2;
export const LONGITUD_MAXIMA_NOMBRE = 120;
export const LONGITUD_MAXIMA_DESCRIPCION = 2000;

/** De 1 a 5 enteros y hasta 2 decimales: «12», «12.5», «99999.99». */
export const FORMATO_PRECIO = /^\d{1,5}(\.\d{1,2})?$/;

const FORMATO_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MENSAJE_NOMBRE_INVALIDO =
  'Ingrese el nombre del producto (2 a 120 caracteres).';
export const MENSAJE_PRECIO_INVALIDO =
  'El precio debe ser un texto decimal mayor que 0 y hasta 99999.99, con máximo 2 decimales.';
export const MENSAJE_DESCRIPCION_INVALIDA =
  'La descripción debe ser un texto de hasta 2000 caracteres.';
export const MENSAJE_MARCA_ID_INVALIDO =
  'La marca debe indicarse con su identificador (UUID).';

/** «CÓD.» o «Ref.» del catálogo de la marca: letras y dígitos, de 1 a 20 (D-57). */
export const FORMATO_CODIGO = /^[A-Za-z0-9]{1,20}$/;
export const MENSAJE_CODIGO_INVALIDO =
  'El código debe tener de 1 a 20 letras o dígitos, sin espacios ni símbolos.';

/** Vista pública de un producto para otros módulos y para la API. */
export interface ProductoPublico {
  id: string;
  /**
   * Vendedor dueño del producto (D-60). Solo lo usan los demás módulos para
   * comprobar la propiedad: **no se expone** en las respuestas de la API.
   */
  idVendedor: string;
  nombre: string;
  /** Código del catálogo de la marca (único por marca entre los no eliminados) o `null` (D-57). */
  codigo: string | null;
  marcaId: string;
  /** Dinero exacto; se serializa como texto `"12.50"`. */
  precio: Dinero;
  descripcion: string;
  disponibilidad: Disponibilidad;
  /**
   * `true` desde que el inventario registró su stock (D-74): la disponibilidad
   * se calcula con el stock y ya no se cambia a mano.
   */
  disponibilidadAutomatica: boolean;
  creadoEn: Date;
  actualizadoEn: Date;
}

export interface DatosProducto {
  id: string;
  idVendedor: string;
  nombre: string;
  codigo: string | null;
  marcaId: string;
  precio: Dinero;
  descripcion: string;
  disponibilidad: Disponibilidad;
  disponibilidadAutomatica: boolean;
  creadoEn: Date;
  actualizadoEn: Date;
}

export interface DatosCrearProducto {
  id: string;
  /** Vendedor autenticado que crea el producto (nunca viene del cliente, D-60). */
  idVendedor: string;
  nombre: unknown;
  /** Opcional (`undefined` o `null`: sin código). */
  codigo?: unknown;
  marcaId: unknown;
  precio: unknown;
  /** Opcional: por defecto vacía. */
  descripcion?: unknown;
  /** Opcional: por defecto `DISPONIBLE`. */
  disponibilidad?: unknown;
  ahora: Date;
}

/** Cambios parciales: `undefined` = sin cambio. */
export interface CambiosProducto {
  nombre?: unknown;
  codigo?: unknown;
  marcaId?: unknown;
  precio?: unknown;
  descripcion?: unknown;
  disponibilidad?: unknown;
}

export type CampoProducto =
  'nombre' | 'codigo' | 'marcaId' | 'precio' | 'descripcion' | 'disponibilidad';

/** Código de catálogo: de 1 a 20 letras o dígitos tras recortar espacios (D-57). */
export function validarCodigo(entrada: unknown): string {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('codigo', MENSAJE_CODIGO_INVALIDO);
  }
  const recortado = entrada.trim();
  if (!FORMATO_CODIGO.test(recortado)) {
    throw errorDeCampo('codigo', MENSAJE_CODIGO_INVALIDO);
  }
  return recortado;
}

/** Nombre de 2 a 120 caracteres tras recortar y unir espacios repetidos. */
export function validarNombreProducto(entrada: unknown): string {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('nombre', MENSAJE_NOMBRE_INVALIDO);
  }
  const recortado = entrada.trim().replace(/\s+/g, ' ');
  // Se cuentan puntos de código, no unidades UTF-16.
  const longitud = [...recortado].length;
  if (longitud < LONGITUD_MINIMA_NOMBRE || longitud > LONGITUD_MAXIMA_NOMBRE) {
    throw errorDeCampo('nombre', MENSAJE_NOMBRE_INVALIDO);
  }
  return recortado;
}

/**
 * Precio: cadena `^\d{1,5}(\.\d{1,2})?$` mayor que cero (RNF-03, RN-11).
 * Nunca se acepta un número: el dinero viaja como texto decimal exacto.
 */
export function validarPrecio(entrada: unknown): Dinero {
  if (typeof entrada !== 'string' || !FORMATO_PRECIO.test(entrada)) {
    throw errorDeCampo('precio', MENSAJE_PRECIO_INVALIDO);
  }
  const precio = Dinero.desdeTexto(entrada);
  if (!precio.esMayorQue(Dinero.CERO)) {
    throw errorDeCampo('precio', MENSAJE_PRECIO_INVALIDO);
  }
  return precio;
}

/** Descripción de 0 a 2000 caracteres (se recortan los espacios de los extremos). */
export function validarDescripcion(entrada: unknown): string {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('descripcion', MENSAJE_DESCRIPCION_INVALIDA);
  }
  const recortada = entrada.trim();
  if ([...recortada].length > LONGITUD_MAXIMA_DESCRIPCION) {
    throw errorDeCampo('descripcion', MENSAJE_DESCRIPCION_INVALIDA);
  }
  return recortada;
}

export function validarMarcaId(entrada: unknown): string {
  if (typeof entrada !== 'string' || !FORMATO_UUID.test(entrada)) {
    throw errorDeCampo('marcaId', MENSAJE_MARCA_ID_INVALIDO);
  }
  return entrada.toLowerCase();
}

/**
 * Producto de un catálogo (RF-PRO-01, RF-PRO-02, RF-PRO-05, RN-09). Inmutable:
 * los cambios devuelven una instancia nueva. La eliminación (lógica, PA-07) la
 * resuelve el repositorio: un producto eliminado nunca se reconstituye.
 */
export class Producto {
  private constructor(private readonly datos: DatosProducto) {}

  static crear(datos: DatosCrearProducto): Producto {
    return new Producto({
      id: datos.id,
      idVendedor: datos.idVendedor,
      nombre: validarNombreProducto(datos.nombre),
      codigo:
        datos.codigo === undefined || datos.codigo === null
          ? null
          : validarCodigo(datos.codigo),
      marcaId: validarMarcaId(datos.marcaId),
      precio: validarPrecio(datos.precio),
      descripcion:
        datos.descripcion === undefined
          ? ''
          : validarDescripcion(datos.descripcion),
      disponibilidad:
        datos.disponibilidad === undefined
          ? DISPONIBILIDAD_POR_DEFECTO
          : validarDisponibilidad(datos.disponibilidad),
      // Un producto nuevo no tiene stock registrado (D-74).
      disponibilidadAutomatica: false,
      creadoEn: datos.ahora,
      actualizadoEn: datos.ahora,
    });
  }

  static reconstituir(datos: DatosProducto): Producto {
    return new Producto({ ...datos });
  }

  get id(): string {
    return this.datos.id;
  }
  get idVendedor(): string {
    return this.datos.idVendedor;
  }
  get nombre(): string {
    return this.datos.nombre;
  }
  get codigo(): string | null {
    return this.datos.codigo;
  }
  get marcaId(): string {
    return this.datos.marcaId;
  }
  get precio(): Dinero {
    return this.datos.precio;
  }
  get descripcion(): string {
    return this.datos.descripcion;
  }
  get disponibilidad(): Disponibilidad {
    return this.datos.disponibilidad;
  }
  get disponibilidadAutomatica(): boolean {
    return this.datos.disponibilidadAutomatica;
  }
  get creadoEn(): Date {
    return this.datos.creadoEn;
  }
  get actualizadoEn(): Date {
    return this.datos.actualizadoEn;
  }

  /** Nombre sin tildes ni mayúsculas, para buscar y ordenar. */
  get nombreBusqueda(): string {
    return claveDeBusqueda(this.datos.nombre);
  }

  /** Descripción sin tildes ni mayúsculas, para buscar. */
  get descripcionBusqueda(): string {
    return claveDeBusqueda(this.datos.descripcion);
  }

  /**
   * Aplica cambios parciales. Devuelve el producto nuevo, los campos que de
   * verdad cambiaron (para la bitácora) y, si cambió el precio, el anterior
   * (CA-05). Sin cambios, el mismo producto.
   */
  aplicar(
    cambios: CambiosProducto,
    ahora: Date,
  ): {
    producto: Producto;
    campos: CampoProducto[];
    precioAnterior: Dinero | null;
  } {
    const siguiente: DatosProducto = { ...this.datos };
    const campos: CampoProducto[] = [];
    let precioAnterior: Dinero | null = null;

    if (cambios.nombre !== undefined) {
      const nombre = validarNombreProducto(cambios.nombre);
      if (nombre !== this.datos.nombre) {
        siguiente.nombre = nombre;
        campos.push('nombre');
      }
    }
    if (cambios.codigo !== undefined) {
      const codigo = validarCodigo(cambios.codigo);
      if (codigo !== this.datos.codigo) {
        siguiente.codigo = codigo;
        campos.push('codigo');
      }
    }
    if (cambios.marcaId !== undefined) {
      const marcaId = validarMarcaId(cambios.marcaId);
      if (marcaId !== this.datos.marcaId) {
        siguiente.marcaId = marcaId;
        campos.push('marcaId');
      }
    }
    if (cambios.precio !== undefined) {
      const precio = validarPrecio(cambios.precio);
      if (!precio.esIgualA(this.datos.precio)) {
        siguiente.precio = precio;
        precioAnterior = this.datos.precio;
        campos.push('precio');
      }
    }
    if (cambios.descripcion !== undefined) {
      const descripcion = validarDescripcion(cambios.descripcion);
      if (descripcion !== this.datos.descripcion) {
        siguiente.descripcion = descripcion;
        campos.push('descripcion');
      }
    }
    if (cambios.disponibilidad !== undefined) {
      const disponibilidad = validarDisponibilidad(cambios.disponibilidad);
      if (disponibilidad !== this.datos.disponibilidad) {
        // D-74: con stock registrado la disponibilidad la decide el inventario.
        // Reenviar la misma (el formulario completo del panel) sí se admite.
        if (this.datos.disponibilidadAutomatica) {
          throw new DisponibilidadAutomaticaError();
        }
        siguiente.disponibilidad = disponibilidad;
        campos.push('disponibilidad');
      }
    }

    if (campos.length === 0) {
      return { producto: this, campos, precioAnterior };
    }
    siguiente.actualizadoEn = ahora;
    return { producto: new Producto(siguiente), campos, precioAnterior };
  }

  /**
   * Disponibilidad calculada por el inventario (D-47, D-74): la fija y marca el
   * producto como automático. `cambio` es `false` si ya estaba así.
   */
  conDisponibilidadAutomatica(
    disponibilidad: Disponibilidad,
    ahora: Date,
  ): { producto: Producto; cambio: boolean } {
    if (
      this.datos.disponibilidadAutomatica &&
      this.datos.disponibilidad === disponibilidad
    ) {
      return { producto: this, cambio: false };
    }
    return {
      producto: new Producto({
        ...this.datos,
        disponibilidad: validarDisponibilidad(disponibilidad),
        disponibilidadAutomatica: true,
        actualizadoEn: ahora,
      }),
      cambio: true,
    };
  }

  /** `true` si el producto es de ese Vendedor (D-60). */
  perteneceA(idVendedor: string): boolean {
    return this.datos.idVendedor === idVendedor;
  }

  aPublico(): ProductoPublico {
    return {
      id: this.id,
      idVendedor: this.idVendedor,
      nombre: this.nombre,
      codigo: this.codigo,
      marcaId: this.marcaId,
      precio: this.precio,
      descripcion: this.descripcion,
      disponibilidad: this.disponibilidad,
      disponibilidadAutomatica: this.disponibilidadAutomatica,
      creadoEn: this.creadoEn,
      actualizadoEn: this.actualizadoEn,
    };
  }
}
