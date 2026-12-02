import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { DatosInvalidosError } from '../../../../compartido/dominio/errores.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { UsuarioNoEncontradoError } from '../../dominio/errores-usuario.js';
import { NombreUsuario } from '../../dominio/nombre-usuario.js';
import { Telefono } from '../../dominio/telefono.js';
import type { UsuarioPublico } from '../../dominio/usuario.js';
import type { UsuarioRepositorio } from '../puertos/usuario.repositorio.js';

export interface DatosActualizarMisDatos {
  idUsuario: string;
  nombre?: string;
  telefono?: string;
}

export const MENSAJE_SIN_CAMBIOS = 'Envíe al menos el nombre o el celular.';

/**
 * El Cliente edita su nombre y su celular (D-71, contrato perfil-cliente).
 *
 * - Valida con las mismas reglas del registro y lista todos los errores juntos
 *   (400 `DATOS_INVALIDOS`). Sin ningún campo → 400.
 * - Si nada cambia, no escribe ni registra nada.
 * - Si cambia algo, guarda y registra `USUARIO_ACTUALIZADO` `{ campos }` (sin
 *   valores) en la misma transacción (RF-USU-04).
 *
 * El rol lo comprueba el controlador (`@Roles('CLIENTE')`); la propiedad está
 * garantizada porque solo actúa sobre el usuario del token.
 */
export class ActualizarMisDatosCasoUso {
  constructor(
    private readonly usuarios: UsuarioRepositorio,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(datos: DatosActualizarMisDatos): Promise<UsuarioPublico> {
    if (datos.nombre === undefined && datos.telefono === undefined) {
      throw new DatosInvalidosError(MENSAJE_SIN_CAMBIOS, {
        errores: [{ campo: 'cuerpo', errores: [MENSAJE_SIN_CAMBIOS] }],
      });
    }
    const errores: { campo: string; errores: string[] }[] = [];
    const leer = <T>(validar: () => T): T | undefined => {
      try {
        return validar();
      } catch (error) {
        const deCampo =
          error instanceof DatosInvalidosError
            ? (error.detalles?.errores as typeof errores | undefined)
            : undefined;
        if (deCampo === undefined) throw error;
        errores.push(...deCampo);
        return undefined;
      }
    };
    const nombre =
      datos.nombre === undefined
        ? undefined
        : leer(() => NombreUsuario.crear(datos.nombre));
    const telefono =
      datos.telefono === undefined
        ? undefined
        : leer(() => Telefono.crear(datos.telefono));
    if (errores.length > 0) {
      throw new DatosInvalidosError('Los datos enviados no son válidos.', {
        errores,
      });
    }

    const actual = await this.usuarios.buscarPorId(datos.idUsuario);
    if (actual === null || actual.estaEliminada()) {
      throw new UsuarioNoEncontradoError();
    }
    const nuevoNombre = nombre ?? actual.nombre;
    const nuevoTelefono = telefono ?? actual.telefono;
    const campos: string[] = [];
    if (nuevoNombre.valor !== actual.nombre.valor) campos.push('nombre');
    if (nuevoTelefono.valor !== actual.telefono.valor) campos.push('telefono');
    if (campos.length === 0) {
      return actual.aPublico();
    }

    const ahora = this.reloj.ahora();
    await this.unidadTrabajo.ejecutar(async () => {
      await this.usuarios.actualizarDatosPersonales(
        actual.id,
        nuevoNombre,
        nuevoTelefono,
        ahora,
      );
      await this.auditoria.registrar({
        accion: 'USUARIO_ACTUALIZADO',
        idUsuario: actual.id,
        entidad: 'USUARIO',
        idEntidad: actual.id,
        detalle: { campos },
      });
    });
    const guardado = await this.usuarios.buscarPorId(actual.id);
    if (guardado === null) {
      throw new UsuarioNoEncontradoError();
    }
    return guardado.aPublico();
  }
}
