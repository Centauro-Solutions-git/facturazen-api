/**
 * Clasificación de líneas de detalle como servicio o mercancía según el primer dígito
 * del código CAByS (Catálogo de Bienes y Servicios del BCCR).
 *
 * Fundamento normativo: Anexo 1 v4.4, págs. 50–52.
 * Las validaciones de los campos TotalServGravados, TotalMercanciasGravadas y sus
 * variantes establecen explícitamente:
 *
 * - Servicio: "códigos que empiecen con: 5,6,7,8,9 del CAByS"
 *   (pág. 50 — TotalServGravados; pág. 51 — TotalServExentos, TotalServNoSujeto;
 *    pág. 51 — TotalServExonerado)
 *
 * - Mercancía: "códigos que empiecen con: 0,1,2,3,4 del CAByS"
 *   (pág. 51 — TotalMercanciasGravadas; pág. 52 — TotalMercanciasExentas,
 *    TotalMercExonerada, TotalMercNoSujeta)
 *
 * El código CAByS tiene 13 dígitos (String 13, pág. 26). El primer dígito determina
 * la clasificación. No existen excepciones documentadas en el Anexo 1 v4.4.
 *
 * Estado normativo: VERIFICADA.
 */

/** Tipo de clasificación de una línea de detalle según CAByS. */
export type ClasificacionCABYS = 'SERVICIO' | 'MERCANCIA';

/**
 * Dígitos iniciales del código CAByS que corresponden a servicios.
 * Fundamento: Anexo 1 v4.4, pág. 50 — "códigos que empiecen con: 5,6,7,8,9 del CAByS".
 */
const DIGITOS_SERVICIO = new Set(['5', '6', '7', '8', '9']);

/**
 * Dígitos iniciales del código CAByS que corresponden a mercancías.
 * Fundamento: Anexo 1 v4.4, pág. 51 — "códigos que empiecen con: 0,1,2,3,4 del CAByS".
 */
const DIGITOS_MERCANCIA = new Set(['0', '1', '2', '3', '4']);

/**
 * Valida que un código CAByS tenga el formato correcto.
 *
 * El Anexo 1 v4.4 (pág. 26) define CodigoCABYS como String(13).
 * La validación de Hacienda exige al menos 12 dígitos en FEE para mercancías.
 * Para clasificación, se requiere al menos 1 dígito (el primero).
 *
 * Se acepta cualquier string de 1 a 13 caracteres numéricos para permitir
 * códigos de prueba y variantes de longitud. La validación estricta de 13 dígitos
 * es responsabilidad del servicio de emisión (XML).
 */
export function esCodigoCABYSValido(codigo: string): boolean {
  return /^\d{1,13}$/.test(codigo);
}

/**
 * Clasifica un código CAByS como servicio o mercancía según el primer dígito.
 *
 * Fundamento: Anexo 1 v4.4, págs. 50–52.
 * - Primer dígito 5,6,7,8,9 → SERVICIO
 * - Primer dígito 0,1,2,3,4 → MERCANCIA
 *
 * @throws Error si el código es vacío o el primer dígito no es numérico.
 *   En producción, el código debe haber sido validado con `esCodigoCABYSValido` antes.
 */
export function clasificarCABYS(codigoCABYS: string): ClasificacionCABYS {
  const primerDigito = codigoCABYS[0];
  if (primerDigito === undefined || primerDigito === '') {
    throw new Error(`Código CAByS vacío o inválido: '${codigoCABYS}'`);
  }
  if (DIGITOS_SERVICIO.has(primerDigito)) return 'SERVICIO';
  if (DIGITOS_MERCANCIA.has(primerDigito)) return 'MERCANCIA';
  throw new Error(
    `Primer dígito del código CAByS '${primerDigito}' no es numérico (0–9). Código: '${codigoCABYS}'`,
  );
}
