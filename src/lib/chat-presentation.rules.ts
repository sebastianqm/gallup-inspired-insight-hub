export type ChatLocale = "en" | "es" | "pt";
const headings: Record<string, [string, string, string]> = {
  blocks: ["Activities", "Actividades", "Atividades"], status: ["Status", "Estado", "Estado"],
  item_id: ["Focus area", "Área de enfoque", "Área de foco"], focus_item: ["Focus area", "Área de enfoque", "Área de foco"],
  mean_score: ["Engagement score", "Puntuación de compromiso", "Pontuação de engajamento"], avg_score: ["Average score", "Puntuación promedio", "Pontuação média"],
  respondents: ["People who responded", "Personas que respondieron", "Pessoas que responderam"], participants: ["Participants", "Participantes", "Participantes"],
  favorable_pct: ["Favorable responses (%)", "Respuestas favorables (%)", "Respostas favoráveis (%)"],
  wave_id: ["Survey", "Encuesta", "Pesquisa"], wave_date: ["Survey date", "Fecha de encuesta", "Data da pesquisa"],
  created_at: ["Created", "Creado", "Criado"], due_date: ["Due date", "Fecha prevista", "Data prevista"],
  block_name: ["Activity", "Actividad", "Atividade"], name: ["Name", "Nombre", "Nome"],
  baseline: ["Before", "Antes", "Antes"], followup: ["After", "Después", "Depois"], delta: ["Change", "Cambio", "Variação"],
  impact_usd: ["Estimated impact (USD)", "Impacto estimado (USD)", "Impacto estimado (USD)"], cost_usd: ["Cost (USD)", "Costo (USD)", "Custo (USD)"],
  net_usd: ["Estimated net impact (USD)", "Impacto neto estimado (USD)", "Impacto líquido estimado (USD)"], roi_pct: ["Estimated return (%)", "Retorno estimado (%)", "Retorno estimado (%)"],
};
const areas: Record<string, [string, string, string]> = {
  Q01: ["Clear expectations", "Expectativas claras", "Expectativas claras"], Q02: ["Materials and equipment", "Materiales y equipo", "Materiais e equipamentos"],
  Q03: ["Using strengths", "Usar las fortalezas", "Usar os pontos fortes"], Q04: ["Recognition", "Reconocimiento", "Reconhecimento"],
  Q05: ["Feeling cared for", "Sentirse valorado", "Sentir-se valorizado"], Q06: ["Development", "Desarrollo", "Desenvolvimento"],
  Q07: ["Opinions count", "Las opiniones cuentan", "As opiniões contam"], Q08: ["Purpose", "Propósito", "Propósito"],
  Q09: ["Commitment to quality", "Compromiso con la calidad", "Compromisso com a qualidade"], Q10: ["Close relationships", "Relaciones cercanas", "Relações próximas"],
  Q11: ["Progress conversations", "Conversaciones sobre el progreso", "Conversas sobre o progresso"], Q12: ["Learning and growth", "Aprendizaje y crecimiento", "Aprendizado e crescimento"],
};
const statuses: Record<string, [string, string, string]> = {
  in_progress: ["In progress", "En curso", "Em andamento"], accepted: ["Accepted — not started", "Aceptado — por iniciar", "Aceito — não iniciado"],
  proposed: ["Awaiting review", "Por revisar", "Aguardando revisão"], completed: ["Completed", "Terminado", "Concluído"],
  removed: ["Removed", "Retirado", "Removido"], pending: ["Pending", "Pendiente", "Pendente"],
};
const index = (locale: ChatLocale) => locale === "es" ? 1 : locale === "pt" ? 2 : 0;
export function chatLocale(text: string, fallback: ChatLocale = "en"): ChatLocale {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(in english|en ingles|answer in english)\b/.test(t)) return "en";
  if (/\b(in spanish|en espanol|answer in spanish)\b/.test(t)) return "es";
  if (/\b(in portuguese|em portugues|en portugues)\b/.test(t)) return "pt";
  if (/\b(que|como|equipo|planes|muestrame|dame|ingles|espanol|reconocimiento|actividades|ultimo)\b/.test(t)) return "es";
  if (/\b(equipe|voce|quais|portugues|mostre)\b/.test(t)) return "pt";
  return fallback;
}
export function humanColumn(column: string, locale: ChatLocale = "en"): string {
  return headings[column]?.[index(locale)] ?? column.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
}
export function visibleResultColumns(columns: string[]): string[] {
  return columns.filter(c => !/^(plan_id|team_id|block_id|event_id|signal_id|trace_id|suppressed|illustrative)$/i.test(c));
}
export function humanValue(column: string, value: unknown, locale: ChatLocale = "en", row: Record<string, unknown> = {}): string {
  const i = index(locale);
  if (value === null || value === undefined) {
    const hidden = row.suppressed === true || /^(mean_score|avg_score|favorable_pct)$/.test(column);
    return (hidden ? ["Hidden to protect privacy", "Oculto por privacidad", "Oculto por privacidade"] : ["Not available", "No disponible", "Não disponível"])[i] ?? "—";
  }
  const raw = String(value);
  if (column === "status" || column === "decision") return statuses[raw]?.[i] ?? humanColumn(raw, locale);
  if (areas[raw]) return `${raw} · ${areas[raw]?.[i]}`;
  if (column === "wave_id") {
    const labels: Record<string, [string, string, string]> = { W0: ["Baseline", "Encuesta inicial", "Pesquisa inicial"], W1: ["6-week pulse", "Pulso de 6 semanas", "Pulso de 6 semanas"], W2: ["12-week pulse", "Pulso de 12 semanas", "Pulso de 12 semanas"] };
    if (labels[raw]) return labels[raw]?.[i] ?? raw;
    if (/^H\d{6}$/.test(raw)) return new Date(`${raw.slice(1,5)}-${raw.slice(5,7)}-01T00:00:00Z`).toLocaleDateString(locale, { month: "short", year: "numeric", timeZone: "UTC" });
  }
  if (/date|created_at/.test(column) && /^\d{4}-\d{2}-\d{2}/.test(raw)) return new Date(raw).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  if (typeof value === "boolean") return (value ? ["Yes", "Sí", "Sim"] : ["No", "No", "Não"])[i] ?? raw;
  if (typeof value === "number") return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  return raw;
}