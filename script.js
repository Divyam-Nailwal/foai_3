/**
 * ============================================================
 *  AI Chatbot Playground — script.js
 *  Powered by OpenRouter (chat) + Hugging Face (image gen)
 *
 *  SECURITY NOTE:
 *  Do NOT expose API keys in production. Store them as
 *  environment variables and route requests through a backend
 *  or serverless function (e.g., Netlify Functions, Vercel API
 *  Routes) to keep keys off the client.
 * ============================================================
 */

/* ============================================================
   🔑 CONFIGURATION — replace with your actual keys
   ============================================================ */
const CONFIG = {
  // OpenRouter: https://openrouter.ai/keys
  OPENROUTER_API_KEY: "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",
  // Free models — pick any one (all have :free suffix for free tier)
  // Options: "mistralai/mistral-7b-instruct:free"
  //          "google/gemma-3-27b-it:free"
  //          "deepseek/deepseek-r1:free"
  OPENROUTER_MODEL: "meta-llama/llama-3.3-70b-instruct:free",
  OPENROUTER_URL: "https://openrouter.ai/api/v1/chat/completions",

  // Hugging Face: https://huggingface.co/settings/tokens
  HF_API_KEY: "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",
  HF_IMG_URL: "https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-xl-base-1.0",
};


/* ============================================================
   📦 STATE
   ============================================================ */
// Conversation history for multi-turn context
let conversationHistory = [];
let isLoading = false;    // blocks duplicate requests


/* ============================================================
   🎯 DOM REFERENCES
   ============================================================ */
const chatContainer = document.getElementById("chatContainer");
const userInput = document.getElementById("userInput");
const sendBtn = document.getElementById("sendBtn");
const generateImageBtn = document.getElementById("generateImageBtn");
const clearChatBtn = document.getElementById("clearChatBtn");
const welcomeState = document.getElementById("welcomeState");


/* ============================================================
   🛠️ UTILITY HELPERS
   ============================================================ */

/**
 * Returns the current time formatted as HH:MM
 */
function getTimestamp() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * Scrolls the chat container to the very bottom.
 * Uses smooth scrolling for a polished feel.
 */
function scrollToBottom() {
  chatContainer.scrollTo({ top: chatContainer.scrollHeight, behavior: "smooth" });
}

/**
 * Hides the welcome/empty state card once the first message appears.
 */
function hideWelcome() {
  if (welcomeState) {
    welcomeState.style.display = "none";
  }
}

/**
 * Auto-resize the textarea to fit its content (up to its CSS max-height).
 */
function autoResizeInput() {
  userInput.style.height = "auto";
  userInput.style.height = userInput.scrollHeight + "px";
}

/**
 * Enables / disables interactive controls during API requests.
 * @param {boolean} disabled
 */
function setLoadingState(disabled) {
  isLoading = disabled;
  sendBtn.disabled = disabled;
  generateImageBtn.disabled = disabled;
  userInput.disabled = disabled;
}

/**
 * Simple HTML-escape to prevent XSS in text bubbles.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


/* ============================================================
   💬 UI — addMessageToUI()
   Injects a message bubble into the chat.
   @param {string}  content  — text HTML / DOM node to render
   @param {"user"|"bot"|"image"} role
   @param {boolean} isError  — style as error bubble
   @returns {HTMLElement}    — the bubble element itself
   ============================================================ */
function addMessageToUI(content, role, isError = false) {
  hideWelcome();

  const message = document.createElement("div");
  const bubbleWrap = document.createElement("div");
  const avatar = document.createElement("div");

  message.classList.add("message", role === "user" ? "user" : "bot");
  bubbleWrap.classList.add("bubble-wrap");
  avatar.classList.add("avatar");
  avatar.textContent = role === "user" ? "U" : "✦";

  let bubbleEl;

  if (role === "image") {
    // Image messages use a special layout (no outer .bubble wrapper)
    const badge = document.createElement("span");
    badge.classList.add("img-badge");
    badge.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="2.5"
           stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2"/>
        <circle cx="8.5" cy="8.5" r="1.5"/>
        <polyline points="21 15 16 10 5 21"/>
      </svg>
      Generated Image`;
    bubbleWrap.appendChild(badge);

    bubbleEl = document.createElement("div");
    bubbleEl.classList.add("image-bubble");
    if (typeof content === "string") {
      bubbleEl.innerHTML = content;
    } else {
      bubbleEl.appendChild(content);
    }
  } else {
    bubbleEl = document.createElement("div");
    bubbleEl.classList.add("bubble");
    if (isError) bubbleEl.classList.add("error-bubble");
    if (typeof content === "string") {
      bubbleEl.innerHTML = content;
    } else {
      bubbleEl.appendChild(content);
    }
  }

  // Timestamp
  const ts = document.createElement("span");
  ts.classList.add("timestamp");
  ts.textContent = getTimestamp();

  bubbleWrap.appendChild(bubbleEl);
  bubbleWrap.appendChild(ts);

  message.appendChild(avatar);
  message.appendChild(bubbleWrap);

  chatContainer.appendChild(message);
  scrollToBottom();

  return bubbleEl;
}


/* ============================================================
   ⏳ TYPING INDICATOR
   ============================================================ */
let typingEl = null;

/** Shows an animated "bot is typing" indicator. */
function showTypingIndicator() {
  const msg = document.createElement("div");
  const bubbleWrap = document.createElement("div");
  const avatar = document.createElement("div");
  const bubble = document.createElement("div");

  msg.classList.add("message", "bot");
  msg.id = "typingMsg";
  bubbleWrap.classList.add("bubble-wrap");
  avatar.classList.add("avatar");
  avatar.textContent = "✦";
  bubble.classList.add("bubble", "typing-bubble");
  bubble.innerHTML = "<span></span><span></span><span></span>";

  bubbleWrap.appendChild(bubble);
  msg.appendChild(avatar);
  msg.appendChild(bubbleWrap);
  chatContainer.appendChild(msg);
  typingEl = msg;
  scrollToBottom();
}

/** Removes the typing indicator from the DOM. */
function removeTypingIndicator() {
  if (typingEl) {
    typingEl.remove();
    typingEl = null;
  }
}


/* ============================================================
   🤖 queryAI() — OpenRouter Chat Completion
   Sends the full conversation history for multi-turn context.
   @param {string} userMessage
   @returns {Promise<string>} The AI's reply text
   ============================================================ */
async function queryAI(userMessage) {
  // Add new user turn to history
  conversationHistory.push({ role: "user", content: userMessage });

  const response = await fetch(CONFIG.OPENROUTER_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${CONFIG.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      // OpenRouter recommends sending these headers
      "HTTP-Referer": window.location.href,
      "X-Title": "AI Chatbot Playground",
    },
    body: JSON.stringify({
      model: CONFIG.OPENROUTER_MODEL,
      messages: conversationHistory,
    }),
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `API error ${response.status}`);
  }

  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content ?? "No response received.";

  // Append assistant turn to history for next round
  conversationHistory.push({ role: "assistant", content: reply });

  return reply;
}


/* ============================================================
   🖼️ generateImage() — Hugging Face Stable Diffusion
   Calls the HF inference API and returns an object URL for
   the generated image blob.
   @param {string} prompt
   @returns {Promise<string>} Object URL (blob:…)
   ============================================================ */
async function generateImage(prompt) {
  const response = await fetch(CONFIG.HF_IMG_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${CONFIG.HF_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ inputs: prompt }),
  });

  if (!response.ok) {
    // HF may return JSON error or a plain 503 while model loads
    const text = await response.text().catch(() => "");
    throw new Error(`Image API error ${response.status}${text ? ": " + text.slice(0, 120) : ""}`);
  }

  const blob = await response.blob();

  if (!blob.type.startsWith("image/")) {
    // Model may have returned JSON explaining it's still loading
    throw new Error("Model is loading — please wait ~20 seconds and try again.");
  }

  return URL.createObjectURL(blob);
}


/* ============================================================
   📤 sendMessage() — Handle chat send
   ============================================================ */
async function sendMessage() {
  const text = userInput.value.trim();
  if (!text || isLoading) return;

  // Clear input and reset height
  userInput.value = "";
  autoResizeInput();

  // Show user bubble
  addMessageToUI(escapeHtml(text).replace(/\n/g, "<br>"), "user");

  // Disable controls & show typing
  setLoadingState(true);
  showTypingIndicator();

  try {
    const reply = await queryAI(text);
    removeTypingIndicator();

    // Convert newlines and basic markdown-like formatting
    const formatted = escapeHtml(reply)
      .replace(/\n/g, "<br>")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code style='background:rgba(139,92,246,0.15);padding:1px 5px;border-radius:4px;font-size:13px;'>$1</code>");

    addMessageToUI(formatted, "bot");

  } catch (err) {
    removeTypingIndicator();
    console.error("[Chat Error]", err);
    addMessageToUI(
      `⚠️ <strong>Error:</strong> ${escapeHtml(err.message)}`,
      "bot",
      true
    );
  } finally {
    setLoadingState(false);
    userInput.focus();
  }
}


/* ============================================================
   🖼️ handleGenerateImage() — Handle image gen click
   ============================================================ */
async function handleGenerateImage() {
  const prompt = userInput.value.trim();
  if (!prompt) {
    userInput.focus();
    userInput.placeholder = "Enter an image prompt first…";
    setTimeout(() => { userInput.placeholder = "Message AI Chatbot..."; }, 2500);
    return;
  }

  // Show user prompt bubble
  addMessageToUI(
    `🖼️ <em>Generate image:</em> ${escapeHtml(prompt)}`,
    "user"
  );

  userInput.value = "";
  autoResizeInput();
  setLoadingState(true);

  // Show skeleton loader
  const skeletonHTML = `
    <div class="image-skeleton">
      <div class="spinner"></div>
      <span>Generating image…</span>
    </div>`;
  const imageBubble = addMessageToUI(skeletonHTML, "image");

  try {
    const imageUrl = await generateImage(prompt);

    // Replace skeleton with real image
    imageBubble.innerHTML = `
      <img src="${imageUrl}" alt="${escapeHtml(prompt)}" loading="lazy" />
      <p class="image-caption">✦ "${escapeHtml(prompt)}"</p>
    `;

  } catch (err) {
    console.error("[Image Error]", err);
    imageBubble.innerHTML = `
      <div style="padding:12px;text-align:center;color:var(--error);font-size:13px;">
        ⚠️ ${escapeHtml(err.message)}
      </div>`;
  } finally {
    setLoadingState(false);
    userInput.focus();
  }
}


/* ============================================================
   🧹 clearChat() — Reset conversation
   ============================================================ */
function clearChat() {
  conversationHistory = [];
  chatContainer.innerHTML = "";

  // Re-add welcome state
  if (welcomeState) {
    const welcome = welcomeState.cloneNode(true);
    welcome.style.display = "";
    chatContainer.appendChild(welcome);
    // Re-attach chip listeners
    welcome.querySelectorAll(".chip").forEach(chip => {
      chip.addEventListener("click", () => {
        userInput.value = chip.dataset.prompt;
        autoResizeInput();
        userInput.focus();
      });
    });
  }
}


/* ============================================================
   🎧 EVENT LISTENERS
   ============================================================ */

// Send button click
sendBtn.addEventListener("click", sendMessage);

// Image generation button click
generateImageBtn.addEventListener("click", handleGenerateImage);

// Clear chat button
clearChatBtn.addEventListener("click", clearChat);

// Keyboard: Enter = send, Shift+Enter = newline
userInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// Auto-resize textarea as user types
userInput.addEventListener("input", autoResizeInput);

// Suggestion chips on welcome screen
document.querySelectorAll(".chip").forEach(chip => {
  chip.addEventListener("click", () => {
    userInput.value = chip.dataset.prompt;
    autoResizeInput();
    userInput.focus();
  });
});

// Sidebar nav — visual active state only (single-page app)
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  });
});

// Focus input on load
userInput.focus();
