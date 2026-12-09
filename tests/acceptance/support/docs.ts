// Reads of the project's markdown documents. No assertions here.
import { readRepoFile } from './repo.ts';

export const doc = (path: string) => {
  const text = () => readRepoFile(path);
  const lines = () => text().split('\n');
  return {
    text,
    /** True when one line of the document is exactly `line`. */
    hasLine: (line: string) => lines().includes(line),
    /** Everything before the first `## ` heading. */
    firstSection: () => {
      const all = lines();
      const end = all.findIndex((l) => l.startsWith('## '));
      return (end === -1 ? all : all.slice(0, end)).join('\n');
    },
    /** Text of the `## <title>` section, up to the next `## ` heading ('' when missing). */
    section: (title: string) => {
      const all = lines();
      const start = all.findIndex((l) => l.trim() === `## ${title}`);
      if (start === -1) return '';
      const rest = all.slice(start + 1);
      const end = rest.findIndex((l) => l.startsWith('## '));
      return (end === -1 ? rest : rest.slice(0, end)).join('\n');
    },
    /** Lines of the `## <title>` section, trimmed, with runs of spaces collapsed to one (column padding ignored). */
    sectionLines: (title: string) => {
      const body = doc(path).section(title);
      return body.split('\n').map((l) => l.trim().replace(/\s+/g, ' '));
    },
  };
};

export const architecture = doc('docs/architecture.md');
export const uiDoc = doc('docs/ui.md');
export const claudeMd = doc('CLAUDE.md');
export const operations = doc('docs/operations.md');
export const railway = doc('docs/railway.md');
export const readme = doc('README.md');
