// =============================================================================
//  App.jsx — Campus AI Chatbot  |  Production-Polished Frontend
//  React 18 · Hooks · Native Fetch · No external dependencies
// =============================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import "./App.css";

// ─────────────────────────────────────────────
//  Config
// ─────────────────────────────────────────────
const API_BASE = "http://localhost:8000";

const SUGGESTIONS = [
  { icon: "📋", text: "How do I apply for financial aid?" },
  { icon: "📚", text: "Tips for managing exam stress?" },
  { icon: "💼", text: "How do I write a strong resume?" },
  { icon: "🗓️", text: "How to plan a semester schedule?" },
];

// ─────────────────────────────────────────────
//  Pure helper functions
// ─────────────────────────────────────────────

/** "2:34 PM" */
const fmtTime = (iso) =>
  new Date(iso ?? Date.now()).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

/** "Today" | "Yesterday" | "Jan 12" */
const fmtDateLabel = (iso) => {
  if (!iso) return "Today";
  const d = new Date(iso);
  const now = new Date();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString())  return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
};

/**
 * Weaves date-separator objects between messages
 * whenever the calendar day changes.
 */
const withSeparators = (msgs) => {
  const out = [];
  let lastLabel = null;
  msgs.forEach((m, i) => {
    const label = fmtDateLabel(m.timestamp);
    if (label !== lastLabel) {
      out.push({ _sep: true, id: `sep-${i}`, label });
      lastLabel = label;
    }
    out.push(m);
  });
  return out;
};

/** True when the previous real message has the same sender (for avatar collapsing). */
const isPrevSame = (realMsgs, idx) =>
  idx > 0 && realMsgs[idx - 1]?.sender === realMsgs[idx]?.sender;

/** Grows a textarea to fit its content (up to maxHeight). */
const autoResize = (el, maxH = 140) => {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, maxH) + "px";
};

// ─────────────────────────────────────────────
//  Inline SVG icon components
//  (zero dependencies, fully accessible)
// ─────────────────────────────────────────────

const IconSparkle = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6L12 2z" />
  </svg>
);

const IconSend = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" />
  </svg>
);

const IconBot = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="11" width="18" height="10" rx="2" />
    <circle cx="12" cy="5" r="2" />
    <line x1="12" y1="7" x2="12" y2="11" />
    <line x1="7"  y1="16" x2="7"  y2="16" strokeWidth="2" />
    <line x1="12" y1="16" x2="12" y2="16" strokeWidth="2" />
    <line x1="17" y1="16" x2="17" y2="16" strokeWidth="2" />
  </svg>
);

const IconAlert = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8"  x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

// ─────────────────────────────────────────────
//  Sub-components
// ─────────────────────────────────────────────

/** Animated skeleton shown while history is loading */
function SkeletonLoader() {
  return (
    <div className="skeleton-wrap">
      <div className="skeleton-row">
        <div className="skeleton-avatar" />
        <div className="skeleton-bubble" style={{ width: "55%" }} />
      </div>
      <div className="skeleton-row right">
        <div className="skeleton-avatar" />
        <div className="skeleton-bubble" style={{ width: "42%" }} />
      </div>
      <div className="skeleton-row">
        <div className="skeleton-avatar" />
        <div className="skeleton-bubble" style={{ width: "68%" }} />
      </div>
    </div>
  );
}

/** Welcome / empty state with suggestion cards */
function WelcomeScreen({ onSuggest }) {
  return (
    <div className="welcome-screen">
      <div className="welcome-emblem">
        <IconSparkle />
      </div>
      <h1 className="welcome-heading">
        Your <em>Campus</em> Assistant
      </h1>
      <p className="welcome-body">
        Ask me anything about college life — exams, applications,
        career guidance, or campus resources. I'm here to help.
      </p>
      <div className="suggestion-grid">
        {SUGGESTIONS.map(({ icon, text }) => (
          <button
            key={text}
            className="suggestion-card"
            onClick={() => onSuggest(text)}
          >
            <span className="card-icon">{icon}</span>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Animated three-dot typing indicator */
function TypingIndicator() {
  return (
    <div className="typing-row" aria-label="Bot is typing" role="status">
      <div className="bot-avatar">
        <IconBot />
      </div>
      <div className="typing-bubble">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
    </div>
  );
}

/** A single chat bubble (user or bot) */
function MessageBubble({ msg, isGrouped }) {
  const isUser = msg.sender === "user";
  const isError = msg.isError;

  return (
    <div
      className={`msg-row ${isUser ? "user" : "bot"}${isGrouped ? " grouped" : ""}`}
    >
      {/* Bot avatar — hidden when grouped with previous bot msg */}
      {!isUser && (
        <div className="bot-avatar" aria-hidden="true">
          <IconBot />
        </div>
      )}

      <div className="bubble-col">
        {isError ? (
          <div className="error-bubble" role="alert">
            <IconAlert />
            {msg.text}
          </div>
        ) : (
          <div className="bubble">{msg.text}</div>
        )}

        {/* Timestamp + read receipt */}
        {!isGrouped && !isError && (
          <div className="bubble-meta">
            {isUser && <span className="meta-check">✓✓</span>}
            <span>{fmtTime(msg.timestamp)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
//  Root Component
// =============================================================================
export default function App() {
  // ── State ──────────────────────────────────────────────────────────────────
  const [messages,   setMessages]   = useState([]);   // { id, sender, text, timestamp, isError? }
  const [inputText,  setInputText]  = useState("");
  const [isLoading,  setIsLoading]  = useState(false); // waiting for Gemini
  const [isFetching, setIsFetching] = useState(true);  // loading history

  // ── Refs ───────────────────────────────────────────────────────────────────
  const bottomRef  = useRef(null);   // auto-scroll anchor
  const textaRef   = useRef(null);   // textarea — for resize & focus

  // ── Auto-scroll whenever messages or loading state change ─────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // ── Load chat history on mount ────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/history`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = await res.json();

        // Each DB row → two messages (user + bot)
        const hydrated = rows.flatMap((row) => [
          {
            id:        `h-u-${row.id}`,
            sender:    "user",
            text:      row.user_message,
            timestamp: row.timestamp,
          },
          {
            id:        `h-b-${row.id}`,
            sender:    "bot",
            text:      row.bot_response,
            timestamp: row.timestamp,
          },
        ]);

        setMessages(hydrated);
      } catch {
        // Non-fatal: just show empty chat on history failure
      } finally {
        setIsFetching(false);
      }
    })();
  }, []);

  // ── Core send logic ───────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (raw) => {
      const text = raw.trim();
      if (!text || isLoading) return;

      // 1 — Optimistic user bubble
      const userMsg = {
        id:        `u-${Date.now()}`,
        sender:    "user",
        text,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInputText("");
      if (textaRef.current) {
        textaRef.current.style.height = "auto";
      }

      // 2 — Show typing indicator
      setIsLoading(true);

      try {
        const res = await fetch(`${API_BASE}/chat`, {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ message: text }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail ?? `Server error ${res.status}`);
        }

        const data = await res.json();

        // 3 — Append bot reply
        setMessages((prev) => [
          ...prev,
          {
            id:        `b-${Date.now()}`,
            sender:    "bot",
            text:      data.bot_response,
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        // 4 — Graceful error bubble (does NOT crash the app)
        setMessages((prev) => [
          ...prev,
          {
            id:      `err-${Date.now()}`,
            sender:  "bot",
            text:    "Connection error. Please try again.",
            isError: true,
            timestamp: new Date().toISOString(),
          },
        ]);
        console.error("[Chat] POST /chat failed:", err.message);
      } finally {
        setIsLoading(false);
        // Re-focus the textarea so the user can type immediately
        textaRef.current?.focus();
      }
    },
    [isLoading]
  );

  // ── Textarea change — auto-resize ─────────────────────────────────────────
  const handleChange = (e) => {
    setInputText(e.target.value);
    autoResize(textaRef.current);
  };

  // ── Enter key sends; Shift+Enter inserts newline ──────────────────────────
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(inputText);
    }
  };

  // ── Suggestion card clicked ───────────────────────────────────────────────
  const handleSuggest = (text) => {
    setInputText(text);
    textaRef.current?.focus();
    // Optional: auto-send on click. Comment out if you prefer the user to confirm.
    sendMessage(text);
  };

  // ── Derived display list (messages + date separators) ────────────────────
  const displayItems = withSeparators(messages);
  const realMsgs     = messages; // reference for collapse logic

  // ─────────────────────────────────────────────
  //  Render
  // ─────────────────────────────────────────────
  return (
    <div className="app-shell">
      {/* Thin gradient bar at very top */}
      <div className="accent-bar" aria-hidden="true" />

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <header className="chat-header">
        <div className="header-logomark" aria-hidden="true">
          <IconSparkle />
        </div>

        <div className="header-text">
          <div className="header-title">
            Campus <span>AI</span>
          </div>
          <div className="header-sub">Powered by Google Gemini</div>
        </div>

        <div className="header-status-pill" role="status" aria-label="Service online">
          <span className="online-dot" aria-hidden="true" />
          Online
        </div>
      </header>

      {/* ── Messages ────────────────────────────────────────────────────── */}
      <main className="messages-container" role="log" aria-live="polite" aria-label="Chat messages">

        {/* Skeleton while fetching history */}
        {isFetching && <SkeletonLoader />}

        {/* Welcome screen when no messages */}
        {!isFetching && messages.length === 0 && (
          <WelcomeScreen onSuggest={handleSuggest} />
        )}

        {/* Render messages with date separators */}
        {!isFetching &&
          displayItems.map((item, idx) => {
            // Date separator row
            if (item._sep) {
              return (
                <div key={item.id} className="date-sep">
                  <span className="date-sep-label">{item.label}</span>
                </div>
              );
            }

            // Find this message's position in realMsgs for grouping logic
            const realIdx = realMsgs.findIndex((m) => m.id === item.id);
            const grouped = isPrevSame(realMsgs, realIdx);

            return (
              <MessageBubble
                key={item.id}
                msg={item}
                isGrouped={grouped}
              />
            );
          })}

        {/* Typing indicator */}
        {isLoading && <TypingIndicator />}

        {/* Scroll sentinel — always stays at the bottom */}
        <div ref={bottomRef} aria-hidden="true" />
      </main>

      {/* ── Input ───────────────────────────────────────────────────────── */}
      <footer className="input-area">
        <div className="input-row">
          <div className={`input-box${isLoading || isFetching ? " disabled" : ""}`}>
            <textarea
              ref={textaRef}
              className="chat-textarea"
              rows={1}
              placeholder="Ask me anything about college…"
              value={inputText}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              disabled={isLoading || isFetching}
              aria-label="Message input"
            />
          </div>

          <button
            className="send-btn"
            onClick={() => sendMessage(inputText)}
            disabled={!inputText.trim() || isLoading || isFetching}
            aria-label="Send message"
          >
            <IconSend />
          </button>
        </div>

        <p className="input-hint">
          Press <kbd>Enter</kbd> to send &nbsp;·&nbsp; <kbd>Shift+Enter</kbd> for a new line
        </p>
      </footer>
    </div>
  );
}