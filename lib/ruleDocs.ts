import type { AlertRuleType } from '@/types'

/**
 * Inline reference copy for each alert rule type, shown in the RuleBuilder
 * docs drawer. Keep the semantics in line with GLOSSARY.md and docs/ALERT_RULES.md.
 */
export interface RuleDoc {
  summary: string
  /** Parameter explanations rendered as a table. */
  parameters: { name: string; description: string }[]
  /** Relative link to the core rule reference section. */
  docsHref: string
}

export const ALERT_RULES_DOC_BASE = '/docs/ALERT_RULES.md'

export const RULE_DOCS: Record<AlertRuleType, RuleDoc> = {
  AnyTransaction: {
    summary: 'Fires for every transaction that touches the contract. Use it for broad activity monitoring.',
    parameters: [],
    docsHref: `${ALERT_RULES_DOC_BASE}#anytransaction`,
  },
  LargeTransfer: {
    summary:
      'Fires when a transfer amount is greater than or equal to the threshold. Thresholds are inclusive, and each transfer is counted on its own, not summed per account.',
    parameters: [
      { name: 'Asset', description: 'Optional SAC/token contract ID. Leave empty to measure XLM.' },
      { name: 'Threshold', description: 'Minimum amount in XLM, or in token units when an asset is set. Inclusive.' },
    ],
    docsHref: `${ALERT_RULES_DOC_BASE}#largetransfer`,
  },
  FunctionCalled: {
    summary: 'Fires when any of the listed contract functions is invoked.',
    parameters: [{ name: 'Function name', description: 'Exact exported function name. Add several to match any of them.' }],
    docsHref: `${ALERT_RULES_DOC_BASE}#functioncalled`,
  },
  AdminFunctionCalled: {
    summary: 'Fires when an admin-only function is invoked. Admin functions are the ones the contract spec marks as privileged.',
    parameters: [],
    docsHref: `${ALERT_RULES_DOC_BASE}#adminfunctioncalled`,
  },
  TransactionFailed: {
    summary: 'Fires for transactions that were submitted but did not succeed on-chain.',
    parameters: [],
    docsHref: `${ALERT_RULES_DOC_BASE}#transactionfailed`,
  },
  HighFee: {
    summary: 'Fires when a transaction fee is greater than or equal to the threshold.',
    parameters: [
      { name: 'Threshold (stroops)', description: 'Inclusive fee limit in stroops. 1 XLM = 10,000,000 stroops.' },
    ],
    docsHref: `${ALERT_RULES_DOC_BASE}#highfee`,
  },
  SorobanInvocation: {
    summary: 'Fires on any Soroban contract invocation for this contract.',
    parameters: [],
    docsHref: `${ALERT_RULES_DOC_BASE}#sorobaninvocation`,
  },
  InsufficientFunds: {
    summary: 'Fires when a transaction fails because an account lacked the funds it needed.',
    parameters: [],
    docsHref: `${ALERT_RULES_DOC_BASE}#insufficientfunds`,
  },
  SourceAccountMatch: {
    summary: 'Fires when a transaction originates from the given source account (G… address).',
    parameters: [{ name: 'Source account', description: 'Stellar account address that must match the transaction source.' }],
    docsHref: `${ALERT_RULES_DOC_BASE}#sourceaccountmatch`,
  },
  MultiSigThreshold: {
    summary:
      'Fires when the transaction envelope carries more than min_signers decorated signature entries. Counts signatures attached to the submitted envelope (not the account\'s configured signers); for fee-bump transactions, signatures on both the outer fee-bump envelope and the inner transaction envelope are counted.',
    parameters: [
      {
        name: 'Minimum signers (min_signers)',
        description:
          'Whole number greater than 0. The rule fires only when the envelope signature count is strictly greater than this value.',
      },
    ],
    docsHref: `${ALERT_RULES_DOC_BASE}#multisigthreshold`,
  },
  TimeWindow: {
    summary: 'Fires only when a transaction occurs inside the configured UTC hours or weekdays.',
    parameters: [
      { name: 'Hours (UTC)', description: 'Start and end hour, 0–23. Ranges may wrap past midnight.' },
      { name: 'Weekdays', description: 'Days on which the rule may fire.' },
    ],
    docsHref: `${ALERT_RULES_DOC_BASE}#timewindow`,
  },
  LedgerSequenceRange: {
    summary:
      'Fires when the transaction\'s ledger sequence falls within the configured inclusive range.',
    parameters: [
      { name: 'From ledger', description: 'Inclusive lower bound of the ledger sequence range.' },
      { name: 'To ledger', description: 'Inclusive upper bound; must be greater than or equal to the from ledger.' },
    ],
    docsHref: `${ALERT_RULES_DOC_BASE}#ledgersequencerange`,
  },
}

/** Fallback copy for rule types that have no entry yet (e.g. a newer core version). */
export const FALLBACK_RULE_DOC: RuleDoc = {
  summary:
    'No detailed documentation is available for this rule type yet. Check the alert rule reference for its parameters.',
  parameters: [],
  docsHref: ALERT_RULES_DOC_BASE,
}

export function getRuleDoc(type: string): RuleDoc {
  return (RULE_DOCS as Record<string, RuleDoc | undefined>)[type] ?? FALLBACK_RULE_DOC
}
