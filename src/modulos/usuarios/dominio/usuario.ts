import { ReglaNegocioError } from '../../../compartido/dominio/errores.js';
import type { Correo } from './correo.js';
import type { FechaNacimiento } from './fecha-nacimiento.js';
import type { NombreUsuario } from './nombre-usuario.js';
import type { Rol } from './rol.js';
import type { Telefono } from './telefono.js';

export interface PropiedadesUsuario {
  id: string;
  nombre: NombreUsuario;
  correo: Correo;
  telefono: Telefono;
  /** Hash adaptativo de la clave (RNF-02). Nunca la clave en texto plano. */
  hashClave: string;
  /** D-183: la persona conoce su clave; `false` si nació con Google y no ha creado una. */
  clavePropia: boolean;
  rol: Rol;
  activo: boolean;
  /** `null` solo para el Vendedor creado por el comando semilla (contrato de usuarios). */
  privacidadAceptadaEn: Date | null;
  /** Versión del aviso aceptado (D-11); `null` solo para el Vendedor semilla. */
  versionPrivacidad: string | null;
  /** Cuándo se verificó el correo con un código (contrato de correo); `null` si aún no. */
  correoVerificadoEn: Date | null;
  /**
   * Cuándo se eliminó la cuenta (RF-USU-06, PA-21); `null` si sigue vigente.
   * Una cuenta eliminada está anonimizada y siempre inactiva.
   */
  eliminadoEn: Date | null;
  /** D-72: obligatoria en el registro; `null` en cuentas anteriores y en el Vendedor. */
  fechaNacimiento: FechaNacimiento | null;
  /**
   * D-73: límite para verificar el correo; pasado este momento la cuenta se
   * elimina. `null` si ya está verificado o si es el Vendedor.
   */
  limiteVerificacionCorreo: Date | null;
  /** D-83: identificador fijo de la cuenta de Google vinculada; `null` si no hay. */
  googleSub: string | null;
  /**
   * D-85: cuándo declaró «soy mayor de 18 años y mis datos son verdaderos»;
   * `null` en las cuentas anteriores y en el Vendedor.
   */
  mayoriaEdadDeclaradaEn: Date | null;
  creadoEn: Date;
  actualizadoEn: Date;
}

/** D-73: días que tiene un Cliente para verificar su correo. */
export const DIAS_PARA_VERIFICAR_CORREO = 30;
const MILISEGUNDOS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Propiedades para reconstituir un usuario guardado. `eliminadoEn` es
 * opcional: omitirlo equivale a una cuenta no eliminada.
 */
export type PropiedadesReconstituirUsuario = Omit<
  PropiedadesUsuario,
  | 'clavePropia'
  | 'eliminadoEn'
  | 'fechaNacimiento'
  | 'limiteVerificacionCorreo'
  | 'googleSub'
  | 'mayoriaEdadDeclaradaEn'
> & {
  clavePropia?: boolean;
  eliminadoEn?: Date | null;
  fechaNacimiento?: FechaNacimiento | null;
  limiteVerificacionCorreo?: Date | null;
  googleSub?: string | null;
  mayoriaEdadDeclaradaEn?: Date | null;
};

interface DatosNuevoUsuario {
  id: string;
  nombre: NombreUsuario;
  correo: Correo;
  telefono: Telefono;
  hashClave: string;
  ahora: Date;
}

export interface DatosNuevoCliente extends DatosNuevoUsuario {
  versionPrivacidad: string;
  /** D-72: el registro la exige; opcional aquí para los datos de prueba. */
  fechaNacimiento?: FechaNacimiento | null;
  /** D-85: el registro la exige; opcional aquí para los datos de prueba. */
  mayoriaEdadDeclarada?: boolean;
  /**
   * D-83: cuenta creada con Google. Su correo llega verificado por Google: no
   * tiene plazo para verificarlo (D-73, D-84).
   */
  googleSub?: string | null;
}

export type DatosNuevoVendedor = DatosNuevoUsuario;

/** Datos públicos del usuario: nunca la clave, su hash ni tokens (contrato de usuarios). */
export interface UsuarioPublico {
  id: string;
  nombre: string;
  correo: string;
  telefono: string;
  rol: Rol;
  /** `false`: cuenta desactivada por el Vendedor (D-53); no puede ingresar. */
  activo: boolean;
  privacidadAceptadaEn: Date | null;
  versionPrivacidad: string | null;
  correoVerificadoEn: Date | null;
  /** D-72: `AAAA-MM-DD` o `null`. */
  fechaNacimiento: string | null;
  /** D-73: hasta cuándo puede verificar el correo; `null` si no aplica. */
  verificarCorreoAntesDe: Date | null;
  /** D-85: cuándo declaró ser mayor de edad; `null` si no lo hizo. */
  mayoriaEdadDeclaradaEn: Date | null;
  /** D-178: la cuenta nació con Google, sin una clave que la persona conozca. */
  registradoConGoogle: boolean;
  creadoEn: Date;
}

/**
 * Entidad Usuario (RF-USU-02). TypeScript puro, sin decoradores de TypeORM.
 *
 * Invariantes:
 * - El hash de la clave no puede estar vacío (RNF-02: nunca se guarda la clave).
 * - Un Cliente siempre tiene la fecha y la versión del aviso de privacidad
 *   aceptado (RNF-16, PA-12). Solo el Vendedor semilla puede no tenerlas.
 */
export class Usuario {
  /**
   * Campo privado de JavaScript (#): `console.log` o `util.inspect` no lo
   * muestran, así el hash no aparece por accidente en un log (RNF-02).
   */
  readonly #propiedades: PropiedadesUsuario;

  private constructor(propiedades: PropiedadesUsuario) {
    if (propiedades.hashClave.length === 0) {
      throw new Error('El usuario debe tener el hash de su clave.');
    }
    if (
      propiedades.rol === 'CLIENTE' &&
      (propiedades.privacidadAceptadaEn === null ||
        propiedades.versionPrivacidad === null)
    ) {
      throw new ReglaNegocioError(
        'PRIVACIDAD_NO_ACEPTADA',
        'Debe aceptar el aviso de privacidad para crear la cuenta.',
      );
    }
    this.#propiedades = propiedades;
  }

  /** Cliente nuevo: acepta el aviso de privacidad vigente en el momento del registro. */
  static crearCliente(datos: DatosNuevoCliente): Usuario {
    const conGoogle = datos.googleSub !== undefined && datos.googleSub !== null;
    return new Usuario({
      id: datos.id,
      nombre: datos.nombre,
      correo: datos.correo,
      telefono: datos.telefono,
      hashClave: datos.hashClave,
      clavePropia: !conGoogle,
      rol: 'CLIENTE',
      activo: true,
      privacidadAceptadaEn: datos.ahora,
      versionPrivacidad: datos.versionPrivacidad,
      correoVerificadoEn: conGoogle ? datos.ahora : null,
      eliminadoEn: null,
      fechaNacimiento: datos.fechaNacimiento ?? null,
      limiteVerificacionCorreo: conGoogle
        ? null
        : new Date(
            datos.ahora.getTime() +
              DIAS_PARA_VERIFICAR_CORREO * MILISEGUNDOS_POR_DIA,
          ),
      googleSub: conGoogle ? (datos.googleSub ?? null) : null,
      mayoriaEdadDeclaradaEn: datos.mayoriaEdadDeclarada ? datos.ahora : null,
      creadoEn: datos.ahora,
      actualizadoEn: datos.ahora,
    });
  }

  /**
   * Vendedor creado por el comando semilla (D-07, PA-09). No pasa por el
   * registro público, así que no tiene aceptación del aviso de privacidad.
   */
  static crearVendedor(datos: DatosNuevoVendedor): Usuario {
    return new Usuario({
      id: datos.id,
      nombre: datos.nombre,
      correo: datos.correo,
      telefono: datos.telefono,
      hashClave: datos.hashClave,
      clavePropia: true,
      rol: 'VENDEDOR',
      activo: true,
      privacidadAceptadaEn: null,
      versionPrivacidad: null,
      correoVerificadoEn: null,
      eliminadoEn: null,
      fechaNacimiento: null,
      limiteVerificacionCorreo: null,
      googleSub: null,
      mayoriaEdadDeclaradaEn: null,
      creadoEn: datos.ahora,
      actualizadoEn: datos.ahora,
    });
  }

  /** Reconstruye un usuario ya guardado (lo usa la capa de persistencia). */
  static reconstituir(propiedades: PropiedadesReconstituirUsuario): Usuario {
    return new Usuario({
      ...propiedades,
      clavePropia: propiedades.clavePropia ?? true,
      eliminadoEn: propiedades.eliminadoEn ?? null,
      fechaNacimiento: propiedades.fechaNacimiento ?? null,
      limiteVerificacionCorreo: propiedades.limiteVerificacionCorreo ?? null,
      googleSub: propiedades.googleSub ?? null,
      mayoriaEdadDeclaradaEn: propiedades.mayoriaEdadDeclaradaEn ?? null,
    });
  }

  get id(): string {
    return this.#propiedades.id;
  }

  get nombre(): NombreUsuario {
    return this.#propiedades.nombre;
  }

  get correo(): Correo {
    return this.#propiedades.correo;
  }

  get telefono(): Telefono {
    return this.#propiedades.telefono;
  }

  get hashClave(): string {
    return this.#propiedades.hashClave;
  }

  get clavePropia(): boolean {
    return this.#propiedades.clavePropia;
  }

  get rol(): Rol {
    return this.#propiedades.rol;
  }

  get activo(): boolean {
    return this.#propiedades.activo;
  }

  get privacidadAceptadaEn(): Date | null {
    return this.#propiedades.privacidadAceptadaEn;
  }

  get versionPrivacidad(): string | null {
    return this.#propiedades.versionPrivacidad;
  }

  get correoVerificadoEn(): Date | null {
    return this.#propiedades.correoVerificadoEn;
  }

  get eliminadoEn(): Date | null {
    return this.#propiedades.eliminadoEn;
  }

  get fechaNacimiento(): FechaNacimiento | null {
    return this.#propiedades.fechaNacimiento;
  }

  get limiteVerificacionCorreo(): Date | null {
    return this.#propiedades.limiteVerificacionCorreo;
  }

  get googleSub(): string | null {
    return this.#propiedades.googleSub;
  }

  get mayoriaEdadDeclaradaEn(): Date | null {
    return this.#propiedades.mayoriaEdadDeclaradaEn;
  }

  /**
   * D-73: `true` si es un Cliente vigente que no verificó su correo y ya pasó
   * su límite: la purga diaria lo elimina.
   */
  verificacionVencidaEn(ahora: Date): boolean {
    const limite = this.#propiedades.limiteVerificacionCorreo;
    return (
      this.esCliente() &&
      !this.estaEliminada() &&
      !this.tieneCorreoVerificado() &&
      limite !== null &&
      limite.getTime() <= ahora.getTime()
    );
  }

  get creadoEn(): Date {
    return this.#propiedades.creadoEn;
  }

  get actualizadoEn(): Date {
    return this.#propiedades.actualizadoEn;
  }

  esVendedor(): boolean {
    return this.#propiedades.rol === 'VENDEDOR';
  }

  esCliente(): boolean {
    return this.#propiedades.rol === 'CLIENTE';
  }

  /** `true` si la cuenta se eliminó y sus datos personales se anonimizaron (RF-USU-06). */
  estaEliminada(): boolean {
    return this.#propiedades.eliminadoEn !== null;
  }

  /** `true` si el correo se verificó con un código (la recuperación por correo lo exige). */
  tieneCorreoVerificado(): boolean {
    return this.#propiedades.correoVerificadoEn !== null;
  }

  /**
   * D-178: `true` si la cuenta se creó con Google (D-83) y no solo se vinculó
   * después. En ese caso el correo queda verificado en el mismo instante del
   * registro; con correo y clave se verifica más tarde, con un código (D-84).
   * BE-04: también `true` si su clave se anuló al confirmar el correo con Google.
   * No dice si la persona ya creó su clave: la app ofrece los dos caminos.
   */
  seRegistroConGoogle(): boolean {
    return (
      this.googleSub !== null &&
      (!this.clavePropia ||
        this.correoVerificadoEn?.getTime() === this.creadoEn.getTime())
    );
  }

  /** Datos que se pueden mostrar o devolver por la API. */
  aPublico(): UsuarioPublico {
    return {
      id: this.id,
      nombre: this.nombre.valor,
      correo: this.correo.valor,
      telefono: this.telefono.valor,
      rol: this.rol,
      activo: this.activo,
      privacidadAceptadaEn: this.privacidadAceptadaEn,
      versionPrivacidad: this.versionPrivacidad,
      correoVerificadoEn: this.correoVerificadoEn,
      fechaNacimiento: this.fechaNacimiento?.valor ?? null,
      verificarCorreoAntesDe: this.tieneCorreoVerificado()
        ? null
        : this.limiteVerificacionCorreo,
      mayoriaEdadDeclaradaEn: this.mayoriaEdadDeclaradaEn,
      registradoConGoogle: this.seRegistroConGoogle(),
      creadoEn: this.creadoEn,
    };
  }

  /**
   * Si el usuario se serializa por error (log, respuesta), sale sin el hash
   * de la clave (RNF-02).
   */
  toJSON(): UsuarioPublico {
    return this.aPublico();
  }
}
