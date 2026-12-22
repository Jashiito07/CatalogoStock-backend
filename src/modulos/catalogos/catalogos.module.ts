import { CatalogosServicio } from './aplicacion/catalogos.servicio.js';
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
import { almacenR2Desde } from '../../configuracion/almacenamiento.js';
import { type VariablesEntorno } from '../../configuracion/variables-entorno.js';
import {
  AuditoriaModule,
  SERVICIO_AUDITORIA,
  type ServicioAuditoria,
} from '../auditoria/index.js';
import { MarcasModule, MarcasServicio } from '../marcas/index.js';
import { FotosServicio, ProductosModule } from '../productos/index.js';
import { FotosCodigosCasoUso } from './aplicacion/casos-uso/fotos-codigos.caso-uso.js';
import { FOTOS_CODIGOS, type FotosCodigos } from './aplicacion/puertos/fotos-codigos.puerto.js';
import { BuscarCodigoCatalogoCasoUso } from './aplicacion/casos-uso/buscar-codigo-catalogo.caso-uso.js';
import { AjustarZonasCatalogoCasoUso } from './aplicacion/casos-uso/ajustar-zonas-catalogo.caso-uso.js';
import { CorregirCodigoCatalogoCasoUso } from './aplicacion/casos-uso/corregir-codigo-catalogo.caso-uso.js';
import { EliminarCatalogoCasoUso } from './aplicacion/casos-uso/eliminar-catalogo.caso-uso.js';
import { LeerCodigosCatalogoCasoUso } from './aplicacion/casos-uso/leer-codigos-catalogo.caso-uso.js';
import { ListarCatalogosCasoUso } from './aplicacion/casos-uso/listar-catalogos.caso-uso.js';
import { ListarCodigosCatalogoCasoUso } from './aplicacion/casos-uso/listar-codigos-catalogo.caso-uso.js';
import { ObtenerArchivoCatalogoCasoUso } from './aplicacion/casos-uso/obtener-archivo-catalogo.caso-uso.js';
import {
  GenerarPaginasCatalogoCasoUso,
  ObtenerPaginaCatalogoCasoUso,
} from './aplicacion/casos-uso/paginas-catalogo.caso-uso.js';
import {
  RENDERIZADOR_PAGINAS,
  type RenderizadorPaginas,
} from './aplicacion/puertos/renderizador-paginas.puerto.js';
import { RenderizadorPaginasPdfjs } from './infraestructura/pdf/renderizador-paginas.pdfjs.js';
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
  CODIGO_CATALOGO_REPOSITORIO,
  type CodigoCatalogoRepositorio,
} from './aplicacion/puertos/codigo-catalogo.repositorio.js';
import {
  DIRECTORIO_MARCAS_CATALOGOS,
  type DirectorioMarcasCatalogos,
} from './aplicacion/puertos/directorio-marcas.puerto.js';
import {
  REPLICA_CATALOGOS,
  type ReplicaCatalogos,
  SIN_REPLICA,
} from './aplicacion/puertos/replica-catalogos.puerto.js';
import { RecibirReplicaCasoUso } from './aplicacion/casos-uso/recibir-replica.caso-uso.js';
import { ReplicaCatalogosHttp } from './infraestructura/replica/replica-catalogos.http.js';
import { ReplicaController } from './presentacion/http/replica.controller.js';
import { LECTOR_PDF, type LectorPdf } from './aplicacion/puertos/lector-pdf.puerto.js';
import {
  PLANIFICADOR_LECTURAS,
  type PlanificadorLecturas,
} from './aplicacion/puertos/planificador-lecturas.puerto.js';
import { AlmacenCatalogosDisco } from './infraestructura/almacenamiento/almacen-catalogos.disco.js';
import { AlmacenCatalogosR2 } from './infraestructura/almacenamiento/almacen-catalogos.r2.js';
import { DirectorioMarcasModuloMarcas } from './infraestructura/marcas/directorio-marcas.modulo-marcas.js';
import { PlanificadorLecturasEnMemoria } from './infraestructura/lectura/planificador-lecturas.en-memoria.js';
import { LectorPdfPdfjs } from './infraestructura/pdf/lector-pdf.pdfjs.js';
import { CatalogoOrmEntity } from './infraestructura/persistencia/catalogo.orm-entity.js';
import { CatalogoRepositorioTypeorm } from './infraestructura/persistencia/catalogo.repositorio.typeorm.js';
import { CodigoCatalogoOrmEntity } from './infraestructura/persistencia/codigo-catalogo.orm-entity.js';
import { CodigoCatalogoRepositorioTypeorm } from './infraestructura/persistencia/codigo-catalogo.repositorio.typeorm.js';
import { CatalogosController } from './presentacion/http/catalogos.controller.js';

/**
 * Módulo de catálogos en PDF (RF-CAT-01, D-65; contrato `catalogos`). Usa
 * `MarcasServicio` (nunca la tabla `marcas`). Guarda y entrega el PDF y, en
 * segundo plano, lee su texto para el índice de códigos del pedido por
 * encargo (D-91).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([CatalogoOrmEntity, CodigoCatalogoOrmEntity]),
    AuditoriaModule,
    MarcasModule,
    ProductosModule,
  ],
  controllers: [ReplicaController, CatalogosController],
  // F6: los pedidos verifican los códigos por encargo con este servicio (D-114).
  exports: [CatalogosServicio],
  providers: [
    {
      provide: CatalogosServicio,
      inject: [CATALOGO_REPOSITORIO, CODIGO_CATALOGO_REPOSITORIO, DIRECTORIO_MARCAS_CATALOGOS],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
      ) => new CatalogosServicio(catalogos, codigos, marcas),
    },
    { provide: CATALOGO_REPOSITORIO, useClass: CatalogoRepositorioTypeorm },
    {
      provide: CODIGO_CATALOGO_REPOSITORIO,
      useClass: CodigoCatalogoRepositorioTypeorm,
    },
    { provide: LECTOR_PDF, useFactory: () => new LectorPdfPdfjs() },
    // D-119: páginas del PDF como imágenes para la revista.
    { provide: RENDERIZADOR_PAGINAS, useFactory: () => new RenderizadorPaginasPdfjs() },
    {
      provide: GenerarPaginasCatalogoCasoUso,
      inject: [CATALOGO_REPOSITORIO, ALMACEN_CATALOGOS, RENDERIZADOR_PAGINAS, CODIGO_CATALOGO_REPOSITORIO, LECTOR_PDF],
      useFactory: (
        catalogos: CatalogoRepositorio,
        almacen: AlmacenCatalogos,
        renderizador: RenderizadorPaginas,
        codigos: CodigoCatalogoRepositorio,
        lector: LectorPdf,
      ) => new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador, codigos, lector),
    },
    {
      provide: ObtenerPaginaCatalogoCasoUso,
      inject: [CATALOGO_REPOSITORIO, DIRECTORIO_MARCAS_CATALOGOS, ALMACEN_CATALOGOS],
      useFactory: (catalogos: CatalogoRepositorio, marcas: DirectorioMarcasCatalogos, almacen: AlmacenCatalogos) =>
        new ObtenerPaginaCatalogoCasoUso(catalogos, marcas, almacen),
    },
    {
      provide: LeerCodigosCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        CODIGO_CATALOGO_REPOSITORIO,
        ALMACEN_CATALOGOS,
        LECTOR_PDF,
        GENERADOR_ID,
        UNIDAD_DE_TRABAJO,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        almacen: AlmacenCatalogos,
        lector: LectorPdf,
        generadorId: GeneradorId,
        unidadTrabajo: UnidadDeTrabajo,
      ) =>
        new LeerCodigosCatalogoCasoUso(
          catalogos,
          codigos,
          almacen,
          lector,
          generadorId,
          unidadTrabajo,
        ),
    },
    PlanificadorLecturasEnMemoria,
    { provide: PLANIFICADOR_LECTURAS, useExisting: PlanificadorLecturasEnMemoria },
    {
      provide: ListarCodigosCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        CODIGO_CATALOGO_REPOSITORIO,
        DIRECTORIO_MARCAS_CATALOGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
      ) => new ListarCodigosCatalogoCasoUso(catalogos, codigos, marcas),
    },
    {
      provide: BuscarCodigoCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        CODIGO_CATALOGO_REPOSITORIO,
        DIRECTORIO_MARCAS_CATALOGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
      ) => new BuscarCodigoCatalogoCasoUso(catalogos, codigos, marcas),
    },
    {
      // D-174: solo en Pruebas (REPLICA_DESTINO) se envían los ajustes a producción.
      provide: REPLICA_CATALOGOS,
      inject: [ConfigService, CATALOGO_REPOSITORIO, CODIGO_CATALOGO_REPOSITORIO, FOTOS_CODIGOS],
      useFactory: (
        configuracion: ConfigService<VariablesEntorno, true>,
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        fotos: FotosCodigos,
      ): ReplicaCatalogos => {
        const destino = configuracion.get('REPLICA_DESTINO', { infer: true });
        const clave = configuracion.get('REPLICA_CLAVE', { infer: true });
        return destino === undefined || clave === undefined
          ? SIN_REPLICA
          : new ReplicaCatalogosHttp(destino, clave, catalogos, codigos, fetch, fotos);
      },
    },
    // D-187: las fotos de los códigos usan el almacén y las reglas del módulo de productos.
    { provide: FOTOS_CODIGOS, useExisting: FotosServicio },
    {
      provide: FotosCodigosCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        CODIGO_CATALOGO_REPOSITORIO,
        FOTOS_CODIGOS,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        REPLICA_CATALOGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        fotos: FotosCodigos,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        replica: ReplicaCatalogos,
      ) => new FotosCodigosCasoUso(catalogos, codigos, fotos, unidadTrabajo, auditoria, replica),
    },
    {
      provide: RecibirReplicaCasoUso,
      inject: [CATALOGO_REPOSITORIO, CODIGO_CATALOGO_REPOSITORIO, UNIDAD_DE_TRABAJO, SERVICIO_AUDITORIA],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) => new RecibirReplicaCasoUso(catalogos, codigos, unidadTrabajo, auditoria),
    },
    {
      // D-119, parte F: mover o quitar botones «Pedir» de la revista.
      provide: AjustarZonasCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        CODIGO_CATALOGO_REPOSITORIO,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        REPLICA_CATALOGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        replica: ReplicaCatalogos,
      ) => new AjustarZonasCatalogoCasoUso(catalogos, codigos, unidadTrabajo, auditoria, replica),
    },
    {
      provide: CorregirCodigoCatalogoCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        CODIGO_CATALOGO_REPOSITORIO,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        REPLICA_CATALOGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        codigos: CodigoCatalogoRepositorio,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        replica: ReplicaCatalogos,
      ) =>
        new CorregirCodigoCatalogoCasoUso(catalogos, codigos, unidadTrabajo, auditoria, replica),
    },
    {
      // D-65 / D-46: carpeta del servidor fuera de Git (RUTA_ALMACENAMIENTO).
      provide: ALMACEN_CATALOGOS,
      inject: [ConfigService],
      useFactory: (configuracion: ConfigService<VariablesEntorno, true>) => {
        // D-150: en producción, bucket privado de R2; si no, la carpeta del servidor.
        const r2 = almacenR2Desde(configuracion);
        return r2 === null
          ? new AlmacenCatalogosDisco(configuracion.get('RUTA_ALMACENAMIENTO', { infer: true }))
          : new AlmacenCatalogosR2(r2);
      },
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
        PLANIFICADOR_LECTURAS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
        almacen: AlmacenCatalogos,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        planificador: PlanificadorLecturas,
      ) =>
        new PublicarCatalogoCasoUso(
          catalogos,
          marcas,
          almacen,
          generadorId,
          reloj,
          unidadTrabajo,
          auditoria,
          planificador,
        ),
    },
    {
      provide: ListarCatalogosCasoUso,
      inject: [
        CATALOGO_REPOSITORIO,
        DIRECTORIO_MARCAS_CATALOGOS,
        CODIGO_CATALOGO_REPOSITORIO,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        marcas: DirectorioMarcasCatalogos,
        codigos: CodigoCatalogoRepositorio,
      ) => new ListarCatalogosCasoUso(catalogos, marcas, codigos),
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
        CODIGO_CATALOGO_REPOSITORIO,
        FOTOS_CODIGOS,
      ],
      useFactory: (
        catalogos: CatalogoRepositorio,
        almacen: AlmacenCatalogos,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        codigos: CodigoCatalogoRepositorio,
        fotos: FotosCodigos,
      ) =>
        new EliminarCatalogoCasoUso(catalogos, almacen, unidadTrabajo, auditoria, codigos, fotos),
    },
  ],
})
export class CatalogosModule {}
