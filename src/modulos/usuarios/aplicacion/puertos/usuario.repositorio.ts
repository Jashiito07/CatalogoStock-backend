import type { Paginacion } from '../../../../compartido/dominio/paginacion.js';
import type { BusquedaClientes } from '../../dominio/busqueda-clientes.js';
import type { Correo } from '../../dominio/correo.js';
import type { DatosAnonimos } from '../../dominio/cuenta-eliminada.js';
import type { NombreUsuario } from '../../dominio/nombre-usuario.js';
import type { Rol } from '../../dominio/rol.js';
import type { Telefono } from '../../dominio/telefono.js';
import type { Usuario } from '../../dominio/usuario.js';

export interface PaginaUsuarios {
  usuarios: Usuario[];
  total: number;
}

/** Puerto de persistencia de usuarios. El adaptador TypeORM usa la tabla `usuarios`. */
export interface UsuarioRepositorio {
  buscarPorId(id: string): Promise<Usuario | null>;
  /** Usuarios con esos ids, en cualquier orden; los que no existen se omiten. */
  buscarPorIds(ids: readonly string[]): Promise<Usuario[]>;
  /** Busca por correo ya normalizado en minúsculas (el correo es único). */
  buscarPorCorreo(correo: Correo): Promise<Usuario | null>;
  /** D-83: el usuario vinculado a esa cuenta de Google, o `null`. */
  buscarPorGoogleSub(googleSub: string): Promise<Usuario | null>;
  /**
   * D-83: vincula la cuenta de Google al usuario y, si su correo no estaba
   * verificado, lo marca verificado (Google ya lo comprobó), dentro de la
   * transacción en curso si la hay.
   */
  vincularGoogle(
    idUsuario: string,
    googleSub: string,
    ahora: Date,
  ): Promise<void>;
  /** El único Vendedor (PA-09, D-21), o `null` si todavía no existe. */
  buscarVendedor(): Promise<Usuario | null>;
  /** `true` si existe al menos un usuario con ese rol (activo o no). */
  existeConRol(rol: Rol): Promise<boolean>;
  /**
   * Inserta un usuario nuevo, dentro de la transacción en curso si la hay
   * (UnidadDeTrabajo). Si el correo ya está registrado, falla con
   * `CorreoYaRegistradoError` (`CORREO_YA_REGISTRADO`). Si es un Vendedor y la
   * base ya tiene uno, falla con `VendedorYaExisteError` (D-21).
   */
  crear(usuario: Usuario): Promise<void>;
  /**
   * Reemplaza el hash de la clave y la fecha de actualización (RF-USU-05),
   * dentro de la transacción en curso si la hay.
   */
  actualizarClave(
    idUsuario: string,
    hashClave: string,
    ahora: Date,
  ): Promise<void>;
  /**
   * BE-04: la clave actual deja de servir y la cuenta queda sin clave propia (`hashAleatorio` es el
   * hash de una que nadie conoce), dentro de la transacción en curso si la hay.
   */
  anularClavePropia(
    idUsuario: string,
    hashAleatorio: string,
    ahora: Date,
  ): Promise<void>;
  /**
   * Guarda la fecha en que se verificó el correo (contrato de correo), dentro
   * de la transacción en curso si la hay.
   */
  marcarCorreoVerificado(idUsuario: string, ahora: Date): Promise<void>;
  /**
   * D-71: cambia el nombre y el teléfono del usuario, dentro de la transacción
   * en curso si la hay.
   */
  actualizarDatosPersonales(
    idUsuario: string,
    nombre: NombreUsuario,
    telefono: Telefono,
    ahora: Date,
  ): Promise<void>;
  /**
   * D-73: Clientes vigentes, sin correo verificado y con el límite de
   * verificación ya pasado en `ahora`.
   */
  buscarConVerificacionVencida(ahora: Date): Promise<Usuario[]>;
  /**
   * Cambia `activo` (D-53) solo si el valor es distinto, de forma atómica
   * (`UPDATE . WHERE activo <> :activo`), dentro de la transacción en curso
   * si la hay. Devuelve `true` si cambió la fila y `false` si ya tenía ese
   * valor (o no existe): así dos solicitudes simultáneas registran una sola vez.
   */
  actualizarActivo(
    idUsuario: string,
    activo: boolean,
    ahora: Date,
  ): Promise<boolean>;
  /**
   * Elimina la cuenta de un **Cliente** (RF-USU-06, PA-21): reemplaza el
   * nombre, el correo y el teléfono por los datos anonimizados y el hash de la
   * clave por `hashClave` (aleatorio), marca `activo = false` y guarda
   * `eliminado_en = ahora`, de forma atómica
   * (`UPDATE . WHERE rol = 'CLIENTE' AND eliminado_en IS NULL`), dentro de la
   * transacción en curso si la hay. Devuelve `false` si la cuenta no existe,
   * es del Vendedor o ya estaba eliminada: así dos solicitudes simultáneas
   * eliminan y registran una sola vez. La fila se conserva.
   */
  anonimizarCuenta(
    idUsuario: string,
    datos: DatosAnonimos,
    hashClave: string,
    ahora: Date,
  ): Promise<boolean>;
  /**
   * Solo usuarios con rol `CLIENTE` **no eliminados**, del más reciente al más antiguo, con la
   * búsqueda sin mayúsculas ni tildes en nombre, correo y teléfono y, si se
   * indica `activo`, solo los de ese estado (D-53) y, si se indica
   * `correoVerificado`, solo los verificados (`true`) o sin verificar
   * (`false`).
   */
  listarClientes(
    busqueda: BusquedaClientes | null,
    paginacion: Paginacion,
    activo?: boolean,
    correoVerificado?: boolean,
  ): Promise<PaginaUsuarios>;
}

export const USUARIO_REPOSITORIO = Symbol('USUARIO_REPOSITORIO');
