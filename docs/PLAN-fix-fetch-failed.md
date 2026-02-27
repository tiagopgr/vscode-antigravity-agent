# PLAN: Correção do Erro "fetch failed"

## Diagnóstico

O erro ocorre porque o `fetch` do Ollama **roda dentro do webview** (contexto browser/sandbox), mas também os `fetch` do `_callLLM` ficam no **Node.js (extension host)**. Há dois cenários possíveis:

### Causa 1 (mais provável) — `fetch` na webview bloqueado por CSP
O botão "Carregar modelos do Ollama" faz um `fetch` direto do webview para `http://localhost:11434/api/tags`. O webview do VS Code aplica políticas de segurança restritivas por padrão, bloqueando chamadas de rede feitas no contexto do browser sandbox.

### Causa 2 — `fetch` global ausente no Node.js do VS Code
O `_callLLM` usa o `fetch` global do Node.js (disponível desde Node 18). Versões antigas do VS Code usam Node.js < 18 → `fetch` é `undefined`.

---

## Solução Proposta

### Parte A — Mover fetch do Ollama para o backend
O frontend **nunca** deve fazer fetch direto. A solução é transformar a ação "Carregar modelos" em uma mensagem (`fetchOllamaModels`) tratada pelo backend Node.js, que responde com a lista via `postMessage`.

```
Webview → vscode.postMessage({ type: 'fetchOllamaModels', url })
Backend → fetch('/api/tags') no Node.js → postMessage({ type: 'ollamaModels', models: [...] })
Webview → popula o <select>
```

### Parte B — Adicionar fallback para `fetch` no Node.js
Se o VS Code usar Node.js < 18, o `fetch` global não existe. A solução é usar o módulo nativo `https`/`http` do Node.js via wrapper, sem adicionar dependências externas.

```typescript
// Usando http/https nativos do Node.js como fallback
import * as https from 'https';
import * as http from 'http';
```

---

## Arquivos a modificar

### [MODIFY] `src/ChatViewProvider.ts`

1. **Backend — novo handler `fetchOllamaModels`:**
   - Recebe `{ type: 'fetchOllamaModels', url }` do webview
   - Executa o fetch para `/api/tags` no Node.js
   - Retorna `{ type: 'ollamaModels', models: string[] }` ou `{ type: 'ollamaModels', error: string }`

2. **Backend — `_callLLM` com fallback Node.js http:**
   - Criar função `_httpRequest(url, options, body)` usando `http`/`https` nativo
   - Usar ela como fallback caso `typeof fetch === 'undefined'`

3. **Frontend — remover fetch do webview:**
   - Botão "Carregar modelos" envia `postMessage` em vez de fazer fetch
   - Listener de `ollamaModels` popula o `<select>` ou exibe erro

---

## Ordem de implementação

1. Mover `fetchOllamaModels` para o backend (corrige o bug visível)
2. Adicionar wrapper `_httpRequest` com Node.js nativo (corrige o fallback)
3. Build + teste

## Verificação

```bash
npm run compile  # sem erros
```

Manual:
- Clicar "Carregar modelos" com Ollama rodando → lista aparece
- Clicar "Carregar modelos" sem Ollama → mensagem de erro amigável
- Enviar mensagem para Gemini/OpenAI → resposta sem "fetch failed"
