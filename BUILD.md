# Eternal Legends Login (WebView) — build

Projeto: página de login Rust → WASM + APK WebView (não é o projeto Godot
cancelado em `~/workspace/eternal-legends-login/`).

## O que é

- `src/lib.rs` — `entrar(url, usuario, senha)`: POST JSON
  `{"username", "password"}` na API, com `RequestCredentials::Include`
  (usa `web_sys` fetch direto porque o gloo-net 0.6 não expõe credenciais;
  o cookie `crossAccountSession` precisa ser guardado no WebView).
  2xx → texto da resposta; 401/403 → "Usuário ou senha incorretos";
  outro → "Erro no servidor (s)". `carregar(urls, progresso)`: baixa os
  recursos com progresso 0–100 (same-origin, sem credenciais).
- `web/config.json` — `api_login` e `url_jogo` apontam para
  `https://eternal-legends-production.up.railway.app/`; criar conta e
  esqueci-senha vazios (não existem no backend).
- `android/` — APK WebView, package `com.astelee.eternallegends.loginweb`,
  v1.0.0 (versionCode 1). `MainActivity` serve os assets do APK na origem
  `https://appassets.androidplatform.net` via `WebViewAssetLoader`,
  expõe `Android.sair()` e trata o botão voltar. Debug keystore em
  `android/debug.keystore` (alias `androiddebugkey`, senha `android`) —
  guardar: reinstalar por cima do app exige a mesma chave.

## Reconstruir o WASM (a cota de disco estourou durante o build original)

O Rust não está instalado na VM e o `rustup` falha por cota (EDQUOT) e por
falta de espaço no `/tmp` (tmpfs 512 MB). O build original usou um toolchain
manual em `/tmp/rust` (some na reinicialização) + sysroot em
`.sysroot/` (mantido no projeto: só falta a `lib` do target host, apagada
para liberar cota depois que os crates host já estavam compilados):

```sh
# 1. Baixar os componentes 1.101.0 e extrair direto no prefixo (streaming,
#    sem guardar o tarball): rustc, cargo, rust-std host e rust-std wasm32.
#    rustc:  curl -fsSL https://static.rust-lang.org/dist/rustc-1.101.0-x86_64-unknown-linux-gnu.tar.gz \
#              | tar xz --strip-components=2 -C /tmp/rust
#    (repetir para cargo-..., rust-std-...-x86_64-..., rust-std-...-wasm32-...)
#    O sysroot vai para .sysroot/lib/rustlib/... (strip 2, -C .sysroot/lib)
#    + copiar .sysroot/lib/rustlib/x86_64-unknown-linux-gnu/bin (rust-lld).
# 2. Wrapper /tmp/rust/bin/rustc -> rustc.real --sysroot=.sysroot
#    (com LD_LIBRARY_PATH=/tmp/rust/lib, para o rust-lld achar o libLLVM).
# 3. wasm-pack 0.14.0 pré-compilado (não `cargo install` — compilar o
#    wasm-pack do zero não cabe no disco):
#    curl -fsSL https://github.com/rustwasm/wasm-pack/releases/download/v0.14.0/wasm-pack-v0.14.0-x86_64-unknown-linux-musl.tar.gz \
#      | tar xz --strip-components=1 -C /tmp/wasm-pack
# 4. Build (CARGO_HOME e registry no /tmp; target no projeto):
#    export PATH="/tmp/wasm-pack:/tmp/rust/bin:$PATH" CARGO_HOME=/tmp/cargo
#    export CARGO_TARGET_DIR="$PWD/target"
#    wasm-pack build --target web --out-dir web/pkg
#    Se o passo do wasm-bindgen falhar por falta de espaço (ele tenta
#    `cargo install wasm-bindgen-cli`), usar o binário pré-compilado:
#    curl -fsSL https://github.com/rustwasm/wasm-bindgen/releases/download/0.2.132/wasm-bindgen-0.2.132-x86_64-unknown-linux-musl.tar.gz \
#      | tar xz -C /tmp/wasm-pack
#    /tmp/wasm-pack/wasm-bindgen-0.2.132-x86_64-unknown-linux-musl/wasm-bindgen \
#      --target web --out-dir web/pkg target/wasm32-unknown-unknown/release/eternal_login.wasm
# 5. Apagar target/ depois (o `web/pkg/` gerado é o artefato).
```

Validação do WASM (Node): `entrar` envia
`{"password":"...","username":"..."}` (ordem alfabética, BTreeMap — JSON
não liga para ordem), `credentials: include`, POST,
`Content-Type: application/json` (teste em `/tmp/test-entrar.mjs`).

## Reconstruir o APK (sem Gradle — impossível nesta VM)

O Gradle 8.5 com `--no-daemon` falha: ele bifurca um daemon single-use e
o sandbox bloqueia/corrompe o TCP em loopback
(`Could not read message from '/127.0.0.1:35907'`). Build manual:

```sh
export JAVA_HOME=/home/hatch/android/jdk17
export PATH="$JAVA_HOME/bin:/home/hatch/android/sdk/build-tools/36.1.0:$PATH"
ANDROID_JAR=/home/hatch/android/sdk/platforms/android-36/android.jar
cd android
# libs: androidx.webkit 1.9.0 + annotation 1.2.0 + core 1.1.0 (maven.google.com)
#   já baixadas em android/libs/ (webkit-1.9.0.aar, annotation-1.2.0.jar,
#   core-1.1.0.aar; classes.jar extraídos em libs/ext/)
javac -encoding UTF-8 -cp "$ANDROID_JAR:libs/ext/classes.jar:libs/annotation-1.2.0.jar:libs/ext/core-classes.jar" \
  -d build/classes app/src/main/java/com/astelee/eternallegends/loginweb/MainActivity.java
jar cf build/app-classes.jar -C build/classes .
mkdir -p build/compiled
aapt2 compile -o build/compiled app/src/main/res/values/strings.xml
aapt2 link -o build/app-unsigned.apk -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml build/compiled/*.flat \
  -A app/src/main/assets
mkdir -p build/dex
d8 --lib "$ANDROID_JAR" --min-api 24 --output build/dex \
  build/app-classes.jar libs/ext/classes.jar libs/annotation-1.2.0.jar libs/ext/core-classes.jar
python3 -c "import zipfile; z=zipfile.ZipFile('build/app-unsigned.apk','a',zipfile.ZIP_DEFLATED); z.write('build/dex/classes.dex','classes.dex'); z.close()"
zipalign -f 4 build/app-unsigned.apk build/app-aligned.apk
apksigner sign --ks debug.keystore --ks-key-alias androiddebugkey \
  --ks-pass pass:android --key-pass pass:android \
  --out build/eternal-legends-login-web-debug.apk build/app-aligned.apk
apksigner verify --verbose build/eternal-legends-login-web-debug.apk
aapt dump badging build/eternal-legends-login-web-debug.apk
```

Observação: o `apksigner verify` mostra v1 (JAR signing) como `false`
mesmo com `--v1-signing-enabled true`; v2+v3 verificam `true`. Como o
minSdk é 24 (Android 7.0+, que suporta v2), isso não impede a instalação.

## Build release (v1.0.2+)

Keystore de release em `android/release.keystore` (alias
`eternallegends`, validade 10.000 dias) — NÃO vai para o git (`.gitignore`
tem `*.keystore` e `*.apk`). A senha está guardada fora do repo; sem ela
não dá para assinar outra release com a mesma chave (o APK release NÃO
instala por cima do debug — assinatura diferente — é preciso desinstalar
o debug primeiro).

Mesmos passos do debug, mas compilando também os mipmaps do ícone e
assinando com o keystore de release:

```sh
# (mesmo ambiente do build debug acima; cd android)
aapt2 compile -o build/compiled app/src/main/res/values/strings.xml \
  app/src/main/res/mipmap-mdpi/ic_launcher.png \
  app/src/main/res/mipmap-hdpi/ic_launcher.png \
  app/src/main/res/mipmap-xhdpi/ic_launcher.png \
  app/src/main/res/mipmap-xxhdpi/ic_launcher.png \
  app/src/main/res/mipmap-xxxhdpi/ic_launcher.png
# aapt2 link / d8 / zipalign iguais ao debug; assinar:
apksigner sign --ks release.keystore --ks-key-alias eternallegends \
  --ks-pass pass:<SENHA> --key-pass pass:<SENHA> \
  --out ../eternal-legends-login-web-release.apk build/app-aligned.apk
```

O CI (`.github/workflows/build.yml`, job `apk`) faz o mesmo build no
GitHub Actions e publica o APK como artefato `login-apk`. O keystore e
as senhas estão nos secrets do repo (`ANDROID_KEYSTORE_BASE64`,
`KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`).
