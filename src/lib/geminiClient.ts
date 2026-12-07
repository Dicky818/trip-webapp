import type { Accommodation, Expense, Flight, ItineraryItem, ReceiptAnalysis, Trip } from '../types/trip';

const GEMINI_KEY_STORAGE = 'trip_gemini_api_key';
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export function getStoredGeminiApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

async function callGemini(
  parts: Array<Record<string, unknown>>,
  signal?: AbortSignal,
): Promise<string> {
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey) {
    throw new Error('尚未設定 Gemini API Key，請先到右上角「系統設定」填入您的 Gemini API Key。');
  }

  const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.4 },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 400 || res.status === 403) {
      throw new Error('Gemini API Key 無效或權限不足，請在「系統設定」檢查金鑰。');
    }
    throw new Error(`Gemini API 錯誤 (${res.status})：${errText.slice(0, 120)}`);
  }

  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text || '')
    .join('')
    .trim();
  if (!text) throw new Error('Gemini 未回傳任何內容，請稍後再試。');
  return text;
}

export async function generateTripAdviceWithGemini(
  ctx: {
    trip: Trip;
    itinerary: ItineraryItem[];
    flights: Flight[];
    accommodations: Accommodation[];
    expenses: Expense[];
  },
  signal?: AbortSignal,
): Promise<{ advice: string; model: string }> {
  const { trip, itinerary, flights, accommodations, expenses } = ctx;

  const itinerarySummary = itinerary
    .slice(0, 60)
    .map(i => `Day ${i.Day_Number} (${i.Date}) ${i.Time || ''} ${i.Activity_Name || i.Activity}${i.Note ? ` [${i.Note}]` : ''}`)
    .join('\n');

  const flightSummary = flights
    .map(f => `${f.Flight_No} ${f.Departure_Location}->${f.Arrival_Location} ${f.Flight_Date} ${f.Departure_Time}`)
    .join('\n');

  const accSummary = accommodations
    .map(a => `${a.Name} (${a.Check_In_Date} ~ ${a.Check_Out_Date}) ${a.Address}`)
    .join('\n');

  const bookingNotes = expenses
    .filter(e => e.Is_Booking)
    .slice(0, 15)
    .map(e => `${e.Main_Category}/${e.Sub_Category}: ${e.Note}`)
    .join('\n');

  const prompt = `你是一位專業且細心的繁體中文旅遊顧問。請根據以下行程資料，整理一份實用的行前與旅途注意事項（使用 Markdown 分段條列，語氣精簡清晰）：

行程名稱：${trip.Trip_Name}
出發日期：${trip.Start_Date || '未設定'}
結束日期：${trip.End_Date || '未設定'}
基礎貨幣：${trip.Base_Currency}

航班資訊：
${flightSummary || '暫無'}

住宿資訊：
${accSummary || '暫無'}

預訂備註：
${bookingNotes || '暫無'}

每日行程：
${itinerarySummary || '暫無'}

請包含以下區塊（並以繁體中文撰寫）：
### 1. 入境與證件提醒
### 2. 天氣與穿搭建議
### 3. 交通與行程動線提醒
### 4. 文化禮儀與實用資訊
### 5. 建議行李打包清單`;

  const advice = await callGemini([{ text: prompt }], signal);
  return { advice, model: GEMINI_MODEL };
}

export async function analyzeReceiptWithGemini(
  params: {
    imageDataUrl: string;
    baseCurrency: string;
    categories: Array<{ Main_Category?: string; Sub_Category?: string; mainCategory?: string; subCategory?: string }>;
  },
  signal?: AbortSignal,
): Promise<ReceiptAnalysis> {
  const match = params.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('圖片格式無效');
  }
  const [, mimeType, base64Data] = match;

  const categoryList = params.categories
    .map(c => `${c.Main_Category || c.mainCategory || ''} > ${c.Sub_Category || c.subCategory || ''}`)
    .filter(s => s !== ' > ')
    .join('\n');

  const prompt = `請辨識這張收據或帳單圖片，並只回傳純 JSON（不要加 markdown \`\`\`json 標記），格式如下：
{
  "date": "YYYY-MM-DD（若無則 null）",
  "merchant": "商店或餐廳名稱",
  "note": "簡短消費備註（繁體中文）",
  "amount": 數字（總金額，純數字）,
  "currency": "3碼幣別代碼例如 JPY / HKD / TWD / USD（預設 ${params.baseCurrency}）",
  "mainCategory": "從下方分類選擇最適合的主分類",
  "subCategory": "從下方分類選擇最適合的子分類",
  "confidence": "high 或 medium 或 low"
}

可用分類：
${categoryList || '餐飲 > 午餐\n交通 > 其他公共交通\n購物 > 日用品\n其他 > 其他'}`;

  const raw = await callGemini(
    [
      { text: prompt },
      { inline_data: { mime_type: mimeType, data: base64Data } },
    ],
    signal,
  );

  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleaned) as Partial<ReceiptAnalysis> & { originalAmount?: number };
  return {
    date: parsed.date || null,
    merchant: parsed.merchant || null,
    note: parsed.note || parsed.merchant || null,
    amount: parsed.amount !== undefined ? Number(parsed.amount) : (parsed.originalAmount !== undefined ? Number(parsed.originalAmount) : null),
    currency: (parsed.currency || params.baseCurrency || 'HKD').toUpperCase(),
    mainCategory: parsed.mainCategory || null,
    subCategory: parsed.subCategory || null,
    confidence: parsed.confidence === 'high' || parsed.confidence === 'low' ? parsed.confidence : 'medium',
  };
}
