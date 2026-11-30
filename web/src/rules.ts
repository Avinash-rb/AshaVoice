// Same rule language as api/app/engine/rules.py. Keep them in sync.
import type { Alert, Answers, Field, Rule, Template, VisitContext } from './types'

const ORDER: Record<string, number> = { refer: 0, watch: 1, advise: 2 }

export function getPath(answers: Answers, path: string): unknown {
  let cur: unknown = answers
  for (const part of path.split('.')) {
    if (cur && typeof cur === 'object' && part in (cur as object)) {
      cur = (cur as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return cur
}

export function evaluate(rule: Rule | undefined, answers: Answers): boolean {
  if (!rule) return true
  if ('all' in rule) return rule.all.every((r) => evaluate(r, answers))
  if ('any' in rule) return rule.any.some((r) => evaluate(r, answers))
  if ('not' in rule) return !evaluate(rule.not, answers)

  const value = getPath(answers, rule.field)
  const op = rule.op ?? '=='
  const target = rule.value
  if (op === 'present') return value != null
  if (op === 'missing') return value == null
  if (value == null) return false
  switch (op) {
    case '==': return value === target
    case '!=': return value !== target
    case 'in': return Array.isArray(target) && target.includes(value)
    case '>': return Number(value) > Number(target)
    case '>=': return Number(value) >= Number(target)
    case '<': return Number(value) < Number(target)
    case '<=': return Number(value) <= Number(target)
    default: return false
  }
}

/** Answers plus the visit context, so rules can use "_ctx.weeks" or "_prev.jaundice". */
const scope = (answers: Answers, ctx?: VisitContext): Answers => ({ ...answers, ...(ctx ?? {}) })

export function visibleFields(t: Template, answers: Answers, ctx?: VisitContext): Field[] {
  const s = scope(answers, ctx)
  return t.fields.filter((f) => evaluate(f.ask_if, s))
}

export function missingFields(t: Template, answers: Answers, ctx?: VisitContext): Field[] {
  return visibleFields(t, answers, ctx).filter((f) => answers[f.key] == null)
}

export function dangerAlerts(t: Template, answers: Answers, ctx?: VisitContext): Alert[] {
  const s = scope(answers, ctx)
  return (t.danger ?? [])
    .filter((d) => evaluate(d.when, s))
    .map((d) => ({ id: d.id, severity: d.severity, msg: d.msg }))
    .sort((a, b) => (ORDER[a.severity] ?? 9) - (ORDER[b.severity] ?? 9))
}
