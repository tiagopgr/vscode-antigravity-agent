# PLAN: Adição dos Modelos Gemini 3

## Contexto

O usuário quer adicionar os novos modelos da série Gemini 3 ao dropdown da extensão. Os modelos são todos `preview` e usam o endpoint `v1beta`. O novo recurso principal é o `thinkingConfig.thinkingLevel` que controla a profundidade de raciocínio.

**Modelos identificados na documentação:**

| Model ID | Descrição | Endpoint |
|---|---|---|
| `gemini-3.1-pro-preview` | Pro avançado, raciocínio complexo multimodal | `v1beta` |
| `gemini-3-flash-preview` | Flash com inteligência de nível Pro, rápido | `v1beta` |

> [!NOTE]
> Todos os modelos Gemini 3 estão em **pré-lançamento**. O padrão de `thinkingLevel` é `high` se não especificado.

---

## O que muda no código

### [MODIFY] `src/ChatViewProvider.ts`

#### 1. Dropdown do Gemini — adicionar os 2 novos modelos

No `<select id="gemini-model">`, adicionar as novas opções abaixo dos modelos 2.x já existentes:

```html
<option value="gemini-3.1-pro-preview">Gemini 3.1 Pro Preview (Raciocínio Avançado)</option>
<option value="gemini-3-flash-preview">Gemini 3 Flash Preview (Rápido, nível Pro)</option>
```

#### 2. `_callLLM` — suporte a `thinkingConfig`

Os modelos Gemini 3 aceitam `generationConfig.thinkingConfig.thinkingLevel`. Para não quebrar os modelos 1.5/2.0, o `thinkingLevel` só é enviado quando o modelo selecionado começa com `gemini-3`:

```typescript
const isGemini3 = geminiModel.startsWith('gemini-3');
const body: any = { contents: [{ parts }] };
if (isGemini3) {
    body.generationConfig = { thinkingConfig: { thinkingLevel: 'high' } };
}
```

#### 3. (Opcional) Configuração do `thinkingLevel` pela UI

Adicionar um `<select>` de `thinkingLevel` que aparece condicionalmente quando o usuário seleciona um modelo Gemini 3:

```html
<div id="gemini3-options" style="display:none">
    <label>Nível de Raciocínio (Gemini 3):</label>
    <select id="gemini-thinking-level">
        <option value="high">Alto (padrão, mais preciso)</option>
        <option value="medium">Médio (equilíbrio)</option>
        <option value="low">Baixo (mais rápido)</option>
    </select>
</div>
```

> [!IMPORTANT]
> O select de `thinkingLevel` aparece/some via JS quando o modelo selecionado muda. Persiste no `globalState` como `antigravity.geminiThinkingLevel`.

---

## Ordem de implementação

1. Adicionar as 2 opções no dropdown do Gemini
2. Condicionar `thinkingConfig` no `_callLLM` por detecção de modelo `gemini-3*`
3. (Se aprovado) Adicionar select de `thinkingLevel` na UI
4. Salvar/carregar `thinkingLevel` no `globalState`
5. Build e teste

---

## Verificação

```bash
npm run compile
```

Manual:
- Selecionar `gemini-3.1-pro-preview` → enviar mensagem → resposta recebida sem erro
- Selecionar `gemini-1.5-flash` → resposta funciona sem `thinkingConfig`
- `thinkingLevel` persiste após fechar/abrir a tela de config
