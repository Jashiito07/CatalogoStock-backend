import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { rolPermitidoEnCanal } from '../../dominio/canal.js';
import { TokenRenovacionInvalidoError } from '../../dominio/errores-autenticacion.js';
import type { Sesion } from '../../dominio/sesion.js';
import {
  componerSesionEmitida,
  type SesionEmitida,
} from '../dto/sesion-emitida.js';
import type { ConfiguracionSesion } from '../puertos/configuracion-sesion.js';
import type { EmisorTokenAcceso } from '../puertos/emisor-token-acceso.puerto.js';
import type { GeneradorTokenRenovacion } from '../puertos/generador-token-renovacion.puerto.js';
import type { SesionRepositorio } from '../puertos/sesion.repositorio.js';
import type { UsuarioRepositorio } from '../puertos/usuario.repositorio.js';

/**
 * Renovación con rotación (RF-USU-01, D-09).
 *
 * - El token presentado queda revocado y se entrega un par nuevo; la sesión
 *   nueva conserva el usuario, el canal y la familia.
 * - Token inexistente, vencido o revocado, o cuenta inactiva → 401
 *   `TOKEN_INVALIDO`.
 * - **Corte de internet (D-202):** un token rotado hace 60 segundos o menos se
 *   acepta una sola vez si el que lo reemplazó sigue sin usarse: la respuesta
 *   se perdió o llegaron dos solicitudes a la vez. El reemplazo se rota.
 * - **Reutilización:** en cualquier otro caso, si llega un token ya rotado se
 *   revoca toda la familia y se responde 401 `TOKEN_INVALIDO`; el usuario debe volver a iniciar sesión. La revocación
 *   se confirma siempre; `SESION_REUTILIZACION_DETECTADA` se registra
 *   después y sin interrumpir (decisión del usuario, 1.5).
 */
export class RenovarSesionCasoUso {
  constructor(
    private readonly usuarios: UsuarioRepositorio,
    private readonly sesiones: SesionRepositorio,
    private readonly emisorAcceso: EmisorTokenAcceso,
    private readonly generadorToken: GeneradorTokenRenovacion,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly configuracion: ConfiguracionSesion,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(tokenRenovacion: string): Promise<SesionEmitida> {
    const ahora = this.reloj.ahora();
    const hashToken = this.generadorToken.calcularHash(tokenRenovacion);
    // Segundo intento: otra solicitud rotó la misma sesión un instante antes; se vuelve a leer y
    // se aplica la tolerancia de D-202.
    const emitida =
      (await this.intentarRenovar(hashToken, ahora)) ??
      (await this.intentarRenovar(hashToken, ahora));
    if (emitida === null) {
      throw new TokenRenovacionInvalidoError();
    }
    return emitida;
  }

  /** Devuelve `null` si otra solicitud rotó la sesión entre la lectura y la escritura. */
  private async intentarRenovar(
    hashToken: string,
    ahora: Date,
  ): Promise<SesionEmitida | null> {
    const presentada = await this.sesiones.buscarPorHashToken(hashToken);
    if (presentada === null) {
      throw new TokenRenovacionInvalidoError();
    }
    const actual = await this.sesionPorRotar(presentada, ahora);

    const usuario = await this.usuarios.buscarPorId(actual.idUsuario);
    if (
      usuario === null ||
      !usuario.activo ||
      !rolPermitidoEnCanal(usuario.rol, actual.canal)
    ) {
      throw new TokenRenovacionInvalidoError();
    }

    const nuevoToken = this.generadorToken.generar();
    const siguiente = actual.rotar({
      id: this.generadorId.generar(),
      hashToken: this.generadorToken.calcularHash(nuevoToken),
      ahora,
      vidaDias: this.configuracion.vidaRenovacionDias,
    });
    if (!(await this.sesiones.guardarRotacion(actual, siguiente))) {
      return null;
    }

    const acceso = await this.emisorAcceso.emitir(
      { idUsuario: usuario.id, rol: usuario.rol, familia: siguiente.familia },
      ahora,
    );
    return componerSesionEmitida(acceso, nuevoToken, siguiente, usuario);
  }

  /**
   * La sesión que se debe rotar: la presentada si está vigente, o su reemplazo sin usar si se
   * rotó hace poco (D-202). Si no, rechaza y, ante una reutilización, revoca la familia (D-09).
   */
  private async sesionPorRotar(
    presentada: Sesion,
    ahora: Date,
  ): Promise<Sesion> {
    if (presentada.estadoEn(ahora) === 'VIGENTE') {
      return presentada;
    }
    if (presentada.fueRotadaHacePoco(ahora)) {
      const reemplazo = await this.sesiones.buscarReemplazo(presentada);
      if (reemplazo?.estadoEn(ahora) === 'VIGENTE') {
        return reemplazo;
      }
    }
    if (presentada.fueRotada()) {
      await this.revocarPorReutilizacion(presentada, ahora);
    }
    throw new TokenRenovacionInvalidoError();
  }

  private async revocarPorReutilizacion(
    sesion: Sesion,
    ahora: Date,
  ): Promise<void> {
    // Decisión del usuario (1.5): la revocación se confirma SIEMPRE, aunque
    // la bitácora falle. El registro va después, fuera de la transacción y
    // sin interrumpir: la respuesta sigue siendo 401 TOKEN_INVALIDO. Si la
    // familia ya estaba revocada (el mismo token viejo presentado otra vez),
    // no cambia nada y no se registra de nuevo.
    const revocadas = await this.sesiones.revocarFamilia(
      sesion.familia,
      'REUTILIZACION',
      ahora,
    );
    if (revocadas > 0) {
      await this.auditoria.registrarSinInterrumpir({
        accion: 'SESION_REUTILIZACION_DETECTADA',
        idUsuario: sesion.idUsuario,
        entidad: 'SESION',
        idEntidad: sesion.id,
        detalle: { familiaRevocada: true },
      });
    }
  }
}
