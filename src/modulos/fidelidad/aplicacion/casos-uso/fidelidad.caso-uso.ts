import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  type EstadoPremio,
  FICHAS_POR_PREMIO,
  TiendaSinVendedorError,
  validarActivo,
} from '../../dominio/fidelidad.js';
import type { FidelidadRepositorio, TiendaParaFidelidad } from '../puertos/fidelidad.puertos.js';

export interface VistaFidelidad {
  readonly activo: boolean;
  readonly fichasPorPremio: number;
  /** Fichas del álbum actual o, con un premio sin usar, del siguiente (0 a 5, D-127). */
  readonly fichas: number;
  readonly premio: { readonly estado: Exclude<EstadoPremio, 'USADO'>; readonly pedidoId: string | null } | null;
}

/** `GET /fidelidad` (Cliente) y `GET`/`PATCH /fidelidad/programa` (Vendedor). Contrato fidelidad.md. */
export class FidelidadCasoUso {
  constructor(
    private readonly repositorio: FidelidadRepositorio,
    private readonly tienda: TiendaParaFidelidad,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  /** D-101: el álbum del Cliente con el Vendedor de la tienda. */
  async consultar(idCliente: string): Promise<VistaFidelidad> {
    const idVendedor = await this.tienda.idVendedor();
    if (idVendedor === null) {
      throw new TiendaSinVendedorError();
    }
    // `premioPendiente` bloquea la fila: necesita una transacción (se lee todo junto y en orden).
    const { activo, fichas, premio } = await this.unidadTrabajo.ejecutar(async () => ({
      activo: await this.repositorio.programaActivo(idVendedor),
      fichas: await this.repositorio.contarFichasLibres(idCliente, idVendedor),
      premio: await this.repositorio.premioPendiente(idCliente, idVendedor),
    }));
    return {
      activo,
      fichasPorPremio: FICHAS_POR_PREMIO,
      fichas: Math.min(fichas, FICHAS_POR_PREMIO),
      premio:
        premio === null || premio.estado === 'USADO'
          ? null
          : { estado: premio.estado, pedidoId: premio.idPedido },
    };
  }

  programaActivo(idVendedor: string): Promise<boolean> {
    return this.repositorio.programaActivo(idVendedor);
  }

  /** D-102: el Vendedor enciende o apaga el programa; queda en la bitácora. */
  async cambiarPrograma(idVendedor: string, activoEntrada: unknown): Promise<boolean> {
    const activo = validarActivo(activoEntrada);
    return this.unidadTrabajo.ejecutar(async () => {
      await this.repositorio.guardarPrograma(idVendedor, activo, this.reloj.ahora());
      await this.auditoria.registrar({
        accion: 'PROGRAMA_FIDELIDAD_CAMBIADO',
        idUsuario: idVendedor,
        entidad: 'USUARIO',
        idEntidad: idVendedor,
        detalle: { activo },
      });
      return activo;
    });
  }
}
