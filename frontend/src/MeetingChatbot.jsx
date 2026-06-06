import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { auth } from './firebase';

const MeetingChatbot = ({ meetingId, meetingTitle, transcripts = [] }) => {
  const [messages, setMessages] = useState([
    {
      role: 'model',
      text: `Hello! I've analyzed all the transcripts for **"${meetingTitle}"**. How can I help you navigate the insights and decisions from this meeting?`,
      parts: [{ text: `Hello! I've analyzed all the transcripts for "${meetingTitle}". How can I help you navigate the insights and decisions from this meeting?` }],
      timestamp: new Date()
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const scrollRef = useRef(null);

  // ── Persistence ──
  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const token = await auth.currentUser.getIdToken();
        const res = await fetch(`http://localhost:8000/api/meeting/${meetingId}/chat/history`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.messages && data.messages.length > 0) {
            setMessages(data.messages.map(msg => ({
              ...msg,
              timestamp: new Date(msg.timestamp)
            })));
          }
        }
      } catch (err) {
        console.error("Failed to load chat history:", err);
      }
    };
    fetchHistory();
  }, [meetingId]);

  useEffect(() => {
    const saveHistory = async () => {
      if (messages.length <= 1) return;
      try {
        const token = await auth.currentUser.getIdToken();
        await fetch(`http://localhost:8000/api/meeting/${meetingId}/chat/history`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ messages })
        });
      } catch (err) {
        console.error("Failed to save chat history:", err);
      }
    };
    saveHistory();
  }, [messages, meetingId]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, isLoading]);

  // ── Send Message ──
  const handleSendMessage = async (overrideMessage = null) => {
    const textToSend = overrideMessage || inputValue;
    if (!textToSend.trim() || isLoading) return;

    const userMessage = { role: 'user', text: textToSend, parts: [{ text: textToSend }], timestamp: new Date() };
    setMessages(prev => [...prev, userMessage]);
    if (!overrideMessage) setInputValue('');
    setIsLoading(true);

    const maxRetries = 3;
    let attempt = 0;

    const fetchResponse = async () => {
      try {
        const token = await auth.currentUser.getIdToken();
        const history = messages.map(msg => ({ role: msg.role, parts: msg.parts || [{ text: msg.text }] }));
        const res = await fetch(`http://localhost:8000/api/meeting/${meetingId}/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ message: userMessage.text, history })
        });

        if (res.status === 429 && attempt < maxRetries) {
          attempt++;
          await new Promise(r => setTimeout(r, Math.pow(2, attempt) * 1000));
          return fetchResponse();
        }
        if (!res.ok) {
          const errorData = await res.json();
          throw new Error(errorData.detail || 'Failed to fetch response');
        }

        const data = await res.json();
        setMessages(prev => [...prev, {
          role: 'model',
          text: data.text,
          parts: [{ text: data.text }],
          citations: data.citations || [],
          timestamp: new Date()
        }]);
      } catch (err) {
        console.error(err);
        const isOverloaded = err.message.includes('capacity') || err.message.includes('503') || err.message.includes('demand') || err.message.includes('UNAVAILABLE');
        setMessages(prev => [...prev, {
          role: 'model',
          text: isOverloaded
            ? "### 🛰️ Connection Alert: High Demand\nThe Intelligence Hub is currently experiencing high demand. I've attempted to retry automatically, but it seems there's still a momentary delay. \n\n**Please try resending your message in 30 seconds.**"
            : "### 🔌 Connection Issue\nI'm sorry, I'm having trouble connecting to the intelligence hub right now. This could be a temporary network hiccup or service interruption.",
          parts: [{ text: err.message }],
          isError: true,
          timestamp: new Date()
        }]);
      } finally {
        setIsLoading(false);
      }
    };
    fetchResponse();
  };

  // ── Citation Processing ──
  // The model includes [1], [2], etc. in its response text.
  // We convert these to markdown links [N](#cite-N) so ReactMarkdown parses
  // them as <a> elements, which our component override renders as badges.
  const prepareCitedText = (text) => {
    if (!text) return '';
    // Match [N] that is NOT followed by ( — to avoid breaking existing markdown links [text](url)
    return text.replace(/\[(\d+)\](?!\()/g, '[$1](#cite-$1)');
  };

  // ── Markdown Renderer ──
  const ChatMarkdown = ({ content }) => (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ node, ...props }) => <h1 className="text-xl font-bold mb-4 mt-2 font-headline" {...props} />,
        h2: ({ node, ...props }) => <h2 className="text-lg font-bold mb-3 mt-2 font-headline" {...props} />,
        h3: ({ node, ...props }) => <h3 className="text-base font-bold mb-2 mt-1 font-headline" {...props} />,
        p: ({ node, ...props }) => <p className="mb-3 last:mb-0 leading-relaxed" {...props} />,
        ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-4 space-y-1 block mt-2" {...props} />,
        ol: ({ node, ...props }) => <ol className="list-decimal pl-5 mb-4 space-y-1 block mt-2" {...props} />,
        li: ({ node, ...props }) => <li className="mb-1" {...props} />,
        code: ({ node, inline, ...props }) =>
          inline
            ? <code className="bg-primary/5 text-primary px-1.5 py-0.5 rounded text-[11px] font-mono font-bold" {...props} />
            : <div className="bg-[#0f172a] text-slate-100 p-5 rounded-xl my-4 overflow-x-auto font-mono text-xs shadow-xl border border-white/5 relative group block">
              <div className="absolute top-0 right-0 p-2 opacity-20 group-hover:opacity-100 transition-opacity">
                <span className="text-[9px] font-bold uppercase tracking-widest px-2 py-1 bg-white/10 rounded">Code</span>
              </div>
              <code {...props} />
            </div>,
        blockquote: ({ node, ...props }) => <blockquote className="border-l-4 border-primary/30 pl-4 italic my-4 text-on-surface-variant/80 bg-primary/5 py-2 rounded-r-lg block" {...props} />,
        table: ({ node, ...props }) => (
          <div className="overflow-x-auto my-6 rounded-xl border border-outline-variant/10 shadow-lg block">
            <table className="w-full text-[13px] border-collapse bg-white/40 backdrop-blur-sm" {...props} />
          </div>
        ),
        thead: ({ node, ...props }) => <thead className="bg-surface-container-low" {...props} />,
        th: ({ node, ...props }) => <th className="p-3 text-left font-bold border-b border-outline-variant/10 text-[10px] uppercase tracking-[0.2em] text-primary" {...props} />,
        td: ({ node, ...props }) => <td className="p-3 border-b border-outline-variant/5 text-on-surface-variant" {...props} />,
        // ─── Citation Badge Renderer ───
        a: ({ node, href, title, children, ...props }) => {
          if (href && href.startsWith('#cite-')) {
            const num = href.replace('#cite-', '');
            return (
              <span
                className="inline-flex items-center justify-center w-[18px] h-[18px] ml-[3px] mr-[1px] rounded-full bg-primary text-white text-[9px] font-extrabold cursor-default shadow-sm align-text-bottom select-none hover:scale-110 hover:shadow-md transition-all"
                title={`Source ${num}`}
              >
                {num}
              </span>
            );
          }
          return <a className="text-primary hover:underline font-bold decoration-primary/30 transition-all" target="_blank" rel="noopener noreferrer" href={href} title={title} {...props}>{children}</a>;
        },
        strong: ({ node, ...props }) => <strong className="font-extrabold text-on-surface" {...props} />,
        hr: ({ node, ...props }) => <hr className="my-6 border-outline-variant/20 block" {...props} />
      }}
    >
      {content}
    </ReactMarkdown>
  );

  // ── Render Message Content ──
  const renderMessageContent = (msg) => {
    const processedText = prepareCitedText(msg.text);
    const citations = msg.citations || [];

    return (
      <div className="flex flex-col">
        <div className="prose-custom whitespace-pre-wrap">
          <ChatMarkdown content={processedText} />
        </div>

        {citations.length > 0 && msg.role === 'model' && !msg.isError && (
          <div className="mt-4 pt-3 border-t border-outline-variant/15">
            <details className="group">
              <summary className="text-[10px] uppercase font-bold tracking-widest text-primary/60 cursor-pointer hover:text-primary flex items-center gap-1.5 list-none outline-none transition-colors select-none">
                <span className="material-symbols-outlined text-[15px] group-open:rotate-90 transition-transform duration-200">arrow_right</span>
                View {citations.length} {citations.length === 1 ? 'Source' : 'Sources'}
              </summary>
              <div className="mt-3 space-y-2">
                {citations.map((cite, idx) => (
                  <div key={idx} className="bg-surface-container-lowest/50 p-3 rounded-xl border border-outline-variant/10 hover:border-primary/20 transition-all">
                    <div className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center text-[9px] font-extrabold shrink-0 mt-0.5 shadow-sm">
                        {cite.number}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-on-surface font-bold truncate mb-1" title={cite.title}>
                          {cite.title}
                        </p>
                        {cite.snippet && (
                          <p className="text-[11px] text-on-surface-variant/70 line-clamp-3 italic leading-relaxed m-0">
                            "{cite.snippet}"
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    );
  };

  // ── Clear Chat ──
  const handleClearChat = async () => {
    if (!window.confirm("Are you sure you want to clear your chat history for this meeting?")) return;
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`http://localhost:8000/api/meeting/${meetingId}/chat/history`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setMessages([{
          role: 'model',
          text: `Hello! I've analyzed all the transcripts for **"${meetingTitle}"**. How can I help you navigate the insights and decisions from this meeting?`,
          parts: [{ text: `Hello! I've analyzed all the transcripts for "${meetingTitle}". How can I help you navigate the insights and decisions from this meeting?` }],
          timestamp: new Date()
        }]);
      }
    } catch (err) {
      console.error("Failed to clear chat history:", err);
    }
  };

  // ── Render ──
  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 shadow-[0_12px_40px_rgba(0,72,141,0.06)] flex flex-col h-full overflow-hidden relative w-full">

      {/* Header */}
      <div className="px-8 py-4 border-b border-surface-container flex items-center justify-between bg-white/50 backdrop-blur-sm z-30 shrink-0">
        <div className="w-24"></div>
        <h3 className="font-headline font-bold text-on-surface uppercase tracking-[0.2em] text-[12px]">Chatbot</h3>
        <div className="w-24 flex justify-end gap-2">
          <button onClick={handleClearChat} className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-red-50 hover:text-red-500 transition-all" title="Reset Chat History">
            <span className="material-symbols-outlined text-[18px]">refresh</span>
          </button>
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${isSidebarOpen ? 'bg-primary text-white shadow-md' : 'text-outline hover:bg-surface-container-low hover:text-on-surface'}`} title="View Source Transcripts">
            <span className="material-symbols-outlined text-[18px]">menu_book</span>
          </button>
        </div>
      </div>

      {/* Main */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative bg-white">
        <div className="flex-1 relative flex flex-col min-w-0">
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-8 pb-32 space-y-8 scroll-smooth no-scrollbar" style={{ backgroundImage: 'radial-gradient(rgba(0,72,141,0.02) 1px, transparent 1px)', backgroundSize: '24px 24px' }}>
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                <div className={`flex gap-4 max-w-[85%] ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  {msg.role === 'model' && (
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-1">
                      <span className="material-symbols-outlined text-[18px]">smart_toy</span>
                    </div>
                  )}
                  <div className={`space-y-1 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div className={`p-5 rounded-2xl text-sm shadow-sm border relative ${msg.role === 'user' ? 'bg-primary text-white border-primary m3-elevation-2 rounded-tr-none' : msg.isError ? 'bg-red-50 text-red-900 border-red-200 rounded-tl-none' : 'bg-white text-on-surface-variant border-outline-variant/10 rounded-tl-none'}`}>
                      {msg.isError && (
                        <div className="flex items-center gap-2 mb-2 text-red-600 font-bold uppercase tracking-widest text-[9px]">
                          <span className="material-symbols-outlined text-[14px]">error</span>
                          System Notice
                        </div>
                      )}
                      {renderMessageContent(msg)}
                      {msg.isError && (
                        <div className="mt-4 pt-4 border-t border-red-200/50 flex justify-end">
                          <button onClick={() => { const m = [...messages].reverse().find(m => m.role === 'user'); if (m) handleSendMessage(m.text); }} className="flex items-center gap-2 px-4 py-2 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg text-xs font-bold transition-all">
                            <span className="material-symbols-outlined text-[16px]">refresh</span>
                            Retry Now
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest px-1">
                      {msg.role === 'user' ? 'You' : 'Gemini'} • {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start animate-in fade-in duration-300">
                <div className="flex gap-4 max-w-[80%]">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-1">
                    <span className="material-symbols-outlined text-[18px] animate-pulse">hourglass_top</span>
                  </div>
                  <div className="bg-white border border-outline-variant/10 p-5 rounded-2xl rounded-tl-none shadow-sm flex items-center gap-3">
                    <div className="flex gap-1">
                      <div className="w-1.5 h-1.5 bg-primary/20 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                      <div className="w-1.5 h-1.5 bg-primary/40 rounded-full animate-bounce" style={{ animationDelay: '200ms' }}></div>
                      <div className="w-1.5 h-1.5 bg-primary/60 rounded-full animate-bounce" style={{ animationDelay: '400ms' }}></div>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Thinking...</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <div className="absolute bottom-6 left-0 right-0 px-6 z-40 pointer-events-none flex justify-center w-full">
            <div className="pointer-events-auto bg-white/95 backdrop-blur-md p-2 pl-6 pr-2 rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.12)] border border-outline-variant/20 flex gap-4 items-center w-full max-w-3xl">
              <input type="text" placeholder="Query the Intelligence Oracle..." className="flex-1 bg-transparent border-none py-3 text-sm focus:outline-none focus:ring-0 text-on-surface placeholder:text-slate-400 font-medium" value={inputValue} onChange={(e) => setInputValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()} disabled={isLoading} />
              <button onClick={handleSendMessage} disabled={isLoading || !inputValue.trim()} className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all shrink-0 ${isLoading || !inputValue.trim() ? 'bg-slate-100 text-slate-300' : 'bg-primary text-white shadow-lg shadow-primary/20 hover:scale-105 active:scale-95'}`}>
                <span className="material-symbols-outlined text-[20px] ml-0.5">send</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className={`transition-all duration-300 ease-in-out flex flex-col bg-surface-container-low/30 border-l border-outline-variant/10 z-20 shrink-0 ${isSidebarOpen ? 'w-72 opacity-100' : 'w-0 opacity-0 border-none overflow-hidden'}`}>
          <div className="w-72 p-6 overflow-y-auto h-full space-y-4">
            <h4 className="text-[10px] font-extrabold uppercase tracking-widest text-primary flex items-center gap-2 mb-4">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              Source Transcripts
            </h4>
            <div className="space-y-2">
              {transcripts && transcripts.length > 0 ? transcripts.map((t, i) => (
                <div key={i} className="flex gap-3 p-3 bg-white rounded-xl shadow-sm border border-outline-variant/10 items-center hover:border-primary/30 transition-colors group cursor-default">
                  <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-extrabold shrink-0 group-hover:bg-primary group-hover:text-white transition-colors">{i + 1}</span>
                  <span className="text-xs font-semibold text-on-surface truncate" title={t}>{t}</span>
                </div>
              )) : (
                <p className="text-xs font-medium text-slate-400 italic">No transcripts mapped.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MeetingChatbot;