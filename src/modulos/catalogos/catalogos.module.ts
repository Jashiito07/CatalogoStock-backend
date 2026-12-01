import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  GENERADOR_ID,
  type GeneradorId,
} from '../../compartido/aplicacion/generador-id.puerto.js';
import { RELOJ, type Reloj } from '../../compartido/aplicacion/reloj.puerto.js';
import {
  UNIDAD_DE_TRABAJO,
  type UnidadDeTrabajo,
} from '../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { GeneradorIdUuid } from '../../compartido/infraestructura/generador-id-uuid.js';
import { RelojSistema } from '../../compartido/infraestructura/reloj-sistema.js';
import { UnidadDeTrabajoTypeorm } from '../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import { type VariablesEntorno } from '../../configuracion/variables-entorno.js';
import {
  AuditoriaModule,
  SERVICIO_AUDITORIA,
  type ServicioAuditoria,
} from '../auditoria/index.js';
import { MarcasModule, MarcasServicio } from '../marcas/index.js';
import { EliminarCatalogoCasoUso } from './aplicacion/casos-uso/eliminar-catalogo.caso-uso.js';
import { ListarCatalogosCasoUso } from './aplicacion/casos-uso/listar-catalogos.caso-uso.js';
import { ObtenerArchivoCatalogoCasoUso } from './aplicacion/casos-uso/obtener-archivo-catalogo.caso-uso.js';
import { PublicarCatalogoCasoUso } from './aplicacion/casos-uso/publicar-catalogo.caso-uso.js';
import {
  ALMACEN_CATALOGOS,
  type AlmacenCatalogos,
} from './aplicacion/puertos/almacen-catalogos.puerto.js';
import {
  CATALOGO_REPOSITORIO,
  type CatalogoRepositorio,
} from './aplicacion/puertos/catalogo.repositorio.js';
import {
  DIRECTORIO_MARCAS_CATALOGOS,
  type DirectorioMarcasCatalogos,
} from './aplicacion/puertos/directorio-marcas.puerto.js';
import { AlmacenCatalogosDisco } from './infraestructura/almacenamiento/almacen-catalogos.disco.js';
import { DirectorioMarcasModuloMarcas } from './infraestructura/marcas/directorio-marcas.modulo-marcas.js';
import { CatalogoOrmEntity } from './infraestructura/persistencia/catalogo.orm-entity.js';
import { CatalogoRepositorioTypeorm } from './infraestructura/persistencia/catalogo.repositorio.typeorm.js';
import { CatalogosController } from './presentacion/http/catalogos.controller.js';

/**
 * Módulo de catálogos en PDF (RF-CAT-01, D-65; contrato `catalogos`). Usa
 * `MarcasServicio` (nunca la tabla `marcas`). El PDF no se analiza: solo se
 * guarda y se descarga.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([CatalogoOrmEntity]),
    AuditoriaModule,
    MarcasModule,
  ],
  controllers: [CatalogosController],
  providers: [
    { provide: CATALOGO_REPOSITORIO, useClass: CatalogoRepositorioTypeorm },
    {
      // D-65 / D-46: carpeta del servidor fuera de Git (RUTA_ALMACENAMIENTO).
      provide: ALMACEN_CATALOGOS,
      inject: [ConfigService],
      useFactory: (configuracion: ConfigService<VariablesEntorno, true>) =>
        new AlmacenCatalogosDisco(
          configuracion.get('RUTA_ALMACENAMIENTO', { infer: true }),
        ),
    },
    { provide: GENERADOR_ID, useClass: GeneradorIdUuid },
    { provide: RELOJ, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: UnidadDeTrabajoTypeorm },
    {
      provide: DIRECTORIO_MARCAS_CATALOGOS,
      inject: [MarcasServicio],
      useFactory: (marcas: MarcasServicio) =>
        new DirectorioMarcasModuloMarcas(marcas),
    },
    {
      provide: PublicarCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        DIRECTORIO_MARCAS_CATALOGOS,
        ALMACEN_CATALOGOS,
        GENERADOR_ID,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
        almacen: AlmacenCatalogos,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) =>
        new PublicarCatalogoCasoUso(
          catalogos,
          marcas,
          almacen,
          generadorId,
          reloj,
          unidadTrabajo,
          auditoria,
        ),
    },
    {
      provide: ListarCatalogosCasoUso,
      inject: [CATALOGO_REPOSITORIO, DIRECTORIO_MARCAS_CATALOGOS],
      useFactory: (
        catalogos: CatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
      ) => new ListarCatalogosCasoUso(catalogos, marcas),
    },
    {
      provide: ObtenerArchivoCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        DIRECTORIO_MARCAS_CATALOGOS,
        ALMACEN_CATALOGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
        almacen: AlmacenCatalogos,
      ) => new ObtenerArchivoCatalogoCasoUso(catalogos, marcas, almacen),
    },
    {
      provide: EliminarCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        ALMACEN_CATALOGOS,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        almacen: AlmacenCatalogos,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) =>
        new EliminarCatalogoCasoUso(catalogos, almacen, unidadTrabajo, auditoria),
    },
  ],
})
export class CatalogosModule {}
