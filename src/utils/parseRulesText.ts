export interface BulletNode {
  text: string;
  children: BulletNode[];
}

export type RulesBlock =
  | { type: 'paragraph'; lines: string[] }
  | { type: 'list'; items: BulletNode[] }
  | { type: 'spacer' };

const BULLET_LINE_REGEX = /^([ \t]*)(?:[-*•])\s+(.*)$/;

function getIndentLevel(whitespace: string): number {
  let spaces = 0;
  for (const ch of whitespace) {
    spaces += ch === '\t' ? 2 : 1;
  }
  return Math.floor(spaces / 2);
}

/**
 * Mengurai teks Cara Main menjadi blok paragraf, baris kosong (Enter),
 * dan daftar bullet bertingkat (level 0, 1, 2, dst.).
 */
export function parseRulesText(raw: string): RulesBlock[] {
  const normalized = raw.replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  const blocks: RulesBlock[] = [];

  let currentParagraphLines: string[] = [];
  let listRoots: BulletNode[] = [];
  let listStack: { level: number; node: BulletNode }[] = [];

  const flushParagraph = () => {
    if (currentParagraphLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: currentParagraphLines });
      currentParagraphLines = [];
    }
  };

  const flushList = () => {
    if (listRoots.length > 0) {
      blocks.push({ type: 'list', items: listRoots });
      listRoots = [];
      listStack = [];
    }
  };

  for (const line of rawLines) {
    if (line.trim() === '') {
      flushParagraph();
      flushList();
      if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'spacer') {
        blocks.push({ type: 'spacer' });
      }
      continue;
    }

    const bulletMatch = line.match(BULLET_LINE_REGEX);
    if (bulletMatch) {
      flushParagraph();
      const level = getIndentLevel(bulletMatch[1]);
      const text = bulletMatch[2];
      const newNode: BulletNode = { text, children: [] };

      while (listStack.length > 0 && listStack[listStack.length - 1].level >= level) {
        listStack.pop();
      }

      if (listStack.length === 0) {
        listRoots.push(newNode);
      } else {
        listStack[listStack.length - 1].node.children.push(newNode);
      }

      listStack.push({ level, node: newNode });
      continue;
    }

    flushList();
    currentParagraphLines.push(line);
  }

  flushParagraph();
  flushList();

  // Hapus spacer paling akhir jika ada
  while (blocks.length > 0 && blocks[blocks.length - 1].type === 'spacer') {
    blocks.pop();
  }

  return blocks;
}
