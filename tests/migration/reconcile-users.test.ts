/**
 * Tests de reconcile-users.ts
 *
 * Usa mocks del cliente Cognito — sin conectividad real a AWS.
 */
import { describe, expect, it } from 'vitest';
import type { MigrationManifestEntry } from '../../scripts/migration/cognito/models.js';
import type {
  CognitoClient,
  CognitoUserInfo,
  ExistingAssociation,
} from '../../scripts/migration/cognito/reconcile-users.js';
import {
  reconcileUsers,
  summarizeReconciliation,
} from '../../scripts/migration/cognito/reconcile-users.js';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeEntry(overrides: Partial<MigrationManifestEntry> = {}): MigrationManifestEntry {
  return {
    mongoId: '507f1f77bcf86cd799439011',
    cognitoUsername: 'fz-507f1f77bcf86cd799439011',
    normalizedEmail: 'user@example.com',
    validationStatus: 'READY',
    bcryptCost: 10,
    exportedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCognitoClient(responses: Map<string, CognitoUserInfo | null | Error>): CognitoClient {
  return {
    // eslint-disable-next-line @typescript-eslint/require-await
    async getUser(username: string): Promise<CognitoUserInfo | null> {
      const response = responses.get(username);
      if (response instanceof Error) throw response;
      return response ?? null;
    },
  };
}

const NO_ASSOCIATIONS = new Map<string, ExistingAssociation>();

// ─── Reconciliación idempotente ───────────────────────────────────────────────

describe('reconciliación idempotente', () => {
  it('CONFIRMED en primera ejecución', async () => {
    const client = makeCognitoClient(
      new Map([
        [
          'fz-507f1f77bcf86cd799439011',
          { username: 'fz-507f1f77bcf86cd799439011', sub: 'sub-abc-123', userStatus: 'CONFIRMED' },
        ],
      ]),
    );
    const results = await reconcileUsers([makeEntry()], client, NO_ASSOCIATIONS);
    expect(results[0]?.status).toBe('CONFIRMED');
    expect(results[0]?.cognitoSub).toBe('sub-abc-123');
  });

  it('ALREADY_RECONCILED si sub coincide con asociación existente', async () => {
    const client = makeCognitoClient(
      new Map([
        [
          'fz-507f1f77bcf86cd799439011',
          { username: 'fz-507f1f77bcf86cd799439011', sub: 'sub-abc-123', userStatus: 'CONFIRMED' },
        ],
      ]),
    );
    const existing = new Map<string, ExistingAssociation>([
      [
        '507f1f77bcf86cd799439011',
        { cognitoUsername: 'fz-507f1f77bcf86cd799439011', cognitoSub: 'sub-abc-123' },
      ],
    ]);
    const results = await reconcileUsers([makeEntry()], client, existing);
    expect(results[0]?.status).toBe('ALREADY_RECONCILED');
  });

  it('segunda ejecución con mismo estado produce ALREADY_RECONCILED', async () => {
    const client = makeCognitoClient(
      new Map([
        [
          'fz-507f1f77bcf86cd799439011',
          { username: 'fz-507f1f77bcf86cd799439011', sub: 'sub-abc-123', userStatus: 'CONFIRMED' },
        ],
      ]),
    );
    const existing = new Map<string, ExistingAssociation>([
      [
        '507f1f77bcf86cd799439011',
        { cognitoUsername: 'fz-507f1f77bcf86cd799439011', cognitoSub: 'sub-abc-123' },
      ],
    ]);
    const r1 = await reconcileUsers([makeEntry()], client, existing);
    const r2 = await reconcileUsers([makeEntry()], client, existing);
    expect(r1[0]?.status).toBe(r2[0]?.status);
    expect(r1[0]?.cognitoSub).toBe(r2[0]?.cognitoSub);
  });
});

// ─── Usuario ausente en Cognito ───────────────────────────────────────────────

describe('usuario ausente en Cognito', () => {
  it('retorna MISSING si usuario no existe', async () => {
    const client = makeCognitoClient(new Map([['fz-507f1f77bcf86cd799439011', null]]));
    const results = await reconcileUsers([makeEntry()], client, NO_ASSOCIATIONS);
    expect(results[0]?.status).toBe('MISSING');
    expect(results[0]?.cognitoSub).toBeNull();
  });
});

// ─── Conflicto de identidad ───────────────────────────────────────────────────

describe('conflicto de identidad', () => {
  it('retorna CONFLICT si sub en Cognito difiere del registrado', async () => {
    const client = makeCognitoClient(
      new Map([
        [
          'fz-507f1f77bcf86cd799439011',
          { username: 'fz-507f1f77bcf86cd799439011', sub: 'sub-NUEVO', userStatus: 'CONFIRMED' },
        ],
      ]),
    );
    const existing = new Map<string, ExistingAssociation>([
      [
        '507f1f77bcf86cd799439011',
        { cognitoUsername: 'fz-507f1f77bcf86cd799439011', cognitoSub: 'sub-ANTERIOR' },
      ],
    ]);
    const results = await reconcileUsers([makeEntry()], client, existing);
    expect(results[0]?.status).toBe('CONFLICT');
    expect(results[0]?.reason).toContain('sub-NUEVO');
    expect(results[0]?.reason).toContain('sub-ANTERIOR');
  });

  it('no reemplaza la asociación existente automáticamente', async () => {
    const client = makeCognitoClient(
      new Map([
        [
          'fz-507f1f77bcf86cd799439011',
          { username: 'fz-507f1f77bcf86cd799439011', sub: 'sub-NUEVO', userStatus: 'CONFIRMED' },
        ],
      ]),
    );
    const existing = new Map<string, ExistingAssociation>([
      [
        '507f1f77bcf86cd799439011',
        { cognitoUsername: 'fz-507f1f77bcf86cd799439011', cognitoSub: 'sub-ANTERIOR' },
      ],
    ]);
    await reconcileUsers([makeEntry()], client, existing);
    // El mapa original no debe modificarse
    expect(existing.get('507f1f77bcf86cd799439011')?.cognitoSub).toBe('sub-ANTERIOR');
  });
});

// ─── Errores AWS simulados ────────────────────────────────────────────────────

describe('errores AWS simulados', () => {
  it('retorna ERROR si Cognito lanza excepción', async () => {
    const client = makeCognitoClient(
      new Map([['fz-507f1f77bcf86cd799439011', new Error('ServiceUnavailable')]]),
    );
    const results = await reconcileUsers([makeEntry()], client, NO_ASSOCIATIONS);
    expect(results[0]?.status).toBe('ERROR');
    expect(results[0]?.reason).toContain('ServiceUnavailable');
  });

  it('continúa con otros registros si uno falla', async () => {
    const entry2 = makeEntry({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
    });
    const client = makeCognitoClient(
      new Map<string, CognitoUserInfo | null | Error>([
        ['fz-507f1f77bcf86cd799439011', new Error('Timeout')],
        [
          'fz-507f1f77bcf86cd799439012',
          { username: 'fz-507f1f77bcf86cd799439012', sub: 'sub-ok', userStatus: 'CONFIRMED' },
        ],
      ]),
    );
    const results = await reconcileUsers([makeEntry(), entry2], client, NO_ASSOCIATIONS);
    expect(results).toHaveLength(2);
    expect(results[0]?.status).toBe('ERROR');
    expect(results[1]?.status).toBe('CONFIRMED');
  });
});

// ─── Entradas no exportadas ───────────────────────────────────────────────────

describe('entradas no exportadas', () => {
  it('omite entradas con exportedAt null', async () => {
    const client = makeCognitoClient(new Map());
    const entry = makeEntry({ exportedAt: null });
    const results = await reconcileUsers([entry], client, NO_ASSOCIATIONS);
    expect(results).toHaveLength(0);
  });
});

// ─── Resumen de reconciliación ────────────────────────────────────────────────

describe('summarizeReconciliation', () => {
  it('cuenta correctamente todas las categorías', async () => {
    const client = makeCognitoClient(
      new Map<string, CognitoUserInfo | null | Error>([
        [
          'fz-507f1f77bcf86cd799439011',
          { username: 'fz-507f1f77bcf86cd799439011', sub: 'sub-1', userStatus: 'CONFIRMED' },
        ],
        ['fz-507f1f77bcf86cd799439012', null],
        ['fz-507f1f77bcf86cd799439013', new Error('AWS error')],
      ]),
    );
    const entries = [
      makeEntry({
        mongoId: '507f1f77bcf86cd799439011',
        cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      }),
      makeEntry({
        mongoId: '507f1f77bcf86cd799439012',
        cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      }),
      makeEntry({
        mongoId: '507f1f77bcf86cd799439013',
        cognitoUsername: 'fz-507f1f77bcf86cd799439013',
      }),
    ];
    const results = await reconcileUsers(entries, client, NO_ASSOCIATIONS);
    const summary = summarizeReconciliation(results);
    expect(summary.confirmed).toBe(1);
    expect(summary.missing).toBe(1);
    expect(summary.errors).toBe(1);
    expect(summary.total).toBe(3);
  });
});
