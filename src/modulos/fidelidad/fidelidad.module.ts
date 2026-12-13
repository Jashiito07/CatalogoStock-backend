import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GENERADOR_ID, type GeneradorId } from '../../compartido/aplicacion/generador-id.puerto.js';
import { RELOJ, type Reloj } from '../../compartido/aplicacion/reloj.puerto.js';
import { UNIDAD_DE_TRABAJO, type UnidadDeTrabajo } from '../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { GeneradorIdUuid } from '../../compartido/infraestructura/generador-id-uuid.js';
import { RelojSistema } from '../../compartido/infraestructura/reloj-sistema.js';
import { UnidadDeTrabajoTypeorm } from '../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import { AuditoriaModule, SERVICIO_AUDITORIA, type ServicioAuditoria } from '../auditoria/index.js';
import { ConsultarVendedorTiendaCasoUso, UsuariosModule } from '../usuarios/index.js';
import { FidelidadCasoUso } from './aplicacion/casos-uso/fidelidad.caso-uso.js';
import { FidelidadServicio } from './aplicacion/fidelidad.servicio.js';
import {
  FIDELIDAD_REPOSITORIO,
  type FidelidadRepositorio,
  TIENDA_PARA_FIDELIDAD,
  type TiendaParaFidelidad,
} from './aplicacion/puertos/fidelidad.puertos.js';
import {
  FichaFidelidadOrmEntity,
  PremioFidelidadOrmEntity,
  ProgramaFidelidadOrmEntity,
} from './infraestructura/persistencia/fidelidad.orm-entity.js';
import { FidelidadRepositorioTypeorm } from './infraestructura/persistencia/fidelidad.repositorio.typeorm.js';
import { FidelidadController } from './presentacion/http/fidelidad.controller.js';

/**
 * Programa de fidelidad (FID). Exporta `FidelidadServicio` para el módulo `pedidos`; no lee las
 * tablas de otros módulos (el Vendedor de la tienda llega por el servicio de usuarios).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ProgramaFidelidadOrmEntity, PremioFidelidadOrmEntity, FichaFidelidadOrmEntity]),
    AuditoriaModule,
    UsuariosModule,
  ],
  controllers: [FidelidadController],
  exports: [FidelidadServicio],
  providers: [
    { provide: FIDELIDAD_REPOSITORIO, useClass: FidelidadRepositorioTypeorm },
    { provide: TIENDA_PARA_FIDELIDAD, useExisting: ConsultarVendedorTiendaCasoUso },
    { provide: GENERADOR_ID, useClass: GeneradorIdUuid },
    { provide: RELOJ, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: UnidadDeTrabajoTypeorm },
    {
      provide: FidelidadServicio,
      inject: [FIDELIDAD_REPOSITORIO, GENERADOR_ID],
      useFactory: (repositorio: FidelidadRepositorio, generadorId: GeneradorId) =>
        new FidelidadServicio(repositorio, generadorId),
    },
    {
      provide: FidelidadCasoUso,
      inject: [FIDELIDAD_REPOSITORIO, TIENDA_PARA_FIDELIDAD, RELOJ, UNIDAD_DE_TRABAJO, SERVICIO_AUDITORIA],
      useFactory: (
        repositorio: FidelidadRepositorio,
        tienda: TiendaParaFidelidad,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) => new FidelidadCasoUso(repositorio, tienda, reloj, unidadTrabajo, auditoria),
    },
  ],
})
export class FidelidadModule {}
