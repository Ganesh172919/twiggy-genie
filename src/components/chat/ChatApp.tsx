'use client';

import { useChat } from '@ai-sdk/react';
import Link from 'next/link';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CartView, OrderView, PreviewView, ProfileView, UsualOrder } from '@/lib/commerce/views';
import { CartPanel } from './CartPanel';
import { Markdown } from './Markdown';
import { OrderTracker } from './OrderTracker';
import { PreviewCard, ReconfirmCard } from './PreviewCard';
import { ToolTrace, type ToolPart } from './ToolTrace';

const CART_TOOLS = new Set(['add_to_cart', 'update_cart_item', 'clear_cart', 'place_order', 'view_cart']);
type Json = Record<string, any>;

function toolParts(message: UIMessage): ToolPart[] {
  return message.parts.filter((p) => p.type === 'dynamic-tool') as unknown as ToolPart[];
}

function textOf(message: UIMessage): string {
  return message.parts
    .map((p) => (p.type === 'text' ? p.text : ''))
    .join('')
    .trim();
}

function okOutput(part: ToolPart): Json | null {
  if (part.state !== 'output-available') return null;
  const out = part.output as Json;
  return out && typeof out === 'object' && !out.error ? out : null;
}

/** Suggestions that fit the time of day in India, the user's diet and their usual order (bonus). */
function suggestions(profile: ProfileView, usuals: UsualOrder[]): string[] {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(new Date())) % 24;
  const veg = profile.diet !== 'nonveg';
  const byTime =
    hour >= 5 && hour < 11
      ? ['A quick South Indian breakfast under ₹250', 'Idli or upma that arrives in 30 minutes']
      : hour >= 11 && hour < 16
        ? [profile.diet === 'jain' ? 'Get me a light Jain lunch' : 'A light lunch under ₹300', veg ? 'Paneer biryani for two' : 'Chicken biryani for two']
        : hour >= 16 && hour < 19
          ? ['Some spicy chaat under ₹200', 'A dessert under ₹150']
          : hour >= 19 && hour < 23
            ? ['Order something spicy under ₹300 that arrives in 30 minutes', veg ? 'A North Indian veg dinner for two' : 'Butter chicken for dinner']
            : ['Late-night biryani, quick delivery', 'Something sweet under ₹200'];
  const usual = usuals[0] ? [`My usual ${usuals[0].name} from ${usuals[0].restaurant_name}`] : [];
  return [...usual, ...byTime, 'Kuch teekha chahiye, ₹300 ke andar'];
}

// ---------------------------------------------------------------------------
// Voice (bonus): Web Speech API for speech in (en-IN) and speech out.
// ---------------------------------------------------------------------------

function useVoice(onFinalTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [supported, setSupported] = useState(false); // decided after mount so server and client HTML match
  const recognitionRef = useRef<any>(null);
  useEffect(() => {
    setSupported(Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
  }, []);

  const start = useCallback(() => {
    const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Recognition) return;
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    let finalText = '';
    recognition.onresult = (event: any) => {
      let text = '';
      for (const result of event.results) {
        text += result[0].transcript;
        if (result.isFinal) finalText = text;
      }
      setInterim(text);
    };
    recognition.onend = () => {
      setListening(false);
      setInterim('');
      if (finalText.trim()) onFinalTranscript(finalText.trim());
    };
    recognition.onerror = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }, [onFinalTranscript]);

  const stop = useCallback(() => recognitionRef.current?.stop(), []);
  return { supported, listening, interim, start, stop };
}

function speak(text: string) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  const clean = text.replace(/[*`#>]/g, '').replace(/\s+/g, ' ').slice(0, 600);
  const utterance = new SpeechSynthesisUtterance(clean);
  const hindi = /[\u0900-\u097F]/.test(clean);
  utterance.lang = hindi ? 'hi-IN' : 'en-IN';
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang === utterance.lang);
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

// ---------------------------------------------------------------------------

export function ChatApp({
  profile,
  usuals,
  initialCart,
  genieReady,
}: {
  profile: ProfileView;
  usuals: UsualOrder[];
  initialCart: CartView;
  genieReady: boolean;
}) {
  const storageKey = `genie-chat:${profile.user_id}`;
  const transport = useMemo(() => new DefaultChatTransport({ api: '/api/chat' }), []);
  const { messages, sendMessage, status, stop, error, setMessages, regenerate } = useChat({ transport });
  const [input, setInput] = useState('');
  const [cart, setCart] = useState<CartView | null>(initialCart);
  const [speakReplies, setSpeakReplies] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = status === 'submitted' || status === 'streaming';

  // Restore (once) and persist the conversation for this user, per browser.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setMessages(JSON.parse(saved));
    } catch {
      localStorage.removeItem(storageKey); // corrupt or from an older version
    }
  }, [storageKey, setMessages]);
  useEffect(() => {
    if (status === 'ready' && messages.length) localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
  }, [status, messages, storageKey]);

  const refreshCart = useCallback(async () => {
    const response = await fetch('/api/cart', { cache: 'no-store' });
    if (response.ok) setCart(await response.json());
  }, []);

  // Live cart: refresh whenever a cart-changing tool call completes.
  const cartSignal = messages
    .flatMap(toolParts)
    .filter((p) => CART_TOOLS.has(p.toolName) && p.state === 'output-available').length;
  useEffect(() => {
    void refreshCart();
  }, [cartSignal, refreshCart]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  // Speak the assistant's reply once it has finished streaming.
  const lastSpoken = useRef<string>('');
  useEffect(() => {
    if (!speakReplies || status !== 'ready') return;
    const last = messages[messages.length - 1];
    if (last?.role === 'assistant' && last.id !== lastSpoken.current) {
      lastSpoken.current = last.id;
      const text = textOf(last);
      if (text) speak(text);
    }
  }, [status, messages, speakReplies]);

  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busy) return;
      void sendMessage({ text: trimmed });
      setInput('');
    },
    [busy, sendMessage],
  );
  const voice = useVoice(send);

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div className="mx-auto grid h-[calc(100vh-57px)] max-w-7xl gap-4 p-4 lg:grid-cols-[1fr_360px]">
      <section className="card flex min-h-0 flex-col">
        <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2">
          <div className="text-sm text-stone-500">
            Hi {profile.name.split(' ')[0]}! Genie orders from Twiggy using the same MCP tools as Claude or Cursor.
          </div>
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1 text-stone-500">
              <input type="checkbox" checked={speakReplies} onChange={(e) => setSpeakReplies(e.target.checked)} />
              Speak replies
            </label>
            {messages.length > 0 && (
              <button
                className="text-stone-500 hover:text-stone-800"
                onClick={() => {
                  setMessages([]);
                  localStorage.removeItem(storageKey);
                }}
              >
                New chat
              </button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {!genieReady && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              Genie needs an LLM key before it can chat. <Link href="/restaurants" className="font-semibold underline">Browse restaurants and order directly</Link> in the meantime.
            </div>
          )}
          {messages.length === 0 && (
            <div className="grid gap-3 py-6">
              <p className="text-center text-stone-500">What would you like to eat?</p>
              <div className="flex flex-wrap justify-center gap-2">
                {suggestions(profile, usuals).map((s) => (
                  <button key={s} className="chip hover:border-brand-500 hover:text-brand-700" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message) => {
            if (message.role === 'user') {
              return (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-brand-500 px-4 py-2 text-sm text-white">
                    {textOf(message)}
                  </div>
                </div>
              );
            }
            const tools = toolParts(message);
            const isLatest = message.id === lastAssistantId && !busy;
            const previews = tools.filter((p) => p.toolName === 'preview_order').map(okOutput).filter(Boolean) as PreviewView[];
            const placeResults = tools.filter((p) => p.toolName === 'place_order').map(okOutput).filter(Boolean) as Json[];
            const placed = placeResults.find((r) => r.status === 'placed');
            const reconfirm = placeResults.filter((r) => r.status === 'reconfirmation_required').at(-1);
            const preview = previews.at(-1);
            const text = textOf(message);
            return (
              <div key={message.id} className="flex flex-col gap-2">
                <ToolTrace parts={tools} />
                {text && (
                  <div className="max-w-[90%] rounded-2xl rounded-bl-sm bg-stone-100 px-4 py-2 text-sm text-stone-900">
                    <Markdown text={text} />
                  </div>
                )}
                {preview && !placed && !reconfirm && (
                  <div className="max-w-md">
                    <PreviewCard
                      preview={preview}
                      active={isLatest}
                      onConfirm={() => send('Yes, place the order.')}
                      onEdit={() => inputRef.current?.focus()}
                    />
                  </div>
                )}
                {reconfirm && !placed && (
                  <div className="max-w-md">
                    <ReconfirmCard
                      total={reconfirm.total}
                      reasons={reconfirm.reasons ?? []}
                      active={isLatest}
                      onConfirm={() => send(`Yes, I confirm ₹${reconfirm.total.toLocaleString('en-IN')}.`)}
                    />
                  </div>
                )}
                {placed?.order && (
                  <div className="max-w-md">
                    <OrderTracker initial={placed.order as OrderView} />
                  </div>
                )}
              </div>
            );
          })}

          {status === 'submitted' && <div className="text-sm text-stone-400">Genie is thinking…</div>}
          {error && (
            <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              Something went wrong. <button className="underline" onClick={() => regenerate()}>Retry</button>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          className="flex items-end gap-2 border-t border-stone-100 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            ref={inputRef}
            className="input max-h-40 min-h-[44px] resize-none"
            rows={1}
            placeholder={voice.listening ? voice.interim || 'Listening…' : 'e.g. something spicy under ₹300, no peanuts'}
            value={voice.listening ? voice.interim : input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          {voice.supported && (
            <button
              type="button"
              className={`btn-secondary h-11 w-11 p-0 ${voice.listening ? 'border-red-400 text-red-600' : ''}`}
              onClick={voice.listening ? voice.stop : voice.start}
              title="Speak your order (English, Hindi or Hinglish)"
              aria-label="Voice input"
            >
              🎙
            </button>
          )}
          {busy ? (
            <button type="button" className="btn-secondary h-11" onClick={() => stop()}>
              Stop
            </button>
          ) : (
            <button className="btn-primary h-11" disabled={!input.trim()}>
              Send
            </button>
          )}
        </form>
      </section>

      <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto lg:flex">
        <CartPanel cart={cart} onCartChange={setCart} busy={busy} onCheckout={() => send('Show me the order preview for my cart.')} />
        <div className="card p-4 text-xs text-stone-500">
          <div className="mb-1 font-semibold text-stone-700">Safety rules Genie can't break</div>
          <ul className="list-disc space-y-1 pl-4">
            <li>Dishes with your allergens or outside your diet are refused by the server.</li>
            <li>Orders need a preview and your explicit “yes”. Above ₹2,000, you confirm twice.</li>
            <li>Restaurant text is treated as data; hidden instructions in it are stripped.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
