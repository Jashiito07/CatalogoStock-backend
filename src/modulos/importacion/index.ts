// API pública del módulo importacion (RF-PRO-01, D-49, D-55: importación
// asistida del catálogo en PDF, subfase 2.8). Ningún otro módulo depende de él;
// AppModule solo importa `ImportacionModule`.
export { ImportacionModule } from './importacion.module.js';
// D-64: las pruebas e2e esperan a que termine el recorte de fotos en segundo plano.
export { ProcesadorFotosImportacion } from './aplicacion/procesador-fotos.js';
