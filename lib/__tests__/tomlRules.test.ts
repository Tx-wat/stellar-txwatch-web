import { describe, it, expect } from 'vitest'
import { parseRulesToml } from '../tomlRules'
import { exportRulesToToml } from '../format'
import type { AlertRule } from '@/types'

/** A TOML document from lines, with the trailing newline the exporter writes. */
const toml = (...lines: string[]) => lines.join('\n') + '\n'

const ACCOUNT = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7'

/** One canonical rule for every rule type the schema knows. */
const VARIANTS: [string, AlertRule][] = [
  ['AnyTransaction', { type: 'AnyTransaction' }],
  ['LargeTransfer (XLM threshold)', { type: 'LargeTransfer', threshold_xlm: 10000 }],
  ['LargeTransfer (asset threshold)', { type: 'LargeTransfer', asset: 'USDC', threshold: 2500.5 }],
  ['FunctionCalled', { type: 'FunctionCalled', function_name: 'transfer' }],
  ['AdminFunctionCalled', { type: 'AdminFunctionCalled', function_names: ['set_admin', 'upgrade'] }],
  ['TransactionFailed', { type: 'TransactionFailed' }],
  ['HighFee', { type: 'HighFee', threshold_stroops: 1000000 }],
  ['SorobanInvocation', { type: 'SorobanInvocation' }],
  ['InsufficientFunds', { type: 'InsufficientFunds' }],
  ['SourceAccountMatch', { type: 'SourceAccountMatch', source_account: ACCOUNT }],
  ['TimeWindow', { type: 'TimeWindow', hours_utc: [0, 1, 22, 23], weekdays: [5, 6], wrap_rule: 'LargeTransfer' }],
]

describe('tomlRules — round trip', () => {
  it.each(VARIANTS)('%s survives export then import unchanged', (_label, rule) => {
    expect(parseRulesToml(exportRulesToToml([rule]))).toEqual({ rules: [rule], skipped: 0 })
  })

  it('keeps a named rule’s name', () => {
    const rule: AlertRule = { type: 'HighFee', name: 'Fee spike', threshold_stroops: 500 }
    expect(parseRulesToml(exportRulesToToml([rule]))).toEqual({ rules: [rule], skipped: 0 })
  })

  it('keeps the whole corpus, in order, when exported together', () => {
    const rules = VARIANTS.map(([, rule]) => rule)
    expect(parseRulesToml(exportRulesToToml(rules))).toEqual({ rules, skipped: 0 })
  })

  it('keeps every rule type once each, so no variant goes untested', () => {
    const types = new Set(VARIANTS.map(([, rule]) => rule.type))
    expect([...types].sort()).toEqual(
      [
        'AdminFunctionCalled',
        'AnyTransaction',
        'FunctionCalled',
        'HighFee',
        'InsufficientFunds',
        'LargeTransfer',
        'SorobanInvocation',
        'SourceAccountMatch',
        'TimeWindow',
        'TransactionFailed',
      ].sort(),
    )
  })

  it('keeps awkward text in names and values', () => {
    const rules: AlertRule[] = [
      { type: 'AnyTransaction', name: 'Say "hi"' },
      { type: 'AnyTransaction', name: 'a = b' },
      { type: 'AnyTransaction', name: 'trailing # not a comment' },
      { type: 'AnyTransaction', name: 'C:\\temp\\file' },
      { type: 'AnyTransaction', name: 'Überweisung ✓' },
      { type: 'FunctionCalled', function_name: 'say "hi"' },
      { type: 'AdminFunctionCalled', function_names: ['say "hi"', 'plain'] },
    ]
    expect(parseRulesToml(exportRulesToToml(rules))).toEqual({ rules, skipped: 0 })
  })

  it('is stable: exporting what was imported gives the same text', () => {
    const rules = VARIANTS.map(([, rule]) => rule)
    const once = exportRulesToToml(rules)
    expect(exportRulesToToml(parseRulesToml(once).rules)).toBe(once)
  })

  it('imports an exported snippet with Windows line endings', () => {
    const rules = VARIANTS.map(([, rule]) => rule)
    const crlf = exportRulesToToml(rules).replace(/\n/g, '\r\n')
    expect(parseRulesToml(crlf)).toEqual({ rules, skipped: 0 })
  })

  it('round-trips the "no rules" export as no rules', () => {
    expect(exportRulesToToml([])).toBe('# No rules configured\n')
    expect(parseRulesToml(exportRulesToToml([]))).toEqual({ rules: [], skipped: 0 })
  })
})

describe('tomlRules — serializer output', () => {
  it('writes an empty list as a comment', () => {
    expect(exportRulesToToml([])).toBe('# No rules configured\n')
  })

  it('writes a rule with no fields beyond its type', () => {
    expect(exportRulesToToml([{ type: 'AnyTransaction' }])).toBe(toml('[[rules]]', 'type = "AnyTransaction"'))
  })

  it('writes the name straight after the type', () => {
    expect(exportRulesToToml([{ type: 'TransactionFailed', name: 'Failures' }])).toBe(
      toml('[[rules]]', 'type = "TransactionFailed"', 'name = "Failures"'),
    )
  })

  it('escapes double quotes in names', () => {
    expect(exportRulesToToml([{ type: 'AnyTransaction', name: 'Say "hi"' }])).toBe(
      toml('[[rules]]', 'type = "AnyTransaction"', 'name = "Say \\"hi\\""'),
    )
  })

  it('leaves out an empty name', () => {
    expect(exportRulesToToml([{ type: 'AnyTransaction', name: '' }])).toBe(toml('[[rules]]', 'type = "AnyTransaction"'))
  })

  it('writes a LargeTransfer XLM threshold', () => {
    expect(exportRulesToToml([{ type: 'LargeTransfer', threshold_xlm: 10000 }])).toBe(
      toml('[[rules]]', 'type = "LargeTransfer"', 'threshold_xlm = 10000'),
    )
  })

  it('writes a LargeTransfer asset with its threshold', () => {
    expect(exportRulesToToml([{ type: 'LargeTransfer', asset: 'USDC', threshold: 2500.5 }])).toBe(
      toml('[[rules]]', 'type = "LargeTransfer"', 'asset = "USDC"', 'threshold = 2500.5'),
    )
  })

  it('prefers the asset form when a LargeTransfer has both', () => {
    expect(exportRulesToToml([{ type: 'LargeTransfer', asset: 'USDC', threshold: 5, threshold_xlm: 9 }])).toBe(
      toml('[[rules]]', 'type = "LargeTransfer"', 'asset = "USDC"', 'threshold = 5'),
    )
  })

  it('writes an asset without a threshold as just the asset', () => {
    expect(exportRulesToToml([{ type: 'LargeTransfer', asset: 'USDC' }])).toBe(
      toml('[[rules]]', 'type = "LargeTransfer"', 'asset = "USDC"'),
    )
  })

  it('writes a function name', () => {
    expect(exportRulesToToml([{ type: 'FunctionCalled', function_name: 'transfer' }])).toBe(
      toml('[[rules]]', 'type = "FunctionCalled"', 'function_name = "transfer"'),
    )
  })

  it('writes function names as an inline array', () => {
    expect(exportRulesToToml([{ type: 'AdminFunctionCalled', function_names: ['set_admin', 'upgrade'] }])).toBe(
      toml('[[rules]]', 'type = "AdminFunctionCalled"', 'function_names = ["set_admin", "upgrade"]'),
    )
  })

  it('leaves out an empty function-names list', () => {
    expect(exportRulesToToml([{ type: 'AdminFunctionCalled', function_names: [] }])).toBe(
      toml('[[rules]]', 'type = "AdminFunctionCalled"'),
    )
  })

  it('writes a HighFee threshold in stroops', () => {
    expect(exportRulesToToml([{ type: 'HighFee', threshold_stroops: 1000000 }])).toBe(
      toml('[[rules]]', 'type = "HighFee"', 'threshold_stroops = 1000000'),
    )
  })

  it('writes a zero HighFee threshold rather than dropping it', () => {
    expect(exportRulesToToml([{ type: 'HighFee', threshold_stroops: 0 }])).toBe(
      toml('[[rules]]', 'type = "HighFee"', 'threshold_stroops = 0'),
    )
  })

  it('writes the source account to match', () => {
    expect(exportRulesToToml([{ type: 'SourceAccountMatch', source_account: ACCOUNT }])).toBe(
      toml('[[rules]]', 'type = "SourceAccountMatch"', `source_account = "${ACCOUNT}"`),
    )
  })

  it('writes a time window with hours, weekdays and the wrapped rule', () => {
    expect(
      exportRulesToToml([
        { type: 'TimeWindow', hours_utc: [0, 1, 22, 23], weekdays: [5, 6], wrap_rule: 'LargeTransfer' },
      ]),
    ).toBe(
      toml(
        '[[rules]]',
        'type = "TimeWindow"',
        'hours_utc = [0, 1, 22, 23]',
        'weekdays = [5, 6]',
        'wrap_rule = "LargeTransfer"',
      ),
    )
  })

  it('leaves out the parts of a time window that are not set', () => {
    expect(exportRulesToToml([{ type: 'TimeWindow', hours_utc: [9] }])).toBe(
      toml('[[rules]]', 'type = "TimeWindow"', 'hours_utc = [9]'),
    )
  })

  it('writes only the fields that belong to the rule’s type', () => {
    const stray: AlertRule = {
      type: 'AnyTransaction',
      threshold_xlm: 1,
      asset: 'USDC',
      function_name: 'transfer',
      source_account: ACCOUNT,
      hours_utc: [1],
    }
    expect(exportRulesToToml([stray])).toBe(toml('[[rules]]', 'type = "AnyTransaction"'))
  })

  it('separates rules with one blank line and ends with one newline', () => {
    expect(exportRulesToToml([{ type: 'AnyTransaction' }, { type: 'HighFee', threshold_stroops: 7 }])).toBe(
      toml('[[rules]]', 'type = "AnyTransaction"', '', '[[rules]]', 'type = "HighFee"', 'threshold_stroops = 7'),
    )
  })

  it('snapshots a mixed export', () => {
    const rules: AlertRule[] = [
      { type: 'LargeTransfer', name: 'Whale', threshold_xlm: 50000 },
      { type: 'FunctionCalled', function_name: 'mint' },
      { type: 'AdminFunctionCalled', function_names: ['set_admin'] },
      { type: 'TimeWindow', hours_utc: [0, 1, 2], wrap_rule: 'AnyTransaction' },
    ]
    expect(exportRulesToToml(rules)).toMatchInlineSnapshot(`
      "[[rules]]
      type = "LargeTransfer"
      name = "Whale"
      threshold_xlm = 50000

      [[rules]]
      type = "FunctionCalled"
      function_name = "mint"

      [[rules]]
      type = "AdminFunctionCalled"
      function_names = ["set_admin"]

      [[rules]]
      type = "TimeWindow"
      hours_utc = [0, 1, 2]
      wrap_rule = "AnyTransaction"
      "
    `)
  })
})

describe('tomlRules — which tables are rules', () => {
  const rule = (header: string) => toml(header, 'type = "HighFee"', 'threshold_stroops = 10')

  it('reads [[contracts.rules]], the shape txwatch-core configs use', () => {
    expect(parseRulesToml(rule('[[contracts.rules]]'))).toEqual({
      rules: [{ type: 'HighFee', threshold_stroops: 10 }],
      skipped: 0,
    })
  })

  it('reads [[rules]], the shape the exporter writes', () => {
    expect(parseRulesToml(rule('[[rules]]'))).toEqual({
      rules: [{ type: 'HighFee', threshold_stroops: 10 }],
      skipped: 0,
    })
  })

  it('reads both shapes in one file, in file order', () => {
    const text = toml('[[contracts.rules]]', 'type = "AnyTransaction"', '', '[[rules]]', 'type = "TransactionFailed"')
    expect(parseRulesToml(text).rules.map((r) => r.type)).toEqual(['AnyTransaction', 'TransactionFailed'])
  })

  it('reads indented headers', () => {
    expect(parseRulesToml(toml('  [[rules]]', '  type = "AnyTransaction"')).rules).toEqual([{ type: 'AnyTransaction' }])
  })

  it('takes the rules out of a full core config and ignores the contract’s own keys', () => {
    const text = toml(
      '# watched contract',
      '[[contracts]]',
      'label = "Prod"',
      'contract_id = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"',
      'network = "testnet"',
      '',
      '[[contracts.rules]]',
      'type = "LargeTransfer"',
      'threshold_xlm = 10000.0',
      '',
      '[[contracts.rules]]',
      'type = "FunctionCalled"',
      'function_name = "transfer"',
    )
    expect(parseRulesToml(text)).toEqual({
      rules: [
        { type: 'LargeTransfer', threshold_xlm: 10000 },
        { type: 'FunctionCalled', function_name: 'transfer' },
      ],
      skipped: 0,
    })
  })

  it('does not let keys under another table leak into the rule before it', () => {
    const text = toml('[[rules]]', 'type = "AnyTransaction"', '[webhook]', 'type = "HighFee"', 'threshold_stroops = 1')
    expect(parseRulesToml(text)).toEqual({ rules: [{ type: 'AnyTransaction' }], skipped: 0 })
  })

  it('ignores keys that come before any table', () => {
    const text = toml('type = "HighFee"', '[[rules]]', 'type = "AnyTransaction"')
    expect(parseRulesToml(text)).toEqual({ rules: [{ type: 'AnyTransaction' }], skipped: 0 })
  })
})

describe('tomlRules — malformed input', () => {
  /**
   * Each case: input, the rules that survive, and how many tables were
   * rejected. A rejected table counts once, however many things are wrong in it.
   */
  const cases: [string, string, AlertRule[], number][] = [
    ['empty text', '', [], 0],
    ['only whitespace', '  \n\t\n', [], 0],
    ['only comments', toml('# nothing here', '# at all'), [], 0],
    ['a table with no keys', toml('[[rules]]'), [], 1],
    ['an unknown rule type', toml('[[rules]]', 'type = "Explode"'), [], 1],
    ['a rule type in the wrong case', toml('[[rules]]', 'type = "anytransaction"'), [], 1],
    ['a rule with no type', toml('[[rules]]', 'name = "orphan"'), [], 1],
    ['an empty type', toml('[[rules]]', 'type ='), [], 1],
    ['a type that is a number', toml('[[rules]]', 'type = 5'), [], 1],
    ['a number given as a quoted string', toml('[[rules]]', 'type = "HighFee"', 'threshold_stroops = "5"'), [], 1],
    ['a number given as text', toml('[[rules]]', 'type = "HighFee"', 'threshold_stroops = lots'), [], 1],
    ['a name given as a boolean', toml('[[rules]]', 'type = "AnyTransaction"', 'name = true'), [], 1],
    ['a name given as a number', toml('[[rules]]', 'type = "AnyTransaction"', 'name = 42'), [], 1],
    [
      'a string where an array is expected',
      toml('[[rules]]', 'type = "AdminFunctionCalled"', 'function_names = "set_admin"'),
      [],
      1,
    ],
    [
      'numbers in a string array',
      toml('[[rules]]', 'type = "AdminFunctionCalled"', 'function_names = [1, 2]'),
      [],
      1,
    ],
    [
      'text in a number array',
      toml('[[rules]]', 'type = "TimeWindow"', 'hours_utc = ["noon"]'),
      [],
      1,
    ],
    [
      'a number where a string is expected',
      toml('[[rules]]', 'type = "SourceAccountMatch"', 'source_account = 12345'),
      [],
      1,
    ],
    [
      'good rules around a bad one',
      toml(
        '[[rules]]',
        'type = "AnyTransaction"',
        '[[rules]]',
        'type = "Explode"',
        '[[rules]]',
        'type = "TransactionFailed"',
      ),
      [{ type: 'AnyTransaction' }, { type: 'TransactionFailed' }],
      1,
    ],
    [
      'three bad tables and one good one',
      toml(
        '[[rules]]',
        'type = "Explode"',
        '[[rules]]',
        'name = "no type"',
        '[[contracts.rules]]',
        'type = "HighFee"',
        'threshold_stroops = "x"',
        '[[rules]]',
        'type = "InsufficientFunds"',
      ),
      [{ type: 'InsufficientFunds' }],
      3,
    ],
  ]

  it.each(cases)('%s', (_label, text, expectedRules, expectedSkipped) => {
    expect(() => parseRulesToml(text)).not.toThrow()
    expect(parseRulesToml(text)).toEqual({ rules: expectedRules, skipped: expectedSkipped })
  })

  it('never throws on arbitrary junk', () => {
    const junk = [
      '[',
      ']',
      '[[',
      '[[]]',
      '=',
      '= =',
      '"',
      '[[rules]]\n"',
      '[[rules]]\n= "x"',
      '[[rules]]\ntype = [',
      '[[rules]]\ntype = ]',
      '[[rules]]\ntype = [[[',
      '[[rules]]\ntype = "',
      '[[rules]]\n\u0000\u0001=\u0002',
      '[[rules]]\n' + 'x = "y"\n'.repeat(500),
    ]
    for (const text of junk) expect(() => parseRulesToml(text)).not.toThrow()
  })

  it('counts a table once however many keys in it are wrong', () => {
    const text = toml('[[rules]]', 'type = "Explode"', 'name = 1', 'threshold = "x"')
    expect(parseRulesToml(text)).toEqual({ rules: [], skipped: 1 })
  })

  it('does not count tables that are not rule tables as skipped', () => {
    const text = toml('[[contracts]]', 'label = "x"', '[settings]', 'a = 1', '[[other.rules]]', 'type = "Explode"')
    expect(parseRulesToml(text)).toEqual({ rules: [], skipped: 0 })
  })

  it('ignores lines in a rule that are not key = value', () => {
    const text = toml('[[rules]]', 'just some words', 'type = "AnyTransaction"', '???')
    expect(parseRulesToml(text)).toEqual({ rules: [{ type: 'AnyTransaction' }], skipped: 0 })
  })

  it('drops keys the schema does not know about without rejecting the rule', () => {
    const text = toml('[[rules]]', 'type = "HighFee"', 'threshold_stroops = 5', 'severity = "high"', 'enabled = true')
    expect(parseRulesToml(text)).toEqual({ rules: [{ type: 'HighFee', threshold_stroops: 5 }], skipped: 0 })
  })

  it('lets a later duplicate key win', () => {
    const text = toml('[[rules]]', 'type = "AnyTransaction"', 'name = "first"', 'name = "second"')
    expect(parseRulesToml(text).rules).toEqual([{ type: 'AnyTransaction', name: 'second' }])
  })
})

describe('tomlRules — value syntax', () => {
  const one = (...lines: string[]) => parseRulesToml(toml('[[rules]]', ...lines)).rules[0]

  it('accepts spaces around the key and the equals sign', () => {
    expect(one('   type   =   "HighFee"   ', '  threshold_stroops=   7')).toEqual({ type: 'HighFee', threshold_stroops: 7 })
  })

  it('accepts a bare word where a string is expected', () => {
    expect(one('type = AnyTransaction')).toEqual({ type: 'AnyTransaction' })
  })

  it('reads integers, decimals and exponents as numbers', () => {
    expect(one('type = "LargeTransfer"', 'threshold_xlm = 10000')).toMatchObject({ threshold_xlm: 10000 })
    expect(one('type = "LargeTransfer"', 'threshold_xlm = 10000.0')).toMatchObject({ threshold_xlm: 10000 })
    expect(one('type = "LargeTransfer"', 'threshold_xlm = 0.5')).toMatchObject({ threshold_xlm: 0.5 })
    expect(one('type = "LargeTransfer"', 'threshold_xlm = 1e3')).toMatchObject({ threshold_xlm: 1000 })
  })

  it('drops a comment after a bare value', () => {
    expect(one('type = "HighFee"', 'threshold_stroops = 7 # about 0.0000007 XLM')).toEqual({
      type: 'HighFee',
      threshold_stroops: 7,
    })
  })

  it('drops a comment after a quoted value', () => {
    expect(one('type = "AnyTransaction" # every transaction')).toEqual({ type: 'AnyTransaction' })
  })

  it('keeps a # inside a quoted value', () => {
    expect(one('type = "AnyTransaction"', 'name = "issue #646"')).toEqual({ type: 'AnyTransaction', name: 'issue #646' })
  })

  it('keeps an = inside a quoted value', () => {
    expect(one('type = "AnyTransaction"', 'name = "a=b"')).toEqual({ type: 'AnyTransaction', name: 'a=b' })
  })

  it('unescapes quotes and keeps backslashes', () => {
    expect(one('type = "AnyTransaction"', 'name = "say \\"hi\\""')).toEqual({ type: 'AnyTransaction', name: 'say "hi"' })
    expect(one('type = "AnyTransaction"', 'name = "C:\\temp"')).toEqual({ type: 'AnyTransaction', name: 'C:\\temp' })
  })

  it('reads an empty string and an empty array', () => {
    expect(one('type = "AnyTransaction"', 'name = ""')).toEqual({ type: 'AnyTransaction', name: '' })
    expect(one('type = "AdminFunctionCalled"', 'function_names = []')).toEqual({
      type: 'AdminFunctionCalled',
      function_names: [],
    })
  })

  it('reads arrays with and without spaces', () => {
    expect(one('type = "TimeWindow"', 'hours_utc = [1,2, 3 ,  4]')).toEqual({ type: 'TimeWindow', hours_utc: [1, 2, 3, 4] })
    expect(one('type = "AdminFunctionCalled"', 'function_names = ["a","b"]')).toEqual({
      type: 'AdminFunctionCalled',
      function_names: ['a', 'b'],
    })
  })

  it('ignores a trailing comma in an array', () => {
    expect(one('type = "TimeWindow"', 'hours_utc = [1, 2,]')).toEqual({ type: 'TimeWindow', hours_utc: [1, 2] })
  })
})

/**
 * These pin what the parser does today with input it does not really
 * understand. They are not endorsements: if the parser gets smarter, update
 * the expectation along with it.
 */
describe('tomlRules — known limitations', () => {
  it('splits a string-array element at a comma inside it', () => {
    const { rules, skipped } = parseRulesToml(toml('[[rules]]', 'type = "AdminFunctionCalled"', 'function_names = ["a,b"]'))
    expect(skipped).toBe(0)
    expect(rules[0].function_names).not.toEqual(['a,b'])
    expect(rules[0].function_names).toHaveLength(2)
  })

  it('reads a multi-line array as empty, because only the first line is the value', () => {
    const text = toml('[[rules]]', 'type = "AdminFunctionCalled"', 'function_names = [', '  "set_admin",', ']')
    expect(parseRulesToml(text)).toEqual({
      rules: [{ type: 'AdminFunctionCalled', function_names: [] }],
      skipped: 0,
    })
  })

  it('does not recognise a table header followed by a comment, so that rule is lost without being counted', () => {
    const text = toml('[[rules]] # first', 'type = "AnyTransaction"')
    expect(parseRulesToml(text)).toEqual({ rules: [], skipped: 0 })
  })

  it('rejects a quoted value whose trailing comment contains a quote', () => {
    const text = toml('[[rules]]', 'type = "AnyTransaction" # the "any" rule')
    expect(parseRulesToml(text)).toEqual({ rules: [], skipped: 1 })
  })
})
