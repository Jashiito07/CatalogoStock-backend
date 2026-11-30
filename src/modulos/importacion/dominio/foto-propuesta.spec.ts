import { Borrador } from './borrador.js';
import {
  esEstadoFotos,
  esNombreFotoValido,
  nombreDeRutaFoto,
  nombreFotoDe,
  rutaDeFoto,
} from './foto-propuesta.js';
import { Importacion } from './importacion.js';

const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const AHORA = new Date('2026-11-30T12:00:00.000Z');
const DESPUES = new Date('2026-11-30T13:00:00.000Z');

function borrador(): Borrador {
  return Borrador.desdeExtraccion({
    id: '00000000-0000-4000-8000-000000000001',
    idImportacion: '00000000-0000-4000-8000-000000000002',
    marcaId: '00000000-0000-4000-8000-000000000003',
    ahora: AHORA,
    extraido: {
      pagina: 1,
      posicion: 0,
      codigo: '6232',
      nombre: 'Esmalte Tono Rosa',
      descripcion: null,
      precio: '9.00',
      precioNormal: null,
      advertencias: [],
    },
  });
}

function importacion(estadoFotos: 'PROCESANDO' | null = null): Importacion {
  return Importacion.crear({
    id: '00000000-0000-4000-8000-000000000002',
    idVendedor: '00000000-0000-4000-8000-0000000000aa',
    nombreArchivo: 'catalogo.pdf',
    huella: 'a'.repeat(64),
    marcaId: '00000000-0000-4000-8000-000000000003',
    paginas: 1,
    creadaEn: AHORA,
    estadoFotos,
  });
}

describe('D-64: fotos propuestas en el dominio', () => {
  describe('nombres y rutas', () => {
    it('solo admite `<uuid>.jpg` en minúsculas; nada de rutas ni otras extensiones', () => {
      expect(esNombreFotoValido(`${UUID}.jpg`)).toBe(true);
      for (const nombre of [
        `${UUID}.png`,
        `${UUID.toUpperCase()}.jpg`,
        `../${UUID}.jpg`,
        `${UUID}.jpg/..`,
        `importaciones/${UUID}.jpg`,
        '',
        42,
      ]) {
        expect(esNombreFotoValido(nombre)).toBe(false);
      }
    });

    it('nombreFotoDe usa el UUID generado (en minúsculas) y rechaza otro identificador', () => {
      expect(nombreFotoDe(UUID.toUpperCase())).toBe(`${UUID}.jpg`);
      expect(() => nombreFotoDe('no-es-uuid')).toThrow(
        'El identificador de la foto no es un UUID.',
      );
    });

    it('la ruta guardada es `importaciones/<uuid>.jpg` y se puede volver al nombre', () => {
      expect(rutaDeFoto(`${UUID}.jpg`)).toBe(`importaciones/${UUID}.jpg`);
      expect(nombreDeRutaFoto(`importaciones/${UUID}.jpg`)).toBe(`${UUID}.jpg`);
      expect(nombreDeRutaFoto(`productos/${UUID}.jpg`)).toBeNull();
      expect(nombreDeRutaFoto('importaciones/../x.jpg')).toBeNull();
    });

    it('estados del recorte: PROCESANDO, LISTA y FALLIDA', () => {
      expect(['PROCESANDO', 'LISTA', 'FALLIDA'].every(esEstadoFotos)).toBe(true);
      expect(esEstadoFotos('LISTO')).toBe(false);
      expect(esEstadoFotos(null)).toBe(false);
    });
  });

  describe('Borrador', () => {
    it('nace sin foto; conFoto y sinFoto devuelven copias y no cambian la fecha de actualización', () => {
      const original = borrador();
      expect(original.foto).toBeNull();

      const conFoto = original.conFoto({ nombreArchivo: `${UUID}.jpg`, heredada: true });
      expect(conFoto.foto).toEqual({ nombreArchivo: `${UUID}.jpg`, heredada: true });
      expect(conFoto.actualizadoEn).toEqual(AHORA);
      expect(original.foto).toBeNull();
      expect(conFoto.sinFoto().foto).toBeNull();
      expect(conFoto.aPublico().foto).toEqual({ nombreArchivo: `${UUID}.jpg`, heredada: true });
    });

    it('PATCH quitarFoto: true quita la foto de un pendiente sin tocar las advertencias; sin foto no cambia nada', () => {
      const conFoto = borrador().conFoto({ nombreArchivo: `${UUID}.jpg`, heredada: false });

      const { borrador: editado, campos } = conFoto.editar({ quitarFoto: true }, DESPUES);
      expect(campos).toEqual(['foto']);
      expect(editado.foto).toBeNull();
      expect(editado.advertencias).toEqual(conFoto.advertencias);
      expect(editado.actualizadoEn).toEqual(DESPUES);

      const sinCambios = editado.editar({ quitarFoto: true }, DESPUES);
      expect(sinCambios.campos).toEqual([]);
      expect(sinCambios.borrador).toBe(editado);
    });

    it('quitarFoto solo admite true (400) y solo en un pendiente (422 BORRADOR_NO_EDITABLE)', () => {
      const conFoto = borrador().conFoto({ nombreArchivo: `${UUID}.jpg`, heredada: false });
      expect(() => conFoto.editar({ quitarFoto: false }, DESPUES)).toThrow(
        expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
      );
      const aprobado = conFoto.aprobar('00000000-0000-4000-8000-000000000009', DESPUES);
      expect(() => aprobado.editar({ quitarFoto: true }, DESPUES)).toThrow(
        expect.objectContaining({ codigo: 'BORRADOR_NO_EDITABLE' }),
      );
      // Aprobar conserva la foto: se puede asignar después al producto.
      expect(aprobado.foto).toEqual(conFoto.foto);
    });

    it('quitar la foto junto con otro cambio recalcula las advertencias como siempre', () => {
      const conFoto = borrador().conFoto({ nombreArchivo: `${UUID}.jpg`, heredada: false });
      const { borrador: editado, campos } = conFoto.editar(
        { quitarFoto: true, nombre: 'Es' },
        DESPUES,
      );
      expect(campos).toEqual(['nombre', 'foto']);
      expect(editado.advertencias).toContain('NOMBRE_DUDOSO');
      expect(editado.foto).toBeNull();
    });
  });

  describe('Importacion', () => {
    it('nace sin estado de fotos (Leonisa) o en PROCESANDO (Yanbal), sin fotos propuestas', () => {
      expect(importacion()).toMatchObject({ estadoFotos: null, fotosPropuestas: null, fotosEnProceso: false });
      expect(importacion('PROCESANDO')).toMatchObject({
        estadoFotos: 'PROCESANDO',
        fotosPropuestas: null,
        fotosEnProceso: true,
      });
    });

    it('conEstadoFotos devuelve una copia con el estado y la cantidad', () => {
      const original = importacion('PROCESANDO');
      const lista = original.conEstadoFotos('LISTA', 3);
      expect(lista).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 3, fotosEnProceso: false });
      expect(original.estadoFotos).toBe('PROCESANDO');
      expect(lista.archivar(DESPUES)).toMatchObject({ estado: 'ARCHIVADA', estadoFotos: 'LISTA' });
      expect(original.conEstadoFotos('FALLIDA').fotosPropuestas).toBeNull();
    });
  });
});
