use chrono::NaiveDate;
use serde_json::{json, Value};

use crate::error::AppError;
use crate::models::{ParsedLongText, ParsedTaskDraft};

pub fn build_long_text_prompt(
    modo: &str,
    today: NaiveDate,
    data_inicio: NaiveDate,
    destino: &str,
) -> Result<String, AppError> {
    let modo_norm = modo.trim().to_lowercase();
    let modo_instruction = match modo_norm.as_str() {
        "auto" => {
            "MODO AUTO: Se o texto do usuário já contiver tarefas, itens ou uma rotina detalhada, extraia fielmente sem inventar tarefas extras. Se for uma ideia curta ou objetivo amplo com duração (ex: \"4 dias de oficina de escrita\"), desdobre em tarefas práticas e enxutas distribuídas a partir da DATA DE INÍCIO."
        }
        "extrair" | "organizar" => {
            "MODO SÓ EXTRAIR (ESTRITAMENTE FIEL): NUNCA invente tarefas ou subtarefas que não estejam explícitas no texto do usuário. Apenas limpe, separe os itens existentes e extraia datas, horários e prioridades mencionados."
        }
        "distribuir" => {
            "MODO DISTRIBUIR: Pegue a lista de itens sem data ou a ideia curta e distribua de forma equilibrada pelos próximos dias ou semanas a partir da DATA DE INÍCIO."
        }
        _ => {
            return Err(AppError::Validation(format!(
                "Modo inválido: '{modo}'. Use 'auto', 'extrair' ou 'distribuir'."
            )));
        }
    };

    let destino_instruction = if destino.trim().eq_ignore_ascii_case("auto") {
        "PROJETO SUGERIDO: Preencha `projeto_sugerido` com um nome curto e claro APENAS se o texto representar um projeto ou tema coeso (ex: \"Oficina de Escrita\", \"Viagem para Lisboa\"). Para tarefas avulsas do dia a dia, retorne `null`."
    } else {
        "PROJETO SUGERIDO: Retorne obrigatoriamente `\"projeto_sugerido\": null` (o destino já foi escolhido pelo usuário)."
    };

    let today_str = today.format("%Y-%m-%d").to_string();
    let start_str = data_inicio.format("%Y-%m-%d").to_string();

    Ok(format!(
        r#"Você é um extrator e estruturador de tarefas para um gerenciador estilo Todoist.
Responda EXCLUSIVAMENTE com um objeto JSON válido, sem markdown (não use ```json), sem tags <think> e sem explicações antes ou depois.

CONTEXTO TEMPORAL REAL:
- DATA ATUAL (HOJE): {today_str}
- DATA DE INÍCIO DO PLANO: {start_str}
- Converta referências relativas em datas reais no formato "YYYY-MM-DD":
  - "hoje" -> {today_str}
  - "amanhã" -> dia seguinte a {today_str}
  - "Dia 1" -> {start_str}, "Dia 2" -> +1 dia a partir de {start_str}, "Dia N" -> +(N-1) dias.
  - "Semana 1" -> {start_str}, "Semana 2" -> +7 dias, etc.
  - Se uma tarefa não tiver data identificável (e o modo não pedir distribuição), use `null`.

REGRAS OBRIGATÓRIAS:
1. Idioma: Mantenha `titulo`, `projeto_sugerido` e `subtarefas` no mesmo idioma do texto de entrada.
2. {modo_instruction}
3. {destino_instruction}
4. `titulo` deve ser uma ação concreta, limpa e objetiva — SEM repetir a data ou o horário que já foram extraídos para `data` e `horario`.
5. `data` deve ser `"YYYY-MM-DD"` ou `null`.
6. `horario` deve ser `"HH:MM"` (formato 24h) ou `null`.
7. `prioridade` deve ser um inteiro: `1` (alta/urgente), `2` (média), `3` (baixa) ou `4` (padrão). Use `4` quando não houver urgência explícita.
8. `recorrencia`: opcional — use `"daily"`, `"weekdays"`, `"weekly"`, `"monthly"` ou `"weekly:mon"`..`"weekly:sun"` apenas se o texto indicar repetição explícita; caso contrário, `null`.
9. `subtarefas`: lista de strings curtas apenas se houver micro-etapas claras dentro da mesma tarefa; caso contrário, `[]`.

ESQUEMA JSON EXATO:
{{
  "projeto_sugerido": "string curta ou null",
  "tarefas": [
    {{
      "titulo": "Ação concreta e limpa",
      "data": "YYYY-MM-DD ou null",
      "horario": "HH:MM ou null",
      "prioridade": 4,
      "recorrencia": "daily | weekdays | weekly | monthly | weekly:mon..sun | null",
      "subtarefas": []
    }}
  ]
}}"#
    ))
}

/// JSON Schema padrão (para o campo `format` do Ollama `/api/chat`).
pub fn ollama_json_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "projeto_sugerido": {
                "type": ["string", "null"]
            },
            "tarefas": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "titulo": { "type": "string" },
                        "data": { "type": ["string", "null"] },
                        "horario": { "type": ["string", "null"] },
                        "prioridade": { "type": "integer", "minimum": 1, "maximum": 4 },
                        "recorrencia": { "type": ["string", "null"] },
                        "subtarefas": {
                            "type": "array",
                            "items": { "type": "string" }
                        }
                    },
                    "required": ["titulo", "data", "horario", "prioridade", "subtarefas"]
                }
            }
        },
        "required": ["projeto_sugerido", "tarefas"]
    })
}

/// OpenAPI 3.0 responseSchema (para o campo `generationConfig.responseSchema` da Gemini API).
pub fn gemini_response_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "projeto_sugerido": {
                "type": "STRING",
                "nullable": true
            },
            "tarefas": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "titulo": { "type": "STRING" },
                        "data": { "type": "STRING", "nullable": true },
                        "horario": { "type": "STRING", "nullable": true },
                        "prioridade": { "type": "INTEGER" },
                        "recorrencia": { "type": "STRING", "nullable": true },
                        "subtarefas": {
                            "type": "ARRAY",
                            "items": { "type": "STRING" }
                        }
                    },
                    "required": ["titulo", "data", "horario", "prioridade", "subtarefas"]
                }
            }
        },
        "required": ["projeto_sugerido", "tarefas"]
    })
}

/// Remove blocos `<think>...</think>` (comuns em modelos de raciocínio como DeepSeek/Qwen).
pub fn strip_think_blocks(raw: &str) -> String {
    let mut output = raw.to_string();
    loop {
        let lower = output.to_lowercase();
        let Some(start) = lower.find("<think>") else {
            break;
        };
        if let Some(rel_end) = lower[start..].find("</think>") {
            let end = start + rel_end + "</think>".len();
            output.replace_range(start..end, "");
        } else {
            // Tag <think> não fechada: descarta tudo a partir dela
            output.truncate(start);
            break;
        }
    }
    output
}

/// Remove cercas markdown (```json ... ``` ou ``` ... ```).
pub fn strip_markdown_fences(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("```") {
        let body = match rest.find('\n') {
            Some(idx) => &rest[idx + 1..],
            None => rest,
        };
        let body = body.trim();
        let body = body.strip_suffix("```").unwrap_or(body).trim();
        return body.to_string();
    }
    trimmed.to_string()
}

/// Recorta do primeiro `{` ao último `}` para limpeza defensiva.
fn slice_outer_json_object(input: &str) -> Option<&str> {
    let start = input.find('{')?;
    let end = input.rfind('}')?;
    if end > start {
        Some(&input[start..=end])
    } else {
        None
    }
}

pub fn normalize_recurrence(raw: Option<String>) -> Option<String> {
    let val = raw?;
    let trimmed = val.trim().to_lowercase();
    match trimmed.as_str() {
        "daily" | "weekdays" | "weekly" | "monthly" | "weekly:mon" | "weekly:tue"
        | "weekly:wed" | "weekly:thu" | "weekly:fri" | "weekly:sat" | "weekly:sun" => {
            Some(trimmed)
        }
        _ => None,
    }
}

pub fn normalize_date(raw: Option<String>) -> Option<String> {
    let val = raw?;
    let trimmed = val.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("null") {
        return None;
    }
    let date_part = trimmed.get(..10).unwrap_or(trimmed);
    NaiveDate::parse_from_str(date_part, "%Y-%m-%d")
        .ok()
        .map(|d| d.format("%Y-%m-%d").to_string())
}

pub fn normalize_time(raw: Option<String>) -> Option<String> {
    let val = raw?;
    let trimmed = val.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("null") {
        return None;
    }

    // Aceita "HH:MM", "H:MM", "HH:MM:SS", "10h", "10h30", "09:00 - 10:30" (pega início)
    let first_part = trimmed
        .split(['-', '–', '—'])
        .next()
        .unwrap_or(trimmed)
        .trim();

    if let Some((h_str, m_str)) = first_part.split_once(':') {
        let h: u32 = h_str.trim().parse().ok()?;
        let m_clean = m_str.trim().get(..2).unwrap_or(m_str.trim());
        let m: u32 = m_clean.parse().ok()?;
        if h <= 23 && m <= 59 {
            return Some(format!("{h:02}:{m:02}"));
        }
    }

    let lower = first_part.to_lowercase();
    if let Some((h_str, m_str)) = lower.split_once('h') {
        let h: u32 = h_str.trim().parse().ok()?;
        let m_trim = m_str.trim();
        let m: u32 = if m_trim.is_empty() {
            0
        } else {
            m_trim.get(..2).unwrap_or(m_trim).parse().ok()?
        };
        if h <= 23 && m <= 59 {
            return Some(format!("{h:02}:{m:02}"));
        }
    }

    None
}

pub fn parse_long_text_response(raw: &str, destino: &str) -> Result<ParsedLongText, AppError> {
    let without_think = strip_think_blocks(raw);
    let unfenced = strip_markdown_fences(&without_think);
    let json_slice = slice_outer_json_object(&unfenced).unwrap_or(unfenced.trim());

    if json_slice.is_empty() {
        return Err(AppError::InvalidAiJson(
            "a resposta veio vazia.".to_string(),
        ));
    }

    let parsed: ParsedLongText = serde_json::from_str(json_slice).map_err(|e| {
        AppError::InvalidAiJson(format!(
            "não foi possível interpretar o JSON retornado ({e}). Tente novamente ou troque de provedor."
        ))
    })?;

    let projeto_sugerido = if destino.trim().eq_ignore_ascii_case("auto") {
        parsed.projeto_sugerido.and_then(|p| {
            let clean = p.trim().to_string();
            if clean.is_empty() || clean.eq_ignore_ascii_case("null") {
                None
            } else {
                Some(clean)
            }
        })
    } else {
        None
    };

    let mut tarefas = Vec::with_capacity(parsed.tarefas.len());
    for raw_task in parsed.tarefas {
        let titulo = raw_task.titulo.trim().to_string();
        if titulo.is_empty() {
            continue;
        }
        let prioridade = match raw_task.prioridade {
            1..=4 => raw_task.prioridade,
            _ => 4,
        };
        let subtarefas: Vec<String> = raw_task
            .subtarefas
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        tarefas.push(ParsedTaskDraft {
            titulo,
            data: normalize_date(raw_task.data),
            horario: normalize_time(raw_task.horario),
            prioridade,
            recorrencia: normalize_recurrence(raw_task.recorrencia),
            subtarefas,
        });
    }

    if tarefas.is_empty() {
        return Err(AppError::InvalidAiJson(
            "nenhuma tarefa válida foi encontrada na resposta.".to_string(),
        ));
    }

    Ok(ParsedLongText {
        projeto_sugerido,
        tarefas,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_think_blocks_and_markdown_fences() {
        let raw = r#"<think>
Vou pensar nas datas e tarefas aqui...
</think>
```json
{
  "projeto_sugerido": "Oficina de Escrita",
  "tarefas": [
    {
      "titulo": "Escrever rascunho livre",
      "data": "2026-12-07",
      "horario": "9h30",
      "prioridade": 2,
      "subtarefas": ["Definir tema", " "]
    }
  ]
}
```"#;

        let parsed = parse_long_text_response(raw, "auto").expect("should parse");
        assert_eq!(
            parsed.projeto_sugerido.as_deref(),
            Some("Oficina de Escrita")
        );
        assert_eq!(parsed.tarefas.len(), 1);
        assert_eq!(parsed.tarefas[0].titulo, "Escrever rascunho livre");
        assert_eq!(parsed.tarefas[0].data.as_deref(), Some("2026-12-07"));
        assert_eq!(parsed.tarefas[0].horario.as_deref(), Some("09:30"));
        assert_eq!(parsed.tarefas[0].prioridade, 2);
        assert_eq!(parsed.tarefas[0].subtarefas, vec!["Definir tema"]);
    }

    #[test]
    fn suppresses_suggested_project_when_destination_is_explicit() {
        let raw = r#"Aqui está: {"projeto_sugerido": "Teste", "tarefas": [{"titulo": "Comprar café", "data": null, "horario": "14:00", "prioridade": 0, "subtarefas": []}]}"#;
        let parsed = parse_long_text_response(raw, "inbox").expect("should parse");
        assert_eq!(parsed.projeto_sugerido, None);
        assert_eq!(parsed.tarefas[0].prioridade, 4);
    }

    #[test]
    fn rejects_invalid_json() {
        let err = parse_long_text_response("sem json valido", "auto").unwrap_err();
        assert!(matches!(err, AppError::InvalidAiJson(_)));
    }
}
