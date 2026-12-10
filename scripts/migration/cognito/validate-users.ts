/**
 * Validador de usuarios MongoDB para migración a Cognito.
 *
 * Lee un array de documentos MongoUser y produce ValidatedUser con
 * clasificación de estado. No modifica registros ni accede a AWS.
 */
import type { MongoUser, ValidatedUser, ValidationStatus } from './models.js';
import {
  analyzeBcryptHash,
  buildCognitoUsername,
  isValidEmail,
  isValidObjectId,
  normalizeEmail,
} from './utils.js';

export interface ValidationSummary {
  readonly validated: readonly ValidatedUser[];
  readonly total: number;
  readonly ready: number;
  readonly invalidEmail: number;
  readonly unsupportedHash: number;
  readonly incompleteRecord: number;
  readonly requiresReview: number;
}

/**
 * Valida un array de usuarios MongoDB y clasifica cada registro.
 *
 * Nunca descarta registros silenciosamente: todos aparecen en el resultado
 * con su clasificación y razones.
 */
export function validateUsers(rawUsers: readonly MongoUser[]): ValidationSummary {
  const validated: ValidatedUser[] = [];

  for (const user of rawUsers) {
    validated.push(validateSingleUser(user));
  }

  return {
    validated,
    total: validated.length,
    ready: validated.filter((u) => u.status === 'READY').length,
    invalidEmail: validated.filter((u) => u.status === 'INVALID_EMAIL').length,
    unsupportedHash: validated.filter((u) => u.status === 'UNSUPPORTED_HASH').length,
    incompleteRecord: validated.filter((u) => u.status === 'INCOMPLETE_RECORD').length,
    requiresReview: validated.filter((u) => u.status === 'REQUIRES_REVIEW').length,
  };
}

function validateSingleUser(user: MongoUser): ValidatedUser {
  const reasons: string[] = [];

  // ── Validar ObjectId ──────────────────────────────────────────────────────
  if (!user._id || !isValidObjectId(user._id)) {
    reasons.push('ObjectId inválido o ausente');
    return buildResult(user, 'INCOMPLETE_RECORD', reasons, '', '', 0);
  }

  const cognitoUsername = buildCognitoUsername(user._id);

  // ── Validar email ─────────────────────────────────────────────────────────
  if (!user.email) {
    reasons.push('email ausente');
    return buildResult(user, 'INCOMPLETE_RECORD', reasons, cognitoUsername, '', 0);
  }

  const rawEmail = String(user.email);
  if (!isValidEmail(rawEmail)) {
    reasons.push(`email con formato inválido: longitud o caracteres no permitidos`);
    return buildResult(user, 'INVALID_EMAIL', reasons, cognitoUsername, rawEmail, 0);
  }

  const normalizedEmail = normalizeEmail(rawEmail);

  // ── Validar hash ──────────────────────────────────────────────────────────
  if (!user.password) {
    reasons.push('hash de contraseña ausente');
    return buildResult(user, 'INCOMPLETE_RECORD', reasons, cognitoUsername, normalizedEmail, 0);
  }

  const hash = String(user.password);
  const bcrypt = analyzeBcryptHash(hash);

  if (!bcrypt.compatible) {
    // No registrar el hash en el mensaje — solo la razón técnica
    reasons.push(`hash incompatible: ${bcrypt.reason ?? 'formato desconocido'}`);
    return buildResult(
      user,
      'UNSUPPORTED_HASH',
      reasons,
      cognitoUsername,
      normalizedEmail,
      bcrypt.cost ?? 0,
    );
  }

  // ── Validar estado ────────────────────────────────────────────────────────
  if (!user.status) {
    reasons.push('campo status ausente');
    return buildResult(
      user,
      'REQUIRES_REVIEW',
      reasons,
      cognitoUsername,
      normalizedEmail,
      bcrypt.cost ?? 0,
    );
  }

  return buildResult(
    user,
    'READY',
    [],
    cognitoUsername,
    normalizedEmail,
    bcrypt.cost ?? 0,
    hash,
  );
}

function buildResult(
  user: MongoUser,
  status: ValidationStatus,
  reasons: string[],
  cognitoUsername: string,
  normalizedEmail: string,
  bcryptCost: number,
  passwordHash?: string,
): ValidatedUser {
  return {
    mongoId: user._id,
    cognitoUsername,
    email: user.email ?? '',
    normalizedEmail,
    passwordHash: passwordHash ?? '',
    bcryptCost,
    status,
    reasons,
  };
}
