# 🚀 Antigravity Agent for VS Code

O **Antigravity Agent** é uma extensão para o Visual Studio Code projetada para trazer o poder dos Large Language Models (LLMs) diretamente para o seu editor. Ele suporta a execução de modelos locais (via Ollama) e integrações em nuvem (OpenAI e Google Gemini), com um foco especial em produtividade e geração de código utilizando o [Antigravity-kit](https://github.com/vudovn/antigravity-kit).

## ✨ Funcionalidades

* 🧠 **Multi-Provider:** Alterne facilmente entre **Ollama (Local)**, **OpenAI** e **Google Gemini** (incluindo a nova série **Gemini 3**).
* ⚡ **Thinking Mode:** Suporte ao `thinkingLevel` nos modelos Gemini 3, permitindo controlar a profundidade de raciocínio (Alto, Médio, Baixo).
* 🔒 **Segurança Nativa:** As chaves de API são armazenadas de forma criptografada no sistema operacional usando a API `SecretStorage` do VS Code. Não usamos arquivos de texto plano para dados sensíveis.
* 🎨 **Interface Integrada:** Chat nativo na barra lateral com renderização profissional via **Marked.js**, garantindo suporte completo a Markdown, tabelas e listas.
* 💻 **Syntax Highlighting:** Blocos de código coloridos via **Prism.js** que respeitam o tema do seu editor.
* ⚡ **Comandos de Barra (Slash Commands):** Execute ações rápidas e injete contextos específicos:
    * `/ag [instrução]`: Ativa o modo especialista **Antigravity-kit** (injeta System Prompt otimizado).
    * `/cmd [comando]`: Executa comandos diretamente no terminal integrado do VS Code.
* 🔄 **Auto-Discovery:** Busca automaticamente a lista de modelos instalados no seu Ollama local.

## 🛠️ Comandos Disponíveis no Chat

Utilize os comandos rápidos para acelerar seu workflow:

* `/ag [sua instrução]`: Transforma a IA em uma especialista sênior do repositório **Antigravity-kit**. Ideal para gerar componentes React e formulários seguindo o padrão exato do framework.
* `/cmd [comando]`: Abre e executa comandos no terminal integrado `"Antigravity CMD"`. Reutiliza a instância do terminal para maior agilidade.

## ⚙️ Configuração e Uso

1. Clique no ícone do **Antigravity Agent** na barra lateral.
2. Na tela de **Conexões LLM**, escolha seu provedor:
   * **Ollama:** Insira a URL e clique em **"Carregar modelos"** para ver suas opções locais.
   * **OpenAI:** Suporte a GPT-4o, GPT-4o-mini e outros.
   * **Gemini:** Suporte total à série **Gemini 3** com ajuste de nível de pensamento.
3. Clique em **Salvar e Abrir Chat**.

## 🏗️ Detalhes Técnicos

* **Arquitetura:** Construído em TypeScript com Webview API do VS Code.
* **Comunicação:** Utiliza módulos nativos `http`/`https` do Node.js para máxima compatibilidade e evitar problemas de CSP/Fetch em versões estáveis do VS Code.
* **Segurança:** Implementação zero-external-dependency para o core de comunicação, minimizando a superfície de ataque.

## 🚀 Instalação (Desenvolvimento)

1. Clone o repositório.
2. `npm install`
3. Pressione `F5` no VS Code para iniciar o modo de desenvolvimento da extensão.