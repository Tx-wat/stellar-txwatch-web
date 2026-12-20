import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { en } from '@/lib/i18n/messages/en'

/**
 * Audit for the i18n pilot: migrated routes must render their copy from the
 * dictionaries. User-facing text is any JSX text node, any text-bearing attribute
 * (`aria-label`, `placeholder`, `title`, ...) and any string produced by an
 * expression in child position. Interpolated params (`{value}`) are fine.
 */
const PILOT_ROUTES = ['app/settings/page.tsx', 'app/alerts/page.tsx', 'app/contracts/page.tsx']

const COPY_ATTRIBUTES = new Set(['aria-label', 'aria-description', 'placeholder', 'title', 'alt', 'label'])

const HAS_LETTERS = /\p{L}/u

interface Finding {
  line: number
  text: string
}

/** String literals an expression can evaluate to (comparison operands are not output). */
function outputLiterals(expression: ts.Expression): ts.Expression[] {
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
    return HAS_LETTERS.test(expression.text) ? [expression] : []
  }
  if (ts.isTemplateExpression(expression)) {
    const staticParts = [expression.head.text, ...expression.templateSpans.map((span) => span.literal.text)]
    return staticParts.some((part) => HAS_LETTERS.test(part)) ? [expression] : []
  }
  if (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isNonNullExpression(expression)
  ) {
    return outputLiterals(expression.expression)
  }
  if (ts.isConditionalExpression(expression)) {
    return [...outputLiterals(expression.whenTrue), ...outputLiterals(expression.whenFalse)]
  }
  if (ts.isBinaryExpression(expression)) {
    switch (expression.operatorToken.kind) {
      case ts.SyntaxKind.AmpersandAmpersandToken:
        return outputLiterals(expression.right)
      case ts.SyntaxKind.BarBarToken:
      case ts.SyntaxKind.QuestionQuestionToken:
      case ts.SyntaxKind.PlusToken:
        return [...outputLiterals(expression.left), ...outputLiterals(expression.right)]
      default:
        return []
    }
  }
  return []
}

export function findLiteralCopy(source: string, fileName = 'fixture.tsx'): Finding[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const findings: Finding[] = []

  const report = (node: ts.Node, text: string) => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file))
    findings.push({ line: line + 1, text: text.trim() })
  }

  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && HAS_LETTERS.test(node.text)) {
      report(node, node.text)
    } else if (
      ts.isJsxExpression(node) &&
      node.expression &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      outputLiterals(node.expression).forEach((literal) => report(literal, literal.getText(file)))
    } else if (ts.isJsxAttribute(node) && COPY_ATTRIBUTES.has(node.name.getText(file))) {
      const initializer = node.initializer
      if (initializer && ts.isStringLiteral(initializer) && HAS_LETTERS.test(initializer.text)) {
        report(initializer, initializer.text)
      } else if (initializer && ts.isJsxExpression(initializer) && initializer.expression) {
        outputLiterals(initializer.expression).forEach((literal) => report(literal, literal.getText(file)))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)

  return findings
}

describe('findLiteralCopy (the audit itself)', () => {
  it('flags literal JSX text', () => {
    expect(findLiteralCopy('const a = <p>Hello world</p>')).toHaveLength(1)
  })

  it('flags text-bearing attributes', () => {
    expect(findLiteralCopy('const a = <input placeholder="Search" />')).toHaveLength(1)
    expect(findLiteralCopy('const a = <button aria-label={`Select ${x}`} />')).toHaveLength(1)
    expect(findLiteralCopy("const a = <button title={'Save'} />")).toHaveLength(1)
  })

  it('flags literals in expression output positions', () => {
    expect(findLiteralCopy("const a = <p>{open ? 'Hide' : t('show')}</p>")).toHaveLength(1)
    expect(findLiteralCopy("const a = <p>{count} {count === 1 ? 'item' : 'items'}</p>")).toHaveLength(2)
    expect(findLiteralCopy("const a = <p>{value || 'None'}</p>")).toHaveLength(1)
    expect(findLiteralCopy("const a = <p>{ready && 'Ready'}</p>")).toHaveLength(1)
  })

  it('accepts dictionary lookups, params and non-copy attributes', () => {
    const source = `
      const a = (
        <div className="text-sm font-bold" data-testid="card">
          <p>{t('settings.title')}</p>
          <p>{t('contracts.footer.rules.one', { count: 1 })}</p>
          <input placeholder={t('settings.apiKey.placeholder')} aria-label={t('settings.sound.label')} />
          <span>({n})</span>
          <span aria-hidden="true">✕</span>
          <p>{net === 'all' ? t('alerts.filter.allNetworks') : label}</p>
        </div>
      )`
    expect(findLiteralCopy(source)).toEqual([])
  })
})

describe('i18n pilot routes', () => {
  it.each(PILOT_ROUTES)('%s renders entirely from dictionaries', (route) => {
    const source = readFileSync(path.resolve(process.cwd(), route), 'utf8')

    expect(findLiteralCopy(source, route)).toEqual([])
  })

  it.each(PILOT_ROUTES)('%s only references keys that exist in the English dictionary', (route) => {
    const source = readFileSync(path.resolve(process.cwd(), route), 'utf8')
    const keys = (en as Record<string, string>)

    const singular = Array.from(source.matchAll(/\b(?:t|tRich)\(\s*'([^']+)'/g)).map((m) => m[1])
    const plural = Array.from(source.matchAll(/\btn\(\s*'([^']+)'/g)).map((m) => `${m[1]}.other`)

    const missing = [...singular, ...plural].filter((key) => !(key in keys))
    expect(missing).toEqual([])
  })

  it('defines a name and description for every explorer shown on the settings page', () => {
    for (const id of ['stellar-expert', 'stellarchain', 'horizon']) {
      expect(en).toHaveProperty([`settings.explorer.option.${id}.name`])
      expect(en).toHaveProperty([`settings.explorer.option.${id}.description`])
    }
  })

  it('defines a label for every network', () => {
    for (const network of ['mainnet', 'testnet', 'futurenet']) {
      expect(en).toHaveProperty([`common.network.${network}`])
    }
  })
})
