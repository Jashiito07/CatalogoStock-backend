import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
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
import type { VariablesEntorno } from '../../configuracion/variables-entorno.js';
import {
  AuditoriaModule,
  SERVICIO_AUDITORIA,
  type ServicioAuditoria,
} from '../auditoria/index.js';
import { MarcasModule, MarcasServicio } from '../marcas/index.js';
import { ProductosModule, ProductosServicio } from '../productos/index.js';
import { AsignadorFotos } from './aplicacion/asignador-fotos.js';
import { CalculadorTotalesImportacion } from './aplicacion/calculador-totales.js';
import { AprobarBorradoresCasoUso } from './aplicacion/casos-uso/aprobar-borradores.caso-uso.js';
import { AsignarFotosCasoUso } from './aplicacion/casos-uso/asignar-fotos.caso-uso.js';
import { CrearImportacionCasoUso } from './aplicacion/casos-uso/crear-importacion.caso-uso.js';
import { DescartarBorradoresCasoUso } from './aplicacion/casos-uso/descartar-borradores.caso-uso.js';
import { EditarBorradorCasoUso } from './aplicacion/casos-uso/editar-borrador.caso-uso.js';
import { EliminarImportacionCasoUso } from './aplicacion/casos-uso/eliminar-importacion.caso-uso.js';
import { EliminarImportacionesVencidasCasoUso } from './aplicacion/casos-uso/eliminar-importaciones-vencidas.caso-uso.js';
import { ListarAusentesCasoUso } from './aplicacion/casos-uso/listar-ausentes.caso-uso.js';
import { ListarBorradoresCasoUso } from './aplicacion/casos-uso/listar-borradores.caso-uso.js';
import { ListarImportacionesCasoUso } from './aplicacion/casos-uso/listar-importaciones.caso-uso.js';
import { ObtenerFotoPropuestaCasoUso } from './aplicacion/casos-uso/obtener-foto-propuesta.caso-uso.js';
import { ObtenerImportacionCasoUso } from './aplicacion/casos-uso/obtener-importacion.caso-uso.js';
import { RecortarFotosCasoUso } from './aplicacion/casos-uso/recortar-fotos.caso-uso.js';
import { ProcesadorFotosImportacion } from './aplicacion/procesador-fotos.js';
import {
  ALMACEN_FOTOS_IMPORTACION,
  type AlmacenFotosImportacion,
} from './aplicacion/puertos/almacen-fotos.puerto.js';
import {
  BORRADOR_REPOSITORIO,
  type BorradorRepositorio,
} from './aplicacion/puertos/borrador.repositorio.js';
import {
  CALCULADOR_HUELLA,
  type CalculadorHuella,
} from './aplicacion/puertos/calculador-huella.puerto.js';
import {
  CREADOR_PRODUCTOS,
  type CreadorProductos,
} from './aplicacion/puertos/creador-productos.puerto.js';
import {
  DIRECTORIO_MARCAS,
  type DirectorioMarcas,
} from './aplicacion/puertos/directorio-marcas.puerto.js';
import {
  EXTRACTOR_FOTOS_PDF,
  type ExtractorFotosPdf,
} from './aplicacion/puertos/extractor-fotos.puerto.js';
import {
  FOTOS_PRODUCTOS,
  type FotosProductos,
} from './aplicacion/puertos/fotos-productos.puerto.js';
import {
  IMPORTACION_REPOSITORIO,
  type ImportacionRepositorio,
} from './aplicacion/puertos/importacion.repositorio.js';
import {
  LECTOR_PDF,
  type LectorPdf,
} from './aplicacion/puertos/lector-pdf.puerto.js';
import {
  PRODUCTOS_EXISTENTES,
  type ProductosExistentes,
} from './aplicacion/puertos/productos-existentes.puerto.js';
import {
  REGISTRO_TECNICO_IMPORTACION,
  type RegistroTecnico,
} from './aplicacion/puertos/registro-tecnico.puerto.js';
import { AlmacenFotosImportacionDisco } from './infraestructura/almacenamiento/almacen-fotos.disco.js';
import { CalculadorHuellaSha256 } from './infraestructura/archivo/calculador-huella.sha256.js';
import { DirectorioMarcasModuloMarcas } from './infraestructura/marcas/directorio-marcas.modulo-marcas.js';
import { ExtractorFotosPdfjs } from './infraestructura/pdf/extractor-fotos.pdfjs.js';
import { LectorPdfPdfjs } from './infraestructura/pdf/lector-pdf.pdfjs.js';
import { BorradorOrmEntity } from './infraestructura/persistencia/borrador.orm-entity.js';
import { BorradorRepositorioTypeorm } from './infraestructura/persistencia/borrador.repositorio.typeorm.js';
import { ImportacionOrmEntity } from './infraestructura/persistencia/importacion.orm-entity.js';
import { ImportacionRepositorioTypeorm } from './infraestructura/persistencia/importacion.repositorio.typeorm.js';
import { CicloFotosImportacion } from './infraestructura/planificador/ciclo-fotos.js';
import { PlanificadorRetencionImportaciones } from './infraestructura/planificador/planificador-retencion.js';
import { CreadorProductosModuloProductos } from './infraestructura/productos/creador-productos.modulo-productos.js';
import { FotosProductosModuloProductos } from './infraestructura/productos/fotos-productos.modulo-productos.js';
import { ProductosExistentesModuloProductos } from './infraestructura/productos/productos-existentes.modulo-productos.js';
import { RegistroTecnicoNest } from './infraestructura/registro/registro-tecnico.nest.js';
import { FotosImportacionController } from './presentacion/http/fotos-importacion.controller.js';
import { ImportacionesController } from './presentacion/http/importaciones.controller.js';

/**
 * Módulo de importación asistida del catálogo en PDF (RF-PRO-01, RF-PRO-02,
 * D-49, D-55, D-57; subfase 2.8 y catálogos mensuales). Usa `MarcasServicio` y
 * `ProductosServicio` (nunca sus tablas). Los borradores viven en sus propias
 * tablas y solo se convierten en productos (o actualizan su precio) al
 * aprobarlos. La retención automática de las importaciones archivadas la
 * ejecuta un planificador interno del servidor, sin dependencias nuevas.
 *
 * D-64: las fotos propuestas de los borradores se recortan en segundo plano
 * (cola en memoria, un trabajo a la vez) y se guardan en
 * `RUTA_ALMACENAMIENTO/importaciones`; pasan al producto con el servicio
 * público de `productos` (D-62) al aprobar o al asignar.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ImportacionOrmEntity, BorradorOrmEntity]),
    AuditoriaModule,
    MarcasModule,
    ProductosModule,
  ],
  controllers: [ImportacionesController, FotosImportacionController],
  providers: [
    { provide: IMPORTACION_REPOSITORIO, useClass: ImportacionRepositorioTypeorm },
    { provide: BORRADOR_REPOSITORIO, useClass: BorradorRepositorioTypeorm },
    { provide: LECTOR_PDF, useFactory: () => new LectorPdfPdfjs() },
    { provide: CALCULADOR_HUELLA, useClass: CalculadorHuellaSha256 },
    { provide: GENERADOR_ID, useClass: GeneradorIdUuid },
    { provide: RELOJ, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: UnidadDeTrabajoTypeorm },
    {
      provide: DIRECTORIO_MARCAS,
      inject: [MarcasServicio],
      useFactory: (marcas: MarcasServicio) =>
        new DirectorioMarcasModuloMarcas(marcas),
    },
    {
      provide: CREADOR_PRODUCTOS,
      inject: [ProductosServicio],
      useFactory: (productos: ProductosServicio) =>
        new CreadorProductosModuloProductos(productos),
    },
    {
      provide: PRODUCTOS_EXISTENTES,
      inject: [ProductosServicio],
      useFactory: (productos: ProductosServicio) =>
        new ProductosExistentesModuloProductos(productos),
    },
    {
      // D-46, D-64: carpeta del servidor fuera de Git (RUTA_ALMACENAMIENTO/importaciones).
      provide: ALMACEN_FOTOS_IMPORTACION,
      inject: [ConfigService],
      useFactory: (configuracion: ConfigService<VariablesEntorno, true>) =>
        new AlmacenFotosImportacionDisco(
          configuracion.get('RUTA_ALMACENAMIENTO', { infer: true }),
        ),
    },
    { provide: EXTRACTOR_FOTOS_PDF, useFactory: () => new ExtractorFotosPdfjs() },
    {
      provide: FOTOS_PRODUCTOS,
      inject: [ProductosServicio],
      useFactory: (productos: ProductosServicio) =>
        new FotosProductosModuloProductos(productos),
    },
    { provide: REGISTRO_TECNICO_IMPORTACION, useClass: RegistroTecnicoNest },
    {
      provide: ProcesadorFotosImportacion,
      inject: [
        IMPORTACION_REPOSITORIO,
        BORRADOR_REPOSITORIO,
        EXTRACTOR_FOTOS_PDF,
        ALMACEN_FOTOS_IMPORTACION,
        GENERADOR_ID,
        UNIDAD_DE_TRABAJO,
        REGISTRO_TECNICO_IMPORTACION,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        extractor: ExtractorFotosPdf,
        almacen: AlmacenFotosImportacion,
        generadorId: GeneradorId,
        unidadTrabajo: UnidadDeTrabajo,
        registro: RegistroTecnico,
      ) =>
        new ProcesadorFotosImportacion(
          importaciones,
          borradores,
          extractor,
          almacen,
          generadorId,
          unidadTrabajo,
          registro,
        ),
    },
    {
      // D-64: al arrancar, los recortes interrumpidos pasan a FALLIDA; al cerrar, espera al que está en curso.
      provide: CicloFotosImportacion,
      inject: [ProcesadorFotosImportacion, DataSource],
      useFactory: (procesador: ProcesadorFotosImportacion, fuente: DataSource) =>
        new CicloFotosImportacion(procesador, () => fuente.isInitialized),
    },
    {
      provide: AsignadorFotos,
      inject: [ALMACEN_FOTOS_IMPORTACION, FOTOS_PRODUCTOS, REGISTRO_TECNICO_IMPORTACION],
      useFactory: (
        almacen: AlmacenFotosImportacion,
        productos: FotosProductos,
        registro: RegistroTecnico,
      ) => new AsignadorFotos(almacen, productos, registro),
    },
    {
      provide: CalculadorTotalesImportacion,
      inject: [BORRADOR_REPOSITORIO, PRODUCTOS_EXISTENTES],
      useFactory: (
        borradores: BorradorRepositorio,
        productos: ProductosExistentes,
      ) => new CalculadorTotalesImportacion(borradores, productos),
    },
    {
      provide: CrearImportacionCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        BORRADOR_REPOSITORIO,
        DIRECTORIO_MARCAS,
        LECTOR_PDF,
        CALCULADOR_HUELLA,
        GENERADOR_ID,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        CalculadorTotalesImportacion,
        ProcesadorFotosImportacion,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        marcas: DirectorioMarcas,
        lector: LectorPdf,
        huellas: CalculadorHuella,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        totales: CalculadorTotalesImportacion,
        fotos: ProcesadorFotosImportacion,
      ) =>
        new CrearImportacionCasoUso(
          importaciones,
          borradores,
          marcas,
          lector,
          huellas,
          generadorId,
          reloj,
          unidadTrabajo,
          auditoria,
          totales,
          fotos,
        ),
    },
    {
      provide: RecortarFotosCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        DIRECTORIO_MARCAS,
        LECTOR_PDF,
        CALCULADOR_HUELLA,
        UNIDAD_DE_TRABAJO,
        CalculadorTotalesImportacion,
        ProcesadorFotosImportacion,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        marcas: DirectorioMarcas,
        lector: LectorPdf,
        huellas: CalculadorHuella,
        unidadTrabajo: UnidadDeTrabajo,
        totales: CalculadorTotalesImportacion,
        fotos: ProcesadorFotosImportacion,
      ) =>
        new RecortarFotosCasoUso(
          importaciones,
          marcas,
          lector,
          huellas,
          unidadTrabajo,
          totales,
          fotos,
        ),
    },
    {
      provide: AsignarFotosCasoUso,
      inject: [IMPORTACION_REPOSITORIO, BORRADOR_REPOSITORIO, AsignadorFotos],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        fotos: AsignadorFotos,
      ) => new AsignarFotosCasoUso(importaciones, borradores, fotos),
    },
    {
      provide: ObtenerFotoPropuestaCasoUso,
      inject: [ALMACEN_FOTOS_IMPORTACION],
      useFactory: (almacen: AlmacenFotosImportacion) =>
        new ObtenerFotoPropuestaCasoUso(almacen),
    },
    {
      provide: ObtenerImportacionCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        CalculadorTotalesImportacion,
        DIRECTORIO_MARCAS,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        totales: CalculadorTotalesImportacion,
        marcas: DirectorioMarcas,
      ) => new ObtenerImportacionCasoUso(importaciones, totales, marcas),
    },
    {
      provide: ListarImportacionesCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        CalculadorTotalesImportacion,
        DIRECTORIO_MARCAS,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        totales: CalculadorTotalesImportacion,
        marcas: DirectorioMarcas,
      ) => new ListarImportacionesCasoUso(importaciones, totales, marcas),
    },
    {
      provide: ListarAusentesCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        BORRADOR_REPOSITORIO,
        PRODUCTOS_EXISTENTES,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        productos: ProductosExistentes,
      ) => new ListarAusentesCasoUso(importaciones, borradores, productos),
    },
    {
      provide: ListarBorradoresCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        BORRADOR_REPOSITORIO,
        PRODUCTOS_EXISTENTES,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        productos: ProductosExistentes,
      ) => new ListarBorradoresCasoUso(importaciones, borradores, productos),
    },
    {
      provide: EditarBorradorCasoUso,
      inject: [
        BORRADOR_REPOSITORIO,
        DIRECTORIO_MARCAS,
        PRODUCTOS_EXISTENTES,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        ALMACEN_FOTOS_IMPORTACION,
      ],
      useFactory: (
        borradores: BorradorRepositorio,
        marcas: DirectorioMarcas,
        productos: ProductosExistentes,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        almacenFotos: AlmacenFotosImportacion,
      ) =>
        new EditarBorradorCasoUso(
          borradores,
          marcas,
          productos,
          reloj,
          unidadTrabajo,
          almacenFotos,
        ),
    },
    {
      provide: AprobarBorradoresCasoUso,
      inject: [
        BORRADOR_REPOSITORIO,
        CREADOR_PRODUCTOS,
        PRODUCTOS_EXISTENTES,
        DIRECTORIO_MARCAS,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        AsignadorFotos,
      ],
      useFactory: (
        borradores: BorradorRepositorio,
        creador: CreadorProductos,
        existentes: ProductosExistentes,
        marcas: DirectorioMarcas,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        fotos: AsignadorFotos,
      ) =>
        new AprobarBorradoresCasoUso(
          borradores,
          creador,
          existentes,
          marcas,
          reloj,
          unidadTrabajo,
          auditoria,
          fotos,
        ),
    },
    {
      provide: DescartarBorradoresCasoUso,
      inject: [BORRADOR_REPOSITORIO, RELOJ, UNIDAD_DE_TRABAJO, SERVICIO_AUDITORIA],
      useFactory: (
        borradores: BorradorRepositorio,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) =>
        new DescartarBorradoresCasoUso(
          borradores,
          reloj,
          unidadTrabajo,
          auditoria,
        ),
    },
    {
      provide: EliminarImportacionCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        BORRADOR_REPOSITORIO,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        ALMACEN_FOTOS_IMPORTACION,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        almacenFotos: AlmacenFotosImportacion,
      ) =>
        new EliminarImportacionCasoUso(
          importaciones,
          borradores,
          unidadTrabajo,
          auditoria,
          almacenFotos,
        ),
    },
    {
      provide: EliminarImportacionesVencidasCasoUso,
      inject: [
        IMPORTACION_REPOSITORIO,
        BORRADOR_REPOSITORIO,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        ALMACEN_FOTOS_IMPORTACION,
      ],
      useFactory: (
        importaciones: ImportacionRepositorio,
        borradores: BorradorRepositorio,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        almacenFotos: AlmacenFotosImportacion,
      ) =>
        new EliminarImportacionesVencidasCasoUso(
          importaciones,
          borradores,
          reloj,
          unidadTrabajo,
          auditoria,
          almacenFotos,
        ),
    },
    {
      // D-57: revisa al arrancar y cada 24 h; RETENCION_IMPORTACIONES_ACTIVA=false lo apaga.
      provide: PlanificadorRetencionImportaciones,
      inject: [EliminarImportacionesVencidasCasoUso, ConfigService],
      useFactory: (
        retencion: EliminarImportacionesVencidasCasoUso,
        configuracion: ConfigService<VariablesEntorno, true>,
      ) =>
        new PlanificadorRetencionImportaciones(
          retencion,
          configuracion.get('RETENCION_IMPORTACIONES_ACTIVA', { infer: true }),
        ),
    },
  ],
})
export class ImportacionModule {}
