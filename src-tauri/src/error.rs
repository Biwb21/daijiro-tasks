use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("{0}")]
    Validation(String),

    #[error("Erro de configuração: {0}")]
    Config(String),

    #[error("Erro de armazenamento local: {0}")]
    Storage(String),

    #[error("{0}")]
    Network(String),

    #[error("{0}")]
    Provider(String),

    #[error("A IA retornou um formato inválido: {0}")]
    InvalidAiJson(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
