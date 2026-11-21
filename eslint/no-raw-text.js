// ESLint rule `local/no-raw-text`: UI text in .svelte markup must come from a Paraglide message (`{m.key()}`),
// never be typed in the template. Flags text nodes with letters and literal user-facing attributes.
// HTML comments, <script> and <style> are not text nodes, so they are never flagged.

const TEXT_ATTRIBUTES = new Set(['alt', 'title', 'placeholder', 'aria-label', 'aria-description', 'label']);
const HAS_LETTER = /\p{L}/u;

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'disallow UI text hard-coded in Svelte markup (use Paraglide messages)' },
    schema: [],
    messages: {
      rawText: 'Hard-coded UI text "{{text}}": use a Paraglide message from messages/*.json instead.',
    },
  },
  create(context) {
    const report = (node, value) => {
      const text = value.trim();
      if (HAS_LETTER.test(text)) context.report({ node, messageId: 'rawText', data: { text: text.slice(0, 40) } });
    };
    return {
      SvelteText(node) {
        // Text inside an attribute value is handled by SvelteAttribute below.
        if (node.parent?.type === 'SvelteAttribute') return;
        report(node, node.value);
      },
      SvelteAttribute(node) {
        const name = node.key?.name;
        if (typeof name !== 'string' || !TEXT_ATTRIBUTES.has(name.toLowerCase())) return;
        for (const part of node.value ?? []) if (part.type === 'SvelteLiteral') report(part, part.value);
      },
    };
  },
};
