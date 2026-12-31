# Tela de login Eternal Legends: como usar (pelo celular)

## 1. Compilar
1. Extraia o zip e crie um repositório no GitHub.
2. Envie os arquivos mantendo as pastas. Se o celular não enviar a pasta `.github`, use "Add file > Create new file", digite `.github/workflows/build.yml` e cole o conteúdo.
3. Abra a aba Actions, aguarde o build e baixe o artefato `login-web`.

## 2. Ver funcionando
Publique o conteúdo de `login-web` em uma hospedagem HTTPS. Abrir o index.html direto do celular não funciona.
Para ver só a tela de carregamento, sem login, acrescente `?previa` ao endereço.

## 3. Ligar ao seu jogo (web/config.json)
- `api_login`: rota de login do seu servidor (HTTPS). Envio: POST JSON `{"usuario":"...","senha":"..."}`. Resposta 2xx = aceito; 401/403 = senha errada.
- Se a sua API usa outros nomes ou outro formato, ajuste a função `entrar` em `src/lib.rs`.
- Se o servidor for outro domínio, libere o CORS.
- A resposta fica em `sessionStorage.el_sessao`.
- `url_jogo`: para onde ir depois do carregamento. Se o jogo está na mesma página, escute o evento `eternal:pronto`.
- `url_criar_conta` e `url_esqueci_senha`: suas páginas.
- `recursos`: TODOS os arquivos que a barra deve baixar (mapas, sprites, sons). A barra avança a cada arquivo concluído.

## 4. Música e imagens
- Coloque uma música original ou licenciada em `web/assets/musica.mp3` (já vem uma trilha original sintetizada; substitua se quiser).
- Fundo do login: `web/assets/fundo.jpg` (convertido do seu PDF). Carregamento: `web/assets/carregamento.png`. Para trocar, mantenha os nomes.

## 5. Configurações gráficas
Ficam salvas em `localStorage.el_cfg`. Qualidade, efeitos gráficos e limite de FPS só são guardados: o seu jogo precisa ler e aplicar. O contador mostra o FPS desta tela.

## 6. APK Android
Este pacote gera a versão web. No APK, carregue-a em uma WebView (JavaScript e DOM Storage ativados, arquivos servidos com WebViewAssetLoader). Para o botão Sair, exponha `Android.sair()`.
Se o seu jogo não usa web (Unity, Godot, Bevy, Flutter), me diga qual é para eu adaptar.
