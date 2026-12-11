/**
 * @file Lint redundant flags on regex literals used as string split separators.
 */

import type { RuleTester } from 'oxlint/plugins-dev'

type Rule = Parameters<RuleTester['run']>[1]

// BMP means Basic Multilingual Plane (U+0000–U+FFFF). Each character in that
// range fits in one UTF-16 code unit. These separators always consume at least
// one such character. For an empty match before 😀, split would advance one
// code unit without the u flag and two with it.
const bmpSeparator =
  /^(?:[a-zA-Z0-9 ,_:;-]|\[[a-zA-Z0-9 ,_:;-]+\]|\\[ds]|\\r\?\\n)\+?$/

const noUnneededRegexpFlags: Rule = {
  meta: { fixable: 'code' },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node
        if (
          callee.type !== 'MemberExpression' ||
          callee.computed ||
          callee.property.type !== 'Identifier' ||
          callee.property.name !== 'split'
        ) {
          return
        }

        const separator = node.arguments[0]
        if (separator?.type !== 'Literal' || !('regex' in separator)) {
          return
        }

        const { flags, pattern } = separator.regex
        // Split copies the regex and forces sticky matching internally.
        let keptFlags = flags.replace(/[gy]/g, '')
        if (bmpSeparator.test(pattern)) {
          keptFlags = keptFlags.replace(/[ms]/g, '')
          if (!flags.includes('i')) {
            keptFlags = keptFlags.replace('u', '')
          }
        }

        if (keptFlags === flags) {
          return
        }

        // A const binding can identify a string or a custom receiver without
        // assuming anything about a parameter's type or a method's return.
        let receiver = callee.object
        if (receiver.type === 'Identifier') {
          const reference = context.sourceCode
            .getScope(receiver)
            .references.find(ref => ref.identifier === receiver)
          const definition = reference?.resolved?.defs[0]
          if (
            definition?.node.type === 'VariableDeclarator' &&
            definition.node.id.type === 'Identifier' &&
            definition.parent?.type === 'VariableDeclaration' &&
            definition.parent.kind === 'const' &&
            definition.node.init
          ) {
            receiver = definition.node.init
          }
        }

        const isString =
          receiver.type === 'TemplateLiteral' ||
          (receiver.type === 'Literal' && typeof receiver.value === 'string')
        if (!isString) {
          return
        }

        const redundant = [...flags]
          .filter(flag => !keptFlags.includes(flag))
          .join(', ')
        const end = separator.range[1]
        context.report({
          node: separator,
          message: `Unneeded RegExp flags for String.prototype.split(): ${redundant}.`,
          fix: fixer =>
            fixer.replaceTextRange([end - flags.length, end], keptFlags),
        })
      },
    }
  },
}

export default {
  meta: { name: 'socket' },
  rules: { 'no-unneeded-regexp-flags': noUnneededRegexpFlags },
}
