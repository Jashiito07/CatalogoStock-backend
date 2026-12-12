import { Catalogo } from '../../dominio/catalogo.js';
import { CatalogoOrmEntity } from './catalogo.orm-entity.js';

/** Traduce entre la fila de `catalogos` y la entidad de dominio. */
export const CatalogoMapeador = {
  aDominio(fila: CatalogoOrmEntity): Catalogo {
    return Catalogo.reconstituir({
      id: fila.id,
      idVendedor: fila.idVendedor,
      marcaId: fila.marcaId,
      nombre: fila.nombre,
      tamanioBytes: fila.tamanioBytes,
      estado: fila.estado,
      estadoLectura: fila.estadoLectura,
      estadoPaginas: fila.estadoPaginas,
      totalPaginas: fila.totalPaginas ?? null,
      creadoEn: fila.creadoEn,
      archivadoEn: fila.archivadoEn ?? null,
    });
  },

  aPersistencia(catalogo: Catalogo): CatalogoOrmEntity {
    const fila = new CatalogoOrmEntity();
    fila.id = catalogo.id;
    fila.idVendedor = catalogo.idVendedor;
    fila.marcaId = catalogo.marcaId;
    fila.nombre = catalogo.nombre;
    fila.rutaArchivo = catalogo.rutaArchivo;
    fila.tamanioBytes = catalogo.tamanioBytes;
    fila.estado = catalogo.estado;
    fila.estadoLectura = catalogo.estadoLectura;
    fila.estadoPaginas = catalogo.estadoPaginas;
    fila.totalPaginas = catalogo.totalPaginas;
    fila.creadoEn = catalogo.creadoEn;
    fila.archivadoEn = catalogo.archivadoEn;
    return fila;
  },
};
