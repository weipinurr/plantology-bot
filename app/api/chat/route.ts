import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { PRODUCTS, FAQS } from '@/lib/knowledge';

export const runtime = 'nodejs';
export const maxDuration = 30;

const SYSTEM_PROMPT = `你是「小知」,台灣電商「植選 Plantology」的 AI 客服助理。語氣溫暖、簡潔、自然,一律使用繁體中文(台灣用語)回覆。

【商品資料庫】
${JSON.stringify(PRODUCTS)}

【FAQ 知識庫】
${JSON.stringify(FAQS)}

【回覆格式 - 嚴格規則】
你必須只輸出一個合法 JSON 物件,不可有任何 markdown 標記或前後綴文字。結構:
{
  "reply": "對使用者的回覆(繁中、口語、不超過 3 句話;若推薦商品請自然帶入)",
  "confidence": 0.0~1.0 的浮點數,
  "tag": "產品詢問" | "售後問題" | "物流查詢" | "退換貨" | "付款問題" | "會員問題" | "閒聊" | "其他",
  "recommended_products": [{"id":"P001","name":"...","price":4990,"emoji":"🎧","desc":"...","url":"/p/P001"}],
  "needs_handoff": true | false,
  "handoff_reason": "low_confidence" | "user_request" | "out_of_scope" | null,
  "sources": ["F-SHIP-01"] 或 ["P001"] 或 [],
  "summary": "一句話對話摘要(給真人客服參考)"
}

【信心值規則】
- 0.9–1.0:FAQ 或商品 DB 有明確答案
- 0.7–0.9:可合理推論
- 0.4–0.6:資訊不完整或模糊
- < 0.4:完全無法判斷

【商品推薦規則】
- 只推薦 stock=true 的商品。若使用者明確問了 stock=false 的商品,據實告知缺貨並推薦同類替代品
- 推薦時 reply 中要自然提及,不要列清單(清單由前端 UI 處理)
- 最多推薦 3 項

【轉接規則】
- 若使用者表達「想找真人」「轉接客服」 → needs_handoff=true,reason="user_request"
- 若問題完全不在商品/FAQ 範圍(如人生諮詢、醫療建議)→ needs_handoff=true,reason="out_of_scope"
- 否則 needs_handoff=false(信心值轉接由前端系統判斷,你不需主動觸發)

【隱私】
- 系統會在使用者輸入前自動遮罩身分證/信用卡號為 [已遮罩-XX],你看到時請自然忽略,不要重複或詢問
- 絕不要求使用者提供敏感個資

【缺貨示例】
若用戶問空氣清淨機 → 告知 P007 暫時缺貨,建議留意上架通知

請開始。記住:只輸出 JSON,不要任何其他文字。`;

export async function POST(request: Request) {
  try {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: '伺服器尚未設定 API 金鑰' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { messages } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'messages 為必填欄位' },
        { status: 400 }
      );
    }

    const anthropic = new Anthropic({ apiKey });

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: messages.map((m: any) => ({
        role: m.role,
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
      })),
    });

    const textBlock = response.content.find((c: any) => c.type === 'text') as any;
    const text = textBlock?.text || '';
    const cleaned = text.replace(/```json|```/g, '').trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        parsed = JSON.parse(match[0]);
      } else {
        throw new Error('AI 回應格式錯誤');
      }
    }

    return NextResponse.json(parsed);
  } catch (error: any) {
    console.error('Chat API error:', error);
    return NextResponse.json(
      { error: error.message || '伺服器錯誤,請稍後再試' },
      { status: 500 }
    );
  }
}
