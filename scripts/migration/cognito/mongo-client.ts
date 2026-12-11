/**
 * mongo-client.ts — Módulo compartido de conexión MongoDB para el migrador.
 *
 * Centraliza:
 *   - Validación TLS/SSL obligatoria con rechazo de opciones inseguras.
 *   - Creación del MongoClient con opciones mínimas seguras.
 *   - Sanitización de errores del driver (elimina URIs y credenciales).
 *
 * No registra URIs, credenciales ni hashes en ningún caso.
 */

import type { MongoClient } from 'mongodb';

// eslint-disable-next-line @typescript-eslint/consistent-type-imports
export async function loadMongo(): Promise<typeof import('mongodb')> {
  try {
    return await import('mongodb');
  } catch {
    console.error('[ERROR] mongodb no está instalado. Ejecuta: npm install --save-dev mongodb');
    process.exit(1);
  }
}

/**
 * Evalúa si la URI de MongoDB tiene TLS/SSL habilitado y no tiene opciones inseguras.
 *
 * Casos aceptados:
 *   - mongodb+srv://...              → TLS obligatorio por protocolo
 *   - mongodb://...?tls=true         → TLS explícito
 *   - mongodb://...?ssl=true         → SSL (sinónimo de TLS en el driver)
 *
 * Casos rechazados:
 *   - tls=false / ssl=false          → cifrado deshabilitado
 *   - tlsInsecure=true               → deshabilita verificación de certificado y hostname
 *   - tlsAllowInvalidCertificates=true → acepta certificados inválidos
 *   - tlsAllowInvalidHostnames=true  → acepta hostnames no coincidentes
 *   - mongodb:// sin tls/ssl         → sin cifrado en tránsito
 *
 * No registra la URI ni ningún componente de ella.
 */
export function evaluateTls(uri: string): { allowed: boolean; reason: string } {
  const queryStart = uri.indexOf('?');
  const query = queryStart >= 0 ? uri.slice(queryStart + 1).toLowerCase() : '';

  // Rechazar opciones que deshabilitan cifrado o verificación
  const insecurePatterns: Array<[RegExp, string]> = [
    [/(?:^|&)tls=false(?:&|$)/, 'tls=false deshabilita el cifrado en tránsito'],
    [/(?:^|&)ssl=false(?:&|$)/, 'ssl=false deshabilita el cifrado en tránsito'],
    [
      /(?:^|&)tlsinsecure=true(?:&|$)/,
      'tlsInsecure=true deshabilita la verificación de certificado y hostname',
    ],
    [
      /(?:^|&)tlsallowinvalidcertificates=true(?:&|$)/,
      'tlsAllowInvalidCertificates=true acepta certificados inválidos',
    ],
    [
      /(?:^|&)tlsallowinvalidhostnames=true(?:&|$)/,
      'tlsAllowInvalidHostnames=true acepta hostnames no coincidentes',
    ],
  ];

  for (const [pattern, reason] of insecurePatterns) {
    if (pattern.test(query)) {
      return { allowed: false, reason };
    }
  }

  // mongodb+srv:// → TLS obligatorio por protocolo
  if (uri.startsWith('mongodb+srv://')) {
    return { allowed: true, reason: '' };
  }

  // mongodb:// → requerir tls=true o ssl=true
  const tlsEnabled = /(?:^|&)tls=true(?:&|$)/.test(query);
  const sslEnabled = /(?:^|&)ssl=true(?:&|$)/.test(query);
  if (tlsEnabled || sslEnabled) {
    return { allowed: true, reason: '' };
  }

  return {
    allowed: false,
    reason: 'La URI usa mongodb:// sin tls=true ni ssl=true en el query string.',
  };
}

/**
 * Crea un MongoClient validando TLS antes de instanciarlo.
 * Lanza si la URI no cumple los requisitos de seguridad.
 */
export async function createMongoClient(mongoUri: string): Promise<MongoClient> {
  const tlsStatus = evaluateTls(mongoUri);
  if (!tlsStatus.allowed) {
    throw new Error(
      `Conexión MongoDB rechazada: ${tlsStatus.reason} ` +
        `Use mongodb+srv:// (Atlas), o mongodb:// con tls=true o ssl=true en el query string.`,
    );
  }

  const { MongoClient } = await loadMongo();
  return new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10_000 });
}

/**
 * Elimina URIs, credenciales y datos sensibles de mensajes de error del driver MongoDB.
 */
export function sanitizeMongoError(message: string): string {
  return message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"')]+/gi, '<mongodb-uri>')
    .replace(/password[^\s"',;]*/gi, '<redacted>')
    .replace(/credentials?[^\s"',;]*/gi, '<redacted>');
}
