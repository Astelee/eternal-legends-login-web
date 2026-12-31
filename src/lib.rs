use gloo_net::http::Request;
use js_sys::Function;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{Headers, Request as WebRequest, RequestCredentials, RequestInit, Response};

fn erro<T: ToString>(e: T) -> JsValue {
    JsValue::from_str(&e.to_string())
}

fn erro_js(e: JsValue) -> JsValue {
    erro(e.as_string().unwrap_or_else(|| format!("{e:?}")))
}

/// Envia usuário e senha para a API REAL do jogo. Não existe login fictício.
///
/// Usa `web_sys` fetch direto (não gloo-net) porque o login precisa enviar e
/// receber credenciais: a API devolve um cookie `crossAccountSession` que o
/// WebView precisa guardar para o handoff ao jogo. `RequestCredentials::Include`
/// faz o navegador/WebView enviar cookies e aceitar `Set-Cookie` da resposta.
/// O gloo-net 0.6 não expõe controle de credenciais no `RequestBuilder`.
#[wasm_bindgen]
pub async fn entrar(url: String, usuario: String, senha: String) -> Result<String, JsValue> {
    if url.is_empty() {
        return Err(erro("Servidor de login não configurado (config.json)."));
    }
    let corpo = serde_json::json!({ "username": usuario, "password": senha });
    let headers = Headers::new().map_err(erro_js)?;
    headers
        .set("Content-Type", "application/json")
        .map_err(erro_js)?;
    let mut init = RequestInit::new();
    init.method("POST");
    init.headers(&headers);
    init.body(Some(&JsValue::from_str(&corpo.to_string())));
    init.credentials(RequestCredentials::Include);
    let request = WebRequest::new_with_str_and_init(&url, &init).map_err(erro_js)?;
    let window = web_sys::window().ok_or_else(|| erro("Sem janela."))?;
    let resp_value = JsFuture::from(window.fetch_with_request(&request))
        .await
        .map_err(|_| erro("Sem conexão com o servidor."))?;
    let resp: Response = resp_value.dyn_into().map_err(erro_js)?;
    match resp.status() {
        200..=299 => {
            let texto = JsFuture::from(resp.text().map_err(erro_js)?)
                .await
                .map_err(erro_js)?;
            Ok(texto.as_string().unwrap_or_default())
        }
        401 | 403 => Err(erro("Usuário ou senha incorretos.")),
        s => Err(erro(format!("Erro no servidor ({s})."))),
    }
}

/// Baixa os recursos um a um e informa o progresso (0 a 100).
#[wasm_bindgen]
pub async fn carregar(urls: Vec<String>, progresso: Function) -> Result<(), JsValue> {
    let total = urls.len().max(1) as f64;
    for (i, url) in urls.iter().enumerate() {
        let falha = || erro(format!("Falha ao carregar {url}"));
        let resp = Request::get(url).send().await.map_err(|_| falha())?;
        if !resp.ok() {
            return Err(falha());
        }
        resp.binary().await.map_err(|_| falha())?;
        let pct = (i + 1) as f64 / total * 100.0;
        progresso.call1(&JsValue::NULL, &JsValue::from_f64(pct))?;
    }
    Ok(())
}
