/**
 * check-import-status.test.ts — Pruebas del comando de estado del Import Job.
 *
 * Usa mocks del SDK de Cognito — ninguna llamada real a AWS.
 * Verifica que solo se invoca DescribeUserImportJob (lectura).
 * No invoca CreateUserImportJob, StartUserImportJob ni ninguna API de escritura.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  describeImportJob,
  loadExportManifest,
  verifyAwsAccount,
  COGNITO_DEV_AWS_ACCOUNT_ID,
  type ImportJobStatusResult,
} from '../../scripts/migration/cognito/check-import-status.js';
import type { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';

// ─── Setup / teardown ─────────────────────────────────────────────────────────

let testDir: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-status-test-'));
  await mkdir(join(testDir, 'batch-test'));
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function writeManifest(batchDir: string, data: Record<string, unknown>): Promise<void> {
  await writeFile(join(batchDir, 'export-manifest.json'), JSON.stringify(data), 'utf-8');
}

function makeMockClient(jobData: {
  Status: string;
  ImportedUsers?: number;
  FailedUsers?: number;
  SkippedUsers?: number;
  CompletionMessage?: string;
  JobId?: string;
}): { client: CognitoIdentityProviderClient; sendMock: ReturnType<typeof vi.fn> } {
  const sendMock = vi.fn().mockImplementation((cmd: unknown) => {
    // Extraer el JobId del comando para devolverlo en la respuesta
    const input = (cmd as { input?: { JobId?: string } }).input;
    const jobId = input?.JobId ?? jobData.JobId ?? 'import-LRSr5CESBq';
    return Promise.resolve({
      UserImportJob: {
        JobId: jobId,
        Status: jobData.Status,
        ImportedUsers: jobData.ImportedUsers ?? 0,
        FailedUsers: jobData.FailedUsers ?? 0,
        SkippedUsers: jobData.SkippedUsers ?? 0,
        CompletionMessage: jobData.CompletionMessage ?? null,
      },
    });
  });
  return {
    client: { send: sendMock } as unknown as CognitoIdentityProviderClient,
    sendMock,
  };
}

// ─── loadExportManifest ───────────────────────────────────────────────────────

describe('loadExportManifest', () => {
  it('carga un manifest válido con jobId', async () => {
    const batchDir = join(testDir, 'batch-test');
    await writeManifest(batchDir, {
      jobId: 'import-LRSr5CESBq',
      planId: 'plan-001',
      planDigest: 'a'.repeat(64),
      exportedCount: 1,
    });
    const manifest = loadExportManifest(batchDir);
    expect(manifest.jobId).toBe('import-LRSr5CESBq');
    expect(manifest.planId).toBe('plan-001');
    expect(manifest.exportedCount).toBe(1);
  });

  it('carga un manifest válido sin jobId', async () => {
    const batchDir = join(testDir, 'batch-test');
    await writeManifest(batchDir, {
      planId: 'plan-001',
      planDigest: 'a'.repeat(64),
      exportedCount: 1,
    });
    const manifest = loadExportManifest(batchDir);
    expect(manifest.jobId).toBeUndefined();
  });

  it('lanza si el directorio no existe', () => {
    expect(() => loadExportManifest(join(testDir, 'no-existe'))).toThrow('export-manifest.json');
  });

  it('lanza si el manifest no es JSON válido', async () => {
    const batchDir = join(testDir, 'batch-test');
    await writeFile(join(batchDir, 'export-manifest.json'), 'no-es-json', 'utf-8');
    expect(() => loadExportManifest(batchDir)).toThrow('JSON');
  });

  it('lanza si falta planId', async () => {
    const batchDir = join(testDir, 'batch-test');
    await writeManifest(batchDir, { planDigest: 'a'.repeat(64), exportedCount: 1 });
    expect(() => loadExportManifest(batchDir)).toThrow('planId');
  });
});

// ─── describeImportJob — estados ──────────────────────────────────────────────

describe('describeImportJob — estado Succeeded sin errores', () => {
  it('retorna SUCCEEDED cuando no hay filas fallidas ni omitidas', async () => {
    const { client } = makeMockClient({ Status: 'Succeeded', ImportedUsers: 1 });
    const result = await describeImportJob(
      'import-LRSr5CESBq',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('SUCCEEDED');
    expect(result.importedUsers).toBe(1);
    expect(result.failedUsers).toBe(0);
    expect(result.skippedUsers).toBe(0);
  });
});

describe('describeImportJob — NEEDS_REVIEW cuando hay filas fallidas', () => {
  it('retorna NEEDS_REVIEW cuando failedUsers > 0 (regresión import-LRSr5CESBq)', async () => {
    // Reproduce el estado del piloto real: 1 fila fallida (CloudWatch line 2)
    const { client } = makeMockClient({
      Status: 'Succeeded',
      ImportedUsers: 0,
      FailedUsers: 1,
      CompletionMessage:
        'The User Attributes does not set any of the auto verified attributes to verified.',
    });
    const result = await describeImportJob(
      'import-LRSr5CESBq',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('NEEDS_REVIEW');
    expect(result.failedUsers).toBe(1);
    expect(result.rawStatus).toBe('Succeeded');
  });

  it('retorna NEEDS_REVIEW cuando skippedUsers > 0', async () => {
    const { client } = makeMockClient({ Status: 'Succeeded', ImportedUsers: 2, SkippedUsers: 1 });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('NEEDS_REVIEW');
    expect(result.skippedUsers).toBe(1);
  });
});

describe('describeImportJob — estados en progreso y terminales', () => {
  it('retorna IN_PROGRESS para estado InProgress', async () => {
    const { client } = makeMockClient({ Status: 'InProgress' });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('IN_PROGRESS');
  });

  it('retorna PENDING para estado Pending', async () => {
    const { client } = makeMockClient({ Status: 'Pending' });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('PENDING');
  });

  it('retorna FAILED para estado Failed', async () => {
    const { client } = makeMockClient({ Status: 'Failed' });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('FAILED');
  });

  it('retorna STOPPED para estado Stopped', async () => {
    const { client } = makeMockClient({ Status: 'Stopped' });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('STOPPED');
  });

  it('retorna UNKNOWN para estado no reconocido', async () => {
    const { client } = makeMockClient({ Status: 'SomeNewStatus' });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('UNKNOWN');
    expect(result.rawStatus).toBe('SomeNewStatus');
  });
});

describe('describeImportJob — solo lectura', () => {
  it('solo invoca send una vez (DescribeUserImportJob)', async () => {
    const { client } = makeMockClient({ Status: 'Succeeded', ImportedUsers: 1 });
    await describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', client);
    const { client: c2, sendMock } = makeMockClient({ Status: 'Succeeded', ImportedUsers: 1 });
    await describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', c2);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('el comando enviado es DescribeUserImportJobCommand (no Create ni Start)', async () => {
    const { DescribeUserImportJobCommand } =
      await import('@aws-sdk/client-cognito-identity-provider');
    const { client: c3, sendMock: sendFn } = makeMockClient({ Status: 'Succeeded' });
    await describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', c3);
    const callArg: unknown = (sendFn.mock.calls[0] as unknown[])[0];
    expect(callArg).toBeInstanceOf(DescribeUserImportJobCommand);
  });

  it('lanza si DescribeUserImportJob no retorna datos del job', async () => {
    const client = {
      send: vi.fn().mockResolvedValue({ UserImportJob: undefined }),
    } as unknown as CognitoIdentityProviderClient;
    await expect(
      describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', client),
    ).rejects.toThrow('DescribeUserImportJob');
  });

  it('propaga errores de red sin exponer credenciales', async () => {
    const client = {
      send: vi.fn().mockRejectedValue(new Error('Network error')),
    } as unknown as CognitoIdentityProviderClient;
    await expect(
      describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', client),
    ).rejects.toThrow('Network error');
  });
});

describe('describeImportJob — no expone URL prefirmada', () => {
  it('el resultado no contiene PreSignedUrl', async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        UserImportJob: {
          JobId: 'import-test',
          Status: 'Succeeded',
          ImportedUsers: 1,
          FailedUsers: 0,
          SkippedUsers: 0,
          PreSignedUrl: 'https://s3.amazonaws.com/bucket/key?X-Amz-Signature=secret',
        },
      }),
    } as unknown as CognitoIdentityProviderClient;
    const result: ImportJobStatusResult = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    // El resultado no debe exponer la URL prefirmada
    expect(JSON.stringify(result)).not.toContain('PreSignedUrl');
    expect(JSON.stringify(result)).not.toContain('X-Amz-Signature');
  });
});

// ─── AUTH-MIG-06B bloqueante 3: --job-id, STS y validación de respuesta ───────

import type { STSClient } from '@aws-sdk/client-sts';

describe('loadExportManifest — --job-id sin manifest (import-LRSr5CESBq)', () => {
  it('carga manifest sin jobId y no lanza (jobId queda undefined)', async () => {
    const batchDir = join(testDir, 'batch-test');
    await writeManifest(batchDir, {
      planId: 'plan-279cce33',
      planDigest: 'eabc00b0' + 'a'.repeat(56),
      exportedCount: 1,
      // sin jobId — simula el manifest histórico del piloto
    });
    const manifest = loadExportManifest(batchDir);
    expect(manifest.jobId).toBeUndefined();
    expect(manifest.planId).toBe('plan-279cce33');
  });
});

describe('describeImportJob — --job-id directo sin manifest', () => {
  it('consulta import-LRSr5CESBq directamente por jobId sin necesitar manifest', async () => {
    // Simula el job histórico con JobId y UserPoolId en la respuesta
    const sendMock = vi.fn().mockResolvedValue({
      UserImportJob: {
        JobId: 'import-LRSr5CESBq',
        UserPoolId: 'us-west-2_pIZfZtFpx',
        Status: 'Succeeded',
        ImportedUsers: 0,
        FailedUsers: 1,
        SkippedUsers: 0,
        CompletionMessage:
          'The User Attributes does not set any of the auto verified attributes to verified.',
      },
    });
    const directClient = { send: sendMock } as unknown as CognitoIdentityProviderClient;
    const result = await describeImportJob(
      'import-LRSr5CESBq',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      directClient,
    );
    expect(result.status).toBe('NEEDS_REVIEW');
    expect(result.jobId).toBe('import-LRSr5CESBq');
    expect(result.failedUsers).toBe(1);
  });
});

describe('describeImportJob — validación de respuesta AWS', () => {
  it('lanza si la respuesta tiene UserPoolId diferente al solicitado', async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        UserImportJob: {
          JobId: 'import-test',
          UserPoolId: 'us-west-2_OTRO',
          Status: 'Succeeded',
          ImportedUsers: 1,
          FailedUsers: 0,
          SkippedUsers: 0,
        },
      }),
    } as unknown as CognitoIdentityProviderClient;
    await expect(
      describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', client),
    ).rejects.toThrow('UserPool');
  });

  it('lanza si la respuesta tiene JobId diferente al solicitado', async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        UserImportJob: {
          JobId: 'import-OTRO',
          UserPoolId: 'us-west-2_pIZfZtFpx',
          Status: 'Succeeded',
          ImportedUsers: 1,
          FailedUsers: 0,
          SkippedUsers: 0,
        },
      }),
    } as unknown as CognitoIdentityProviderClient;
    await expect(
      describeImportJob('import-test', 'us-west-2_pIZfZtFpx', 'us-west-2', client),
    ).rejects.toThrow('JobId');
  });

  it('acepta respuesta sin UserPoolId ni JobId (campos opcionales en SDK)', async () => {
    const client = {
      send: vi.fn().mockResolvedValue({
        UserImportJob: {
          Status: 'Succeeded',
          ImportedUsers: 1,
          FailedUsers: 0,
          SkippedUsers: 0,
        },
      }),
    } as unknown as CognitoIdentityProviderClient;
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('SUCCEEDED');
  });
});

describe('verifyAwsAccount — verificación STS', () => {
  it('retorna accountId, userId y arn cuando STS responde con la cuenta DEV correcta', async () => {
    const stsClient = {
      send: vi.fn().mockResolvedValue({
        Account: COGNITO_DEV_AWS_ACCOUNT_ID,
        UserId: 'AIDAEXAMPLE',
        Arn: `arn:aws:iam::${COGNITO_DEV_AWS_ACCOUNT_ID}:user/ops`,
      }),
    } as unknown as STSClient;
    const result = await verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient);
    expect(result.accountId).toBe(COGNITO_DEV_AWS_ACCOUNT_ID);
    expect(result.userId).toBe('AIDAEXAMPLE');
  });

  it('lanza si STS no retorna Account', async () => {
    const stsClient = {
      send: vi.fn().mockResolvedValue({ UserId: 'AIDAEXAMPLE', Arn: 'arn:aws:...' }),
    } as unknown as STSClient;
    await expect(
      verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient),
    ).rejects.toThrow('Account');
  });

  it('lanza si STS retorna error de red', async () => {
    const stsClient = {
      send: vi.fn().mockRejectedValue(new Error('Network error')),
    } as unknown as STSClient;
    await expect(
      verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient),
    ).rejects.toThrow('Network error');
  });

  it('el resultado no expone credenciales ni tokens', async () => {
    const stsClient = {
      send: vi.fn().mockResolvedValue({
        Account: COGNITO_DEV_AWS_ACCOUNT_ID,
        UserId: 'AIDAEXAMPLE',
        Arn: `arn:aws:iam::${COGNITO_DEV_AWS_ACCOUNT_ID}:user/ops`,
      }),
    } as unknown as STSClient;
    const result = await verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('AccessKey');
    expect(serialized).not.toContain('SecretKey');
    expect(serialized).not.toContain('SessionToken');
  });
});

// ─── FIX AUTH-MIG-06B hallazgo 1: verificación estricta de cuenta AWS ─────────────────

describe('verifyAwsAccount — comparación contra cuenta DEV autorizada', () => {
  it('lanza si la cuenta activa no es la DEV autorizada', async () => {
    const stsClient = {
      send: vi.fn().mockResolvedValue({
        Account: '999999999999',
        UserId: 'AIDAOTHER',
        Arn: 'arn:aws:iam::999999999999:user/ops',
      }),
    } as unknown as STSClient;
    await expect(
      verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient),
    ).rejects.toThrow('no es la cuenta DEV autorizada');
  });

  it('el mensaje de error no expone la cuenta DEV autorizada completa', async () => {
    const stsClient = {
      send: vi.fn().mockResolvedValue({
        Account: '999999999999',
        UserId: 'AIDAOTHER',
        Arn: 'arn:aws:iam::999999999999:user/ops',
      }),
    } as unknown as STSClient;
    let errorMessage = '';
    try {
      await verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient);
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : '';
    }
    // El mensaje expone la cuenta activa (para diagnóstico) pero no la esperada
    expect(errorMessage).toContain('999999999999');
    expect(errorMessage).not.toContain(COGNITO_DEV_AWS_ACCOUNT_ID);
  });

  it('acepta la cuenta DEV exacta', async () => {
    const stsClient = {
      send: vi.fn().mockResolvedValue({
        Account: COGNITO_DEV_AWS_ACCOUNT_ID,
        UserId: 'AIDAEXAMPLE',
        Arn: `arn:aws:iam::${COGNITO_DEV_AWS_ACCOUNT_ID}:user/ops`,
      }),
    } as unknown as STSClient;
    const result = await verifyAwsAccount('us-west-2', COGNITO_DEV_AWS_ACCOUNT_ID, stsClient);
    expect(result.accountId).toBe(COGNITO_DEV_AWS_ACCOUNT_ID);
  });

  it('COGNITO_DEV_AWS_ACCOUNT_ID tiene el valor correcto', () => {
    expect(COGNITO_DEV_AWS_ACCOUNT_ID).toBe('191127002560');
  });
});

// ─── FIX AUTH-MIG-06B hallazgo 2: SUCCEEDED_ZERO_IMPORTED ───────────────────────────────

describe('describeImportJob — SUCCEEDED_ZERO_IMPORTED', () => {
  it('retorna SUCCEEDED_ZERO_IMPORTED cuando Succeeded con importedUsers=0', async () => {
    const { client } = makeMockClient({ Status: 'Succeeded', ImportedUsers: 0 });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('SUCCEEDED_ZERO_IMPORTED');
    expect(result.importedUsers).toBe(0);
    expect(result.rawStatus).toBe('Succeeded');
  });

  it('retorna SUCCEEDED cuando Succeeded con importedUsers=1', async () => {
    const { client } = makeMockClient({ Status: 'Succeeded', ImportedUsers: 1 });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('SUCCEEDED');
    expect(result.importedUsers).toBe(1);
  });

  it('retorna NEEDS_REVIEW (no SUCCEEDED_ZERO_IMPORTED) cuando hay fallidos aunque importados=0', async () => {
    // NEEDS_REVIEW tiene prioridad sobre SUCCEEDED_ZERO_IMPORTED
    const { client } = makeMockClient({
      Status: 'Succeeded',
      ImportedUsers: 0,
      FailedUsers: 1,
    });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('NEEDS_REVIEW');
  });

  it('retorna SUCCEEDED_ZERO_IMPORTED para lote parcialmente procesado con 0 importados', async () => {
    // Simula un job donde AWS reportó Succeeded pero no importó ninguna fila
    const { client } = makeMockClient({
      Status: 'Succeeded',
      ImportedUsers: 0,
      FailedUsers: 0,
      SkippedUsers: 0,
    });
    const result = await describeImportJob(
      'import-test',
      'us-west-2_pIZfZtFpx',
      'us-west-2',
      client,
    );
    expect(result.status).toBe('SUCCEEDED_ZERO_IMPORTED');
    expect(result.rawStatus).toBe('Succeeded');
  });
});
