/**
 * Estado de verificación normativa de cada regla, catálogo o condición
 * frente al documento oficial del Ministerio de Hacienda de Costa Rica:
 * "Anexos y Estructuras v4.4" (ANEXOS_Y_ESTRUCTURAS_V4.4.pdf).
 *
 * Restricción de producción (ADR-001, Decisión 4):
 * Ninguna regla en estado INFERIDA, CONFLICTIVA o PENDIENTE puede ejecutarse
 * como cálculo tributario confirmado en producción.
 */
export const NORMATIVE_STATUSES = ['VERIFICADA', 'INFERIDA', 'CONFLICTIVA', 'PENDIENTE'] as const;

export type NormativeStatus = (typeof NORMATIVE_STATUSES)[number];

/**
 * Referencia documental trazable hacia la fuente normativa oficial.
 */
export interface NormativeReference {
  /** Documento fuente oficial (siempre Anexo y Estructuras v4.4 de Hacienda). */
  readonly document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf';
  /** Páginas del PDF oficial donde se fundamenta la regla o catálogo. */
  readonly pages: readonly number[];
  /** Notas técnicas, llamadas al pie o ítems de bitácora del documento oficial. */
  readonly sectionOrNote: string;
  /** Estado de verificación normativa. */
  readonly status: NormativeStatus;
  /** Identificador de ambigüedad asociada en docs/normativa/ambiguedades.md, si aplica. */
  readonly ambiguityId?:
    | 'AMB-01'
    | 'AMB-02'
    | 'AMB-03'
    | 'AMB-04'
    | 'AMB-05'
    | 'AMB-06'
    | 'AMB-07'
    | 'AMB-08'
    | 'AMB-FEE-01'
    | 'AMB-5C-01'
    | 'AMB-5D-01'
    | 'AMB-SIN-IVA-01'
    | 'AMB-MULTI-IVA-01';
}
