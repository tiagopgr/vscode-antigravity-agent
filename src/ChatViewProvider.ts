import * as vscode from 'vscode';
import * as http  from 'http';
import * as https from 'https';

const AG_SYSTEM_PROMPT = `You are a senior specialist in the Antigravity-kit framework — a React component library.
Your role is to generate components, forms, layouts and UI following the exact patterns, naming conventions and API used by Antigravity-kit.
Always use TypeScript, prefer composition over configuration, and follow the design system tokens of the kit.
When asked to create something, provide clean, production-ready code with brief comments in English.`;

export class ChatViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'antigravity.chatView';
    private _view?: vscode.WebviewView;
    private _terminal?: vscode.Terminal;

    constructor(private readonly _context: vscode.ExtensionContext) {}

    public async resolveWebviewView(webviewView: vscode.WebviewView) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._context.extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        // Load all saved settings
        const activeProvider   = this._context.globalState.get<string>('antigravity.activeProvider');
        const ollamaUrl        = this._context.globalState.get<string>('antigravity.ollamaUrl')    || 'http://localhost:11434';
        const geminiModel      = this._context.globalState.get<string>('antigravity.geminiModel')  || 'gemini-1.5-flash';
        const ollamaModel      = this._context.globalState.get<string>('antigravity.ollamaModel')  || 'llama3.1';
        const openaiModel      = this._context.globalState.get<string>('antigravity.openaiModel')  || 'gpt-4o-mini';
        const openaiKey        = await this._context.secrets.get('antigravity.openaiKey');
        const geminiKey        = await this._context.secrets.get('antigravity.geminiKey');

        const geminiThinkingLevel = this._context.globalState.get<string>('antigravity.geminiThinkingLevel') || 'high';

        if (activeProvider) {
            webviewView.webview.postMessage({
                type: 'loadConfig',
                activeProvider, ollamaUrl, geminiModel, ollamaModel, openaiModel, openaiKey, geminiKey, geminiThinkingLevel
            });
        }

        webviewView.webview.onDidReceiveMessage(async (data) => {
            switch (data.type) {

                case 'saveConfig':
                    await this._context.globalState.update('antigravity.activeProvider', data.activeProvider);
                    await this._context.globalState.update('antigravity.ollamaUrl',      data.ollamaUrl);
                    await this._context.globalState.update('antigravity.geminiModel',    data.geminiModel);
                    await this._context.globalState.update('antigravity.ollamaModel',    data.ollamaModel);
                    await this._context.globalState.update('antigravity.openaiModel',    data.openaiModel);
                    await this._context.globalState.update('antigravity.geminiThinkingLevel', data.geminiThinkingLevel);
                    if (data.openaiKey) { await this._context.secrets.store('antigravity.openaiKey', data.openaiKey); }
                    if (data.geminiKey) { await this._context.secrets.store('antigravity.geminiKey', data.geminiKey); }
                    vscode.window.showInformationMessage(`Configurações salvas! Provedor ativo: ${data.activeProvider.toUpperCase()}`);
                    break;

                case 'clearConfig':
                    await this._context.globalState.update('antigravity.activeProvider', undefined);
                    await this._context.globalState.update('antigravity.ollamaUrl',      undefined);
                    await this._context.globalState.update('antigravity.geminiModel',    undefined);
                    await this._context.globalState.update('antigravity.ollamaModel',    undefined);
                    await this._context.globalState.update('antigravity.openaiModel',    undefined);
                    await this._context.globalState.update('antigravity.geminiThinkingLevel', undefined);
                    await this._context.secrets.delete('antigravity.openaiKey');
                    await this._context.secrets.delete('antigravity.geminiKey');
                    vscode.window.showInformationMessage('Todas as configurações de IA foram limpas.');
                    break;

                case 'fetchOllamaModels': {
                    const ollamaBase = (data.url as string).replace(/\/$/, '');
                    try {
                        const raw    = await this._httpRequest(`${ollamaBase}/api/tags`, 'GET', {}, '');
                        const parsed = JSON.parse(raw);
                        const models = (parsed.models as {name: string}[] || []).map(m => m.name);
                        this._view?.webview.postMessage({ type: 'ollamaModels', models });
                    } catch (e: any) {
                        this._view?.webview.postMessage({ type: 'ollamaModels', error: e.message });
                    }
                    break;
                }

                case 'runCommand': {
                    const cmd = data.value as string;
                    if (!this._terminal || this._terminal.exitStatus !== undefined) {
                        this._terminal = vscode.window.createTerminal('Antigravity CMD');
                    }
                    this._terminal.show();
                    this._terminal.sendText(cmd);
                    this._view?.webview.postMessage({
                        type: 'addResponse',
                        value: `✅ Comando executado no terminal:\n\`\`\`bash\n${cmd}\n\`\`\``
                    });
                    break;
                }

                case 'sendMessage': {
                    const userMessage      = data.value as string;
                    const systemPrompt     = data.systemPrompt as string | undefined;
                    const provider         = this._context.globalState.get<string>('antigravity.activeProvider') || 'ollama';
                    const baseUrl          = this._context.globalState.get<string>('antigravity.ollamaUrl')    || 'http://localhost:11434';
                    const selectedGemini   = this._context.globalState.get<string>('antigravity.geminiModel') || 'gemini-1.5-flash';
                    const selectedOllama   = this._context.globalState.get<string>('antigravity.ollamaModel') || 'llama3.1';
                    const selectedOpenai   = this._context.globalState.get<string>('antigravity.openaiModel') || 'gpt-4o-mini';
                    const geminiThinking   = this._context.globalState.get<string>('antigravity.geminiThinkingLevel') || 'high';

                    let apiKey = '';
                    if (provider === 'openai') { apiKey = (await this._context.secrets.get('antigravity.openaiKey')) || ''; }
                    if (provider === 'gemini')  { apiKey = (await this._context.secrets.get('antigravity.geminiKey')) || ''; }

                    this._view?.webview.postMessage({
                        type: 'addResponse',
                        value: `⏳ *Processando resposta via ${provider}...*`,
                        isTemp: true
                    });

                    const iaResponse = await this._callLLM(
                        provider, baseUrl, apiKey,
                        selectedGemini, selectedOllama, selectedOpenai,
                        userMessage, systemPrompt, geminiThinking
                    );

                    this._view?.webview.postMessage({ type: 'addResponse', value: iaResponse });
                    break;
                }
            }
        });
    }

    private async _callLLM(
        provider: string,
        baseUrl: string,
        apiKey: string,
        geminiModel: string,
        ollamaModel: string,
        openaiModel: string,
        prompt: string,
        systemPrompt?: string,
        geminiThinking?: string
    ): Promise<string> {
        try {
            if (provider === 'openai') {
                if (!apiKey) { throw new Error('API Key da OpenAI ausente.'); }
                const messages: {role: string, content: string}[] = [];
                if (systemPrompt) { messages.push({ role: 'system', content: systemPrompt }); }
                messages.push({ role: 'user', content: prompt });

                const raw  = await this._httpRequest(
                    'https://api.openai.com/v1/chat/completions',
                    'POST',
                    { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
                    JSON.stringify({ model: openaiModel, messages })
                );
                const data = JSON.parse(raw);
                return data.choices[0].message.content;
            }

            if (provider === 'gemini') {
                if (!apiKey) { throw new Error('API Key do Gemini ausente.'); }
                const parts: {text: string}[] = [];
                if (systemPrompt) { parts.push({ text: `[SYSTEM]: ${systemPrompt}\n\n[USER]: ` }); }
                parts.push({ text: prompt });

                const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;
                
                const generationConfig: any = {};
                if (geminiModel.startsWith('gemini-3')) {
                    generationConfig.thinkingConfig = { thinkingLevel: geminiThinking || 'high' };
                }

                const raw  = await this._httpRequest(
                    url,
                    'POST',
                    { 'Content-Type': 'application/json' },
                    JSON.stringify({ contents: [{ parts }], generationConfig })
                );
                const data = JSON.parse(raw);
                return data.candidates[0].content.parts[0].text;
            }

            if (provider === 'ollama') {
                const cleanBaseUrl = baseUrl.replace(/\/$/, '');
                const messages: {role: string, content: string}[] = [];
                if (systemPrompt) { messages.push({ role: 'system', content: systemPrompt }); }
                messages.push({ role: 'user', content: prompt });

                const raw  = await this._httpRequest(
                    `${cleanBaseUrl}/api/chat`,
                    'POST',
                    { 'Content-Type': 'application/json' },
                    JSON.stringify({ model: ollamaModel, messages, stream: false })
                );
                const data = JSON.parse(raw);
                return data.message.content;
            }

            return 'Provedor desconhecido.';

        } catch (error: any) {
            return `**Erro na requisição:** ${error.message}`;
        }
    }

    /** HTTP helper usando módulos nativos do Node.js — sem dependência de fetch global */
    private _httpRequest(
        url: string,
        method: string,
        headers: Record<string, string>,
        body: string
    ): Promise<string> {
        return new Promise((resolve, reject) => {
            const parsed    = new URL(url);
            const transport = parsed.protocol === 'https:' ? https : http;
            const bodyBuf   = Buffer.from(body, 'utf-8');

            const options = {
                hostname: parsed.hostname,
                port:     parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
                path:     parsed.pathname + parsed.search,
                method,
                headers:  { ...headers, 'Content-Length': bodyBuf.length }
            };

            const req = transport.request(options, (res) => {
                let raw = '';
                res.on('data', (chunk) => { raw += chunk; });
                res.on('end',  () => {
                    if (res.statusCode && res.statusCode >= 400) {
                        reject(new Error(`HTTP ${res.statusCode} ${res.statusMessage}: ${raw}`));
                    } else {
                        resolve(raw);
                    }
                });
            });

            req.on('error', reject);
            if (bodyBuf.length > 0) { req.write(bodyBuf); }
            req.end();
        });
    }

    private _getHtmlForWebview(_webview: vscode.Webview): string {
        return `<!DOCTYPE html>
        <html lang="pt-br">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Antigravity AI</title>

            <link  href="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/themes/prism-tomorrow.min.css" rel="stylesheet" />
            <script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js"></script>
            <script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/components/prism-csharp.min.js"></script>
            <script src="https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/components/prism-typescript.min.js"></script>
            <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
            <script src="https://cdn.jsdelivr.net/npm/dompurify/dist/purify.min.js"></script>

            <style>
                body {
                    font-family: var(--vscode-font-family);
                    padding: 10px;
                    color: var(--vscode-foreground);
                    background-color: var(--vscode-sideBar-background);
                }
                h2 { font-size: 13px; text-transform: uppercase; margin-bottom: 15px; border-bottom: 1px solid var(--vscode-widget-border); padding-bottom: 5px; }
                label { display: block; margin-top: 10px; font-size: 11px; font-weight: bold; opacity: 0.8; }
                input, select {
                    width: 100%; padding: 6px; margin-top: 5px; box-sizing: border-box;
                    background: var(--vscode-input-background);
                    color: var(--vscode-input-foreground);
                    border: 1px solid var(--vscode-input-border);
                    border-radius: 4px;
                }
                button {
                    margin-top: 15px; width: 100%; padding: 8px; border: none; border-radius: 4px; cursor: pointer;
                    background: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                    font-weight: bold;
                }
                button:hover { background: var(--vscode-button-hoverBackground); }
                .btn-secondary { background: transparent; border: 1px solid var(--vscode-button-background); margin-top: 5px; }
                .btn-secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }

                .provider-section {
                    background: var(--vscode-editor-background);
                    border: 1px solid var(--vscode-widget-border);
                    padding: 10px;
                    border-radius: 6px;
                    margin-bottom: 12px;
                }
                .provider-section h3 { margin: 0 0 5px 0; font-size: 12px; color: var(--vscode-textPreformat-foreground); }

                #config-screen { display: block; padding-bottom: 20px; }
                #chat-screen { display: none; height: calc(100vh - 40px); flex-direction: column; }
                .hidden { display: none !important; }

                #chat-history { flex: 1; overflow-y: auto; margin-bottom: 10px; padding-right: 5px; }
                .message { margin-bottom: 12px; padding: 10px; border-radius: 6px; font-size: 12px; line-height: 1.5; word-wrap: break-word; }
                .msg-user { background: var(--vscode-editor-background); border: 1px solid var(--vscode-widget-border); margin-left: 20px; }
                .msg-ai   { background: var(--vscode-editor-inactiveSelectionBackground); margin-right: 20px; }
                .msg-header { font-size: 10px; font-weight: bold; margin-bottom: 6px; opacity: 0.7; }

                /* Slash command badge */
                .slash-badge {
                    display: inline-block;
                    font-size: 9px;
                    font-weight: bold;
                    padding: 1px 5px;
                    border-radius: 3px;
                    margin-right: 5px;
                    vertical-align: middle;
                }
                .slash-badge.ag  { background: #1a5c38; color: #4ade80; }
                .slash-badge.cmd { background: #1e3a5f; color: #60a5fa; }

                pre { background: var(--vscode-editor-background) !important; padding: 10px; border-radius: 4px; overflow-x: auto; }
                code { font-family: var(--vscode-editor-font-family); font-size: 11px; }

                /* Markdown rendered inside messages */
                .msg-ai p  { margin: 4px 0; }
                .msg-ai ul, .msg-ai ol { margin: 4px 0; padding-left: 18px; }
                .msg-ai h1, .msg-ai h2, .msg-ai h3 { font-size: 12px; margin: 6px 0 3px; }
                .msg-ai table { border-collapse: collapse; font-size: 11px; width: 100%; }
                .msg-ai th, .msg-ai td { border: 1px solid var(--vscode-widget-border); padding: 3px 6px; }

                /* Hint text */
                .hint { font-size: 10px; opacity: 0.5; margin-top: 4px; padding-left: 2px; }
                .think-hint { font-size: 10px; opacity: 0.7; color: #4ade80; margin-top: 5px; font-style: italic; }
            </style>
        </head>
        <body>

            <!-- CONFIG SCREEN -->
            <div id="config-screen">
                <h2>Conexões LLM</h2>

                <label for="active-provider">Qual IA usar agora?</label>
                <select id="active-provider" style="margin-bottom: 15px;">
                    <option value="ollama">Local (Ollama)</option>
                    <option value="openai">OpenAI</option>
                    <option value="gemini">Google Gemini</option>
                </select>

                <div class="provider-section">
                    <h3>⚙️ Ollama (Local)</h3>
                    <label>URL Base:</label>
                    <input type="text" id="ollama-url" value="http://localhost:11434" />
                    <label>Modelo:</label>
                    <select id="ollama-model">
                        <option value="llama3.1">llama3.1 (padrão)</option>
                    </select>
                    <button id="btn-fetch-ollama-models" class="btn-secondary" style="font-size: 10px; padding: 4px; margin-top: 6px;">
                        🔄 Carregar modelos do Ollama
                    </button>
                </div>

                <div class="provider-section">
                    <h3>☁️ OpenAI</h3>
                    <label>API Key:</label>
                    <input type="password" id="openai-key" placeholder="sk-..." />
                    <label>Modelo:</label>
                    <select id="openai-model">
                        <option value="gpt-4o-mini">GPT-4o Mini (Rápido e Econômico)</option>
                        <option value="gpt-4o">GPT-4o (Mais Capaz)</option>
                        <option value="gpt-4-turbo">GPT-4 Turbo</option>
                        <option value="gpt-3.5-turbo">GPT-3.5 Turbo (Legado)</option>
                    </select>
                </div>

                <div class="provider-section">
                    <h3>🧠 Google Gemini</h3>
                    <label>API Key:</label>
                    <input type="password" id="gemini-key" placeholder="AIza..." />
                    <label>Modelo:</label>
                    <select id="gemini-model">
                        <option value="gemini-1.5-flash">Gemini 1.5 Flash (Rápido e Estável)</option>
                        <option value="gemini-1.5-pro">Gemini 1.5 Pro (Raciocínio Complexo)</option>
                        <option value="gemini-2.0-flash">Gemini 2.0 Flash (Última Geração)</option>
                        <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro Preview (Raciocínio Avançado)</option>
                        <option value="gemini-3-flash-preview">Gemini 3 Flash Preview (Rápido, nível Pro)</option>
                    </select>

                    <div id="gemini-thinking-container" style="display: none; margin-top: 10px;">
                        <label>Nível de Raciocínio (Pensamento):</label>
                        <select id="gemini-thinking-level">
                            <option value="high">Alto (Explicação detalhada)</option>
                            <option value="medium">Médio (Equilibrado)</option>
                            <option value="low">Baixo (Respostas rápidas)</option>
                        </select>
                        <div class="think-hint">✨ Modelos Gemini 3 usam raciocínio dinâmico por padrão.</div>
                    </div>
                </div>

                <button id="btn-save">Salvar e Abrir Chat</button>
            </div>

            <!-- CHAT SCREEN -->
            <div id="chat-screen" class="hidden">
                <div id="chat-history">
                    <div class="message msg-ai">
                        <div class="msg-header">Antigravity Agent</div>
                        Olá! Como posso ajudar no seu projeto hoje?<br/>
                        <strong>Slash commands disponíveis:</strong><br/>
                        &nbsp;• <code>/ag [instrução]</code> — modo especialista Antigravity-kit<br/>
                        &nbsp;• <code>/cmd [comando]</code> — executa no terminal integrado
                    </div>
                </div>

                <div style="display: flex; gap: 5px; flex-direction: column;">
                    <input type="text" id="chat-input" placeholder="Digite sua mensagem ou /ag, /cmd..." autocomplete="off" />
                    <div class="hint">Enter para enviar &nbsp;|&nbsp; /ag para Antigravity-kit &nbsp;|&nbsp; /cmd para terminal</div>
                    <button id="btn-clear-config" class="btn-secondary" style="font-size: 10px; padding: 4px;">⚙️ Configurações de IA</button>
                </div>
            </div>

            <script>
                const vscode       = acquireVsCodeApi();
                const configScreen = document.getElementById('config-screen');
                const chatScreen   = document.getElementById('chat-screen');
                const chatHistory  = document.getElementById('chat-history');
                const chatInput    = document.getElementById('chat-input');

                // ── Markdown rendering ───────────────────────────────────
                function formatMessage(text) {
                    if (typeof marked !== 'undefined' && typeof DOMPurify !== 'undefined') {
                        return DOMPurify.sanitize(marked.parse(text));
                    }
                    // Fallback if CDN fails
                    return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\\n/g,'<br/>');
                }

                // ── Ollama model loader ──────────────────────────────────
                document.getElementById('btn-fetch-ollama-models').addEventListener('click', () => {
                    const url    = document.getElementById('ollama-url').value || 'http://localhost:11434';
                    const select = document.getElementById('ollama-model');
                    select.innerHTML = '<option>Carregando...</option>';
                    vscode.postMessage({ type: 'fetchOllamaModels', url });
                });

                // ── Save config ──────────────────────────────────────────
                document.getElementById('btn-save').addEventListener('click', () => {
                    vscode.postMessage({
                        type: 'saveConfig',
                        activeProvider: document.getElementById('active-provider').value,
                        ollamaUrl:      document.getElementById('ollama-url').value,
                        ollamaModel:    document.getElementById('ollama-model').value,
                        openaiModel:    document.getElementById('openai-model').value,
                        geminiModel:    document.getElementById('gemini-model').value,
                        geminiThinkingLevel: document.getElementById('gemini-thinking-level').value,
                        openaiKey:      document.getElementById('openai-key').value,
                        geminiKey:      document.getElementById('gemini-key').value,
                    });
                    configScreen.classList.add('hidden');
                    chatScreen.classList.remove('hidden');
                    chatScreen.style.display = 'flex';
                    chatInput.focus();
                });

                // ── Clear config ─────────────────────────────────────────
                document.getElementById('btn-clear-config').addEventListener('click', () => {
                    vscode.postMessage({ type: 'clearConfig' });
                    chatScreen.classList.add('hidden');
                    chatScreen.style.display = 'none';
                    configScreen.classList.remove('hidden');
                });

                // ── Gemini 3 Visibility ──────────────────────────────────
                const geminiModelSelect = document.getElementById('gemini-model');
                const geminiThinkContainer = document.getElementById('gemini-thinking-container');
                
                function updateGemini3Visibility() {
                    const model = geminiModelSelect.value;
                    if (model.startsWith('gemini-3')) {
                        geminiThinkContainer.style.display = 'block';
                    } else {
                        geminiThinkContainer.style.display = 'none';
                    }
                }
                geminiModelSelect.addEventListener('change', updateGemini3Visibility);

                // ── Input handler with slash command parsing ─────────────
                chatInput.addEventListener('keydown', (e) => {
                    if (e.key !== 'Enter' || chatInput.value.trim() === '') return;

                    const raw  = chatInput.value.trim();
                    chatInput.value = '';

                    // /cmd <command>
                    if (raw.startsWith('/cmd ')) {
                        const cmd = raw.slice(5).trim();
                        appendUserMessage('<span class="slash-badge cmd">/cmd</span>' + escapeHtml(cmd));
                        vscode.postMessage({ type: 'runCommand', value: cmd });
                        return;
                    }

                    // /ag <instruction>
                    if (raw.startsWith('/ag ')) {
                        const instruction = raw.slice(4).trim();
                        appendUserMessage('<span class="slash-badge ag">/ag</span>' + escapeHtml(instruction));
                        vscode.postMessage({
                            type: 'sendMessage',
                            value: instruction,
                            systemPrompt: ${JSON.stringify(AG_SYSTEM_PROMPT)}
                        });
                        return;
                    }

                    // Normal message
                    appendUserMessage(escapeHtml(raw));
                    vscode.postMessage({ type: 'sendMessage', value: raw });
                    chatHistory.scrollTop = chatHistory.scrollHeight;
                });

                function appendUserMessage(htmlContent) {
                    chatHistory.innerHTML += '<div class="message msg-user"><div class="msg-header">Você</div>' + htmlContent + '</div>';
                    chatHistory.scrollTop = chatHistory.scrollHeight;
                }

                function escapeHtml(text) {
                    return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                }

                // ── Message receiver ─────────────────────────────────────
                let loadingElement = null;

                window.addEventListener('message', event => {
                    const message = event.data;

                    if (message.type === 'loadConfig') {
                        const ap = document.getElementById('active-provider');
                        const ou = document.getElementById('ollama-url');
                        const om = document.getElementById('ollama-model');
                        const pm = document.getElementById('openai-model');
                        const gm = document.getElementById('gemini-model');
                        const ok = document.getElementById('openai-key');
                        const gk = document.getElementById('gemini-key');

                        if (ap) ap.value = message.activeProvider;
                        if (ou) ou.value = message.ollamaUrl || '';
                        if (gm) gm.value = message.geminiModel || 'gemini-1.5-flash';
                        if (ok) ok.value = message.openaiKey  || '';
                        if (gk) gk.value = message.geminiKey  || '';

                        const gtl = document.getElementById('gemini-thinking-level');
                        if (gtl && message.geminiThinkingLevel) {
                            gtl.value = message.geminiThinkingLevel;
                        }
                        updateGemini3Visibility();

                        // Restore ollama model option
                        if (om && message.ollamaModel) {
                            const existing = om.querySelector('option[value="' + message.ollamaModel + '"]');
                            if (!existing) {
                                const opt = document.createElement('option');
                                opt.value = message.ollamaModel;
                                opt.textContent = message.ollamaModel;
                                om.appendChild(opt);
                            }
                            om.value = message.ollamaModel;
                        }

                        // Restore openai model
                        if (pm && message.openaiModel) { pm.value = message.openaiModel; }

                        configScreen.classList.add('hidden');
                        chatScreen.classList.remove('hidden');
                        chatScreen.style.display = 'flex';
                    }

                    if (message.type === 'ollamaModels') {
                        const select = document.getElementById('ollama-model');
                        if (message.error) {
                            select.innerHTML = '<option value="llama3.1">llama3.1 (padr\u00e3o)</option>';
                            alert('Erro ao buscar modelos do Ollama: ' + message.error);
                        } else {
                            const models = message.models || [];
                            if (models.length === 0) {
                                select.innerHTML = '<option value="">Nenhum modelo instalado</option>';
                            } else {
                                select.innerHTML = models.map(m => '<option value="' + m + '">' + m + '</option>').join('');
                            }
                        }
                    }

                    if (message.type === 'addResponse') {
                        if (loadingElement && !message.isTemp) {
                            loadingElement.remove();
                            loadingElement = null;
                        }

                        const msgDiv = document.createElement('div');
                        msgDiv.className = 'message msg-ai';
                        msgDiv.innerHTML = '<div class="msg-header">Antigravity Agent</div>' + formatMessage(message.value);
                        chatHistory.appendChild(msgDiv);

                        if (message.isTemp) {
                            loadingElement = msgDiv;
                        } else {
                            if (window.Prism) Prism.highlightAll();
                        }

                        chatHistory.scrollTop = chatHistory.scrollHeight;
                    }
                });
            </script>
        </body>
        </html>`;
    }
}