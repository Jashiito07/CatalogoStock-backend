import { Body, Controller, Get, Patch } from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import { type ActorAutenticado, Roles, UsuarioActual } from '../../../usuarios/index.js';
import { FidelidadCasoUso, type VistaFidelidad } from '../../aplicacion/casos-uso/fidelidad.caso-uso.js';
import { MENSAJE_ACTIVO } from '../../dominio/fidelidad.js';

export class CambiarProgramaDto {
  @IsBoolean({ message: MENSAJE_ACTIVO })
  activo: boolean;
}

/** Programa de fidelidad (FID; contrato fidelidad.md). */
@Controller('fidelidad')
export class FidelidadController {
  constructor(private readonly fidelidad: FidelidadCasoUso) {}

  /** GET /api/v1/fidelidad — el álbum del Cliente (D-101). */
  @Get()
  @Roles('CLIENTE')
  consultar(@UsuarioActual() actor: ActorAutenticado): Promise<VistaFidelidad> {
    return this.fidelidad.consultar(actor.id);
  }

  /** GET /api/v1/fidelidad/programa — solo el Vendedor (D-102). */
  @Get('programa')
  @Roles('VENDEDOR')
  async programa(@UsuarioActual() actor: ActorAutenticado): Promise<{ activo: boolean }> {
    return { activo: await this.fidelidad.programaActivo(actor.id) };
  }

  /** PATCH /api/v1/fidelidad/programa — enciende o apaga el programa (D-102, D-128). */
  @Patch('programa')
  @Roles('VENDEDOR')
  async cambiarPrograma(
    @UsuarioActual() actor: ActorAutenticado,
    @Body() cuerpo: CambiarProgramaDto,
  ): Promise<{ activo: boolean }> {
    return { activo: await this.fidelidad.cambiarPrograma(actor.id, cuerpo.activo) };
  }
}
