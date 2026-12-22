import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { verificarAceptacionPrivacidad } from '../../dominio/aviso-privacidad.js';
import { Correo } from '../../dominio/correo.js';
import { CuentaDesactivadaError } from '../../dominio/errores-autenticacion.js';
import {
  CorreoGoogleNoVerificadoError,
  CuentaConClavePropiaError,
  RegistroIncompletoError,
  TokenGoogleInvalidoError,
  VendedorConGoogleError,
} from '../../dominio/errores-google.js';
import { FechaNacimiento } from '../../dominio/fecha-nacimiento.js';
import { validarDeclaracionMayoriaEdad } from '../../dominio/mayoria-edad.js';
import { NombreUsuario } from '../../dominio/nombre-usuario.js';
import { Sesion } from '../../dominio/sesion.js';
import { Telefono } from '../../dominio/telefono.js';
import { Usuario } from '../../dominio/usuario.js';
import {
  componerSesionEmitida,
  type SesionEmitida,
} from '../dto/sesion-emitida.js';
import type { ConfiguracionSesion } from '../puertos/configuracion-sesion.js';
import type { EmisorTokenAcceso } from '../puertos/emisor-token-acceso.puerto.js';
import type { FuenteAvisoPrivacidad } from '../puertos/fuente-aviso-privacidad.puerto.js';
import type { GeneradorHash } from '../puertos/generador-hash.puerto.js';
import type { GeneradorTokenRenovacion } from '../puertos/generador-token-renovacion.puerto.js';
import type { SesionRepositorio } from '../puertos/sesion.repositorio.js';
import type { UsuarioRepositorio } from '../puertos/usuario.repositorio.js';
import type {
  IdentidadGoogle,
  VerificadorGoogle,
} from '../puertos/verificador-google.puerto.js';
import { validarCampos } from './registrar-cliente.caso-uso.js';

/**
 * `idToken` y, solo para completar el registro de una cuenta nueva, los datos
 * que Google no entrega (contrato google-y-verificacion).
 */
export interface DatosIngresarConGoogle {
  idToken: string;
  nombre?: unknown;
  telefono?: unknown;
  fechaNacimiento?: unknown;
  declaraMayorEdad?: unknown;
  aceptaPrivacidad?: unknown;
  versionPrivacidad?: unknown;
}

export interface ResultadoIngresoGoogle {
  sesion: SesionEmitida;
  /** `true` si se creó una cuenta nueva (201); `false` si ya existía (200). */
  creada: boolean;
}

/**
 * Ingreso y registro con Google (D-83; con D-84 y D-85).
 *
 * 1. Verifica el ID token con Google en el servidor; nunca confía en la app.
 *    Si Google no confirma el correo → 422 `CORREO_GOOGLE_NO_VERIFICADO`.
 * 2. Cuenta existente (por `google_sub` o por el mismo correo):
 *    - Vendedor → 403; desactivada → 403 `CUENTA_DESACTIVADA`;
 *    - Cliente con clave propia (D-183) y correo verificado → 409 `CUENTA_CON_CLAVE_PROPIA`: ingresa
 *      con ella;
 *    - Cliente con clave propia y correo **sin verificar** (BE-04): esa clave la pudo crear otra persona
 *      con un correo ajeno. Google acaba de confirmar quién es el dueño, así que se anula la clave, se
 *      cierran las sesiones abiertas y entra con Google;
 *    - Cliente sin clave propia: vincula la cuenta de Google, marca el correo verificado y
 *      abre la sesión (`SESION_INICIADA` con `metodo: GOOGLE`).
 * 3. Cuenta nueva:
 *    - sin los datos del registro → 422 `REGISTRO_INCOMPLETO` con el nombre y
 *      el correo de Google;
 *    - con ellos, las mismas reglas del registro (celular, mayor de 18 años,
 *      declaración y aviso vigente); crea el Cliente con el correo verificado
 *      y una clave aleatoria que nadie conoce, y abre la sesión.
 *    La cuenta, la sesión y sus registros en la bitácora van en una sola
 *    transacción.
 */
export class IngresarConGoogleCasoUso {
  constructor(
    private readonly verificador: VerificadorGoogle,
    private readonly usuarios: UsuarioRepositorio,
    private readonly sesiones: SesionRepositorio,
    private readonly avisoPrivacidad: FuenteAvisoPrivacidad,
    private readonly generadorHash: GeneradorHash,
    private readonly emisorAcceso: EmisorTokenAcceso,
    private readonly generadorToken: GeneradorTokenRenovacion,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly configuracion: ConfiguracionSesion,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(
    datos: DatosIngresarConGoogle,
  ): Promise<ResultadoIngresoGoogle> {
    const identidad = await this.verificador.verificar(datos.idToken);
    if (!identidad.correoVerificado) {
      throw new CorreoGoogleNoVerificadoError();
    }
    let correo: Correo;
    try {
      correo = Correo.crear(identidad.correo);
    } catch {
      throw new TokenGoogleInvalidoError();
    }

    const existente =
      (await this.usuarios.buscarPorGoogleSub(identidad.sub)) ??
      (await this.usuarios.buscarPorCorreo(correo));
    if (existente !== null && !existente.estaEliminada()) {
      return {
        sesion: await this.ingresar(existente, identidad),
        creada: false,
      };
    }
    return {
      sesion: await this.registrar(datos, identidad, correo),
      creada: true,
    };
  }

  private async ingresar(
    usuario: Usuario,
    identidad: IdentidadGoogle,
  ): Promise<SesionEmitida> {
    if (usuario.esVendedor()) {
      throw new VendedorConGoogleError();
    }
    if (!usuario.activo) {
      throw new CuentaDesactivadaError();
    }
    const ahora = this.reloj.ahora();
    const verificado = usuario.tieneCorreoVerificado();
    if (usuario.clavePropia && verificado) {
      throw new CuentaConClavePropiaError(usuario.correo.valor);
    }
    const hashAleatorio = usuario.clavePropia
      ? await this.generadorHash.generar(this.generadorToken.generar())
      : null;
    const { sesion, tokenRenovacion } = this.nuevaSesion(usuario.id, ahora);
    await this.unidadTrabajo.ejecutar(async () => {
      if (hashAleatorio !== null) {
        await this.usuarios.anularClavePropia(usuario.id, hashAleatorio, ahora);
        await this.sesiones.revocarDeUsuario(usuario.id, ahora);
      }
      if (usuario.googleSub !== identidad.sub || !verificado) {
        await this.usuarios.vincularGoogle(usuario.id, identidad.sub, ahora);
      }
      await this.guardarSesion(sesion, usuario);
    });
    // Se vuelve a leer: la respuesta muestra el correo ya verificado.
    const actualizado =
      (await this.usuarios.buscarPorId(usuario.id)) ?? usuario;
    return this.emitir(actualizado, sesion, tokenRenovacion, ahora);
  }

  private async registrar(
    datos: DatosIngresarConGoogle,
    identidad: IdentidadGoogle,
    correo: Correo,
  ): Promise<SesionEmitida> {
    const sinDatos =
      datos.telefono === undefined &&
      datos.fechaNacimiento === undefined &&
      datos.declaraMayorEdad === undefined &&
      datos.aceptaPrivacidad === undefined;
    if (sinDatos) {
      throw new RegistroIncompletoError(identidad.nombre, correo.valor);
    }
    const ahora = this.reloj.ahora();
    const campos = validarCampos({
      nombre: () => NombreUsuario.crear(datos.nombre ?? identidad.nombre ?? ''),
      telefono: () => Telefono.crear(datos.telefono),
      fechaNacimiento: () =>
        FechaNacimiento.crear(datos.fechaNacimiento, ahora),
      declaraMayorEdad: () =>
        validarDeclaracionMayoriaEdad(datos.declaraMayorEdad),
    });
    const vigente = this.avisoPrivacidad.obtenerVigente();
    verificarAceptacionPrivacidad(
      datos.aceptaPrivacidad === true,
      typeof datos.versionPrivacidad === 'string'
        ? datos.versionPrivacidad
        : '',
      vigente,
    );

    // La cuenta no tiene clave propia: se guarda el hash de una clave aleatoria
    // que nadie conoce. Para tener una, el Cliente usa «Olvidé mi clave».
    const cliente = Usuario.crearCliente({
      id: this.generadorId.generar(),
      nombre: campos.nombre,
      correo,
      telefono: campos.telefono,
      hashClave: await this.generadorHash.generar(
        this.generadorToken.generar(),
      ),
      versionPrivacidad: vigente.version,
      fechaNacimiento: campos.fechaNacimiento,
      mayoriaEdadDeclarada: campos.declaraMayorEdad,
      googleSub: identidad.sub,
      ahora,
    });
    const { sesion, tokenRenovacion } = this.nuevaSesion(cliente.id, ahora);
    await this.unidadTrabajo.ejecutar(async () => {
      await this.usuarios.crear(cliente);
      await this.auditoria.registrar({
        accion: 'USUARIO_REGISTRADO',
        idUsuario: cliente.id,
        entidad: 'USUARIO',
        idEntidad: cliente.id,
        detalle: { rol: cliente.rol, metodo: 'GOOGLE' },
      });
      await this.guardarSesion(sesion, cliente);
    });
    return this.emitir(cliente, sesion, tokenRenovacion, ahora);
  }

  private nuevaSesion(
    idUsuario: string,
    ahora: Date,
  ): { sesion: Sesion; tokenRenovacion: string } {
    const tokenRenovacion = this.generadorToken.generar();
    const sesion = Sesion.iniciar({
      id: this.generadorId.generar(),
      idUsuario,
      familia: this.generadorId.generar(),
      canal: 'APP',
      hashToken: this.generadorToken.calcularHash(tokenRenovacion),
      ahora,
      vidaDias: this.configuracion.vidaRenovacionDias,
    });
    return { sesion, tokenRenovacion };
  }

  private async guardarSesion(sesion: Sesion, usuario: Usuario): Promise<void> {
    await this.sesiones.crear(sesion);
    await this.auditoria.registrar({
      accion: 'SESION_INICIADA',
      idUsuario: usuario.id,
      entidad: 'SESION',
      idEntidad: sesion.id,
      detalle: { rol: usuario.rol, canal: 'APP', metodo: 'GOOGLE' },
    });
  }

  private async emitir(
    usuario: Usuario,
    sesion: Sesion,
    tokenRenovacion: string,
    ahora: Date,
  ): Promise<SesionEmitida> {
    const acceso = await this.emisorAcceso.emitir(
      { idUsuario: usuario.id, rol: usuario.rol, familia: sesion.familia },
      ahora,
    );
    return componerSesionEmitida(acceso, tokenRenovacion, sesion, usuario);
  }
}
