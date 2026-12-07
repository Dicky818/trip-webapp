export interface ParsedItineraryItem {
  dayNumber: number;
  date: string;
  time: string;
  activityName: string;
  activity: string;
  note: string;
  sortOrder: number;
}

export interface ParsedAlternativeItem {
  dayNumber: number;
  activityName: string;
  activity: string;
  note: string;
}

export interface MarkdownItineraryParseResult {
  items: ParsedItineraryItem[];
  alternatives: ParsedAlternativeItem[];
  daysDetected: number[];
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .trim();
}

function extractStartTime(timeText: string): string {
  const m = timeText.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
  if (!m) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function extractIsoDate(heading: string): string {
  const iso = heading.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const zh = heading.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (zh) {
    return `${zh[1]}-${zh[2].padStart(2, '0')}-${zh[3].padStart(2, '0')}`;
  }
  return '';
}

function isMeaningfulCell(val: string): boolean {
  const trimmed = val.trim();
  return Boolean(trimmed && trimmed !== '-' && trimmed !== '－' && trimmed !== '—' && trimmed !== '無');
}

/**
 * Parse a Markdown travel itinerary (tables or bullet lists grouped by Day N headings)
 * into structured itinerary items and alternative spots.
 */
export function parseMarkdownItinerary(
  markdown: string,
  tripDays: Array<{ day: number; date: string }> = [],
): MarkdownItineraryParseResult {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const items: ParsedItineraryItem[] = [];
  const alternatives: ParsedAlternativeItem[] = [];
  const daysSet = new Set<number>();

  let currentDay: number | null = null;
  let currentDate = '';
  let sortCounterByDay: Record<number, number> = {};
  let dayFirstItemIndex: Record<number, number> = {};
  let inDayScheduleTable = false;

  const resolveDate = (dayNum: number, explicitDate: string): string => {
    if (explicitDate) return explicitDate;
    return tripDays.find(d => d.day === dayNum)?.date || '';
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) {
      inDayScheduleTable = false;
      continue;
    }

    // Detect Day heading: e.g. "### Day 1：2027年1月13日..." or "## 第2天 2027-01-14"
    const headingMatch = line.match(/^#{1,4}\s+(?:Day\s*(\d+)|第\s*(\d+)\s*天)(.*)$/i);
    if (headingMatch) {
      const dayNum = Number(headingMatch[1] || headingMatch[2]);
      if (Number.isFinite(dayNum) && dayNum > 0) {
        currentDay = dayNum;
        currentDate = resolveDate(dayNum, extractIsoDate(headingMatch[3] || ''));
        daysSet.add(dayNum);
        inDayScheduleTable = false;
        continue;
      }
    }

    // Ignore lines before any Day heading (e.g., overview summary table)
    if (currentDay === null) continue;

    // Detect "當日交通重點" or similar day note
    const trafficMatch = line.match(/^[-*•]\s*\*{0,2}(?:當日交通重點|交通重點|當日備註|注意事項)[：:]\*{0,2}\s*(.+)$/);
    if (trafficMatch) {
      const noteText = stripMarkdown(trafficMatch[1]);
      const firstIdx = dayFirstItemIndex[currentDay];
      if (noteText && firstIdx !== undefined && items[firstIdx]) {
        const prefix = '當日交通重點：';
        const existingNote = items[firstIdx].note;
        items[firstIdx].note = existingNote ? `${existingNote}\n${prefix}${noteText}` : `${prefix}${noteText}`;
      }
      continue;
    }

    // Detect "順路備選景點" or "備選景點"
    const altMatch = line.match(/^[-*•]\s*\*{0,2}(?:順路備選景點|備選景點|備案景點|順路備案)[：:]\*{0,2}\s*(.+)$/);
    if (altMatch) {
      const rawAlts = stripMarkdown(altMatch[1]).replace(/[。.]$/, '');
      const spots = rawAlts
        .split(/[、,，/／]+/)
        .map(s => s.trim())
        .filter(Boolean);
      for (const spot of spots) {
        alternatives.push({
          dayNumber: currentDay,
          activityName: spot,
          activity: '順路備選景點',
          note: '',
        });
      }
      continue;
    }

    // Detect Markdown table rows inside a Day section
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .slice(1, -1)
        .split('|')
        .map(c => stripMarkdown(c));

      // Separator row: | :--- | :--- |
      if (cells.every(c => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')))) {
        inDayScheduleTable = true;
        continue;
      }

      // Header row: | 時間 | 景點／活動 | ...
      if (!inDayScheduleTable && cells.length >= 2 && /時間|time/i.test(cells[0])) {
        continue;
      }

      if (inDayScheduleTable && cells.length >= 2) {
        const timeRange = cells[0];
        const activityName = cells[1];
        if (!activityName || !isMeaningfulCell(activityName)) continue;

        const startTime = extractStartTime(timeRange);
        const transport = cells[2] && isMeaningfulCell(cells[2]) ? cells[2] : '';
        const duration = cells[3] && isMeaningfulCell(cells[3]) ? cells[3] : '';
        const remark = cells[4] && isMeaningfulCell(cells[4]) ? cells[4] : '';

        const metaParts: string[] = [];
        if (transport) metaParts.push(transport === '步行' ? '步行' : `交通 ${transport}`);
        if (duration) metaParts.push(`停留 ${duration}`);

        const detailParts: string[] = [];
        if (isMeaningfulCell(timeRange)) {
          detailParts.push(metaParts.length > 0 ? `${timeRange}（${metaParts.join('｜')}）` : timeRange);
        } else if (metaParts.length > 0) {
          detailParts.push(metaParts.join('｜'));
        }
        if (remark) detailParts.push(remark);

        sortCounterByDay[currentDay] = (sortCounterByDay[currentDay] || 0) + 1;
        const itemIdx = items.length;
        if (dayFirstItemIndex[currentDay] === undefined) {
          dayFirstItemIndex[currentDay] = itemIdx;
        }

        items.push({
          dayNumber: currentDay,
          date: currentDate,
          time: startTime,
          activityName,
          activity: detailParts.join('｜'),
          note: '',
          sortOrder: sortCounterByDay[currentDay],
        });
      }
      continue;
    }

    // Fallback: simple bullet list item with time, e.g. "- 09:00 北海道神宮：雪景拍照"
    const bulletTimeMatch = line.match(/^[-*•]\s*(\d{1,2}[:：]\d{2}(?:\s*[-–~]\s*\d{1,2}[:：]\d{2})?)\s+(.+)$/);
    if (bulletTimeMatch) {
      const timeRange = bulletTimeMatch[1].trim();
      const rest = stripMarkdown(bulletTimeMatch[2]);
      const [namePart, ...descParts] = rest.split(/[：:]\s*/);
      const activityName = namePart.trim();
      if (!activityName) continue;

      sortCounterByDay[currentDay] = (sortCounterByDay[currentDay] || 0) + 1;
      const itemIdx = items.length;
      if (dayFirstItemIndex[currentDay] === undefined) {
        dayFirstItemIndex[currentDay] = itemIdx;
      }

      items.push({
        dayNumber: currentDay,
        date: currentDate,
        time: extractStartTime(timeRange),
        activityName,
        activity: descParts.length > 0 ? `${timeRange}｜${descParts.join('：')}` : timeRange,
        note: '',
        sortOrder: sortCounterByDay[currentDay],
      });
    }
  }

  return {
    items,
    alternatives,
    daysDetected: Array.from(daysSet).sort((a, b) => a - b),
  };
}
