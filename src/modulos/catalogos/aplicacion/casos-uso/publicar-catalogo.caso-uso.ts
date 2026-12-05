import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  Catalogo,
  validarArchivoCatalogo,
  validarMarcaIdCatalogo,
  validarNombreCatalogo,
} from '../../dominio/catalogo.js';
import { MarcaNoEncontradaError } from '../../dominio/errores-catalogo.js';
import type { AlmacenCatalogos } from '../puertos/almacen-catalogos.puerto.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';
import type { PlanificadorLecturas } from '../puertos/planificador-lecturas.puerto.js';
import type { VistaCatalogo } from '../vista-catalogo.js';

export interface DatosPublicarCatalogo {
  /** Vendedor del token (ya verificado por `@Roles('VENDEDOR')`). */
  idVendedor: string;
  marcaId: string;
  nombre: string;
  /** Bytes del PDF; su tipo real se comprueba por la firma `%PDF-`. */
  contenido: Uint8Array;
}

/**
 * Publica el PDF de la campaña de una marca (RF-CAT-01, D-65; contrato de
 * catálogos, `POST /catalogos`).
 *
 * 1. Valida el nombre (400), el tamaño (413) y la firma real `%PDF-` (415).
 *    El PDF no se analiza aquí.
 * 2. En una sola transacción: comprueba que la marca existe (404
 *    `MARCA_NO_ENCONTRADA`), bloquea las publicaciones del Vendedor en esa
 *    marca, archiva el VIGENTE anterior (con `archivadoEn`), inserta el nuevo
 *    VIGENTE, registra `CATALOGO_PUBLICADO` y guarda el archivo con un nombre
 *    UUID generado aquí (nunca el original; nunca sobrescribe otro).
 *
 * 3. Al terminar, programa la lectura del PDF en segundo plano para armar el
 *    índice de códigos del pedido por encargo (D-91); la respuesta no la espera.
 *
 * Si algo falla después de escribir el archivo, se borra: no quedan archivos
 * huérfanos.
 */
export class PublicarCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
    private readonly almacen: AlmacenCatalogos,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
    private readonly planificador: PlanificadorLecturas,
  ) {}

  async ejecutar(datos: DatosPublicarCatalogo): Promise<VistaCatalogo> {
    const nombre = validarNombreCatalogo(datos.nombre);
    const marcaId = validarMarcaIdCatalogo(datos.marcaId);
    validarArchivoCatalogo(datos.contenido);

    let archivoEscrito: string | null = null;
    let vista: VistaCatalogo;
    try {
      vista = await this.unidadTrabajo.ejecutar(async () => {
        const marca = await this.marcas.buscarPorId(marcaId);
        if (marca === null) {
          throw new MarcaNoEncontradaError();
        }
        await this.catalogos.bloquearPublicacion(datos.idVendedor, marcaId);

        const ahora = this.reloj.ahora();
        const anterior = await this.catalogos.buscarVigente(
          datos.idVendedor,
          marcaId,
        );
        if (anterior !== null) {
          await this.catalogos.actualizarEstado(anterior.archivar(ahora));
        }

        const catalogo = Catalogo.crear({
          id: this.generadorId.generar(),
          idVendedor: datos.idVendedor,
          marcaId,
          nombre,
          tamanioBytes: datos.contenido.length,
          ahora,
        });
        await this.catalogos.insertar(catalogo);
        await this.auditoria.registrar({
          accion: 'CATALOGO_PUBLICADO',
          idUsuario: datos.idVendedor,
          entidad: 'CATALOGO',
          idEntidad: catalogo.id,
          // Sin el PDF ni su nombre de archivo (D-20).
          detalle: { marcaId, tamanioBytes: catalogo.tamanioBytes },
        });
        archivoEscrito = catalogo.nombreArchivo;
        await this.almacen.guardar(catalogo.nombreArchivo, datos.contenido);
        return { catalogo: catalogo.aPublico(), marca };
      });
    } catch (error) {
      // Cualquier fallo (incluido el cierre de la transacción) deja la base
      // sin la fila: no debe quedar el archivo huérfano.
      if (archivoEscrito !== null) {
        await this.almacen.eliminar(archivoEscrito);
      }
      throw error;
    }
    this.planificador.programar(vista.catalogo.id);
    return vista;
  }
}
