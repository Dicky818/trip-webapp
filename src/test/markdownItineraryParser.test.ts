import { describe, expect, it } from 'vitest';
import { parseMarkdownItinerary } from '../lib/markdownItineraryParser';

describe('parseMarkdownItinerary', () => {
  it('parses Day headings, Markdown schedule tables, traffic notes, and alternative spots', () => {
    const md = `
# 北海道 8天7夜 行程表

| 日期 | 主題 |
| :--- | :--- |
| Day 1 | 總覽表應該被忽略 |

### Day 1：2027年1月13日（三）｜抵達北海道
| 時間 | 景點／活動 | 交通時間 | 預計停留時間 | 備註 |
| :--- | :--- | :--- | :--- | :--- |
| 15:15 - 16:30 | 新千歲機場入境與領取行李 | － | 1小時15分 | 辦理入境手續 |
| 18:30 - 20:30 | 晚餐：傳統北海道居酒屋 | 15分鐘 | 2小時 | 推薦：鳥太郎 |

* **當日交通重點：** 冬夜路面容易結冰，車速請保持在 40km/h 以下。
* **順路備選景點：** 狸小路商店街夜間散策、札幌電視塔夜景。

### Day 2：2027-01-14｜小樽一日遊
- 09:30 - 11:30 三角市場早午餐：滝波食堂海鮮丼
- 11:30 小樽運河散步
`;

    const result = parseMarkdownItinerary(md);
    expect(result.daysDetected).toEqual([1, 2]);
    expect(result.items).toHaveLength(4);
    expect(result.items[0]).toMatchObject({
      dayNumber: 1,
      date: '2027-01-13',
      time: '15:15',
      activityName: '新千歲機場入境與領取行李',
      sortOrder: 1,
    });
    expect(result.items[0].note).toContain('冬夜路面容易結冰');
    expect(result.items[1].activity).toContain('交通 15分鐘');
    expect(result.items[1].activity).toContain('推薦：鳥太郎');

    expect(result.items[2]).toMatchObject({
      dayNumber: 2,
      date: '2027-01-14',
      time: '09:30',
      activityName: '三角市場早午餐',
      sortOrder: 1,
    });
    expect(result.items[3]).toMatchObject({
      dayNumber: 2,
      date: '2027-01-14',
      time: '11:30',
      activityName: '小樽運河散步',
      sortOrder: 2,
    });

    expect(result.alternatives).toHaveLength(2);
    expect(result.alternatives.map(a => a.activityName)).toEqual([
      '狸小路商店街夜間散策',
      '札幌電視塔夜景',
    ]);
  });

  it('falls back to tripDays dates when heading omits explicit date', () => {
    const md = `
### 第 1 天
- 08:00 出發
`;
    const result = parseMarkdownItinerary(md, [{ day: 1, date: '2027-01-13' }]);
    expect(result.items[0].date).toBe('2027-01-13');
  });
});
