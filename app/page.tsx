'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Send, Bot, User, Tag as TagIcon, Headphones, ShieldCheck, Sparkles,
  Activity, Database, Eye, EyeOff, ChevronRight, BookOpen
} from 'lucide-react';

const SENSITIVE_KEYWORDS = ['投訴', '退錢', '法律', '律師', '消保官', '詐騙', '檢舉', '提告'];
const SAFETY_KEYWORDS = ['幹', '操你', '白癡', '智障'];

const FAQS_COUNT = 6;

const maskPII = (text: string) => {
  let masked = text;
  let didMask = false;
  if (/[A-Z][12]\d{8}/.test(masked)) {
    masked = masked.replace(/[A-Z][12]\d{8}/g, '[已遮罩-身分證]');
    didMask = true;
  }
  if (/(?:\d[\s-]?){15}\d/.test(masked)) {
    masked = masked.replace(/(?:\d[\s-]?){15}\d/g, '[已遮罩-信用卡]');
    didMask = true;
  }
  return { masked, didMask };
};

const detectSensitive = (text: string) => SENSITIVE_KEYWORDS.find((k) => text.includes(k));
const detectUnsafe = (text: string) => SAFETY_KEYWORDS.find((k) => text.includes(k));

export default function Home() {
  const [messages, setMessages] = useState<any[]>([
    {
      role: 'assistant',
      reply: '你好,我是植選的 AI 客服小知 ✿  可以協助你查詢商品、運送、退貨、會員等問題。今天想了解什麼呢?',
      confidence: 1.0,
      tag: '閒聊',
      recommended_products: [],
      needs_handoff: false,
      sources: [],
      summary: '初始招呼',
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [consecLow, setConsecLow] = useState(0);
  const [handoffActive, setHandoffActive] = useState(false);
  const [handoffReason, setHandoffReason] = useState<string | null>(null);
  const [tagCounts, setTagCounts] = useState<Record<string, number>>({});
  const [piiMasked, setPiiMasked] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showOps, setShowOps] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (overrideText?: string) => {
    const raw = (overrideText ?? input).trim();
    if (!raw || loading) return;

    setError(null);

    const unsafe = detectUnsafe(raw);
    if (unsafe) {
      setMessages((m) => [
        ...m,
        { role: 'user', content: raw, masked: false, timestamp: Date.now() },
        {
          role: 'assistant',
          reply: '為了維持友善的對話環境,我無法回覆含有不當用詞的訊息。請以平和的方式重新描述問題,我會盡力協助你 🙏',
          confidence: 1.0,
          tag: '其他',
          recommended_products: [],
          needs_handoff: false,
          system_blocked: true,
          summary: '系統終止:偵測騷擾詞',
          timestamp: Date.now(),
        },
      ]);
      setInput('');
      return;
    }

    const { masked, didMask } = maskPII(raw);
    if (didMask) setPiiMasked((n) => n + 1);

    const sensitive = detectSensitive(masked);
    let preemptiveHandoff = false;
    if (sensitive) {
      preemptiveHandoff = true;
      setHandoffActive(true);
      setHandoffReason(`偵測敏感詞「${sensitive}」`);
    }

    const userMsg = { role: 'user', content: masked, originalContent: raw, masked: didMask, timestamp: Date.now() };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    const slowTimer = setTimeout(() => setSlow(true), 5000);

    try {
      const apiMessages = newMessages
        .filter((m) => !m.system_blocked && m.role !== 'system')
        .map((m) =>
          m.role === 'user'
            ? { role: 'user', content: m.content }
            : {
                role: 'assistant',
                content: JSON.stringify({
                  reply: m.reply,
                  confidence: m.confidence,
                  tag: m.tag,
                  needs_handoff: m.needs_handoff,
                  summary: m.summary,
                }),
              }
        );

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: apiMessages }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `伺服器回應 ${res.status}`);
      }

      const parsed = await res.json();

      const conf = typeof parsed.confidence === 'number' ? parsed.confidence : 0.5;
      let nextLow = consecLow;
      if (conf < 0.6) {
        nextLow = consecLow + 1;
        setConsecLow(nextLow);
        if (nextLow >= 2 && !handoffActive) {
          setHandoffActive(true);
          setHandoffReason('連續 2 次信心值低於 0.6');
        }
      } else {
        setConsecLow(0);
      }

      if (preemptiveHandoff) {
        parsed.needs_handoff = true;
        parsed.handoff_reason = 'sensitive_keyword';
      }
      if (parsed.needs_handoff && !handoffActive) {
        setHandoffActive(true);
        setHandoffReason((r) => r || (parsed.handoff_reason === 'user_request' ? '使用者要求' : '超出範圍'));
      }

      if (parsed.tag) setTagCounts((tc) => ({ ...tc, [parsed.tag]: (tc[parsed.tag] || 0) + 1 }));

      setMessages((m) => [...m, { role: 'assistant', ...parsed, timestamp: Date.now() }]);
    } catch (err: any) {
      setError(err.message || '連線失敗,請再試一次');
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          reply: '我這邊好像出了點狀況,請稍後再試一次,或直接點右側「轉接真人」由專員協助你 🙏',
          confidence: 0.0,
          tag: '其他',
          recommended_products: [],
          needs_handoff: true,
          system_error: true,
          summary: '系統錯誤',
          timestamp: Date.now(),
        },
      ]);
      setHandoffActive(true);
      setHandoffReason((r) => r || 'API 錯誤');
    } finally {
      clearTimeout(slowTimer);
      setLoading(false);
      setSlow(false);
    }
  };

  const handleHandoff = () => {
    setMessages((m) => [
      ...m,
      {
        role: 'system',
        content: '✓ 已建立轉接票券 #' + Math.random().toString(36).slice(2, 8).toUpperCase() + ',真人客服將在 5 分鐘內為您服務(非服務時段將轉留言模式)。',
        timestamp: Date.now(),
      },
    ]);
  };

  const suggestionChips = [
    '推薦適合通勤的耳機',
    '空氣清淨機什麼時候會到貨?',
    '我要怎麼退貨?',
    '可以用 ATM 付款嗎?',
  ];

  return (
    <div className="min-h-screen w-full" style={{
      background: 'radial-gradient(ellipse at top left, #F4EFE6 0%, #EDE6D8 50%, #E5DCC9 100%)',
    }}>
      <div className="max-w-[1400px] mx-auto px-4 sm:px-8 py-6 sm:py-10">
        <header className="flex items-center justify-between mb-6 sm:mb-10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-sm" style={{ background: '#1F3A2E' }}>
              <Sparkles size={20} color="#F4EFE6" strokeWidth={2.2} />
            </div>
            <div>
              <h1 style={{ fontFamily: '"Fraunces", serif', fontWeight: 700, fontSize: '1.55rem', color: '#1F3A2E', lineHeight: 1, letterSpacing: '-0.02em' }}>
                植選 <span style={{ fontStyle: 'italic', fontWeight: 400 }}>Plantology</span>
              </h1>
              <p style={{ fontSize: '.72rem', color: '#1F3A2E99', letterSpacing: '.18em', textTransform: 'uppercase', marginTop: 2 }}>
                AI Concierge · 小知
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowOps((v) => !v)}
            className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-full text-xs transition-all"
            style={{ background: showOps ? '#1F3A2E' : 'transparent', color: showOps ? '#F4EFE6' : '#1F3A2E', border: '1px solid #1F3A2E33' }}
          >
            {showOps ? <Eye size={13} /> : <EyeOff size={13} />}
            {showOps ? '運維面板' : '顯示面板'}
          </button>
        </header>

        <div className={`grid gap-5 ${showOps ? 'lg:grid-cols-[1fr_360px]' : ''}`}>
          <section className="relative rounded-3xl overflow-hidden grain" style={{ background: '#FBF8F1', border: '1px solid #1F3A2E1A', boxShadow: '0 1px 0 #FFFFFF80 inset, 0 20px 40px -20px #1F3A2E33' }}>
            <div className="flex items-center justify-between px-5 sm:px-7 py-4 border-b" style={{ borderColor: '#1F3A2E14' }}>
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <div className="w-2 h-2 rounded-full" style={{ background: handoffActive ? '#C8654A' : '#5C8A6F' }} />
                  <div className="absolute inset-0 w-2 h-2 rounded-full" style={{ background: handoffActive ? '#C8654A' : '#5C8A6F', animation: 'pulse-dot 2s infinite' }} />
                </div>
                <span className="text-xs font-medium" style={{ color: '#1F3A2E', letterSpacing: '.06em' }}>
                  {handoffActive ? '已就緒轉接真人' : '線上 · 平均回覆 < 2 秒'}
                </span>
              </div>
              {handoffActive && (
                <button onClick={handleHandoff} className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition-transform hover:scale-105" style={{ background: '#C8654A', color: '#FBF8F1' }}>
                  <Headphones size={12} /> 轉接真人
                </button>
              )}
            </div>

            <div ref={scrollRef} className="scrollbar-thin px-4 sm:px-7 py-6 space-y-4 overflow-y-auto" style={{ height: 'min(62vh, 560px)' }}>
              {messages.map((m, i) => <MessageBubble key={i} msg={m} />)}
              {loading && (
                <div className="flex gap-3 msg-enter">
                  <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: '#1F3A2E' }}>
                    <Bot size={15} color="#F4EFE6" />
                  </div>
                  <div className="px-4 py-3 rounded-2xl rounded-tl-sm" style={{ background: '#F4EFE6', minWidth: 80 }}>
                    <div className="flex gap-1.5 items-center h-4">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#1F3A2E', animation: 'pulse-dot 1.2s 0s infinite' }} />
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#1F3A2E', animation: 'pulse-dot 1.2s .2s infinite' }} />
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#1F3A2E', animation: 'pulse-dot 1.2s .4s infinite' }} />
                    </div>
                    {slow && <p className="mt-2 text-xs italic" style={{ color: '#1F3A2E99' }}>AI 正在深度思考中…</p>}
                  </div>
                </div>
              )}
            </div>

            {messages.length <= 1 && !loading && (
              <div className="px-4 sm:px-7 pb-2 flex flex-wrap gap-2">
                {suggestionChips.map((s) => (
                  <button key={s} onClick={() => sendMessage(s)} className="text-xs px-3 py-1.5 rounded-full transition-all hover:scale-[1.03]"
                    style={{ background: '#F4EFE6', color: '#1F3A2E', border: '1px solid #1F3A2E1A' }}>
                    {s}
                  </button>
                ))}
              </div>
            )}

            <div className="px-4 sm:px-7 py-4 border-t" style={{ borderColor: '#1F3A2E14', background: '#FBF8F1' }}>
              <div className="flex items-end gap-2 rounded-2xl px-4 py-2.5" style={{ background: '#F4EFE6', border: '1px solid #1F3A2E1A' }}>
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                  placeholder="輸入訊息…(試試「推薦一款防水背包」)"
                  rows={1}
                  className="flex-1 bg-transparent resize-none outline-none text-sm py-1.5"
                  style={{ color: '#1F3A2E', fontFamily: 'inherit', maxHeight: 120 }}
                />
                <button
                  onClick={() => sendMessage()}
                  disabled={!input.trim() || loading}
                  className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-30"
                  style={{ background: '#1F3A2E', color: '#F4EFE6' }}
                >
                  <Send size={15} />
                </button>
              </div>
              {error && <p className="text-xs mt-2" style={{ color: '#C8654A' }}>⚠ {error}</p>}
            </div>
          </section>

          {showOps && <OpsPanel
            messages={messages}
            consecLow={consecLow}
            handoffActive={handoffActive}
            handoffReason={handoffReason}
            tagCounts={tagCounts}
            piiMasked={piiMasked}
          />}
        </div>

        <footer className="mt-8 text-center text-xs" style={{ color: '#1F3A2E66' }}>
          Powered by Claude · 對話資料加密儲存符合 GDPR/CCPA 規範
        </footer>
      </div>
    </div>
  );
}

function MessageBubble({ msg }: { msg: any }) {
  if (msg.role === 'system') {
    return (
      <div className="flex justify-center msg-enter">
        <div className="text-xs px-4 py-2 rounded-full" style={{ background: '#1F3A2E0D', color: '#1F3A2E', border: '1px dashed #1F3A2E33' }}>
          {msg.content}
        </div>
      </div>
    );
  }

  if (msg.role === 'user') {
    return (
      <div className="flex justify-end gap-3 msg-enter">
        <div className="max-w-[80%]">
          <div className="px-4 py-2.5 rounded-2xl rounded-tr-sm" style={{ background: '#1F3A2E', color: '#F4EFE6' }}>
            <p className="text-sm leading-relaxed">{msg.content}</p>
          </div>
          {msg.masked && (
            <div className="text-[10px] mt-1.5 text-right flex items-center gap-1 justify-end" style={{ color: '#C8654A' }}>
              <ShieldCheck size={10} /> 個資已自動遮罩後送出
            </div>
          )}
        </div>
        <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: '#1F3A2E1A' }}>
          <User size={14} color="#1F3A2E" />
        </div>
      </div>
    );
  }

  const conf = msg.confidence;
  const confColor = conf >= 0.8 ? '#5C8A6F' : conf >= 0.6 ? '#B8923B' : '#C8654A';
  const confLabel = conf >= 0.8 ? '高信心' : conf >= 0.6 ? '中信心' : '低信心';

  return (
    <div className="flex gap-3 msg-enter">
      <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: '#1F3A2E' }}>
        <Bot size={15} color="#F4EFE6" />
      </div>
      <div className="max-w-[85%] flex-1">
        <div className="px-4 py-2.5 rounded-2xl rounded-tl-sm" style={{ background: '#F4EFE6', color: '#1F3A2E' }}>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.reply}</p>
        </div>

        {msg.recommended_products && msg.recommended_products.length > 0 && (
          <div className="mt-2.5 space-y-2">
            {msg.recommended_products.slice(0, 3).map((p: any) => (
              <a key={p.id} href={p.url} onClick={(e) => e.preventDefault()}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all hover:scale-[1.01] cursor-pointer"
                style={{ background: '#FBF8F1', border: '1px solid #1F3A2E1A' }}>
                <div className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 text-2xl" style={{ background: '#EDE6D8' }}>
                  {p.emoji || '📦'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate" style={{ color: '#1F3A2E' }}>{p.name}</p>
                  <p className="text-xs truncate" style={{ color: '#1F3A2E99' }}>{p.desc}</p>
                </div>
                <div className="flex flex-col items-end flex-shrink-0">
                  <span className="text-sm font-bold" style={{ color: '#1F3A2E' }}>NT${p.price?.toLocaleString()}</span>
                  <span className="text-[10px] flex items-center gap-0.5" style={{ color: '#5C8A6F' }}>查看 <ChevronRight size={10} /></span>
                </div>
              </a>
            ))}
          </div>
        )}

        {!msg.system_blocked && !msg.system_error && typeof conf === 'number' && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[10px]" style={{ color: '#1F3A2E80' }}>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: confColor }} />
              {confLabel} {(conf * 100).toFixed(0)}%
            </span>
            {msg.tag && (
              <span className="flex items-center gap-1">
                <TagIcon size={9} /> {msg.tag}
              </span>
            )}
            {msg.sources && msg.sources.length > 0 && (
              <span className="flex items-center gap-1">
                <BookOpen size={9} /> {msg.sources.join(' · ')}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function OpsPanel({ messages, consecLow, handoffActive, handoffReason, tagCounts, piiMasked }: any) {
  const aiMsgs = messages.filter((m: any) => m.role === 'assistant' && typeof m.confidence === 'number');
  const avgConf = aiMsgs.length ? aiMsgs.reduce((s: number, m: any) => s + m.confidence, 0) / aiMsgs.length : 0;
  const totalTags = (Object.values(tagCounts) as number[]).reduce((a, b) => a + b, 0);

  return (
    <aside className="space-y-4">
      <Card title="即時狀態" icon={<Activity size={13} />}>
        <Stat label="平均信心值" value={`${(avgConf * 100).toFixed(0)}%`} accent={avgConf >= 0.8 ? '#5C8A6F' : avgConf >= 0.6 ? '#B8923B' : '#C8654A'} />
        <Stat label="連續低信心" value={`${consecLow} / 2`} accent={consecLow >= 1 ? '#C8654A' : '#1F3A2E'} hint={consecLow >= 2 ? '已觸發轉接' : ''} />
        <Stat label="個資遮罩次數" value={piiMasked} accent="#5C8A6F" icon={<ShieldCheck size={11} />} />
      </Card>

      <Card title="轉接判斷" icon={<Headphones size={13} />} highlight={handoffActive}>
        <div className="space-y-1.5">
          <Criterion active={consecLow >= 2} label="連續 2 次信心 < 0.6" />
          <Criterion active={!!handoffReason?.includes('敏感詞')} label="偵測敏感詞(投訴/退錢/法律)" />
          <Criterion active={handoffReason === '使用者要求'} label="使用者主動要求轉接" />
          <Criterion active={handoffReason === '超出範圍'} label="問題超出 AI 知識範圍" />
        </div>
        {handoffReason && (
          <div className="mt-3 px-2.5 py-2 rounded-lg text-[11px]" style={{ background: '#C8654A12', color: '#C8654A', border: '1px solid #C8654A33' }}>
            <strong>觸發原因:</strong>{handoffReason}
          </div>
        )}
      </Card>

      <Card title={`對話標籤 · 共 ${totalTags}`} icon={<TagIcon size={13} />}>
        {totalTags === 0 ? (
          <p className="text-xs italic" style={{ color: '#1F3A2E66' }}>尚無分類資料</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(tagCounts).sort((a: any, b: any) => b[1] - a[1]).map(([tag, n]: any) => (
              <span key={tag} className="text-[11px] px-2.5 py-1 rounded-full" style={{ background: '#1F3A2E0D', color: '#1F3A2E', border: '1px solid #1F3A2E1A' }}>
                {tag} <span style={{ opacity: .55 }}>×{n}</span>
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card title="知識來源" icon={<Database size={13} />}>
        <div className="text-[11px] space-y-1.5" style={{ color: '#1F3A2E99' }}>
          <div className="flex justify-between"><span>商品 DB</span><span style={{ color: '#5C8A6F' }}>● 已同步</span></div>
          <div className="flex justify-between"><span>FAQ 文件</span><span style={{ color: '#5C8A6F' }}>● {FAQS_COUNT} 筆</span></div>
          <div className="flex justify-between"><span>向量索引</span><span style={{ color: '#5C8A6F' }}>● 1hr 前更新</span></div>
        </div>
      </Card>

      <div className="text-[10px] px-1" style={{ color: '#1F3A2E66', lineHeight: 1.6 }}>
        所有判斷邏輯(信心值、敏感詞、PII 遮罩)在前端執行,正式環境會由後端服務處理並寫入 Ticket 系統。
      </div>
    </aside>
  );
}

function Card({ title, icon, children, highlight }: any) {
  return (
    <div className="rounded-2xl p-4" style={{
      background: highlight ? '#C8654A0D' : '#FBF8F1',
      border: `1px solid ${highlight ? '#C8654A40' : '#1F3A2E1A'}`,
      transition: 'all .3s'
    }}>
      <div className="flex items-center gap-1.5 mb-3 text-[11px] font-semibold uppercase tracking-wider" style={{ color: highlight ? '#C8654A' : '#1F3A2E', letterSpacing: '.12em' }}>
        {icon} {title}
      </div>
      {children}
    </div>
  );
}

function Stat({ label, value, accent, hint, icon }: any) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-xs flex items-center gap-1" style={{ color: '#1F3A2E99' }}>{icon}{label}</span>
      <div className="text-right">
        <span className="text-sm font-bold tabular-nums" style={{ color: accent || '#1F3A2E', fontFamily: '"JetBrains Mono", monospace' }}>{value}</span>
        {hint && <div className="text-[9px]" style={{ color: '#C8654A' }}>{hint}</div>}
      </div>
    </div>
  );
}

function Criterion({ active, label }: any) {
  return (
    <div className="flex items-center gap-2 text-[11px]" style={{ color: active ? '#C8654A' : '#1F3A2E80' }}>
      <span className="w-3 h-3 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: active ? '#C8654A' : '#1F3A2E14' }}>
        {active && <span className="w-1 h-1 rounded-full bg-white" />}
      </span>
      <span>{label}</span>
    </div>
  );
}
