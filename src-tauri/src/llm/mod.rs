pub mod gemini;
pub mod local;
pub mod ollama;

use async_trait::async_trait;
use chrono::NaiveDate;

use crate::error::AppError;
use crate::models::{AppConfig, ProviderKind};

pub struct LongTextRequest {
    pub texto: String,
    pub modo: String,
    pub today: NaiveDate,
    pub data_inicio: NaiveDate,
    pub destino: String,
    pub system_prompt: String,
}

#[async_trait]
pub trait LlmProvider: Send + Sync {
    async fn parse_long_text(&self, req: &LongTextRequest) -> Result<String, AppError>;
    async fn test_connection(&self) -> Result<String, AppError>;
}

pub fn create_provider(config: &AppConfig) -> Result<Box<dyn LlmProvider>, AppError> {
    match config.provider {
        ProviderKind::Local => Ok(Box::new(local::LocalProvider::new())),
        ProviderKind::Gemini => Ok(Box::new(gemini::GeminiProvider::new(&config.gemini)?)),
        ProviderKind::Ollama => Ok(Box::new(ollama::OllamaProvider::new(&config.ollama)?)),
    }
}
