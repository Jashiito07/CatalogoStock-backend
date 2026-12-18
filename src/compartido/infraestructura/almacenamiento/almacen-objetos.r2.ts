import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { AlmacenObjetos, ObjetoLeido } from './almacen-objetos.js';

/** Cuántos objetos se borran a la vez al vaciar una carpeta. */
const BORRADOS_EN_PARALELO = 16;

/** Datos de conexión a Cloudflare R2 (variables R2_*; secretos solo en el entorno). */
export interface ConfiguracionR2 {
  cuentaId: string;
  llaveId: string;
  llaveSecreta: string;
  bucket: string;
}

/** Lo único que este adaptador usa del cliente S3 (permite probarlo sin red). */
export interface ClienteS3 {
  send(comando: unknown): Promise<unknown>;
}

/** Cliente S3 apuntando a R2. R2 usa la región `auto` y no admite las sumas CRC por defecto. */
export function crearClienteR2(configuracion: ConfiguracionR2): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${configuracion.cuentaId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: configuracion.llaveId,
      secretAccessKey: configuracion.llaveSecreta,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

function esNoEncontrado(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const { name, $metadata } = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };
  return (
    name === 'NoSuchKey' ||
    name === 'NotFound' ||
    $metadata?.httpStatusCode === 404
  );
}

/**
 * Almacenamiento de objetos en un bucket **privado** de Cloudflare R2 (D-148, D-150). Nada es
 * público: la API lee cada objeto y lo entrega después de sus propias comprobaciones (los
 * comprobantes, solo al dueño o al vendedor). Nunca se registran claves ni contenidos en logs.
 */
export class AlmacenObjetosR2 implements AlmacenObjetos {
  constructor(
    private readonly cliente: ClienteS3,
    private readonly bucket: string,
  ) {}

  async poner(
    clave: string,
    contenido: Uint8Array,
    tipoContenido: string,
  ): Promise<void> {
    await this.cliente.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: clave,
        Body: contenido,
        ContentLength: contenido.byteLength,
        ContentType: tipoContenido,
      }),
    );
  }

  async obtener(clave: string): Promise<ObjetoLeido | null> {
    try {
      const respuesta = (await this.cliente.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: clave }),
      )) as { Body?: unknown; ContentLength?: number };
      if (!(respuesta.Body instanceof Readable)) {
        return null;
      }
      return {
        contenido: respuesta.Body,
        tamanioBytes: respuesta.ContentLength ?? 0,
      };
    } catch (error) {
      if (esNoEncontrado(error)) {
        return null;
      }
      throw error;
    }
  }

  async borrar(clave: string): Promise<void> {
    // S3 y R2 responden con éxito aunque la clave no exista.
    await this.cliente.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: clave }),
    );
  }

  async borrarPrefijo(prefijo: string): Promise<void> {
    // Primero se listan todas las claves y después se borran: borrar mientras se pagina puede
    // saltarse claves.
    const claves: string[] = [];
    let continuacion: string | undefined;
    do {
      const pagina = (await this.cliente.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefijo,
          ContinuationToken: continuacion,
        }),
      )) as {
        Contents?: { Key?: string }[];
        IsTruncated?: boolean;
        NextContinuationToken?: string;
      };
      for (const objeto of pagina.Contents ?? []) {
        if (objeto.Key !== undefined) {
          claves.push(objeto.Key);
        }
      }
      continuacion =
        pagina.IsTruncated === true ? pagina.NextContinuationToken : undefined;
    } while (continuacion !== undefined);
    // De a varios a la vez (no en lote: borrar en lote exige sumas de verificación que R2 maneja
    // distinto). Uno por uno, un catálogo de ~100 páginas tardaba más de 30 s.
    for (let inicio = 0; inicio < claves.length; inicio += BORRADOS_EN_PARALELO) {
      await Promise.all(
        claves.slice(inicio, inicio + BORRADOS_EN_PARALELO).map((clave) => this.borrar(clave)),
      );
    }
  }
}

/** Variables de entorno que necesita R2 (ALMACENAMIENTO=r2). */
export interface VariablesR2 {
  R2_CUENTA_ID: string;
  R2_LLAVE_ID: string;
  R2_LLAVE_SECRETA: string;
  R2_BUCKET: string;
}

/** Arma el almacenamiento de objetos R2 a partir de las variables ya validadas al arrancar. */
export function crearAlmacenObjetosR2(
  variables: VariablesR2,
): AlmacenObjetosR2 {
  const cliente = crearClienteR2({
    cuentaId: variables.R2_CUENTA_ID,
    llaveId: variables.R2_LLAVE_ID,
    llaveSecreta: variables.R2_LLAVE_SECRETA,
    bucket: variables.R2_BUCKET,
  });
  return new AlmacenObjetosR2(cliente, variables.R2_BUCKET);
}
