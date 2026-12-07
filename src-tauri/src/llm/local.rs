use async_trait::async_trait;
use chrono::{Datelike, Duration, NaiveDate, Weekday};

use crate::error::AppError;
use crate::llm::{LlmProvider, LongTextRequest};
use crate::models::{ParsedLongText, ParsedTaskDraft};

/// Motor heurístico 100% local e determinístico (sem API externa nem Ollama).
/// Quebra textos por linhas, itens e seções temporais, extrai datas relativas,
/// horários e prioridades, sem nunca inventar tarefas aleatórias em textos simples.
pub struct LocalProvider;

impl LocalProvider {
    pub fn new() -> Self {
        Self
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum LocalMode {
    Auto,
    Extrair,
    Distribuir,
}

#[async_trait]
impl LlmProvider for LocalProvider {
    async fn parse_long_text(&self, req: &LongTextRequest) -> Result<String, AppError> {
        let mode = match req.modo.trim().to_lowercase().as_str() {
            "extrair" | "organizar" => LocalMode::Extrair,
            "distribuir" => LocalMode::Distribuir,
            _ => LocalMode::Auto,
        };
        let parsed = parse_document_locally(
            &req.texto,
            mode,
            req.today,
            req.data_inicio,
            req.destino.trim().eq_ignore_ascii_case("auto"),
        )?;
        serde_json::to_string(&parsed).map_err(|e| {
            AppError::Provider(format!("Falha ao serializar saída do motor local: {e}"))
        })
    }

    async fn test_connection(&self) -> Result<String, AppError> {
        Ok("Motor local pronto — 100% offline, instantâneo, sem API Key nem Ollama.".to_string())
    }
}

fn parse_document_locally(
    text: &str,
    mode: LocalMode,
    today: NaiveDate,
    data_inicio: NaiveDate,
    allow_project_suggestion: bool,
) -> Result<ParsedLongText, AppError> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Cole ou digite um texto antes de interpretar.".to_string(),
        ));
    }

    let raw_lines: Vec<&str> = trimmed.lines().filter(|l| !l.trim().is_empty()).collect();

    // Caso 1: semente explícita com número + unidade temporal (ex: "4 dias de oficina de escrita")
    // Só desdobra em modo Auto ou Distribuir quando há 1 única linha curta SEM lista/horário.
    if raw_lines.len() == 1
        && mode != LocalMode::Extrair
        && !looks_like_list_item(raw_lines[0])
        && !raw_lines[0].contains(';')
        && extract_time_anywhere(raw_lines[0]).is_none()
    {
        if let Some((count, is_weeks, topic)) = detect_explicit_seed(raw_lines[0]) {
            return Ok(expand_explicit_seed(
                raw_lines[0],
                count,
                is_weeks,
                &topic,
                data_inicio,
                allow_project_suggestion,
            ));
        }
    }

    // Caso 2: extração estruturada linha por linha (respeitando cabeçalhos, subtarefas indentadas, datas e horários)
    let mut projeto_sugerido: Option<String> = None;
    let mut current_section_date: Option<NaiveDate> = None;
    let mut tarefas: Vec<ParsedTaskDraft> = Vec::new();

    for (idx, &raw_line) in raw_lines.iter().enumerate() {
        let indent = raw_line.chars().take_while(|c| *c == ' ' || *c == '\t').count();
        let line = raw_line.trim();

        // H1 no início do texto sugere projeto (se destino == auto e houver outras linhas)
        if idx == 0 && raw_lines.len() > 1 && line.starts_with("# ") && !line.starts_with("##") {
            let candidate = line.trim_start_matches('#').trim();
            if !candidate.is_empty() && allow_project_suggestion {
                projeto_sugerido = Some(candidate.to_string());
            }
            continue;
        }

        // Subtarefa indentada ligada à tarefa anterior
        if indent >= 2 && looks_like_list_item(line) {
            if let Some(last_task) = tarefas.last_mut() {
                let sub = strip_list_prefix(line).trim();
                if !sub.is_empty() {
                    last_task.subtarefas.push(capitalize_first(sub));
                    continue;
                }
            }
        }

        // Cabeçalho de seção temporal (Dia 1, Dia 2 — Tema, Semana 2, Segunda:, Hoje:, ## ...)
        if let Some((section_date, inline_rest, heading_title)) =
            detect_section_header(line, today, data_inicio)
        {
            if let Some(d) = section_date {
                current_section_date = Some(d);
            }
            // Se houver conteúdo após ":" (ex: "Dia 1: estudar rust, fazer exercício")
            if let Some(rest) = inline_rest {
                for item in expand_inline_items(&rest) {
                    if let Some(task) =
                        parse_single_task(&item, today, data_inicio, current_section_date)
                    {
                        tarefas.push(task);
                    }
                }
            } else if idx == 0
                && raw_lines.len() > 1
                && section_date.is_none()
                && allow_project_suggestion
                && projeto_sugerido.is_none()
            {
                if let Some(h) = heading_title {
                    projeto_sugerido = Some(h);
                }
            }
            continue;
        }

        // Linha normal ou item de lista (com possível expansão por ";" ou vírgulas de rotina)
        for item in expand_inline_items(line) {
            if let Some(task) = parse_single_task(&item, today, data_inicio, current_section_date) {
                tarefas.push(task);
            }
        }
    }

    if tarefas.is_empty() {
        if let Some(single) = parse_single_task(trimmed, today, data_inicio, None) {
            tarefas.push(single);
        } else {
            tarefas.push(ParsedTaskDraft {
                titulo: capitalize_first(trimmed),
                data: None,
                horario: None,
                prioridade: 4,
                recorrencia: None,
                subtarefas: Vec::new(),
            });
        }
    }

    // No modo Distribuir, se existirem tarefas sem data, distribui equilibradamente a partir de data_inicio
    if mode == LocalMode::Distribuir {
        let undated_indices: Vec<usize> = tarefas
            .iter()
            .enumerate()
            .filter(|(_, t)| t.data.is_none())
            .map(|(i, _)| i)
            .collect();

        if !undated_indices.is_empty() {
            let per_day = if undated_indices.len() <= 4 { 1 } else { 3 };
            for (pos, task_idx) in undated_indices.into_iter().enumerate() {
                let offset_days = (pos / per_day) as i64;
                let assigned = data_inicio + Duration::days(offset_days);
                tarefas[task_idx].data = Some(assigned.format("%Y-%m-%d").to_string());
            }
        }
    }

    Ok(ParsedLongText {
        projeto_sugerido: if allow_project_suggestion {
            projeto_sugerido
        } else {
            None
        },
        tarefas,
    })
}

fn detect_explicit_seed(line: &str) -> Option<(usize, bool, String)> {
    let trimmed = line.trim().trim_end_matches(['.', ':', ';']);
    let tokens: Vec<String> = trimmed
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect();

    // Evita confundir "daqui a 3 dias comprar leite" com uma semente de projeto
    let lower = trimmed.to_lowercase();
    if lower.contains("daqui a") || lower.contains("em ") && tokens.len() <= 5 {
        return None;
    }

    for window in tokens.windows(2) {
        if let Ok(num) = window[0].parse::<usize>() {
            if !(2..=14).contains(&num) {
                continue;
            }
            let unit = window[1].as_str();
            let is_days = matches!(unit, "dia" | "dias" | "day" | "days");
            let is_weeks = matches!(unit, "semana" | "semanas" | "week" | "weeks");
            if is_days || is_weeks {
                let topic = clean_seed_topic(trimmed);
                if topic.chars().count() >= 4 {
                    return Some((num, is_weeks, topic));
                }
            }
        }
    }
    None
}

fn expand_explicit_seed(
    seed: &str,
    count: usize,
    is_weeks: bool,
    topic: &str,
    data_inicio: NaiveDate,
    allow_project_suggestion: bool,
) -> ParsedLongText {
    let count = count.clamp(2, 12);
    let step_days = if is_weeks { 7_i64 } else { 1_i64 };
    let unit_label = if is_weeks { "Semana" } else { "Dia" };

    let mut tarefas = Vec::with_capacity(count);
    for i in 0..count {
        let date = data_inicio + Duration::days(i as i64 * step_days);
        let (phase_title, subtarefas) = if i == 0 {
            (
                format!("{unit_label} 1 — Preparação e início ({topic})"),
                vec![
                    format!("Definir objetivo e escopo de {topic}"),
                    "Separar materiais e referências essenciais".to_string(),
                ],
            )
        } else if i + 1 == count {
            (
                format!("{unit_label} {} — Revisão e fechamento ({topic})", i + 1),
                vec![
                    format!("Revisar o que foi produzido em {topic}"),
                    "Ajustar detalhes finais e encerrar pendências".to_string(),
                ],
            )
        } else {
            (
                format!("{unit_label} {} — Prática e avanço ({topic})", i + 1),
                vec![
                    format!("Executar bloco focado de {topic}"),
                    "Registrar progresso e pontos para o próximo passo".to_string(),
                ],
            )
        };

        tarefas.push(ParsedTaskDraft {
            titulo: phase_title,
            data: Some(date.format("%Y-%m-%d").to_string()),
            horario: None,
            prioridade: 4,
            recorrencia: None,
            subtarefas,
        });
    }

    let projeto_sugerido = if allow_project_suggestion {
        Some(capitalize_first(topic))
    } else {
        None
    };

    let _ = seed;
    ParsedLongText {
        projeto_sugerido,
        tarefas,
    }
}

fn clean_seed_topic(seed: &str) -> String {
    let lower = seed.to_lowercase();
    for marker in [" de ", " para ", " sobre ", " of ", " for ", " to "] {
        if let Some(pos) = lower.find(marker) {
            let after = seed[pos + marker.len()..].trim();
            if after.chars().count() >= 4 {
                return after.to_string();
            }
        }
    }
    seed.to_string()
}

/// Detecta cabeçalhos de seção temporal ou markdown.
/// Retorna `(Option<NaiveDate>, Option<String inline_items>, Option<String heading_title>)`.
fn detect_section_header(
    line: &str,
    today: NaiveDate,
    data_inicio: NaiveDate,
) -> Option<(Option<NaiveDate>, Option<String>, Option<String>)> {
    let trimmed = line.trim();
    if trimmed.is_empty() || looks_like_list_item(trimmed) {
        return None;
    }

    // Markdown heading ## / ###
    if trimmed.starts_with("##") {
        let clean = trimmed.trim_start_matches('#').trim();
        let date = parse_header_date(clean, today, data_inicio);
        return Some((date, None, Some(clean.to_string())));
    }

    // Linha em negrito **Dia 1 — Tema**
    if trimmed.starts_with("**") && trimmed.ends_with("**") && trimmed.len() > 4 {
        let inner = trimmed[2..trimmed.len() - 2].trim();
        let date = parse_header_date(inner, today, data_inicio);
        return Some((date, None, Some(inner.to_string())));
    }

    // Cabeçalho com ":" (ex: "Dia 1: estudar, revisar" ou "Segunda:")
    if let Some((left, right)) = trimmed.split_once(':') {
        let left_t = left.trim();
        let right_t = right.trim();
        if let Some(date) = parse_header_date(left_t, today, data_inicio) {
            let rest = if right_t.is_empty() {
                None
            } else {
                Some(right_t.to_string())
            };
            return Some((Some(date), rest, Some(left_t.to_string())));
        }
        // Seção não temporal curta terminando em ":" (ex: "Manhã:", "Prioridades:")
        if right_t.is_empty()
            && left_t.chars().count() <= 45
            && left_t.split_whitespace().count() <= 5
            && extract_time_anywhere(left_t).is_none()
        {
            return Some((None, None, Some(left_t.to_string())));
        }
    }

    // Cabeçalho temporal em linha própria sem ":" (ex: "Dia 1 — Desbloqueio", "Semana 2", "Amanhã")
    if trimmed.chars().count() <= 80 && extract_time_anywhere(trimmed).is_none() {
        let head_part = trimmed
            .split(['—', '–', '-'])
            .next()
            .unwrap_or(trimmed)
            .trim();
        // Garante que não é uma tarefa normal começando com "Hoje almoçar"
        if is_pure_temporal_label(head_part) {
            if let Some(date) = parse_header_date(head_part, today, data_inicio) {
                return Some((Some(date), None, Some(trimmed.to_string())));
            }
        }
    }

    None
}

fn is_pure_temporal_label(s: &str) -> bool {
    let lower = s.trim().to_lowercase();
    let words: Vec<&str> = lower.split_whitespace().collect();
    if words.is_empty() || words.len() > 3 {
        return false;
    }

    // "dia 1", "day 2", "semana 1", "week 3", "mês 1"
    if words.len() == 2
        && matches!(
            words[0],
            "dia" | "day" | "semana" | "week" | "mês" | "mes" | "month"
        )
        && words[1].parse::<u32>().is_ok()
    {
        return true;
    }

    // "hoje", "amanhã", "segunda", "segunda-feira", "15/12"
    if words.len() == 1 {
        return matches!(
            words[0],
            "hoje"
                | "amanhã"
                | "amanha"
                | "segunda"
                | "segunda-feira"
                | "terça"
                | "terca"
                | "terça-feira"
                | "terca-feira"
                | "quarta"
                | "quarta-feira"
                | "quinta"
                | "quinta-feira"
                | "sexta"
                | "sexta-feira"
                | "sábado"
                | "sabado"
                | "domingo"
        ) || parse_dd_mm_date(words[0], 2026).is_some();
    }

    false
}

fn parse_header_date(label: &str, today: NaiveDate, data_inicio: NaiveDate) -> Option<NaiveDate> {
    let lower = label.trim().to_lowercase();
    let head = lower
        .split(['—', '–', '-', ':'])
        .next()
        .unwrap_or(&lower)
        .trim();

    if head == "hoje" || head == "today" {
        return Some(today);
    }
    if head == "amanhã" || head == "amanha" || head == "tomorrow" {
        return Some(today + Duration::days(1));
    }
    if head == "depois de amanhã" || head == "depois de amanha" {
        return Some(today + Duration::days(2));
    }

    let words: Vec<&str> = head.split_whitespace().collect();
    if words.len() >= 2 {
        if let Ok(n) = words[1].parse::<i64>() {
            if n >= 1 {
                if matches!(words[0], "dia" | "day") {
                    return Some(data_inicio + Duration::days(n - 1));
                }
                if matches!(words[0], "semana" | "week") {
                    return Some(data_inicio + Duration::days((n - 1) * 7));
                }
                if matches!(words[0], "mês" | "mes" | "month") {
                    return Some(data_inicio + Duration::days((n - 1) * 30));
                }
            }
        }
    }

    if let Some(wd) = parse_weekday_word(head) {
        return Some(next_weekday(data_inicio, wd, false));
    }

    if let Some(d) = parse_dd_mm_date(head, today.year()) {
        return Some(d);
    }

    None
}

fn parse_single_task(
    raw: &str,
    today: NaiveDate,
    data_inicio: NaiveDate,
    fallback_date: Option<NaiveDate>,
) -> Option<ParsedTaskDraft> {
    let mut text = strip_list_prefix(raw).trim().to_string();
    if text.is_empty() {
        return None;
    }

    // 1. Prioridade (p1, p2, p3, p4)
    let (prioridade, after_prio) = extract_priority(&text);
    text = after_prio;

    // 2. Horário (às 10h, as 10h, 10h30, 14:30, 09:00 - 10:30)
    let (horario, after_time) = match extract_time_anywhere(&text) {
        Some((t, cleaned)) => (Some(t), cleaned),
        None => (None, text),
    };
    text = after_time;

    // 3. Data inline (hoje, amanhã, depois de amanhã, daqui a N dias, dia N, DD/MM, dia da semana)
    let (inline_date, after_date) = extract_date_anywhere(&text, today, data_inicio);
    text = after_date;

    let final_title = clean_title_punctuation(&text);
    if final_title.is_empty() {
        return None;
    }

    let final_date = inline_date
        .or(fallback_date)
        .map(|d| d.format("%Y-%m-%d").to_string());

    Some(ParsedTaskDraft {
        titulo: capitalize_first(&final_title),
        data: final_date,
        horario,
        prioridade,
        recorrencia: None,
        subtarefas: Vec::new(),
    })
}

fn extract_priority(input: &str) -> (u8, String) {
    let mut prio = 4_u8;
    let mut kept = Vec::new();
    for word in input.split_whitespace() {
        let lower = word
            .trim_matches(|c: char| !c.is_alphanumeric())
            .to_lowercase();
        match lower.as_str() {
            "p1" => prio = 1,
            "p2" => prio = 2,
            "p3" => prio = 3,
            "p4" => prio = 4,
            _ => kept.push(word),
        }
    }
    (prio, kept.join(" "))
}

/// Extrai horário de qualquer posição da frase (incluindo prefixos "às"/"as" e intervalos "09:00 - 10:30").
fn extract_time_anywhere(input: &str) -> Option<(String, String)> {
    let tokens: Vec<&str> = input.split_whitespace().collect();
    for i in 0..tokens.len() {
        let tok_clean = tokens[i].trim_matches(|c: char| matches!(c, ',' | ';' | '.' | '(' | ')'));
        if let Some(hhmm) = parse_single_time_token(tok_clean) {
            let mut remove_start = i;
            let mut remove_end = i;

            // Remove preposição anterior ("às", "as", "por volta das", "a partir das")
            if i > 0 {
                let prev = tokens[i - 1].to_lowercase();
                if matches!(prev.as_str(), "às" | "as" | "at" | "das") {
                    remove_start = i - 1;
                }
            }

            // Se for intervalo "09:00 - 10:30" ou "09:00 às 10:30", remove o segundo horário do título também
            if i + 2 < tokens.len() {
                let sep = tokens[i + 1].to_lowercase();
                let next_clean =
                    tokens[i + 2].trim_matches(|c: char| matches!(c, ',' | ';' | '.' | '(' | ')'));
                if matches!(sep.as_str(), "-" | "–" | "—" | "às" | "as" | "até" | "ate")
                    && parse_single_time_token(next_clean).is_some()
                {
                    remove_end = i + 2;
                }
            }

            let mut remaining = Vec::with_capacity(tokens.len());
            for (idx, tok) in tokens.iter().enumerate() {
                if idx < remove_start || idx > remove_end {
                    remaining.push(*tok);
                }
            }
            return Some((hhmm, remaining.join(" ")));
        }
    }
    None
}

fn parse_single_time_token(token: &str) -> Option<String> {
    let t = token.trim().trim_end_matches(':');
    if t.is_empty() {
        return None;
    }

    // "09:30" ou "9:00"
    if let Some((h_s, m_s)) = t.split_once(':') {
        if (1..=2).contains(&h_s.len())
            && m_s.len() == 2
            && h_s.bytes().all(|b| b.is_ascii_digit())
            && m_s.bytes().all(|b| b.is_ascii_digit())
        {
            let h: u32 = h_s.parse().ok()?;
            let m: u32 = m_s.parse().ok()?;
            if h <= 23 && m <= 59 {
                return Some(format!("{h:02}:{m:02}"));
            }
        }
    }

    // "10h", "10h30", "9h00"
    let lower = t.to_lowercase();
    if let Some((h_s, m_s)) = lower.split_once('h') {
        if (1..=2).contains(&h_s.len()) && h_s.bytes().all(|b| b.is_ascii_digit()) {
            let h: u32 = h_s.parse().ok()?;
            let m: u32 = if m_s.is_empty() {
                0
            } else if m_s.len() == 2 && m_s.bytes().all(|b| b.is_ascii_digit()) {
                m_s.parse().ok()?
            } else {
                return None;
            };
            if h <= 23 && m <= 59 {
                return Some(format!("{h:02}:{m:02}"));
            }
        }
    }

    None
}

fn extract_date_anywhere(
    input: &str,
    today: NaiveDate,
    data_inicio: NaiveDate,
) -> (Option<NaiveDate>, String) {
    let tokens: Vec<&str> = input.split_whitespace().collect();
    if tokens.is_empty() {
        return (None, String::new());
    }

    // 1. "depois de amanhã"
    for i in 0..tokens.len().saturating_sub(2) {
        let w0 = clean_word(tokens[i]);
        let w1 = clean_word(tokens[i + 1]);
        let w2 = clean_word(tokens[i + 2]);
        if w0 == "depois" && w1 == "de" && matches!(w2.as_str(), "amanhã" | "amanha") {
            return (
                Some(today + Duration::days(2)),
                remove_range(&tokens, i, i + 2),
            );
        }
    }

    // 2. "daqui a N dias" / "em N dias"
    for i in 0..tokens.len().saturating_sub(3) {
        let w0 = clean_word(tokens[i]);
        let w1 = clean_word(tokens[i + 1]);
        let w2 = clean_word(tokens[i + 2]);
        let w3 = clean_word(tokens[i + 3]);
        if w0 == "daqui"
            && w1 == "a"
            && matches!(w3.as_str(), "dia" | "dias")
            && w2.parse::<i64>().is_ok()
        {
            let n: i64 = w2.parse().unwrap_or(0);
            return (
                Some(today + Duration::days(n)),
                remove_range(&tokens, i, i + 3),
            );
        }
    }

    // 3. "próxima segunda" / "dia 15"
    for i in 0..tokens.len().saturating_sub(1) {
        let w0 = clean_word(tokens[i]);
        let w1 = clean_word(tokens[i + 1]);

        if matches!(w0.as_str(), "próxima" | "proxima" | "próximo" | "proximo") {
            if let Some(wd) = parse_weekday_word(&w1) {
                return (
                    Some(next_weekday(today, wd, true)),
                    remove_range(&tokens, i, i + 1),
                );
            }
        }

        if w0 == "dia" {
            if let Ok(day) = w1.parse::<u32>() {
                if let Some(d) = resolve_day_of_month(today, day) {
                    let start = if i > 0 && matches!(clean_word(tokens[i - 1]).as_str(), "no" | "para") {
                        i - 1
                    } else {
                        i
                    };
                    return (Some(d), remove_range(&tokens, start, i + 1));
                }
            }
        }
    }

    // 4. Token único: hoje, amanhã, DD/MM, dia da semana
    for i in 0..tokens.len() {
        let w = clean_word(tokens[i]);
        if w == "hoje" {
            let start = if i > 0 && clean_word(tokens[i - 1]) == "para" {
                i - 1
            } else {
                i
            };
            return (Some(today), remove_range(&tokens, start, i));
        }
        if matches!(w.as_str(), "amanhã" | "amanha") {
            let start = if i > 0 && clean_word(tokens[i - 1]) == "para" {
                i - 1
            } else {
                i
            };
            return (
                Some(today + Duration::days(1)),
                remove_range(&tokens, start, i),
            );
        }
        if let Some(d) = parse_dd_mm_date(tokens[i].trim_matches([',', '.', ';']), today.year()) {
            let start = if i > 0 && matches!(clean_word(tokens[i - 1]).as_str(), "em" | "dia" | "para") {
                i - 1
            } else {
                i
            };
            return (Some(d), remove_range(&tokens, start, i));
        }
        if let Some(wd) = parse_weekday_word(&w) {
            let start = if i > 0 && matches!(clean_word(tokens[i - 1]).as_str(), "na" | "no" | "para") {
                i - 1
            } else {
                i
            };
            return (
                Some(next_weekday(data_inicio, wd, false)),
                remove_range(&tokens, start, i),
            );
        }
    }

    (None, input.to_string())
}

fn parse_weekday_word(w: &str) -> Option<Weekday> {
    match w {
        "segunda" | "segunda-feira" => Some(Weekday::Mon),
        "terça" | "terca" | "terça-feira" | "terca-feira" => Some(Weekday::Tue),
        "quarta" | "quarta-feira" => Some(Weekday::Wed),
        "quinta" | "quinta-feira" => Some(Weekday::Thu),
        "sexta" | "sexta-feira" => Some(Weekday::Fri),
        "sábado" | "sabado" => Some(Weekday::Sat),
        "domingo" => Some(Weekday::Sun),
        _ => None,
    }
}

fn next_weekday(from: NaiveDate, target: Weekday, force_next_week: bool) -> NaiveDate {
    let from_num = from.weekday().num_days_from_monday() as i64;
    let target_num = target.num_days_from_monday() as i64;
    let mut delta = (target_num - from_num).rem_euclid(7);
    if delta == 0 && force_next_week {
        delta = 7;
    } else if force_next_week && delta < 7 {
        delta += 7;
    }
    from + Duration::days(delta)
}

fn parse_dd_mm_date(token: &str, default_year: i32) -> Option<NaiveDate> {
    let parts: Vec<&str> = token.split('/').collect();
    if parts.len() != 2 && parts.len() != 3 {
        return None;
    }
    if !parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    let day: u32 = parts[0].parse().ok()?;
    let month: u32 = parts[1].parse().ok()?;
    let year: i32 = if parts.len() == 3 {
        let y: i32 = parts[2].parse().ok()?;
        if y < 100 { 2000 + y } else { y }
    } else {
        default_year
    };
    NaiveDate::from_ymd_opt(year, month, day)
}

fn resolve_day_of_month(today: NaiveDate, day: u32) -> Option<NaiveDate> {
    if !(1..=31).contains(&day) {
        return None;
    }
    if let Some(d) = NaiveDate::from_ymd_opt(today.year(), today.month(), day) {
        if d >= today {
            return Some(d);
        }
    }
    let (next_year, next_month) = if today.month() == 12 {
        (today.year() + 1, 1)
    } else {
        (today.year(), today.month() + 1)
    };
    NaiveDate::from_ymd_opt(next_year, next_month, day)
}

fn remove_range(tokens: &[&str], start: usize, end: usize) -> String {
    tokens
        .iter()
        .enumerate()
        .filter(|(idx, _)| *idx < start || *idx > end)
        .map(|(_, t)| *t)
        .collect::<Vec<_>>()
        .join(" ")
}

fn clean_word(w: &str) -> String {
    w.trim_matches(|c: char| matches!(c, ',' | '.' | ';' | ':' | '(' | ')'))
        .to_lowercase()
}

fn clean_title_punctuation(s: &str) -> String {
    s.trim()
        .trim_start_matches(['-', '–', '—', ':', ',', ';', '|'])
        .trim_end_matches([',', ';', '-', '–', '—'])
        .trim()
        .to_string()
}

fn looks_like_list_item(line: &str) -> bool {
    let t = line.trim();
    if t.starts_with("- ")
        || t.starts_with("* ")
        || t.starts_with("• ")
        || t.starts_with("◦ ")
        || t.starts_with("[ ] ")
        || t.starts_with("[x] ")
        || t.starts_with("[X] ")
    {
        return true;
    }
    let bytes = t.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0 && i <= 3 && i < bytes.len() {
        let rest = &t[i..];
        if rest.starts_with(". ") || rest.starts_with(") ") || rest.starts_with(" - ") {
            return true;
        }
    }
    false
}

fn strip_list_prefix(line: &str) -> &str {
    let mut s = line.trim();
    for prefix in [
        "- [ ] ", "- [x] ", "- [X] ", "* [ ] ", "* [x] ", "* [X] ", "[ ] ", "[x] ", "[X] ",
        "- ", "* ", "• ", "◦ ", "— ", "– ",
    ] {
        if let Some(rest) = s.strip_prefix(prefix) {
            s = rest.trim();
            break;
        }
    }
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0 && i <= 3 && i < bytes.len() {
        let rest = &s[i..];
        if let Some(after) = rest
            .strip_prefix(". ")
            .or_else(|| rest.strip_prefix(") "))
            .or_else(|| rest.strip_prefix(" - "))
        {
            s = after.trim();
        }
    }
    s
}

fn expand_inline_items(line: &str) -> Vec<String> {
    let cleaned = strip_list_prefix(line);
    if cleaned.contains(';') {
        let parts: Vec<String> = cleaned
            .split(';')
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .collect();
        if parts.len() > 1 {
            return parts;
        }
    }
    if cleaned.contains(',') {
        let parts: Vec<String> = cleaned
            .split(',')
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .collect();
        if parts.len() >= 2 {
            let timed_count = parts
                .iter()
                .filter(|p| extract_time_anywhere(p).is_some())
                .count();
            if timed_count >= 2 {
                return parts;
            }
        }
    }
    vec![cleaned.to_string()]
}

fn capitalize_first(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).unwrap()
    }

    #[test]
    fn simple_sentence_never_invents_extra_tasks() {
        let res = parse_document_locally(
            "Hoje almoçar as 10h",
            LocalMode::Auto,
            d(2026, 12, 6),
            d(2026, 12, 6),
            true,
        )
        .expect("should parse");
        assert_eq!(res.tarefas.len(), 1);
        assert_eq!(res.tarefas[0].titulo, "Almoçar");
        assert_eq!(res.tarefas[0].data.as_deref(), Some("2026-12-06"));
        assert_eq!(res.tarefas[0].horario.as_deref(), Some("10:00"));
        assert_eq!(res.projeto_sugerido, None);
    }

    #[test]
    fn resolves_day_headers_relative_to_start_date() {
        let text = "# Sprint Pessoal\nDia 1:\n- 09:00 Configurar projeto p1\n  - Instalar deps\nDia 2:\n- Revisar código 14:30";
        let res = parse_document_locally(
            text,
            LocalMode::Extrair,
            d(2026, 12, 6),
            d(2026, 12, 10),
            true,
        )
        .expect("should parse");
        assert_eq!(res.projeto_sugerido.as_deref(), Some("Sprint Pessoal"));
        assert_eq!(res.tarefas.len(), 2);
        assert_eq!(res.tarefas[0].titulo, "Configurar projeto");
        assert_eq!(res.tarefas[0].data.as_deref(), Some("2026-12-10"));
        assert_eq!(res.tarefas[0].horario.as_deref(), Some("09:00"));
        assert_eq!(res.tarefas[0].prioridade, 1);
        assert_eq!(res.tarefas[0].subtarefas, vec!["Instalar deps"]);
        assert_eq!(res.tarefas[1].data.as_deref(), Some("2026-12-11"));
        assert_eq!(res.tarefas[1].horario.as_deref(), Some("14:30"));
    }

    #[test]
    fn expands_explicit_seed_and_respects_extrair_mode() {
        let auto_res = parse_document_locally(
            "4 dias de oficina de escrita",
            LocalMode::Auto,
            d(2026, 12, 6),
            d(2026, 12, 7),
            true,
        )
        .expect("should parse");
        assert_eq!(auto_res.tarefas.len(), 4);
        assert_eq!(auto_res.tarefas[0].data.as_deref(), Some("2026-12-07"));
        assert_eq!(auto_res.tarefas[3].data.as_deref(), Some("2026-12-10"));
        assert_eq!(
            auto_res.projeto_sugerido.as_deref(),
            Some("Oficina de escrita")
        );

        let extrair_res = parse_document_locally(
            "4 dias de oficina de escrita",
            LocalMode::Extrair,
            d(2026, 12, 6),
            d(2026, 12, 7),
            true,
        )
        .expect("should parse");
        assert_eq!(extrair_res.tarefas.len(), 1);
    }

    #[test]
    fn distributes_undated_list_from_start_date() {
        let text = "- Comprar café\n- Enviar email\n- Revisar contrato\n- Limpar mesa\n- Estudar Rust";
        let res = parse_document_locally(
            text,
            LocalMode::Distribuir,
            d(2026, 12, 6),
            d(2026, 12, 8),
            false,
        )
        .expect("should parse");
        assert_eq!(res.tarefas.len(), 5);
        assert_eq!(res.tarefas[0].data.as_deref(), Some("2026-12-08"));
        assert_eq!(res.tarefas[3].data.as_deref(), Some("2026-12-09"));
    }
}
