import { z } from 'zod';

/**
 * Shared serialization module.
 *
 * Single implementation per serialization format:
 *  - CSV builder/parser with shared escaping and formula-injection protection.
 *  - JSON snapshot envelope encoder/decoder validated via zod schemas.
 */

/* -------------------------------------------------------------------------- */
/*                                   CSV                                      */
/* -------------------------------------------------------------------------- */

/**
 * Characters that can trigger formula execution in spreadsheet applications
 * (Excel, LibreOffice, Google Sheets) when a cell value begins with them.
 */
const FORMULA_TRIGGER_CHARS = ['=', '+', '-', '@', '\t', '\r'];

/**
 * Prefix used to neutralize formula-injection payloads. A leading single
 * quote forces spreadsheet apps to treat the cell as literal text.
 */
const FORMULA_ESCAPE_PREFIX = "'";

export interface CsvSerializeOptions {
  /** Field delimiter. Defaults to `,`. */
  delimiter?: string;
  /** Line terminator. Defaults to `\n`. */
  lineEnding?: string;
  /** Quote character. Defaults to `"`. */
  quote?: string;
  /**
   * Neutralize values that begin with spreadsheet formula trigger characters.
   * Defaults to `true`.
   */
  protectAgainstFormulaInjection?: boolean;
}

export interface CsvParseOptions {
  /** Field delimiter. Defaults to `,`. */
  delimiter?: string;
  /** Quote character. Defaults to `"`. */
  quote?: string;
  /**
   * Strip the leading formula-escape prefix added by the serializer.
   * Defaults to `false` (round-trip fidelity is opt-in).
   */
  unescapeFormulaInjection?: boolean;
  /**
   * When true, the first row is treated as a header row and returned
   * separately. Defaults to `false`.
   */
  hasHeader?: boolean;
}

export interface CsvParseResult {
  header: string[] | null;
  rows: string[][];
}

function isFormulaTriggered(value: string): boolean {
  if (value.length === 0) return false;
  return FORMULA_TRIGGER_CHARS.includes(value[0]);
}

/**
 * Escape a single CSV cell value.
 *
 * - Neutralizes formula injection by prefixing a single quote when the value
 *   starts with a formula trigger character.
 * - Quotes the value when it contains the delimiter, quote, CR or LF, and
 *   doubles embedded quote characters.
 */
export function escapeCsvValue(
  value: unknown,
  options: CsvSerializeOptions = {},
): string {
  const {
    delimiter = ',',
    quote = '"',
    protectAgainstFormulaInjection = true,
  } = options;

  let str = value === null || value === undefined ? '' : String(value);

  if (protectAgainstFormulaInjection && isFormulaTriggered(str)) {
    str = `${FORMULA_ESCAPE_PREFIX}${str}`;
  }

  const needsQuoting =
    str.includes(delimiter) ||
    str.includes(quote) ||
    str.includes('\n') ||
    str.includes('\r');

  if (!needsQuoting) return str;

  const escaped = str.split(quote).join(`${quote}${quote}`);
  return `${quote}${escaped}${quote}`;
}

/**
 * Serialize a single row of values into a CSV line (without line ending).
 */
export function serializeCsvRow(
  row: readonly unknown[],
  options: CsvSerializeOptions = {},
): string {
  const { delimiter = ',' } = options;
  return row.map((cell) => escapeCsvValue(cell, options)).join(delimiter);
}

/**
 * Serialize a full CSV document from rows, optionally prefixed with a header.
 */
export function serializeCsv(
  rows: readonly (readonly unknown[])[],
  options: CsvSerializeOptions & { header?: readonly unknown[] } = {},
): string {
  const { lineEnding = '\n', header } = options;
  const lines: string[] = [];

  if (header) {
    lines.push(serializeCsvRow(header, options));
  }

  for (const row of rows) {
    lines.push(serializeCsvRow(row, options));
  }

  return lines.join(lineEnding);
}

/**
 * Parse a CSV document into rows of string cells.
 *
 * Handles quoted fields, doubled quotes, embedded delimiters and newlines,
 * and both CRLF and LF line endings.
 */
export function parseCsv(
  input: string,
  options: CsvParseOptions = {},
): CsvParseResult {
  const {
    delimiter = ',',
    quote = '"',
    unescapeFormulaInjection = false,
    hasHeader = false,
  } = options;

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let fieldStarted = false;

  const pushField = () => {
    let value = currentField;
    if (
      unescapeFormulaInjection &&
      value.startsWith(FORMULA_ESCAPE_PREFIX) &&
      isFormulaTriggered(value.slice(FORMULA_ESCAPE_PREFIX.length))
    ) {
      value = value.slice(FORMULA_ESCAPE_PREFIX.length);
    }
    currentRow.push(value);
    currentField = '';
    fieldStarted = false;
  };

  const pushRow = () => {
    pushField();
    rows.push(currentRow);
    currentRow = [];
  };

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];

    if (inQuotes) {
      if (char === quote) {
        if (input[i + 1] === quote) {
          currentField += quote;
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
      continue;
    }

    if (char === quote && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (char === delimiter) {
      pushField();
      continue;
    }

    if (char === '\r') {
      if (input[i + 1] === '\n') i += 1;
      pushRow();
      continue;
    }

    if (char === '\n') {
      pushRow();
      continue;
    }

    currentField += char;
    fieldStarted = true;
  }

  // Flush trailing field/row unless the input ended exactly on a line break.
  if (currentField.length > 0 || currentRow.length > 0 || fieldStarted) {
    pushRow();
  }

  // Drop a trailing empty row produced by a final line ending.
  if (
    rows.length > 0 &&
    rows[rows.length - 1].length === 1 &&
    rows[rows.length - 1][0] === ''
  ) {
    rows.pop();
  }

  if (hasHeader) {
    const [headerRow, ...dataRows] = rows;
    return { header: headerRow ?? null, rows: dataRows };
  }

  return { header: null, rows };
}

/* -------------------------------------------------------------------------- */
/*                             Snapshot envelope                              */
/* -------------------------------------------------------------------------- */

export const SNAPSHOT_ENVELOPE_VERSION = 1 as const;

/**
 * Base envelope shape shared by all snapshot payloads.
 */
export const snapshotEnvelopeSchema = z.object({
  version: z.literal(SNAPSHOT_ENVELOPE_VERSION),
  kind: z.string().min(1),
  exportedAt: z.string().datetime(),
  payload: z.unknown(),
});

export type SnapshotEnvelope<T = unknown> = {
  version: typeof SNAPSHOT_ENVELOPE_VERSION;
  kind: string;
  exportedAt: string;
  payload: T;
};

export interface SnapshotCodecOptions<TPayload> {
  /** Logical kind identifier for the snapshot (e.g. `contracts`). */
  kind: string;
  /** Zod schema validating the payload. */
  payloadSchema: z.ZodType<TPayload>;
  /** Optional clock override for deterministic tests. */
  now?: () => Date;
}

export class SnapshotValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(message: string, issues: z.ZodIssue[]) {
    super(message);
    this.name = 'SnapshotValidationError';
    this.issues = issues;
  }
}

/**
 * Encode a payload into a validated JSON snapshot envelope string.
 */
export function encodeSnapshot<TPayload>(
  payload: TPayload,
  options: SnapshotCodecOptions<TPayload>,
): string {
  const parsed = options.payloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new SnapshotValidationError(
      `Invalid snapshot payload for kind "${options.kind}"`,
      parsed.error.issues,
    );
  }

  const envelope: SnapshotEnvelope<TPayload> = {
    version: SNAPSHOT_ENVELOPE_VERSION,
    kind: options.kind,
    exportedAt: (options.now ? options.now() : new Date()).toISOString(),
    payload: parsed.data,
  };

  return JSON.stringify(envelope);
}

/**
 * Decode and validate a JSON snapshot envelope string.
 *
 * Rejects malformed JSON, unknown envelope versions, mismatched kinds, and
 * payloads that fail the provided zod schema.
 */
export function decodeSnapshot<TPayload>(
  input: string,
  options: SnapshotCodecOptions<TPayload>,
): SnapshotEnvelope<TPayload> {
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (error) {
    throw new SnapshotValidationError(
      `Snapshot is not valid JSON: ${(error as Error).message}`,
      [],
    );
  }

  const envelopeResult = snapshotEnvelopeSchema.safeParse(raw);
  if (!envelopeResult.success) {
    throw new SnapshotValidationError(
      'Snapshot envelope failed validation',
      envelopeResult.error.issues,
    );
  }

  const envelope = envelopeResult.data;

  if (envelope.kind !== options.kind) {
    throw new SnapshotValidationError(
      `Snapshot kind mismatch: expected "${options.kind}", received "${envelope.kind}"`,
      [],
    );
  }

  const payloadResult = options.payloadSchema.safeParse(envelope.payload);
  if (!payloadResult.success) {
    throw new SnapshotValidationError(
      `Invalid snapshot payload for kind "${options.kind}"`,
      payloadResult.error.issues,
    );
  }

  return {
    version: SNAPSHOT_ENVELOPE_VERSION,
    kind: envelope.kind,
    exportedAt: envelope.exportedAt,
    payload: payloadResult.data,
  };
}

/**
 * Convenience helper to build a codec bound to a kind and payload schema.
 */
export function createSnapshotCodec<TPayload>(
  options: SnapshotCodecOptions<TPayload>,
) {
  return {
    encode: (payload: TPayload) => encodeSnapshot(payload, options),
    decode: (input: string) => decodeSnapshot(input, options),
  };
}