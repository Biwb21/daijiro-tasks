use std::time::Duration;

use async_trait::async_trait;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::AppError;
use crate::llm::{LlmProvider, LongTextRequest};
use crate::models::GeminiConfig;
use crate::prompt::gemini_response_schema;

const GEMINI_BASE_URL: &str = "https://generativelanguage.googleapis.com/v1beta/models";

pub struct GeminiProvider {
    client: Client,
    api_key: String,
    model: String,
}

impl GeminiProvider {
    pub fn new(config: &GeminiConfig) -> Result<Self, AppError> {
        let api_key = config.api_key.trim().to_string();
        if api_key.is_empty() {
            return Err(AppError::Config(
                "Chave de API do Gemini não configurada. Abra Configurações e informe sua API Key."
                    .to_string(),
            ));
        }

        let model = config.model.trim().to_string();
        if model.is_empty() {
            return Err(AppError::Config(
                "Modelo do Gemini não informado (ex: gemini-2.5-flash).".to_string(),
            ));
        }

        let client = Client::builder()
            .timeout(Duration::from_secs(90))
            .build()
            .map_err(|e| AppError::Network(format!("Falha ao iniciar cliente HTTP: {e}")))?;

        Ok(Self {
            client,
            api_key,
            model,
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GenerateContentRequest<'a> {
    system_instruction: Content<'a>,
    contents: Vec<Content<'a>>,
    generation_config: GenerationConfig<'a>,
}

#[derive(Serialize)]
struct Content<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    role: Option<&'a str>,
    parts: Vec<Part<'a>>,
}

#[derive(Serialize)]
struct Part<'a> {
    text: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GenerationConfig<'a> {
    response_mime_type: &'a str,
    temperature: f32,
    response_schema: Value,
}

#[derive(Deserialize)]
struct GenerateContentResponse {
    candidates: Option<Vec<Candidate>>,
    error: Option<GeminiApiError>,
}

#[derive(Deserialize)]
struct Candidate {
    content: Option<ResponseContent>,
    #[serde(rename = "finishReason")]
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct ResponseContent {
    parts: Option<Vec<ResponsePart>>,
}

#[derive(Deserialize)]
struct ResponsePart {
    text: Option<String>,
}

#[derive(Deserialize)]
struct GeminiErrorEnvelope {
    error: Option<GeminiApiError>,
}

#[derive(Deserialize)]
struct GeminiApiError {
    message: Option<String>,
}

#[async_trait]
impl LlmProvider for GeminiProvider {
    async fn parse_long_text(&self, req: &LongTextRequest) -> Result<String, AppError> {
        let url = format!("{}/{}:generateContent", GEMINI_BASE_URL, self.model);
        let payload = GenerateContentRequest {
            system_instruction: Content {
                role: None,
                parts: vec![Part {
                    text: &req.system_prompt,
                }],
            },
            contents: vec![Content {
                role: Some("user"),
                parts: vec![Part { text: &req.texto }],
            }],
            generation_config: GenerationConfig {
                response_mime_type: "application/json",
                temperature: 0.2,
                response_schema: gemini_response_schema(),
            },
        };

        let response = self
            .client
            .post(&url)
            .header("x-goog-api-key", &self.api_key)
            .json(&payload)
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    AppError::Network(
                        "Tempo limite excedido ao aguardar resposta da API Gemini.".to_string(),
                    )
                } else if e.is_connect() {
                    AppError::Network(
                        "Sem conexão com a API Gemini. Verifique sua internet.".to_string(),
                    )
                } else {
                    AppError::Network(format!("Erro de rede ao chamar Gemini: {e}"))
                }
            })?;

        let status = response.status();
        let body_text = response
            .text()
            .await
            .map_err(|e| AppError::Network(format!("Falha ao ler resposta do Gemini: {e}")))?;

        if !status.is_success() {
            let api_msg = serde_json::from_str::<GeminiErrorEnvelope>(&body_text)
                .ok()
                .and_then(|env| env.error)
                .and_then(|e| e.message)
                .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));

            let friendly = match status.as_u16() {
                400 | 401 | 403 => {
                    format!("API Key do Gemini inválida ou requisição rejeitada ({api_msg}).")
                }
                404 => format!(
                    "Modelo '{}' não encontrado na API Gemini ({api_msg}).",
                    self.model
                ),
                429 => format!("Limite de requisições do Gemini atingido ({api_msg})."),
                _ => format!("Erro na API Gemini ({}): {api_msg}", status.as_u16()),
            };
            return Err(AppError::Provider(friendly));
        }

        let parsed: GenerateContentResponse = serde_json::from_str(&body_text).map_err(|e| {
            AppError::Provider(format!(
                "Resposta inesperada da API Gemini (JSON de protocolo inválido): {e}"
            ))
        })?;

        if let Some(err) = parsed.error {
            return Err(AppError::Provider(
                err.message
                    .unwrap_or_else(|| "Erro desconhecido da API Gemini.".to_string()),
            ));
        }

        let candidate = parsed
            .candidates
            .and_then(|mut c| c.drain(..).next())
            .ok_or_else(|| {
                AppError::Provider("A API Gemini não retornou nenhum conteúdo.".to_string())
            })?;

        let text = candidate
            .content
            .and_then(|c| c.parts)
            .map(|parts| {
                parts
                    .into_iter()
                    .filter_map(|p| p.text)
                    .collect::<Vec<_>>()
                    .join("\n")
            })
            .unwrap_or_default();

        if text.trim().is_empty() {
            let reason = candidate
                .finish_reason
                .unwrap_or_else(|| "desconhecido".to_string());
            return Err(AppError::Provider(format!(
                "A API Gemini retornou texto vazio (motivo: {reason})."
            )));
        }

        Ok(text)
    }

    async fn test_connection(&self) -> Result<String, AppError> {
        let url = format!("{}/{}", GEMINI_BASE_URL, self.model);
        let response = self
            .client
            .get(&url)
            .header("x-goog-api-key", &self.api_key)
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    AppError::Network(
                        "Tempo limite excedido ao testar conexão com o Gemini.".to_string(),
                    )
                } else {
                    AppError::Network(
                        "Não foi possível conectar à API Gemini. Verifique sua internet."
                            .to_string(),
                    )
                }
            })?;

        let status = response.status();
        if status.is_success() {
            return Ok(format!(
                "Conexão OK! Modelo '{}' disponível no Gemini.",
                self.model
            ));
        }

        let body_text = response.text().await.unwrap_or_default();
        let api_msg = serde_json::from_str::<GeminiErrorEnvelope>(&body_text)
            .ok()
            .and_then(|env| env.error)
            .and_then(|e| e.message)
            .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));

        match status.as_u16() {
            400 | 401 | 403 => Err(AppError::Provider(format!(
                "API Key inválida ou sem permissão ({api_msg})."
            ))),
            404 => Err(AppError::Provider(format!(
                "Modelo '{}' não encontrado no Gemini ({api_msg}).",
                self.model
            ))),
            _ => Err(AppError::Provider(format!(
                "Falha no Gemini ({}): {api_msg}",
                status.as_u16()
            ))),
        }
    }
}
