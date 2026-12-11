/**
 * Tests de mongo-client.ts
 *
 * Cubre evaluateTls (casos aceptados y rechazados, incluyendo opciones inseguras)
 * y sanitizeMongoError.
 */
import { describe, expect, it } from 'vitest';
import { evaluateTls, sanitizeMongoError } from '../../scripts/migration/cognito/mongo-client.js';

// ─── evaluateTls — casos aceptados ───────────────────────────────────────────

describe('evaluateTls — casos aceptados', () => {
  it('acepta mongodb+srv://', () => {
    expect(evaluateTls('mongodb+srv://user:pass@host/db').allowed).toBe(true);
  });

  it('acepta mongodb+srv:// con parámetros adicionales', () => {
    expect(evaluateTls('mongodb+srv://user:pass@host/db?retryWrites=true').allowed).toBe(true);
  });

  it('acepta mongodb:// con tls=true', () => {
    expect(evaluateTls('mongodb://user:pass@host/db?tls=true').allowed).toBe(true);
  });

  it('acepta mongodb:// con ssl=true', () => {
    expect(evaluateTls('mongodb://user:pass@host/db?ssl=true').allowed).toBe(true);
  });

  it('acepta mongodb:// con tls=true y otros parámetros', () => {
    expect(evaluateTls('mongodb://host/db?replicaSet=rs0&tls=true').allowed).toBe(true);
  });

  it('acepta mongodb:// con ssl=true y otros parámetros', () => {
    expect(evaluateTls('mongodb://host/db?ssl=true&authSource=admin').allowed).toBe(true);
  });
});

// ─── evaluateTls — cifrado deshabilitado ─────────────────────────────────────

describe('evaluateTls — cifrado deshabilitado', () => {
  it('rechaza mongodb:// sin tls ni ssl', () => {
    expect(evaluateTls('mongodb://user:pass@host/db').allowed).toBe(false);
  });

  it('rechaza mongodb:// con tls=false', () => {
    const result = evaluateTls('mongodb://host/db?tls=false');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('tls=false');
  });

  it('rechaza mongodb:// con ssl=false', () => {
    const result = evaluateTls('mongodb://host/db?ssl=false');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('ssl=false');
  });

  it('rechaza mongodb+srv:// con tls=false', () => {
    expect(evaluateTls('mongodb+srv://host/db?tls=false').allowed).toBe(false);
  });

  it('rechaza mongodb+srv:// con ssl=false', () => {
    expect(evaluateTls('mongodb+srv://host/db?ssl=false').allowed).toBe(false);
  });
});

// ─── evaluateTls — opciones inseguras de certificado ─────────────────────────

describe('evaluateTls — opciones inseguras de certificado', () => {
  it('rechaza tlsInsecure=true', () => {
    const result = evaluateTls('mongodb://host/db?tls=true&tlsInsecure=true');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('tlsInsecure=true');
  });

  it('rechaza tlsAllowInvalidCertificates=true', () => {
    const result = evaluateTls('mongodb://host/db?tls=true&tlsAllowInvalidCertificates=true');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('tlsAllowInvalidCertificates=true');
  });

  it('rechaza tlsAllowInvalidHostnames=true', () => {
    const result = evaluateTls('mongodb://host/db?tls=true&tlsAllowInvalidHostnames=true');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('tlsAllowInvalidHostnames=true');
  });

  it('rechaza tlsInsecure=true en mongodb+srv://', () => {
    expect(evaluateTls('mongodb+srv://host/db?tlsInsecure=true').allowed).toBe(false);
  });

  it('rechaza tlsAllowInvalidCertificates=true en mongodb+srv://', () => {
    expect(evaluateTls('mongodb+srv://host/db?tlsAllowInvalidCertificates=true').allowed).toBe(
      false,
    );
  });

  it('rechaza tlsAllowInvalidHostnames=true en mongodb+srv://', () => {
    expect(evaluateTls('mongodb+srv://host/db?tlsAllowInvalidHostnames=true').allowed).toBe(false);
  });

  it('no rechaza tlsInsecure=false (valor seguro)', () => {
    expect(evaluateTls('mongodb+srv://host/db?tlsInsecure=false').allowed).toBe(true);
  });
});

// ─── evaluateTls — insensibilidad a mayúsculas en query string ───────────────

describe('evaluateTls — insensibilidad a mayúsculas', () => {
  it('rechaza TLS=FALSE en mayúsculas', () => {
    expect(evaluateTls('mongodb://host/db?TLS=FALSE').allowed).toBe(false);
  });

  it('rechaza TlsInsecure=True en mayúsculas mixtas', () => {
    expect(evaluateTls('mongodb+srv://host/db?TlsInsecure=True').allowed).toBe(false);
  });
});

// ─── sanitizeMongoError ───────────────────────────────────────────────────────

describe('sanitizeMongoError', () => {
  it('reemplaza mongodb:// URI', () => {
    const msg = 'connect ECONNREFUSED mongodb://user:pass@host:27017/db';
    expect(sanitizeMongoError(msg)).not.toContain('mongodb://');
    expect(sanitizeMongoError(msg)).toContain('<mongodb-uri>');
  });

  it('reemplaza mongodb+srv:// URI', () => {
    const msg = 'failed to connect mongodb+srv://user:pass@cluster.mongodb.net/db';
    expect(sanitizeMongoError(msg)).not.toContain('mongodb+srv://');
    expect(sanitizeMongoError(msg)).toContain('<mongodb-uri>');
  });

  it('reemplaza referencias a password', () => {
    const msg = 'authentication failed: password123 is incorrect';
    expect(sanitizeMongoError(msg)).not.toContain('password123');
    expect(sanitizeMongoError(msg)).toContain('<redacted>');
  });

  it('reemplaza referencias a credentials', () => {
    const msg = 'invalid credentials provided';
    expect(sanitizeMongoError(msg)).not.toContain('credentials');
    expect(sanitizeMongoError(msg)).toContain('<redacted>');
  });

  it('no modifica mensajes sin datos sensibles', () => {
    const msg = 'server selection timeout after 10000ms';
    expect(sanitizeMongoError(msg)).toBe(msg);
  });
});
