// ─── State ───────────────────────────────────────────────
let chatHistory = [];
let isLoading = false;

// ─── DOM References ──────────────────────────────────────
const heroSection  = document.getElementById('heroSection');
const chatSection  = document.getElementById('chatSection');
const chatMessages = document.getElementById('chatMessages');
const newThreadBtn = document.getElementById('newThreadBtn');

// Hero search input & send
const heroInput  = document.getElementById('searchInput');
const heroSend   = document.getElementById('sendBtn');

// Chat bottom input & send
const chatInput  = document.getElementById('chatInput');
const chatSend   = document.getElementById('chatSendBtn');

// ─── Modal Close ─────────────────────────────────────────
function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (!el) return;
    el.style.transition = 'opacity 0.2s, transform 0.2s';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-8px)';
    setTimeout(() => { el.style.display = 'none'; }, 220);
}

// ─── Auto-resize textareas ───────────────────────────────
function autoResize(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 200) + 'px';
}

[heroInput, chatInput].forEach(inp => {
    if (!inp) return;
    inp.addEventListener('input', () => autoResize(inp));
    inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage(inp);
        }
    });
});

// ─── Send buttons ─────────────────────────────────────────
if (heroSend)  heroSend.addEventListener('click',  () => sendMessage(heroInput));
if (chatSend)  chatSend.addEventListener('click',  () => sendMessage(chatInput));

// ─── New Thread ──────────────────────────────────────────
if (newThreadBtn) {
    newThreadBtn.addEventListener('click', () => {
        chatHistory = [];
        chatMessages.innerHTML = '';
        heroSection.style.display = 'flex';
        chatSection.style.display  = 'none';
        heroInput.value = '';
        autoResize(heroInput);
        heroInput.focus();
    });
}

// ─── Prompt / tag click ──────────────────────────────────
document.querySelectorAll('.prompt-item, .tag').forEach(item => {
    item.addEventListener('click', () => {
        const text = item.textContent.replace(/[<>\/]/g, '').trim();
        heroInput.value = text;
        autoResize(heroInput);
        sendMessage(heroInput);
    });
});

// ─── Core: Send Message ───────────────────────────────────
async function sendMessage(inputEl) {
    const message = (inputEl ? inputEl.value : '').trim();
    if (!message || isLoading) return;

    // Switch to chat view
    heroSection.style.display = 'none';
    chatSection.style.display  = 'flex';

    appendMessage('user', message);
    chatHistory.push({ role: 'user', text: message });

    if (inputEl) { inputEl.value = ''; autoResize(inputEl); }

    isLoading = true;
    setSendState(true);

    const msgId = 'msg-' + Date.now();
    appendMessage('assistant', '', msgId);

    try {
        const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message,
                history: chatHistory.slice(0, -1),
                session_id: 'default'
            })
        });

        if (!res.ok) throw new Error('Server error ' + res.status);

        const reader  = res.body.getReader();
        const decoder = new TextDecoder();
        let fullText  = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const lines = decoder.decode(value).split('\n');
            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                try {
                    const payload = JSON.parse(line.slice(6));
                    if (payload.error) {
                        updateMessage(msgId, 'Error: ' + payload.error, true);
                        break;
                    }
                    if (payload.chunk) {
                        fullText += payload.chunk;
                        updateMessage(msgId, fullText, false);
                    }
                    if (payload.done) {
                        updateMessage(msgId, fullText, true);
                        chatHistory.push({ role: 'model', text: fullText });
                    }
                } catch (_) {}
            }
        }
    } catch (err) {
        updateMessage(msgId,
            'Could not connect to server. Make sure Flask is running on port 5000.', true);
        console.error(err);
    } finally {
        isLoading = false;
        setSendState(false);
        if (chatInput) chatInput.focus();
    }
}

function setSendState(loading) {
    [heroSend, chatSend].forEach(btn => {
        if (!btn) return;
        btn.disabled = loading;
        btn.style.opacity = loading ? '0.5' : '1';
    });
}

// ─── Message DOM helpers ──────────────────────────────────
function appendMessage(role, text, id) {
    const wrap = document.createElement('div');
    wrap.className = 'message-wrapper ' + role;
    if (id) wrap.id = id;

    if (role === 'user') {
        wrap.innerHTML = `<div class="message user-message">${escHtml(text)}</div>`;
    } else {
        wrap.innerHTML = `
            <div class="message assistant-message">
                <div class="assistant-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                    </svg>
                </div>
                <div class="assistant-body">
                    ${text ? renderMd(text) : '<span class="typing-cursor"></span>'}
                </div>
            </div>`;
    }

    chatMessages.appendChild(wrap);
    wrap.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

function updateMessage(id, text, final) {
    const wrap = document.getElementById(id);
    if (!wrap) return;
    const body = wrap.querySelector('.assistant-body');
    if (!body) return;
    body.innerHTML = renderMd(text) + (final ? '' : '<span class="typing-cursor"></span>');
    wrap.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

// ─── Markdown renderer ────────────────────────────────────
function renderMd(raw) {
    if (!raw) return '';

    // Protect code blocks first
    const codeBlocks = [];
    let out = raw.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
        const idx = codeBlocks.length;
        codeBlocks.push(`<pre class="code-block"><div class="code-lang">${lang || 'code'}</div><code>${escHtml(code.trim())}</code></pre>`);
        return `\x00CODE${idx}\x00`;
    });

    // Inline code
    const inlineCodes = [];
    out = out.replace(/`([^`\n]+)`/g, (_, c) => {
        const idx = inlineCodes.length;
        inlineCodes.push(`<code class="inline-code">${escHtml(c)}</code>`);
        return `\x00INLINE${idx}\x00`;
    });

    out = escHtml(out);

    // Bold & italic
    out = out.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

    // Headers
    out = out.replace(/^### (.+)$/gm, '<h3 class="md-h3">$1</h3>');
    out = out.replace(/^## (.+)$/gm,  '<h2 class="md-h2">$1</h2>');
    out = out.replace(/^# (.+)$/gm,   '<h1 class="md-h1">$1</h1>');

    // Bullet list
    out = out.replace(/^[-*] (.+)$/gm, '<li>$1</li>');
    out = out.replace(/(<li>[\s\S]*?<\/li>)(\n(?!<li>)|$)/g, (m, list) => `<ul>${list}</ul>\n`);

    // Numbered list
    out = out.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // Horizontal rule
    out = out.replace(/^---$/gm, '<hr class="md-hr">');

    // Paragraphs
    out = out.split(/\n{2,}/).map(p => {
        p = p.trim();
        if (!p) return '';
        if (/^<(h[1-3]|ul|li|pre|hr)/.test(p)) return p;
        return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
    }).join('\n');

    // Restore placeholders
    out = out.replace(/\x00INLINE(\d+)\x00/g, (_, i) => inlineCodes[i]);
    out = out.replace(/\x00CODE(\d+)\x00/g,   (_, i) => codeBlocks[i]);

    return out;
}

function escHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ─── Email input toggle ───────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    const emailInput = document.getElementById('emailInput');
    const emailBtn   = document.getElementById('emailBtn');
    if (emailInput && emailBtn) {
        emailInput.addEventListener('input', () => {
            const has = emailInput.value.trim().length > 0;
            emailBtn.disabled = !has;
            emailBtn.classList.toggle('disabled', !has);
            emailBtn.style.backgroundColor = has ? '#111' : '';
            emailBtn.style.color = has ? '#fff' : '';
        });
    }
});
