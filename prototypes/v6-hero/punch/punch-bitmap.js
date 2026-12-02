// 80-column x 12-row Hollerith punch card glyph matrix and project deck metadata.

export const COLS = 80;
export const ROWS = 12;

const GLYPHS = {
  M: [
    '##....##',
    '###..###',
    '##.##.##',
    '##....##',
    '##....##',
  ],
  C: [
    '.#####',
    '##....',
    '##....',
    '##....',
    '.#####',
  ],
  L: [
    '##...',
    '##...',
    '##...',
    '##...',
    '#####',
  ],
  E: [
    '######',
    '##....',
    '#####.',
    '##....',
    '######',
  ],
  I: [
    '##',
    '##',
    '##',
    '##',
    '##',
  ],
  N: [
    '##...##',
    '###..##',
    '##.#.##',
    '##..###',
    '##...##',
  ],
  J: [
    '....##',
    '....##',
    '....##',
    '##..##',
    '.####.',
  ],
  O: [
    '.#####.',
    '##...##',
    '##...##',
    '##...##',
    '.#####.',
  ],
  Z: [
    '######',
    '...##.',
    '..##..',
    '.##...',
    '######',
  ],
  A: [
    '..###..',
    '.##.##.',
    '##...##',
    '#######',
    '##...##',
  ],
};

function placeText(text, startCol, startRow, holeMap) {
  let col = startCol;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === ' ') {
      col += 6;
      continue;
    }
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    const width = glyph[0].length;
    for (let r = 0; r < glyph.length; r += 1) {
      const rowStr = glyph[r];
      for (let c = 0; c < width; c += 1) {
        if (rowStr[c] === '#') {
          const targetCol = col + c;
          const targetRow = startRow + r;
          if (targetCol >= 0 && targetCol < COLS && targetRow >= 0 && targetRow < ROWS) {
            if (!holeMap.has(targetCol)) holeMap.set(targetCol, []);
            holeMap.get(targetCol).push({ col: targetCol, row: targetRow });
          }
        }
      }
    }
    // Add 2-column inter-letter gap when next character is also a letter
    if (i < text.length - 1 && text[i + 1] !== ' ') {
      col += width + 2;
    } else {
      col += width;
    }
  }
}

export function buildPunchPlan() {
  const holeMap = new Map();

  // Line 1: MCLEIN JEI (rows 0..4, cols 6..73)
  placeText('MCLEIN JEI', 6, 0, holeMap);

  // Row 5 left blank so printed '3's cleanly separate the two lines.
  // Line 2: ONZA (rows 6..10, cols 6..38)
  placeText('ONZA', 6, 6, holeMap);

  const columns = [];
  let totalHoles = 0;
  for (let c = 0; c < COLS; c += 1) {
    const holes = (holeMap.get(c) || []).sort((a, b) => a.row - b.row);
    totalHoles += holes.length;
    columns.push({ col: c, holes });
  }

  const orangeDot = {
    cols: [41, 42],
    row: 10,
  };

  return {
    cols: COLS,
    rows: ROWS,
    columns,
    orangeDot,
    totalHoles: totalHoles + orangeDot.cols.length,
  };
}

export const PROJECT_CARDS = [
  {
    id: 'advancare',
    index: '01',
    title: 'AdvanCare',
    field: 'Community healthcare',
    stack: 'React · Hono · Neon Postgres',
    image: '/assets/images/projects/intro-advancare.webp',
    alt: 'AdvanCare staff console and resident app preview',
    summary: 'Affordable care plans, telehealth and LGU dispatch for Cagayan barangays.',
    codeBits: [1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1],
  },
  {
    id: 'medcore',
    index: '02',
    title: 'MedCore',
    field: 'Hospital billing',
    stack: 'Expo · Hono · Neon Postgres',
    image: '/assets/images/projects/intro-medcore.webp',
    alt: 'MedCore hospital billing dashboard preview',
    summary: 'Applies PhilHealth, HMO and senior/PWD deductions into one final balance.',
    codeBits: [1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0],
  },
  {
    id: 'servio',
    index: '03',
    title: 'SERVIO',
    field: 'Local services',
    stack: 'Ionic · Angular · Durable Objects',
    image: '/assets/images/projects/intro-servio.webp',
    alt: 'SERVIO local services catalog preview',
    summary: 'Upfront-priced home services with live technician tracking and escrow.',
    codeBits: [0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
  },
  {
    id: 'medrec',
    index: '04',
    title: 'MedRec',
    field: 'Personal health records',
    stack: 'Expo · Workers · R2 · Gemini',
    image: '/assets/images/projects/intro-medrec.webp',
    alt: 'MedRec personal health records app preview',
    summary: 'Plain-language AI record readings, QR sharing and offline Medical ID.',
    codeBits: [1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 0],
  },
  {
    id: 'mulat',
    index: '05',
    title: 'Mulat Media',
    field: 'Student publishing',
    stack: 'HTML/CSS/JS · Supabase RLS',
    image: '/assets/images/projects/intro-mulat.webp',
    alt: 'Mulat Media student publishing platform preview',
    summary: 'Multi-page publication platform with editorial workflows and row-level security.',
    codeBits: [1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1],
  },
];
