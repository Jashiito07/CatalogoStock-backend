import type { Pagina } from '../../../../compartido/dominio/paginacion.js';
import type {
  ResultadoListarInventario,
  ResumenInventario,
} from '../../aplicacion/casos-uso/listar-inventario.caso-uso.js';
import type { VistaMovimiento } from '../../aplicacion/casos-uso/listar-movimientos.caso-uso.js';
import type { VistaExistencia } from '../../aplicacion/vista-existencia.js';

/** Existencia del contrato de inventario. */
export interface RespuestaExistencia {
  producto: {
    id: string;
    codigo: string | null;
    nombre: string;
    marca: { id: string; nombre: string; color: string };
  };
  /** `null`: «sin registrar» (D-74). */
  cantidad: number | null;
  pendienteReposicion: boolean;
  fechaReposicion: string | null;
  disponibilidad: string;
  automatica: boolean;
  actualizadoEn: string | null;
}

export interface RespuestaListaInventario {
  elementos: RespuestaExistencia[];
  pagina: number;
  tamanio: number;
  total: number;
  resumen: ResumenInventario;
}

/** Movimiento del contrato de inventario (CA-08). */
export interface RespuestaMovimiento {
  id: string;
  cantidadAnterior: number | null;
  cantidadNueva: number;
  motivo: string;
  nota: string | null;
  usuario: { id: string; nombre: string };
  creadoEn: string;
}

export interface RespuestaListaMovimientos {
  elementos: RespuestaMovimiento[];
  pagina: number;
  tamanio: number;
  total: number;
}

export function aRespuestaExistencia(
  vista: VistaExistencia,
): RespuestaExistencia {
  const { producto, marca, existencia } = vista;
  return {
    producto: {
      id: producto.id,
      codigo: producto.codigo,
      nombre: producto.nombre,
      marca: { id: marca.id, nombre: marca.nombre, color: marca.color },
    },
    cantidad: existencia?.cantidad ?? null,
    pendienteReposicion: existencia?.pendienteReposicion ?? false,
    fechaReposicion: existencia?.fechaReposicion ?? null,
    disponibilidad: producto.disponibilidad,
    automatica: producto.disponibilidadAutomatica,
    actualizadoEn: existencia?.actualizadoEn.toISOString() ?? null,
  };
}

export function aRespuestaListaInventario(
  resultado: ResultadoListarInventario,
): RespuestaListaInventario {
  return {
    elementos: resultado.pagina.elementos.map(aRespuestaExistencia),
    pagina: resultado.pagina.pagina,
    tamanio: resultado.pagina.tamanio,
    total: resultado.pagina.total,
    resumen: resultado.resumen,
  };
}

export function aRespuestaListaMovimientos(
  pagina: Pagina<VistaMovimiento>,
): RespuestaListaMovimientos {
  return {
    elementos: pagina.elementos.map(({ movimiento, usuario }) => ({
      id: movimiento.id,
      cantidadAnterior: movimiento.cantidadAnterior,
      cantidadNueva: movimiento.cantidadNueva,
      motivo: movimiento.motivo,
      nota: movimiento.nota,
      usuario,
      creadoEn: movimiento.creadoEn.toISOString(),
    })),
    pagina: pagina.pagina,
    tamanio: pagina.tamanio,
    total: pagina.total,
  };
}
