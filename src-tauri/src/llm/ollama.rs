use std::time::Duration;

use async_trait::async_trait;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::AppError;
use crate::llm::{LlmProvider, LongTextRequest};
use crate::models::OllamaConfig;
use crate::prompt::ollama_json_schema;

pub struct OllamaProvider {
    client: Client,
    chat_url: String,
    tags_url: String,
    model: String,
}

impl OllamaProvider {
    pub fn new(config: &OllamaConfig) -> Result<Self, AppError> {
        let raw_url = config.url.trim().trim_end_matches('/');
        if raw_url.is_empty() {
            return Err(AppError::Config(
                "URL do Ollama não informada (ex: http://localhost:11434/api/chat).".to_string(),
            ));
        }
        if !raw_url.starts_with("http://") && !raw_url.starts_with("https://") {
            return Err(AppError::Config(
                "A URL do Ollama deve começar com http:// ou https://.".to_string(),
            ));
        }

        let model = config.model.trim().to_string();
        if model.is_empty() {
            return Err(AppError::Config(
                "Modelo do Ollama não informado (ex: llama3.2 ou qwen2.5).".to_string(),
            ));
        }

        let (chat_url, tags_url) = if let Some(base) = raw_url.strip_suffix("/api/chat") {
            (raw_url.to_string(), format!("{base}/api/tags"))
        } else if let Some(base) = raw_url.strip_suffix("/api/generate") {
            (format!("{base}/api/chat"), format!("{base}/api/tags"))
        } else {
            (format!("{raw_url}/api/chat"), format!("{raw_url}/api/tags"))
        };

        let client = Client::builder()
            .timeout(Duration::from_secs(180))
            .build()
            .map_err(|e| AppError::Network(format!("Falha ao iniciar cliente HTTP: {e}")))?;

        Ok(Self {
            client,
            chat_url,
            tags_url,
            model,
        })
    }
}

#[derive(Serialize)]
struct OllamaChatRequest<'a> {
    model: &'a str,
    stream: bool,
    format: Value,
    options: OllamaOptions,
    messages: Vec<OllamaMessage<'a>>,
}

#[derive(Serialize)]
struct OllamaOptions {
    temperature: f32,
}

#[derive(Serialize)]
struct OllamaMessage<'a> {
    role: &'a str,
    content: &'a str,
}

#[derive(Deserialize)]
struct OllamaChatResponse {
    message: Option<OllamaResponseMessage>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct OllamaResponseMessage {
    content: String,
}

#[derive(Deserialize)]
struct OllamaTagsResponse {
    models: Option<Vec<OllamaTagModel>>,
}

#[derive(Deserialize)]
struct OllamaTagModel {
    name: String,
}

#[async_trait]
impl LlmProvider for OllamaProvider {
    async fn parse_long_text(&self, req: &LongTextRequest) -> Result<String, AppError> {
        let payload = OllamaChatRequest {
            model: &self.model,
            stream: false,
            format: ollama_json_schema(),
            options: OllamaOptions { temperature: 0.2 },
            messages: vec![
                OllamaMessage {
                    role: "system",
                    content: &req.system_prompt,
                },
                OllamaMessage {
                    role: "user",
                    content: &req.texto,
                },
            ],
        };

        let response = self
            .client
            .post(&self.chat_url)
            .json(&payload)
            .send()
            .await
            .map_err(|e| {
                if e.is_connect() {
                    AppError::Network(
                        "Ollama parece estar offline. Inicie o serviço local (`ollama serve`) e verifique a URL nas Configurações."
                            .to_string(),
                    )
                } else if e.is_timeout() {
                    AppError::Network(
                        "O Ollama demorou demais para responder. Tente um modelo mais leve ou um texto menor."
                            .to_string(),
                    )
                } else {
                    AppError::Network(format!("Erro ao conectar ao Ollama: {e}"))
                }
            })?;

        let status = response.status();
        let body_text = response
            .text()
            .await
            .map_err(|e| AppError::Network(format!("Falha ao ler resposta do Ollama: {e}")))?;

        if !status.is_success() {
            let err_detail = serde_json::from_str::<OllamaChatResponse>(&body_text)
                .ok()
                .and_then(|r| r.error)
                .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));

            if status.as_u16() == 404 {
                return Err(AppError::Provider(format!(
                    "Modelo '{}' não encontrado no Ollama. Execute `ollama pull {}` ({err_detail}).",
                    self.model, self.model
                )));
            }
            return Err(AppError::Provider(format!(
                "Erro no Ollama ({}): {err_detail}",
                status.as_u16()
            )));
        }

        let parsed: OllamaChatResponse = serde_json::from_str(&body_text)
            .map_err(|e| AppError::Provider(format!("Resposta inesperada do Ollama: {e}")))?;

        if let Some(err) = parsed.error {
            return Err(AppError::Provider(format!("Erro no Ollama: {err}")));
        }

        let content = parsed.message.map(|m| m.content).unwrap_or_default();
        if content.trim().is_empty() {
            return Err(AppError::Provider(
                "O Ollama retornou uma resposta vazia.".to_string(),
            ));
        }

        Ok(content)
    }

    async fn test_connection(&self) -> Result<String, AppError> {
        let response = self
            .client
            .get(&self.tags_url)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| {
                if e.is_connect() {
                    AppError::Network(
                        "Ollama está offline ou inacessível nesta URL. Verifique se `ollama serve` está rodando."
                            .to_string(),
                    )
                } else if e.is_timeout() {
                    AppError::Network(
                        "Tempo limite excedido ao tentar alcançar o Ollama.".to_string(),
                    )
                } else {
                    AppError::Network(format!("Erro ao testar Ollama: {e}"))
                }
            })?;

        let status = response.status();
        if !status.is_success() {
            return Err(AppError::Provider(format!(
                "Ollama respondeu com HTTP {}.",
                status.as_u16()
            )));
        }

        let tags: OllamaTagsResponse = response
            .json()
            .await
            .map_err(|e| AppError::Provider(format!("Não foi possível ler modelos do Ollama: {e}")))?;

        let installed: Vec<String> = tags
            .models
            .unwrap_or_default()
            .into_iter()
            .map(|m| m.name)
            .collect();

        let target = self.model.as_str();
        let found = installed.iter().any(|name| {
            name == target
                || name == &format!("{target}:latest")
                || name.split(':').next() == Some(target)
        });

        if found {
            Ok(format!(
                "Conexão OK! Ollama online e modelo '{}' instalado.",
                self.model
            ))
        } else if installed.is_empty() {
            Err(AppError::Provider(format!(
                "Ollama está online, mas nenhum modelo foi instalado ainda. Execute `ollama pull {}`.",
                self.model
            )))
        } else {
            let preview = installed.into_iter().take(5).collect::<Vec<_>>().join(", ");
            Err(AppError::Provider(format!(
                "Ollama online, mas modelo '{}' não encontrado. Instalados: {preview}.",
                self.model
            )))
        }
    }
}
