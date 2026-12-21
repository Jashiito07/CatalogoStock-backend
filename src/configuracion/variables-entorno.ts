import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
  ValidateIf,
} from 'class-validator';

/** Costo de bcrypt por defecto (D-08, contrato de usuarios). */
export const COSTO_BCRYPT = 12;

/** Vida del token de acceso por defecto: 15 minutos (D-09). */
export const VIDA_ACCESO_SEGUNDOS = 900;

/** Vida del token de renovación por defecto: 7 días (D-09). */
export const VIDA_RENOVACION_DIAS = 7;

/** Carpeta de archivos por defecto (D-46), fuera de Git. */
export const RUTA_ALMACENAMIENTO_POR_DEFECTO = './almacenamiento';

/** Dirección pública de la API en desarrollo (RF-USU-07). */
export const URL_PUBLICA_POR_DEFECTO = 'http://localhost:3000';

/** Longitud mínima de JWT_SECRETO (contrato de usuarios). */
export const LONGITUD_MINIMA_JWT_SECRETO = 32;

/** Longitud mínima de RECUPERACION_SECRETO (contrato de recuperación de clave). */
export const LONGITUD_MINIMA_RECUPERACION_SECRETO = 32;

/** Longitud mínima de REPLICA_CLAVE (D-174). */
export const LONGITUD_MINIMA_REPLICA_CLAVE = 32;

/**
 * Variables de entorno obligatorias de la API.
 * Cada variable está documentada en `.env.example` con valores falsos.
 * Si falta una o no es válida, la aplicación no arranca (backend-seguridad).
 *
 * Se usa `@Type(() => Number)` explícito para no depender de los metadatos
 * de decoradores (Vitest no los emite).
 */
export class VariablesEntorno {
  @Type(() => Number)
  @IsInt({ message: 'PUERTO debe ser un número entero' })
  @Min(1)
  @Max(65535)
  PUERTO!: number;

  /** Orígenes permitidos por CORS, separados por comas. */
  @IsString()
  @IsNotEmpty({ message: 'CORS_ORIGENES es obligatoria' })
  CORS_ORIGENES!: string;

  @IsString()
  @IsNotEmpty({ message: 'BD_HOST es obligatoria' })
  BD_HOST!: string;

  @Type(() => Number)
  @IsInt({ message: 'BD_PUERTO debe ser un número entero' })
  @Min(1)
  @Max(65535)
  BD_PUERTO!: number;

  @IsString()
  @IsNotEmpty({ message: 'BD_NOMBRE es obligatoria' })
  BD_NOMBRE!: string;

  @IsString()
  @IsNotEmpty({ message: 'BD_USUARIO es obligatoria' })
  BD_USUARIO!: string;

  @IsString()
  @IsNotEmpty({ message: 'BD_CLAVE es obligatoria' })
  BD_CLAVE!: string;

  /**
   * Costo de bcrypt para el hash de las claves (D-08, contrato de usuarios).
   * Opcional: si no se define vale 12. Se limita a 10–14 para que un error de
   * configuración no debilite el hash ni vuelva lentísimo el ingreso.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'BCRYPT_COSTO debe ser un número entero' })
  @Min(10)
  @Max(14)
  BCRYPT_COSTO: number = COSTO_BCRYPT;

  /**
   * Secreto con el que se firman los tokens de acceso (JWT HS256, D-08, D-09).
   * Obligatorio y de al menos 32 caracteres aleatorios (contrato de usuarios).
   */
  @IsString()
  @MinLength(LONGITUD_MINIMA_JWT_SECRETO, {
    message: `JWT_SECRETO debe tener al menos ${LONGITUD_MINIMA_JWT_SECRETO} caracteres`,
  })
  JWT_SECRETO!: string;

  /**
   * Secreto del HMAC-SHA256 con el que se guarda el hash de los códigos de
   * recuperación (RF-USU-05, D-35). Obligatorio y de al menos 32 caracteres
   * aleatorios. Si cambia, los códigos vigentes dejan de servir.
   */
  @IsString()
  @MinLength(LONGITUD_MINIMA_RECUPERACION_SECRETO, {
    message: `RECUPERACION_SECRETO debe tener al menos ${LONGITUD_MINIMA_RECUPERACION_SECRETO} caracteres`,
  })
  RECUPERACION_SECRETO!: string;

  /**
   * Vida del token de acceso en segundos (D-09: 15 minutos).
   * Opcional: si no se define vale 900. Se limita a 1–60 minutos.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'JWT_VIDA_ACCESO_SEGUNDOS debe ser un número entero' })
  @Min(60)
  @Max(3600)
  JWT_VIDA_ACCESO_SEGUNDOS: number = VIDA_ACCESO_SEGUNDOS;

  /**
   * Vida del token de renovación en días (D-09: 7 días).
   * Opcional: si no se define vale 7. Se limita a 1–30 días.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'RENOVACION_VIDA_DIAS debe ser un número entero' })
  @Min(1)
  @Max(30)
  RENOVACION_VIDA_DIAS: number = VIDA_RENOVACION_DIAS;

  /**
   * Número de proxies de confianza delante de la API (`trust proxy` de
   * Express). Con 0 (por defecto) se usa la IP de la conexión y se ignora
   * `X-Forwarded-For`, para que nadie evite el límite de intentos (D-17)
   * falseando esa cabecera. En producción, detrás de un proxy TLS, vale 1.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'PROXY_SALTOS_CONFIABLES debe ser un número entero' })
  @Min(0)
  @Max(5)
  PROXY_SALTOS_CONFIABLES: number = 0;

  /**
   * Carpeta del servidor donde se guardan los archivos (imágenes de productos
   * en <ruta>/productos/, D-46). Opcional: por defecto ./almacenamiento
   * (fuera de Git). Debe ser una carpeta que solo la API pueda escribir.
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'RUTA_ALMACENAMIENTO no puede estar vacía' })
  RUTA_ALMACENAMIENTO: string = RUTA_ALMACENAMIENTO_POR_DEFECTO;

  /**
   * D-148, D-150: dónde se guardan las fotos, los catálogos y los comprobantes. `disco` (por
   * defecto) usa RUTA_ALMACENAMIENTO; `r2` usa un bucket privado de Cloudflare R2 (producción,
   * donde el disco del servidor se borra en cada despliegue).
   */
  @IsOptional()
  @IsIn(['disco', 'r2'], { message: 'ALMACENAMIENTO debe ser disco o r2' })
  ALMACENAMIENTO: 'disco' | 'r2' = 'disco';

  /** ID de la cuenta de Cloudflare (no es secreto). Solo con ALMACENAMIENTO=r2. */
  @ValidateIf(usaR2)
  @IsString()
  @Matches(/^[0-9a-f]{32}$/, {
    message: 'R2_CUENTA_ID debe ser el ID de cuenta de Cloudflare',
  })
  R2_CUENTA_ID!: string;

  /** ID de la llave de acceso de R2. Solo con ALMACENAMIENTO=r2. */
  @ValidateIf(usaR2)
  @IsString()
  @IsNotEmpty({ message: 'R2_LLAVE_ID es obligatoria con ALMACENAMIENTO=r2' })
  R2_LLAVE_ID!: string;

  /** Llave secreta de R2. Secreto: solo en el entorno, nunca en Git ni en logs. */
  @ValidateIf(usaR2)
  @IsString()
  @IsNotEmpty({
    message: 'R2_LLAVE_SECRETA es obligatoria con ALMACENAMIENTO=r2',
  })
  R2_LLAVE_SECRETA!: string;

  /** Nombre del bucket privado (por ejemplo `catalogostock-archivos`). */
  @ValidateIf(usaR2)
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, {
    message: 'R2_BUCKET debe ser un nombre de bucket válido',
  })
  R2_BUCKET!: string;

  /**
   * D-174: secreto compartido entre Pruebas y producción para llevar los ajustes de la revista. Sin él,
   * esta API no recibe ajustes (503). Secreto: solo en el entorno, nunca en Git ni en logs.
   */
  @IsOptional()
  @IsString()
  @MinLength(LONGITUD_MINIMA_REPLICA_CLAVE, {
    message: `REPLICA_CLAVE debe tener al menos ${LONGITUD_MINIMA_REPLICA_CLAVE} caracteres`,
  })
  REPLICA_CLAVE?: string;

  /**
   * D-174: API a la que esta envía cada ajuste de la revista. **Solo en Pruebas**; en producción no se
   * define. Con https, salvo en la misma PC.
   */
  @IsOptional()
  @IsString()
  @Matches(/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))[^\s?#]*[^\s?#/]$/, {
    message: 'REPLICA_DESTINO debe ser una dirección https sin barra final (http solo en localhost)',
  })
  REPLICA_DESTINO?: string;

  /**
   * Dirección pública de la API (RF-USU-07): con ella se arman las URL de las
   * políticas (`GET /api/v1/politicas`). Sin barra final. En producción es
   * obligatoria y debe empezar con `https://`; en desarrollo vale
   * `http://localhost:3000` si no se define.
   */
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/, {
    message: 'URL_PUBLICA debe ser una dirección http(s) sin espacios',
  })
  URL_PUBLICA: string = URL_PUBLICA_POR_DEFECTO;

  /**
   * D-83: ID de cliente **web** de Google Cloud (`….apps.googleusercontent.com`).
   * Es público, no es un secreto. Sin él, `POST /autenticacion/google`
   * responde 503 `GOOGLE_NO_CONFIGURADO` y lo demás funciona igual.
   */
  @IsOptional()
  @IsString()
  @Matches(/^[0-9A-Za-z-]+\.apps\.googleusercontent\.com$/, {
    message:
      'GOOGLE_CLIENT_ID_WEB debe ser un ID de cliente de Google (….apps.googleusercontent.com)',
  })
  GOOGLE_CLIENT_ID_WEB?: string;

  /**
   * Interruptor del envío de correo (verificación del correo y recuperación de
   * clave, D-50). Obligatorio: `true` envía por SMTP; `false` no envía nada
   * (solo deja en el log que se omitió el envío, sin destinatario ni código) y
   * entonces las variables SMTP_* y CORREO_REMITENTE no se exigen.
   */
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'CORREO_ACTIVO debe ser true o false' })
  CORREO_ACTIVO!: boolean;

  /**
   * D-151: por dónde sale el correo. `smtp` (por defecto) usa SMTP_*; `gmail-api` usa la API de
   * Gmail por HTTPS (Railway bloquea el SMTP) con las variables GMAIL_*.
   */
  @IsOptional()
  @IsIn(['smtp', 'gmail-api'], { message: 'CORREO_MEDIO debe ser smtp o gmail-api' })
  CORREO_MEDIO: 'smtp' | 'gmail-api' = 'smtp';

  /** ID del cliente OAuth de Google Cloud para enviar con Gmail (no es secreto). */
  @ValidateIf(usaGmailApi)
  @IsString()
  @Matches(/^[0-9A-Za-z-]+\.apps\.googleusercontent\.com$/, {
    message: 'GMAIL_CLIENTE_ID debe ser un ID de cliente de Google',
  })
  GMAIL_CLIENTE_ID!: string;

  /** Secreto del cliente OAuth. Secreto: solo en el entorno, nunca en Git ni en logs. */
  @ValidateIf(usaGmailApi)
  @IsString()
  @IsNotEmpty({ message: 'GMAIL_CLIENTE_SECRETO es obligatoria con CORREO_MEDIO=gmail-api' })
  GMAIL_CLIENTE_SECRETO!: string;

  /** Token de renovación (`npm run obtener-token-gmail`). Secreto. */
  @ValidateIf(usaGmailApi)
  @IsString()
  @IsNotEmpty({ message: 'GMAIL_TOKEN_RENOVACION es obligatoria con CORREO_MEDIO=gmail-api' })
  GMAIL_TOKEN_RENOVACION!: string;

  /** Servidor SMTP (por ejemplo `smtp.gmail.com`). Solo con CORREO_ACTIVO=true. */
  @ValidateIf(usaSmtp)
  @IsString()
  @IsNotEmpty({
    message: 'SMTP_SERVIDOR es obligatoria con CORREO_ACTIVO=true y CORREO_MEDIO=smtp',
  })
  SMTP_SERVIDOR!: string;

  /** Puerto SMTP: 465 usa TLS directo; otro puerto (587) usa STARTTLS. */
  @ValidateIf(usaSmtp)
  @Type(() => Number)
  @IsInt({ message: 'SMTP_PUERTO debe ser un número entero' })
  @Min(1)
  @Max(65535)
  SMTP_PUERTO!: number;

  @ValidateIf(usaSmtp)
  @IsString()
  @IsNotEmpty({ message: 'SMTP_USUARIO es obligatoria con CORREO_ACTIVO=true' })
  SMTP_USUARIO!: string;

  /** Contraseña de aplicación del correo. Secreto: solo en `.env`, nunca en Git ni en logs. */
  @ValidateIf(usaSmtp)
  @IsString()
  @IsNotEmpty({ message: 'SMTP_CLAVE es obligatoria con CORREO_ACTIVO=true' })
  SMTP_CLAVE!: string;

  /** Remitente visible, por ejemplo `CatálogoStock <correo@ejemplo.com>`. */
  @ValidateIf(correoActivo)
  @IsString()
  @IsNotEmpty({
    message: 'CORREO_REMITENTE es obligatoria con CORREO_ACTIVO=true',
  })
  CORREO_REMITENTE!: string;
}

/** Las variables R2_* solo se exigen si los archivos van a Cloudflare R2. */
function usaR2(variables: VariablesEntorno): boolean {
  return variables.ALMACENAMIENTO === 'r2';
}

/** D-151: las variables SMTP_* solo se exigen con el envío activo por SMTP. */
function usaSmtp(variables: VariablesEntorno): boolean {
  return variables.CORREO_ACTIVO === true && variables.CORREO_MEDIO !== 'gmail-api';
}

/** D-151: las variables GMAIL_* solo se exigen con el envío activo por la API de Gmail. */
function usaGmailApi(variables: VariablesEntorno): boolean {
  return variables.CORREO_ACTIVO === true && variables.CORREO_MEDIO === 'gmail-api';
}

/** Las variables SMTP_* y CORREO_REMITENTE solo se exigen con el envío activo. */
function correoActivo(variables: VariablesEntorno): boolean {
  return variables.CORREO_ACTIVO === true;
}

/**
 * Valida las variables de entorno al arrancar. El error solo nombra las
 * variables con problemas, nunca sus valores (no se exponen secretos).
 */
export function validarVariablesEntorno(
  configuracion: Record<string, unknown>,
): VariablesEntorno {
  const variables = plainToInstance(VariablesEntorno, configuracion);
  const errores = validateSync(variables, { skipMissingProperties: false });
  const nombres = errores.map((error) => error.property);
  // RF-USU-07: en producción URL_PUBLICA es obligatoria y con https://.
  if (
    configuracion.NODE_ENV === 'production' &&
    !(
      typeof configuracion.URL_PUBLICA === 'string' &&
      configuracion.URL_PUBLICA.startsWith('https://')
    ) &&
    !nombres.includes('URL_PUBLICA')
  ) {
    nombres.push('URL_PUBLICA');
  }
  if (nombres.length > 0) {
    const nombresTexto = nombres.join(', ');
    throw new Error(
      `Configuración inválida: revise las variables de entorno ${nombresTexto} (ver .env.example).`,
    );
  }
  return variables;
}

/** Convierte CORS_ORIGENES ("a,b , c") en una lista sin espacios ni vacíos. */
export function obtenerOrigenesCors(valor: string): string[] {
  return valor
    .split(',')
    .map((origen) => origen.trim())
    .filter((origen) => origen.length > 0);
}
