import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { Allow } from 'class-validator';
import { type ActorAutenticado, Roles, UsuarioActual } from '../../../usuarios/index.js';
import { InformeVentasCasoUso, type InformeVentas } from '../../aplicacion/casos-uso/informe-ventas.caso-uso.js';
import type { ResumenVentas } from '../../dominio/ventas.js';

export class InformeVentasDto {
  /** «2026-12»; lo valida el dominio. Sin dato, el mes actual. */
  @Allow()
  mes?: unknown;
}

function aResumen(v: ResumenVentas) {
  return {
    pedidos: v.pedidos,
    unidades: v.unidades,
    productos: v.productos.aTexto(),
    premios: v.premios.aTexto(),
    ventas: v.ventas.aTexto(),
    delivery: v.delivery.aTexto(),
  };
}

export function aRespuestaInforme({ ventas, marcas, ...informe }: InformeVentas) {
  const marca = (id: string | null): string | null => (id === null ? null : (marcas.get(id) ?? null));
  return {
    mes: informe.mes.aTexto(),
    enCurso: informe.enCurso,
    primerMes: informe.primerMes.aTexto(),
    mesActual: informe.mesActual.aTexto(),
    resumen: aResumen(ventas),
    anterior: { mes: informe.mesAnterior.aTexto(), ...aResumen(informe.anterior) },
    productos: ventas.detalle.map((p) => ({
      nombre: p.nombre,
      codigos: p.codigos,
      marca: marca(p.marcaId),
      unidades: p.unidades,
      importe: p.importe.aTexto(),
    })),
    marcas: ventas.marcas.map((m) => ({ marca: marca(m.marcaId), unidades: m.unidades, importe: m.importe.aTexto() })),
    cobrado: { transferencia: informe.cobrado.transferencia.aTexto(), efectivo: informe.cobrado.efectivo.aTexto() },
    entregas: ventas.entregas,
  };
}

/** D-200 (contrato informes.md): solo del Vendedor y solo sus ventas. */
@Controller('informes')
@Roles('VENDEDOR')
export class InformesController {
  constructor(@Inject(InformeVentasCasoUso) private readonly informeVentas: InformeVentasCasoUso) {}

  @Get('ventas')
  @Header('Cache-Control', 'no-store')
  async ventas(@UsuarioActual() actor: ActorAutenticado, @Query() consulta: InformeVentasDto) {
    return aRespuestaInforme(await this.informeVentas.ejecutar(actor.id, consulta.mes));
  }
}
